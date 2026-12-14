import { expect, test } from '@playwright/test';

const weather = [
  [24.8, 0, 1], [22.1, 1, 1], [20.4, 3, 1],
  [21.6, 61, 1], [19.2, 71, 1], [18.7, 0, 0],
  [23.3, 2, 1], [17.4, 63, 1], [21.7, 0, 1],
  [22.6, 0, 1], [21.4, 3, 1], [20.1, 2, 1], [19.7, 63, 1],
  [18.9, 61, 1], [21.8, 1, 1], [9.4, 3, 1], [20.6, 0, 1],
  [18.8, 61, 1], [22.9, 0, 1], [21.1, 2, 1],
  [20.3, 3, 1], [19.5, 61, 1], [18.9, 2, 1], [21.2, 0, 1],
  [20.8, 61, 1], [19.7, 3, 1], [21.4, 0, 1], [18.3, 63, 1], [24.6, 1, 1],
  [22.4, 1, 1],
  [19.6, 3, 1], [18.8, 61, 1], [16.1, 2, 1], [15.3, 63, 1], [10.4, 3, 1],
  [18.7, 0, 1], [17.9, 61, 1], [16.4, 3, 1], [15.8, 2, 1], [20.2, 0, 1],
  [18.6, 61, 1], [21.3, 1, 1], [20.1, 2, 1], [19.8, 3, 1], [17.5, 61, 1],
  [18.4, 3, 1], [13.7, 2, 1],
].map(([temperature_2m, weather_code, is_day]) => ({
  current: { temperature_2m, weather_code, is_day },
}));

test('météo campus : carte active chargée @ci-critical', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon).toBeVisible();
  await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible();
  await expect(ribbon.locator('.masthead-weather__city.is-active .masthead-weather__temp').first())
    .not.toHaveText('—');
});

