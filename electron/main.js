'use strict';
/* =========================================================================
   온기 타자 (WarmType) PC 위젯 — Electron 메인 프로세스
   · 프레임 없는 위젯 창 (기본 460×680, 최소 340×420, 자유 리사이즈)
   · 크기 프리셋: 미니(접힘 바 380×78) / 표준(460×680) / 넓게(820×620)
   · 마지막 창 크기·위치·프리셋·항상 위 상태를 기억해 다음 실행에 복원
   · F5 / Ctrl+R 새로고침, Alt+1/2/3 크기 전환
   · 항상 위(Always on Top) 고정, 트레이 상주, 닫으면 트레이로 숨김
   · electron-updater + GitHub Releases 자동 업데이트 (설치본 NSIS 기준)
   · 화면은 app/ 의 내장 파일만 씁니다 (서버 없음)
   ========================================================================= */

const { app, BrowserWindow, ipcMain, Menu, Tray, nativeImage, screen, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const IS_MAC = process.platform === 'darwin';
const APP_ID = 'studio.ondocha.warmtype';
const APP_NAME = '온기 타자 (WarmType)';
const INDEX_FILE = path.join(__dirname, '..', 'app', 'index.html');

/* ── 창 크기 ─────────────────────────────────────────────────────────── */
const MIN_W = 340;
const MIN_H = 420;
const PRESETS = {
  mini: { width: 380, height: 64, label: '미니' },
  standard: { width: 460, height: 680, label: '표준' },
  wide: { width: 820, height: 620, label: '넓게' }
};
const MINI_MAX_W = 900;
const MINI_MIN_H = 52;
const MINI_MAX_H = 96;

/* 데이터 폴더를 앱 이름과 분리해 고정 (한글 경로·이름 변경에 흔들리지 않게) */
const DATA_DIR = path.join(app.getPath('appData'), 'WarmType');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (err) { console.error('[warmtype] data dir', err); }
app.setPath('userData', DATA_DIR);

const STATE_FILE = path.join(DATA_DIR, 'window-state.json');

let win = null;
let tray = null;
let quitting = false;
let preset = 'standard';
let pinned = false;

/* 마지막 일반(미니 아님) 창 자리 — 미니에서 돌아올 때 그대로 씁니다 */
let normalBounds = null;
/* 프리셋별 마지막 크기 */
const presetSizes = {
  standard: { width: PRESETS.standard.width, height: PRESETS.standard.height },
  wide: { width: PRESETS.wide.width, height: PRESETS.wide.height }
};
let miniPos = null;

/* ── 파일 유틸 ───────────────────────────────────────────────────────── */
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return fallback; }
}
function writeJSONAtomic(file, value) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (e) { /* 기록 실패는 앱을 멈추지 않는다 */ }
}
function debounce(fn, ms) {
  let t = 0;
  return function () {
    clearTimeout(t);
    t = setTimeout(fn, ms);
  };
}

/* ── 창 자리 검증 ────────────────────────────────────────────────────── */
function clampToDisplay(b) {
  if (!b || !Number.isFinite(b.width) || !Number.isFinite(b.height)) return null;
  const area = screen.getDisplayMatching({
    x: Math.round(b.x || 0), y: Math.round(b.y || 0),
    width: Math.round(b.width), height: Math.round(b.height)
  }).workArea;
  const width = Math.max(MIN_W, Math.min(Math.round(b.width), area.width));
  const height = Math.max(MIN_H, Math.min(Math.round(b.height), area.height));
  const x = Math.min(Math.max(Math.round(b.x || 0), area.x), area.x + area.width - width);
  const y = Math.min(Math.max(Math.round(b.y || 0), area.y), area.y + area.height - height);
  return { x, y, width, height };
}

function defaultBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = Math.min(PRESETS.standard.width, area.width - 40);
  const height = Math.min(PRESETS.standard.height, area.height - 80);
  return {
    width,
    height,
    x: Math.round(area.x + area.width - width - 36),
    y: Math.round(area.y + 64)
  };
}

function defaultMiniBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  const width = PRESETS.mini.width;
  const height = PRESETS.mini.height;
  const base = normalBounds || defaultBounds();
  return {
    x: Math.round(Math.min(Math.max(base.x + base.width - width, area.x), area.x + area.width - width)),
    y: Math.round(Math.min(Math.max(base.y, area.y), area.y + area.height - height)),
    width,
    height
  };
}

