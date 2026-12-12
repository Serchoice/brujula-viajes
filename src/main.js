// Brújula Viajes - proceso principal (Electron)
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, clipboard, session } = require('electron');
const path = require('path');
const fs = require('fs');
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
function traducir(win) {
  const actual = win.webContents.getURL();
  if (/translate\.goog|translate\.google\./.test(actual)) { win.loadURL(urlOriginal(actual)); return; } // segunda vez: volver al original
  win.loadURL('https://translate.google.com/translate?sl=auto&tl=es&hl=es&u=' + encodeURIComponent(actual));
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
  win.webContents.setWindowOpenHandler(({ url: u }) => { if (esExterno(u)) shell.openExternal(u); else win.loadURL(u); return { action: 'deny' }; });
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
  enviarGuardar({ url, title });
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

// Búsquedas automáticas (SerpApi: Google Hoteles, Google Flights, Google Maps)
async function serpSearch(params) {
  const key = ((loadData().ajustes || {}).serpapiKey || '').trim();
  if (!key) throw new Error('SIN_CLAVE');
  const qs = new URLSearchParams({ ...params, api_key: key, hl: params.hl || 'es', gl: params.gl || 'es' });
  const ctrl = new AbortController(); const t = setTimeout(() => ctrl.abort(), 60000);
  try {
    const r = await fetch('https://serpapi.com/search.json?' + qs.toString(), { signal: ctrl.signal, headers: { 'User-Agent': UA_APP } });
    const j = await r.json().catch(() => ({}));
    if (j.error) {
      if (/hasn't returned any results/i.test(j.error)) return { vacio: true };
      throw new Error(/Invalid API key/i.test(j.error) ? 'La clave de SerpApi no es válida. Revísala en Ajustes.' : /run out of searches/i.test(j.error) ? 'Se han agotado las búsquedas del mes en tu cuenta de SerpApi.' : j.error);
    }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return j;
  } finally { clearTimeout(t); }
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

// Lector de RSS de chollos de viaje
function parseRss(xml, fuente) {
  const items = [];
  const get = (s, tag) => { const m = s.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'i')); return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').trim() : ''; };
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const s = m[0];
    const desc = get(s, 'description');
    const img = (s.match(/<media:content[^>]+url="([^"]+)"/i) || s.match(/<enclosure[^>]+url="([^"]+)"/i) || desc.match(/<img[^>]+src="([^"]+)"/i) || [])[1] || '';
    const precio = (get(s, 'title') + ' ' + desc).match(/(\d{1,5}(?:[.,]\d{1,2})?)\s?€/);
    items.push({
      fuente, titulo: get(s, 'title').replace(/&#8211;/g, '–').replace(/&#8217;/g, '’').replace(/&amp;/g, '&'),
      enlace: get(s, 'link'), fecha: get(s, 'pubDate'),
      resumen: desc.replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&#8230;|\[&#8230;\]/g, '…').replace(/\s+/g, ' ').slice(0, 260),
      imagen: img, precio: precio ? precio[1] + ' €' : ''
    });
  }
  return items;
}

async function deals(feeds) {
  const results = await Promise.allSettled(feeds.map(async f => parseRss(await httpGet(f.url), f.nombre)));
  const items = []; const errores = [];
  results.forEach((r, i) => r.status === 'fulfilled' ? items.push(...r.value) : errores.push(feeds[i].nombre + ': ' + r.reason.message));
  items.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
  return { items, errores };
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
ipcMain.handle('data:load', () => loadData());
ipcMain.handle('data:save', (_e, d) => saveData(d));
ipcMain.handle('data:path', () => dataFile());
ipcMain.handle('browser:open', (_e, url, title) => openBrowser(url, title));
ipcMain.handle('external:open', (_e, url) => shell.openExternal(bookingSeguro(url)));
ipcMain.handle('clipboard:write', (_e, t) => { clipboard.writeText(t); return true; });
ipcMain.handle('http:json', (_e, url) => httpGet(url, { json: true }));
ipcMain.handle('osm:overpass', (_e, q) => overpass(q));
ipcMain.handle('serp:search', (_e, p) => serpSearch(p));
ipcMain.handle('web:texto', (_e, u) => webTexto(u));
ipcMain.handle('foto:aloj', (_e, q) => fotoAloj(q || {}));
ipcMain.handle('fuel:prices', (_e, force) => { if (force) { const d = loadData(); if (d.cache) delete d.cache.fuel; saveData(d); } return fuelPrices(); });
ipcMain.handle('deals:get', (_e, feeds) => deals(feeds));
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