test('météo campus : elle s’adapte à la largeur du masthead', async ({ page }) => {
  test.setTimeout(60_000);
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon).toBeVisible();
  await expect(ribbon.locator('.masthead-weather__city.is-active .masthead-weather__temp').first()).not.toHaveText('—');
  await expect(ribbon.locator('.masthead-weather__city')).toHaveCount(47);
  expect(await ribbon.locator('.masthead-weather__city').evaluateAll((cities) => cities.every(
    (city) => city.href.startsWith('https://www.meteomedia.com/fr/ville/ca/quebec/'),
  ))).toBe(true);
  // Bureau shell E : 4 cartes — MTL+QC dual persistants + 2 secondaires (file wide).
  await expect(ribbon.locator('.masthead-weather__city.is-active')).toHaveCount(4);
  const fill = await ribbon.evaluate((el) => {
    const board = el.querySelector('.masthead-weather__board');
    return {
      weatherW: el.clientWidth,
      boardW: board?.clientWidth || 0,
    };
  });
  expect(fill.weatherW, 'colonne météo mesurable').toBeGreaterThan(400);
  expect(fill.boardW, 'le ruban occupe la colonne (pas shrink-wrap)').toBeGreaterThan(fill.weatherW - 8);
  const activePrimary = ribbon.locator('.masthead-weather__city.is-active[data-weather-city="montreal"], .masthead-weather__city.is-active[data-weather-city="quebec"]');
  await expect(activePrimary).toHaveCount(2);
  // Dual : secondaires via file wide (pôles régionaux d’abord ; nations plus loin).
  const campusN = await ribbon.locator('.masthead-weather__city.is-active[data-weather-group="campus"]').count();
  const nationN = await ribbon.locator('.masthead-weather__city.is-active[data-weather-group="nation"]').count();
  expect(campusN + nationN, '4 cartes actives groupées').toBe(4);
  expect(campusN, 'MTL+QC + secondaires campus').toBeGreaterThanOrEqual(2);
  const primaryCompact = await activePrimary.evaluateAll((els) => els.map((el) => el.classList.contains('is-compact')));
  expect(primaryCompact.every((c) => !c), 'MTL/QC pas compactes').toBe(true);
  const primaryLabels = await activePrimary.locator('.masthead-weather__name-full').evaluateAll(
    (els) => els.map((el) => (el.textContent || '').trim()),
  );
  expect(primaryLabels.sort()).toEqual(['Montréal', 'Québec'].sort());
  const activeBoxes = (await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => cities
    .map((city) => city.getBoundingClientRect())
    .sort((a, b) => a.x - b.x)
    .map(({ width }) => width)));
  expect(Math.min(...activeBoxes)).toBeGreaterThanOrEqual(90);
  expect(activeBoxes[0]).toBeGreaterThanOrEqual(90);
  const initialPrimaries = await activePrimary.evaluateAll((els) => els.map((el) => ({ id: el.dataset.weatherCity, href: el.href })));
  expect(initialPrimaries.map((p) => p.id).sort()).toEqual(['montreal', 'quebec']);
  for (const p of initialPrimaries) {
    expect(p.href).toBe(`https://www.meteomedia.com/fr/ville/ca/quebec/${p.id}/actuelle`);
  }
  await expect(ribbon.locator('[data-weather-city="vaudreuil-dorion"]')).toHaveAttribute(
    'href',
    'https://www.meteomedia.com/fr/ville/ca/quebec/vaudreuil-dorion/actuelle',
  );
  await expect(ribbon.locator("[data-weather-city=\"odanak\"]")).toHaveAttribute(
    "href",
    "https://www.meteomedia.com/fr/ville/ca/quebec/odanak-12/actuelle",
  );
  await expect(ribbon.locator('[data-weather-city="manawan"]')).toHaveAttribute(
    'href',
    'https://www.meteomedia.com/fr/ville/ca/quebec/manouane/actuelle',
  );
  await expect(ribbon.locator('[data-weather-city="kahnawake"]')).toHaveAttribute(
    'href',
    'https://www.meteomedia.com/fr/ville/ca/quebec/kahnawake-14/actuelle',
  );
  await page.evaluate(() => {
    window.RadarTranslate = { ...(window.RadarTranslate || {}), getMode: () => 'en' };
    window.dispatchEvent(new CustomEvent('radar:translate-mode', { detail: { mode: 'en' } }));
  });
  const translatedPrimaries = await activePrimary.evaluateAll((els) => els.map((el) => ({ id: el.dataset.weatherCity, href: el.href })));
  for (const p of translatedPrimaries) {
    expect(p.href).toBe(`https://www.meteomedia.com/fr/ville/ca/quebec/${p.id}/actuelle`);
  }
  const [weatherBox, actionsBox] = await Promise.all([
    ribbon.boundingBox(), page.locator('.masthead-actions').boundingBox(),
  ]);
  expect(actionsBox.x).toBeGreaterThan(weatherBox.x + weatherBox.width);

  // Rotation forcée : leave (~280ms) + arrive — secondaires tournent ; MTL/QC fixes.
  const beforeRotation = await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => cities.map((city) => city.dataset.weatherCity));
  const leaveAnimOk = await page.evaluate(() => {
    if (typeof rotateOneMastheadWeatherCard !== 'function') return false;
    rotateOneMastheadWeatherCard();
    const leaving = document.querySelector('.masthead-weather__city.is-leaving');
    if (!leaving) return false;
    return /weather-tile-leave/i.test(getComputedStyle(leaving).animationName || '');
  });
  expect(leaveAnimOk, 'is-leaving + weather-tile-leave au départ du swap').toBe(true);
  await expect
    .poll(async () => ribbon.locator('.masthead-weather__city.is-active').evaluateAll(
      (cities) => cities.map((city) => city.dataset.weatherCity),
    ), { timeout: 1200 })
    .not.toEqual(beforeRotation);
  const afterRotation = await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => cities.map((city) => city.dataset.weatherCity));
  expect(afterRotation).toHaveLength(beforeRotation.length);
  expect(afterRotation[0]).toBe('montreal');
  expect(afterRotation[1]).toBe('quebec');
  // 2ᵉ tick : vérifier is-arriving après la leave (swap DOM déjà fait).
  const arriveAnimOk = await page.evaluate(async () => {
    if (typeof rotateOneMastheadWeatherCard !== 'function') return false;
    rotateOneMastheadWeatherCard();
    await new Promise((r) => setTimeout(r, 320));
    const arriving = document.querySelector('.masthead-weather__city.is-arriving');
    if (!arriving) return false;
    return /weather-tile-arrive/i.test(getComputedStyle(arriving).animationName || '');
  });
  expect(arriveAnimOk, 'is-arriving + weather-tile-arrive après leave').toBe(true);

  // Bureau large : multi-cartes dans le mât.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(150);
  await expect(ribbon).not.toHaveClass(/masthead-weather--docked/);
  const deskCount = await ribbon.locator('.masthead-weather__city.is-active').count();
  expect(deskCount).toBe(4);
  await expect(ribbon.locator('.masthead-weather__city.is-active[data-weather-city="montreal"], .masthead-weather__city.is-active[data-weather-city="quebec"]')).toHaveCount(2);

  // Tablette dockée : ancre + secondaires (board pleine largeur).
  await page.setViewportSize({ width: 920, height: 900 });
  await page.waitForTimeout(150);
  await expect(ribbon).toHaveClass(/masthead-weather--docked/);
  const tabCount = await ribbon.locator('.masthead-weather__city.is-active').count();
  expect(tabCount).toBeGreaterThanOrEqual(2);
  expect(tabCount).toBeLessThanOrEqual(4);
  await expect(ribbon.locator('.masthead-weather__city.is-active[data-weather-city="montreal"], .masthead-weather__city.is-active[data-weather-city="quebec"]')).toHaveCount(1);

  await page.setViewportSize({ width: 900, height: 900 });
  await page.waitForTimeout(150);
  await expect(ribbon).toHaveClass(/masthead-weather--docked/);
  await expect(page.locator('#masthead-weather-dock #masthead-weather')).toHaveCount(1);

  await page.setViewportSize({ width: 768, height: 900 });
  await page.waitForTimeout(150);
  await expect(ribbon).toHaveClass(/masthead-weather--docked/);
  // Docké : plafond 3 (pas 4) pour limiter le marquee des secondaires.
  const tab768 = await ribbon.locator('.masthead-weather__city.is-active').count();
  expect(tab768).toBeGreaterThanOrEqual(2);
  expect(tab768).toBeLessThanOrEqual(3);

  // 430 docké : board pleine largeur → multi-cartes (pas 1 carte flottante).
  await page.setViewportSize({ width: 430, height: 900 });
  await page.waitForTimeout(200);
  await expect(ribbon).toHaveClass(/masthead-weather--docked/);
  expect(await ribbon.locator('.masthead-weather__city.is-active').count()).toBeGreaterThanOrEqual(2);
  const boardW430 = await ribbon.locator('.masthead-weather__board').evaluate((el) => el.clientWidth);
  expect(boardW430).toBeGreaterThanOrEqual(300);

  await page.setViewportSize({ width: 320, height: 900 });
  await page.waitForTimeout(100);
  await expect(ribbon).toHaveClass(/masthead-weather--docked/);
  const dock = page.locator('#masthead-weather-dock');
  await expect(dock.locator('#masthead-weather')).toHaveCount(1);
  await expect(ribbon.locator('.masthead-weather__city.is-active')).not.toHaveCount(0);

  // Dock hors .masthead : le lavis suit encore --weather-tone.
  const tonePaint = await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => cities.map((city) => {
    const cs = getComputedStyle(city);
    const tone = (cs.getPropertyValue('--weather-tone') || '').trim();
    const bg = cs.backgroundImage || '';
    return {
      toneAttr: city.getAttribute('data-weather-tone') || '',
      toneVar: tone,
      hasGradient: /linear-gradient/i.test(bg),
      bgLen: bg.length,
    };
  }));
  expect(tonePaint.length).toBeGreaterThan(0);
  for (const card of tonePaint) {
    expect(card.toneAttr, 'data-weather-tone posé par weatherTone()').toMatch(/^(sun|cloud|rain|snow|storm)$/);
    expect(card.toneVar, '--weather-tone résolu (ex. #d88a0a soleil)').toMatch(/^#|rgb/i);
    expect(card.hasGradient, 'lavis condition météo sur carte dockée').toBe(true);
    expect(card.bgLen).toBeGreaterThan(20);
  }
  const sunTone = await ribbon.locator('.masthead-weather__city.is-active').first().evaluate((el) => {
    el.dataset.weatherTone = 'sun';
    return getComputedStyle(el).getPropertyValue('--weather-tone').trim();
  });
  expect(sunTone.toLowerCase()).toBe('#d88a0a');

  // Bureau large : météo de retour dans le mât.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(150);
  await expect(ribbon).not.toHaveClass(/masthead-weather--docked/);
  await expect(page.locator('.masthead-top #masthead-weather')).toHaveCount(1);
});

