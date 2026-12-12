const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('data:load'),
  save: d => ipcRenderer.invoke('data:save', d),
  dataPath: () => ipcRenderer.invoke('data:path'),
  openBrowser: (url, title) => ipcRenderer.invoke('browser:open', url, title),
  openExternal: url => ipcRenderer.invoke('external:open', url),
  copy: t => ipcRenderer.invoke('clipboard:write', t),
  getJson: url => ipcRenderer.invoke('http:json', url),
  webTexto: u => ipcRenderer.invoke('web:texto', u),
  fotoAloj: q => ipcRenderer.invoke('foto:aloj', q),
  serp: p => ipcRenderer.invoke('serp:search', p),
  overpass: q => ipcRenderer.invoke('osm:overpass', q),
  fuel: force => ipcRenderer.invoke('fuel:prices', force),
  deals: feeds => ipcRenderer.invoke('deals:get', feeds),
  exportPdf: (html, n, o) => ipcRenderer.invoke('export:pdf', html, n, o),
  exportDocx: (r, n) => ipcRenderer.invoke('export:docx', r, n),
  print: html => ipcRenderer.invoke('export:print', html),
  backupExport: () => ipcRenderer.invoke('backup:export'),
  backupImport: () => ipcRenderer.invoke('backup:import'),
  onPickLinks: cb => ipcRenderer.on('browser:pick-links', (_e, d) => cb(d)),
  onSaveLink: cb => ipcRenderer.on('browser:save-link', (_e, d) => cb(d))
});
