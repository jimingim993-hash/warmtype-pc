#!/usr/bin/env node
'use strict';
/* 온기 타자 PC 위젯 — 구조·구문 자체 점검 (Windows 빌드 전 CI 에서도 돈다)
   · 모든 JS 구문 검사(node --check)
   · PC 위젯 화면 부품(미니 바·크기 메뉴·업데이트 띠)이 HTML/CSS/JS 에 다 있는지
   · preload 가 내놓는 다리와 main 이 받는 IPC 이름이 맞는지
   · 원본(typing-widget-open)의 기능이 그대로 들어왔는지 (문장 130개, 저장 열쇠 등)
   · electron-updater·GitHub Releases 배포 설정이 준비됐는지
*/

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Windows 러너(file:///D:/a/...)에서도 경로가 깨지지 않게 fileURLToPath 를 쓴다.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let fail = 0;
const ok = (cond, msg) => {
  console.log((cond ? 'PASS ' : 'FAIL ') + msg);
  if (!cond) fail++;
};
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));

/* ── 1. 구문 ───────────────────────────────────────────────────────── */
const jsFiles = ['electron/main.js', 'electron/preload.js', 'app/app.js', 'app/data.js', 'app/audio.js'];
for (const f of jsFiles) {
  const r = spawnSync(process.execPath, ['--check', path.join(ROOT, f)], { encoding: 'utf8' });
  ok(r.status === 0, '구문 ' + f + (r.status ? '\n' + r.stderr : ''));
}

/* ── 2. 파일 ───────────────────────────────────────────────────────── */
['app/index.html', 'app/styles.css', 'app/app.js', 'app/data.js', 'app/audio.js',
  'app/icons/icon-192.png', 'app/icons/icon-512.png',
  'build/icon.png', 'build/icon.ico', 'build/tray.png',
  'package.json', '.github/workflows/release.yml', 'README.md', 'tools/test-enter.py']
  .forEach((f) => ok(exists(f), '파일 ' + f));

/* ── 3. HTML 부품 ──────────────────────────────────────────────────── */
const html = read('app/index.html');
['id="miniBar"', 'id="btnMini"', 'id="btnSize"', 'id="sizePop"', 'id="mbEarn"', 'id="mbTyped"',
  'id="updateBanner"', 'id="pcBlock"', 'id="pcSizeSeg"', 'id="pcUpdateCheck"', 'id="wideSide"',
  'data-preset="mini"', 'data-preset="standard"', 'data-preset="wide"']
  .forEach((s) => ok(html.includes(s), 'HTML ' + s));

const css = read('app/styles.css');
['.mini-bar', 'body.is-mini', '.size-pop', '.update-banner', '.wide-side', '-webkit-app-region: drag']
  .forEach((s) => ok(css.includes(s), 'CSS ' + s));

/* ── 4. 화면 쪽 PC 위젯 코드 ──────────────────────────────────────── */
const appJs = read('app/app.js');
['function updateMiniBar', 'function applyWidgetPreset', 'function chooseWidgetPreset',
  'function renderUpdate', 'function renderWideSide', 'DESKTOP.onPreset', 'DESKTOP.onUpdate']
  .forEach((s) => ok(appJs.includes(s), 'app.js ' + s));