test('wide : MTL/QC calés, secondaires 1fr (pas de vide nom→°C)', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => ribbon.locator('.masthead-weather__city.is-active').count(), { timeout: 8_000 })
    .toBeGreaterThan(3);

  const layout = await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => {
    const rows = cities.map((el) => {
      const name = el.querySelector('.masthead-weather__name');
      const temp = el.querySelector('.masthead-weather__temp');
      const nr = name.getBoundingClientRect();
      const tr = temp.getBoundingClientRect();
      const cr = el.getBoundingClientRect();
      return {
        id: el.dataset.weatherCity,
        w: Math.round(cr.width),
        nameTempGap: Math.round(tr.left - nr.right),
        trailingSlack: Math.round(cr.right - tr.right),
        overflowing: el.classList.contains('is-overflowing'),
      };
    });
    const mtl = rows.find((r) => r.id === 'montreal');
    const qc = rows.find((r) => r.id === 'quebec');
    const secondaries = rows.filter((r) => r.id !== 'montreal' && r.id !== 'quebec');
    return {
      mtlW: mtl?.w || 0,
      qcW: qc?.w || 0,
      secW: secondaries.map((r) => r.w),
      secGaps: secondaries.map((r) => ({ id: r.id, gap: r.nameTempGap, slack: r.trailingSlack })),
      secOverflow: secondaries.filter((r) => r.overflowing).length,
    };
  });

  expect(layout.mtlW, 'Montréal mesurable').toBeGreaterThan(80);
  expect(layout.qcW, 'Québec mesurable').toBeGreaterThan(80);
  expect(layout.qcW, `QC ${layout.qcW} ne dépasse pas MTL ${layout.mtlW}`).toBeLessThanOrEqual(layout.mtlW + 4);
  expect(layout.secW.length, 'au moins deux secondaires').toBeGreaterThanOrEqual(2);
  expect(layout.secOverflow, 'nom collé au °C : pas de marquee secondaire').toBe(0);
  for (const row of layout.secGaps) {
    expect(row.gap, `${row.id} nom→temp (pas de stretch flex)`).toBeLessThanOrEqual(14);
  }

  const boardPack = await ribbon.locator('.masthead-weather__board').evaluate((board) => {
    const cs = getComputedStyle(board);
    const cities = [...board.querySelectorAll('.masthead-weather__city.is-active')]
      .map((el) => el.getBoundingClientRect())
      .sort((a, b) => a.x - b.x);
    const br = board.getBoundingClientRect();
    const gaps = [];
    for (let i = 1; i < cities.length; i += 1) {
      gaps.push(Math.round(cities[i].left - cities[i - 1].right));
    }
    return {
      display: cs.display,
      inlineWidths: [...board.querySelectorAll('.masthead-weather__city.is-active')]
        .filter((el) => (el.style.width || '').trim()).length,
      gaps,
      trailing: Math.round(br.right - cities[cities.length - 1].right),
    };
  });
  expect(boardPack.display, 'option D : grille CSS').toBe('grid');
  expect(boardPack.inlineWidths, 'pas de width inline JS').toBe(0);
  expect(Math.max(...boardPack.gaps), `écarts inter-cartes ${boardPack.gaps}`).toBeLessThanOrEqual(10);
  expect(boardPack.trailing, 'reliquat à droite du board OK').toBeGreaterThanOrEqual(0);
  expect(boardPack.trailing, 'secondaires 1fr : pas de trou à droite du board').toBeLessThanOrEqual(12);

  const firstMtl = layout.mtlW;
  await page.waitForTimeout(1000);
  const later = await ribbon.locator('.masthead-weather__city.is-active[data-weather-city="montreal"]').evaluate(
    (el) => Math.round(el.getBoundingClientRect().width),
  );
  expect(Math.abs(later - firstMtl), `MTL ne s’élargit pas après chargement (${firstMtl} → ${later})`).toBeLessThanOrEqual(2);
});

test('wide E : météo secondaire tourne de gauche à droite, MTL/QC fixes', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?wide=e', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible({ timeout: 10_000 });

  const visualIds = () => ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => (
    cities
      .map((el) => ({ id: el.dataset.weatherCity, x: el.getBoundingClientRect().x }))
      .sort((a, b) => a.x - b.x)
      .map((row) => row.id)
  ));

  await expect.poll(async () => (await visualIds()).length, { timeout: 8_000 }).toBeGreaterThan(3);
  const start = await visualIds();
  expect(start[0], 'Montréal à gauche').toBe('montreal');
  expect(start[1], 'Québec en 2e').toBe('quebec');

  const secondary = start.length - 2;
  let prev = start;
  for (let i = 0; i < secondary; i += 1) {
    const before = prev.join(',');
    await page.evaluate(() => {
      if (typeof rotateOneMastheadWeatherCard === 'function') rotateOneMastheadWeatherCard();
    });
    await expect.poll(async () => (await visualIds()).join(','), { timeout: 2000 })
      .not.toBe(before);
    const now = await visualIds();
    expect(now[0]).toBe('montreal');
    expect(now[1]).toBe('quebec');
    expect(now).toHaveLength(prev.length);
    const changed = [];
    for (let s = 2; s < now.length; s += 1) {
      if (now[s] !== prev[s]) changed.push(s);
    }
    expect(changed, `vague L→R au tick ${i} (prev=${prev.slice(2)} now=${now.slice(2)})`).toEqual([2 + i]);
    prev = now;
  }
});

async function weatherActiveIds(ribbon) {
  return ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => (
    cities
      .map((el) => ({ id: el.dataset.weatherCity, x: el.getBoundingClientRect().x }))
      .sort((a, b) => a.x - b.x)
      .map((row) => row.id)
  ));
}

function expectWeatherCascadeFlips(start, now, { dualPrimary = false } = {}) {
  expect(now).toHaveLength(start.length);
  if (dualPrimary) {
    expect(now[0]).toBe('montreal');
    expect(now[1]).toBe('quebec');
    const flipped = now.slice(2).filter((id, i) => id !== start[2 + i]).length;
    expect(flipped, 'plusieurs secondaires changent pendant la vague').toBeGreaterThan(1);
    return;
  }
  expect(['montreal', 'quebec']).toContain(now[0]);
  const flipped = now.filter((id, i) => id !== start[i]).length;
  if (start.length >= 3) {
    expect(flipped, 'plusieurs cartes changent pendant la vague').toBeGreaterThan(1);
  } else {
    expect(flipped, 'au moins une carte change pendant la vague').toBeGreaterThan(0);
  }
}

test('wide E : météo secondaire cascade puis pause', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => {
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(weather),
    });
  });

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?wide=e', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect.poll(async () => ribbon.locator('.masthead-weather__city.is-active').count(), { timeout: 10_000 })
    .toBeGreaterThan(3);

  const start = await weatherActiveIds(ribbon);
  expect(start[0]).toBe('montreal');
  expect(start[1]).toBe('quebec');

  const armed = await page.evaluate(() => {
    if (typeof scheduleWeatherCascade !== 'function') return false;
    scheduleWeatherCascade({ firstHold: false });
    return true;
  });
  expect(armed, 'scheduleWeatherCascade disponible').toBe(true);

  const secondary = start.length - 2;
  await page.waitForTimeout(Math.min(2800, 480 * Math.max(2, secondary)));
  expectWeatherCascadeFlips(start, await weatherActiveIds(ribbon), { dualPrimary: true });
});

