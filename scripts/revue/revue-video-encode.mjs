// Encode la vidéo muette (1080×1080, H.264 High, yuv420p, faststart, sans audio)
// à partir des diapositives déjà rendues. Le segment actif de la barre, vide sur l'image,
// se remplit de 0 % à 100 % pendant la diapositive.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const { renderRevueVideo, fitRevueVideo, revueWantsVideo, revueArticleCount } = createRequire(import.meta.url)('./revue-video.js');

const CRF = process.env.REVUE_VIDEO_CRF || '26';

/** Remplit le segment actif puis concatène. `slides` : { png, duration, fill: { x, w, color } }. */
export function encodeSlides(slides, outFile, { ffmpeg = 'ffmpeg' } = {}) {
  if (!slides?.length) throw new Error('aucune diapositive');
  const dir = mkdtempSync(path.join(tmpdir(), 'revue-video-'));
  try {
    const parts = slides.map((s, i) => {
      const part = path.join(dir, `p${String(i).padStart(2, '0')}.mp4`);
      const w = Math.max(1, Math.round(s.fill.w));
      const den = Math.max(0.05, Number(s.duration) - 1 / 30);
      const expr = `min(${w}\\,max(0\\,${w}*t/${den.toFixed(4)}))`;
      const color = '0x' + String(s.fill.color || '#ffffff').replace('#', '');
      execFileSync(ffmpeg, [
        '-y', '-loop', '1', '-i', s.png,
        '-vf', `drawbox=x=${Math.round(s.fill.x)}:y=0:w='${expr}':h=4:color=${color}:t=fill,format=yuv420p`,
        '-t', String(s.duration), '-r', '30',
        '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.0',
        '-pix_fmt', 'yuv420p', '-crf', String(CRF), '-tune', 'stillimage',
        '-an', '-movflags', '+faststart',
        part,
      ], { stdio: ['ignore', 'ignore', 'pipe'] });
      return part;
    });
    const list = path.join(dir, 'list.txt');
    writeFileSync(list, parts.map((p) => `file '${p.replace(/'/g, `'\\''`)}'`).join('\n') + '\n');
    execFileSync(ffmpeg, ['-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', outFile], { stdio: ['ignore', 'ignore', 'pipe'] });
    return { bytes: statSync(outFile).size };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Sonde ffprobe + position de l'atome moov (faststart). */
export function probeVideo(file, { ffprobe = 'ffprobe' } = {}) {
  const raw = execFileSync(ffprobe, ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' });
  const j = JSON.parse(raw);
  const v = (j.streams || []).find((s) => s.codec_type === 'video') || {};
  const buf = readFileSync(file);
  const latin = buf.toString('latin1');
  const moov = latin.indexOf('moov');
  const mdat = latin.indexOf('mdat');
  return {
    codec: v.codec_name || '',
    profile: v.profile || '',
    pix: v.pix_fmt || '',
    tag: v.codec_tag_string || '',
    width: v.width || 0,
    height: v.height || 0,
    duration: Number(j.format?.duration || 0),
    audio: (j.streams || []).some((s) => s.codec_type === 'audio'),
    faststart: moov > 0 && (mdat < 0 || moov < mdat),
    bytes: buf.length,
  };
}

/**
 * Rend les diapositives dans Playwright (polices et logo du site) et écrit
 * revues/<id>/revue.mp4 + revue-video.json. Les PNG intermédiaires ne restent pas.
 */
export async function publishRevueVideo(browser, { id, model, root, port, routeImages }) {
  if (!revueWantsVideo(model)) {
    console.log(`   revue.mp4 non générée (${revueArticleCount(model)} article) : moins de 2 articles, X, Bluesky et Mastodon restent sur les images.`);
    return null;
  }
  const built = renderRevueVideo(model);
  const outDir = path.join(root, 'revues', id);
  const page = await browser.newPage({ viewport: { width: built.width, height: built.height }, deviceScaleFactor: 1 });
  const at = `http://127.0.0.1:${port}/revues/${id}/__video.html`;
  try {
    await page.route(at, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: built.html }));
    if (routeImages) await page.route(/\.(jpe?g|png|webp|avif)(\?.*)?$/i, routeImages);
    await page.goto(at, { waitUntil: 'load', timeout: 60_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 12000); }))));
    });
    console.log('   vidéo (ajustement)', JSON.stringify(await page.evaluate(fitRevueVideo)));
    const shots = page.locator('.rv-page');
    const n = await shots.count();
    if (n !== built.slides.length) throw new Error(`diapositives ${n} ≠ plan ${built.slides.length}`);
    const dir = mkdtempSync(path.join(tmpdir(), 'revue-video-png-'));
    try {
      const slides = [];
      for (let i = 0; i < n; i++) {
        const png = path.join(dir, `s${i}.png`);
        await shots.nth(i).screenshot({ path: png, type: 'png' });
        slides.push({ ...built.slides[i], png });
      }
      const file = path.join(outDir, 'revue.mp4');
      const enc = encodeSlides(slides, file);
      const meta = { id, file: 'revue.mp4', width: built.width, height: built.height, fps: 30, duration: built.duration, slides: n, alt: built.alt, bytes: enc.bytes };
      writeFileSync(path.join(outDir, 'revue-video.json'), JSON.stringify(meta, null, 1) + '\n');
      console.log(`   revue.mp4 (${(enc.bytes / 1024).toFixed(0)} Ko, ${built.duration} s, ${n} diapositives)`);
      return meta;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } finally {
    await page.close();
  }
}