ok(/const APP_VERSION = '1\.1\.0'/.test(appJs), 'app.js 버전 1.1.0 (package.json과 같음)');
ok(/function seededShuffle/.test(appJs) && /seededShuffle\(mine, day \+ ':mine'\)/.test(appJs), '내 문장 날짜별 셔플(seeded Fisher-Yates)');
/* 엔터로 (덜 쳐도·틀려도) 완료하고 다음 문장 — v1.0.2 */
ok(/function finishSentence\(kind, opts\)/.test(appJs) && /opts\.early/.test(appJs), '엔터 완료: finishSentence 조기 마침 모드');
ok(/finishSentence\(kind, \{ early: true \}\);\s+nextSentence\(kind\);/.test(appJs), '엔터 완료: 기록 후 바로 다음 문장');
ok(/if \(val\.length === 0\) return;/.test(appJs), '엔터 완료: 빈 입력은 무시');
ok(/s\.judged = targetLen;/.test(appJs) && /payRound\(s\.correct \* payPerChar\(\)/.test(appJs), '조기 마침: 안 친 칸은 오답, 원고료는 맞힌 글자만큼');
ok(/if \(complete\) \{\s+if \(m\.cpm > st\.bestCpm\)/.test(appJs), '조기 마침: 최고 기록은 다 친 판만');
ok(/jumpToQuote\(added\[0\]\)/.test(appJs) && /jumpToQuote\(modal\.quoteId\)/.test(appJs), '담은·고친 문장부터 바로 연습');
ok(appJs.includes("const KEY = 'studytype_open_v2_k91f'"), '저장 열쇠 분리 유지');
ok(!appJs.includes('typing-widget-open'), '원본 폴더를 직접 참조하지 않음');
/* ── 4b. 책 문장 · 인쇄/따라쓰기 (v1.1.0) ────────────────────────── */
['id="qPrint"', 'id="printModal"', 'id="printPreview"', 'id="printSheet"', 'id="bookModal"',
  'id="bookStage"', 'id="bookImport"', 'id="bookOcrFile"', 'id="bookTxtFile"', 'data-filter="book"',
  'data-pcat="book"', 'data-pmode="trace"', 'data-pmode="copy"', 'data-pmode="both"', 'id="printBookPick"']
  .forEach((s) => ok(html.includes(s), 'HTML ' + s));
ok(html.indexOf('id="printSheet"') > html.indexOf('id="toast"') && html.indexOf('id="printSheet"') < html.indexOf('<script src="data.js">'), '인쇄 전용 #printSheet 는 body 바로 아래');
['.print-modal', '.ps-sheet', '.ps-trace', '.ps-orig', '.ps-writes', '.ps-meta', '.book-stage', '.hl-box', '.book-import', '.bi-row', '@media print', '#printSheet', 'break-inside: avoid', '@page']
  .forEach((s) => ok(css.includes(s), 'CSS ' + s));
['function bookSource', "if (filter === 'book')", 'function splitBookLines', 'function openBookModal', 'function saveBookModal', 'function deleteBookItem',
  'function loadTesseract', 'function cropStageBoxes', 'function ocrSources', 'function runStageSelectionOcr', 'function parseCSV', 'function parseBookCsv',
  'function parseNotionMd', 'function loadPdfJs', 'function runBookPdf', 'function openBookImport', 'function saveBookImport',
  'function setQuoteFilter', 'function openPrintModal', 'function refreshPrintModal', 'function printItemHTML', 'function printSheetHTML',
  'function doPrint', 'function doPDF', 'bookQuotes: []']
  .forEach((s) => ok(appJs.includes(s), 'app.js ' + s));
ok(/Tesseract\.js[\s\S]{0,80}cdn\.jsdelivr\.net\/npm\/tesseract\.js@5/.test(appJs.replace(/\n/g, ' ').replace(/\s+/g, ' ')) || appJs.includes('tesseract.js@5.1.1'), 'Tesseract.js CDN 지연 로드');
ok(appJs.includes('pdfjs-dist@3.11.174'), 'PDF.js CDN 지연 로드');
ok(appJs.includes("T.createWorker('kor+eng'"), 'OCR 한국어+영어(kor+eng)');
ok(appJs.includes('break-inside') || css.includes('break-inside: avoid'), '문장 카드 페이지 분할 방지(break-inside)');
ok(!appJs.includes('upload') && !/fetch\(\s*['"]https:\/\/r\.jina/.test(appJs.slice(appJs.indexOf('function runBookOcr'), appJs.indexOf('function parseCSV'))), '책 문장 사진·파일은 서버로 보내지 않음(브라우저 로컬 처리)');


/* ── 5. preload ↔ main IPC 이름 ───────────────────────────────────── */
const preload = read('electron/preload.js');
const mainJs = read('electron/main.js');
const channels = [...preload.matchAll(/ipcRenderer\.(?:invoke|send)\('([^']+)'/g)].map((m) => m[1]);
ok(channels.length >= 15, 'preload 다리 ' + channels.length + '개');
for (const ch of [...new Set(channels)]) {
  const received = new RegExp("(?:handle|on)\\('" + ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "'");
  ok(received.test(mainJs), 'main 이 받는 채널 ' + ch);
}
ok(preload.includes('printPaper') && preload.includes('printPDF') && mainJs.includes("ipcMain.on('print:paper'") && mainJs.includes("ipcMain.handle('print:pdf'"), 'Electron 인쇄·PDF IPC');
ok(mainJs.includes('printToPDF') && mainJs.includes('showSaveDialog'), 'Electron PDF 저장(printToPDF + 저장 대화상자)');
for (const ev of ['pin-changed', 'widget:preset', 'update:status', 'win:focused']) {
  ok(preload.includes("'" + ev + "'") && mainJs.includes("'" + ev + "'"), '이벤트 ' + ev);
}

/* ── 6. Electron 창 조건 ──────────────────────────────────────────── */
ok(/MIN_W = 340/.test(mainJs) && /MIN_H = 420/.test(mainJs), '최소 크기 340×420');
ok(/standard: \{ width: 460, height: 680/.test(mainJs), '표준 460×680');
ok(/wide: \{ width: 820, height: 620/.test(mainJs), '넓게 820×620');
ok(/mini: \{ width: 380, height: 64/.test(mainJs), '미니 380×64');
ok(/resizable: !startMini/.test(mainJs) && /setResizable\(true\)/.test(mainJs), '리사이즈 가능(미니일 때만 잠금)');
ok(/setResizable\(false\)/.test(mainJs), '미니에서는 테두리 리사이즈 잠금');
ok(/F5/.test(mainJs) && /key\.toLowerCase\(\) === 'r'/.test(mainJs), 'F5 / Ctrl+R 새로고침');
ok(/setAlwaysOnTop/.test(mainJs), '항상 위');
ok(/window-state\.json/.test(mainJs) && /saveState/.test(mainJs), '창 크기·위치 저장/복원');
ok(/requestSingleInstanceLock/.test(mainJs), '한 번만 실행');
ok(!/nodeIntegration: true/.test(mainJs) && /contextIsolation: true/.test(mainJs), '보안 설정(contextIsolation)');

/* ── 7. 자동 업데이트 ─────────────────────────────────────────────── */
const pkg = JSON.parse(read('package.json'));
ok(pkg.version === '1.1.0', '앱 버전 1.1.0');
ok(pkg.productName === '온기 타자' && pkg.build.productName === '온기 타자', '제품명 온기 타자');
ok(pkg.build.publish[0].repo === 'warmtype-pc', '저장소 이름 warmtype-pc');
ok(html.includes('온기 타자') && !html.includes('StudyType'), '화면 브랜드 온기 타자');
ok(pkg.main === 'electron/main.js', 'main 진입점');
ok(!!pkg.dependencies['electron-updater'], 'electron-updater 의존성');
ok(pkg.build.files.includes('app/**/*') && pkg.build.files.includes('electron/**/*'), '빌드 파일 목록');
ok(pkg.build.publish[0].provider === 'github', 'GitHub Releases 배포 설정');
ok(pkg.build.win.target.some((t) => t.target === 'nsis'), 'NSIS 설치본(자동 업데이트용)');
ok(pkg.build.win.target.some((t) => t.target === 'portable'), '포터블 exe');
ok(pkg.build.nsis.deleteAppDataOnUninstall === false, '삭제해도 내 기록은 남김');
ok(mainJs.includes("require('electron-updater')"), 'main 에서 electron-updater 사용');
ok(/autoDownload = false/.test(mainJs) && /quitAndInstall/.test(mainJs), '내려받기·설치 흐름');
const wf = read('.github/workflows/release.yml');
ok(/--publish always/.test(wf) && /GH_TOKEN/.test(wf), 'release.yml 이 릴리스에 올림');
ok(/tags: \['v\*'\]/.test(wf), 'v* 태그로 릴리스');

/* ── 8. 원본 기능 보존 (데이터 130문장) ───────────────────────────── */
const ctx = { window: {} };
vm.runInNewContext(read('app/data.js'), ctx);
const D = ctx.window.TW_DATA;
ok(!!D && Array.isArray(D.QUOTES), 'data.js QUOTES 있음');
ok(D.QUOTES.length === 130, '문장·명언 ' + D.QUOTES.length + '개 (130)');
ok(D.DAILY_WORDS.length >= 100, '일상 단어 ' + D.DAILY_WORDS.length + '개');
ok(Array.isArray(D.SAMPLE_WORDS) && D.SAMPLE_WORDS.length > 0, '예시 용어 있음');

/* 복사본은 원본과 독립: 원본 폴더의 .git 이나 절대 경로를 들고 있지 않다
   (원본 typing-widget-open 은 웹 배포 쪽에서 따로 고치는 폴더라 이 검사에서 건드리지 않는다) */
ok(!exists('app/.git') && !exists('app/.nojekyll'), '복사본에 원본 저장소 흔적 없음');
ok(!appJs.includes('/workspace/typing-widget-open'), '복사본이 원본 경로를 참조하지 않음');

if (fail) {
  console.error('\n' + fail + ' FAIL');
  process.exit(1);
}
console.log('\n온기 타자 PC 위젯 점검 ALL PASS');