async function assertWeatherCascadeAt(page, { width, height = 900, docked = false, dualPrimary = false }) {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => {
    route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(weather),
    });
  });
  await page.setViewportSize({ width, height });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect.poll(async () => ribbon.locator('.masthead-weather__city.is-active').count(), { timeout: 10_000 })
    .toBeGreaterThan(1);
  if (docked) await expect(ribbon).toHaveClass(/masthead-weather--docked/);
  else await expect(ribbon).not.toHaveClass(/masthead-weather--docked/);

  const start = await weatherActiveIds(ribbon);
  const primaryCount = start.filter((id) => id === 'montreal' || id === 'quebec').length;
  if (dualPrimary) {
    expect(start[0], 'Montréal à gauche (shell E)').toBe('montreal');
    expect(start[1], 'Québec en 2e (shell E)').toBe('quebec');
    expect(primaryCount, 'dual MTL+QC dès shell E').toBe(2);
  } else {
    expect(['montreal', 'quebec']).toContain(start[0]);
    expect(primaryCount, 'une seule ancre MTL/QC hors wide').toBe(1);
  }

  const armed = await page.evaluate(() => {
    if (typeof scheduleWeatherCascade !== 'function') return false;
    if (typeof weatherCascadeSlots === 'function') {
      const slots = weatherCascadeSlots();
      if (!slots.length) return false;
    }
    scheduleWeatherCascade({ firstHold: false });
    return true;
  });
  expect(armed, `scheduleWeatherCascade armée à ${width}`).toBe(true);

  await page.waitForTimeout(Math.min(2800, 500 * Math.max(2, start.length)));
  const now = await weatherActiveIds(ribbon);
  expectWeatherCascadeFlips(start, now, { dualPrimary });
  if (docked) await expect(ribbon).toHaveClass(/masthead-weather--docked/);
}

test('bureau 1280 : météo cascade (shell E dual MTL/QC)', async ({ page }) => {
  await assertWeatherCascadeAt(page, { width: 1280, docked: false, dualPrimary: true });
});

test('tablette 768 : météo cascade dockée', async ({ page }) => {
  await assertWeatherCascadeAt(page, { width: 768, docked: true });
});

test('téléphone 390 : météo cascade dockée', async ({ page }) => {
  await assertWeatherCascadeAt(page, { width: 390, docked: true });
});

test('wide E : ≥2560 ajoute une carte météo et resserre les slots', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));

  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?wide=e', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible({ timeout: 10_000 });
  await expect.poll(() => page.locator('#masthead-sports-strip .sports-chip--match').count(), { timeout: 8000 })
    .toBeGreaterThan(0);

  const countAt = async (width) => {
    await page.setViewportSize({ width, height: 1080 });
    await page.waitForTimeout(180);
    return ribbon.locator('.masthead-weather__city.is-active').count();
  };

  const at1920 = await countAt(1920);
  const at2560 = await countAt(2560);
  expect(at2560, `2560 doit montrer plus de cartes météo qu’à 1920 (${at1920})`).toBeGreaterThan(at1920);

  const layout = await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => {
    const rows = cities.map((el) => ({
      id: el.dataset.weatherCity,
      w: Math.round(el.getBoundingClientRect().width),
    }));
    const primaries = rows.filter((r) => r.id === 'montreal' || r.id === 'quebec');
    const secondaries = rows.filter((r) => r.id !== 'montreal' && r.id !== 'quebec');
    return {
      min: Math.min(...rows.map((r) => r.w)),
      primary: primaries.map((r) => r.w),
      secondary: secondaries.map((r) => r.w),
    };
  });
  expect(layout.min, 'tuiles encore lisibles').toBeGreaterThanOrEqual(90);
  expect(layout.primary.length, 'MTL + QC visibles').toBe(2);
  expect(
    Math.max(...layout.primary) - Math.min(...layout.primary),
    `MTL/QC compactes (QC ≤ MTL), got ${layout.primary}`,
  ).toBeLessThanOrEqual(40);
  if (layout.secondary.length) {
    expect(Math.min(...layout.secondary), 'secondaires mesurables').toBeGreaterThanOrEqual(90);
  }
});

