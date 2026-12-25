/* Image « La une du matin / du soir » du Radar (réseaux sociaux), en français seulement.
 * window.renderUne({ model, format }) dessine la carte puis attend polices et images.
 * model = { slot: { label, dayLabel, kind }, items: [{ title, byline, source, place, sport, credit, hook, images[], focalY, focalX }], sports: [...] }
 * (scripts/social/une-lib.mjs). La une matin/soir : modèle B (couverture plein cadre, pastille de créneau, date avec année,
 * Aussi à la une) sur tous les formats depuis le 28 nov. 2026 : grille 3:4, portrait 4:5, story 9:16, paysage 16:9. Le poster sport conserve l’ancienne grille à barres. Post d’un seul article (format article / article-portrait, modèle v6) : QR vers la fiche le-radar.ca/article/<id>/. Aucun logo d'université. */
(function () {
  'use strict';
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const NB = '\u00A0';
  // « 🄯 » (copyleft, U+1F12F) n'existe dans aucune police du rendu sans tête (rectangle vide dans les images publiées) :
  // un « © » retourné horizontalement, présent partout, le dessine à l'identique.
  const copyleft = () => { const s = el('span', 'cl', '©'); s.setAttribute('aria-label', 'copyleft'); return s; };
  const layoutCredit = (lead) => { const p = el('p', 'ind'); p.append(lead + 'Mise en page ', copyleft(), NB + 'Azdak CC BY 4.0.'); return p; };
  // Ligne d'auteur comme sur le site (style-feed.css .article-byline) : « Par » pâle (--muted, 500), auteur foncé (--ink, 600), média pâle.
  function byline(it) {
    const p = el('p', 'by'); const [who, src] = String(it.byline || '').split(' · ');
    if (src) p.append(el('span', 'lbl', 'Par'), el('span', 'who', who), el('span', 'src', ' · ' + src)); else p.append(el('span', 'who solo', who));
    return p;
  }
  // Couleur de l'établissement (brand-colors.json) ajustée pour un contraste AA (≥ 4,5:1) sur les cartes du thème ; repli : accent du thème.
  const hex = (h) => { const m = String(h || '').match(/^#?([0-9a-f]{6})$/i); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : null; };
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
  const CARD_BG = { clair: [[255, 255, 255], [242, 242, 242]], sombre: [[37, 52, 86], [58, 72, 104]] };
  function aaColor(h, theme) {
    let c = hex(h); if (!c) return '';
    const bgs = CARD_BG[theme] || CARD_BG.clair, to = theme === 'sombre' ? 255 : 0;
    for (let i = 0; i < 40 && bgs.some((b) => ratio(c, b) < 4.6); i++) c = c.map((x) => Math.round(x + (to - x) * 0.08));
    return `rgb(${c.join(',')})`;
  }
  // Même contraste AA, mais on garde la teinte (éviter un gris délavé sur le thème sombre).
  const rgbToHsl = (r, g, b) => {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    if (!d) return [0, 0, l];
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h / 6, s, l];
  };
  const hslToRgb = (h, s, l) => {
    const f = (n) => { const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
    return [f(0), f(8), f(4)];
  };
  function aaBrandColor(h, theme) {
    let c = hex(h); if (!c) return '';
    const bgs = CARD_BG[theme] || CARD_BG.clair, dir = theme === 'sombre' ? 1 : -1;
    let [H, S, L] = rgbToHsl(...c);
    for (let i = 0; i < 80 && bgs.some((b) => ratio(c, b) < 4.6); i++) {
      L = Math.max(0, Math.min(1, L + dir * 0.02));
      c = hslToRgb(H, S, L);
    }
    return `rgb(${c.join(',')})`;
  }
  // Kicker : média dans la couleur d’établissement · sigle dans la couleur normale du kicker.
  function kicker(it) {
    const k = el('p', 'kick');
    if (it.sport) k.append(el('span', 'emo', it.sport));
    const src = String(it.source || '').trim();
    const place = String(it.place || '').trim();
    if (src || place) {
      const line = el('span', 'labs');
      if (src) {
        const media = el('span', 'media', src);
        const c = aaBrandColor(it.placeColor, THEME);
        if (c) media.style.color = c;
        line.append(media);
      }
      if (src && place) line.append(document.createTextNode(NB + '·' + NB));
      if (place) line.append(el('span', 'place', place));
      k.append(line);
    }
    return k.childNodes.length ? k : null;
  }
  function loadFirst(img, urls) {
    return new Promise((resolve) => {
      const list = (urls || []).filter(Boolean); let i = 0, done = false;
      const end = (v) => { if (!done) { done = true; resolve(v); } };
      const next = () => { if (i >= list.length) { end(false); return; } img.src = list[i++]; };
      img.onload = () => end(true); img.onerror = next; next();
      setTimeout(() => end(img.complete && img.naturalWidth > 0), 15000);
    });
  }
  // Recadrage object-fit: cover. focalX / focalY dans [0, 1] (défaut 50 % / defaultY).
  function clamp01(n, fallback) {
    const x = Number(n);
    return Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : fallback;
  }
  function objectPosition(it, defaultY) {
    const fx = clamp01(it && it.focalX, 0.5);
    const fy = clamp01(it && it.focalY, defaultY);
    return `${Math.round(fx * 100)}% ${Math.round(fy * 100)}%`;
  }
  // Une sans article : affiche graphique à la place de la photo (vectorielle, nette à toutes les tailles).
  // Match : diagonale aux couleurs des deux établissements, équipes en grand, heure ou pointage. Radio : logos officiels.
  function artNode(art) {
    const a = el('div', 'art art-' + art.kind);
    if (art.kind === 'match') {
      a.style.setProperty('--ca', art.a.color || '#6c2163'); a.style.setProperty('--cb', art.b.color || '#1f2a44');
      a.append(el('div', 'art-bg'));
      const top = el('p', 'art-kick'); top.append(el('span', 'art-emo', art.emoji), el('span', '', art.sport)); a.append(top);
      const row = el('div', 'art-row');
      const side = (t) => { const d = el('div', 'art-team'); d.append(el('b', '', t.name)); if (t.inst) d.append(el('span', '', t.inst)); return d; };
      const mid = el('div', 'art-mid');
      if (art.score) mid.append(el('b', 'art-score', `${art.score[0]}${NB}–${NB}${art.score[1]}`)); else mid.append(el('b', 'art-vs', 'VS'));
      row.append(side(art.a), mid, side(art.b)); a.append(row);
      const foot = el('p', 'art-when'); foot.append(el('span', 'art-label', art.label), el('span', '', art.when)); a.append(foot);
    } else {
      a.append(el('div', 'art-bg'));
      const head = el('p', 'art-kick'); head.append(el('span', 'art-onair', 'À l’antenne'), el('span', '', 'Radios étudiantes du Québec')); a.append(head);
      const grid = el('div', 'art-logos');
      (art.stations || []).forEach((st) => { const c = el('div', 'art-logo' + (st.on ? ' on' : '')); const im = el('img'); im.alt = st.name; im.src = st.logo; c.append(im, el('span', '', st.name)); grid.append(c); });
      a.append(grid);
    }
    a.ready = Promise.all([...a.querySelectorAll('img')].map((im) => new Promise((r) => { if (im.complete) r(); else { im.onload = r; im.onerror = r; } })));
    return a;
  }
  function photo(it, cls, badge, format) {
    if (it.art) {
      const box = el('div', cls + ' has-art'); const art = artNode(it.art); box.append(art);
      if (badge) box.append(el('span', 'badge', it.art.kind === 'radio' ? 'Radio étudiante' : 'Sport étudiant'));
      box.ready = art.ready.then(() => '');
      return box;
    }
    const box = el('div', cls); const img = el('img'); img.alt = ''; box.append(img);
    if (badge) box.append(el('span', 'badge', badge));
    const credit = String(it.credit || '').replace(/^\s*(?:photo|photos|illustration|crédit|credit)s?\s*:\s*/i, '').replace(/^📸\s*/, '').trim();
    if (credit && badge) box.append(el('span', 'credit', format === 'grille' ? '📸 ' + credit : 'Photo' + NB + ': ' + credit));
    img.style.objectPosition = objectPosition(it, 0.4);
    box.ready = (it.images && it.images.length ? loadFirst(img, it.images) : Promise.resolve(false)).then((ok) => { if (!ok) { img.remove(); box.classList.add('empty'); } return ok ? img.currentSrc || img.src : ''; });
    return box;
  }
  // Une rencontre = deux lignes : « 🏀 Basketball masculin · jeu. 12 nov. » puis les équipes (gagnant d'abord, en gras ; « visite » / « reçoit » pâles).
  // Régate : « Concordia · Championnat canadien de course en flotte », sans verbe « visite ».
  function teamNode(t, cls) {
    const n = el('span', 'tn' + (cls ? ' ' + cls : '')); n.append(el('b', '', t.name));
    if (t.inst) { const i = el('span', 'in', NB + '(' + t.inst + ')'); const c = aaColor(t.color, THEME); if (c) i.style.color = c; n.append(i); }
    return n;
  }
  function match(r) {
    const m = el('div', 'mt' + (r.kind === 'avenir' ? ' next' : ''));
    const h = el('p', 'mh'); h.append(el('span', 'emo', r.emoji), el('span', 'sp', r.sport), el('span', 'dt', ' · ' + r.when)); m.append(h);
    const line = el('p', 'ml');
    if (r.kind === 'resultat') {
      line.append(teamNode(r.teams[0], r.tie ? '' : 'win'), el('span', 'sc' + (r.tie ? '' : ' win'), NB + r.teams[0].score), el('span', 'dash', '–'), el('span', 'sc', r.teams[1].score + NB), teamNode(r.teams[1]));
    } else if (r.event || !r.verb) {
      line.append(teamNode(r.teams[0]), el('span', 'vb', ' · '), el('span', 'ev', r.event || (r.teams[1] && r.teams[1].name) || ''));
      if (r.place) line.append(el('span', 'vb', ' · '), el('span', 'sc', r.place));
    } else {
      line.append(teamNode(r.teams[0]), el('span', 'vb', ' ' + r.verb + ' '), teamNode(r.teams[1]));
    }
    m.append(line); return m;
  }
  // Réduire avant de couper ; si le nom ne tient toujours pas au plancher, il passe sur deux lignes (jamais d'ellipse).
  function fitLine(line, min) {
    const s0 = parseFloat(getComputedStyle(line).fontSize); let s = s0;
    while (line.scrollWidth > line.clientWidth + 1 && s > min) { s -= 0.5; line.style.fontSize = s + 'px'; }
    if (line.scrollWidth > line.clientWidth + 1) { line.style.fontSize = Math.max(min, s0 - 2) + 'px'; line.classList.add('wrap'); }
  }
  function radioRow(x) {
    const r = el('div', 'show'); r.dataset.start = String(x.date || '') + ' ' + String(x.start || '').padStart(5, '0'); const t = el('p', 'st'); t.append(el('span', 'emo', x.emoji), el('span', 'stt', x.title));
    const m = el('p', 'when'); m.append(el('b', 'sta', x.station), document.createTextNode(' · ' + x.when)); r.append(t, m); return r;
  }
  function fit(node, min, lines) {
    // Réduit la police ; au plancher, coupe proprement à `lines` lignes avec « … » (jamais une demi-ligne visible).
    node.style.webkitLineClamp = String(lines); let size = parseFloat(getComputedStyle(node).fontSize);
    while (node.scrollHeight > node.clientHeight + 2 && size > min) { size -= 2; node.style.fontSize = size + 'px'; }
  }
  // Noms d'équipes de l'affiche de match (audit du 28 nov. 2026 : « STINGER / S ») : jamais coupés au milieu d'un mot.
  // La police des deux camps rétrécit ensemble jusqu'à ce que le mot le plus long tienne dans sa colonne ; la coupure
  // reste permise entre les mots (« ROUGE ET OR ») et au trait d'union (« NOTRE-DAME »).
  function fitArtTeams(root, min = 18) {
    const names = [...root.querySelectorAll('.art-team b')];
    if (!names.length) return;
    const over = () => names.some((b) => b.scrollWidth > b.clientWidth + 1);
    let s = Math.min(...names.map((b) => parseFloat(getComputedStyle(b).fontSize)));
    while (over() && s > min) { s -= 1; names.forEach((b) => { b.style.fontSize = s + 'px'; }); }
  }
  // Lignes « Sport étudiant » sous l'affiche : une ligne chacune ; la police rétrécit avant toute ellipse.
  function fitQuietRows(root, min = 20) {
    root.querySelectorAll('.ig-also.quiet h3').forEach((h) => {
      let s = parseFloat(getComputedStyle(h).fontSize);
      while ((h.scrollHeight > h.clientHeight + 1 || h.scrollWidth > h.clientWidth + 1) && s > min) { s -= 1; h.style.fontSize = s + 'px'; }
    });
  }
  let THEME = 'clair';
  function brandBarGrille() {
    const bar = el('div', 'ig-brand'); const logo = el('img'); logo.src = '../assets/icon.svg'; logo.alt = '';
    bar.append(logo, el('span', 'wm', 'LE\u2011RADAR.ca'));
    bar.ready = new Promise((r) => { if (logo.complete) r(); else { logo.onload = r; logo.onerror = r; } });
    return bar;
  }
  function brandBarArticle() {
    const bar = el('div', 'ig-brand');
    const logo = el('img'); logo.src = '../assets/icon.svg'; logo.alt = '';
    const text = el('div', 'ig-brand-text');
    text.append(el('span', 'wm', 'LE\u2011RADAR.ca'));
    const motto = el('p', 'ig-motto');
    motto.append(
      el('span', 'lead', 'Journaux, radios et sports étudiants du Québec, '),
      el('span', 'tag', 'réunis au même endroit'),
    );
    text.append(motto);
    bar.append(logo, text);
    bar.ready = new Promise((r) => { if (logo.complete) r(); else { logo.onload = r; logo.onerror = r; } });
    return bar;
  }
  function igKicker(label, dayLabel) {
    const k = el('p', 'ig-kicker');
    k.append(el('span', 'slot', label || ''));
    if (dayLabel) k.append(el('span', 'mid', ' · '), el('span', 'date', dayLabel));
    return k;
  }
  // Post d’un seul article : le kicker porte le nom du média (couleur
  // d’établissement si elle est connue), puis la date avec l’année.
  // Jamais le libellé d’un créneau de une (« La une du soir »).
  function igArticleKicker(it, dayLabel) {
    const k = el('p', 'ig-kicker');
    const src = String(it && it.source || '').trim();
    if (src) {
      const media = el('span', 'media', src);
      const c = aaBrandColor(it && it.placeColor, THEME);
      if (c) media.style.color = c;
      k.append(media);
    }
    if (dayLabel) {
      if (src) k.append(el('span', 'mid', ' · '));
      k.append(el('span', 'date', dayLabel));
    }
    return k;
  }
  // QR uniquement vers une fiche Radar (le-radar.ca/article/<id>/). Pas de QR sinon (sport, URL absente ou étrangère).
  function articleQrUrl(u) {
    const s = String(u || '').trim();
    return /^https:\/\/le-radar\.ca\/article\/[0-9a-f]+\/$/i.test(s) ? s : '';
  }
  function igQr(url, lead) {
    const wrap = el('div', 'ig-qr');
    wrap.dataset.url = url;
    const api = (typeof qrcodegen !== 'undefined' && qrcodegen.QrCode) ? qrcodegen.QrCode : null;
    if (api) {
      const qr = api.encodeText(url, api.Ecc.QUARTILE);
      const n = qr.size, quiet = 3, dim = n + quiet * 2;
      const c = document.createElement('canvas');
      c.width = dim; c.height = dim;
      const ctx = c.getContext('2d', { alpha: false });
      ctx.fillStyle = '#F1F2F4'; ctx.fillRect(0, 0, dim, dim);
      ctx.fillStyle = '#0E0F12';
      for (let row = 0; row < n; row += 1) {
        for (let col = 0; col < n; col += 1) {
          if (qr.getModule(col, row)) ctx.fillRect(col + quiet, row + quiet, 1, 1);
        }
      }
      wrap.append(c);
    }
    // Sujet à droite : on plaque le QR plus haut et plus à droite, toujours dans ce coin, pour éviter le sujet.
    const fx = Number.isFinite(lead && lead.focalX) ? lead.focalX : 0.5;
    if (fx >= 0.6) { wrap.style.top = '180px'; wrap.style.right = '24px'; }
    return wrap;
  }
  function fitTitle(node, floor) {
    let size = parseFloat(getComputedStyle(node).fontSize);
    while (node.scrollHeight > node.clientHeight + 2 && size > floor) { size -= 2; node.style.fontSize = size + 'px'; }
  }
  // Réduit le titre seulement s’il dépasse le nombre de lignes prévu (line-clamp).
  // On ne se fie pas à clientHeight : avec -webkit-box, le dépassement des descendantes
  // (souvent 8–15 px) ferait descendre le corps jusqu’au plancher pour un titre de 3 lignes.
  function fitArticleTitle(node, floor) {
    const lines = parseInt(getComputedStyle(node).webkitLineClamp, 10) || 3;
    let size = parseFloat(getComputedStyle(node).fontSize);
    const overflow = () => {
      const lh = parseFloat(getComputedStyle(node).lineHeight) || size * 1.05;
      return node.scrollHeight > lines * lh + Math.max(8, size * 0.25);
    };
    while (overflow() && size > floor) { size -= 2; node.style.fontSize = size + 'px'; }
  }
  // Coupe gloutonne puis rééquilibre : on évite une dernière ligne trop courte
  // (« pays » / « le pays ») en reprenant un mot à la ligne précédente.
  function balanceTitle(node) {
    const text = String(node.textContent || '').replace(/\s+/g, ' ').trim();
    const words = text.split(' ');
    if (words.length < 4) return;
    const probe = el('span');
    const cs = getComputedStyle(node);
    probe.style.cssText = `position:absolute;left:-9999px;white-space:nowrap;font-weight:${cs.fontWeight};font-size:${cs.fontSize};font-family:${cs.fontFamily};font-style:${cs.fontStyle};letter-spacing:${cs.letterSpacing};`;
    document.body.append(probe);
    const widthOf = (s) => { probe.textContent = s; return probe.getBoundingClientRect().width; };
    const maxW = node.clientWidth;
    const wrap = () => {
      const lines = [];
      let cur = [];
      for (const w of words) {
        const trial = cur.length ? `${cur.join(' ')} ${w}` : w;
        if (cur.length && widthOf(trial) > maxW + 0.5) { lines.push(cur); cur = [w]; }
        else cur.push(w);
      }
      if (cur.length) lines.push(cur);
      return lines;
    };
    const lines = wrap();
    while (lines.length >= 2 && lines[lines.length - 1].length <= 2 && lines[lines.length - 2].length >= 3) {
      lines[lines.length - 1].unshift(lines[lines.length - 2].pop());
    }
    probe.remove();
    if (lines.length < 2) return;
    node.replaceChildren(...lines.flatMap((ln, i) => (i ? [el('br'), document.createTextNode(ln.join(' '))] : [document.createTextNode(ln.join(' '))])));
  }
  // Noms des auteurs pour le post d’un seul article, sans le média (déjà sur ig-media).
  function igAuthors(it) {
    const raw = String(it.byline || '').trim();
    if (!raw) return '';
    const [who, src] = raw.split(' · ');
    const name = (src ? who : raw).trim();
    const media = String(it.source || '').trim();
    if (!name || name.toLowerCase() === media.toLowerCase()) return '';
    return name;
  }
  function isIllustrationCredit(credit) {
    return /^\s*illustration\b/i.test(String(credit || ''));
  }
  function plainCredit(credit) {
    return String(credit || '').replace(/^\s*(?:photo|photos|illustration|crédit|credit)s?\s*:\s*/i, '').replace(/^📸\s*/, '').trim();
  }
  // Une Instagram régulière 3:4 (modèle B) : couverture, pastille, date avec année, jusqu’à 2 autres titres.
  // Même modèle pour chaque réseau, ajusté au format : grille 3:4 (Instagram), portrait 4:5 (X, Bluesky, Mastodon, Tumblr,
  // Facebook, LinkedIn), story 9:16 (Instagram et Facebook : marque et texte hors des zones couvertes par l'interface),
  // paysage 16:9 (aperçu). Nombre de titres « Aussi à la une » selon la place.
  const UNE_B_ALSO = { grille: 2, portrait: 2, story: 3, paysage: 0 };
  const UNE_B_QUIET = { grille: 4, portrait: 4, story: 6, paysage: 2 };
  async function renderGrilleUne(card, model, format = 'grille') {
    const items = model.items || [];
    const lead = items[0] || { title: '', images: [] };
    const illustration = isIllustrationCredit(lead.credit);
    // lead-photo / lead-illustration : pas la classe .photo (marges négatives du portrait).
    card.className = 'card grille une-b fmt-' + format + ' ' + (illustration ? 'lead-illustration' : 'lead-photo');
    const root = el('div', 'ig');
    const full = el('div', 'ig-photo-full'); const imgFull = el('img'); imgFull.alt = ''; full.append(imgFull);
    const well = el('div', 'ig-photo-well'); const imgWell = el('img'); imgWell.alt = ''; well.append(imgWell);
    imgFull.style.objectPosition = objectPosition(lead, 0.40);
    const brand = brandBarArticle();
    const top = el('header', 'ig-top'); top.append(brand);
    const bottom = el('div', 'ig-bottom');
    const kicker = el('div', 'ig-kicker-row');
    kicker.append(el('span', 'ig-pill', model.slot.label || ''));
    const day = model.slot.dayLabelYear || model.slot.dayLabel || '';
    if (day) kicker.append(el('span', 'ig-date', day));
    bottom.append(kicker);
    const title = el('h1', 'ig-title', lead.title || ''); bottom.append(title);
    const authors = igAuthors(lead);
    if (authors) { const by = el('p', 'ig-by'); by.append(el('span', 'lbl', 'Par' + '\u00A0'), el('span', 'who', authors)); bottom.append(by); }
    if (lead.source) bottom.append(el('p', 'ig-media', lead.source));
    const credit = plainCredit(lead.credit);
    if (credit) bottom.append(el('p', 'ig-credit', '📸 ' + credit));
    const extra = items.slice(1, 1 + (UNE_B_ALSO[format] ?? 2));
    const thumbs = [];
    // Une sans article : sous la photo, le contenu réel du créneau (matchs, sinon émissions de radio), 4 lignes au plus.
    if (lead.quiet) {
      const S = model.sports || {}; const sp = [...(S.results || []), ...(S.next || [])];
      // L'heure en grand à gauche (« 18 h »), comme sur les affiches « Game Day » ; l'émoji du sport pour un résultat (ni « Final » ni « Terminé »).
      const hourOf = (t) => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? `${Number(m[1])}${NB}h${m[2] !== '00' ? NB + m[2] : ''}` : ''; };
      const tn = (t) => t ? t.name + (t.inst ? NB + '(' + t.inst + ')' : '') : '';
      const rows = sp.length
        ? sp.slice(0, UNE_B_QUIET[format] || 4).map((r) => ({ emo: r.kind === 'resultat' ? r.emoji || '🏅' : hourOf(r.time) || r.emoji, h: r.kind === 'resultat' ? `${tn(r.teams[0])} ${r.teams[0].score}–${r.teams[1].score} ${tn(r.teams[1])}` : r.event ? `${tn(r.teams[0])} · ${r.event}` : `${tn(r.teams[0])} ${r.verb || 'contre'} ${tn(r.teams[1])}`, sub: `${r.emoji ? r.emoji + ' ' : ''}${r.sport} · ${r.kind === 'resultat' && r.date && r.date !== model.slot.day ? String(r.when || '') : String(r.when || '').split(' · ')[0]}` }))
        : (model.radio || []).slice(0, UNE_B_QUIET[format] || 4).map((x) => ({ emo: (String(x.when || '').split(' · ').pop()) || '📻', h: x.title, sub: x.station }));
      if (rows.length) {
        const also = el('div', 'ig-also quiet');
        also.append(el('h2', '', sp.length ? ((S.results || []).length ? 'Sport étudiant' : 'Prochains matchs') : 'À l’écoute · radio étudiante'));
        rows.forEach((x) => { const row = el('div', 'ig-also-item'); row.append(el('span', 'num', x.emo)); const meta = el('div', 'meta'); meta.append(el('h3', '', x.h), el('p', 'oby', x.sub)); row.append(meta); also.append(row); });
        bottom.append(also);
      }
    }
    if (extra.length) {
      const also = el('div', 'ig-also'); also.append(el('h2', '', 'Aussi à la une'));
      extra.forEach((it, i) => {
        const row = el('div', 'ig-also-item');
        row.append(el('span', 'num', String(i + 2)));
        const thumb = el('div', 'thumb'); const tImg = el('img'); tImg.alt = ''; thumb.append(tImg); row.append(thumb);
        const meta = el('div', 'meta');
        meta.append(el('h3', '', it.title || ''));
        const au = igAuthors(it);
        const oby = [au ? ('Par ' + au) : '', it.source || ''].filter(Boolean).join(' · ');
        if (oby) meta.append(el('p', 'oby', oby));
        row.append(meta); also.append(row);
        thumbs.push((it.images && it.images.length ? loadFirst(tImg, it.images) : Promise.resolve(false)).then((ok) => { if (!ok) tImg.remove(); return ok; }));
      });
      bottom.append(also);
    }
    let artReady = null;
    if (lead.art) { card.classList.add('quiet-art'); const art = artNode(lead.art); full.textContent = ''; full.append(art); well.remove(); artReady = art.ready; }
    root.append(full, well, el('div', 'ig-veil-top'), el('div', 'ig-veil-bot'), top, bottom);
    card.append(root);
    if (artReady) await artReady;
    const sources = lead.art ? [] : (lead.images && lead.images.length) ? lead.images : [];
    const ok = await (sources.length
      ? Promise.all([loadFirst(imgFull, sources), loadFirst(imgWell, sources)]).then((r) => r[0])
      : Promise.resolve(false));
    if (!ok && !lead.art) { imgFull.remove(); imgWell.remove(); full.classList.add('empty'); well.classList.add('empty'); }
    await Promise.all([document.fonts.ready, brand.ready, ...thumbs]);
    fitArtTeams(card);
    fitQuietRows(card);
    fitTitle(title, format === 'paysage' ? 30 : 44);
    // Trop serré (titre très long, petit format) : on retire des titres « Aussi à la une » plutôt que de déborder.
    const alsoB = bottom.querySelector('.ig-also:not(.quiet)');
    while (alsoB && (card.scrollHeight > card.clientHeight + 2 || bottom.scrollHeight > bottom.clientHeight + 2 || bottom.getBoundingClientRect().top < top.getBoundingClientRect().bottom)) {
      const rows = alsoB.querySelectorAll('.ig-also-item');
      if (rows.length <= 1) { alsoB.remove(); break; }
      rows[rows.length - 1].remove();
    }
    const overflow = card.scrollHeight > card.clientHeight + 2 || bottom.scrollHeight > bottom.clientHeight + 2;
    // Une sans article : on retire des lignes plutôt que de déborder.
    const qa = bottom.querySelector('.ig-also.quiet');
    while (qa && qa.querySelectorAll('.ig-also-item').length > 2 && (card.scrollHeight > card.clientHeight + 2 || bottom.scrollHeight > bottom.clientHeight + 2)) qa.lastChild.remove();
    const overflowQ = card.scrollHeight > card.clientHeight + 2 || bottom.scrollHeight > bottom.clientHeight + 2;
    const clash = bottom.getBoundingClientRect().top < top.getBoundingClientRect().bottom - 2;
    const shownAlso = bottom.querySelectorAll('.ig-also:not(.quiet) .ig-also-item').length;
    const quietRows = qa ? qa.querySelectorAll('.ig-also-item').length : 0;
    return { shown: 1 + shownAlso, photo: ok, sports: qa && (model.sports?.results?.length || model.sports?.next?.length) ? quietRows : 0, sportsDetail: qa ? `${quietRows} ligne(s) sous la photo` : 'aucun', radio: 0, overflow: (qa ? overflowQ : overflow) || clash };
  }
  // Poster sport Instagram 3:4 : ancienne grille à barres (inchangée).
  async function renderGrille(card, model) {
    if (model.poster !== 'sport') return renderGrilleUne(card, model);
    card.className = 'card grille';
    const root = el('div', 'ig');
    const top = el('div', 'ig-edge'); top.append(el('span', '', model.slot.dayLabel || ''));
    const safe = el('div', 'ig-safe');
    const brand = brandBarGrille();
    const bottom = el('div', 'ig-edge'); bottom.append(el('span', '', model.slot.label || ''));
    const copy = el('div', 'ig-copy');
    copy.append(el('p', 'ig-kicker', model.slot.label || 'Résultats'));
    (model.results || []).slice(0, 3).forEach((r) => {
      const row = el('div', 'ig-match');
      row.append(el('p', 'ig-sport', [r.emoji, r.sport].filter(Boolean).join(' ')));
      const line = el('p', 'ig-line');
      line.append(el('span', '', r.a), el('span', 'sc', '  ' + r.as), el('span', '', ' – '), el('span', 'sc', r.bs + '  '), el('span', '', r.b));
      row.append(line); copy.append(row);
    });
    if (model.media) copy.append(el('p', 'ig-media', model.media));
    safe.append(brand, copy);
    root.append(top, safe, bottom); card.append(root);
    await Promise.all([document.fonts.ready, brand.ready]);
    copy.querySelectorAll('.ig-line').forEach((n) => { let s = parseFloat(getComputedStyle(n).fontSize); while (n.scrollWidth > n.clientWidth + 1 && s > 28) { s -= 1; n.style.fontSize = s + 'px'; } });
    return { shown: (model.results || []).length, photo: false, sports: (model.results || []).length, radio: 0, overflow: card.scrollHeight > card.clientHeight + 2 || safe.scrollHeight > safe.clientHeight + 2 };
  }
  // Post d’un seul article (modèle v6) : photo pleine page, slogan, kicker (média + année), auteurs, QR, recadrage focalX.
  async function renderArticle(card, model, format) {
    card.className = format === 'article-portrait' ? 'card article-portrait' : 'card article';
    // Voile sombre sur la photo : les couleurs d’établissement sont ajustées pour le contraste sur fond sombre.
    THEME = 'sombre';
    const root = el('div', 'ig');
    const safe = el('div', 'ig-safe');
    const brand = brandBarArticle();
    const lead = model.items[0];
    const photoBox = el('div', 'ig-photo'); const img = el('img'); img.alt = ''; photoBox.append(img);
    img.style.objectPosition = objectPosition(lead, 0.44);
    const copy = el('div', 'ig-copy');
    const day = model.slot.dayLabelYear || model.slot.dayLabel || '';
    copy.append(igArticleKicker(lead, day));
    const title = el('h1', 'ig-title', lead.title || ''); copy.append(title);
    const authors = igAuthors(lead);
    if (authors) { const by = el('p', 'ig-by'); by.append(el('span', 'lbl', 'Par' + '\u00A0'), el('span', 'who', authors)); copy.append(by); }
    const credit = String(lead.credit || '').replace(/^\s*(?:photo|photos|illustration|crédit|credit)s?\s*:\s*/i, '').replace(/^📸\s*/, '').trim();
    if (credit) copy.append(el('p', 'ig-credit', '📸 ' + credit));
    safe.append(brand, copy);
    const qrUrl = articleQrUrl(lead.pageUrl);
    if (qrUrl) root.append(igQr(qrUrl, lead));
    root.append(photoBox, el('div', 'ig-veil-top'), el('div', 'ig-veil-bot'), safe);
    card.append(root);
    const ok = await (lead.images && lead.images.length ? loadFirst(img, lead.images) : Promise.resolve(false));
    if (!ok) { img.remove(); photoBox.classList.add('empty'); }
    await Promise.all([document.fonts.ready, brand.ready]);
    fitArticleTitle(title, 60);
    balanceTitle(title);
    const overflow = card.scrollHeight > card.clientHeight + 2 || safe.scrollHeight > safe.clientHeight + 2 || copy.scrollHeight > copy.clientHeight + 2;
    return { shown: 1, photo: ok, sports: 0, radio: 0, overflow };
  }
  // Story « Jour de match » (scripts/social/match-story-run.mjs) : une affiche 9:16 plein cadre par match, sans liste ni radio.
  // Diagonale aux couleurs des deux établissements (visiteur en haut, hôte en bas), logos d'équipes seulement s'ils sont déposés
  // dans assets/logos/teams/. Rien d'essentiel dans les 150 px du haut ni les 250 px du bas (interface d'Instagram et de Facebook).
  // Variante TikTok (format « match-tiktok », carrousel « Matchs du jour », 28 nov. 2026, Charles) : mêmes contenus, placés hors
  // de l'interface de TikTok (barre de recherche en haut, compte et légende en bas, colonne d'actions à droite).
  async function renderMatchStory(card, model, tiktok = false) {
    const m = model.match; card.className = 'card match-story' + (tiktok ? ' ms-tiktok' : '');
    const list0 = m.clubs || m.rows || [];
    if (m.kind === 'more') { list0.push({ color: '#6c2163' }, { color: '#1f2a44' }); }
    const ca = m.away ? m.away.color : (list0[0] || {}).color, cb = m.home ? m.home.color : (list0[1] || {}).color;
    card.style.setProperty('--ca', ca || '#6c2163'); card.style.setProperty('--cb', cb || '#1f2a44');
    card.append(el('div', 'ms-bg'));
    const top = el('header', 'ms-top'); const li = el('img', 'logo'); li.src = '../assets/icon.svg'; li.alt = '';
    const brand = el('div', 'brand'); brand.append(li, el('span', 'wm', 'LE\u2011RADAR.ca'));
    top.append(brand, el('span', 'ms-pill', 'Jour de match')); card.append(top);
    const kick = el('p', 'ms-kick'); kick.append(el('span', 'art-emo', m.emoji), el('span', '', m.sport)); card.append(kick);
    const imgs = [];
    if (m.circuit) {
      const c = el('p', 'ms-circuit');
      if (m.circuitLogo) { const im = el('img'); im.alt = ''; im.src = m.circuitLogo; c.append(im); imgs.push(im); }
      c.append(el('span', '', m.circuitText || m.circuit)); card.append(c);
    }
    if (m.kind === 'more') {
      // Listes de matchs : « Aussi aujourd'hui » (jour chargé), « Résultats récents » et « À venir » (jour sans match).
      // Refait le 30 nov. 2026 (Charles : « mélangeant et illisible ») : la date chevauchait les équipes. Désormais, un
      // en-tête par jour, l'heure dans une colonne mesurée, une équipe par ligne, le pointage dans sa colonne, et tout
      // dans le flux (rien en position absolue dans la liste) : un nom long allonge sa ligne, il ne recouvre jamais rien.
      card.classList.add('ms-regatta', 'ms-more'); top.lastChild.textContent = m.pill || m.title || 'Aussi aujourd’hui';
      card.append(el('h1', 'ms-event', m.heading || `${m.count}${NB}autre${m.count > 1 ? 's' : ''} match${m.count > 1 ? 's' : ''}`), el('p', 'ms-format', m.sub || 'Horaire du jour'));
      const res = m.list === 'resultats';
      const list = el('div', 'ms-list ' + (res ? 'ms-res' : 'ms-sched'));
      const groups = new Map();
      m.items.forEach((x) => { const k = x.day || ''; if (!groups.has(k)) groups.set(k, { label: x.dayLabel || '', rows: [] }); groups.get(k).rows.push(x); });
      for (const g of groups.values()) {
        // Un seul jour sur une page « Résultats » ou « À venir » : il est déjà le sous-titre, pas d'en-tête en double.
        const sec = el('section', 'ms-grp'); if (g.label && !(m.list && groups.size === 1)) sec.append(el('h2', 'ms-gday', g.label));
        for (const x of g.rows) {
          const row = el('div', 'ms-row'); if (!res) row.append(el('b', 'ms-t', x.time || ''));
          const body = el('div', 'ms-body');
          const num = (v) => /^\d+$/.test(String(v));
          const win = res && num(x.sa) && num(x.sb) && Number(x.sa) !== Number(x.sb) ? (Number(x.sa) > Number(x.sb) ? 'a' : 'b') : '';
          const tl = (name, score, side, verb) => { const p = el('p', 'ms-tl' + (win && win !== side ? ' lose' : '')); if (verb) p.append(el('span', 'ms-vb', verb + NB)); p.append(el('span', 'ms-tn', name)); if (res && score !== undefined && score !== '') p.append(el('b', 'ms-sc', score)); return p; };
          body.append(tl(x.a || x.text || '', x.sa, 'a'));
          if (x.b) body.append(tl(x.b, x.sb, 'b', res ? '' : x.verb));
          body.append(el('small', 'ms-sp', `${x.emoji ? x.emoji + ' ' : ''}${x.sport || ''}`));
          row.append(body); sec.append(row);
        }
        list.append(sec);
      }
      if (m.extra) list.append(el('p', 'ms-extra', `et ${m.extra} autre${m.extra > 1 ? 's' : ''} sur le‑radar.ca/sports`));
      card.append(list);
    }
    if (m.kind === 'regatta-results') {
      // Résultats de régate : classement final des clubs québécois, place en gros (podium doré, argent, bronze), effectif à côté.
      card.classList.add('ms-regatta', 'ms-results'); top.lastChild.textContent = 'Résultats';
      card.append(el('h1', 'ms-event', m.event), el('p', 'ms-format', `Classement final · ${m.field} équipes`));
      const list = el('div', 'ms-clubs');
      m.rows.forEach((c) => {
        const row = el('div', 'ms-club ms-rank' + (c.podium ? ' p' + c.place : '')); if (c.color) row.style.setProperty('--cc', c.color);
        const pl = el('div', 'ms-place'); pl.append(el('b', '', c.placeLabel), el('small', '', '/' + c.field)); row.append(pl);
        if (c.logo) { const im = el('img'); im.alt = ''; im.src = c.logo; row.append(im); imgs.push(im); }
        const nm = el('div', 'ms-nm'); nm.append(el('b', '', c.name)); if (c.crew) nm.append(el('small', '', c.crew)); row.append(nm);
        if (c.inst) row.append(el('span', '', c.inst)); list.append(row);
      });
      if (m.more) list.append(el('div', 'ms-club more', `et ${m.more} autre${m.more > 1 ? 's' : ''} équipage${m.more > 1 ? 's' : ''} du Québec`));
      card.append(list);
    }
    if (m.kind === 'regatta') {
      card.classList.add('ms-regatta'); top.lastChild.textContent = 'Jour de régate';
      card.append(el('h1', 'ms-event', m.event), el('p', 'ms-format', 'Régate · classement par place'));
      const list = el('div', 'ms-clubs');
      m.clubs.forEach((c) => {
        const row = el('div', 'ms-club'); if (c.color) row.style.setProperty('--cc', c.color);
        if (c.logo) { const im = el('img'); im.alt = ''; im.src = c.logo; row.append(im); imgs.push(im); }
        row.append(el('b', '', c.name)); if (c.inst) row.append(el('span', '', c.inst)); list.append(row);
      });
      if (m.more) list.append(el('div', 'ms-club more', `et ${m.more} autre${m.more > 1 ? 's' : ''} club${m.more > 1 ? 's' : ''} du Québec`));
      card.append(list);
    }
    const side = (t, cls) => {
      const d = el('div', 'ms-team ' + cls);
      // Logo (s'il est déposé) dans l'espace libre de son camp, de part et d'autre du VS : le titrage garde toute sa taille.
      if (t.logo) { const w = el('div', 'ms-logo ' + cls); const im = el('img'); im.alt = ''; im.src = t.logo; w.append(im); card.append(w); imgs.push(im); }
      d.append(el('b', 'ms-name', t.name)); if (t.inst) d.append(el('span', 'ms-inst', t.inst));
      return d;
    };
    if (m.kind === 'match') card.append(side(m.away, 'away'), el('b', 'ms-vs', 'VS'), side(m.home, 'home'));
    const when = el('div', 'ms-when'); if (m.kind === 'more') when.append(el('span', 'ms-day', m.day)); else when.append(el('b', 'ms-hour' + (m.hour ? '' : ' long'), m.kind === 'regatta-results' ? 'Final' : m.hour || (m.kind === 'regatta' ? 'Toute la journée' : m.dayShort)), el('span', 'ms-day', m.range || m.day)); if (m.where) when.append(el('span', 'ms-where', m.where)); if (m.venue) when.append(el('span', 'ms-venue', m.venue));
    if (m.kind !== 'more') card.append(when);
    // Pied : mêmes crédits que les autres visuels sociaux (nom complet + mention), en petit ; source des données sportives.
    // Plus de « N de N » sur l'affiche (29 nov. 2026, Charles) : ça créait de la confusion avec la barre d'Instagram,
    // et le total ne restait pas juste si une page était retirée. L'index interne sert encore à l'ordre et à l'espacement Buffer.
    const foot = el('footer', 'ms-foot');
    // Petite marque centrée juste au-dessus des crédits (icône + « LE‑RADAR.ca »), comme le pied des autres visuels.
    const fm = el('p', 'ms-fmark'); const fi = el('img'); fi.src = '../assets/icon.svg'; fi.alt = ''; fm.append(fi, el('span', 'wm', 'LE\u2011RADAR.ca')); foot.append(fm);
    foot.append(el('span', 'full', 'Le Réseau Académique de Découverte et d’Agrégation de Ressources'));
    // Crédits complets (match-story-lib.mjs → storyCredits) : données, titulaires des logos affichés, autorisations ; puis
    // indépendance et mise en page (pas de crédit de police, choix de Charles).
    const cr = m.credits || { data: `Calendrier : ${String(m.kind).startsWith('regatta') ? 'CICSA' : 'RSEQ'}`, logos: [], notes: [] };
    const l1 = el('p', 'ind');
    l1.textContent = [cr.data + '.', cr.logos.length ? `Logos : ${cr.logos.join(', ')}, propriété de leurs titulaires.` : '', ...cr.notes].filter(Boolean).join(' ');
    foot.append(l1, layoutCredit('Projet indépendant, sans affiliation. '));
    card.append(foot);
    await Promise.all(imgs.map((im) => new Promise((r) => { if (im.complete) r(); else { im.onload = r; im.onerror = () => { (im.parentNode.classList.contains('ms-logo') ? im.parentNode : im).remove(); r(); }; } })));
    // Logos d'équipes : les deux ou aucun. Un logo introuvable au chargement retire aussi l'autre.
    for (const w of card.querySelectorAll('.ms-logo')) if (!w.querySelector('img')?.naturalWidth) w.remove(); // image déjà en échec
    const teamLogos = [...card.querySelectorAll('.ms-logo')];
    if (m.kind === 'match' && teamLogos.length === 1) teamLogos[0].remove();
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    // Noms longs : la police rétrécit jusqu'à tenir sur deux lignes au plus (jamais d'ellipse).
    // Listes : titre sur une ligne (« Résultats récents », « Prochains matchs », « 9 autres matchs »).
    const ev = card.querySelector('.ms-event');
    if (ev && m.kind === 'more') { let f = 96; const one = () => ev.getBoundingClientRect().height <= f * 1.25; while (f > 56 && !one()) { f -= 4; ev.style.fontSize = f + 'px'; } }
    else if (ev) { let f = 104; while (f > 56 && ev.getBoundingClientRect().bottom > (tiktok ? 700 : 715)) { f -= 4; ev.style.fontSize = f + 'px'; } }
    // Clubs de voile : un nom par ligne, la police rétrécit pour tenir (jamais coupé).
    // Listes de matchs : mesure réelle. La liste occupe l'espace entre le sous-titre et le pied ; une seule taille de police
    // pour toute la liste (lisible au téléphone : 30 px au moins pour les équipes), la plus grande qui tient : chaque équipe
    // sur une ligne, la colonne de l'heure à la largeur de l'heure la plus longue. Si un nom ne tient pas à 30 px, il passe à
    // la ligne (bloc entier, jamais coupé au tiret) ; la ligne s'allonge, rien ne se chevauche.
    const ml = card.querySelector('.ms-list');
    if (ml) {
      const cb0 = card.getBoundingClientRect().top;
      const fmt = card.querySelector('.ms-format'), ft0 = card.querySelector('.ms-foot');
      const top0 = Math.ceil(fmt.getBoundingClientRect().bottom - cb0) + 34;
      const bottom0 = (tiktok ? 1640 : 1650) - 16;
      ml.style.top = top0 + 'px'; ml.style.height = (bottom0 - top0) + 'px';
      const times = [...ml.querySelectorAll('.ms-t')];
      const lines = [...ml.querySelectorAll('.ms-tl')];
      const apply = (f) => {
        ml.style.setProperty('--fs', f + 'px');
        if (times.length) { ml.style.setProperty('--tw', 'auto'); const w = Math.max(0, ...times.map((t) => { t.style.width = 'max-content'; const r = t.getBoundingClientRect().width; t.style.width = ''; return r; })); ml.style.setProperty('--tw', Math.ceil(w) + 'px'); }
      };
      // Le nom (.ms-tn) rétrécit dans sa ligne flexible : on le mesure lui aussi, sinon il passe sous le pointage sans que
      // la ligne paraisse trop large (30 nov. 2026 : « Cyclones (Lanaudière à L’Assomption) » sur le « 0 »).
      const over = (p) => p.scrollWidth > p.clientWidth + 1 || [...p.querySelectorAll('.ms-tn')].some((n) => n.scrollWidth > n.clientWidth + 1);
      const wide = () => lines.some(over);
      const tall = () => ml.scrollHeight > ml.clientHeight + 1;
      let f = 52; apply(f);
      while (f > 30 && (wide() || tall())) { f -= 1; apply(f); }
      if (wide()) lines.forEach((p) => { if (over(p)) p.classList.add('wrap'); });
      while (f > 26 && tall()) { f -= 1; apply(f); }
      ml.dataset.fs = String(f);
    }
    // La date suit la liste (lignes sur deux lignes : la liste s'allonge), jamais par-dessus.
    // Vaut aussi pour les régates (28 nov. 2026 : « et 1 autre club » passait sous « Toute la journée »).
    { const sel = '.ms-regatta'; const ls = card.querySelector(sel + ' .ms-clubs'), wh = card.querySelector(sel + ' .ms-when'); const last = ls && ls.lastElementChild;
      if (last && wh) { const cb = card.getBoundingClientRect().top, bottom = last.getBoundingClientRect().bottom - cb; if (bottom + 20 > parseFloat(getComputedStyle(wh).top)) wh.style.top = Math.ceil(bottom + 20) + 'px'; } }
    card.querySelectorAll('.ms-club:not(.ms-line) > b, .ms-club:not(.ms-line) .ms-nm b').forEach((b) => { let f = 52; while (f > 30 && b.scrollWidth > b.clientWidth + 1) { f -= 2; b.style.fontSize = f + 'px'; } });
    card.querySelectorAll('.ms-name').forEach((n) => { let f = parseFloat(getComputedStyle(n).fontSize); const lh = () => parseFloat(getComputedStyle(n).lineHeight) || f; while (f > 56 && (n.scrollWidth > n.clientWidth + 1 || n.clientHeight > lh() * 2 + 2)) { f -= 4; n.style.fontSize = f + 'px'; } });
    // Le pied (marque puis crédits) suit le bloc date et lieu, jamais par-dessus.
    if (m.kind !== 'more') { const wh = card.querySelector('.ms-when'), ft = card.querySelector('.ms-foot'), cb = card.getBoundingClientRect().top;
      const bottom = wh.getBoundingClientRect().bottom - cb, first = ft.firstElementChild.getBoundingClientRect().top - cb;
      if (bottom + 12 > first) { ft.style.top = Math.ceil(bottom + 12) + 'px'; ft.style.bottom = 'auto'; ft.style.height = 'auto'; ft.style.justifyContent = 'flex-start'; } }
    const overflow = [...card.children].some((c) => c.getBoundingClientRect().bottom > 1920 || c.scrollWidth > c.clientWidth + 2) || !!(ml && ml.scrollHeight > ml.clientHeight + 1);
    return { overflow, shown: 0, sports: 1, sportsDetail: m.kind === 'regatta' ? m.event : m.sport, radio: 0, photo: false, logos: imgs.filter((i) => i.isConnected).length };
  }
  window.renderUne = async function renderUne({ model, format }) {
    const card = document.getElementById('card'); card.textContent = '';
    if (format === 'match-story') return renderMatchStory(card, model);
    if (format === 'match-tiktok') return renderMatchStory(card, model, true);
    if (format === 'grille') return renderGrille(card, model);
    if (format === 'article' || format === 'article-portrait') return renderArticle(card, model, format);
    if (format !== 'portrait' && format !== 'story' && format !== 'paysage') throw new Error('format inconnu : ' + format);

    // La une du matin et du soir : modèle B (Instagram) sur tous les réseaux, mis en page pour chaque format
    // (portrait 4:5, story 9:16, paysage 16:9). L'ancien gabarit « Verre » (sport, radio, Aussi à la une en cartes) est retiré
    // (demande de Charles, 28 nov. 2026 : « on utilise le format Instagram partout »).
    return renderGrilleUne(card, model, format);
  };
}());
