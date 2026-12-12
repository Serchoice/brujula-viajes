// Preload del navegador interno: hace que la página vea un Chrome normal.
// Muchas webs de reservas (Sixt, Kayak, Booking…) usan sistemas antibots que comparan el agente de usuario
// con navigator.userAgentData. Electron no se anuncia como "Google Chrome" ahí, la web lo toma por un robot y
// bloquea las llamadas internas (por ejemplo, las sugerencias al escribir una ciudad o un aeropuerto).
const { webFrame } = require('electron');
webFrame.executeJavaScript(`(() => {
  try {
    const m = (navigator.userAgent.match(/Chrome\\/(\\d+)\\.([\\d.]+)/) || []);
    const major = m[1] || '138', full = m[1] ? m[1] + '.' + m[2] : '138.0.0.0';
    const brands = [{ brand: 'Google Chrome', version: major }, { brand: 'Chromium', version: major }, { brand: 'Not_A Brand', version: '24' }];
    const fullList = [{ brand: 'Google Chrome', version: full }, { brand: 'Chromium', version: full }, { brand: 'Not_A Brand', version: '24.0.0.0' }];
    const plat = /Windows/.test(navigator.userAgent) ? 'Windows' : /Mac/.test(navigator.userAgent) ? 'macOS' : 'Linux';
    const data = { brands, mobile: false, platform: plat,
      getHighEntropyValues: async () => ({ brands, mobile: false, platform: plat, platformVersion: plat === 'Windows' ? '15.0.0' : '', architecture: 'x86', bitness: '64', model: '', uaFullVersion: full, fullVersionList: fullList, wow64: false }),
      toJSON() { return { brands, mobile: false, platform: plat }; } };
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => data, configurable: true });
    Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false, configurable: true });
    if (!window.chrome) window.chrome = { runtime: {} };
  } catch (e) { /* nada */ }
})();`);