/* ── 상태 저장/복원 ─────────────────────────────────────────────────── */
function saveState() {
  if (!win || win.isDestroyed()) return;
  const b = (preset === 'mini') ? null : win.getBounds();
  if (b) {
    presetSizes[preset] = { width: b.width, height: b.height };
    normalBounds = { x: b.x, y: b.y, width: b.width, height: b.height };
  } else if (preset === 'mini') {
    const mb = win.getBounds();
    miniPos = { x: mb.x, y: mb.y };
  }
  writeJSONAtomic(STATE_FILE, {
    preset,
    pinned,
    normalBounds,
    presetSizes,
    miniPos,
    savedAt: new Date().toISOString()
  });
}

function readState() {
  const st = readJSON(STATE_FILE, null) || {};
  if (st.presetSizes && typeof st.presetSizes === 'object') {
    ['standard', 'wide'].forEach(function (k) {
      const s = st.presetSizes[k];
      if (s && Number.isFinite(s.width) && Number.isFinite(s.height)) {
        presetSizes[k] = {
          width: Math.max(MIN_W, Math.min(4096, Math.round(s.width))),
          height: Math.max(MIN_H, Math.min(4096, Math.round(s.height)))
        };
      }
    });
  }
  /* 저장된 자리는 화면 밖이어도 크기는 살리고, 자리만 clampToDisplay 가 당겨 옵니다
     (모니터를 뽑았거나 해상도가 바뀐 경우) */
  const nb = st.normalBounds;
  if (nb && Number.isFinite(nb.x) && Number.isFinite(nb.y) &&
      Number.isFinite(nb.width) && Number.isFinite(nb.height)) {
    normalBounds = {
      x: Math.round(nb.x),
      y: Math.round(nb.y),
      width: Math.max(MIN_W, Math.min(4096, Math.round(nb.width))),
      height: Math.max(MIN_H, Math.min(4096, Math.round(nb.height)))
    };
  }
  if (st.miniPos && Number.isFinite(st.miniPos.x) && Number.isFinite(st.miniPos.y)) {
    miniPos = { x: Math.round(st.miniPos.x), y: Math.round(st.miniPos.y) };
  }
  pinned = !!st.pinned;
  preset = PRESETS[st.preset] ? st.preset : 'standard';
  return st;
}

