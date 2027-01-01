// Brújula Viajes - proceso principal (Electron)
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, clipboard, session } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { buildDocx } = require('./docx-export');

const UA_APP = 'BrujulaViajes/1.0 (app de escritorio)';
let mainWin;
app.commandLine.appendSwitch('lang', 'es-ES');

// ---------- Almacenamiento local (JSON en la carpeta de datos del usuario) ----------
const dataFile = () => path.join(app.getPath('userData'), 'brujula-datos.json');
function loadData() {
  try { return JSON.parse(fs.readFileSync(dataFile(), 'utf8')); }
  catch { return { viajes: [], ajustes: {}, cache: {} }; }
}
function saveData(d) {
  fs.mkdirSync(path.dirname(dataFile()), { recursive: true });
  const tmp = dataFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(d, null, 2), 'utf8');
  fs.renameSync(tmp, dataFile());
  return true;
}

// Agente de usuario tipo Chrome para que las webs de reservas funcionen bien
function chromeUA() {
  return app.userAgentFallback.replace(/\s?Electron\/[\d.]+/, '').replace(/\s?brujula-viajes\/[\d.]+/i, '').replace(/\s?Brújula Viajes\/[\d.]+/i, '');
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: 1400, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#1f2225',
    title: 'Brújula Viajes',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  mainWin.setMenu(null);
  mainWin.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWin.webContents.setWindowOpenHandler(({ url }) => { openBrowser(url); return { action: 'deny' }; });
}

