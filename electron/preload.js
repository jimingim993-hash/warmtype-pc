'use strict';

/* 온기 타자 (WarmType) PC 위젯 — 화면(app/)과 Electron 사이의 다리
   window.typingWidget 이 있을 때만 화면이 'PC 위젯'으로 동작합니다. */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('typingWidget', {
  isDesktop: true,
  platform: process.platform,

  /* 창 제어 */
  minimize: function () { ipcRenderer.send('win:minimize'); },
  close: function () { ipcRenderer.send('win:close'); },        /* 트레이로 숨기기 */
  hide: function () { ipcRenderer.send('win:hide'); },
  quit: function () { ipcRenderer.send('app:quit'); },
  reload: function () { ipcRenderer.send('win:reload'); },
  setOpacity: function (v) { return ipcRenderer.invoke('win:setOpacity', v); },
  setBackground: function (color) { return ipcRenderer.invoke('win:setBackground', color); },

  /* 항상 위에 고정 */
  togglePin: function () { return ipcRenderer.invoke('win:togglePin'); },
  setPin: function (v) { return ipcRenderer.invoke('win:setPin', !!v); },
  isPinned: function () { return ipcRenderer.invoke('win:isPinned'); },
  onPinChanged: function (cb) {
    ipcRenderer.on('pin-changed', function (_e, v) { cb(!!v); });
  },

  /* 창 크기 — 미니 / 표준 / 넓게 */
  getWidgetState: function () { return ipcRenderer.invoke('widget:state'); },
  setPreset: function (p) { return ipcRenderer.invoke('widget:setPreset', String(p || '')); },
  onPreset: function (cb) {
    ipcRenderer.on('widget:preset', function (_e, p) { cb(String(p || 'standard')); });
  },

  /* 자동 업데이트 (electron-updater) */
  checkUpdate: function () { return ipcRenderer.invoke('update:check'); },
  downloadUpdate: function () { return ipcRenderer.invoke('update:download'); },
  installUpdate: function () { return ipcRenderer.invoke('update:install'); },
  onUpdate: function (cb) {
    ipcRenderer.on('update:status', function (_e, s) { cb(s || { stage: 'idle' }); });
  },

  /* 인쇄 · PDF 저장 (v1.1.0) */
  printPaper: function () { ipcRenderer.send('print:paper'); },
  printPDF: function (name) { return ipcRenderer.invoke('print:pdf', { name: String(name || '') }); },

  /* 앱 정보 */
  ready: function () { ipcRenderer.send('app:ready'); },
  version: function () { return ipcRenderer.invoke('app:version'); },
  onFocused: function (cb) { ipcRenderer.on('win:focused', function () { cb(); }); }
});
