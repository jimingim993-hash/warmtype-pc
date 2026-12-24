#!/usr/bin/env node
/* 온기 타자 PC 위젯 — Electron 없이 메인 프로세스 로직 점검
   electron 모듈을 가짜로 갈아 끼우고 main.js 를 실제로 불러,
   창 크기 프리셋·미니 잠금·항상 위·창 상태 저장/복원·F5·Alt+1/2/3 를 확인한다.
   (실제 Electron 창은 Windows 빌드 뒤에 확인) */

import Module from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAIN = path.join(ROOT, 'electron', 'main.js');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'studytype-main-'));

let fail = 0;
const ok = (cond, msg, extra) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg + (cond || extra === undefined ? '' : ' → ' + JSON.stringify(extra)));
  if (!cond) fail++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ── 가짜 electron ──────────────────────────────────────────────────── */
const mock = {
  app: null, ipc: null, sent: [], reloads: 0, quitCalled: false, windows: [], trayMenus: [],
  prints: [], pdfCalls: [], dialogPath: 'warmtype-print.pdf', dialogCanceled: false
};

function makeElectron() {
  class BrowserWindow {
    constructor(opts) {
      this.opts = opts;
      this.events = {};
      this.bounds = { x: opts.x || 0, y: opts.y || 0, width: opts.width, height: opts.height };
      this.resizable = opts.resizable;
      this.min = [opts.minWidth, opts.minHeight];
      this.max = [opts.maxWidth, opts.maxHeight];
      this.top = false;
      this.visible = false;
      mock.windows.push(this);
      mock.last = this;
      this.webContents = {
        send: (ch, payload) => mock.sent.push([ch, payload]),
        on: (ev, fn) => { this.events['wc:' + ev] = fn; },
        once: () => {},
        setWindowOpenHandler: () => {},
        reload: () => { mock.reloads += 1; },
        print: (opts, cb) => { mock.prints.push(opts || {}); if (cb) cb(true); },
        printToPDF: (opts) => { mock.pdfCalls.push(opts || {}); return Promise.resolve(Buffer.from('%PDF-1.4 test')); }
      };
    }
    loadFile(f) { this.loaded = f; }
    on(ev, fn) { (this.events[ev] = this.events[ev] || []).push(fn); }
    once(ev, fn) { this.on(ev, fn); }
    fire(ev, ...a) { (this.events[ev] || []).forEach((f) => f(...a)); }
    getBounds() { return { ...this.bounds }; }
    setBounds(b) { this.bounds = { ...this.bounds, ...b }; }
    setResizable(v) { this.resizable = v; }
    setMinimumSize(w, h) { this.min = [w, h]; }
    setMaximumSize(w, h) { this.max = [w, h]; }
    setAlwaysOnTop(v) { this.top = !!v; }
    setBackgroundColor() {}
    setOpacity() {}
    isDestroyed() { return false; }
    isMinimized() { return false; }
    isVisible() { return this.visible; }
    isFocused() { return this.visible; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    focus() {}
    minimize() {}
    static getAllWindows() { return mock.windows.filter(Boolean); }
  }

  class Tray {
    constructor(img) { this.img = img; }
    on() {}
    setContextMenu(menu) { mock.trayMenus.push(menu); }
    setToolTip() {}
    displayBalloon() {}
  }

  const ipcMain = {
    handlers: new Map(),
    listeners: new Map(),
    handle(ch, fn) { this.handlers.set(ch, fn); },
    on(ch, fn) { this.listeners.set(ch, fn); },
    invoke(ch, ...args) {
      const fn = this.handlers.get(ch);
      if (!fn) throw new Error('no handler ' + ch);
      return fn({}, ...args);
    },
    send(ch, ...args) {
      const fn = this.listeners.get(ch);
      if (!fn) throw new Error('no listener ' + ch);
      return fn({}, ...args);
    }
  };

  const area = { x: 0, y: 0, width: 1920, height: 1080 };
  const screen = {
    getAllDisplays: () => [{ workArea: area }],
    getPrimaryDisplay: () => ({ workArea: area }),
    getDisplayMatching: () => ({ workArea: area })
  };

  const app = {
    isPackaged: false,
    getVersion: () => '1.1.0',
    getPath: (k) => (k === 'appData' ? DATA : DATA),
    setPath: () => {},
    setAppUserModelId: () => {},
    requestSingleInstanceLock: () => true,
    on: () => {},
    whenReady: () => Promise.resolve(),
    quit: () => { mock.quitCalled = true; },
    dock: null
  };
  mock.app = app;
  mock.ipc = ipcMain;

  return {
    app,
    BrowserWindow,
    ipcMain,
    Menu: { setApplicationMenu() {}, buildFromTemplate: (t) => ({ template: t }) },
    Tray,
    nativeImage: { createFromPath: () => ({ isEmpty: () => false, resize: () => ({ isEmpty: () => false }) }) },
    screen,
    shell: { openExternal: () => Promise.resolve(), openPath: () => Promise.resolve() },
    dialog: { showSaveDialog: async (_w, opts) => { mock.lastSaveOpts = opts || {}; return mock.dialogCanceled ? { canceled: true } : { canceled: false, filePath: path.join(DATA, mock.dialogPath) }; } }
  };
}

const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return makeElectron();
  if (request === 'electron-updater') throw new Error('electron-updater not installed (dev)');
  return originalLoad.apply(this, arguments);
};