// ---------- Navegador interno para buscar y reservar sin salir de la app ----------
// Traduce la página actual al español con el traductor de Google (la página se carga traducida y se puede seguir navegando)
function urlOriginal(u) {
  try {
    const x = new URL(u);
    if (/\.translate\.goog$/.test(x.hostname)) { // p. ej. www-booking-com.translate.goog → www.booking.com
      const host = x.hostname.replace(/\.translate\.goog$/, '').replace(/--/g, '\u0000').replace(/-/g, '.').replace(/\u0000/g, '-');
      ['_x_tr_sl', '_x_tr_tl', '_x_tr_hl', '_x_tr_pto', '_x_tr_hist'].forEach(k => x.searchParams.delete(k));
      return 'https://' + host + x.pathname + (x.search || '') + x.hash;
    }
    if (x.hostname === 'translate.google.com' && x.searchParams.get('u')) return x.searchParams.get('u');
  } catch { /* url rara */ }
  return u;
}
// El antiguo proxy translate.google.com/translate dejaba la ventana en blanco (Google lo ha retirado). Ahora se inyecta en la propia página
// el traductor web de Google (translate_a/element.js), que traduce sin salir de la página, y se sigue traduciendo al navegar.
// Para cargar sus scripts se quita la cabecera Content-Security-Policy solo en las ventanas con la traducción activada.
const traduciendo = new Set(); // ids de webContents con la traducción activada
function aplicarTraduccion(win) {
  if (win.isDestroyed()) return;
  const wc = win.webContents;
  wc.executeJavaScript(`(() => {
    if (window.__bvTrad) return; window.__bvTrad = true;
    const st = document.createElement('style'); st.textContent = 'body{top:0!important;position:static!important} .skiptranslate > iframe, .goog-te-banner-frame{display:none!important} #goog-gt-tt,.goog-tooltip{display:none!important} .goog-text-highlight{background:none!important;box-shadow:none!important}';
    document.head.appendChild(st);
    const d = document.createElement('div'); d.id = 'google_translate_element'; d.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden'; document.body.appendChild(d);
    window.googleTranslateElementInit = () => {
      new google.translate.TranslateElement({ pageLanguage: 'auto', includedLanguages: 'es', autoDisplay: false }, 'google_translate_element');
      let n = 0; const t = setInterval(() => { const s = document.querySelector('select.goog-te-combo'); if (s) { s.value = 'es'; s.dispatchEvent(new Event('change')); clearInterval(t); } else if (++n > 60) clearInterval(t); }, 250);
    };
    const sc = document.createElement('script'); sc.src = 'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit'; sc.async = true; document.head.appendChild(sc);
  })()`).catch(() => {});
  setTimeout(() => { // si a los 8 s no hay traductor, avisar en lugar de dejar la página muda
    if (win.isDestroyed() || !traduciendo.has(wc.id)) return;
    wc.executeJavaScript(`(() => { if (window.google && window.google.translate && document.querySelector('select.goog-te-combo')) return; if (document.getElementById('bv-aviso-t')) return; const d = document.createElement('div'); d.id = 'bv-aviso-t';
      d.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;background:#2b2f32;color:#fff;font:14px/1.4 Segoe UI,Arial,sans-serif;padding:12px 40px 12px 16px;border-radius:10px;border-left:5px solid #F54E24;max-width:640px';
      d.textContent = 'No he podido cargar el traductor de Google en esta página (puede que la web lo bloquee). Prueba «Abrir en mi navegador» y traduce allí.';
      const x = document.createElement('span'); x.textContent = '✕'; x.style.cssText = 'position:absolute;right:12px;top:10px;cursor:pointer'; x.onclick = () => d.remove(); d.appendChild(x); document.body.appendChild(d); })()`).catch(() => {});
  }, 8000);
}
function traducir(win) {
  const wc = win.webContents;
  if (traduciendo.has(wc.id)) { // segunda vez: volver al original
    traduciendo.delete(wc.id);
    session.fromPartition('persist:reservas').cookies.get({ name: 'googtrans' }).then(cs => Promise.all(cs.map(c => session.fromPartition('persist:reservas').cookies.remove((c.secure ? 'https://' : 'http://') + c.domain.replace(/^\./, '') + c.path, c.name)))).catch(() => {}).finally(() => { if (!win.isDestroyed()) wc.reloadIgnoringCache(); });
    return;
  }
  traduciendo.add(wc.id);
  wc.reloadIgnoringCache(); // se recarga sin la política de seguridad de la web; al terminar de cargar se inyecta el traductor
}
// Sesión del navegador interno con cabeceras de Chrome coherentes (causa de que no salieran sugerencias en Sixt y otros:
// las cabeceras sec-ch-ua de Electron no incluyen "Google Chrome" y los antibots bloquean las peticiones de autocompletado)
let sesionLista = false;
function prepararSesionReservas() {
  if (sesionLista) return; sesionLista = true;
  const ses = session.fromPartition('persist:reservas');
  const ua = chromeUA(), full = process.versions.chrome, major = full.split('.')[0];
  ses.setUserAgent(ua, 'es-ES,es;q=0.9,en;q=0.8');
  const brands = `"Google Chrome";v="${major}", "Chromium";v="${major}", "Not_A Brand";v="24"`;
  const lista = `"Google Chrome";v="${full}", "Chromium";v="${full}", "Not_A Brand";v="24.0.0.0"`;
  ses.webRequest.onBeforeSendHeaders((d, cb) => {
    const h = d.requestHeaders;
    for (const k of Object.keys(h)) {
      const l = k.toLowerCase();
      if (l === 'sec-ch-ua') h[k] = brands;
      else if (l === 'sec-ch-ua-full-version-list') h[k] = lista;
      else if (l === 'user-agent') h[k] = ua;
    }
    cb({ requestHeaders: h });
  });
  // Permisos que piden los buscadores (ubicación para "cerca de mí", portapapeles, notificaciones no)
  ses.webRequest.onHeadersReceived((d, cb) => {
    const h = d.responseHeaders || {};
    if (d.webContents && traduciendo.has(d.webContents.id)) for (const k of Object.keys(h)) if (/^content-security-policy(-report-only)?$/i.test(k)) delete h[k];
    cb({ responseHeaders: h });
  });
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(['geolocation', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'pointerLock'].includes(perm)));
}
// Webs que bloquean navegadores integrados (dan error): se abren en el navegador del sistema
const EXTERNOS = /(^|\.)tripadvisor\.[a-z.]+$/i;
const esExterno = u => { try { return EXTERNOS.test(new URL(u).hostname); } catch { return false; } };
// Booking: si no reconoce el nombre del alojamiento, la búsqueda sale vacía y pierde fechas y viajeros.
// Se prueban en orden: nombre + localidad, nombre simplificado + localidad y, por último, solo la localidad (siempre la reconoce).
function bookingCandidatos(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)booking\.com$/.test(u.hostname) || !/searchresults/.test(u.pathname)) return [];
    const ss = (u.searchParams.get('ss') || '').trim(); const i = ss.lastIndexOf(',');
    if (i < 0) return [];
    const nombre = ss.slice(0, i).trim(), loc = ss.slice(i + 1).trim(); const out = [];
    const con = x => { const c = new URL(u.toString()); c.searchParams.set('ss', x); return c.toString(); };
    const simple = nombre.replace(/\b(nacional|hotel|hostal|pensi[oó]n|apartamentos?|casa rural|casas rurales|restaurante|albergue|camping|y spa|& spa)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    if (simple && simple.toLowerCase() !== nombre.toLowerCase() && simple.length > 3) out.push(con(simple + ', ' + loc));
    if (loc) out.push(con(loc));
    return out;
  } catch { return []; }
}
const bookingSeguro = url => { const c = bookingCandidatos(url); return c.length ? c[c.length - 1] : url; };
function vigilarBooking(win, url) {
  const pendientes = bookingCandidatos(url); if (!pendientes.length) return;
  let comprobando = false, avisoEn = null;
  let nombre = ''; try { nombre = new URL(url).searchParams.get('ss') || ''; } catch { /* nada */ }
  const aviso = () => win.webContents.executeJavaScript(`(() => { if (document.getElementById('bv-aviso')) return; const d = document.createElement('div'); d.id = 'bv-aviso';
    d.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);z-index:2147483647;background:#2b2f32;color:#fff;font:14px/1.4 Segoe UI,Arial,sans-serif;padding:12px 40px 12px 16px;border-radius:10px;border-left:5px solid #F54E24;box-shadow:0 4px 18px rgba(0,0,0,.35);max-width:680px';
    d.textContent = ${JSON.stringify('Booking no encuentra «' + nombre.split(',')[0] + '» con ese nombre (puede que no esté en Booking: por ejemplo, los Paradores solo se reservan en su web). Te muestro todos los alojamientos de la zona con tus fechas y viajeros.')};
    const x = document.createElement('span'); x.textContent = '✕'; x.style.cssText = 'position:absolute;right:12px;top:10px;cursor:pointer'; x.onclick = () => d.remove(); d.appendChild(x); document.body.appendChild(d); })()`).catch(() => {});
  const comprobar = async () => {
    if (comprobando || win.isDestroyed()) return; comprobando = true;
    try {
      let vacios = 0;
      for (let n = 0; n < 10 && !win.isDestroyed(); n++) {
        await new Promise(r => setTimeout(r, 1000));
        const r = await win.webContents.executeJavaScript(`(() => { const t = document.body ? document.body.innerText : ''; const ss = document.querySelector('input[name="ss"]');
          return { cero: /Hay 0 alojamientos|\\b0 alojamientos|no se ha encontrado ning[uú]n alojamiento|No hemos encontrado|0 properties found|No properties found/i.test(t), vacio: ss ? !ss.value.trim() : null, ok: /alojamientos? encontrados?|properties found/i.test(t) && !/Hay 0 alojamientos/i.test(t) }; })()`).catch(() => null);
        if (!r) continue;
        if (r.ok && !r.cero) return;
        vacios = r.vacio === true ? vacios + 1 : 0;
        if (r.cero || vacios >= 2) {
          const sig = pendientes.shift(); if (!sig) return;
          if (!pendientes.length) avisoEn = sig;
          win.webContents.loadURL(sig); return;
        }
      }
    } finally { comprobando = false; }
  };
  win.webContents.on('did-finish-load', () => {
    const actual = win.webContents.getURL();
    if (avisoEn && actual.split('?')[0] === avisoEn.split('?')[0] && new URL(actual).searchParams.get('ss') === new URL(avisoEn).searchParams.get('ss')) { avisoEn = null; setTimeout(aviso, 1500); }
    else if (/booking\.com\/searchresults/.test(actual) && pendientes.length) comprobar();
  });
}
function openBrowser(url, title) {
  if (esExterno(url)) { shell.openExternal(url); return; }
  const win = new BrowserWindow({
    width: 1300, height: 880, parent: undefined, backgroundColor: '#ffffff',
    title: title || 'Brújula Viajes · Navegador',
    icon: path.join(__dirname, '..', 'assets', 'icon.png'),
    webPreferences: { partition: 'persist:reservas', contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'browser-preload.js'), spellcheck: false }
  });
  prepararSesionReservas();
  win.webContents.setUserAgent(chromeUA());
  const wcId = win.webContents.id;
  const menu = Menu.buildFromTemplate([
    { label: '◀ Atrás', click: () => win.webContents.navigationHistory.canGoBack() && win.webContents.navigationHistory.goBack() },
    { label: 'Adelante ▶', click: () => win.webContents.navigationHistory.canGoForward() && win.webContents.navigationHistory.goForward() },
    { label: '⟳ Recargar', accelerator: 'F5', click: () => win.webContents.reload() },
    { label: '📋 Copiar enlace', click: () => clipboard.writeText(urlOriginal(win.webContents.getURL())) },
    { label: '➕ Guardar en mi viaje', click: () => guardarDesdeNavegador(win) },
    { label: '🇪🇸 Traducir al español', accelerator: 'CmdOrCtrl+T', click: () => traducir(win) },
    { label: '🌐 Abrir en mi navegador', click: () => shell.openExternal(urlOriginal(win.webContents.getURL())) },
    { label: '🔍 Zoom', submenu: [
      { label: 'Ampliar', accelerator: 'CmdOrCtrl+=', click: () => win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5) },
      { label: 'Reducir', accelerator: 'CmdOrCtrl+-', click: () => win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5) },
      { label: 'Normal', accelerator: 'CmdOrCtrl+0', click: () => win.webContents.setZoomLevel(0) }
    ] }
  ]);
  win.setMenu(menu);
  // Clic derecho sobre un enlace: guardar ese resultado concreto
  win.webContents.on('context-menu', (_e, p) => {
    const items = [];
    if (p.linkURL) items.push({ label: '➕ Guardar este enlace en mi viaje', click: () => enviarGuardar({ url: limpiarUrl(p.linkURL), title: (p.linkText || '').trim() }) },
      { label: 'Abrir este enlace', click: () => (esExterno(p.linkURL) ? shell.openExternal(p.linkURL) : win.loadURL(p.linkURL)) }, { type: 'separator' });
    items.push({ label: '➕ Guardar esta página en mi viaje', click: () => guardarDesdeNavegador(win) });
    items.push({ label: '🇪🇸 Traducir esta página al español', click: () => traducir(win) });
    if (p.selectionText) items.push({ label: '🇪🇸 Traducir el texto seleccionado', click: () => openBrowser('https://translate.google.com/?sl=auto&tl=es&op=translate&text=' + encodeURIComponent(p.selectionText.slice(0, 4000)), 'Traducción') });
    if (p.selectionText) items.push({ label: 'Copiar', role: 'copy' });
    Menu.buildFromTemplate(items).popup({ window: win });
  });
  // Inicio de sesión con Google, Facebook, Apple…: se abre en una ventana emergente de verdad (con su opener). Antes se cargaba encima
  // de la página y la ventana se quedaba en blanco («Sign In - Google Accounts») porque el login necesita volver a la página que lo abrió.
  const AUTH = /(^|\.)(accounts\.google\.com|accounts\.youtube\.com|appleid\.apple\.com|(www\.|m\.)?facebook\.com|login\.live\.com|login\.microsoftonline\.com)$/i;
  const esAuth = u => { try { return AUTH.test(new URL(u).hostname); } catch { return false; } };
  win.webContents.setWindowOpenHandler(({ url: u }) => {
    if (esExterno(u)) { shell.openExternal(u); return { action: 'deny' }; }
    if (esAuth(u)) return { action: 'allow', overrideBrowserWindowOptions: { width: 520, height: 720, parent: win, autoHideMenuBar: true, title: 'Iniciar sesión', icon: path.join(__dirname, '..', 'assets', 'icon.png') } };
    win.loadURL(u); return { action: 'deny' };
  });
  win.webContents.on('did-create-window', child => { child.setMenu(null); child.webContents.setUserAgent(chromeUA()); });
  win.webContents.on('did-finish-load', () => { if (traduciendo.has(win.webContents.id)) aplicarTraduccion(win); });
  win.on('closed', () => traduciendo.delete(wcId));
  win.webContents.on('will-navigate', (e, u) => { if (esExterno(u)) { e.preventDefault(); shell.openExternal(u); } });
  win.webContents.on('will-redirect', (e, u) => { if (esExterno(u)) { e.preventDefault(); shell.openExternal(u); } });
  vigilarBooking(win, url);
  win.loadURL(url);
  return true;
}

