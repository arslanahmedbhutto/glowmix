// Thin, failure-proof wrapper around the CrazyGames HTML5 SDK v3.
// Every call is a no-op outside the "crazygames" / "local" environments.
const timeout = (ms) => new Promise((r) => setTimeout(r, ms));

export const SDK = {
  env: 'none',
  playing: false,
  get sdk() { return window.CrazyGames && window.CrazyGames.SDK; },
  get active() { return this.env === 'crazygames' || this.env === 'local'; },

  async init() {
    // Only talk to the SDK on CrazyGames or a local dev server; elsewhere (e.g. GitHub Pages) start instantly.
    const h = location.hostname;
    const onCG = h === 'crazygames.com' || h.endsWith('.crazygames.com') || h === 'localhost' || h === '127.0.0.1' || /[?&]useLocalSdk=true/.test(location.search);
    if (!this.sdk || !onCG) return;
    try {
      await Promise.race([this.sdk.init(), timeout(9000)]);
      this.env = this.sdk.environment || 'none';
    } catch (e) { this.env = 'none'; }
  },
  call(fn) {
    if (!this.active) return undefined;
    try { return fn(this.sdk); } catch (e) { return undefined; }
  },

  loadingStart() { this.call((s) => s.game.loadingStart()); },
  loadingStop() { this.call((s) => s.game.loadingStop()); },
  gameplayStart() { if (!this.playing) { this.playing = true; this.call((s) => s.game.gameplayStart()); } },
  gameplayStop() { if (this.playing) { this.playing = false; this.call((s) => s.game.gameplayStop()); } },
  happytime() { this.call((s) => s.game.happytime()); },
  completion(pct) { this.call((s) => s.game.reportGameCompletedPercentage(Math.max(0, Math.min(100, Math.round(pct))))); },
  context(obj) { this.call((s) => s.game.setGameContext(obj)); },
  clearContext() { this.call((s) => s.game.clearGameContext()); },

  get muteSetting() { return !!this.call((s) => s.game.settings && s.game.settings.muteAudio); },
  onSettings(cb) { this.call((s) => s.game.addSettingsChangeListener(cb)); },
  get deviceType() { return this.call((s) => s.user.systemInfo.device.type) || null; },

  // Resolves true when the ad completed, false on any error/unfilled.
  ad(type, hooks = {}) {
    return new Promise((resolve) => {
      if (!this.active) { resolve(false); return; }
      let settled = false;
      const done = (ok, err) => { if (settled) return; settled = true; hooks.end && hooks.end(); resolve(ok); if (!ok && hooks.error) hooks.error(err); };
      try {
        this.sdk.ad.requestAd(type, {
          adStarted: () => hooks.start && hooks.start(),
          adFinished: () => done(true),
          adError: (e) => done(false, e),
        });
      } catch (e) { done(false, e); }
    });
  },

  banner(id) {
    this.call((s) => s.banner.requestResponsiveBanner(id).catch(() => {}));
  },
  clearBanners() { this.call((s) => s.banner.clearAllBanners()); },

  // Storage: CrazyGames Data module (cloud save) with localStorage fallback.
  getItem(key) {
    if (this.active) {
      try { return this.sdk.data.getItem(key); } catch (e) { /* data module disabled */ }
    }
    try { return localStorage.getItem(key); } catch (e) { return null; }
  },
  setItem(key, val) {
    if (this.active) {
      try { this.sdk.data.setItem(key, val); return; } catch (e) { /* fall through */ }
    }
    try { localStorage.setItem(key, val); } catch (e) { /* private mode */ }
  },
};