const require = Module.createRequire(pathToFileURL(path.join(ROOT, 'package.json')));

async function boot() {
  delete require.cache[MAIN];
  const electron = require(MAIN);   // main.js 실행
  await sleep(30);
  return electron;
}

function stateFile() {
  return path.join(DATA, 'WarmType', 'window-state.json');
}

(async () => {
  /* ── 1. 처음 실행: 표준 460×680 ──────────────────────────────── */
  await boot();
  let win = mock.last;
  let st = await mock.ipc.invoke('widget:state');
  ok(win.opts.width === 460 && win.opts.height === 680, '첫 실행 창 460×680', win.opts);
  ok(st.preset === 'standard' && st.version === '1.1.0', '상태 표준·v1.1.0', st);
  ok(win.opts.resizable === true, '표준에서 자유 리사이즈');
  ok(win.opts.minWidth === 340 && win.opts.minHeight === 420, '최소 340×420', [win.opts.minWidth, win.opts.minHeight]);
  ok(win.top === false, '처음엔 항상 위 꺼짐');

  /* ── 2. 미니로 접기 ─────────────────────────────────────────── */
  await mock.ipc.invoke('widget:setPreset', 'mini');
  ok(win.bounds.width === 380 && win.bounds.height === 64, '미니 380×64', win.bounds);
  ok(win.resizable === false, '미니에서는 리사이즈 잠금');
  ok(win.top === true, '미니에서는 항상 위');
  ok(win.max[0] === 900 && win.max[1] === 96, '미니 최대 크기 잠금', win.max);
  ok(mock.sent.some(([c, p]) => c === 'widget:preset' && p === 'mini'), '화면에 mini 알림');

  /* ── 3. 넓게 ────────────────────────────────────────────────── */
  await mock.ipc.invoke('widget:setPreset', 'wide');
  ok(win.bounds.width === 820 && win.bounds.height === 620, '넓게 820×620', win.bounds);
  ok(win.resizable === true && win.min[0] === 340 && win.min[1] === 420, '넓게에서 리사이즈 복원');
  ok(win.top === false, '넓게에서는 핀 상태(꺼짐)로 복귀');

  /* ── 4. 사용자가 마우스로 크기를 바꾼 것 ─────────────────────── */
  win.setBounds({ width: 900, height: 700, x: 120, y: 90 });
  win.fire('resize');
  win.fire('move');
  await sleep(650);
  const saved = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  ok(saved.preset === 'wide', '저장된 프리셋 wide', saved.preset);
  ok(saved.presetSizes.wide.width === 900 && saved.presetSizes.wide.height === 700, '사용자 크기 저장', saved.presetSizes.wide);
  ok(saved.normalBounds.x === 120 && saved.normalBounds.y === 90, '창 위치 저장', saved.normalBounds);

  /* ── 5. 항상 위 토글 ────────────────────────────────────────── */
  const pin1 = await mock.ipc.invoke('win:togglePin');
  ok(pin1 === true && win.top === true, '핀 켜기');
  ok(mock.sent.some(([c]) => c === 'pin-changed'), '화면에 핀 알림');
  const pin2 = await mock.ipc.invoke('win:setPin', false);
  ok(pin2 === false && win.top === false, '핀 끄기');

  /* ── 6. F5 · Alt+1 ──────────────────────────────────────────── */
  const before = mock.reloads;
  win.events['wc:before-input-event']({ preventDefault() {} }, { type: 'keyDown', key: 'F5', control: false, meta: false, alt: false });
  ok(mock.reloads === before + 1, 'F5 새로고침');
  win.events['wc:before-input-event']({ preventDefault() {} }, { type: 'keyDown', key: 'r', control: true, meta: false, alt: false });
  ok(mock.reloads === before + 2, 'Ctrl+R 새로고침');
  win.events['wc:before-input-event']({ preventDefault() {} }, { type: 'keyDown', key: '1', control: false, meta: false, alt: true });
  ok(win.bounds.width === 380 && win.bounds.height === 64, 'Alt+1 미니');
  win.events['wc:before-input-event']({ preventDefault() {} }, { type: 'keyDown', key: '3', control: false, meta: false, alt: true });
  ok(win.bounds.width === 900 && win.bounds.height === 700, 'Alt+3 넓게(사용자가 키워 둔 크기)');

  /* ── 7. 닫기는 트레이로 (종료 아님) ──────────────────────────── */
  let prevented = false;
  win.fire('close', { preventDefault() { prevented = true; } });
  ok(prevented === true && win.visible === false && mock.quitCalled === false, '닫기 → 트레이로 숨김');

  /* ── 8. 앱을 다시 켜면 마지막 크기·핀 복원 ───────────────────── */
  await sleep(500);
  mock.windows.length = 0;
  mock.sent.length = 0;
  await boot();
  const win2 = mock.last;
  const st2 = await mock.ipc.invoke('widget:state');
  ok(st2.preset === 'wide' && win2.bounds.width === 900 && win2.bounds.height === 700,
    '재실행 때 넓게 900×700 복원', { preset: st2.preset, bounds: win2.bounds });

  /* 사용자가 넓게에서 900×700 으로 키웠던 크기가 남아 있는지 */
  win2.fire('resize');
  await sleep(50);
  const saved2 = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
  ok(saved2.presetSizes.wide.width === 900 && saved2.presetSizes.wide.height === 700,
    '프리셋별 사용자 크기 유지', saved2.presetSizes.wide);

  /* ── 9. 화면 밖 좌표는 버리고 기본 위치로 ────────────────────── */
  fs.writeFileSync(stateFile(), JSON.stringify({
    preset: 'standard', pinned: false,
    normalBounds: { x: 9000, y: 9000, width: 500, height: 600 },
    presetSizes: { standard: { width: 500, height: 600 }, wide: { width: 900, height: 700 } },
    miniPos: null
  }));
  mock.windows.length = 0;
  await boot();
  const win3 = mock.last;
  ok(win3.bounds.x < 1920 && win3.bounds.y < 1080, '화면 밖 좌표는 기본 위치로', win3.bounds);
  ok(win3.bounds.width === 500 && win3.bounds.height === 600, '화면 밖이어도 저장된 크기는 유지', win3.bounds);

  /* ── 10. 인쇄 · PDF 저장 IPC (v1.1.0) ─────────────────────── */
  mock.prints.length = 0;
  mock.ipc.send('print:paper');
  ok(mock.prints.length === 1 && mock.prints[0].printBackground === true && mock.prints[0].pageSize === 'A4',
    'print:paper → Electron 인쇄 창(A4·배경)', mock.prints);
  mock.dialogPath = '온기 타자 필사 노트 - 책 문장 2026-12-25.pdf';
  const pdf = await mock.ipc.invoke('print:pdf', { name: '온기 타자 필사 노트 - 책 문장 2026-12-25.pdf' });
  ok(pdf && pdf.ok === true && /\.pdf$/.test(pdf.path || ''), 'print:pdf → 저장 파일 성공', pdf);
  ok(fs.existsSync(pdf.path) && fs.readFileSync(pdf.path, 'utf8').startsWith('%PDF'), 'PDF 파일 내용 기록');
  ok(mock.pdfCalls.length === 1 && mock.pdfCalls[0].printBackground === true && mock.pdfCalls[0].preferCSSPageSize === true && mock.pdfCalls[0].pageSize === 'A4',
    'printToPDF 옵션(A4·배경·CSS 페이지 크기)', mock.pdfCalls);
  const pdf2 = await mock.ipc.invoke('print:pdf', { name: 'x/../evil:name?.pdf' });
  ok(pdf2 && pdf2.ok === true && !/[\\/:*?"<>|]/.test(path.basename(pdf2.path)), '파일 이름의 금지 문자 정리', pdf2);
  mock.dialogCanceled = true;
  const pdf3 = await mock.ipc.invoke('print:pdf', { name: 'cancel.pdf' });
  ok(pdf3 && pdf3.ok === false && pdf3.canceled === true, '저장 취소 → canceled', pdf3);
  mock.dialogCanceled = false;
  mock.dialogPath = 'noext';
  const pdf4 = await mock.ipc.invoke('print:pdf', { name: '확장자 없는 이름' });
  ok(pdf4 && pdf4.ok === true && /\.pdf$/.test((mock.lastSaveOpts && mock.lastSaveOpts.defaultPath) || ''), '기본 파일 이름에 .pdf 붙임', mock.lastSaveOpts && mock.lastSaveOpts.defaultPath);
  ok(/온기 타자 필사 노트 - 책 문장/.test((mock.lastSaveOpts && mock.lastSaveOpts.defaultPath) || '') === false, '기본 이름은 전달받은 이름을 그대로 사용', mock.lastSaveOpts && mock.lastSaveOpts.defaultPath);

  console.log(fail ? '\n' + fail + ' FAIL' : '\nmain 로직 ALL PASS');
  fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch((err) => {
  console.error(err);
  fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(1);
});