function enviarGuardar(d) { if (mainWin) { mainWin.webContents.send('browser:save-link', d); mainWin.focus(); } }
function limpiarUrl(u) {
  u = urlOriginal(u);
  try { const x = new URL(u); if (/google\./.test(x.hostname) && x.pathname === '/url') return x.searchParams.get('q') || x.searchParams.get('url') || u; } catch { /* nada */ }
  return u;
}
// Si la página es una lista de resultados (Google, Maps…), se ofrece elegir uno de ellos
async function guardarDesdeNavegador(win) {
  const url = urlOriginal(win.webContents.getURL()), title = win.webContents.getTitle();
  let host = ''; try { host = new URL(url).hostname; } catch { /* nada */ }
  if (/(^|\.)google\./.test(host) && /\/search/.test(url)) {
    const lista = await win.webContents.executeJavaScript(`(() => {
      const out = [], vistos = new Set();
      document.querySelectorAll('a h3').forEach(h => { const a = h.closest('a'); if (!a || !a.href || vistos.has(a.href)) return; vistos.add(a.href);
        const bloque = a.closest('div[data-hveid], div.g') || a.parentElement; const txt = bloque ? bloque.innerText.replace(h.innerText, '').replace(/\s+/g, ' ').trim().slice(0, 200) : '';
        out.push({ title: h.innerText.trim(), url: a.href, snippet: txt }); });
      return out.slice(0, 15);
    })()`).catch(() => []);
    if (lista.length) { mainWin.webContents.send('browser:pick-links', lista.map(l => ({ ...l, url: limpiarUrl(l.url) }))); mainWin.focus(); return; }
  }
  // Texto de la página (para que la app rellene sola horarios, fechas y precios del vuelo, alojamiento…)
  const texto = await win.webContents.executeJavaScript('document.body ? document.body.innerText.slice(0, 40000) : ""').catch(() => '');
  enviarGuardar({ url, title, texto });
}

// ---------- Peticiones HTTP desde el proceso principal (sin restricciones CORS) ----------
async function httpGet(url, { json = false, timeoutMs = 25000, headers = {} } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'User-Agent': UA_APP, 'Accept-Language': 'es-ES,es;q=0.9', ...headers } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return json ? await r.json() : await r.text();
  } finally { clearTimeout(t); }
}

