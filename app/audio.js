/* 온기 타자 — 소리 (Web Audio API, 외부 오디오 파일 없이 합성)
   타건음·정답·오답·단어 제거·생명 감소·문장 완료를 짧게 합성합니다. */
(function () {
  'use strict';

  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  /* 창이 백그라운드에 있다가 돌아오면 AudioContext가 잠들어 있을 수 있어요 */
  function wake() {
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
  }

  function tone(opts) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    wake();
    const t0 = c.currentTime + (opts.delay || 0);
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(opts.freq, t0);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.to), t0 + (opts.dur || 0.1));
    const peak = (opts.gain === undefined ? 0.18 : opts.gain);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + (opts.dur || 0.1));
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + (opts.dur || 0.1) + 0.02);
  }

  /* 짧은 잡음 — 타건의 '톡' 소리 */
  function click(accent) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    wake();
    const dur = 0.028;
    const len = Math.floor(c.sampleRate * dur);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    const src = c.createBufferSource();
    src.buffer = buf;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = accent ? 2400 : 1700;
    filter.Q.value = 1.1;
    const g = c.createGain();
    g.gain.value = accent ? 0.5 : 0.34;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start();
  }

  const Sfx = {
    setEnabled: function (v) { enabled = !!v; if (enabled) ensure(); },
    isEnabled: function () { return enabled; },
    key: function () { click(false); },
    /* 정답 글자 — 살짝 올라가는 두 음 */
    good: function () { tone({ type: 'sine', freq: 880, to: 1180, dur: 0.07, gain: 0.13 }); },
    /* 오답 — 낮게 짧게 */
    bad: function () { tone({ type: 'square', freq: 190, to: 120, dur: 0.12, gain: 0.12 }); },
    /* 단어 제거 — 경쾌한 두 음 */
    clear: function (combo) {
      const base = 660 + Math.min(6, combo | 0) * 40;
      tone({ type: 'triangle', freq: base, dur: 0.09, gain: 0.16 });
      tone({ type: 'triangle', freq: base * 1.5, dur: 0.12, gain: 0.13, delay: 0.06 });
    },
    /* 생명 감소 */
    hurt: function () {
      tone({ type: 'sawtooth', freq: 320, to: 90, dur: 0.28, gain: 0.14 });
    },
    /* 문장 완성 */
    finish: function () {
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        tone({ type: 'sine', freq: f, dur: 0.26, gain: 0.12, delay: i * 0.075 });
      });
    },
    /* 게임 오버 */
    over: function () {
      [392, 329.63, 261.63].forEach(function (f, i) {
        tone({ type: 'triangle', freq: f, dur: 0.34, gain: 0.14, delay: i * 0.14 });
      });
    },
    /* 시작 */
    start: function () {
      tone({ type: 'sine', freq: 587.33, dur: 0.12, gain: 0.12 });
      tone({ type: 'sine', freq: 880, dur: 0.18, gain: 0.11, delay: 0.09 });
    }
  };

  window.TW_SFX = Sfx;
})();
