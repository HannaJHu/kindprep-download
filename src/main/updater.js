// Keeps the installed app up to date from GitHub Releases.
// It checks when the app opens and every 6 hours. A new version downloads in the background,
// then installs when you close Kindprep, or right away if you click "Update now" on Home.
// Only runs in the installed app (not when started with npm start).
const { app } = require('electron');

let autoUpdater = null;
let state = { current: require('../../package.json').version, latest: '', status: 'idle', message: '' };
let notify = () => {};

function set(patch) { state = { ...state, ...patch }; notify(state); }

let early = () => false; // the maker's laptop gets new versions first
let busy = () => false; // in a call: never download or restart then
function startUpdater(onStatus, opts = {}) {
  notify = onStatus; busy = opts.busy || busy; early = opts.early || early;
  if (!app.isPackaged) { set({ status: 'dev', message: 'Updates only run in the installed app.' }); return; }
  try { ({ autoUpdater } = require('electron-updater')); } catch { set({ status: 'error', message: 'The updater is missing.' }); return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.on('checking-for-update', () => { if (state.status !== 'ready') set({ status: 'checking', message: 'Checking for updates...' }); });
  autoUpdater.on('update-not-available', (i) => { // also when a version was taken back: it must not install itself on close
    autoUpdater.autoInstallOnAppQuit = false; set({ status: 'latest', latest: i.version, message: `You have the newest version (${state.current}).` }); });
  autoUpdater.on('update-available', (i) => set({ status: 'downloading', latest: i.version, message: `Downloading version ${i.version}...` }));
  autoUpdater.on('download-progress', (p) => set({ status: 'downloading', message: `Downloading version ${state.latest}... ${Math.round(p.percent)}%` }));
  autoUpdater.on('update-downloaded', (i) => { autoUpdater.autoInstallOnAppQuit = true; set({ status: 'ready', latest: i.version, message: `Version ${i.version} is ready. Click "Update now", or it installs when you close Kindprep.` }); });
  autoUpdater.on('error', (e) => { if (state.status !== 'ready') set({ status: 'error', message: `Could not check for updates (${String(e?.message || e).slice(0, 120)}). Check your internet.` }); });
  check();
  setInterval(check, 6 * 60 * 60 * 1000);
}

function check() {
  if (autoUpdater && !busy()) { autoUpdater.allowPrerelease = Boolean(early()); autoUpdater.checkForUpdates().catch(() => {}); }
  return state;
}

// Closes the app, installs the new version, and opens it again.
function installNow() {
  if (busy()) return false;
  if (autoUpdater && state.status === 'ready') { setImmediate(() => autoUpdater.quitAndInstall(true, true)); return true; }
  return false;
}

module.exports = { startUpdater, check, installNow, getState: () => state };
