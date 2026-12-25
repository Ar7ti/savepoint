const { contextBridge, ipcRenderer, webUtils } = require('electron');
const names = ['init', 'save', 'startLocal', 'signIn', 'signOut', 'syncNow', 'pickClient', 'pickProgram', 'setLaunch', 'runLaunch', 'setAutostart', 'exportData', 'importData', 'runOne', 'programs', 'icons', 'news', 'addChannel', 'removeChannel', 'openLink', 'focus', 'quick', 'quickClose', 'islandHover', 'openMain', 'setOption', 'claudeConnect', 'claudeAsk', 'claudeUndo', 'claudeOff'];
const api = Object.fromEntries(names.map((n) => [n, async (arg) => {
  const r = await ipcRenderer.invoke(n, arg);
  if (r.error) throw new Error(r.error);
  return r.ok;
}]));
api.onState = (cb) => { ipcRenderer.on('state', (_e, v) => cb(v)); };
api.onSync = (cb) => { ipcRenderer.on('sync', (_e, v) => cb(v)); };
for (const n of ['work', 'mode', 'info', 'claude', 'morning']) api['on' + n[0].toUpperCase() + n.slice(1)] = (cb) => { ipcRenderer.on(n, (_e, v) => cb(v)); };
api.pathOf = (file) => webUtils.getPathForFile(file); // where a dropped file lives
contextBridge.exposeInMainWorld('api', api);