test('thème clair : sports et slogan partagent le verre météo @ci-critical', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.documentElement.setAttribute('data-theme', 'light');
    document.querySelector('#bg-photo-layer')?.classList.add('loaded');
  });

  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('#masthead-sports-strip .sports-chip').first()).toBeVisible({ timeout: 12_000 });
  await expect(page.locator('.masthead:has(#bg-photo-layer.loaded) .wordmark-full').first()).toBeVisible();

  const glass = await page.evaluate(() => {
    const parse = (el) => {
      if (!el) return null;
      const cs = getComputedStyle(el);
      const m = cs.backgroundColor.match(/[\d.]+/g)?.map(Number);
      if (!m) return null;
      return {
        r: m[0], g: m[1], b: m[2], a: m[3] ?? 1,
        blur: cs.backdropFilter || cs.webkitBackdropFilter,
      };
    };
    const chips = [...document.querySelectorAll('#masthead-sports-strip .sports-chip--match')];
    // Un dimanche en direct : toutes les puces peuvent être live. Le verre
    // clair exclut [data-cta-state="live"] → fond sombre 42,46,54. On mesure
    // le verre au repos, puis on repose live sur une 2e carte.
    for (const el of chips) {
      el.removeAttribute('data-cta-state');
      el.removeAttribute('data-cta-lamp');
    }
    const rest = chips[0];
    const liveProbe = chips.find((el) => el !== rest) || rest;
    if (liveProbe && liveProbe !== rest) {
      liveProbe.setAttribute('data-cta-state', 'live');
      liveProbe.removeAttribute('data-cta-lamp');
    }
    rest?.offsetHeight;
    return {
      weather: parse(document.querySelector('.masthead-weather__city.is-active')),
      sports: parse(rest),
      ctaLive: parse(liveProbe),
      slogan: parse(document.querySelector('.wordmark-full')),
    };
  });

  const slate = { r: 54, g: 59, b: 68, a: 0.68 };
  for (const [name, color] of Object.entries({
    weather: glass.weather,
    sports: glass.sports,
    slogan: glass.slogan,
  })) {
    expect(color, `${name} mesurable`).toBeTruthy();
    expect(color.r, `${name} r`).toBe(slate.r);
    expect(color.g, `${name} g`).toBe(slate.g);
    expect(color.b, `${name} b`).toBe(slate.b);
    expect(color.a, `${name} alpha`).toBeCloseTo(slate.a, 2);
  }
  expect(glass.sports.blur, 'cartes sport light : blur verre').toMatch(/blur\(10px\)/);

  const cascade = await page.evaluate(() => {
    const name = (el) => (el ? getComputedStyle(el).animationName : '');
    const chip = document.querySelector('#masthead-sports-strip .sports-chip--match');
    const cta = document.querySelectorAll('#masthead-sports-strip .sports-chip--match')[1]
      || chip;
    chip?.classList.remove('is-arriving', 'is-leaving');
    cta?.classList.remove('is-arriving', 'is-leaving');
    const rest = name(chip);
    chip?.classList.add('is-leaving');
    const leaving = name(chip);
    chip?.classList.remove('is-leaving');
    chip?.classList.add('is-arriving');
    const arriving = name(chip);
    chip?.classList.remove('is-arriving');
    if (cta) {
      cta.setAttribute('data-cta-state', 'live');
      cta.removeAttribute('data-cta-lamp');
    }
    const ctaRest = name(cta);
    cta?.classList.add('is-leaving');
    const ctaLeaving = name(cta);
    return { rest, leaving, arriving, ctaRest, ctaLeaving };
  });
  expect(cascade.rest, 'puce light au repos : rim-glow').toMatch(/sports-chip-rim-glow-light/);
  expect(cascade.leaving, 'puce light qui sort : cascade').toBe('sports-chip-leave');
  expect(cascade.arriving, 'puce light qui entre : cascade').toBe('sports-chip-arrive');
  expect(cascade.ctaRest, '2e carte sport light : pulse ou rim').toMatch(/sports-chip-rim-glow|sports-cta-ring-pulse/);
  expect(cascade.ctaLeaving, 'CTA live light qui sort : cascade').toBe('sports-chip-leave');
});

test('slogan : masqué à l\'écran sur téléphone (< 600 px), gardé pour lecteurs d\'écran @ci-critical', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    document.querySelector('#bg-photo-layer')?.classList.add('loaded');
  });
  const slogan = page.locator('.masthead-inner > .masthead-brand .wordmark-full').first();
  await expect(slogan).toHaveCount(1);
  const m = await slogan.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      w: r.width,
      h: r.height,
      pos: getComputedStyle(el).position,
      display: getComputedStyle(el).display,
      text: (el.textContent || '').trim().length,
    };
  });
  expect(m.pos, 'slogan retiré du flux').toBe('absolute');
  expect(m.w, 'slogan sans largeur visible').toBeLessThanOrEqual(1);
  expect(m.h, 'slogan sans hauteur visible').toBeLessThanOrEqual(1);
  expect(m.display, 'slogan gardé pour lecteurs d\'écran').not.toBe('none');
  expect(m.text, 'slogan non vide').toBeGreaterThan(0);
});

// Le slogan est masqué sur téléphone (< 600 px, voir test ci-dessus) ;
// on vérifie sa pastille sur tablette (iPad) et bureau.
for (const viewport of [
  { name: 'tablette', width: 820, height: 1180 },
  { name: 'bureau', width: 1280, height: 900 },
]) {
  test(`slogan : le texte ne colle pas aux bords de la pastille — ${viewport.name} @ci-critical`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => {
      document.querySelector('#bg-photo-layer')?.classList.add('loaded');
    });
    const slogan = page.locator('.masthead:has(#bg-photo-layer.loaded) .wordmark-full').first();
    await expect(slogan).toBeVisible();
    await slogan.evaluate((el) => {
      const lead = el.querySelector('.wordmark-full__lead');
      const tag = el.querySelector('.wordmark-full__tag');
      if (lead) lead.textContent = 'NEWSPAPERS, RADIOS AND STUDENT SPORTS FROM QUEBEC,';
      if (tag) tag.textContent = 'GATHERED IN THE SAME PLACE';
    });
    await expect.poll(async () => slogan.evaluate((el) => {
      const lead = el.querySelector('.wordmark-full__lead') || el;
      const cs = getComputedStyle(el);
      const pad = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      let maxW = parseFloat(cs.maxWidth);
      if (!Number.isFinite(maxW) || cs.maxWidth === 'none') {
        maxW = el.parentElement?.getBoundingClientRect().width || window.innerWidth;
      }
      const cap = Math.min(maxW, el.parentElement?.getBoundingClientRect().width || maxW) - pad;
      const wrap = getComputedStyle(lead).whiteSpace;
      const lh = parseFloat(getComputedStyle(lead).lineHeight)
        || parseFloat(getComputedStyle(lead).fontSize);
      return wrap === 'nowrap' && lead.scrollWidth <= cap + 2 && lead.getBoundingClientRect().height < lh * 1.6;
    })).toBe(true);
    const metrics = await slogan.evaluate((el) => {
      const cs = getComputedStyle(el);
      const lead = el.querySelector('.wordmark-full__lead') || el;
      const pill = el.getBoundingClientRect();
      const text = lead.getBoundingClientRect();
      return {
        padL: parseFloat(cs.paddingLeft),
        padR: parseFloat(cs.paddingRight),
        radius: parseFloat(cs.borderTopLeftRadius),
        insetL: text.left - pill.left,
        insetR: pill.right - text.right,
        wrap: getComputedStyle(lead).whiteSpace,
      };
    });
    expect(metrics.wrap, 'lead sans coupure').toBe('nowrap');
    expect(metrics.padL, 'padding gauche').toBeGreaterThanOrEqual(15);
    expect(metrics.padR, 'padding droit').toBeGreaterThanOrEqual(15);
    expect(metrics.padL, 'padding > rayon gauche').toBeGreaterThan(metrics.radius);
    expect(metrics.padR, 'padding > rayon droit').toBeGreaterThan(metrics.radius);
    expect(metrics.insetL, 'glyphe vs bord gauche').toBeGreaterThanOrEqual(14);
    expect(metrics.insetR, 'glyphe vs bord droit').toBeGreaterThanOrEqual(14);
  });
}

function translateX(transform) {
  const m = String(transform || '').match(/matrix\([^,]+,[^,]+,[^,]+,[^,]+,\s*([-0-9.]+)/);
  return m ? parseFloat(m[1]) : 0;
}

async function mockWeather(page) {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(weather),
  }));
}