/* ── 창 ─────────────────────────────────────────────────────────────── */
function createWindow() {
  readState();

  const startMini = preset === 'mini';
  const miniB = (function () {
    const base = miniPos ? { x: miniPos.x, y: miniPos.y, width: PRESETS.mini.width, height: PRESETS.mini.height } : defaultMiniBounds();
    const area = screen.getDisplayMatching(base).workArea;
    return {
      x: Math.min(Math.max(base.x, area.x), area.x + area.width - PRESETS.mini.width),
      y: Math.min(Math.max(base.y, area.y), area.y + area.height - PRESETS.mini.height),
      width: PRESETS.mini.width,
      height: PRESETS.mini.height
    };
  })();
  const nb = clampToDisplay(normalBounds) || defaultBounds();
  const bounds = startMini ? miniB : nb;
  if (!startMini) normalBounds = nb;

  win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: startMini ? MIN_W : MIN_W,
    minHeight: startMini ? MINI_MIN_H : MIN_H,
    maxWidth: startMini ? MINI_MAX_W : 4096,
    maxHeight: startMini ? MINI_MAX_H : 4096,
    resizable: !startMini,
    maximizable: false,
    fullscreenable: false,
    frame: false,
    show: false,
    title: APP_NAME,
    backgroundColor: '#f8f1e7',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    acceptFirstMouse: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webviewTag: false,
      backgroundThrottling: false
    }
  });

  win.setAlwaysOnTop(startMini ? true : pinned, 'floating');
  Menu.setApplicationMenu(null);
  win.loadFile(INDEX_FILE);

  const t1 = setTimeout(showWindow, 1500);
  win.once('ready-to-show', function () {
    clearTimeout(t1);
    showWindow();
  });

  /* F5 / Ctrl+R 새로고침 · Alt+1/2/3 크기 */
  win.webContents.on('before-input-event', function (event, input) {
    if (input.type !== 'keyDown') return;
    const key = String(input.key || '');
    if (key === 'F5' || ((input.control || input.meta) && !input.shift && key.toLowerCase() === 'r')) {
      event.preventDefault();
      if (win && !win.isDestroyed()) win.webContents.reload();
      return;
    }
    if (input.alt && !input.control && !input.meta) {
      const map = { '1': 'mini', '2': 'standard', '3': 'wide' };
      if (map[key]) {
        event.preventDefault();
        setPreset(map[key]);
      }
    }
  });

  win.on('resize', debounce(saveState, 350));
  win.on('move', debounce(saveState, 500));
  win.on('close', function (e) {
    if (quitting) { saveState(); return; }
    e.preventDefault();
    saveState();
    win.hide();
    if (IS_MAC && app.dock && app.dock.hide) app.dock.hide();
  });
  win.on('closed', function () { win = null; });
  win.on('focus', function () {
    if (win && !win.isDestroyed()) win.webContents.send('win:focused');
  });

  /* 새 창은 막고 외부 링크만 기본 브라우저로 */
  win.webContents.setWindowOpenHandler(function (details) {
    if (/^https?:/i.test(details.url)) shell.openExternal(details.url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', function (e, url) {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  win.webContents.on('will-attach-webview', function (e) { e.preventDefault(); });

  preset = startMini ? 'mini' : (PRESETS[preset] ? preset : 'standard');
  updateTrayMenu();
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (IS_MAC && app.dock && app.dock.show) app.dock.show();
}

/* ── 크기 프리셋 ────────────────────────────────────────────────────── */
function setPreset(next) {
  if (!win || win.isDestroyed()) return preset;
  next = PRESETS[next] ? next : 'standard';
  if (next === preset) {
    win.webContents.send('widget:preset', preset);
    return preset;
  }

  if (next === 'mini') {
    /* 지금 자리를 기억해 두고, 오른쪽 위 모서리를 유지한 채 접는다 */
    const cur = win.getBounds();
    normalBounds = { x: cur.x, y: cur.y, width: cur.width, height: cur.height };
    presetSizes[preset] = { width: cur.width, height: cur.height };
    const area = screen.getDisplayMatching(cur).workArea;
    const w = PRESETS.mini.width;
    const h = PRESETS.mini.height;
    const x = Math.min(Math.max(cur.x + cur.width - w, area.x), area.x + area.width - w);
    const y = Math.min(Math.max(cur.y, area.y), area.y + area.height - h);
    preset = 'mini';
    win.setResizable(false);
    win.setMinimumSize(MIN_W, MINI_MIN_H);
    win.setMaximumSize(MINI_MAX_W, MINI_MAX_H);
    win.setAlwaysOnTop(true, 'floating');
    win.setBounds({ x, y, width: w, height: h });
  } else {
    const size = presetSizes[next] || PRESETS[next];
    const base = normalBounds || defaultBounds();
    const area = screen.getDisplayMatching(base).workArea;
    const width = Math.min(size.width, area.width);
    const height = Math.min(size.height, area.height);
    const x = Math.min(Math.max(base.x, area.x), area.x + area.width - width);
    const y = Math.min(Math.max(base.y, area.y), area.y + area.height - height);
    preset = next;
    win.setResizable(true);
    win.setMinimumSize(MIN_W, MIN_H);
    win.setMaximumSize(4096, 4096);
    win.setAlwaysOnTop(pinned, 'floating');
    win.setBounds({ x, y, width, height });
  }

  win.webContents.send('widget:preset', preset);
  saveState();
  updateTrayMenu();
  return preset;
}

function togglePin(value) {
  pinned = (typeof value === 'boolean') ? value : !pinned;
  if (win && !win.isDestroyed()) {
    win.setAlwaysOnTop(preset === 'mini' ? true : pinned, 'floating');
    win.webContents.send('pin-changed', pinned);
  }
  saveState();
  updateTrayMenu();
  return pinned;
}

/* ── 자동 업데이트 (electron-updater) ───────────────────────────────── */
let updater = null;
let updateStage = { stage: 'idle' };
let pendingVersion = '';

function logUpdate(msg) {
  try { console.log('[warmtype][update]', msg); } catch (e) {}
}
function sendUpdate(s) {
  updateStage = s || { stage: 'idle' };
  if (win && !win.isDestroyed()) win.webContents.send('update:status', updateStage);
}
function initUpdater() {
  if (!app.isPackaged) {
    sendUpdate({ stage: 'dev', version: app.getVersion() });
    return;
  }
  try {
    /* electron-updater 는 설치본에서만 동작한다. 없으면 조용히 건너뛴다. */
    const autoUpdater = require('electron-updater').autoUpdater;
    updater = autoUpdater;
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = true;
    updater.logger = { info: logUpdate, warn: logUpdate, error: logUpdate, debug: function () {} };
    updater.on('checking-for-update', function () { sendUpdate({ stage: 'checking' }); });
    updater.on('update-available', function (info) {
      pendingVersion = (info && info.version) || '';
      sendUpdate({ stage: 'available', version: pendingVersion });
    });
    updater.on('update-not-available', function () {
      pendingVersion = '';
      sendUpdate({ stage: 'none', version: app.getVersion() });
    });
    updater.on('download-progress', function (p) {
      sendUpdate({ stage: 'downloading', version: pendingVersion, percent: (p && p.percent) || 0 });
    });
    updater.on('update-downloaded', function (info) {
      pendingVersion = (info && info.version) || pendingVersion;
      sendUpdate({ stage: 'downloaded', version: pendingVersion });
    });
    updater.on('error', function (err) {
      logUpdate(err && err.message ? err.message : err);
      sendUpdate({ stage: 'error', version: pendingVersion, message: String((err && err.message) || err || '') });
    });
    setTimeout(function () { checkForUpdates(true); }, 7000);
  } catch (err) {
    logUpdate('electron-updater 없음: ' + (err && err.message ? err.message : err));
    sendUpdate({ stage: 'error', message: 'updater-missing' });
  }
}

async function checkForUpdates(silent) {
  if (!app.isPackaged) {
    sendUpdate({ stage: 'dev', version: app.getVersion() });
    return { ok: false, reason: 'not-packaged' };
  }
  if (!updater) return { ok: false, reason: 'updater-missing' };
  try {
    if (!silent) sendUpdate({ stage: 'checking' });
    await updater.checkForUpdates();
    return { ok: true };
  } catch (err) {
    logUpdate(err && err.message ? err.message : err);
    sendUpdate({ stage: 'error', message: String((err && err.message) || err || '') });
    return { ok: false, reason: 'check-failed' };
  }
}

/* ── 트레이 ─────────────────────────────────────────────────────────── */
function trayImage() {
  const p = path.join(__dirname, '..', 'build', 'tray.png');
  let img = nativeImage.createFromPath(p);
  if (img.isEmpty()) img = nativeImage.createFromPath(path.join(__dirname, '..', 'build', 'icon.png'));
  if (img.isEmpty()) return null;
  return IS_MAC ? img.resize({ width: 18, height: 18 }) : img;
}

function updateTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: '온기 타자 열기', click: showWindow },
    { type: 'separator' },
    { label: '미니로 접기', type: 'radio', checked: preset === 'mini', click: function () { showWindow(); setPreset('mini'); } },
    { label: '표준 크기', type: 'radio', checked: preset === 'standard', click: function () { showWindow(); setPreset('standard'); } },
    { label: '넓게', type: 'radio', checked: preset === 'wide', click: function () { showWindow(); setPreset('wide'); } },
    { type: 'separator' },
    { label: '항상 위에 고정', type: 'checkbox', checked: pinned, click: function () { togglePin(); } },
    { label: '새로고침', accelerator: 'F5', click: function () { if (win && !win.isDestroyed()) win.webContents.reload(); } },
    { label: '업데이트 확인', click: function () { showWindow(); checkForUpdates(false); } },
    { type: 'separator' },
    { label: '종료', click: function () { quitting = true; app.quit(); } }
  ]));
  tray.setToolTip('온기 타자 (WarmType) · 집중과 힐링, 한글 타자 연습');
}

