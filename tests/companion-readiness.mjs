// Les tests de mise en page Pomo/Solitaire ne mesurent pas la disponibilité
// des photos, Google Fonts, API de cartes ou de l'analytics tiers. On teste
// les fonctionnalités et le rendu local même hors réseau, comme le site.
export async function gotoCompanionReady(page, app) {
  await page.route((url) => /^https?:$/.test(url.protocol) && !['127.0.0.1', 'localhost'].includes(url.hostname), (route) => route.abort());
  await page.goto(`/${app}/`, { waitUntil: 'domcontentloaded' });
  await waitCompanionReady(page, app);
}

export async function waitCompanionReady(page, app) {
  await page.waitForFunction((app) => {
    const radio = document.getElementById(app === 'pomo' ? 'app-toolbar-tuner' : 'game-toolbar-tuner');
    if (!['ready', 'off'].includes(radio?.dataset.radarRadio)) return false;
    if (app === 'pomo') {
      // Le panneau a reçu ses contrôles par JS et le layout initial est révélé.
      return !document.documentElement.hasAttribute('data-booting')
        && document.getElementById('pomo-minimize-btn')?.getAttribute('aria-controls') === 'pomo-widget'
        && document.getElementById('quote-minimize-btn')?.getAttribute('aria-controls') === 'quote-card'
        && typeof QUOTES !== 'undefined' && QUOTES.length > 0;
    }
    return !!document.querySelector('#game-board .card');
  }, app);
  // Attendre le calcul des polices disponibles et deux frames de mise en page,
  // pas les téléchargements non essentiels qui bloquent l'événement load.
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}