// Consultas a OpenStreetMap (Overpass) con servidores alternativos y reintentos
const OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.osm.ch/api/interpreter'];
const opCache = new Map();
async function overpass(q) {
  const d = loadData(); const ck = 'op:' + q.length + ':' + [...q].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
  const c = d.cache && d.cache.overpass && d.cache.overpass[ck];
  if (c && Date.now() - c.ts < 7 * 86400000) return c.data;
  const r = await overpassRed(q);
  try { const d2 = loadData(); d2.cache = d2.cache || {}; d2.cache.overpass = d2.cache.overpass || {}; d2.cache.overpass[ck] = { ts: Date.now(), data: r };
    const ks = Object.keys(d2.cache.overpass); if (ks.length > 40) ks.sort((a, b) => d2.cache.overpass[a].ts - d2.cache.overpass[b].ts).slice(0, ks.length - 40).forEach(k => delete d2.cache.overpass[k]);
    saveData(d2); } catch { /* caché opcional */ }
  return r;
}
async function overpassRed(q) {
  let ultimo = '';
  for (let ronda = 0; ronda < 3; ronda++) {
    for (const url of OVERPASS_URLS) {
      const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 30000);
      try {
        const r = await fetch(url, { method: 'POST', signal: ctrl.signal, body: 'data=' + encodeURIComponent(q), headers: { 'User-Agent': UA_APP, 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' } });
        const txt = await r.text();
        if (r.ok && txt.trim().startsWith('{')) return JSON.parse(txt);
        ultimo = 'HTTP ' + r.status;
      } catch (e) { ultimo = e.name === 'AbortError' ? 'tiempo de espera agotado' : e.message; }
      finally { clearTimeout(t); }
    }
    await new Promise(r => setTimeout(r, 3000 * (ronda + 1)));
  }
  throw new Error('OSM_SATURADO: los servidores de OpenStreetMap están saturados ahora mismo (' + ultimo + '). Inténtalo en unos minutos o usa los buscadores de abajo');
}


// Foto de un alojamiento sin clave de SerpApi: imagen de portada de su web (og:image), la de Wikidata o la de Wikimedia Commons
async function fotoAloj({ web, wikidata, commons }) {
  const filePath = f => 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(String(f).replace(/^File:/i, '').replace(/ /g, '_')) + '?width=500';
  if (commons && /^File:/i.test(commons)) return filePath(commons);
  if (wikidata && /^Q\d+$/.test(wikidata)) {
    try { const j = await httpGet('https://www.wikidata.org/wiki/Special:EntityData/' + wikidata + '.json', { json: true, timeoutMs: 12000 }); const c = j.entities[wikidata].claims.P18; if (c && c[0]) return filePath(c[0].mainsnak.datavalue.value); } catch { /* sin foto en Wikidata */ }
  }
  if (web) {
    try {
      const base = /^https?:\/\//i.test(web) ? web : 'https://' + web;
      const html = await httpGet(base, { timeoutMs: 12000, headers: { 'User-Agent': chromeUA(), Accept: 'text/html' } });
      const meta = n => (html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]+content=["\']([^"\']+)["\']', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']' + n + '["\']', 'i')) || [])[1];
      let img = meta('og:image') || meta('og:image:url') || meta('twitter:image') || meta('twitter:image:src') || (html.match(/<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i) || [])[1];
      if (!img) { // primera imagen grande que no sea logo ni icono
        const imgs = [...html.matchAll(/<img[^>]+(?:data-src|src)=["']([^"']+\.(?:jpe?g|webp|png)(?:\?[^"']*)?)["']/gi)].map(m => m[1]).filter(u => !/logo|icon|sprite|flag|bandera|avatar|pixel|blank|loader|banner-cookie|tripadvisor|booking|facebook|instagram/i.test(u));
        img = imgs[0];
      }
      if (img) { const abs = new URL(img.replace(/&amp;/g, '&'), base).toString(); return abs.replace(/^http:/i, 'https:'); }
    } catch { /* la web no responde */ }
  }
  return '';
}

// Texto de una página (blog, artículo o vídeo de YouTube) para preparar fichas de excursión
// ---------- Alojamientos desde Booking, Airbnb y Trivago ----------
// No tienen API pública: se abre cada web en una ventana OCULTA de Chromium (la misma sesión y cabeceras de Chrome que el navegador interno),
// se esperan los resultados y se leen de la página (renderer/extractores). TripAdvisor bloquea este tipo de acceso (error 403), por eso no se lee.
const EXTRACT = require('./extractores');
const esperar = ms => new Promise(r => setTimeout(r, ms));
async function ventanaOculta(url) {
  prepararSesionReservas();
  const win = new BrowserWindow({ show: false, width: 1400, height: 1100, webPreferences: { partition: 'persist:reservas', contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, preload: path.join(__dirname, 'browser-preload.js'), spellcheck: false } });
  win.webContents.setAudioMuted(true);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadURL(url).catch(() => {}); // las redirecciones antibot pueden abortar la primera carga: seguimos
  return win;
}
const jsEn = (win, code) => win.webContents.executeJavaScript(code, true).catch(() => null);
async function hasta(win, cond, ms = 25000, paso = 500) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (win.isDestroyed()) return false; if (await jsEn(win, cond)) return true; await esperar(paso); } return false; }
// Recoge resultados desplazando la página (las listas se cargan por trozos y algunas se vacían al bajar)
async function recoger(win, extractor, { max = 60, vueltas = 14, mas = '' } = {}) {
  const mapa = new Map(); let estable = 0;
  for (let k = 0; k < vueltas && mapa.size < max; k++) {
    const lst = await jsEn(win, extractor) || []; const antes = mapa.size;
    for (const x of lst) if (x.url && !mapa.has(x.url)) mapa.set(x.url, x);
    estable = mapa.size === antes ? estable + 1 : 0; if (estable >= 3) break;
    if (mas) await jsEn(win, `(() => { const b = [...document.querySelectorAll('button')].find(b => /${mas}/i.test(b.innerText)); if (b) b.click(); })()`);
    await jsEn(win, 'window.scrollBy(0, 1400)'); await esperar(900);
  }
  return [...mapa.values()];
}
const fechaCorta = f => String(f).replace(/-/g, '');
async function webAirbnb(q) {
  const slug = encodeURIComponent(q.destino.replace(/,\s*/g, '--').replace(/\s+/g, '-'));
  const url = `https://www.airbnb.es/s/${slug}/homes?checkin=${q.ida}&checkout=${q.vuelta}&adults=${q.adultos}${q.ninos ? '&children=' + q.ninos : ''}&currency=EUR&price_filter_input_type=0`;
  const win = await ventanaOculta(url);
  try { if (!await hasta(win, `document.querySelectorAll('[itemprop="itemListElement"]').length > 0`)) return []; await esperar(1200); return await recoger(win, EXTRACT.AIRBNB, { max: 54 }); } finally { if (!win.isDestroyed()) win.destroy(); }
}
async function webBooking(q) {
  const url = `https://www.booking.com/searchresults.es.html?ss=${encodeURIComponent(q.destino)}&checkin=${q.ida}&checkout=${q.vuelta}&group_adults=${q.adultos}&group_children=${q.ninos || 0}${(q.edades || []).map(e => '&age=' + e).join('')}&no_rooms=${q.habitaciones || 1}&selected_currency=EUR&lang=es`;
  const win = await ventanaOculta(url);
  try {
    if (!await hasta(win, `document.querySelectorAll('[data-testid="property-card"]').length > 0`)) return [];
    await esperar(1000); const lst = await recoger(win, EXTRACT.BOOKING, { max: 75, mas: 'cargar m[aá]s resultados|load more' });
    const qs = `?checkin=${q.ida}&checkout=${q.vuelta}&group_adults=${q.adultos}&group_children=${q.ninos || 0}${(q.edades || []).map(e => '&age=' + e).join('')}&no_rooms=${q.habitaciones || 1}`;
    lst.forEach(x => { x.url = x.url.split('?')[0] + qs; }); return lst;
  } finally { if (!win.isDestroyed()) win.destroy(); }
}
const trivagoIds = {};
async function webTrivago(q) {
  const rc = `rc-${q.habitaciones || 1}-${q.adultos}${(q.edades || []).map(e => '-' + e).join('')}`, dr = `dr-${fechaCorta(q.ida)}-${fechaCorta(q.vuelta)}`;
  let id = trivagoIds[q.destino.toLowerCase()];
  if (!id) { // El identificador del destino se obtiene una vez, escribiendo el destino en el buscador de Trivago
    const win = await ventanaOculta('https://www.trivago.es/es-ES/srl?search=200-0&q=' + encodeURIComponent(q.destino.split(',')[0]));
    try {
      if (!await hasta(win, `!!document.querySelector('[data-testid="search-form-input"]')`)) return [];
      await jsEn(win, `(() => { const i = document.querySelector('[data-testid="search-form-input"]'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, ${JSON.stringify(q.destino.split(',')[0])}); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      if (!await hasta(win, `!!document.querySelector('#suggestion-option-0')`, 10000)) return [];
      await jsEn(win, `document.querySelector('#suggestion-option-0').click()`); await esperar(1500);
      await hasta(win, `/200-[1-9]\\d*/.test(location.href)`, 3000);
      const dia = f => `document.querySelector('[data-testid="valid-calendar-day-${f}"]')`;
      for (const f of /200-[1-9]\d*/.test(win.webContents.getURL()) ? [] : [q.ida, q.vuelta]) { if (await hasta(win, `!!${dia(f)}`, 5000)) { await jsEn(win, `${dia(f)}.click()`); await esperar(600); } }
      await hasta(win, `/200-[1-9]\\d*/.test(location.href)`, 10000);
      const m = /200-([1-9]\d*)/.exec(win.webContents.getURL()); if (!m) return []; id = trivagoIds[q.destino.toLowerCase()] = m[1];
    } finally { if (!win.isDestroyed()) win.destroy(); }
  }
  const win = await ventanaOculta(`https://www.trivago.es/es-ES/srl?search=200-${id};${dr};${rc}`);
  try { if (!await hasta(win, `document.querySelectorAll('[data-testid="accommodation-list-element"]').length > 0`, 30000)) return []; await esperar(1500); return await recoger(win, EXTRACT.TRIVAGO, { max: 90, vueltas: 20 }); } finally { if (!win.isDestroyed()) win.destroy(); }
}
const quehotelesIds = {};
async function idQuehoteles(destino) {
  const k = destino.toLowerCase(); if (quehotelesIds[k]) return quehotelesIds[k];
  const nombre = destino.split(',')[0].trim();
  const probar = async term => { const t = await httpGet('https://www.quehoteles.com/buscar.php?term=' + encodeURIComponent(term) + '&l=SPA&j=1&callback=', { timeoutMs: 12000, headers: { 'User-Agent': chromeUA(), Accept: 'application/json,text/plain,*/*' } }); try { return JSON.parse(t); } catch { return []; } };
  let lst = await probar(destino).catch(() => []); if (!lst.length && nombre !== destino) lst = await probar(nombre).catch(() => []);
  const z = lst.filter(x => /^Z_\d+$/.test(x.id || ''));
  if (!z.length) return null;
  const pais = (destino.split(',')[1] || '').trim().toLowerCase();
  const x = (pais && z.find(y => String(y.pais || '').toLowerCase().includes(pais))) || z[0]; // el primero es el de más hoteles
  return (quehotelesIds[k] = { id: x.id.slice(2), texto: x.value });
}
// Dirección de resultados de Quehoteles con destino, fechas y viajeros ya puestos (para abrirla en el navegador y reservar)
async function urlQuehoteles(q) {
  const z = await idQuehoteles(q.destino); if (!z) return null;
  const dmy = f => f.split('-').reverse().join('/');
  const H = Math.max(1, Math.min(5, q.habitaciones || 1)), A = Math.max(1, Math.min(8, Math.ceil((q.adultos || 2) / H))), N = Math.min(3, Math.ceil((q.ninos || 0) / H));
  const edades = (q.edades || []).slice(0, N * H); const ed = Array.from({ length: 29 }, (_, i) => edades[i] != null ? edades[i] : '').join(':');
  return `https://www.quehoteles.com/resultados.php?IDZ=${z.id}&IDE=&txtdestino=${encodeURIComponent(z.texto)}&txtdestino_id=Z_${z.id}&H=${H}&O=${A}A${N}N&FECHA1=${q.ida ? dmy(q.ida) : ''}&FECHA2=${q.vuelta ? dmy(q.vuelta) : ''}&edadesninos=${ed}&BUSCAR=1&fr=1`;
}
ipcMain.handle('quehoteles:url', async (_e, q) => { try { return await urlQuehoteles(q || {}); } catch { return null; } });
async function webQuehoteles(q) {
  const url = await urlQuehoteles(q); if (!url) return [];
  const win = await ventanaOculta(url);
  try {
    if (!await hasta(win, `document.querySelectorAll('.result-box-hotel').length > 0`, 35000)) return [];
    await esperar(1500);
    const todos = new Map(); const sumar = lst => (lst || []).forEach(x => { if (x.url && !todos.has(x.url)) todos.set(x.url, x); });
    sumar(await jsEn(win, EXTRACT.QUEHOTELES));
    const primero = await jsEn(win, `(document.querySelector('.result-box-hotel h2') || {}).innerText || ''`);
    for (let pag = 2; pag <= 3; pag++) { // páginas siguientes (20 por página)
      if (!await jsEn(win, `!!document.querySelector('a[onclick="cambiarPagina(${pag});"]')`)) break;
      await jsEn(win, `cambiarPagina(${pag})`);
      const antes = await jsEn(win, `(document.querySelector('.result-box-hotel h2') || {}).innerText || ''`);
      if (!await hasta(win, `(document.querySelector('.result-box-hotel h2') || {}).innerText !== ${JSON.stringify(primero)} && document.querySelectorAll('.result-box-hotel').length > 0`, 15000)) break;
      await esperar(1000); sumar(await jsEn(win, EXTRACT.QUEHOTELES)); void antes;
    }
    return [...todos.values()];
  } finally { if (!win.isDestroyed()) win.destroy(); }
}
// q = { destino, ida, vuelta, adultos, ninos, edades, habitaciones, sitios }
async function buscarAlojWeb(q) {
  if (!q.destino || !q.ida || !q.vuelta) return [];
  const SIT = { booking: webBooking, airbnb: webAirbnb, trivago: webTrivago, quehoteles: webQuehoteles };
  return Promise.all((q.sitios || Object.keys(SIT)).filter(k => SIT[k]).map(async k => {
    try { const items = await Promise.race([SIT[k](q), esperar(110000).then(() => { throw new Error('tardó demasiado'); })]); return { sitio: k, items: items || [] }; }
    catch (e) { return { sitio: k, items: [], error: String(e && e.message || e) }; }
  }));
}

// ---------- Búsqueda web gratuita (sin SerpApi): Bing y, si falla, DuckDuckGo. Devuelve { title, link, snippet } ----------
async function buscarLibre(q, ultimoAnio) {
  const dia = Math.floor(Date.now() / 86400000), out = [], vistos = new Set();
  const add = (title, link, snippet) => { if (link && /^https?:/.test(link) && !vistos.has(link) && !/duckduckgo\.com\/y\.js|bing\.com\/aclick/.test(link)) { vistos.add(link); out.push({ title: (title || '').trim(), link, snippet: (snippet || '').replace(/\s+/g, ' ').trim() }); } };
  const limpia = h => h.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  try {
    const html = await httpGet('https://www.bing.com/search?count=20&setlang=es&cc=ES&q=' + encodeURIComponent(q) + (ultimoAnio ? '&filters=' + encodeURIComponent(`ex1:"ez5_${dia - 365}_${dia}"`) : ''), { timeoutMs: 15000, headers: { 'User-Agent': chromeUA(), Accept: 'text/html' } });
    for (const b of html.split(/<li class="b_algo/).slice(1)) {
      const a = /<h2[^>]*>\s*<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(b); if (!a) continue;
      let u = a[1].replace(/&amp;/g, '&'); const m = /[?&]u=a1([^&]+)/.exec(u);
      if (m) { try { u = Buffer.from(m[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'); } catch { /* enlace tal cual */ } }
      const sn = /<p[^>]*>([\s\S]*?)<\/p>/.exec(b); add(limpia(a[2]), u, sn ? limpia(sn[1]) : '');
    }
  } catch { /* probamos DuckDuckGo */ }
  if (out.length < 5) {
    try {
      const html = await httpGet('https://html.duckduckgo.com/html/?kl=es-es' + (ultimoAnio ? '&df=y' : '') + '&q=' + encodeURIComponent(q), { timeoutMs: 15000, headers: { 'User-Agent': chromeUA(), Accept: 'text/html' } });
      const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/gi; let m;
      while ((m = re.exec(html))) { let u = m[1].replace(/&amp;/g, '&'); const g = /[?&]uddg=([^&]+)/.exec(u); if (g) u = decodeURIComponent(g[1]); if (u.startsWith('//')) u = 'https:' + u; add(limpia(m[2]), u, limpia(m[3] || '')); }
    } catch { /* sin conexión */ }
  }
  return out;
}

// ---------- Carta / menú de un restaurante: busca el enlace en su web y, si no tiene, en un buscador
const decEnt = s => s.replace(/&amp;/g, '&').replace(/&#x2F;/g, '/').replace(/&#38;/g, '&');
function enlacesCarta(html, base) {
  const out = [], re = /<a\b[^>]*?href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(html))) {
    const href = decEnt(m[1].trim()), txt = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    if (/^(mailto:|tel:|javascript:|whatsapp:)/i.test(href)) continue;
    const h = href.toLowerCase(); let pts = 0;
    if (/\bcarta\b|\bmen[uú]\b|\bmenus\b|\bmenú del día\b|\bcard[aá]pio\b/.test(txt)) pts += 3;
    if (/carta|\/menu|menu\.|menus|men%c3%ba|-menu|menu-|cardapio/.test(h)) pts += 2;
    if (/\.pdf(\?|$)/.test(h) && pts) pts += 1;
    if (/(carta|menu|menú)\s*(de\s*)?(vinos|bebidas)/.test(txt)) pts -= 1;
    if (pts < 2) continue;
    try { out.push({ url: new URL(href, base).href, pts, txt: txt.slice(0, 40) }); } catch { /* enlace no válido */ }
  }
  return out.sort((a, b) => b.pts - a.pts);
}
const SITIOS_AGREGADORES = /tripadvisor|thefork|eltenedor|booking\.|yelp|google\.|facebook|instagram|youtube|wikipedia|paginasamarillas|restaurantguru|foursquare|just-eat|glovo|ubereats|wikiloc|mapcarta|infobel|2gis|opentable|minube|guiarepsol|yelu|cylex|e-oferta|tupaleta/i;
async function cartaDeWeb(web) {
  let url = /^https?:/.test(web) ? web : 'https://' + web;
  const html = await httpGet(url, { timeoutMs: 9000, headers: { 'User-Agent': chromeUA(), Accept: 'text/html' } });
  const l = enlacesCarta(html, url);
  if (l[0]) return { url: l[0].url, tipo: /men[uú]/.test(l[0].txt) && !/carta/.test(l[0].txt) ? 'menu' : 'carta', fuente: 'su web' };
  if (/\.pdf(\?|$)/i.test(url)) return { url, tipo: 'carta', fuente: 'su web' };
  return { url, tipo: 'web', fuente: 'su web' };
}
async function buscarCarta({ nombre, localidad, web }) {
  try { if (web) { const r = await cartaDeWeb(web); if (r.tipo !== 'web') return r; var respaldo = r; } } catch { /* probamos el buscador */ }
  try {
    const q = `"${nombre}" ${localidad || ''} carta menú`;
    const html = await httpGet('https://html.duckduckgo.com/html/?kl=es-es&q=' + encodeURIComponent(q), { timeoutMs: 9000, headers: { 'User-Agent': chromeUA(), Accept: 'text/html' } });
    const res = []; const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi; let m;
    while ((m = re.exec(html)) && res.length < 6) {
      let u = decEnt(m[1]); const g = /[?&]uddg=([^&]+)/.exec(u); if (g) u = decodeURIComponent(g[1]); if (u.startsWith('//')) u = 'https:' + u;
      if (/^https?:/.test(u)) res.push({ url: u, txt: m[2].replace(/<[^>]+>/g, ' ').toLowerCase() });
    }
    const nom = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2);
    const rel = x => { const t = (x.txt + ' ' + x.url).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return nom.length && nom.filter(w => t.includes(w)).length >= Math.min(2, nom.length); };
    const dir = res.filter(x => !SITIOS_AGREGADORES.test(x.url) && rel(x));
    for (const x of dir.slice(0, 2)) {
      if (/\.pdf(\?|$)/i.test(x.url) || /carta|menu/.test(x.url.toLowerCase())) return { url: x.url, tipo: /carta/.test(x.url.toLowerCase()) ? 'carta' : 'menu', fuente: 'buscador', probable: true };
      try { const r = await cartaDeWeb(x.url); if (r.tipo !== 'web') return { ...r, fuente: 'buscador', probable: true }; if (!respaldo) respaldo = { ...r, fuente: 'buscador' }; } catch { /* siguiente */ }
    }
    if (!respaldo && dir[0]) respaldo = { url: dir[0].url, tipo: 'web', fuente: 'buscador' };
  } catch { /* sin conexión */ }
  return respaldo || { url: '', tipo: null };
}

async function webTexto(url) {
  const html = await httpGet(url, { timeoutMs: 30000, headers: { 'User-Agent': chromeUA(), Accept: 'text/html' } });
  const dec = s => s.replace(/\\n/g, '\n').replace(/\\u0026/g, '&').replace(/\\"/g, '"').replace(/\\\//g, '/');
  if (/youtube\.com|youtu\.be/.test(url)) {
    const desc = (html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/) || [])[1] || '';
    const titulo = (html.match(/<meta name="title" content="([^"]*)"/) || [])[1] || '';
    const seg = +((html.match(/"lengthSeconds":"(\d+)"/) || [])[1] || 0);
    return { titulo, texto: dec(desc), duracionVideo: seg, tipo: 'youtube' };
  }
  const titulo = (html.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1] || '';
  const cuerpo = html.replace(/<(script|style|noscript|svg|header|footer|nav|aside)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/li>|<\/h\d>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, '’').replace(/&#[0-9]+;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n');
  const imagen = (html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) || [])[1] || '';
  return { titulo, texto: cuerpo.slice(0, 60000), tipo: 'web', imagen: /^https:\/\//.test(imagen) ? imagen : '' };
}

// Precios medios de carburantes en España (Ministerio, datos en tiempo real)
async function fuelPrices() {
  const d = loadData();
  const c = d.cache && d.cache.fuel;
  if (c && Date.now() - c.ts < 6 * 3600 * 1000) return c;
  const url = 'https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/';
  try {
    const j = await httpGet(url, { json: true, timeoutMs: 60000, headers: { Accept: 'application/json' } });
    const list = j.ListaEESSPrecio || [];
    const keys = { gasolina95: 'Precio Gasolina 95 E5', gasolina98: 'Precio Gasolina 98 E5', diesel: 'Precio Gasoleo A', glp: 'Precio Gases licuados del petróleo' };
    const out = { ts: Date.now(), fecha: j.Fecha || new Date().toLocaleString('es-ES'), fuente: 'Ministerio para la Transición Ecológica (Geoportal Gasolineras)', estaciones: list.length, medias: {}, porProvincia: {} };
    for (const [k, field] of Object.entries(keys)) {
      let sum = 0, n = 0; const prov = {};
      for (const e of list) {
        const v = parseFloat(String(e[field] || '').replace(',', '.'));
        if (!isNaN(v) && v > 0) {
          sum += v; n++;
          const p = e['Provincia'];
          prov[p] = prov[p] || [0, 0]; prov[p][0] += v; prov[p][1]++;
        }
      }
      out.medias[k] = n ? +(sum / n).toFixed(3) : null;
      out.porProvincia[k] = Object.fromEntries(Object.entries(prov).map(([p, [s, m]]) => [p, +(s / m).toFixed(3)]));
    }
    d.cache = d.cache || {}; d.cache.fuel = out; saveData(d);
    return out;
  } catch (e) {
    if (c) return { ...c, aviso: 'No se pudo actualizar ahora (' + e.message + '). Se muestran los últimos precios guardados.' };
    return { error: 'No se pudo consultar el servicio oficial de precios (' + e.message + '). Introduce el precio manualmente.' };
  }
}

// ---------- Exportación de informes ----------
async function exportPdf(html, nombre, opts) {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, { title: 'Guardar informe en PDF', defaultPath: nombre + '.pdf', filters: [{ name: 'PDF', extensions: ['pdf'] }] });
  if (canceled) return { ok: false };
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const pie = opts && opts.pie;
  const esc = t => String(t || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // Itinerario: página a sangre con fondo crema y pie con el título y el número de página
  const pdf = await w.webContents.printToPDF(pie ? {
    pageSize: 'A4', printBackground: true, preferCSSPageSize: true, displayHeaderFooter: true, margins: { top: 0, bottom: 0.5, left: 0, right: 0 },
    headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;height:100%;margin:0;padding:0 15mm 0;background:#faf6ef;-webkit-print-color-adjust:exact;font-family:Segoe UI,Arial,sans-serif;font-size:7.5pt;color:#8a8f87;display:flex;justify-content:space-between;align-items:center;border-top:0"><span>${esc(pie)}</span><span class="pageNumber"></span></div>`
  } : { pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } });
  w.destroy();
  fs.writeFileSync(filePath, pdf);
  shell.openPath(filePath);
  return { ok: true, filePath };
}

async function exportDocx(report, nombre) {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, { title: 'Guardar informe en Word', defaultPath: nombre + '.docx', filters: [{ name: 'Documento de Word', extensions: ['docx'] }] });
  if (canceled) return { ok: false };
  const buf = await buildDocx(report);
  fs.writeFileSync(filePath, buf);
  shell.openPath(filePath);
  return { ok: true, filePath };
}

async function printHtml(html) {
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  return new Promise(res => w.webContents.print({ printBackground: true }, (ok, err) => { w.destroy(); res({ ok, err }); }));
}

// ---------- IPC ----------
// Abre Claude de escritorio (si está instalado) con la petición ya escrita; si no, la web
const { execFile } = require('child_process');
function hayClaudeEscritorio() {
  if (process.platform !== 'win32') return Promise.resolve(process.platform === 'darwin');
  return new Promise(res => execFile('reg', ['query', 'HKEY_CLASSES_ROOT\\claude'], { windowsHide: true }, err => res(!err)));
}
// ---------- Material del viaje (carpeta del PC con vídeos, capturas y documentos)
const Material = require('./material');
ipcMain.handle('material:elegir', async () => {
  const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || undefined, { title: 'Elige la carpeta con el material del viaje', properties: ['openDirectory'] });
  return r.canceled || !r.filePaths[0] ? null : r.filePaths[0];
});
ipcMain.handle('material:escanear', async (e, base) => { if (!base || !fs.existsSync(base)) return { error: 'No encuentro la carpeta (¿se ha movido?)' }; return Material.escanear(base); });
ipcMain.handle('material:abrir', async (e, base, rel) => { const abs = rel ? Material.dentro(base, rel) : base; if (!abs || !fs.existsSync(abs)) return 'No encuentro el archivo'; return shell.openPath(abs); });
// Documento de transcripciones montado por la app (se guarda en la carpeta de datos de la app)
ipcMain.handle('material:guardarDoc', (e, nombre, texto) => {
  const dir = path.join(app.getPath('userData'), 'material'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, String(nombre || 'Transcripciones').replace(/[\\/:*?"<>|]/g, ' ').trim().slice(0, 80) + '.md'); fs.writeFileSync(f, String(texto || ''), 'utf8'); return f;
});
ipcMain.handle('material:abrirDoc', (e, ruta) => { const base = path.join(app.getPath('userData'), 'material') + path.sep; if (!String(ruta).startsWith(base) || !fs.existsSync(ruta)) return 'No encuentro el documento'; return shell.openPath(ruta); });
// Hoja de fotogramas de un vídeo (para arrastrarla a Claude, que no ve vídeos): se carga el vídeo en una ventana oculta y se dibujan 9 instantes
ipcMain.handle('material:fotogramas', async (e, base, rel) => {
  const abs = Material.dentro(base, rel); if (!abs || !fs.existsSync(abs)) return { error: 'No encuentro el vídeo' };
  const tmp = path.join(os.tmpdir(), 'bv-frames.html'); fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><body></body>');
  const win = new BrowserWindow({ show: false, width: 800, height: 600, webPreferences: { sandbox: true, contextIsolation: true, webSecurity: false, backgroundThrottling: false } });
  try {
    await win.loadFile(tmp);
    const url = require('url').pathToFileURL(abs).href;
    const dataUrl = await Promise.race([win.webContents.executeJavaScript(`(async () => {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = ${JSON.stringify(url)}; document.body.appendChild(v);
      await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = () => ko(new Error('formato no compatible')); });
      const d = v.duration || 1, N = 9, W = 480, H = Math.round(W * (v.videoHeight || 270) / (v.videoWidth || 480)), c = document.createElement('canvas'); c.width = W * 3; c.height = H * 3; const x = c.getContext('2d');
      x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height);
      for (let i = 0; i < N; i++) { v.currentTime = Math.min(d - 0.1, d * (i + 0.5) / N); await new Promise(r => { v.onseeked = r; }); x.drawImage(v, (i % 3) * W, Math.floor(i / 3) * H, W, H);
        x.fillStyle = 'rgba(0,0,0,.6)'; x.fillRect((i % 3) * W, Math.floor(i / 3) * H, 70, 22); x.fillStyle = '#fff'; x.font = '14px sans-serif'; const t = Math.round(v.currentTime); x.fillText(Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), (i % 3) * W + 8, Math.floor(i / 3) * H + 16); }
      return c.toDataURL('image/jpeg', 0.8);
    })()`), new Promise((_, ko) => setTimeout(() => ko(new Error('tardó demasiado')), 60000))]);
    const dir = path.join(app.getPath('userData'), 'material'); fs.mkdirSync(dir, { recursive: true });
    const out = path.join(dir, path.basename(rel).replace(/\.[^.]+$/, '') + ' (fotogramas).jpg');
    fs.writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64')); shell.showItemInFolder(out);
    return { ruta: out };
  } catch (err) { return { error: 'No pude leer ese vídeo: ' + err.message }; }
  finally { try { win.destroy(); } catch (e) { /* ya cerrada */ } }
});

// Fotogramas sueltos de un vídeo (para leer el texto que sale en pantalla)
async function capturarFrames(abs, n) {
  const tmp = path.join(os.tmpdir(), 'bv-frames.html'); fs.writeFileSync(tmp, '<!doctype html><meta charset="utf-8"><body></body>');
  const win = new BrowserWindow({ show: false, width: 800, height: 600, webPreferences: { sandbox: true, contextIsolation: true, webSecurity: false, backgroundThrottling: false } });
  try {
    await win.loadFile(tmp);
    const url = require('url').pathToFileURL(abs).href;
    const lista = await Promise.race([win.webContents.executeJavaScript(`(async () => {
      const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = ${JSON.stringify(url)}; document.body.appendChild(v);
      await new Promise((ok, ko) => { v.onloadeddata = ok; v.onerror = () => ko(new Error('formato no compatible')); });
      const d = v.duration || 1, N = ${n}, W = Math.min(1080, v.videoWidth || 720), H = Math.round(W * (v.videoHeight || 405) / (v.videoWidth || 720)), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), out = [];
      for (let i = 0; i < N; i++) { v.currentTime = Math.min(d - 0.1, d * (i + 0.5) / N); await new Promise(r => { v.onseeked = r; }); x.drawImage(v, 0, 0, W, H); out.push(c.toDataURL('image/png').split(',')[1]); }
      return out;
    })()`), new Promise((_, ko) => setTimeout(() => ko(new Error('tardó demasiado')), 90000))]);
    return lista.map(b => Buffer.from(b, 'base64'));
  } finally { try { win.destroy(); } catch (e) { /* ya cerrada */ } }
}
// Lee el texto de una imagen o de los fotogramas de un vídeo (OCR local)
ipcMain.handle('material:ocr', async (e, base, rel) => {
  const abs = Material.dentro(base, rel); if (!abs || !fs.existsSync(abs)) return { error: 'No encuentro el archivo' };
  try {
    const tipo = Material.tipoDe(path.extname(abs).toLowerCase());
    const ims = tipo === 'video' ? await capturarFrames(abs, 8) : tipo === 'imagen' ? [abs] : null;
    if (!ims) return { error: 'Solo se lee texto en imágenes y vídeos' };
    const texto = await require('./ocr').leer(ims);
    return { texto };
  } catch (err) { return { error: 'No pude leerlo: ' + err.message }; }
});

ipcMain.handle('claude:abrir', async (_e, texto) => {
  texto = String(texto || ''); clipboard.writeText(texto);
  const app_ = await hayClaudeEscritorio(), enc = encodeURIComponent(texto);
  const rellena = enc.length <= 6500; // enlaces muy largos no los acepta Windows: se deja copiado para pegar
  const base = app_ ? 'claude://claude.ai/new' : 'https://claude.ai/new';
  try { await shell.openExternal(base + (rellena ? '?q=' + enc : '')); } catch { await shell.openExternal('https://claude.ai/new'); return { app: false, rellena: false }; }
  return { app: app_, rellena };
});
// Documentos del viaje (billetes, reservas…): se copian a la carpeta de datos de la app
ipcMain.handle('docs:add', async (_e, viajeId) => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { title: 'Añadir documentos al viaje', properties: ['openFile', 'multiSelections'] });
  if (canceled || !filePaths.length) return [];
  const dir = require('path').join(app.getPath('userData'), 'documentos', String(viajeId).replace(/[^\w-]/g, '_')); require('fs').mkdirSync(dir, { recursive: true });
  return filePaths.map(f => { const base = require('path').basename(f), id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), dest = require('path').join(dir, id + '-' + base);
    require('fs').copyFileSync(f, dest); return { id, nombre: base, ruta: dest, tam: require('fs').statSync(dest).size, fecha: new Date().toISOString().slice(0, 10) }; });
});
ipcMain.handle('docs:open', (_e, ruta) => { const base = require('path').join(app.getPath('userData'), 'documentos'); if (!String(ruta).startsWith(base)) return 'ruta no válida'; return shell.openPath(ruta); });
ipcMain.handle('docs:del', (_e, ruta) => { const base = require('path').join(app.getPath('userData'), 'documentos'); if (String(ruta).startsWith(base)) { try { require('fs').unlinkSync(ruta); } catch { /* ya no existe */ } } return true; });
ipcMain.handle('ics:save', async (_e, texto, nombre) => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, { title: 'Guardar calendario del viaje', defaultPath: String(nombre || 'viaje').replace(/[\\/:*?"<>|]/g, '') + '.ics', filters: [{ name: 'Calendario (.ics)', extensions: ['ics'] }] });
  if (canceled || !filePath) return null; require('fs').writeFileSync(filePath, texto, 'utf8'); return filePath;
});
ipcMain.handle('data:load', () => loadData());
ipcMain.handle('data:save', (_e, d) => saveData(d));
ipcMain.handle('data:path', () => dataFile());
ipcMain.handle('browser:open', (_e, url, title) => openBrowser(url, title));
ipcMain.handle('external:open', (_e, url) => shell.openExternal(bookingSeguro(url)));
ipcMain.handle('clipboard:write', (_e, t) => { clipboard.writeText(t); return true; });
ipcMain.handle('http:json', (_e, url) => httpGet(url, { json: true }));
ipcMain.handle('osm:overpass', (_e, q) => overpass(q));
// ---------- Vuelos: Google Flights sin clave (ventana oculta)
const VW = require('./vuelos-web');
async function unaBusquedaVuelos(b) {
  const url = VW.urlVuelos(b); const win = await ventanaOculta(url);
  try {
    await esperar(1500);
    for (let k = 0; k < 4; k++) { // consentimiento de Google
      const u = win.isDestroyed() ? '' : win.webContents.getURL();
      if (/consent\./.test(u)) { await jsEn(win, VW.CLIC_CONSENT); await esperar(2500); if (!/consent\./.test(win.webContents.getURL())) break; } else break;
    }
    if (/consent\./.test(win.isDestroyed() ? '' : win.webContents.getURL())) { win.loadURL(url).catch(() => {}); await esperar(2000); }
    const ok = await hasta(win, `[...document.querySelectorAll('li [aria-label*="euros"], li[aria-label*="euros"]')].length > 0`, 30000, 700);
    if (!ok) return { b, url, lista: [], tendencia: '' };
    await esperar(1200);
    const lista = (await jsEn(win, VW.EXTRAE)) || []; const tendencia = (await jsEn(win, VW.TENDENCIA)) || '';
    return { b, url, lista, tendencia };
  } finally { if (!win.isDestroyed()) win.destroy(); }
}
async function buscarVuelosWeb(q) {
  const bs = (q.busquedas || []).slice(0, 14), out = []; let i = 0;
  const trabajador = async () => { while (i < bs.length) { const b = bs[i++]; try { out.push(await unaBusquedaVuelos(b)); } catch (e) { out.push({ b, url: VW.urlVuelos(b), lista: [], error: String(e.message || e) }); } } };
  await Promise.all([trabajador(), trabajador(), trabajador()]);
  return out;
}
ipcMain.handle('vuelos:web', (_e, q) => buscarVuelosWeb(q || {}));
ipcMain.handle('aloj:web', (_e, q) => buscarAlojWeb(q || {}));
ipcMain.handle('web:buscar', (_e, q, anio) => buscarLibre(q, anio));
ipcMain.handle('carta:buscar', (_e, q) => buscarCarta(q || {}));
ipcMain.handle('web:texto', (_e, u) => webTexto(u));
ipcMain.handle('foto:aloj', (_e, q) => fotoAloj(q || {}));
ipcMain.handle('fuel:prices', (_e, force) => { if (force) { const d = loadData(); if (d.cache) delete d.cache.fuel; saveData(d); } return fuelPrices(); });
ipcMain.handle('export:pdf', (_e, html, nombre, opts) => exportPdf(html, nombre, opts));
ipcMain.handle('export:docx', (_e, report, nombre) => exportDocx(report, nombre));
ipcMain.handle('export:print', (_e, html) => printHtml(html));
ipcMain.handle('backup:export', async () => {
  const { canceled, filePath } = await dialog.showSaveDialog(mainWin, { title: 'Copia de seguridad', defaultPath: 'brujula-copia.json', filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (canceled) return false; fs.writeFileSync(filePath, JSON.stringify(loadData(), null, 2)); return true;
});
ipcMain.handle('backup:import', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(mainWin, { title: 'Restaurar copia', filters: [{ name: 'JSON', extensions: ['json'] }], properties: ['openFile'] });
  if (canceled) return null; const d = JSON.parse(fs.readFileSync(filePaths[0], 'utf8')); if (!Array.isArray(d.viajes)) throw new Error('Archivo no válido'); saveData(d); return d;
});

app.whenReady().then(() => {
  app.setAppUserModelId('es.brujula.viajes');
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