function createTray() {
  const img = trayImage();
  if (!img) return;
  try {
    tray = new Tray(img);
  } catch (err) {
    console.error('[warmtype] tray', err);
    tray = null;
    return;
  }
  tray.on('click', function () {
    if (!win) { createWindow(); return; }
    if (win.isVisible() && win.isFocused()) win.hide();
    else showWindow();
  });
  updateTrayMenu();
}

/* ── IPC ───────────────────────────────────────────────────────────── */
function registerIpc() {
  ipcMain.handle('widget:state', function () {
    return {
      preset: preset,
      pinned: pinned,
      version: app.getVersion(),
      isPackaged: app.isPackaged,
      bounds: win && !win.isDestroyed() ? win.getBounds() : null,
      platform: process.platform,
      update: updateStage
    };
  });

  ipcMain.handle('widget:setPreset', function (_e, p) { return setPreset(String(p || '')); });

  ipcMain.handle('win:togglePin', function () { return togglePin(); });
  ipcMain.handle('win:setPin', function (_e, v) { return togglePin(!!v); });
  ipcMain.handle('win:isPinned', function () { return pinned; });

  ipcMain.handle('win:setOpacity', function (_e, v) {
    const n = Math.max(0.4, Math.min(1, Number(v) || 1));
    if (win && !win.isDestroyed() && win.setOpacity) win.setOpacity(n);
    return n;
  });
  ipcMain.handle('win:setBackground', function (_e, color) {
    if (win && !win.isDestroyed() && /^#[0-9a-f]{6}$/i.test(String(color || ''))) {
      win.setBackgroundColor(String(color));
    }
    return true;
  });

  ipcMain.on('win:minimize', function () { if (win && !win.isDestroyed()) win.minimize(); });
  ipcMain.on('win:hide', function () { if (win && !win.isDestroyed()) { saveState(); win.hide(); } });
  ipcMain.on('win:close', function () { if (win && !win.isDestroyed()) { saveState(); win.hide(); } });
  ipcMain.on('win:reload', function () { if (win && !win.isDestroyed()) win.webContents.reload(); });
  ipcMain.on('app:ready', function () { showWindow(); });
  ipcMain.on('app:quit', function () { quitting = true; app.quit(); });

  ipcMain.handle('app:version', function () { return app.getVersion(); });

  ipcMain.handle('update:check', function () { return checkForUpdates(false); });
  ipcMain.handle('update:download', async function () {
    if (!updater) return { ok: false, reason: 'updater-missing' };
    try {
      await updater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      sendUpdate({ stage: 'error', version: pendingVersion, message: String((err && err.message) || err || '') });
      return { ok: false };
    }
  });
  ipcMain.handle('update:install', function () {
    if (!updater) return { ok: false, reason: 'updater-missing' };
    try {
      quitting = true;
      saveState();
      setImmediate(function () { updater.quitAndInstall(false, true); });
      return { ok: true };
    } catch (err) {
      return { ok: false };
    }
  });

  /* ── 인쇄 · PDF 저장 (v1.1.0) ─────────────────────────────────────
     화면의 @media print 규칙이 필사 노트(#printSheet)만 남기고 UI를 숨깁니다.
     · print:paper — Windows 인쇄 창(종이 또는 Microsoft Print to PDF)
     · print:pdf   — 저장 위치를 물어 printToPDF 로 바로 파일 저장 */
  ipcMain.on('print:paper', function () {
    if (!win || win.isDestroyed()) return;
    try {
      win.webContents.print({ silent: false, printBackground: true, pageSize: 'A4' }, function (ok, reason) {
        if (!ok && reason && !/cancel/i.test(String(reason))) {
          try { win.webContents.send('print:result', { ok: false, reason: String(reason) }); } catch (e) { /* ignore */ }
        }
      });
    } catch (err) { /* 인쇄 창을 못 열어도 앱은 계속 돕니다 */ }
  });
  ipcMain.handle('print:pdf', async function (_e, opts) {
    if (!win || win.isDestroyed()) return { ok: false, canceled: true };
    let name = String((opts && opts.name) || '온기 타자 필사 노트.pdf')
      .replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    if (!name) name = '온기 타자 필사 노트';
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    try {
      const res = await dialog.showSaveDialog(win, {
        title: 'PDF로 저장',
        defaultPath: path.join(app.getPath('documents'), name),
        filters: [{ name: 'PDF 문서', extensions: ['pdf'] }]
      });
      if (!res || res.canceled || !res.filePath) return { ok: false, canceled: true };
      const data = await win.webContents.printToPDF({
        printBackground: true,
        preferCSSPageSize: true,
        pageSize: 'A4'
      });
      fs.writeFileSync(res.filePath, data);
      return { ok: true, path: res.filePath };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });
}

/* ── 앱 수명 ───────────────────────────────────────────────────────── */
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', function () { showWindow(); });

  app.whenReady().then(function () {
    app.setAppUserModelId(APP_ID);
    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();
    createTray();
    initUpdater();

    app.on('activate', function () {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else showWindow();
    });
  });

  app.on('before-quit', function () {
    quitting = true;
    saveState();
  });
  app.on('window-all-closed', function () {
    /* 트레이 상주: 창을 닫아도 프로세스는 남는다 */
  });
}