test('météo : max, min et demain seulement s’il reste de la place', async ({ page }) => {
  const withDaily = weather.map((entry) => ({
    ...entry,
    daily: {
      weather_code: [entry.current.weather_code, 1],
      temperature_2m_max: [Math.round(entry.current.temperature_2m) + 3, Math.round(entry.current.temperature_2m) + 1],
      temperature_2m_min: [Math.round(entry.current.temperature_2m) - 6, Math.round(entry.current.temperature_2m) - 4],
    },
  }));
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(withDaily),
  }));
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/?wide=e', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon.locator('.masthead-weather__city.is-active').nth(2)).toBeVisible({ timeout: 10_000 });

  const plain = await ribbon.locator('.masthead-weather__city.is-active').evaluateAll((cities) => (
    cities.map((el) => Math.round(el.getBoundingClientRect().width))
  ));

  const probe = await page.evaluate(() => {
    const modes = [
      weatherExtraMode(200, 80, 160),
      weatherExtraMode(90, 80, 160),
      weatherExtraMode(40, 80, 160),
    ].join('');
    const city = [...document.querySelectorAll('.masthead-weather__city.is-active')]
      .find((el) => el.dataset.weatherCity !== 'montreal' && el.dataset.weatherCity !== 'quebec');
    const full = city.querySelector('.masthead-weather__name-full');
    const original = full.textContent;
    const snapshot = () => {
      const extra = city.querySelector('.masthead-weather__extra');
      const name = city.querySelector('.masthead-weather__name');
      const text = city.querySelector('.masthead-weather__name-text');
      const shown = city.classList.contains('has-room');
      const temp = city.querySelector('.masthead-weather__temp');
      const nr = name.getBoundingClientRect();
      const tr = temp.getBoundingClientRect();
      const cr = city.getBoundingClientRect();
      const tomorrow = extra?.querySelector('.masthead-weather__tomorrow');
      const ink = tomorrow && getComputedStyle(tomorrow).display !== 'none'
        ? tomorrow
        : extra?.querySelector('.masthead-weather__today');
      const ir = ink ? ink.getBoundingClientRect() : null;
      return {
        shown,
        mode: city.dataset.weatherExtra || 'off',
        width: Math.round(city.getBoundingClientRect().width),
        extraText: shown ? (extra?.innerText || '').replace(/\s+/g, ' ').trim() : '',
        nameFits: !shown || text.scrollWidth <= name.clientWidth + 2,
        extraFits: !shown || extra.scrollWidth <= extra.clientWidth + 1,
        aria: city.getAttribute('aria-label') || '',
        tempAfterName: !shown || tr.left + 1 >= nr.right,
        extraAfterTemp: !shown || (temp.nextElementSibling === extra && ir.left + 1 >= tr.right),
        tempGlued: !shown || (tr.left - nr.right) <= 14,
        extraAtEnd: !shown || (cr.right - ir.right) <= 12,
      };
    };
    full.textContent = 'Alma';
    measureWeatherNameOverflows();
    const open = snapshot();
    full.textContent = 'Sainte-Anne-des-Monts-et-encore-plus-loin';
    measureWeatherNameOverflows();
    const tight = snapshot();
    full.textContent = original;
    measureWeatherNameOverflows();
    const place = (el) => {
      const shown = el.classList.contains('has-room');
      const extra = el.querySelector('.masthead-weather__extra');
      const name = el.querySelector('.masthead-weather__name');
      const text = el.querySelector('.masthead-weather__name-text');
      const temp = el.querySelector('.masthead-weather__temp');
      const nr = name.getBoundingClientRect();
      const tr = temp.getBoundingClientRect();
      const tomorrow = extra?.querySelector('.masthead-weather__tomorrow');
      const ink = tomorrow && getComputedStyle(tomorrow).display !== 'none'
        ? tomorrow
        : extra?.querySelector('.masthead-weather__today');
      const ir = ink ? ink.getBoundingClientRect() : null;
      return {
        id: el.dataset.weatherCity,
        shown,
        mode: el.dataset.weatherExtra || 'off',
        width: Math.round(el.getBoundingClientRect().width),
        extraText: shown ? (extra?.innerText || '').replace(/\s+/g, ' ').trim() : '',
        nameFits: !shown || !text || text.scrollWidth <= name.clientWidth + 2,
        extraFits: !shown || !extra || extra.scrollWidth <= extra.clientWidth + 1,
        tempGlued: tr.left - nr.right <= 14,
        extraAfterTemp: !shown || (temp.nextElementSibling === extra && ir.left + 1 >= tr.right),
      };
    };
    const active = [...document.querySelectorAll('.masthead-weather__city.is-active')].map(place);
    const primaries = ['montreal', 'quebec'].map((id) => (
      place(document.querySelector(`.masthead-weather__city.is-active[data-weather-city="${id}"]`))
    ));
    return { modes, open, tight, active, primaries };
  });

  expect(probe.modes).toBe('bothtodayoff');
  expect(probe.open.shown, 'un nom court libère le vide').toBe(true);
  expect(probe.open.extraText).toMatch(/max /i);
  expect(probe.open.extraText).toMatch(/min /i);
  expect(probe.open.tempAfterName, 'le degré suit le toponyme').toBe(true);
  expect(probe.open.extraAfterTemp, 'max/min après le degré').toBe(true);
  expect(probe.open.tempGlued, 'le degré reste collé au toponyme').toBe(true);
  expect(probe.open.extraAtEnd, 'le supplément occupe le bout de la puce').toBe(true);
  expect(probe.open.nameFits, 'le toponyme reste entier').toBe(true);
  expect(probe.open.extraFits, 'le supplément n’est pas coupé').toBe(true);
  expect(probe.open.aria).toMatch(/max \d+°/);
  for (const row of probe.primaries) {
    expect(row.shown, `${row.id} montre le max et le min`).toBe(true);
    expect(row.mode, `${row.id} reste au jour`).toBe('today');
    expect(row.extraText, `${row.id}`).toMatch(/max /i);
    expect(row.extraText, `${row.id}`).toMatch(/min /i);
    expect(row.tempGlued, `${row.id} : degré collé au nom`).toBe(true);
    expect(row.extraAfterTemp, `${row.id} : max/min après le degré`).toBe(true);
    expect(row.nameFits, `${row.id} : nom entier`).toBe(true);
    expect(row.extraFits, `${row.id} : supplément entier`).toBe(true);
  }
  expect(probe.tight.shown, 'un nom qui remplit la puce ne gagne rien').toBe(false);
  expect(probe.tight.mode).toBe('off');
  expect(probe.active.every((row) => row.nameFits && row.extraFits)).toBe(true);
  probe.active.forEach((row, index) => {
    expect(Math.abs(row.width - plain[index]), `${row.id} garde sa largeur`).toBeLessThanOrEqual(1);
  });
});

test('wide : marquee sports et météo bougent avant la cascade', async ({ page }) => {
  await mockWeather(page);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto('/?wide=e', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#masthead-sports-strip .sports-chip--match').first()).toBeVisible({ timeout: 12_000 });
  await expect(page.locator('.masthead-weather__city.is-active').nth(2)).toBeVisible({ timeout: 10_000 });

  const armed = await page.evaluate(() => {
    const chip = document.querySelector('#masthead-sports-strip .sports-chip--match');
    const inner = chip.querySelector('.sports-chip__line-inner');
    inner.textContent = 'Cougars (Édouard-Montpetit) 7-0 Cheetahs (André-Laurendeau)';
    refreshSportsChipScroll(chip);
    const city = [...document.querySelectorAll('.masthead-weather__city.is-active')]
      .find((el) => el.dataset.weatherCity !== 'montreal' && el.dataset.weatherCity !== 'quebec');
    city.querySelector('.masthead-weather__name-full').textContent = 'Sainte-Anne-des-Monts-et-encore-plus-loin-que-la-puce';
    measureWeatherNameOverflows();
    scheduleWeatherCascade({ firstHold: true });
    window.__wxCity = city.dataset.weatherCity;
    const name = city.querySelector('.masthead-weather__name-text');
    return {
      sportsAnim: getComputedStyle(inner).animationName,
      sportsScroll: parseFloat(chip.style.getPropertyValue('--sports-scroll')) || 0,
      weatherHold: weatherBoardHoldMs(),
      weatherOverflow: city.classList.contains('is-overflowing'),
      weatherMax: getComputedStyle(name).maxWidth,
      weatherAnim: getComputedStyle(name).animationName,
    };
  });
  expect(armed.sportsAnim, 'marquee scores armé').toBe('sports-chip-scroll');
  expect(armed.sportsScroll, 'décalage du texte long').toBeGreaterThan(8);
  expect(armed.weatherOverflow, 'ville longue en défilement').toBe(true);
  expect(armed.weatherAnim, 'marquee météo armé').toBe('weather-name-scroll');
  expect(armed.weatherMax, 'le nom peut dépasser sa case').not.toBe('100%');
  expect(armed.weatherHold, 'pause ≥ aller-retour + repos').toBeGreaterThanOrEqual(12000);

  await page.waitForTimeout(4500);
  const moved = await page.evaluate(() => {
    const inner = [...document.querySelectorAll('#masthead-sports-strip .sports-chip__line-inner')]
      .find((el) => /Laurendeau/.test(el.textContent || ''));
    const city = document.querySelector(
      `.masthead-weather__city.is-active[data-weather-city="${window.__wxCity}"]`,
    );
    const name = city?.querySelector('.masthead-weather__name-text');
    return {
      sportsTx: inner ? getComputedStyle(inner).transform : 'none',
      weatherTx: name ? getComputedStyle(name).transform : 'none',
      leaving: !!city?.classList.contains('is-leaving'),
      id: city?.dataset.weatherCity || '',
    };
  });
  expect(translateX(moved.sportsTx), `texte sports parti vers la fin (${moved.sportsTx})`).toBeLessThan(-4);
  expect(moved.leaving, 'la ville ne part pas avant la fin du marquee').toBe(false);
  expect(moved.id).toBeTruthy();
  expect(translateX(moved.weatherTx), `nom météo en cours de défilement (${moved.weatherTx})`).toBeLessThan(-4);
});

test('shell 1280 : nom météo trop long défile au lieu d’une ellipse', async ({ page }) => {
  await mockWeather(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/?wide=e', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('.masthead-weather__city.is-active').nth(2)).toBeVisible({ timeout: 10_000 });
  const style = await page.evaluate(() => {
    const city = [...document.querySelectorAll('.masthead-weather__city.is-active')]
      .find((el) => el.dataset.weatherCity !== 'montreal' && el.dataset.weatherCity !== 'quebec');
    city.querySelector('.masthead-weather__name-full').textContent = 'Sainte-Anne-des-Monts-et-encore';
    measureWeatherNameOverflows();
    const name = city.querySelector('.masthead-weather__name-text');
    const cs = getComputedStyle(name);
    return {
      overflow: city.classList.contains('is-overflowing'),
      maxW: cs.maxWidth,
      ellipsis: cs.textOverflow,
      anim: cs.animationName,
      hold: weatherBoardHoldMs(),
    };
  });
  expect(style.overflow).toBe(true);
  expect(style.maxW).toBe('none');
  expect(style.ellipsis).not.toBe('ellipsis');
  expect(style.anim).toBe('weather-name-scroll');
  expect(style.hold).toBeGreaterThanOrEqual(12000);
});

test('météo campus : un premier essai raté est réessayé @ci-critical', async ({ page }) => {
  let calls = 0;
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => {
    calls += 1;
    if (calls === 1) return route.abort('failed');
    return route.fulfill({
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify(weather),
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect.poll(() => calls, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible();
  // Données du mock (47 villes), pas la fixture lab (WEATHER_CITIES.length).
  await expect.poll(() => page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('le_radar_masthead_weather_v2') || 'null');
    return raw?.entries?.[0]?.current?.temperature_2m;
  })).toBe(24.8);
});

test('météo campus : Worker en panne → cache d’il y a une heure affiché', async ({ page }) => {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.abort('failed'));
  await page.addInitScript((entries) => {
    localStorage.setItem('le_radar_masthead_weather_v2', JSON.stringify({
      at: Date.now() - 60 * 60 * 1000,
      entries,
    }));
  }, weather);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const ribbon = page.locator('#masthead-weather');
  await expect(ribbon).toBeVisible();
  await expect(ribbon.locator('.masthead-weather__city.is-active .masthead-weather__temp').first())
    .toContainText('25');
});

function weatherWithDaily(entries = weather) {
  return entries.map((entry) => ({
    ...entry,
    daily: entry.daily || {
      weather_code: [entry.current.weather_code, 1],
      temperature_2m_max: [Math.round(entry.current.temperature_2m) + 3, Math.round(entry.current.temperature_2m) + 1],
      temperature_2m_min: [Math.round(entry.current.temperature_2m) - 6, Math.round(entry.current.temperature_2m) - 4],
    },
  }));
}

async function mockWeatherDaily(page, entries = weatherWithDaily()) {
  await page.route('https://le-radar-weather.azdak.workers.dev/v1/forecast**', (route) => route.fulfill({
    contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*' },
    body: JSON.stringify(entries),
  }));
}

test('téléphone : l’ancre MTL/QC garde max/min, la régionale cède @ci-critical', async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await mockWeatherDaily(page);

  const probeBoard = (expectedAnchor, longName) => page.evaluate(({ expectedAnchor, longName }) => {
    if (longName) {
      const secondary = [...document.querySelectorAll('.masthead-weather__city.is-active')]
        .find((el) => el.dataset.weatherCity !== 'montreal' && el.dataset.weatherCity !== 'quebec');
      const full = secondary?.querySelector('.masthead-weather__name-full');
      if (full) full.textContent = longName;
      if (typeof measureWeatherNameOverflows === 'function') measureWeatherNameOverflows();
    }
    const board = document.querySelector('#masthead-weather .masthead-weather__board');
    const boardR = board.getBoundingClientRect();
    const cities = [...document.querySelectorAll('#masthead-weather .masthead-weather__city.is-active')];
    const layoutOf = (el) => {
      const r = el.getBoundingClientRect();
      const extra = el.querySelector('.masthead-weather__extra');
      const extraCs = extra ? getComputedStyle(extra) : null;
      const extraVisible = !!(el.classList.contains('has-room') && extra && extraCs.display !== 'none');
      const todayEl = extra?.querySelector('.masthead-weather__today');
      const todayR = todayEl?.getBoundingClientRect();
      const extraFits = !extraVisible || (
        extra.scrollWidth <= extra.clientWidth + 1
        && todayR
        && todayR.right <= r.right + 1
        && todayR.left >= r.left - 1
      );
      const parts = [...el.querySelectorAll(
        '.masthead-weather__icon, .masthead-weather__name, .masthead-weather__temp, .masthead-weather__extra',
      )].filter((node) => getComputedStyle(node).display !== 'none')
        .map((node) => node.getBoundingClientRect());
      let partOverlap = false;
      for (let i = 0; i < parts.length; i += 1) {
        for (let j = i + 1; j < parts.length; j += 1) {
          const a = parts[i];
          const b = parts[j];
          if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
            && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) {
            partOverlap = true;
          }
        }
      }
      const name = el.querySelector('.masthead-weather__name-text');
      const viewport = el.querySelector('.masthead-weather__name');
      const nameOk = !name || !viewport
        || name.scrollWidth <= viewport.clientWidth + 2
        || el.classList.contains('is-overflowing');
      return {
        id: el.dataset.weatherCity,
        hasRoom: el.classList.contains('has-room'),
        mode: el.dataset.weatherExtra || 'off',
        extraVisible,
        extraFits,
        extraText: extraVisible ? (extra.innerText || '').replace(/\s+/g, ' ').trim() : '',
        overflowBoard: r.right > boardR.right + 1.5
          || r.left < boardR.left - 1.5
          || r.bottom > boardR.bottom + 1.5,
        partOverlap,
        nameOk,
        box: { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      };
    };
    const rows = cities.map(layoutOf);
    const cardsOverlap = rows.length >= 2 && (() => {
      const a = rows[0].box;
      const b = rows[1].box;
      return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1
        && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    })();
    return { rows, cardsOverlap, expectedAnchor };
  }, { expectedAnchor, longName });

  const assertPair = async (width, expectedAnchor, longName = null) => {
    const probe = await probeBoard(expectedAnchor, longName);
    const anchor = probe.rows[0];
    expect(anchor, `${width} px : une ancre visible`).toBeTruthy();
    expect(anchor.id, `${width} px : ancre ${expectedAnchor}`).toBe(expectedAnchor);
    expect(anchor.hasRoom, `${width} px ${expectedAnchor} : .has-room`).toBe(true);
    expect(anchor.extraVisible, `${width} px ${expectedAnchor} : Max/Min visible`).toBe(true);
    expect(anchor.extraFits, `${width} px ${expectedAnchor} : Max/Min entier dans la puce`).toBe(true);
    expect(anchor.mode, `${width} px ${expectedAnchor} : mode today`).toBe('today');
    expect(anchor.extraText, `${width} px ${expectedAnchor}`).toMatch(/max /i);
    expect(anchor.extraText, `${width} px ${expectedAnchor}`).toMatch(/min /i);
    expect(anchor.partOverlap, `${width} px ${expectedAnchor} : pas de chevauchement interne`).toBe(false);
    expect(anchor.overflowBoard, `${width} px ${expectedAnchor} : dans le bandeau`).toBe(false);
    expect(anchor.nameOk, `${width} px ${expectedAnchor} : nom lisible`).toBe(true);
    const secondary = probe.rows[1];
    expect(secondary, `${width} px : une régionale à droite`).toBeTruthy();
    expect(['montreal', 'quebec']).not.toContain(secondary.id);
    expect(secondary.partOverlap, `${width} px régionale : pas de chevauchement interne`).toBe(false);
    expect(secondary.overflowBoard, `${width} px régionale : dans le bandeau`).toBe(false);
    expect(secondary.nameOk, `${width} px régionale : nom lisible ou en défilement`).toBe(true);
    expect(probe.cardsOverlap, `${width} px : les deux puces ne se chevauchent pas`).toBe(false);
  };

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    if (width === 390) {
      await page.goto('/', { waitUntil: 'domcontentloaded' });
    } else {
      await page.waitForTimeout(200);
    }
    const ribbon = page.locator('#masthead-weather');
    await expect(ribbon).toHaveClass(/masthead-weather--docked/, { timeout: 15_000 });
    await expect(ribbon.locator('.masthead-weather__city.is-active').first()).toBeVisible();
    await expect.poll(async () => page.evaluate(() => (
      document.querySelector('#masthead-weather .masthead-weather__city.is-active')?.dataset.weatherCity || ''
    ))).toBe('montreal');

    await assertPair(width, 'montreal');
    await assertPair(width, 'montreal', 'Rivière-du-Loup');
    await assertPair(width, 'montreal', 'Saint-Jean-sur-Richelieu');

    await page.evaluate(() => {
      rotateOneMastheadWeatherCard(0);
      if (typeof measureWeatherNameOverflows === 'function') measureWeatherNameOverflows();
    });
    await expect.poll(async () => page.evaluate(() => (
      document.querySelector('#masthead-weather .masthead-weather__city.is-active')?.dataset.weatherCity || ''
    ))).toBe('quebec');
    await assertPair(width, 'quebec');
    await assertPair(width, 'quebec', 'Trois-Rivières');

    // Revenir à Montréal pour le prochain format, sans laisser l'index décaler.
    await page.evaluate(() => {
      rotateOneMastheadWeatherCard(0);
      if (typeof measureWeatherNameOverflows === 'function') measureWeatherNameOverflows();
    });
  }
});
