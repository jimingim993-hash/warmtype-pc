/* ==========================================================================
   타자 위젯 — app.js
   두 가지 모드(산성비·힐링 문장) · 한글 IME 조합 처리 · 실시간 타수/정확도 · 기록 저장
   ========================================================================== */
(function () {
  'use strict';

  const D = window.TW_DATA;
  const Sfx = window.TW_SFX;
  const DESKTOP = window.typingWidget || null;
  const APP_VERSION = '1.1.1';

  const $ = function (id) { return document.getElementById(id); };
  const CH = function (t) { return Array.from(String(t)); };
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  const now = function () { return Date.now(); };

  /* ── 저장 ────────────────────────────────────────────
     공용 버전은 자기 열쇠만 씁니다. 같은 사이트 주소에서 다른 타자 위젯을 함께 열어도
     저장된 용어·문장·기록이 절대 섞이지 않도록, 이 앱에만 있는 이름을 씁니다.
     서버로 보내지 않고 이 브라우저에만 저장해요. */
  const KEY = 'studytype_open_v2_k91f';

  const DEFAULTS = {
    v: 3,
    settings: { theme: 'cream', sound: true, opacity: 100, font: 'm', goalCpm: 0, payPerChar: 10 },
    stats: {
      seconds: 0, chars: 0, judged: 0, correct: 0, sentences: 0,
      days: {}, bestCpm: 0, bestAcc: 0, modeBest: {},
      rain: { slow: 0, normal: 0, fast: 0 }
    },
    rainSet: 'daily',
    words: [],      /* ['용어', ...] */
    myQuotes: [],   /* { id, text, source } */
    bookQuotes: [], /* { id, text, title, author, page } — 책에서 밑줄 그은 문장 (v2.5.0) */
    favs: [],       /* 즐겨찾기한 문장 지문(qid) */
    practice: { days: {} },   /* 'YYYY-MM-DD': { sentences, words } — 연속 출석 계산용 */
    earn: { total: 0, days: {} }   /* 가상 원고료 — 총액과 날짜별 적립액 */
  };

  const uid = function (p) { return p + now().toString(36) + Math.random().toString(36).slice(2, 5); };
  const clone = function (o) { return JSON.parse(JSON.stringify(o)); };

  /* 처음 연 사람도 바로 해 볼 수 있게, 산성비 '내 용어'에 예시 단어를 담아 둡니다.
     내 용어 관리에서 하나씩 지우거나, 내 단어를 넣으면 돼요. */
  function seedSample() {
    const s = clone(DEFAULTS);
    s.words = D.SAMPLE_WORDS.slice();
    return s;
  }

  /* 저장된 값 → 지금 구조로 맞추기 (없는 항목은 기본값, 이상한 값은 버리기) */
  function normalize(raw) {
    const s = clone(DEFAULTS);
    if (!raw || typeof raw !== 'object') return s;
    if (raw.settings) Object.assign(s.settings, raw.settings);
    if (raw.stats) {
      Object.assign(s.stats, raw.stats);
      s.stats.rain = Object.assign({ slow: 0, normal: 0, fast: 0 }, raw.stats.rain || {});
      s.stats.days = raw.stats.days || {};
      s.stats.modeBest = raw.stats.modeBest || {};
    }
    s.rainSet = raw.rainSet === 'mine' ? 'mine' : 'daily';
    /* 전공 연습을 걷어 낸 뒤라 예전 저장값에 남아 있던 과목·문장은 그냥 버립니다 */
    s.words = Array.isArray(raw.words) ? raw.words.filter(function (w) { return typeof w === 'string' && w.trim(); }) : [];
    s.myQuotes = Array.isArray(raw.myQuotes) ? raw.myQuotes.filter(function (q) { return q && q.text; }) : [];
    s.bookQuotes = Array.isArray(raw.bookQuotes) ? raw.bookQuotes.filter(function (q) { return q && q.text; }) : [];
    s.favs = Array.isArray(raw.favs) ? raw.favs.filter(function (f) { return typeof f === 'string' && f; }) : [];
    s.practice = { days: (raw.practice && raw.practice.days && typeof raw.practice.days === 'object') ? raw.practice.days : {} };
    s.settings.goalCpm = Number(s.settings.goalCpm) || 0;
    s.settings.payPerChar = [5, 10, 20, 50].indexOf(Number(s.settings.payPerChar)) >= 0 ? Number(s.settings.payPerChar) : 10;
    s.earn = {
      total: Math.max(0, Number(raw.earn && raw.earn.total) || 0),
      days: (raw.earn && raw.earn.days && typeof raw.earn.days === 'object') ? raw.earn.days : {}
    };
    return s;
  }

  let firstRun = false;

  function loadState() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') { firstRun = true; return seedSample(); }
    return normalize(raw);
  }

  const state = loadState();
  let saveTimer = 0;
  function save(immediate) {
    if (immediate) {
      clearTimeout(saveTimer); saveTimer = 0;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
      return;
    }
    if (saveTimer) return;
    saveTimer = setTimeout(function () {
      saveTimer = 0;
      try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
    }, 400);
  }

  function dayKey(d) {
    const t = d || new Date();
    const y = t.getFullYear();
    const m = String(t.getMonth() + 1).padStart(2, '0');
    const dd = String(t.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + dd;
  }
  function todayStat() {
    const k = dayKey();
    if (!state.stats.days[k]) state.stats.days[k] = { seconds: 0, chars: 0 };
    return state.stats.days[k];
  }

  /* 글자 수는 누적과 오늘 기록에 함께 쌓아요 */
  function bumpChars(n) {
    state.stats.chars += n;
    todayStat().chars += n;
    save();
  }

  /* ── 테마 · 설정 ─────────────────────────────────── */
  const THEMES = ['cream', 'midnight', 'sage'];
  const THEME_NAME = { cream: '크림', midnight: '밤하늘', sage: '포근 민트' };

  function applyTheme(t) {
    if (THEMES.indexOf(t) < 0) t = 'cream';
    document.body.dataset.theme = t;
    state.settings.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'midnight' ? '#1a181d' : (t === 'sage' ? '#eef1e8' : '#f8f1e7'));
    if (DESKTOP && DESKTOP.setBackground) {
      DESKTOP.setBackground(t === 'midnight' ? '#1a181d' : (t === 'sage' ? '#eef1e8' : '#f8f1e7'));
    }
    document.querySelectorAll('[data-theme-pick]').forEach(function (b) {
      b.classList.toggle('on', b.dataset.themePick === t);
    });
    save();
  }

  function applyFont(f) {
    state.settings.font = f;
    $('app').dataset.font = f;
    document.querySelectorAll('#fontSeg button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.font === f);
    });
    save();
  }

  function applySound(on) {
    state.settings.sound = !!on;
    Sfx.setEnabled(!!on);
    $('btnSound').classList.toggle('off', !on);
    $('soundToggle').checked = !!on;
    save();
  }

  function applyOpacity(v) {
    v = clamp(Number(v) || 100, 45, 100);
    state.settings.opacity = v;
    $('opVal').textContent = v + '%';
    $('opacity').value = String(v);
    if (DESKTOP && DESKTOP.setOpacity) {
      DESKTOP.setOpacity(v / 100);
    } else {
      $('app').style.opacity = String(v / 100);
    }
    save();
  }

  /* ── 포커스 ──────────────────────────────────────── */
  let imeFocused = false;
  let composing = false;
  let composingText = '';

  function currentInput() {
    const v = currentView();
    if (v === 'rain') return $('rainInput');
    if (v === 'quote') return $('qInput');
    return null;
  }

  function focusTyping() {
    if (anyDialog()) return;
    const inp = currentInput();
    if (!inp || document.activeElement === inp) return;
    try { inp.focus({ preventScroll: true }); } catch (e) { inp.focus(); }
  }

  /* 버튼·탭·셀렉트를 누르면 브라우저가 그 요소에 포커스를 준다. 같은 클릭 처리 안에서 입력칸으로
     옮겨도 클릭이 끝나면서 버튼으로 되돌아가고, 모드 화면은 0.18초 동안 visibility가 hidden이라
     그 사이에는 focus()가 조용히 무시된다. 그래서 화면이 나타날 때까지 잠깐씩 다시 집어 준다. (v1.0.5) */
  function focusTypingSoon() {
    if (anyDialog()) return;
    let tries = 0;
    const tick = function () {
      if (anyDialog()) return;
      const inp = currentInput();
      if (inp && document.activeElement === inp) return;
      if (inp) {
        const vis = getComputedStyle(inp).visibility;
        if (vis !== 'hidden') {
          try { inp.focus({ preventScroll: true }); } catch (e) { try { inp.focus(); } catch (e2) {} }
        }
      }
      if (document.activeElement === inp) return;
      if (++tries > 14) return;
      setTimeout(tick, 34);
    };
    tick();
  }

  function updateHint() {
    const view = currentView();
    const hint = $('sbHint');
    if (view === 'rain') {
      hint.textContent = imeFocused ? 'Enter 또는 Space로 제거' : '입력칸을 클릭해 바로 쳐 보세요';
    } else if (view === 'quote') {
      hint.textContent = imeFocused ? '틀린 글자는 빨갛게 표시돼요 · 엔터로 다음 문장' : '입력칸을 클릭해 바로 쳐 보세요';
    } else {
      hint.textContent = '기록은 이 PC에만 저장돼요';
    }
  }

  /* ── 문장 타자 엔진 ──────────────────────────────── */
  function makeSession(kind) {
    return {
      kind: kind,
      items: [],
      index: 0,
      target: '',
      spans: [],
      pos: 0,
      judged: 0,
      correct: 0,
      errors: 0,
      startAt: 0,
      elapsed: 0,
      done: false,
      nextTimer: 0,
      ghost: null
    };
  }

  const sess = { quote: makeSession('quote') };

  const VIEW_CFG = {
    quote: {
      sentence: 'qSentence', cpm: 'qCpm', acc: 'qAcc', time: 'qTime',
      progress: 'qProgress', done: 'qDone', doneText: 'qDoneText',
      meta: 'qMeta', tag: null, count: 'qCount', typed: 'qTyped', next: 'qNext',
      container: 'qPad'
    }
  };

  /* 문장 지문 — 같은 문장인지 알아보는 짧은 열쇠.
     문장 순서가 바뀌거나 새 문장이 앞에 끼어도 즐겨찾기가 따라갑니다. */
  function qid(text) {
    const t = String(text || '');
    let h = 0;
    for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0;
    return 'q' + Math.abs(h).toString(36);
  }

  function isFav(fid) { return (state.favs || []).indexOf(fid) >= 0; }

  /* 책 문장의 출처 표기 — 『책 제목』 · 저자 · p.42 (없는 항목은 건너뛰고, 다 없으면 '책 문장') */
  function bookSource(q) {
    const title = String((q && q.title) || '').trim();
    const author = String((q && q.author) || '').trim();
    const pageRaw = String((q && q.page) || '').trim();
    let out = '';
    if (title) {
      const wrapped = /^[『《〈\["“'].*[』》〉\]"”']$/.test(title);
      out += wrapped ? title : '『' + title + '』';
    }
    if (author) out += (out ? ' · ' : '') + author;
    if (pageRaw) {
      const page = /^p\.?\s*/i.test(pageRaw) ? pageRaw.replace(/^p\.?\s*/i, 'p.') : ('p.' + pageRaw.replace(/^p\.\s*/i, ''));
      out += (out ? ' · ' : '') + page;
    }
    return out || '책 문장';
  }

  /* 담으면 true, 빼면 false */
  function toggleFav(fid) {
    if (!fid) return false;
    state.favs = state.favs || [];
    const i = state.favs.indexOf(fid);
    if (i >= 0) { state.favs.splice(i, 1); save(true); return false; }
    state.favs.push(fid);
    save(true);
    return true;
  }

  function quotePool(filter) {
    const all = D.QUOTES.map(function (q, i) {
      return {
        text: q.text, source: q.source, mine: false, id: 'bq' + i, fid: qid(q.text),
        cat: q.category || (q.source === '포근 문장' ? 'healing' : 'quote')
      };
    });
    const mine = (state.myQuotes || []).map(function (q) {
      return { text: q.text, source: q.source || '내 문장', mine: true, id: q.id, fid: qid(q.text), cat: 'mine', url: q.url || '' };
    });
    /* 책에서 밑줄 그은 문장 (v2.5.0) — 출처는 『책 제목』 · 저자 · p.42 로 보여 줍니다 */
    const books = (state.bookQuotes || []).map(function (q) {
      return { text: q.text, source: bookSource(q), mine: false, book: true, id: q.id, fid: qid(q.text), cat: 'book', title: q.title || '', author: q.author || '', page: q.page || '' };
    });
    /* 하루(YYYY-MM-DD)를 씨앗으로 섞습니다. 같은 날에는 순서가 그대로라 이어서 연습하기 좋고,
       날이 바뀌면 다른 문장부터 시작해서 매일 새롭습니다. (v2.4.1) */
    const day = dayKey();
    if (filter === 'mine') return seededShuffle(mine, day + ':mine');
    if (filter === 'book') return seededShuffle(books, day + ':book');
    if (filter === 'warm') return seededShuffle(all.filter(function (q) { return q.cat === 'healing'; }), day + ':warm');
    if (filter === 'quote') return seededShuffle(all.filter(function (q) { return q.cat !== 'healing'; }), day + ':quote');
    if (filter === 'fav') return seededShuffle(all.concat(mine, books).filter(function (q) { return isFav(q.fid); }), day + ':fav');
    return seededShuffle(all.concat(mine, books), day + ':all');
  }

  /* 고른 목록이 비었을 때 대신 띄우는 안내 문장 */
  function emptyPoolText() {
    if (ui.quoteFilter === 'fav') return '아직 즐겨찾기한 문장이 없어요. 문장 옆 ☆를 눌러 담아 보세요.';
    if (ui.quoteFilter === 'book') return '아직 담은 책 문장이 없어요. 위의 ＋ 책 문장으로 밑줄 그은 문장을 담아 보세요.';
    return '아직 담은 문장이 없어요. 위의 ＋ 내 문장으로 하나 추가해 볼까요?';
  }

  /* ── 연속 출석 · 오늘의 문장 · 목표 타수 ─────────── */
  /* 오늘 무엇을 했는지 날짜별로 남깁니다 (연속 출석 계산용) */
  function markPractice(kind) {
    state.practice = state.practice || { days: {} };
    state.practice.days = state.practice.days || {};
    const k = dayKey();
    const d = state.practice.days[k] || (state.practice.days[k] = { sentences: 0, words: 0 });
    if (kind === 'words') d.words = (d.words || 0) + 1;
    else d.sentences = (d.sentences || 0) + 1;
    save();
    updateStreakUI();
  }

  /* 오늘(아직 안 칠었으면 어제)부터 거슬러 올라가며 연속으로 연습한 날 수 */
  function streakInfo() {
    const days = (state.practice && state.practice.days) || {};
    const has = function (k) {
      const d = days[k];
      return !!d && ((d.sentences || 0) + (d.words || 0)) > 0;
    };
    let n = 0;
    const cursor = new Date();
    if (!has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
    while (has(dayKey(cursor))) {
      n++;
      cursor.setDate(cursor.getDate() - 1);
    }
    const t = days[dayKey()] || { sentences: 0, words: 0 };
    return { streak: n, sentences: t.sentences || 0, words: t.words || 0 };
  }

  function updateStreakUI() {
    const info = streakInfo();
    const fire = $('streakFire');
    const days = $('streakDays');
    const today = $('streakToday');
    if (fire) fire.classList.toggle('off', info.streak === 0);
    if (days) days.textContent = info.streak > 0 ? info.streak + '일 연속' : '오늘부터 시작';
    if (today) today.textContent = '오늘 문장 ' + info.sentences + ' · 단어 ' + info.words;
    updateMiniBar();
  }

  /* 날짜(YYYY-MM-DD)를 씨앗으로 골라 매일 같은 문장이 나오고, 날이 바뀌면 바뀝니다.
     힐링 문장과 명언에서 하나씩, 서로 다른 씨앗을 써서 뽑습니다. */
  function hashSeed(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
    return Math.abs(h);
  }

  /* 문자열 씨앗으로 0~1 사이 값을 내는 작은 난수 생성기(mulberry32).
     같은 씨앗이면 언제나 같은 결과가 나오고, 씨앗이 바뀌면 결과도 바뀝니다. */
  function seededRandom(seedStr) {
    let h = hashSeed(String(seedStr)) | 0;
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 결정론적 셔플(Fisher-Yates) — 원래 목록은 두고 새 배열로 섞어 돌려줍니다 */
  function seededShuffle(list, seedStr) {
    const out = list.slice();
    const rnd = seededRandom(seedStr);
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = out[i]; out[i] = out[j]; out[j] = t;
    }
    return out;
  }

  /* 방금 담거나 고친 문장이 섞인 목록 어디에 있든, 그 문장부터 연습하게 자리를 잡아 줍니다 */
  function jumpToQuote(id) {
    if (!id) return;
    const idx = sess.quote.items.findIndex(function (x) { return x.id === id; });
    if (idx >= 0) { sess.quote.index = idx; loadSentence('quote'); }
  }

  function pickDaily(cat) {
    if (cat === 'book') {
      const books = state.bookQuotes || [];
      if (!books.length) return null;
      const b = books[hashSeed(dayKey() + ':book') % books.length];
      return { text: b.text, source: bookSource(b), fid: qid(b.text) };
    }
    const pool = D.QUOTES.filter(function (q) {
      const c = q.category || (q.source === '포근 문장' ? 'healing' : 'quote');
      return cat === 'healing' ? c === 'healing' : c !== 'healing';
    });
    if (!pool.length) return null;
    const q = pool[hashSeed(dayKey() + ':' + cat) % pool.length];
    return { text: q.text, source: q.source, fid: qid(q.text) };
  }

  function renderDaily() {
    const heal = pickDaily('healing');
    const quote = pickDaily('quote');
    const book = pickDaily('book');
    const date = $('dcDate');
    if (date) {
      const d = new Date();
      const w = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
      date.textContent = (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + w + '요일';
    }
    const pair = [['dqHeal', 'dqHealText', heal], ['dqQuote', 'dqQuoteText', quote], ['dqBook', 'dqBookText', book]];
    pair.forEach(function (p) {
      const row = $(p[0]);
      const el = $(p[1]);
      const isBook = p[0] === 'dqBook';
      if (isBook && row) row.hidden = !p[2];   /* 책 문장을 담았을 때만 보여요 */
      if (el) el.textContent = p[2] ? p[2].text : (isBook ? '' : '문장을 준비하지 못했어요');
      if (row) row.title = p[2] ? p[2].text + ' — ' + p[2].source : '';
    });
  }

  /* 오늘의 추천(힐링 문장·명언·책 문장)부터 바로 연습 */
  function practiceDaily(cat) {
    switchView('quote');
    const kind = cat === 'book' ? 'book' : (cat === 'healing' ? 'healing' : 'quote');
    const pick = pickDaily(kind);
    if (!pick) { toast(kind === 'book' ? '아직 담은 책 문장이 없어요' : '연습할 문장이 없어요'); return; }
    setQuoteFilter(kind === 'healing' ? 'warm' : kind);
    buildQueue('quote', true);
    const idx = sess.quote.items.findIndex(function (x) { return x.fid === pick.fid; });
    if (idx >= 0) {
      sess.quote.index = idx;
      loadSentence('quote');
    }
    focusTypingSoon();
    toast(kind === 'healing' ? '오늘의 힐링 문장으로 연습해요' : (kind === 'book' ? '오늘의 책 문장으로 연습해요' : '오늘의 명언으로 연습해요'));
  }

  /* ── 가상 원고료 ─────────────────────────────────── */
  /* 글자 수 × 글자당 단가 × 속도 배율 + 완료/목표 보너스. 실제 돈이 아니라 연습을 재미있게 만드는 숫자예요. */
  const PAY = { sentenceBonus: 120, goalBonus: 200 };

  function payPerChar() {
    const n = Number(state.settings.payPerChar);
    return [5, 10, 20, 50].indexOf(n) >= 0 ? n : 10;
  }

  function speedMul(cpm) {
    if (cpm >= 450) return 3;
    if (cpm >= 350) return 2;
    if (cpm >= 250) return 1.5;
    if (cpm >= 150) return 1.2;
    return 1;
  }

  function payRound(n) { return Math.max(0, Math.round((Number(n) || 0) / 10) * 10); }

  function won(n) { return '₩' + Math.round(Number(n) || 0).toLocaleString('ko-KR'); }

  function addEarn(n) {
    n = Math.round(Number(n) || 0);
    if (n <= 0) return 0;
    state.earn = state.earn || { total: 0, days: {} };
    state.earn.days = state.earn.days || {};
    const k = dayKey();
    state.earn.total = (state.earn.total || 0) + n;
    state.earn.days[k] = (state.earn.days[k] || 0) + n;
    save();
    updateEarnUI();
    return n;
  }

  function updateEarnUI() {
    const days = (state.earn && state.earn.days) || {};
    const today = days[dayKey()] || 0;
    const total = (state.earn && state.earn.total) || 0;
    const chip = $('earnChip');
    if (chip) chip.textContent = '오늘 ' + won(today) + ' · 누적 ' + won(total);
    const a = $('stEarnToday');
    if (a) a.textContent = won(today);
    const b = $('stEarnTotal');
    if (b) b.textContent = won(total);
    const s = $('stStreak');
    if (s) s.textContent = streakInfo().streak + '일';
    updateMiniBar();
    renderWideSide();
  }

  /* 목표 타수 — 정해 두면 그 타수 이상으로 문장을 마쳤을 때 배지로 알려 줍니다 */
  function applyGoal(v) {
    const n = Math.max(0, Number(v) || 0);
    state.settings.goalCpm = n;
    const sel = $('qGoal');
    if (sel) sel.value = String(n);
    const chip = $('streakGoal');
    if (chip) { chip.hidden = !n; chip.textContent = '🎯 ' + n + '타'; }
    save();
  }

  function buildQueue(kind, reset) {
    const s = sess[kind];
    s.items = quotePool(ui.quoteFilter);
    if (!s.items.length) {
      s.items = [{ text: emptyPoolText(), source: '온기 타자', mine: false, empty: true }];
    }
    if (reset) s.index = 0;
    if (s.index >= s.items.length) s.index = 0;
    loadSentence(kind);
  }

  function renderSentence(container, text) {
    container.innerHTML = '';
    const spans = [];
    let group = null;
    CH(text).forEach(function (ch) {
      const sp = document.createElement('span');
      sp.className = 'char';
      sp.textContent = ch;
      if (ch === ' ') {
        sp.classList.add('space');
        container.appendChild(sp);
        group = null;
      } else {
        if (!group) {
          group = document.createElement('span');
          group.className = 'wordgrp';
          container.appendChild(group);
        }
        group.appendChild(sp);
      }
      spans.push(sp);
    });
    return spans;
  }

  function loadSentence(kind) {
    const s = sess[kind];
    const c = VIEW_CFG[kind];
    const item = s.items[s.index];
    if (!item) return;

    clearTimeout(s.nextTimer);
    s.nextTimer = 0;
    s.target = item.text;
    s.pos = 0; s.judged = 0; s.correct = 0; s.errors = 0;
    s.wrongEver = {};   /* 한 번이라도 틀린 칸 — 지우고 고쳐도 정확도에 남긴다 */
    s.maxLen = 0;
    s.startAt = 0; s.elapsed = 0; s.done = false; s.ghost = null;

    s.spans = renderSentence($(c.sentence), s.target);
    s.spans.forEach(function (sp, i) {
      if (i === 0) sp.classList.add('cur');
    });

    $(c.done).hidden = true;
    $(c.progress).style.width = '0%';
    setMetric(c.cpm, 0);
    setMetric(c.acc, 100);
    $(c.time).textContent = '0.0';

    const inp = $('qInput');
    if (inp) inp.value = '';
    const box = $(c.typed);
    if (box) box.textContent = '';

    $(c.meta).textContent = item.source || '포근 문장';
    $(c.count).textContent = (s.index + 1) + ' / ' + s.items.length;
    renderOwnEditBtn(item);
    renderFavChip(item);
    renderLinkChip(item);
    renderTyped(kind);
    updateHint();
  }

  /* 내가 넣은 문장에 출처 링크가 있으면 연습 화면에서 바로 열 수 있게 보여 줍니다 */
  function renderLinkChip(item) {
    const a = $('qLink');
    if (!a) return;
    const url = item && item.url && /^https?:\/\//i.test(item.url) ? item.url : '';
    a.hidden = !url;
    if (url) {
      a.href = url;
      a.textContent = '🔗 ' + (item.source && item.source !== '내 문장' ? item.source : '출처');
      a.title = url;
    } else {
      a.removeAttribute('href');
    }
  }

  /* 문장 옆 ☆/⭐ — 즐겨찾기 상태를 보여 주고 바꿉니다 */
  function renderFavChip(item) {
    const b = $('qFav');
    if (!b) return;
    const usable = !!(item && item.fid && !item.empty);
    const on = usable && isFav(item.fid);
    b.textContent = on ? '⭐' : '☆';
    b.classList.toggle('on', on);
    b.disabled = !usable;
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.title = on ? '즐겨찾기 해제' : '즐겨찾기에 담기';
  }

  function renderOwnEditBtn(item) {
    const anchor = $('qMeta').parentElement;
    let btn = anchor.querySelector('.chip-edit');
    if (!btn) {
      btn = document.createElement('button');
      btn.className = 'chip chip-edit';
      btn.textContent = '편집';
      anchor.appendChild(btn);
    }
    const usable = !!(item && !item.empty && (item.mine || item.book));
    if (usable) {
      btn.hidden = false;
      btn.onclick = function (e) {
        e.stopPropagation();
        if (item.book) openBookModal(item); else openQuoteModal(item);
      };
    } else {
      btn.hidden = true;
    }
  }

  function setMetric(id, v) {
    const el = $(id);
    if (!el) return;
    el.textContent = String(v);
    const item = el.parentElement;
    if (item) {
      item.classList.remove('flash');
      void item.offsetWidth;
      item.classList.add('flash');
    }
  }

  function renderTyped(kind) {
    const c = VIEW_CFG[kind];
    const s = sess[kind];
    const box = $(c.typed);
    box.innerHTML = '';
    const okText = s.target ? CH(s.target).slice(0, s.pos).join('') : '';
    if (!okText && !composingText) {
      const ph = document.createElement('span');
      ph.className = 'ph';
      ph.textContent = '클릭하고 문장을 따라 쳐 보세요';
      box.appendChild(ph);
      return;
    }
    if (okText) {
      const ok = document.createElement('span');
      ok.className = 'ok';
      ok.textContent = okText;
      box.appendChild(ok);
    }
    if (composingText) {
      const g = document.createElement('span');
      g.className = 'ghost';
      g.textContent = composingText;
      box.appendChild(g);
    }
  }

  function updateCursor(prev, next) {
    if (prev && prev.classList) prev.classList.remove('cur');
    if (next && next.classList) next.classList.add('cur');
  }

  /* showGhost 는 지웠다 (v1.0.3) — 조합 중 글자를 본문 문장(#qSentence) 안에 끼워 넣어
     '우리는' 이 '우리는는' 처럼 두 번 보이고 뒤 문장이 밀렸다. 조합 중 글자는 아래 입력창에만 보인다. */
  function removeGhost(kind) {
    const s = sess[kind];
    if (s.ghost) {
      if (s.ghost.parentNode) s.ghost.parentNode.removeChild(s.ghost);
      s.ghost = null;
    }
  }

  function markWrong(kind, ch) {
    const s = sess[kind];
    const sp = s.spans[s.pos];
    if (!sp) return;
    sp.classList.remove('wrong');
    void sp.offsetWidth;
    sp.classList.add('wrong');
    setTimeout(function () { sp.classList.remove('wrong'); }, 320);
    const mark = document.createElement('span');
    mark.className = 'miss-mark';
    mark.textContent = ch;
    sp.appendChild(mark);
    setTimeout(function () { if (mark.parentNode) mark.parentNode.removeChild(mark); }, 520);
  }

  function sessionMetrics(kind) {
    const s = sess[kind];
    const el = s.elapsed || (s.startAt ? (now() - s.startAt) / 1000 : 0);
    /* 사람이 칠 수 있는 최소 시간(0.4초)을 바닥으로 두어, 순간적으로 입력된 경우에도
       터무니없는 타수가 찍히지 않게 한다 */
    const min = Math.max(el, 0.4) / 60;
    const cpm = s.startAt ? Math.round(s.correct / min) : 0;
    const acc = s.judged ? Math.round((s.correct / s.judged) * 100) : 100;
    return { elapsed: el, cpm: cpm, acc: acc };
  }

  function refreshLive(kind) {
    const c = VIEW_CFG[kind];
    const s = sess[kind];
    const m = sessionMetrics(kind);
    if (s.done) return;
    $(c.cpm).textContent = String(m.cpm);
    $(c.acc).textContent = String(m.acc);
    $(c.time).textContent = m.elapsed.toFixed(1);
    $(c.progress).style.width = (s.target ? Math.min(100, (s.pos / CH(s.target).length) * 100) : 0) + '%';
  }

  function judgeOne(kind, ch) {
    const s = sess[kind];
    const chars = CH(s.target);
    if (s.done || s.pos >= chars.length) return;

    if (!s.startAt) s.startAt = now();
    s.judged++;

    if (ch === chars[s.pos]) {
      const prev = s.spans[s.pos];
      prev.classList.remove('cur');
      prev.classList.add('ok');
      s.pos++;
      s.correct++;
      Sfx.key();
      const next = s.spans[s.pos];
      if (next) next.classList.add('cur');
      removeGhost(kind);
      if (s.pos >= chars.length) {
        finishSentence(kind);
      }
    } else {
      s.errors++;
      Sfx.bad();
      markWrong(kind, ch);
    }
    bumpChars(1);
    refreshLive(kind);
    renderTyped(kind);
  }

  /* opts.early — 덜 치거나 틀린 채로 엔터를 눌러 일찍 마친 경우 (v1.0.2 / 웹 v2.4.2)
     안 친 칸은 틀린 것으로 세어 정확도가 100%로 부풀지 않게 하고, 원고료도 실제로 맞힌
     글자만큼만 줍니다. 최고 기록(타수·정확도)에는 일찍 마친 판을 올리지 않습니다. */
  function finishSentence(kind, opts) {
    const s = sess[kind];
    const c = VIEW_CFG[kind];
    if (s.done) return;
    const early = !!(opts && opts.early);
    const targetLen = s.target ? CH(s.target).length : 0;
    s.done = true;
    s.elapsed = s.startAt ? (now() - s.startAt) / 1000 : 0;
    removeGhost(kind);
    const complete = !early && targetLen > 0 && s.correct >= targetLen && s.judged >= targetLen;
    if (!complete && targetLen > 0) {
      s.judged = targetLen;                       /* 안 친 칸도 틀린 것으로 */
      s.correct = Math.max(0, Math.min(s.correct, targetLen));
    }
    const m = sessionMetrics(kind);
    $(c.cpm).textContent = String(m.cpm);
    $(c.acc).textContent = String(m.acc);
    $(c.time).textContent = m.elapsed.toFixed(1);
    $(c.progress).style.width = complete ? '100%'
      : Math.round((targetLen ? s.pos / targetLen : 0) * 100) + '%';
    Sfx.finish();

    /* 기록 */
    const st = state.stats;
    st.sentences++;
    st.correct += s.correct;
    st.judged += s.judged;
    if (complete) {
      if (m.cpm > st.bestCpm) st.bestCpm = m.cpm;
      if (s.judged >= 10 && m.acc > st.bestAcc) st.bestAcc = m.acc;
      const mb = st.modeBest[kind] || { cpm: 0, acc: 0 };
      if (m.cpm > mb.cpm) mb.cpm = m.cpm;
      if (m.acc > mb.acc && s.judged >= 10) mb.acc = m.acc;
      st.modeBest[kind] = mb;
    }
    markPractice('sentences');
    save();

    const emoji = m.acc >= 97 ? '🌷' : (m.acc >= 90 ? '🍀' : '🌱');
    const goal = state.settings.goalCpm || 0;
    const goalHit = complete && goal > 0 && m.cpm >= goal;
    /* 일찍 마친 판은 친 글자 수가 적어 속도 배율을 믿기 어려우므로, 맞힌 글자 × 단가만 */
    const pay = complete
      ? payRound(targetLen * payPerChar() * speedMul(m.cpm)) +
        PAY.sentenceBonus + (goalHit ? PAY.goalBonus : 0)
      : payRound(s.correct * payPerChar());
    addEarn(pay);
    $(c.done).hidden = false;
    $(c.done).querySelector('.done-emoji').textContent = goalHit ? '🏅' : emoji;
    $(c.doneText).innerHTML = (complete ? '문장 완성!' : '다음 문장으로!') +
      ' <span>· ' + m.elapsed.toFixed(1) + '초 · ' + m.cpm + '타/분 · 정확도 ' + m.acc + '% · 💰 +' + won(pay) + '</span>' +
      (goalHit ? ' <b class="goal-badge">🏅 목표 ' + goal + '타 달성!</b>' : '');
    if (goalHit) { toast('🏅 목표 ' + goal + '타/분 달성!'); Sfx.good(); }
    /* 일찍 넘어가면 완료 띠가 곧바로 다음 문장으로 바뀌므로, 결과는 토스트로 남깁니다 */
    if (early && !goalHit) {
      /* 짧게 치고 넘어간 판의 타수는 0.4초 바닥값 때문에 크게 튀어 보여서, 토스트에는 넣지 않습니다 */
      toast((complete ? '🌷 문장 완성!' : '다음 문장으로 —') + ' ' + m.elapsed.toFixed(1) + '초 · ' +
        '정확도 ' + m.acc + '% · 💰 +' + won(pay));
    }
    updateChrome();

    s.nextTimer = setTimeout(function () { nextSentence(kind); }, 2600);
  }

  function nextSentence(kind) {
    const s = sess[kind];
    clearTimeout(s.nextTimer);
    s.nextTimer = 0;
    if (!s.items.length) return;
    s.index = (s.index + 1) % s.items.length;
    loadSentence(kind);
    focusTyping();
  }

    /* 문장 입력창 */
    function handleSentenceInput(kind, inp, e, composingNow) {
      const s = sess[kind];
      if (!s || s.done) return;
      if (!s.target) return;          /* 목록이 비어 있을 때는 판정하지 않는다 */
      const typedVal = inp.value || '';
      const target = s.target || '';
      const targetChars = CH(target);
      const typedChars = CH(typedVal);

      if (!s.startAt && typedVal.length > 0) s.startAt = now();

      let errorCount = 0;
      /* 조합 중인 마지막 글자가 아직 목표와 다르면 그 칸만 '치는 중' (커서가 두 칸에 생기지 않게) */
      const lastI = typedChars.length - 1;
      const composingMiss = !!composingNow && lastI >= 0 && typedChars[lastI] !== targetChars[lastI];

      for (let i = 0; i < targetChars.length; i++) {
        const sp = s.spans[i];
        if (!sp) continue;
        sp.classList.remove('ok', 'wrong', 'cur');
        if (composingNow && i === typedChars.length - 1 && typedChars[i] !== targetChars[i]) {
          sp.classList.add('cur');                 // 아직 조합 중 — 완성되면 판정
        } else if (i < typedChars.length) {
          if (typedChars[i] === targetChars[i]) {
            sp.classList.add('ok');
          } else {
            sp.classList.add('wrong');
            errorCount++;
          }
        } else if (i === typedChars.length && !composingMiss) {
          sp.classList.add('cur');
        }
      }

      s.pos = Math.min(typedChars.length, targetChars.length);
      s.errors = errorCount;

      /* 정확도는 '지금 남아 있는 글자'가 아니라 '한 번이라도 틀린 칸'으로 센다.
         틀렸다가 지우고 고쳐도 정확도에 흔적이 남아야 연습이 된다. (v1.0.5) */
      if (!s.wrongEver) s.wrongEver = {};
      if (!composingNow) {
        const cmpLen = Math.min(typedChars.length, targetChars.length);
        for (let i = 0; i < cmpLen; i++) {
          if (typedChars[i] !== targetChars[i]) s.wrongEver[i] = 1;
        }
      }
      if (typedChars.length > (s.maxLen || 0)) s.maxLen = typedChars.length;
      const judgedLen = Math.min(targetChars.length, Math.max(s.maxLen || 0, typedChars.length));
      let wrongEver = 0;
      for (const k in s.wrongEver) { if (Number(k) < judgedLen) wrongEver++; }
      s.judged = judgedLen;
      s.correct = Math.max(0, judgedLen - wrongEver);

      if (composingNow) {
        /* 조합 중에는 소리·오타 판정을 미룬다 */
      } else if (e && e.inputType && e.inputType.indexOf('delete') === 0) {
        Sfx.key();
      } else if (typedChars.length > 0) {
        const lastIdx = typedChars.length - 1;
        if (lastIdx < targetChars.length && typedChars[lastIdx] === targetChars[lastIdx]) {
          Sfx.key();
        } else {
          Sfx.bad();
        }
      }
      if (!composingNow) bumpChars(1);       // 조합 중 자모마다 세지 않는다
      refreshLive(kind);
      if (typedVal === target && !s.done) {
        finishSentence(kind);
      }
    }

    /* 한글 조합 중 누른 엔터/스페이스 (v1.0.4) — 입력기가 '글자 완성'에 먼저 써서 예전엔 그냥 버렸다.
       기억해 두었다가 조합이 끝나는(compositionend) 순간 처리한다. 그래서 엔터를 두 번 누를 필요가 없다. */
    const isEnterKey = function (e) { return e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter'; };
    const isSpaceKey = function (e) { return e.key === ' ' || e.code === 'Space'; };
    const imeBusy = function (e) { return e.isComposing || e.keyCode === 229 || composing; };

    function bindSentenceInput(kind, id) {
      const inp = $(id);
      if (!inp) return;
      inp.addEventListener('focus', function () { imeFocused = true; updateHint(); });
      inp.addEventListener('blur', function () { imeFocused = false; updateHint(); });
      /* 한글 조합 중에도 치는 순간마다 바로 판정한다 (v1.0.2)
         — 예전엔 조합 중인 글자를 문장 줄 안에 끼워 넣어(ghost) 뒤 문장이 옆으로 밀렸고,
           조합이 끝나야(다음 글자를 시작해야) 판정해 표시가 한 박자씩 늦게 따라왔다 */
      inp.addEventListener('compositionstart', function () {
        composing = true;
        composingText = '';
      });
      inp.addEventListener('compositionupdate', function (e) {
        composingText = e.data || '';
      });
      let pendingEnter = false;
      /* 엔터로 다음 문장 (v1.0.2 / 웹 v2.4.2)
         · 이미 마친 문장이면 바로 다음 문장
         · 아직 안 마쳤어도 한 글자라도 쳤으면 완료로 기록하고 바로 다음 문장
           (덜 쳐도, 틀려도 넘어갑니다 — 안 친 칸은 finishSentence 가 틀린 것으로 셉니다)
         · 아무것도 안 쳤으면 엔터를 눌러도 넘어가지 않습니다 */
      const doEnter = function () {
        const s = sess[kind];
        if (!s || !s.target) return;
        const val = inp.value || '';
        if (s.done) { nextSentence(kind); return; }
        if (val.length === 0) return;
        if (val === s.target) { finishSentence(kind); nextSentence(kind); return; }
        finishSentence(kind, { early: true });
        nextSentence(kind);
      };
      inp.addEventListener('compositionend', function (e) {
        composing = false;
        composingText = '';
        handleSentenceInput(kind, inp, e, false);
        if (pendingEnter) { pendingEnter = false; doEnter(); }
      });
      inp.addEventListener('input', function (e) {
        handleSentenceInput(kind, inp, e, composing || !!e.isComposing);
      });
      inp.addEventListener('keydown', function (e) {
        if (!isEnterKey(e)) return;
        if (imeBusy(e)) { pendingEnter = true; return; }   // 조합이 끝나면 처리
        e.preventDefault();
        pendingEnter = false;
        doEnter();
      });
    }

    bindSentenceInput('quote', 'qInput');

    const rainInp = $('rainInput');
    if (rainInp) {
      rainInp.addEventListener('focus', function () { imeFocused = true; updateHint(); });
      rainInp.addEventListener('blur', function () { imeFocused = false; updateHint(); });
      rainInp.addEventListener('input', function () {
        /* 조합 중 스페이스로 단어를 낸 뒤 들어온 빈칸은 지운다 */
        if (/^\s/.test(rainInp.value || '')) rainInp.value = (rainInp.value || '').replace(/^\s+/, '');
        const v = rainInp.value || '';
        rain.buffer = v.trim();
        const rt = $('rainTyped');
        if (rt) rt.textContent = v;
        updateWordHighlights();
        bumpChars(1);
      });
      rainInp.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          if (rain.running && !rain.over) { pauseRain(true); e.preventDefault(); }
          return;
        }
        if (isEnterKey(e) || isSpaceKey(e)) {
          if (imeBusy(e)) { rainPending = true; return; }   // 조합이 끝나면 처리
          e.preventDefault();
          rainPending = false;
          rainEnter();
        }
      });
      let rainPending = false;
      const rainEnter = function () {
        if (!rain.running || rain.over) { startRain(); return; }
        if (rain.paused) { resumeRain(); return; }
        rain.buffer = (rainInp.value || '').trim();
        submitRain();
        rainInp.value = '';
        const rt = $('rainTyped');
        if (rt) rt.textContent = '';
      };
      rainInp.addEventListener('compositionstart', function () { composing = true; });
      rainInp.addEventListener('compositionend', function () {
        composing = false;
        if (rainPending) { rainPending = false; rainEnter(); }
      });
    }

  /* ── 산성비 ──────────────────────────────────────── */
  const DIFF = {
    slow: { interval: 1250, speed: 30, max: 8, name: '느림', pay: 1 },
    normal: { interval: 900, speed: 44, max: 11, name: '보통', pay: 1.2 },
    fast: { interval: 620, speed: 60, max: 14, name: '빠름', pay: 1.5 }
  };

  const rain = {
    running: false, paused: false, over: false,
    words: [], score: 0, combo: 0, maxCombo: 0, lives: 5,
    buffer: '', spawnAt: 0, last: 0, raf: 0, autoPaused: false
  };

  function rainCfg() {
    return DIFF[$('rainDiff').querySelector('.on').dataset.diff] || DIFF.normal;
  }

  function rainSetNow() {
    return $('rainSet').querySelector('.on').dataset.set;
  }

  function rainPool() {
    return rainSetNow() === 'mine' ? state.words.slice() : D.DAILY_WORDS;
  }

  function drawLives() {
    const box = $('lives');
    box.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const s = document.createElement('span');
      s.textContent = '♥';
      if (i >= rain.lives) s.classList.add('lost');
      box.appendChild(s);
    }
  }

  function fieldSize() {
    const f = $('field');
    return { w: f.clientWidth, h: f.clientHeight };
  }

  function startRain() {
    clearTimeout(rain.overTimer);
    $('rainLayer').innerHTML = '';
    rain.words = [];
    rain.score = 0; rain.combo = 0; rain.maxCombo = 0; rain.lives = 5;
    rain.buffer = ''; rain.running = true; rain.paused = false; rain.over = false;
    rain.last = performance.now();
    rain.spawnAt = rain.last + 260;
    $('score').textContent = '0';
    $('combo').hidden = true;
    drawLives();
    showOverlay(false);
    $('rainPause').disabled = false;
    $('rainPause').textContent = '일시정지';
    renderRainTyped();
    Sfx.start();
    focusTyping();
    cancelAnimationFrame(rain.raf);
    rain.raf = requestAnimationFrame(rainLoop);
  }

  function rainLoop(t) {
    if (!rain.running) return;
    const dt = Math.min(60, t - rain.last);
    rain.last = t;

    if (!rain.paused) {
      const cfg = rainCfg();
      const size = fieldSize();

      /* 떨어뜨리기 */
      for (let i = rain.words.length - 1; i >= 0; i--) {
        const w = rain.words[i];
        w.y += (w.speed * dt) / 1000;
        if (w.el) w.el.style.transform = 'translate3d(-50%, ' + w.y.toFixed(1) + 'px, 0)';
        if (w.y > size.h - 26) {
          missWord(i, true);
        }
      }

      /* 새 단어 */
      if (t >= rain.spawnAt) {
        if (rain.words.length < cfg.max) spawnWord();
        const ramp = Math.max(0.62, 1 - rain.score / 900);
        rain.spawnAt = t + cfg.interval * ramp * (0.78 + Math.random() * 0.5);
      }
    }
    rain.raf = requestAnimationFrame(rainLoop);
  }

  function spawnWord() {
    const pool = rainPool();
    const used = {};
    rain.words.forEach(function (w) { if (w.y < 70) used[w.text] = 1; });
    let text = '';
    for (let i = 0; i < 20; i++) {
      const cand = pool[Math.floor(Math.random() * pool.length)];
      if (!used[cand]) { text = cand; break; }
    }
    if (!text) return;

    const size = fieldSize();
    const lanes = 6;
    const lane = Math.floor(Math.random() * lanes);
    const x = 13 + lane * (74 / (lanes - 1)) + (Math.random() * 5 - 2.5);
    const base = rainCfg().speed + Math.min(26, rain.score / 90);
    const lenFactor = 1 - Math.min(0.34, Math.max(0, text.length - 2) * 0.045);
    const el = document.createElement('div');
    el.className = 'word';
    el.style.left = clamp(x, 8, 92) + '%';
    el.style.opacity = '0';
    el.textContent = text;
    $('rainLayer').appendChild(el);

    const w = {
      text: text,
      x: clamp(x, 8, 92),
      y: -58 - Math.random() * 14,
      speed: base * lenFactor,
      el: el
    };
    rain.words.push(w);
    el.style.transform = 'translate3d(-50%, ' + w.y.toFixed(1) + 'px, 0)';
    setTimeout(function () { el.style.opacity = '1'; }, 60);
    updateWordHighlights();
  }

  function updateWordHighlights() {
    const b = rain.buffer;
    rain.words.forEach(function (w) {
      const el = w.el;
      if (!el) return;
      if (!b) {
        el.innerHTML = w.text;
        el.classList.remove('focus', 'ready');
        return;
      }
      if (w.text.indexOf(b) === 0) {
        el.innerHTML = '<span class="hit">' + escapeHtml(w.text.slice(0, b.length)) + '</span>' + escapeHtml(w.text.slice(b.length));
        el.classList.add('focus');
        el.classList.toggle('ready', w.text === b);
      } else {
        el.innerHTML = escapeHtml(w.text);
        el.classList.remove('focus', 'ready');
      }
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function commitRainChar(ch) {
    if (!rain.running || rain.paused || rain.over) return;
    if (rain.buffer.length >= 12) return;
    const next = rain.buffer + ch;
    const hit = rain.words.some(function (w) { return w.text.indexOf(next) === 0; });
    if (hit) {
      rain.buffer = next;
      Sfx.key();
      updateWordHighlights();
    } else {
      Sfx.bad();
      const el = rain.words.length ? rain.words[rain.words.length - 1].el : null;
      if (el) {
        el.classList.remove('wrong');
        void el.offsetWidth;
        el.classList.add('wrong');
      }
    }
    bumpChars(1);
  }

  function submitRain() {
    if (!rain.running || rain.paused || rain.over) return;
    const b = rain.buffer;
    if (!b) return;
    const idx = rain.words.findIndex(function (w) { return w.text === b; });
    if (idx >= 0) {
      clearWord(idx, false);
    } else {
      rain.combo = 0;
      updateCombo();
      Sfx.bad();
      rain.buffer = '';
      updateWordHighlights();
      renderRainTyped();
    }
  }

  function clearWord(idx, missed) {
    const w = rain.words[idx];
    if (!w) return;
    const el = w.el;
    if (!missed) {
      rain.combo++;
      if (rain.combo > rain.maxCombo) rain.maxCombo = rain.combo;
      const gain = 10 + w.text.length * 5 + Math.min(60, rain.combo * 2);
      rain.score += gain;
      $('score').textContent = String(rain.score);
      updateCombo();
      Sfx.clear(rain.combo);
      markPractice('words');
      const pay = payRound(CH(w.text).length * payPerChar() * rainCfg().pay + Math.min(60, rain.combo * 4));
      addEarn(pay);
      if (el) {
        el.style.setProperty('--y', w.y.toFixed(1) + 'px');
        el.classList.add('pop');
        setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 330);
        floatScore(w.x, w.y, '+' + gain + ' · ' + won(pay));
      }
      rain.words.splice(idx, 1);
    } else {
      rain.words.splice(idx, 1);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    }
    if (!missed) {
      rain.buffer = '';
      updateWordHighlights();
    }
    renderRainTyped();
  }

  function missWord(idx, bottom) {
    const w = rain.words[idx];
    if (!w) return;
    if (w.el && w.el.parentNode) w.el.parentNode.removeChild(w.el);
    rain.words.splice(idx, 1);
    rain.combo = 0;
    updateCombo();
    if (bottom) {
      rain.lives--;
      drawLives();
      Sfx.hurt();
      const f = $('field');
      f.classList.remove('shake');
      void f.offsetWidth;
      f.classList.add('shake');
      if (rain.lives <= 0) gameOver();
    }
  }

  function floatScore(x, y, text) {
    const f = $('field');
    const d = document.createElement('div');
    d.className = 'float';
    d.textContent = text;
    d.style.left = x + '%';
    d.style.top = Math.max(16, y) + 'px';
    f.appendChild(d);
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 780);
  }

  function updateCombo() {
    const c = $('combo');
    if (rain.combo >= 2) {
      c.hidden = false;
      c.textContent = rain.combo + ' COMBO';
      c.classList.toggle('big', rain.combo >= 10);
    } else {
      c.hidden = true;
    }
  }

  function renderRainTyped() {
    const box = $('rainTyped');
    box.innerHTML = '';
    if (!rain.buffer && !composingText) {
      const ph = document.createElement('span');
      ph.className = 'ph';
      ph.textContent = rain.running ? '단어를 입력해 보세요' : '시작하기를 눌러 주세요';
      box.appendChild(ph);
      return;
    }
    const ok = document.createElement('span');
    ok.className = 'ok';
    ok.textContent = rain.buffer;
    box.appendChild(ok);
    if (composingText) {
      const g = document.createElement('span');
      g.className = 'ghost';
      g.textContent = composingText;
      box.appendChild(g);
    }
  }

  function showOverlay(on) {
    $('rainOverlay').classList.toggle('on', !!on);
  }

  function pauseRain(auto) {
    if (!rain.running || rain.over) return;
    rain.paused = true;
    rain.autoPaused = !!auto;
    $('rainPause').textContent = '계속하기';
    const why = auto === 'tab'
      ? '다른 모드로 넘어가면서 멈췄어요.<br>돌아오면 이어서 할 수 있어요.'
      : (auto ? '창이 다른 곳을 보고 있어서 멈췄어요.<br>돌아오면 이어서 할 수 있어요.' : '숨 한 번 고르고 이어서 해요.');
    const card = $('rainOverlay').querySelector('.ov-card');
    card.innerHTML =
      '<div class="ov-emoji">⏸️</div>' +
      '<h2 class="ov-title">잠깐 쉬는 중</h2>' +
      '<p class="ov-desc">' + why + '</p>' +
      '<button class="btn primary big" data-act="resume">계속하기</button>' +
      '<div class="ov-best">지금 점수 <b>' + rain.score + '</b></div>';
    showOverlay(true);
    updateHint();
  }

  function resumeRain() {
    if (!rain.running) return;
    rain.paused = false;
    rain.last = performance.now();
    showOverlay(false);
    $('rainPause').textContent = '일시정지';
    focusTyping();
    updateHint();
  }

  function gameOver() {
    rain.running = false;
    rain.over = true;
    cancelAnimationFrame(rain.raf);
    Sfx.over();
    const diff = $('rainDiff').querySelector('.on').dataset.diff;
    const prevBest = state.stats.rain[diff] || 0;
    const isBest = rain.score > prevBest;
    if (isBest) state.stats.rain[diff] = rain.score;
    save();
    $('rainBest').textContent = String(state.stats.rain[diff] || 0);
    $('rainPause').disabled = true;
    const card = $('rainOverlay').querySelector('.ov-card');
    card.innerHTML =
      '<div class="ov-emoji">' + (isBest ? '🏆' : '🌧️') + '</div>' +
      '<h2 class="ov-title">' + (isBest ? '최고 점수 갱신!' : '오늘은 여기까지') + '</h2>' +
      '<p class="ov-desc">점수 <b>' + rain.score + '</b> · 최대 콤보 <b>' + rain.maxCombo + '</b><br>' +
      (isBest ? '이전 최고 ' + prevBest + '점을 넘었어요.' : '최고 점수는 ' + (state.stats.rain[diff] || 0) + '점이에요.') + '</p>' +
      '<button class="btn primary big" data-act="again">다시 하기</button>' +
      '<div class="ov-best">난이도 ' + DIFF[diff].name + ' · ' + (rainSetNow() === 'mine' ? '내 용어' : '일상 단어') + '</div>';
    showOverlay(true);
    updateChrome();
  }

  function bestLine() {
    const diff = $('rainDiff').querySelector('.on').dataset.diff;
    const best = state.stats.rain[diff] || 0;
    const setLabel = rainSetNow() === 'mine' ? '내 용어' : '일상 단어';
    return (best ? '이 난이도 최고 <b>' + best + '</b>점' : '아직 기록이 없어요') +
      ' · ' + setLabel + ' ' + rainPool().length + '개';
  }

  /* 시작 화면 카드 — '내 용어'가 비어 있으면 먼저 넣도록 안내합니다 */
  function rainIntroHTML() {
    if (rainSetNow() === 'mine' && !state.words.length) {
      return '<div class="ov-emoji">✏️</div>' +
        '<h2 class="ov-title">내 용어가 아직 없어요</h2>' +
        '<p class="ov-desc">원하는 단어를 붙여넣으면<br>내 단어로 산성비를 할 수 있어요.</p>' +
        '<button class="btn primary big" data-act="addwords">내 단어 넣기</button>' +
        '<button class="btn ghost" data-act="dailyset" style="margin-top:6px;">일상 단어로 하기</button>' +
        '<div class="ov-best">줄바꿈이나 쉼표로 한 번에 넣을 수 있어요</div>';
    }
    return '<div class="ov-emoji">🌧️</div>' +
      '<h2 class="ov-title">산성비 타자</h2>' +
      '<p class="ov-desc">위에서 내려오는 단어를 입력하고<br><b>Enter</b> 또는 <b>Space</b>로 터뜨려요. 바닥에 닿으면 하트가 하나 사라져요.</p>' +
      '<div class="ov-keys"><span><kbd>Enter</kbd> 제거</span><span><kbd>Space</kbd> 제거</span><span><kbd>Esc</kbd> 일시정지</span></div>' +
      '<button class="btn primary big" data-act="start">시작하기</button>' +
      '<button class="btn ghost" data-act="addwords" style="margin-top:6px;">내 단어 넣기</button>' +
      '<div class="ov-best">' + bestLine() + '</div>';
  }

  function refreshRainIntro() {
    if (rain.running) { updateOvBest(); return; }
    const card = $('rainOverlay').querySelector('.ov-card');
    card.innerHTML = rainIntroHTML();
    showOverlay(true);
    renderRainTyped();
    $('rainBest').textContent = String(state.stats.rain[$('rainDiff').querySelector('.on').dataset.diff] || 0);
  }

  function stopRainToMenu() {
    rain.running = false;
    rain.paused = false;
    rain.over = false;
    cancelAnimationFrame(rain.raf);
    $('rainLayer').innerHTML = '';
    rain.words = [];
    rain.buffer = '';
    $('rainPause').disabled = true;
    $('rainPause').textContent = '일시정지';
    refreshRainIntro();
  }

  function updateOvBest() {
    const el = $('rainOvBest');
    if (!el) return;
    const diff = $('rainDiff').querySelector('.on').dataset.diff;
    const best = state.stats.rain[diff] || 0;
    el.innerHTML = best ? '이 난이도 최고 <b>' + best + '</b>점' : '아직 기록이 없어요';
  }

  /* ── 뷰 전환 ─────────────────────────────────────── */
  let activeView = 'rain';
  function currentView() { return activeView; }

  const VIEW_SUB = {
    rain: '오늘도 한 단어',
    quote: '한 문장씩, 천천히',
    stats: '쌓여 가는 기록'
  };

  function switchView(view) {
    if (view === activeView) {
      if (view === 'quote') focusTypingSoon();
      return;
    }
    if (activeView === 'rain' && rain.running && !rain.paused && !rain.over) {
      pauseRain('tab');
    }
    activeView = view;
    document.querySelectorAll('.view').forEach(function (v) {
      v.classList.toggle('on', v.dataset.view === view);
    });
    document.querySelectorAll('.tab').forEach(function (t) {
      t.classList.toggle('on', t.dataset.view === view);
    });
    $('brandSub').textContent = VIEW_SUB[view] || '';
    if (view === 'quote') {
      renderDaily();
      updateStreakUI();
      renderWideSide();
      if (!sess[view].target) buildQueue(view, true);
      focusTypingSoon();
    }
    if (view === 'stats') renderStats();
    updateHint();
  }

  /* ── 기록 화면 ───────────────────────────────────── */
  function fmtMin(sec) {
    sec = Math.round(sec || 0);
    if (sec < 60) return sec + '초';
    const m = Math.floor(sec / 60);
    if (m < 60) return m + '분';
    return Math.floor(m / 60) + '시간 ' + (m % 60) + '분';
  }

  function renderStats() {
    const st = state.stats;
    const t = todayStat();
    const todaySec = Math.round(t.seconds || 0);
    $('stToday').textContent = todaySec < 60 ? String(todaySec) : String(Math.floor(todaySec / 60));
    $('stTodayUnit').textContent = todaySec < 60 ? '초' : '분';
    const chars = t.chars || 0;
    $('stTodayChars').textContent = chars
      ? '오늘 ' + chars.toLocaleString() + '글자 · ' + (todaySec < 60
        ? Math.max(1, todaySec) + '초'
        : Math.floor(todaySec / 60) + '분 ' + (todaySec % 60) + '초')
      : '아직 시작 전이에요';
    $('stTotal').textContent = fmtMin(st.seconds || 0);
    $('stBestCpm').innerHTML = (st.bestCpm || 0) + '<span>타/분</span>';
    const acc = st.judged >= 10 ? Math.round((st.correct / st.judged) * 100) + '%' : '—';
    $('stAcc').textContent = acc;
    $('stSentences').textContent = String(st.sentences || 0);
    $('stRainSlow').textContent = String(st.rain.slow || 0);
    $('stRainNormal').textContent = String(st.rain.normal || 0);
    $('stRainFast').textContent = String(st.rain.fast || 0);
    updateEarnUI();

    const week = $('stWeek');
    week.innerHTML = '';
    const labels = ['일', '월', '화', '수', '목', '금', '토'];
    const days = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      days.push(d);
    }
    const max = Math.max(60, ...days.map(function (d) {
      const k = dayKey(d);
      return (state.stats.days[k] && state.stats.days[k].seconds) || 0;
    }));
    days.forEach(function (d) {
      const k = dayKey(d);
      const sec = (state.stats.days[k] && state.stats.days[k].seconds) || 0;
      const bar = document.createElement('div');
      bar.className = 'bar' + (k === dayKey() ? ' today' : '');
      const i = document.createElement('i');
      i.style.height = Math.max(3, Math.round((sec / max) * 40)) + 'px';
      const b = document.createElement('b');
      b.textContent = sec ? (sec >= 60 ? Math.round(sec / 60) + 'm' : Math.round(sec) + 's') : '';
      const s = document.createElement('span');
      s.textContent = labels[d.getDay()];
      bar.appendChild(b); bar.appendChild(i); bar.appendChild(s);
      week.appendChild(bar);
    });
  }

  function updateChrome() {
    const t = todayStat();
    $('sbToday').textContent = '오늘 ' + Math.floor(t.seconds / 60) + '분';
    $('sbBest').textContent = '최고 ' + (state.stats.bestCpm || 0) + '타/분';
    updateMiniBar();
    renderWideSide();
  }

  /* 넓게(760px+) 힐링 문장 화면의 왼쪽 요약 — 오늘 기록과 최근 7일 */
  function renderWideSide() {
    const chars = $('wsChars');
    if (!chars) return;
    const t = todayStat();
    const days = (state.earn && state.earn.days) || {};
    chars.textContent = Math.round(t.chars || 0).toLocaleString('ko-KR');
    $('wsEarn').textContent = won(days[dayKey()] || 0);
    $('wsStreak').textContent = streakInfo().streak + '일';
    $('wsBest').textContent = (state.stats.bestCpm || 0) + '타/분';
    const goal = Number(state.settings.goalCpm) || 0;
    $('wsGoal').textContent = goal ? goal + '타 목표' : '목표 없이 연습 중';
    const week = $('wsWeek');
    if (!week) return;
    week.innerHTML = '';
    const labels = ['일', '월', '화', '수', '목', '금', '토'];
    const list = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      list.push(d);
    }
    const max = Math.max(60, ...list.map(function (d) {
      const k = dayKey(d);
      return (state.stats.days[k] && state.stats.days[k].seconds) || 0;
    }));
    list.forEach(function (d) {
      const k = dayKey(d);
      const sec = (state.stats.days[k] && state.stats.days[k].seconds) || 0;
      const bar = document.createElement('div');
      bar.className = 'ws-bar' + (k === dayKey() ? ' today' : '');
      const i = document.createElement('i');
      i.style.height = Math.max(2, Math.round((sec / max) * 44)) + 'px';
      i.title = sec ? Math.round(sec / 60) + '분' : '0분';
      const s = document.createElement('span');
      s.textContent = labels[d.getDay()];
      bar.appendChild(i);
      bar.appendChild(s);
      week.appendChild(bar);
    });
  }

  /* ── 시간 기록 ───────────────────────────────────── */
  let lastKeyAt = 0;
  document.addEventListener('keydown', function () { lastKeyAt = now(); }, true);
  /* 미니 바·넓게 요약은 가만히 있어도 1분에 한 번 날짜·기록을 다시 읽는다 */
  setInterval(function () {
    if (!DESKTOP) return;
    updateMiniBar();
    renderWideSide();
  }, 60000);

  setInterval(function () {
    if (!lastKeyAt) return;
    const active = activeView === 'rain' || activeView === 'quote';
    if (!active || !document.hasFocus() || now() - lastKeyAt > 15000) return;
    const t = todayStat();
    t.seconds += 2;
    state.stats.seconds += 2;
    updateChrome();
    save();
  }, 2000);

  /* ── 대화상자 (내 문장·내 용어·확인) ──────────────────
     하나의 흐림막(#modalScrim)을 함께 쓰고, 한 번에 하나만 띄웁니다. */
  const modal = {
    open: false,
    quoteId: null,
    bookId: null,
    confirmOk: null,
    returnTo: null
  };

  const DIALOGS = ['qModal', 'bookModal', 'printModal', 'pasteModal', 'confirmModal'];

  function sheetOpen() { return !$('sheet').hidden || !$('manage').hidden; }
  function anyDialog() { return modal.open || sheetOpen(); }

  function openDialog(id) {
    modal.open = true;
    DIALOGS.forEach(function (d) { $(d).hidden = (d !== id); });
    $('modalScrim').hidden = false;
    $('toast').classList.add('top');
    setTimeout(function () {
      const box = $(id);
      const f = box.querySelector('textarea, input[type="text"]');
      if (f) { try { f.focus(); } catch (e) {} }
    }, 40);
  }

  function closeModal() {
    modal.open = false;
    DIALOGS.forEach(function (d) { $(d).hidden = true; });
    $('modalScrim').hidden = true;
    $('toast').classList.remove('top');
    modal.quoteId = null;
    modal.bookId = null;
    modal.confirmOk = null;
    modal.returnTo = null;
    ocrRun++;
    if ($('bookStage') && !$('bookStage').hidden) closeBookStage();
    if ($('bookImport') && !$('bookImport').hidden) closeBookImport();
    focusTypingSoon();
  }

  /* 지우기·가져오기처럼 되돌리기 어려운 일은 한 번 물어봅니다.
     returnTo 를 주면 '취소' 때 그 대화상자로 돌아옵니다. */
  function confirmDialog(title, text, okLabel, fn, returnTo) {
    $('confirmTitle').textContent = title;
    $('confirmText').textContent = text;
    $('confirmOk').textContent = okLabel || '지우기';
    modal.confirmOk = fn;
    modal.returnTo = returnTo || null;
    openDialog('confirmModal');
  }

  function showWarn(id, msg) {
    const el = $(id);
    if (msg) el.textContent = msg;
    el.hidden = false;
  }

  /* ── 내 문장(힐링·명언) 추가·편집 ─────────────────
     한 문장씩 넣거나, 긴 글을 붙여넣어 문장 단위로 나눠 담고,
     출처 링크를 같이 저장해 연습 화면에서 바로 열 수 있습니다. */
  function openQuoteModal(item) {
    const id = item && item.mine && !item.empty ? item.id : null;
    modal.quoteId = id;
    const rec = id ? (state.myQuotes || []).find(function (q) { return q.id === id; }) : null;
    $('qModalTitle').textContent = rec ? '내 문장 고치기' : '내 문장 추가';
    $('qModalDesc').textContent = rec
      ? '문장을 다듬거나 출처·링크를 바꿀 수 있어요.'
      : '따라 치고 싶은 문장을 적어 주세요. 긴 글을 붙여넣으면 문장 단위로 나눠 담아요.';
    $('qModalText').value = rec ? rec.text : '';
    $('qModalSource').value = rec ? (rec.source || '') : '';
    $('qModalUrl').value = rec ? (rec.url || '') : '';
    $('qModalSplit').checked = !rec;
    $('qModalSplit').disabled = !!rec;
    $('qModalDelete').hidden = !rec;
    $('qModalWarn').hidden = true;
    $('qModalNote').hidden = true;
    $('qModalFetch').disabled = false;
    $('qModalFetch').textContent = '🔗 링크에서 글 불러오기';
    openDialog('qModal');
  }

  /* 긴 글 → 문장 목록. 줄바꿈과 마침표·물음표·느낌표 기준으로 나눕니다. */
  function splitSentences(text) {
    const out = [];
    String(text || '').split(/\r?\n+/).forEach(function (line) {
      const t = line.trim();
      if (!t) return;
      const parts = t.match(/[^.?!。？！]+[.?!。？！]*/g) || [t];
      parts.forEach(function (p) {
        const s = p.trim();
        if (s.length >= 2) out.push(s.slice(0, 220));
      });
    });
    /* 같은 문장이 두 번 들어가지 않게 */
    const seen = {};
    return out.filter(function (s) { if (seen[s]) return false; seen[s] = 1; return true; });
  }

  function showNote(msg, bad) {
    const el = $('qModalNote');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    el.classList.toggle('bad', !!bad);
  }

  function saveQuoteModal() {
    const raw = ($('qModalText').value || '').trim();
    if (raw.length < 2) { showWarn('qModalWarn', '두 글자 이상 적어 주세요.'); return; }
    const source = ($('qModalSource').value || '').trim() || '내 문장';
    let url = ($('qModalUrl').value || '').trim();
    if (url && !/^https?:\/\//i.test(url)) {
      if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(url)) url = 'https://' + url;
      else { showWarn('qModalWarn', '링크는 https:// 주소로 넣어 주세요.'); return; }
    }
    const split = !modal.quoteId && $('qModalSplit').checked;
    const list = split ? splitSentences(raw) : [raw];
    if (!list.length) { showWarn('qModalWarn', '두 글자 이상 적어 주세요.'); return; }

    if (modal.quoteId) {
      const rec = (state.myQuotes || []).find(function (q) { return q.id === modal.quoteId; });
      if (rec) { rec.text = list[0]; rec.source = source; rec.url = url; }
      save(true);
      buildQueue('quote', true);
      jumpToQuote(modal.quoteId);   /* 고친 문장부터 바로 연습 */
      toast('문장을 고쳤어요');
      closeModal();
      return;
    }

    state.myQuotes = state.myQuotes || [];
    const added = [];
    list.forEach(function (t) {
      const id = uid('q');
      added.push(id);
      state.myQuotes.push({ id: id, text: t, source: source, url: url });
    });
    save(true);
    setQuoteFilter('mine');
    buildQueue('quote', true);
    jumpToQuote(added[0]);   /* 방금 담은 첫 문장부터 바로 연습 */
    toast(list.length > 1 ? list.length + '문장을 담았어요' : '내 문장에 담았어요');
    closeModal();
  }

  /* r.jina.ai 가 앞에 붙이는 머리말(Title:·URL Source:)과 마크다운 기호를 걷어 냅니다 */
  function cleanFetched(txt) {
    return String(txt || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .split(/\r?\n/)
      .filter(function (l) { return !/^(Title:|URL Source:|Published Time:|Markdown Content:|Warning:)/i.test(l.trim()); })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* r.jina.ai 로 링크 본문을 텍스트로 받아 옵니다. 막혔거나 네트워크가 없으면 직접 붙여넣도록 안내만 합니다. */
  function fetchFromLink() {
    let url = ($('qModalUrl').value || '').trim();
    if (!url) { showNote('먼저 링크 칸에 주소를 넣어 주세요.', true); return; }
    if (!/^https?:\/\//i.test(url)) {
      if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(url)) url = 'https://' + url;
      else { showNote('https:// 로 시작하는 주소를 넣어 주세요.', true); return; }
    }
    const btn = $('qModalFetch');
    btn.disabled = true;
    btn.textContent = '불러오는 중...';
    showNote('링크에서 글을 불러오고 있어요…');
    const endpoint = 'https://r.jina.ai/' + url;
    const done = function (ok, payload) {
      btn.disabled = false;
      btn.textContent = '🔗 링크에서 글 불러오기';
      if (!ok) {
        showNote('이 링크는 사이트 보안상 직접 열 수 없어요. 글자를 복사해 아래 칸에 붙여넣어 주세요.', true);
        return;
      }
      const text = cleanFetched(payload);
      if (!text) {
        showNote('링크에서 글을 찾지 못했어요. 글자를 복사해 붙여넣어 주세요.', true);
        return;
      }
      $('qModalText').value = text.slice(0, 4000);
      if (!$('qModalSource').value) {
        try { $('qModalSource').value = new URL(url).hostname.replace(/^www\./, '').slice(0, 40); } catch (e) {}
      }
      showNote('글을 불러왔어요. 필요 없는 부분은 지우고 저장해 주세요.');
    };
    let timer = 0;
    const controller = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    timer = setTimeout(function () { if (controller) controller.abort(); }, 12000);
    fetch(endpoint, controller ? { signal: controller.signal } : undefined)
      .then(function (res) {
        if (!res.ok) throw new Error('bad status ' + res.status);
        return res.text();
      })
      .then(function (txt) { clearTimeout(timer); done(true, txt); })
      .catch(function () { clearTimeout(timer); done(false); });
  }

  function deleteQuoteItem() {
    const id = modal.quoteId;
    if (!id) return;
    confirmDialog('이 문장을 지울까요?', '내 문장 목록에서 지워요.', '지우기', function () {
      state.myQuotes = (state.myQuotes || []).filter(function (q) { return q.id !== id; });
      save(true);
      buildQueue('quote', true);
      toast('내 문장에서 지웠어요');
      closeModal();
    }, 'qModal');
  }

  /* ── 책 문장(책 밑줄) 추가·편집·삭제 (v2.5.0) ───────
     내가 읽은 책에서 밑줄 그은 문장을 책 제목·저자·쪽수와 함께 담아
     타자 연습·즐겨찾기·인쇄(필사 노트)까지 다른 문장과 똑같이 씁니다.
     · 📸 사진으로 글자 인식 — Tesseract.js(무료·브라우저 안에서만 처리)를 사진을 고를 때만 불러옵니다
     · 📋 여러 줄 한 번에 붙여넣기 · 📄 .txt 독서 노트 불러오기 — 한 줄에 한 문장씩 일괄 등록 */
  const OCR_SCRIPT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let ocrScriptPromise = null;
  let ocrBusy = false;
  let ocrRun = 0;

  /* 새로 담을 때는 줄바꿈 단위로 나눕니다 (빈 줄·두 글자 미만은 건너뛰고 같은 문장은 한 번만) */
  function splitBookLines(text) {
    const seen = {};
    const out = [];
    String(text || '').split(/\r?\n+/).forEach(function (line) {
      const t = line.replace(/\s+/g, ' ').trim();
      if (t.length < 2 || seen[t]) return;
      seen[t] = 1;
      out.push(t.slice(0, 220));
    });
    return out;
  }

  function showBookNote(msg, bad) {
    const el = $('bookModalNote');
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
    el.classList.toggle('bad', !!bad);
  }

  function updateBookModalCount() {
    const btn = $('bookModalSave');
    if (!btn) return;
    if (modal.bookId) { btn.textContent = '저장'; return; }
    const n = splitBookLines($('bookModalText').value).length;
    btn.textContent = n > 1 ? n + '문장 담기' : '담기';
  }

  function openBookModal(item) {
    const id = item && item.book && !item.empty && item.id ? item.id : null;
    modal.bookId = id;
    ocrRun++;
    ocrBusy = false;
    const rec = id ? (state.bookQuotes || []).find(function (q) { return q.id === id; }) : null;
    $('bookModalTitle').textContent = rec ? '책 문장 고치기' : '책 문장 추가';
    $('bookModalDesc').textContent = rec
      ? '밑줄 그은 문장과 책 제목·저자·쪽수를 다듬을 수 있어요.'
      : '책에서 밑줄 그은 문장을 적어 주세요. 사진으로 글자를 읽어 오거나, 여러 줄을 한 번에 붙여넣어도 돼요.';
    $('bookModalText').value = rec ? rec.text : '';
    $('bookModalTitleInput').value = rec ? (rec.title || '') : '';
    $('bookModalAuthor').value = rec ? (rec.author || '') : '';
    $('bookModalPage').value = rec ? (rec.page || '') : '';
    $('bookModalDelete').hidden = !rec;
    $('bookModalWarn').hidden = true;
    $('bookOcrBox').hidden = true;
    $('bookOcrFile').value = '';
    $('bookTxtFile').value = '';
    if ($('bookImport') && !$('bookImport').hidden) closeBookImport();
    const ocrBtn = $('bookOcrBtn');
    if (ocrBtn) ocrBtn.disabled = false;
    showBookNote('');
    updateBookModalCount();
    openDialog('bookModal');
  }

  function saveBookModal() {
    const raw = ($('bookModalText').value || '').trim();
    if (raw.length < 2) { showWarn('bookModalWarn', '두 글자 이상 적어 주세요.'); return; }
    const title = ($('bookModalTitleInput').value || '').trim().slice(0, 60);
    const author = ($('bookModalAuthor').value || '').trim().slice(0, 40);
    const page = ($('bookModalPage').value || '').trim().slice(0, 16);

    state.bookQuotes = state.bookQuotes || [];
    if (modal.bookId) {
      /* 고칠 때는 한 문장만 다듬습니다 (줄바꿈은 공백으로) */
      const one = raw.replace(/\s*\n+\s*/g, ' ').replace(/\s+/g, ' ').trim();
      if (one.length < 2) { showWarn('bookModalWarn', '두 글자 이상 적어 주세요.'); return; }
      const rec = state.bookQuotes.find(function (q) { return q.id === modal.bookId; });
      if (rec) { rec.text = one.slice(0, 220); rec.title = title; rec.author = author; rec.page = page; }
      save(true);
      setQuoteFilter('book');
      buildQueue('quote', true);
      jumpToQuote(modal.bookId);
      renderDaily();
      toast('책 문장을 고쳤어요');
      closeModal();
      return;
    }
    const list = splitBookLines(raw);
    if (!list.length) { showWarn('bookModalWarn', '두 글자 이상 적어 주세요.'); return; }
    const added = [];
    list.forEach(function (t) {
      const id = uid('bk');
      added.push(id);
      state.bookQuotes.push({ id: id, text: t, title: title, author: author, page: page });
    });
    save(true);
    setQuoteFilter('book');
    buildQueue('quote', true);
    jumpToQuote(added[0]);
    renderDaily();
    toast(list.length > 1 ? list.length + '문장을 책 문장에 담았어요' : '책 문장에 담았어요');
    closeModal();
  }

  function deleteBookItem() {
    const id = modal.bookId;
    if (!id) return;
    confirmDialog('이 책 문장을 지울까요?', '책 문장 목록에서 지워요.', '지우기', function () {
      state.bookQuotes = (state.bookQuotes || []).filter(function (q) { return q.id !== id; });
      save(true);
      buildQueue('quote', true);
      renderDaily();
      toast('책 문장에서 지웠어요');
      closeModal();
    }, 'bookModal');
  }

  /* ── 사진 OCR · .txt 불러오기 (v2.5.0) ───────────────
     Tesseract.js(무료)는 사진을 고를 때만 CDN에서 불러 씁니다. 사진은 어디에도 업로드되지 않고
     이 브라우저 안에서만 읽습니다. 오프라인·오류일 때도 앱이 멈추지 않고 직접 붙여넣도록 안내합니다. */
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (ocrScriptPromise) return ocrScriptPromise;
    ocrScriptPromise = new Promise(function (resolve, reject) {
      let settled = false;
      const script = document.createElement('script');
      script.src = OCR_SCRIPT;
      script.async = true;
      const timer = setTimeout(function () {
        if (settled) return; settled = true; ocrScriptPromise = null;
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error('timeout'));
      }, 20000);
      script.onload = function () {
        if (settled) return; settled = true; clearTimeout(timer);
        if (window.Tesseract) resolve(window.Tesseract);
        else { ocrScriptPromise = null; reject(new Error('missing')); }
      };
      script.onerror = function () {
        if (settled) return; settled = true; clearTimeout(timer); ocrScriptPromise = null;
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error('cdn'));
      };
      document.head.appendChild(script);
    });
    return ocrScriptPromise;
  }

  function ocrLabel(status) {
    const s = String(status || '');
    if (s.indexOf('loading tesseract core') === 0) return '인식 도구를 준비하고 있어요';
    if (s.indexOf('loading language') === 0) return '한글·영문 글자 데이터를 불러오고 있어요';
    if (s.indexOf('initializing') === 0) return '글자를 읽을 준비를 하고 있어요';
    if (s.indexOf('recognizing text') === 0) return '글자를 읽고 있어요';
    return '글자를 읽고 있어요';
  }

  function setOcrProgress(status, p) {
    const box = $('bookOcrBox');
    if (box) box.hidden = false;
    const statusEl = $('bookOcrStatus');
    if (statusEl) statusEl.textContent = status;
    const pct = Math.max(0, Math.min(100, Math.round((Number(p) || 0) * 100)));
    const pctEl = $('bookOcrPct');
    if (pctEl) pctEl.textContent = pct + '%';
    const fill = $('bookOcrFill');
    if (fill) fill.style.width = pct + '%';
  }

  function hideOcrProgress() { const box = $('bookOcrBox'); if (box) box.hidden = true; }

  /* OCR·파일 결과를 다듬습니다 — 줄마다 앞뒤 공백 다듬기, 빈 줄·한 글자 줄은 빼기 */
  function cleanExtractedText(text) {
    return String(text || '')
      .replace(/\r/g, '')
      .split('\n')
      .map(function (l) { return l.replace(/[ \t]+/g, ' ').trim(); })
      .filter(function (l) { return l.length >= 2; })
      .join('\n')
      .trim();
  }

  function putBookText(txt, note) {
    const ta = $('bookModalText');
    const cur = (ta.value || '').trim();
    ta.value = cur ? (cur + '\n' + txt) : txt;
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    showBookNote(note || '');
    try { ta.focus(); ta.setSelectionRange(0, 0); ta.scrollTop = 0; } catch (e) {}
  }

  /* ── 책 페이지 사진 위 형광펜 드래그 → 그 부분만 글자 뽑기 (v2.5.0) ──
     사진을 크게 띄워 문장 위를 마우스·터치로 드래그하면 따뜻한 형광펜 박스가 잡히고,
     [선택 영역 글자 뽑기]를 누르면 그 부분만 offscreen 캔버스로 잘라(크롭) OCR합니다.
     모든 처리는 이 브라우저 안에서만 이뤄지고 사진은 어디에도 올라가지 않아요. */
  let stageFile = null;
  let stageUrl = '';
  const stageBoxes = [];   /* { x, y, w, h } — 사진 크기 대비 % */

  function updateStageUi() {
    const info = $('bookStageInfo');
    const btn = $('bookStageOcr');
    const n = stageBoxes.length;
    if (btn) btn.disabled = n === 0 || ocrBusy;
    if (info) info.textContent = n
      ? n + '개 영역 선택됨 · [선택 영역 글자 뽑기]를 누르면 그 부분만 읽어요'
      : '문장 위를 드래그하면 형광펜 영역이 잡혀요';
  }

  function renderStageBoxes() {
    const layer = $('bookStageBoxes');
    if (!layer) return;
    layer.innerHTML = '';
    stageBoxes.forEach(function (b) {
      const el = document.createElement('div');
      el.className = 'hl-box';
      el.style.left = b.x + '%';
      el.style.top = b.y + '%';
      el.style.width = b.w + '%';
      el.style.height = b.h + '%';
      layer.appendChild(el);
    });
    updateStageUi();
  }

  function closeBookStage() {
    const st = $('bookStage');
    if (st) st.hidden = true;
    stageBoxes.length = 0;
    const layer = $('bookStageBoxes');
    if (layer) layer.innerHTML = '';
    if (stageUrl) { try { URL.revokeObjectURL(stageUrl); } catch (e) {} }
    stageUrl = '';
    stageFile = null;
    updateStageUi();
  }

  function openBookStage(file) {
    if (!file) return;
    if (!/^image\//i.test(file.type || '') && !/\.(png|jpe?g|bmp|webp|gif)$/i.test(file.name || '')) {
      showBookNote('사진 파일(.png · .jpg 등)을 골라 주세요.', true);
      return;
    }
    if (stageUrl) { try { URL.revokeObjectURL(stageUrl); } catch (e) {} }
    stageFile = file;
    stageUrl = URL.createObjectURL(file);
    stageBoxes.length = 0;
    $('bookStageImg').src = stageUrl;
    $('bookStage').hidden = false;
    renderStageBoxes();
    showBookNote('사진 위에서 밑줄 그은 문장을 드래그해 형광펜으로 칠해 보세요. 여러 곳을 고를 수 있어요.');
  }

  /* 고른 형광펜 영역을 원본 사진 좌표로 잘라냄 (글자 끝이 잘리지 않게 살짝 여유를 두고, 작은 글씨는 키워서 인식률을 높입니다) */
  function cropStageBoxes() {
    const img = $('bookStageImg');
    const nw = img && img.naturalWidth ? img.naturalWidth : 0;
    const nh = img && img.naturalHeight ? img.naturalHeight : 0;
    if (!nw || !nh || !stageBoxes.length) return [];
    const list = stageBoxes.slice().sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    const out = [];
    list.forEach(function (b) {
      const padX = 1.0, padY = 0.8;
      const x0 = Math.max(0, (b.x - padX) / 100 * nw);
      const y0 = Math.max(0, (b.y - padY) / 100 * nh);
      const x1 = Math.min(nw, (b.x + b.w + padX) / 100 * nw);
      const y1 = Math.min(nh, (b.y + b.h + padY) / 100 * nh);
      const sw = Math.max(8, x1 - x0);
      const sh = Math.max(8, y1 - y0);
      const scale = sh < 64 ? Math.min(3, Math.ceil(64 / sh)) : 1;
      const cv = document.createElement('canvas');
      cv.width = Math.round(sw * scale);
      cv.height = Math.round(sh * scale);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, x0, y0, sw, sh, 0, 0, cv.width, cv.height);
      out.push(cv.toDataURL('image/png'));
    });
    return out;
  }

  /* 여러 이미지(사진 파일·잘라낸 캔버스)를 한 worker로 차례로 읽어 글자 배열을 돌려줍니다 */
  function ocrSources(sources, opts) {
    opts = opts || {};
    if (!sources || !sources.length || ocrBusy) return Promise.resolve(null);
    ocrBusy = true;
    const token = ++ocrRun;
    const btn = $('bookOcrBtn');
    if (btn) btn.disabled = true;
    if ($('bookStageOcr')) $('bookStageOcr').disabled = true;
    showBookNote('');
    setOcrProgress('사진을 준비하고 있어요', 0.02);
    let worker = null;
    let idx = 0;
    const total = sources.length;
    const suffix = opts.suffix || '';
    const fail = function () {
      ocrBusy = false;
      if (btn) btn.disabled = false;
      hideOcrProgress();
      updateStageUi();
      if (token !== ocrRun) return;
      showBookNote('사진을 읽지 못했어요. 오프라인 상태이거나 글자가 흐리면 아래에 직접 복사해 붙여넣어 주세요.', true);
    };
    return loadTesseract().then(function (T) {
      return T.createWorker('kor+eng', 1, {
        logger: function (m) {
          if (!m || token !== ocrRun) return;
          const s = String(m.status || '');
          const pr = Math.max(0, Math.min(1, Number(m.progress) || 0));
          let p = 0.05;
          if (s.indexOf('loading tesseract core') === 0) p = 0.02 + pr * 0.08;
          else if (s.indexOf('loading language') === 0) p = 0.10 + pr * 0.25;
          else if (s.indexOf('initializing') === 0) p = 0.35 + pr * 0.05;
          else if (s.indexOf('recognizing text') === 0) p = 0.40 + ((idx + pr) / total) * 0.58;
          const multi = total > 1 ? ' (' + (idx + 1) + '/' + total + ')' : '';
          setOcrProgress(ocrLabel(s) + multi + suffix, p);
        }
      });
    }).then(function (w) {
      worker = w;
      const out = [];
      let chain = Promise.resolve();
      sources.forEach(function (src, i) {
        chain = chain.then(function () {
          if (token !== ocrRun) return null;
          idx = i;
          return w.recognize(src);
        }).then(function (res) {
          out.push(res && res.data ? res.data.text : '');
        });
      });
      return chain.then(function () { return out; });
    }).then(function (out) {
      ocrBusy = false;
      if (btn) btn.disabled = false;
      hideOcrProgress();
      updateStageUi();
      try { if (worker) worker.terminate(); } catch (e) {}
      if (token !== ocrRun) return null;
      return out;
    }).catch(function () {
      try { if (worker) worker.terminate(); } catch (e) {}
      fail();
      return null;
    });
  }

  function appendOcrText(texts, label, extra) {
    const joined = texts.map(cleanExtractedText).filter(Boolean).join('\n');
    if (!joined) {
      showBookNote('사진에서 문장을 찾지 못했어요. 글자가 또렷한 사진으로 다시 해 보거나 아래에 직접 적어 주세요.', true);
      return false;
    }
    putBookText(joined, label + ' ' + joined.split('\n').length + '줄을 읽었어요.' + (extra || ' 틀린 글자가 있으면 아래에서 살짝 다듬어 주세요.'));
    return true;
  }

  /* 선택 영역만 글자 뽑기 */
  function runStageSelectionOcr() {
    if (ocrBusy) return;
    if (!stageBoxes.length) { showBookNote('먼저 사진 위에서 문장 부분을 드래그해 주세요.', true); return; }
    const crops = cropStageBoxes();
    if (!crops.length) { showBookNote('선택 영역을 읽지 못했어요. 사진을 다시 골라 주세요.', true); return; }
    ocrSources(crops, { suffix: ' · 선택 영역' }).then(function (out) {
      if (!out) return;
      if (appendOcrText(out, '선택한 영역에서', ' 필요하면 사진에서 다른 문장을 또 드래그해 이어 붙이고, 틀린 글자는 아래에서 다듬어 주세요.')) {
        /* 읽어 낸 영역은 비워 두어 다음에 드래그하는 부분만 새로 읽게 해요 */
        stageBoxes.length = 0;
        renderStageBoxes();
      }
    });
  }

  /* 사진 전체 글자 뽑기 */
  function runStageAllOcr() {
    if (ocrBusy || !stageFile) return;
    ocrSources([stageFile], { suffix: ' · 사진 전체' }).then(function (out) {
      if (out) appendOcrText(out, '사진 전체에서');
    });
  }

  /* .txt 파일 읽기 — UTF-8 우선, 안 되면 윈도우 메모장의 EUC-KR(CP949)로 읽습니다 */
  function readTextSmart(file) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('read')); };
      reader.onload = function () {
        try {
          const buf = reader.result;
          let txt = '';
          try {
            txt = new TextDecoder('utf-8', { fatal: true }).decode(buf);
          } catch (e) {
            try { txt = new TextDecoder('euc-kr').decode(buf); } catch (e2) { txt = new TextDecoder('utf-8').decode(buf); }
          }
          resolve(txt);
        } catch (err) { reject(err); }
      };
      reader.readAsArrayBuffer(file);
    });
  }

  function runBookTxt(file) {
    if (!file) return;
    readTextSmart(file).then(function (txt) {
      const clean = cleanExtractedText(txt);
      if (!clean) {
        showBookNote('파일에서 문장을 찾지 못했어요. 한 줄에 한 문장씩 적힌 .txt 파일을 골라 주세요.', true);
        return;
      }
      putBookText(clean, '파일에서 ' + clean.split('\n').length + '줄을 불러왔어요. 아래에서 다듬은 뒤 담아 주세요.');
    }).catch(function () {
      showBookNote('파일을 읽지 못했어요. 메모장에서 글자를 복사해 아래에 붙여넣어 주세요.', true);
    });
  }

  /* ── 가져오기 미리보기 (v2.5.0) ────────────────────
     .csv · .md · .pdf에서 찾은 문장을 줄마다 체크·편집한 뒤 한 번에 담습니다. */
  let bookImportItems = [];

  function bookImportCheckedCount() {
    return bookImportItems.filter(function (it) { return it.checked && String(it.text || '').trim().length >= 2; }).length;
  }

  function refreshBookImportUi() {
    const c = bookImportCheckedCount();
    const cnt = $('bookImportCount');
    if (cnt) cnt.textContent = '선택 ' + c + ' / ' + bookImportItems.length + '문장';
    const btn = $('bookImportSave');
    if (btn) {
      btn.disabled = c === 0;
      btn.textContent = c ? '선택한 ' + c + '문장 담기' : '문장을 골라 주세요';
    }
  }

  function renderBookImport() {
    const list = $('bookImportList');
    if (!list) return;
    list.innerHTML = '';
    bookImportItems.forEach(function (it, i) {
      const row = document.createElement('div');
      row.className = 'bi-row';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'bi-check';
      check.checked = !!it.checked;
      check.setAttribute('aria-label', '이 문장 담기');
      const main = document.createElement('div');
      main.className = 'bi-main';
      const ta = document.createElement('textarea');
      ta.className = 'bi-text';
      ta.rows = 1;
      ta.value = it.text;
      ta.setAttribute('aria-label', '문장');
      const grow = function () { ta.style.height = 'auto'; ta.style.height = Math.max(24, ta.scrollHeight) + 'px'; };
      check.addEventListener('change', function () { it.checked = check.checked; refreshBookImportUi(); });
      ta.addEventListener('input', function () { it.text = ta.value; grow(); refreshBookImportUi(); });
      const fields = document.createElement('div');
      fields.className = 'bi-fields';
      [['title', '책 제목', 'bi-title'], ['author', '저자', 'bi-author'], ['page', '쪽수', 'bi-page']].forEach(function (f) {
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = f[2];
        inp.placeholder = f[1];
        inp.value = it[f[0]] || '';
        inp.setAttribute('aria-label', f[1]);
        inp.addEventListener('input', function () { it[f[0]] = inp.value; });
        fields.appendChild(inp);
      });
      main.appendChild(ta);
      main.appendChild(fields);
      row.appendChild(check);
      row.appendChild(main);
      list.appendChild(row);
      setTimeout(grow, 0);
    });
    refreshBookImportUi();
  }

  function openBookImport(items, title, note) {
    bookImportItems = items;
    $('bookImportTitle').textContent = title;
    const noteEl = $('bookImportNote');
    noteEl.textContent = note || '';
    noteEl.classList.remove('bad');
    $('bookModalText').hidden = true;
    $('bookModalTitleInput').parentElement.hidden = true;
    $('bookModalActions').hidden = true;
    $('bookModalWarn').hidden = true;
    $('bookImport').hidden = false;
    renderBookImport();
    showBookNote('');
  }

  function closeBookImport() {
    bookImportItems = [];
    const box = $('bookImport');
    if (box) box.hidden = true;
    $('bookModalText').hidden = false;
    $('bookModalTitleInput').parentElement.hidden = false;
    $('bookModalActions').hidden = false;
    updateBookModalCount();
  }

  function saveBookImport() {
    const picked = bookImportItems.filter(function (it) { return it.checked && String(it.text || '').trim().length >= 2; });
    if (!picked.length) {
      const note = $('bookImportNote');
      if (note) { note.textContent = '담을 문장이 없어요. 문장을 하나 이상 체크해 주세요.'; note.classList.add('bad'); }
      return;
    }
    state.bookQuotes = state.bookQuotes || [];
    const added = [];
    picked.forEach(function (it) {
      const id = uid('bk');
      added.push(id);
      state.bookQuotes.push({
        id: id,
        text: String(it.text).replace(/\s+/g, ' ').trim().slice(0, 220),
        title: String(it.title || '').trim().slice(0, 60),
        author: String(it.author || '').trim().slice(0, 40),
        page: String(it.page || '').trim().slice(0, 16)
      });
    });
    save(true);
    setQuoteFilter('book');
    buildQueue('quote', true);
    jumpToQuote(added[0]);
    renderDaily();
    toast(picked.length + '문장을 책 문장에 담았어요');
    closeModal();
  }

  /* ── .csv (노션 독서 기록장 내보내기) ──────────────
     따옴표·내부 쉼표·줄바꿈 안전 처리 + BOM 제거, 한글/영문 컬럼명 자동 매핑 */
  function parseCSV(text) {
    const s = String(text || '').replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], cell = '', inQ = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (inQ) {
        if (c === '"') {
          if (s[i + 1] === '"') { cell += '"'; i++; }
          else inQ = false;
        } else cell += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (c === '\r') { /* skip */ }
      else cell += c;
    }
    if (cell.length || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (x) { return String(x).trim() !== ''; }); });
  }

  const CSV_COLS = {
    text: ['문장', '밑줄', '인용', '구절', '발췌', '메모', '내용', '인용문', '밑줄친문장', '밑줄 그은 문장', 'quote', 'quotes', 'text', 'sentence', 'sentences', 'highlight', 'highlights', 'excerpt', 'excerpts', 'content', 'note', 'notes'],
    title: ['책제목', '책 제목', '책', '도서명', '도서', '책이름', '제목', 'booktitle', 'book title', 'book', 'title', 'name', '이름'],
    author: ['저자', '작가', '글쓴이', '지은이', 'author', 'writer'],
    page: ['쪽수', '쪽 번호', '쪽', '페이지', 'page', 'pages']
  };

  function normColName(s) {
    return String(s || '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s_\-\[\]()（）*`]/g, '');
  }

  function pickCsvColumn(headers, candidates) {
    const norm = headers.map(normColName);
    const nc = candidates.map(normColName);
    for (let i = 0; i < nc.length; i++) {
      const k = norm.indexOf(nc[i]);
      if (k >= 0) return k;
    }
    for (let i = 0; i < nc.length; i++) {
      if (nc[i].length < 2) continue;
      for (let j = 0; j < norm.length; j++) {
        if (norm[j] && (norm[j].indexOf(nc[i]) >= 0 || nc[i].indexOf(norm[j]) >= 0)) return j;
      }
    }
    return -1;
  }

  function parseBookCsv(text) {
    const rows = parseCSV(text);
    if (!rows.length) return { items: [], note: 'CSV가 비어 있어요.' };
    let headers = rows[0].map(function (h) { return String(h || '').trim(); });
    let body = rows.slice(1);
    let colText = pickCsvColumn(headers, CSV_COLS.text);
    let colTitle = pickCsvColumn(headers, CSV_COLS.title);
    let colAuthor = pickCsvColumn(headers, CSV_COLS.author);
    let colPage = pickCsvColumn(headers, CSV_COLS.page);

    /* 머리글 없이 한 컬럼짜리 목록이면: 첫 줄이 컬럼 이름(문장·Quote 등)과 똑같지 않으면 모든 줄을 문장으로 읽습니다 */
    if (rows[0].length === 1) {
      const hNorm = normColName(rows[0][0]);
      const exact = CSV_COLS.text.concat(CSV_COLS.title, CSV_COLS.author, CSV_COLS.page).map(normColName).indexOf(hNorm) >= 0;
      if (!exact) {
        headers = ['문장'];
        body = rows;
        colText = 0; colTitle = -1; colAuthor = -1; colPage = -1;
      }
    }
    /* 문장 컬럼을 못 찾으면 가장 글이 긴 컬럼을 문장으로 */
    let guessed = '';
    if (colText < 0 && body.length) {
      let best = -1, bestAvg = 0;
      for (let c = 0; c < headers.length; c++) {
        if (c === colTitle || c === colAuthor || c === colPage) continue;
        let sum = 0, n = 0;
        body.slice(0, 40).forEach(function (r) {
          const v = String(r[c] || '').trim();
          if (/^https?:\/\//i.test(v)) return;
          sum += v.length; n++;
        });
        const avg = n ? sum / n : 0;
        if (avg > bestAvg) { bestAvg = avg; best = c; }
      }
      if (best >= 0 && bestAvg >= 6) { colText = best; guessed = headers[best] || ''; }
    }
    /* 책 제목 컬럼이 없으면 노션 페이지 제목 컬럼(이름·Name)을 책 제목으로 */
    if (colTitle < 0) {
      for (let c = 0; c < headers.length; c++) {
        const h = normColName(headers[c]);
        if (h === '이름' || h === 'name') { colTitle = c; break; }
      }
      if (colTitle === colText) colTitle = -1;
    }
    if (colText < 0) return { items: [], note: 'CSV에서 문장 컬럼을 찾지 못했어요. 문장이 들어 있는 컬럼 이름을 ‘문장’이나 ‘밑줄’로 바꿔 보세요.' };
    const items = [];
    const seen = {};
    body.forEach(function (r) {
      const t = String(r[colText] || '').replace(/\s+/g, ' ').trim();
      if (t.length < 2 || seen[t]) return;
      seen[t] = 1;
      items.push({
        text: t.slice(0, 220),
        title: colTitle >= 0 ? String(r[colTitle] || '').trim().slice(0, 60) : '',
        author: colAuthor >= 0 ? String(r[colAuthor] || '').trim().slice(0, 40) : '',
        page: colPage >= 0 ? String(r[colPage] || '').trim().slice(0, 16) : '',
        checked: true
      });
    });
    const mapped = ['문장 ← ‘' + (headers[colText] || '') + '’'];
    if (colTitle >= 0) mapped.push('책 제목 ← ‘' + (headers[colTitle] || '') + '’');
    if (colAuthor >= 0) mapped.push('저자 ← ‘' + (headers[colAuthor] || '') + '’');
    if (colPage >= 0) mapped.push('쪽수 ← ‘' + (headers[colPage] || '') + '’');
    const note = '컬럼 자동 매핑: ' + mapped.join(' · ') +
      (guessed ? ' — 문장 컬럼을 못 찾아 가장 긴 컬럼을 골랐어요.' : '.') +
      ' 틀린 부분은 아래에서 고치고, 필요 없는 줄은 체크를 풀어 주세요.';
    return { items: items, note: note };
  }

  function runBookCsv(file) {
    readTextSmart(file).then(function (txt) {
      const res = parseBookCsv(txt);
      if (!res.items.length) { showBookNote(res.note || 'CSV에서 문장을 찾지 못했어요.', true); return; }
      openBookImport(res.items, '📋 .csv(노션)에서 ' + res.items.length + '문장을 찾았어요', res.note);
    }).catch(function () {
      showBookNote('CSV 파일을 읽지 못했어요. 메모장에서 글자를 복사해 아래에 붙여넣어 주세요.', true);
    });
  }

  /* ── .md (노션 마크다운 내보내기) ───────────────────
     # 제목 → 책 제목 후보, > 인용구와 - 불릿을 먼저 추출(없으면 의미 있는 문단), 메타데이터 줄은 걸러냅니다 */
  function parseNotionMd(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').replace(/\r/g, '').split('\n');
    let title = '', author = '', page = '';
    const quotes = [], bullets = [], paras = [];
    const metaRe = /^(작성일|생성일|수정일|마지막\s*편집일|날짜|상태|태그|분류|기분|평점|별점|속성|created|created\s*time|updated|status|tags?|date|rating|mood|url)\s*[:：]/i;
    const titleKeyRe = /^(책|책\s*제목|도서|도서명|book|title)\s*[:：]\s*(.+)$/i;
    const authorKeyRe = /^(저자|작가|글쓴이|지은이|author)\s*[:：]\s*(.+)$/i;
    const pageKeyRe = /^(쪽수|쪽|페이지|page|pages?)\s*[:：]\s*(.+)$/i;
    const cleanMd = function (s) {
      return String(s || '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
    };
    lines.forEach(function (raw) {
      const t = raw.replace(/\s+$/, '').trim();
      if (!t) return;
      const h = t.match(/^(#{1,6})\s+(.+)$/);
      if (h) {
        if (!title && h[1].length <= 2) title = cleanMd(h[2]);
        return;
      }
      if (metaRe.test(t)) return;
      let m = t.match(titleKeyRe);
      if (m) { title = title || cleanMd(m[2]); return; }
      m = t.match(authorKeyRe);
      if (m) { author = author || cleanMd(m[2]); return; }
      m = t.match(pageKeyRe);
      if (m) { page = page || cleanMd(m[2]); return; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) return;
      if (/^!\[/.test(t) || /^\|.*\|$/.test(t)) return;
      if (/^>\s?/.test(t)) {
        const q = cleanMd(t.replace(/^>\s?/, ''));
        if (q.length >= 2 && !metaRe.test(q)) quotes.push(q);
        return;
      }
      m = t.match(/^[-*+]\s+(?:\[[ xX]\]\s+)?(.+)$/);
      if (m) { const q = cleanMd(m[1]); if (q.length >= 2) bullets.push(q); return; }
      m = t.match(/^\d+[.)]\s+(.+)$/);
      if (m) { const q = cleanMd(m[1]); if (q.length >= 2) bullets.push(q); return; }
      if (/^\[[^\]]+\]\([^)]+\)$/.test(t) || /^https?:\/\//i.test(t)) return;
      paras.push(cleanMd(t));
    });
    let list = quotes.length ? quotes : (bullets.length ? bullets : paras.filter(function (p) { return p.length >= 8; }));
    const seen = {};
    list = list.map(function (s) { return s.replace(/\s+/g, ' ').trim(); }).filter(function (s) { return s.length >= 2; })
      .filter(function (s) { if (seen[s]) return false; seen[s] = 1; return true; });
    return { title: title, author: author, page: page, list: list, kind: quotes.length ? '인용구' : (bullets.length ? '불릿' : '문단') };
  }

  function runBookMd(file) {
    readTextSmart(file).then(function (txt) {
      const res = parseNotionMd(txt);
      if (!res.list.length) {
        showBookNote('Markdown에서 문장을 찾지 못했어요. 인용구(> ...)나 불릿(- ...)으로 적힌 파일을 골라 주세요.', true);
        return;
      }
      const items = res.list.map(function (t) {
        return {
          text: t.slice(0, 220), title: res.title, author: res.author,
          page: res.list.length === 1 ? res.page : '', checked: true
        };
      });
      const note = 'Markdown ' + res.kind + ' ' + items.length + '개를 찾았어요.' +
        (res.title ? ' 기본 책 제목: ' + res.title + '.' : ' 제목(# 제목)을 찾지 못했어요 — 아래에서 입력할 수 있어요.') +
        ' 필요 없는 줄은 체크를 풀고, 틀린 글자는 아래에서 고쳐 주세요.';
      openBookImport(items, '📝 .md(노션)에서 ' + items.length + '문장을 찾았어요', note);
    }).catch(function () {
      showBookNote('Markdown 파일을 읽지 못했어요. 메모장에서 글자를 복사해 아래에 붙여넣어 주세요.', true);
    });
  }

  /* ── .pdf (PDF.js를 파일을 고를 때만 CDN에서 불러 지연 로드) ─────
     쪽별로 글자를 뽑아 의미 있는 문장 단위로 나누고 p.N 후보를 붙입니다.
     글자가 없는 스캔본이면 1쪽을 캔버스에 그려 사진처럼 띄워 드래그 OCR로 이어 줍니다. */
  const PDFJS_SCRIPT = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  let pdfjsPromise = null;

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (pdfjsPromise) return pdfjsPromise;
    pdfjsPromise = new Promise(function (resolve, reject) {
      let settled = false;
      const script = document.createElement('script');
      script.src = PDFJS_SCRIPT;
      script.async = true;
      const timer = setTimeout(function () {
        if (settled) return; settled = true; pdfjsPromise = null;
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error('timeout'));
      }, 25000);
      script.onload = function () {
        if (settled) return; settled = true; clearTimeout(timer);
        if (window.pdfjsLib) {
          try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; } catch (e) {}
          resolve(window.pdfjsLib);
        } else { pdfjsPromise = null; reject(new Error('missing')); }
      };
      script.onerror = function () {
        if (settled) return; settled = true; clearTimeout(timer); pdfjsPromise = null;
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error('cdn'));
      };
      document.head.appendChild(script);
    });
    return pdfjsPromise;
  }

  /* pdf.js 텍스트 아이템(같은 줄 = 비슷한 y좌표)을 줄 단위로 이어 붙입니다 */
  function pdfTextToLines(tc) {
    const items = (tc && tc.items) ? tc.items.filter(function (it) { return it && it.str && String(it.str).length; }) : [];
    const lines = [];
    items.forEach(function (it) {
      const y = it.transform ? it.transform[5] : 0;
      const x = it.transform ? it.transform[4] : 0;
      const h = Math.abs((it.transform && it.transform[3]) || it.height || 10);
      let line = null;
      for (let i = 0; i < lines.length; i++) {
        if (Math.abs(lines[i].y - y) <= Math.max(2, h * 0.4)) { line = lines[i]; break; }
      }
      if (!line) { line = { y: y, items: [] }; lines.push(line); }
      line.items.push({ x: x, w: it.width || 0, h: h, str: String(it.str) });
    });
    lines.sort(function (a, b) { return b.y - a.y; });
    return lines.map(function (line) {
      line.items.sort(function (a, b) { return a.x - b.x; });
      let text = '', lastEnd = null;
      line.items.forEach(function (it) {
        if (lastEnd !== null && it.x - lastEnd > Math.max(1, it.h * 0.22) && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
        text += it.str;
        lastEnd = it.x + it.w;
      });
      return text.replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
  }

  /* 한 쪽 글자 → 문장들 (쪽 번호·아주 짧은 머리글은 걸러냄) */
  function pdfPageSentences(lines) {
    const kept = lines.filter(function (l) {
      if (/^\d{1,4}$/.test(l)) return false;
      if (/^[-–—·•\s]+$/.test(l)) return false;
      return l.length >= 2;
    });
    const flat = kept.join(' ').replace(/\s+/g, ' ').trim();
    if (!flat) return [];
    const parts = flat.match(/[^.!?。？！]+[.!?。？！]*[”’"')\]]*/g) || [flat];
    return parts.map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 8; });
  }

  function runBookPdf(file) {
    if (!file) return;
    if (ocrBusy) return;
    ocrBusy = true;
    const token = ++ocrRun;
    const btn = $('bookOcrBtn');
    if (btn) btn.disabled = true;
    showBookNote('');
    setOcrProgress('PDF를 읽을 준비를 하고 있어요', 0.02);
    let pdfDoc = null;
    const cleanup = function () {
      ocrBusy = false;
      if (btn) btn.disabled = false;
      hideOcrProgress();
      updateStageUi();
    };
    const fail = function (msg) {
      cleanup();
      if (token !== ocrRun) return;
      showBookNote(msg || 'PDF를 읽지 못했어요. 암호가 걸렸거나 손상된 파일이면 다른 PDF로 해 보거나, 사진으로 저장해 드래그 인식을 써 보세요.', true);
    };
    loadPdfJs().then(function (pdfjsLib) {
      return file.arrayBuffer().then(function (buf) {
        return pdfjsLib.getDocument({ data: buf }).promise;
      });
    }).then(function (doc) {
      pdfDoc = doc;
      if (token !== ocrRun) return null;
      let title = '', author = '';
      return doc.getMetadata().then(function (meta) {
        const info = (meta && meta.info) || {};
        title = String(info.Title || '').trim();
        author = String(info.Author || '').trim();
        if (/\.pdf$/i.test(title) || title.length > 60 || !title) title = '';
        if (author.length > 40) author = '';
      }, function () {}).then(function () {
        const items = [];
        const maxPages = Math.min(doc.numPages, 300);
        let chain = Promise.resolve();
        for (let p = 1; p <= maxPages; p++) {
          (function (pn) {
            chain = chain.then(function () {
              if (token !== ocrRun) return null;
              setOcrProgress('PDF ' + pn + ' / ' + doc.numPages + '쪽에서 글자를 뽑고 있어요', 0.05 + (pn / maxPages) * 0.9);
              return doc.getPage(pn).then(function (page) {
                return page.getTextContent();
              }).then(function (tc) {
                pdfPageSentences(pdfTextToLines(tc)).forEach(function (s) {
                  if (items.length >= 400) return;
                  items.push({ text: s.slice(0, 220), title: title, author: author, page: 'p.' + pn, checked: true });
                });
              }).catch(function () {});
            });
          })(p);
        }
        return chain.then(function () { return { items: items, pages: doc.numPages, maxPages: maxPages, title: title, author: author }; });
      });
    }).then(function (res) {
      if (!res) { cleanup(); return null; }
      if (token !== ocrRun) { cleanup(); return null; }
      if (!res.items.length) {
        /* 글자가 없는 스캔본 PDF → 1쪽을 캔버스에 그려 형광펜 드래그 OCR로 연결 */
        return pdfDoc.getPage(1).then(function (page) {
          const vp = page.getViewport({ scale: 2 });
          const cv = document.createElement('canvas');
          cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
          return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () {
            return new Promise(function (resolve) { cv.toBlob(function (blob) { resolve(blob); }, 'image/png'); });
          });
        }).then(function (blob) {
          cleanup();
          if (token !== ocrRun) return;
          if (!blob) throw new Error('render');
          const f = new File([blob], 'pdf-1page.png', { type: 'image/png' });
          openBookStage(f);
          showBookNote('이 PDF는 글자가 들어 있지 않은 스캔본 같아요. 1쪽을 사진처럼 띄웠어요 — 문장 위를 드래그해 [선택 영역 글자 뽑기]로 읽어 보세요.', false);
        });
      }
      cleanup();
      const note = 'PDF ' + res.pages + '쪽에서 ' + res.items.length + '문장을 찾았어요.' +
        ' 쪽수(p.N)를 자동으로 붙였어요 — 틀린 글자나 필요 없는 줄은 아래에서 다듬고 체크를 풀어 주세요.' +
        (res.pages > res.maxPages ? ' (앞 ' + res.maxPages + '쪽까지 읽었어요)' : '') +
        (res.items.length >= 400 ? ' (앞 400문장까지 담았어요)' : '');
      openBookImport(res.items, '📑 PDF에서 ' + res.items.length + '문장을 찾았어요', note);
      return null;
    }).catch(function () { fail(); });
  }

  function handleBookFile(file) {
    if (!file) return;
    const name = String(file.name || '').toLowerCase();
    if (/^image\//i.test(file.type || '') || /\.(png|jpe?g|bmp|webp|gif)$/i.test(name)) openBookStage(file);
    else if (/\.csv$/i.test(name) || /^text\/csv/i.test(file.type || '')) runBookCsv(file);
    else if (/\.(md|markdown)$/i.test(name) || /^text\/markdown/i.test(file.type || '')) runBookMd(file);
    else if (/\.pdf$/i.test(name) || /^application\/pdf/i.test(file.type || '')) runBookPdf(file);
    else if (/\.txt$/i.test(name) || /^text\/plain/i.test(file.type || '')) runBookTxt(file);
    else showBookNote('사진(.png · .jpg)이나 .txt · .csv · .md · .pdf 파일을 놓아 주세요.', true);
  }

  /* ── 내 용어 일괄 붙여넣기 ───────────────────────── */
  const BULLET = /^([-•·*]|\d+[.)])\s*/;

  function parsePaste(text) {
    return String(text || '').split(/[\n,、]/).map(function (w) {
      return w.replace(BULLET, '').trim();
    }).filter(function (w) { return w.length >= 1 && w.length <= 14 && w.indexOf(' ') < 0; });
  }

  function openPasteModal() {
    $('pasteText').value = '';
    $('pasteWarn').hidden = true;
    updatePasteCount();
    openDialog('pasteModal');
  }

  function updatePasteCount() {
    const n = parsePaste($('pasteText').value).length;
    $('pasteCount').textContent = n + '개';
    $('pasteSave').textContent = n ? n + '개 추가' : '추가';
  }

  function savePasteModal() {
    const list = parsePaste($('pasteText').value || '');
    if (!list.length) { showWarn('pasteWarn', '넣을 용어가 없어요. 줄바꿈이나 쉼표로 구분해 주세요.'); return; }
    const have = {};
    state.words.forEach(function (w) { have[w] = 1; });
    let added = 0;
    list.forEach(function (w) { if (!have[w]) { have[w] = 1; state.words.push(w); added++; } });
    save(true);
    refreshManage();
    refreshRainIntro();
    toast(added ? added + '개 용어를 담았어요' : '이미 있는 용어예요');
    closeModal();
  }

  /* ── 내 용어 관리 시트 ───────────────────────────── */
  function openManage() {
    refreshManage();
    $('sheet').hidden = true;
    $('manage').hidden = false;
    $('sheetScrim').hidden = false;
  }

  function refreshManage() {
    const words = $('wordList');
    words.innerHTML = '';
    $('wordTotal').textContent = state.words.length + '개';
    const topCount = $('setWordCount');
    if (topCount) topCount.textContent = state.words.length + '개';
    if (!state.words.length) {
      const p = document.createElement('p');
      p.className = 'row-empty';
      p.textContent = '아직 용어가 없어요. 내 단어를 붙여넣어 보세요.';
      words.appendChild(p);
    }
    state.words.forEach(function (w, i) {
      const chip = document.createElement('span');
      chip.className = 'wchip';
      const t = document.createElement('span');
      t.textContent = w;
      const x = document.createElement('button');
      x.className = 'wchip-x';
      x.setAttribute('aria-label', w + ' 지우기');
      x.textContent = '×';
      x.onclick = function () {
        state.words.splice(i, 1);
        save(true);
        refreshManage();
        refreshRainIntro();
      };
      chip.appendChild(t); chip.appendChild(x);
      words.appendChild(chip);
    });
  }

  /* ── 데이터 내보내기·가져오기 ────────────────────── */
  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'warmtype-' + dayKey() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); if (a.parentNode) a.parentNode.removeChild(a); }, 600);
    toast('파일로 내보냈어요');
  }

  function importData(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      let raw = null;
      try { raw = JSON.parse(String(reader.result)); } catch (e) { raw = null; }
      if (!raw || typeof raw !== 'object' || !raw.stats) {
        toast('이 파일은 온기 타자 백업 파일이 아니에요');
        return;
      }
      confirmDialog('가져온 데이터로 바꿀까요?',
        '지금 내 용어·내 문장·기록이 파일 내용으로 바뀌어요.', '가져오기', function () {
          const next = normalize(raw);
          Object.keys(state).forEach(function (k) { delete state[k]; });
          Object.assign(state, next);
          save(true);
          applyTheme(state.settings.theme);
          applyFont(state.settings.font || 'm');
          applySound(state.settings.sound !== false);
          applyOpacity(state.settings.opacity || 100);
          $('rainSet').querySelectorAll('button').forEach(function (b) {
            b.classList.toggle('on', b.dataset.set === state.rainSet);
          });
          buildQueue('quote', true);
          refreshManage();
          refreshRainIntro();
          renderDaily();
          updateStreakUI();
          applyGoal(state.settings.goalCpm || 0);
          $('payRate').value = String(payPerChar());
          updateEarnUI();
          renderStats();
          updateChrome();
          toast('데이터를 가져왔어요');
          closeModal();
        });
    };
    reader.readAsText(file);
  }

  /* ── 토스트 ──────────────────────────────────────── */
  let toastTimer = 0;
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    requestAnimationFrame(function () { t.classList.add('on'); });
    toastTimer = setTimeout(function () {
      t.classList.remove('on');
      setTimeout(function () { t.hidden = true; }, 220);
    }, 1900);
  }

  /* ── 필터 · 선택 UI ──────────────────────────────── */
  const ui = { quoteFilter: 'all' };

  function syncSeg(box, attr, value) {
    box.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset[attr] === value);
    });
  }

  /* 문장 고르기 카테고리를 바꿉니다 — '책 문장'일 때만 ＋ 책 문장 버튼을 보여 줘요 (v2.5.0) */
  function setQuoteFilter(filter) {
    ui.quoteFilter = filter || 'all';
    syncSeg($('qFilter'), 'filter', ui.quoteFilter);
    const addBook = $('qAddBook');
    if (addBook) addBook.hidden = ui.quoteFilter !== 'book';
  }

  /* ── 인쇄 / 따라쓰기 필사 노트 (v2.5.0) ────────────────
     지금 고른 카테고리의 문장을 A4 필사 노트로 만들어 인쇄·PDF 저장합니다.
     · 흐린 글씨 따라쓰기 — 원문을 연한 회색 가이드로 두고 그 위에 펜으로 따라 쓰기
     · 보고 아래에 쓰기 — 원문은 또렷하게 위에, 아래에 손글씨용 빈 줄 1~2줄
     · 둘 다 — 따라쓰기 줄 + 빈 줄 한 줄
     화면 미리보기(#printPreview)와 실제 인쇄지(#printSheet)에 같은 내용을 그립니다. */
  const PRINT_CATS = [
    { key: 'all', label: '전체' },
    { key: 'warm', label: '힐링 문장' },
    { key: 'quote', label: '명언' },
    { key: 'mine', label: '내 문장' },
    { key: 'book', label: '책 문장' },
    { key: 'fav', label: '즐겨찾기' }
  ];
  const PRINT_MODES = { trace: '흐린 글씨 따라쓰기', copy: '보고 아래에 쓰기', both: '둘 다 (따라쓰기 + 빈 줄)' };
  const PRINT_COUNTS = { '10': 10, '20': 20, '30': 30, all: 0 };
  const printState = { cat: 'all', mode: 'trace', count: '20', size: 'm', shuffle: false, book: 'all' };

  function printCatLabel(key) {
    for (let i = 0; i < PRINT_CATS.length; i++) if (PRINT_CATS[i].key === key) return PRINT_CATS[i].label;
    return '전체';
  }

  function printDateLabel(d) {
    const t = d || new Date();
    const w = ['일', '월', '화', '수', '목', '금', '토'][t.getDay()];
    return t.getFullYear() + '년 ' + (t.getMonth() + 1) + '월 ' + t.getDate() + '일 ' + w + '요일';
  }

  function printFileStamp(d) {
    const t = d || new Date();
    const p = function (n) { return String(n).padStart(2, '0'); };
    return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate());
  }

  function printEmptyText(cat) {
    if (cat === 'mine') return '아직 ‘내 문장’이 없어요. 힐링 문장 화면의 ＋ 내 문장으로 먼저 문장을 담아 주세요.';
    if (cat === 'book') return '아직 ‘책 문장’이 없어요. 힐링 문장 화면에서 카테고리를 ‘책 문장’으로 고른 뒤 ＋ 책 문장으로 밑줄 그은 문장을 먼저 담아 주세요.';
    if (cat === 'fav') return '아직 즐겨찾기한 문장이 없어요. 문장 옆 ☆를 눌러 담아 주세요.';
    return '이 카테고리에는 인쇄할 문장이 없어요.';
  }

  /* 책 제목 목록 — 인쇄 모달에서 책별로 골라 인쇄할 때 씁니다 */
  function printBookTitles() {
    const seen = {};
    const out = [];
    (state.bookQuotes || []).forEach(function (q) {
      const t = String(q.title || '').trim() || '제목 없는 책';
      if (!seen[t]) { seen[t] = 1; out.push(t); }
    });
    return out;
  }

  /* 인쇄용 문장 목록 — 화면과 같은 순서(오늘의 순서)를 쓰고, 순서 섞기를 켜면 무작위로 섞습니다 */
  function printPool(cat) {
    let pool = quotePool(cat).filter(function (q) { return q && !q.empty && q.text; });
    if (cat === 'book' && printState.book && printState.book !== 'all') {
      pool = pool.filter(function (q) { return (String(q.title || '').trim() || '제목 없는 책') === printState.book; });
    }
    if (printState.shuffle) {
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
    }
    return pool;
  }

  function printTagText(item) {
    const tag = item.cat === 'book' ? '책 문장' : (item.cat === 'mine' || item.mine ? '내 문장' : (item.cat === 'healing' ? '힐링' : '명언'));
    const src = String(item.source || '').trim();
    if (!src) return tag;
    if (tag === '내 문장' && src === '내 문장') return tag;
    if (tag === '힐링' && src === '포근 문장') return tag;
    if (src === tag) return tag;
    return tag + ' · ' + src;
  }

  /* A4 한 줄에 들어가는 글자 수(보통/크게)로 원문이 몇 줄이 되는지 어림합니다 → 빈 줄 개수 */
  function printEstLines(text, size) {
    const cap = size === 'l' ? 26 : 33;
    const len = Array.from(String(text || '')).length;
    return Math.max(1, Math.min(2, Math.ceil(len / cap)));
  }

  function printItemHTML(item, i) {
    const mode = printState.mode;
    const out = [];
    out.push('<div class="ps-item ps-mode-' + mode + (item.cat === 'book' ? ' ps-book' : '') + '">');
    out.push('<div class="ps-body">');
    if (mode === 'trace' || mode === 'both') out.push('<div class="ps-trace">' + escapeHtml(item.text) + '</div>');
    if (mode === 'copy') out.push('<div class="ps-orig">' + escapeHtml(item.text) + '</div>');
    if (mode === 'copy' || mode === 'both') {
      const n = mode === 'both' ? 1 : printEstLines(item.text, printState.size);
      out.push('<div class="ps-writes">');
      for (let k = 0; k < n; k++) out.push('<i></i>');
      out.push('</div>');
    }
    out.push('</div>');
    out.push('<div class="ps-meta"><span class="ps-num">' + String(i + 1).padStart(2, '0') + '</span>' +
      '<span class="ps-tag">' + escapeHtml(printTagText(item)) + '</span></div>');
    out.push('</div>');
    return out.join('');
  }

  function printSheetHTML(list, total) {
    const catLabel = printCatLabel(printState.cat);
    const countText = (list.length === total) ? total + '문장' : '전체 ' + total + '문장 중 ' + list.length + '문장';
    const h = [];
    h.push('<div class="ps-sheet sz-' + printState.size + ' ps-m-' + printState.mode + '">');
    h.push('<div class="ps-head">');
    h.push('<div class="ps-head-top"><span class="ps-brand">온기 타자 필사 노트</span><span class="ps-date">' + printDateLabel() + '</span></div>');
    h.push('<div class="ps-head-main"><b class="ps-cat">' + escapeHtml(catLabel) + '</b><span class="ps-count">' + escapeHtml(countText) + ' · ' + escapeHtml(PRINT_MODES[printState.mode]) + '</span></div>');
    h.push('</div>');
    h.push('<div class="ps-list">' + list.map(printItemHTML).join('') + '</div>');
    h.push('</div>');
    return h.join('');
  }

  function chosenPrintList(pool) {
    const n = PRINT_COUNTS[printState.count] || 0;
    return n ? pool.slice(0, n) : pool.slice();
  }

  function refreshPrintBookPick() {
    const block = $('printBookBlock');
    const sel = $('printBookPick');
    if (!block || !sel) return;
    const show = printState.cat === 'book';
    block.hidden = !show;
    if (!show) return;
    const titles = printBookTitles();
    if (printState.book !== 'all' && titles.indexOf(printState.book) < 0) printState.book = 'all';
    sel.innerHTML = '';
    const all = document.createElement('option');
    all.value = 'all'; all.textContent = '전체 책 (' + (state.bookQuotes || []).length + '문장)';
    sel.appendChild(all);
    titles.forEach(function (t) {
      const o = document.createElement('option');
      o.value = t; o.textContent = t;
      sel.appendChild(o);
    });
    sel.value = printState.book || 'all';
  }

  function refreshPrintModal() {
    refreshPrintBookPick();
    const pool = printPool(printState.cat);
    const list = chosenPrintList(pool);
    const total = pool.length;
    const catLabel = printCatLabel(printState.cat);
    const info = $('printCatInfo');
    const preview = $('printPreview');
    const sheet = $('printSheet');
    const meta = $('printPreviewMeta');
    const go = $('printGo');
    const pdf = $('printPdf');
    const empty = total === 0;
    if (go) go.disabled = empty || !list.length;
    if (pdf) pdf.disabled = empty || !list.length;
    if (empty) {
      const msg = printEmptyText(printState.cat);
      if (info) info.textContent = msg;
      if (meta) meta.textContent = '';
      if (preview) preview.innerHTML = '<div class="ps-sheet ps-empty"><div class="ps-empty-ico" aria-hidden="true">🖨️</div><p>' + escapeHtml(msg) + '</p></div>';
      if (sheet) sheet.innerHTML = '';
      return;
    }
    const html = printSheetHTML(list, total);
    if (preview) preview.innerHTML = html;
    if (sheet) sheet.innerHTML = html;
    const scope = (printState.cat === 'book' && printState.book !== 'all') ? ' · ' + printState.book : '';
    if (info) info.textContent = catLabel + scope + ' · ' + (list.length === total ? total + '문장 전체를 인쇄해요.' : '전체 ' + total + '문장 중 ' + list.length + '문장을 인쇄해요.');
    if (meta) meta.textContent = 'A4 · ' + list.length + '문장' + (printState.shuffle ? ' · 순서 섞음' : '');
    if (preview) preview.scrollTop = 0;
  }

  function syncPrintControls() {
    syncSeg($('printCat'), 'pcat', printState.cat);
    syncSeg($('printMode'), 'pmode', printState.mode);
    syncSeg($('printCount'), 'pcount', printState.count);
    syncSeg($('printSize'), 'psize', printState.size);
    const sw = $('printShuffle');
    if (sw) sw.checked = !!printState.shuffle;
  }

  function openPrintModal() {
    printState.cat = ui.quoteFilter || 'all';
    if (printState.cat === 'book' && printState.book !== 'all' && printBookTitles().indexOf(printState.book) < 0) printState.book = 'all';
    syncPrintControls();
    refreshPrintModal();
    openDialog('printModal');
    const box = $('printPreview');
    if (box) box.scrollTop = 0;
  }

  function printDocTitle() {
    return '온기 타자 필사 노트 - ' + printCatLabel(printState.cat) + ' ' + printFileStamp();
  }

  function printReadyList() {
    refreshPrintModal();
    const pool = printPool(printState.cat);
    const list = chosenPrintList(pool);
    if (!list.length) { toast(printEmptyText(printState.cat)); return false; }
    return true;
  }

  /* 🖨️ 인쇄하기 — 웹은 브라우저 인쇄 창, PC(.exe)는 Electron 인쇄 창 */
  function doPrint() {
    if (!printReadyList()) return;
    if (DESKTOP && DESKTOP.printPaper) {
      DESKTOP.printPaper();
      return;
    }
    const prev = document.title;
    const restore = function () {
      document.title = prev;
      window.removeEventListener('afterprint', restore);
    };
    document.title = printDocTitle();
    window.addEventListener('afterprint', restore);
    setTimeout(restore, 30000);
    try { window.print(); } catch (e) { restore(); toast('인쇄 창을 열지 못했어요'); }
  }

  /* 📄 PDF로 저장 — PC(.exe)는 파일로 바로 저장, 웹은 인쇄 창에서 'PDF로 저장' 안내 */
  function doPDF() {
    if (!printReadyList()) return;
    if (DESKTOP && DESKTOP.printPDF) {
      const name = printDocTitle() + '.pdf';
      DESKTOP.printPDF(name).then(function (res) {
        if (res && res.ok) toast('PDF로 저장했어요');
        else if (!(res && res.canceled)) toast('PDF로 저장하지 못했어요');
      }).catch(function () { toast('PDF로 저장하지 못했어요'); });
      return;
    }
    toast('인쇄 창에서 ‘대상’을 ‘PDF로 저장’으로 골라 주세요');
    doPrint();
  }

  /* ── 이벤트 연결 ─────────────────────────────────── */
  function bind() {
    /* 탭 */
    $('tabs').addEventListener('click', function (e) {
      const t = e.target.closest('.tab');
      if (!t) return;
      switchView(t.dataset.view);
    });

    /* 상단 도구 */
    $('btnTheme').addEventListener('click', function () {
      const cur = THEMES.indexOf(state.settings.theme);
      const next = THEMES[(cur + 1) % THEMES.length];
      applyTheme(next);
      toast(THEME_NAME[next]);
    });
    $('btnSound').addEventListener('click', function () {
      applySound(!state.settings.sound);
      if (state.settings.sound) Sfx.good();
    });
    $('btnSettings').addEventListener('click', function () { openSheet(); });
    $('sheetClose').addEventListener('click', preventDefaultAnd(closeSheet));
    $('sheetScrim').addEventListener('click', closeSheet);
    if (DESKTOP) {
      $('btnMin').hidden = false;
      $('btnClose').hidden = false;
      $('winSep').hidden = false;
      $('btnMin').addEventListener('click', function () { DESKTOP.minimize(); });
      $('btnClose').addEventListener('click', function () { DESKTOP.close(); });
      $('btnMini').hidden = false;
      $('btnMini').addEventListener('click', function () { chooseWidgetPreset('mini'); });

      /* 창 크기 — 미니 / 표준 / 넓게 */
      $('btnSize').hidden = false;
      $('pcBlock').hidden = false;
      $('btnSize').addEventListener('click', function (e) {
        e.stopPropagation();
        toggleSizePop();
      });
      $('sizePop').addEventListener('click', function (e) {
        const b = e.target.closest('[data-preset]');
        if (b) chooseWidgetPreset(b.dataset.preset);
      });
      $('pcSizeSeg').addEventListener('click', function (e) {
        const b = e.target.closest('[data-preset]');
        if (b) chooseWidgetPreset(b.dataset.preset);
      });
      $('mbExpand').addEventListener('click', function () { chooseWidgetPreset('standard'); });
      document.addEventListener('click', function (e) {
        if ($('sizePop').hidden) return;
        if (e.target.closest('.size-pop') || e.target.closest('#btnSize')) return;
        toggleSizePop(false);
      });
      $('pcReload').addEventListener('click', function () {
        if (DESKTOP.reload) DESKTOP.reload(); else location.reload();
      });
      $('pcUpdateCheck').addEventListener('click', function () {
        $('pcUpdateNote').textContent = '새 버전을 확인하는 중이에요…';
        if (DESKTOP.checkUpdate) DESKTOP.checkUpdate();
      });
      $('updateAction').addEventListener('click', actOnUpdate);
      $('updateLater').addEventListener('click', function () { $('updateBanner').hidden = true; });

      if (DESKTOP.getWidgetState) {
        DESKTOP.getWidgetState().then(function (st) {
          if (!st) return;
          if (st.preset) applyWidgetPreset(st.preset);
          if (st.update) renderUpdate(st.update);
          widgetVersion(st.version);
        });
      }
      if (DESKTOP.onPreset) DESKTOP.onPreset(function (p) { applyWidgetPreset(p); });
      if (DESKTOP.onUpdate) DESKTOP.onUpdate(renderUpdate);

      if (DESKTOP.togglePin) {
        $('btnPin').hidden = false;
        $('btnPin').addEventListener('click', function () {
          DESKTOP.togglePin().then(function (p) { setPinned(p); });
        });
        if (DESKTOP.isPinned) DESKTOP.isPinned().then(function (p) { setPinned(p); });
        if (DESKTOP.onPinChanged) DESKTOP.onPinChanged(setPinned);
        $('pinToggle').disabled = false;
        $('pinNote').textContent = '다른 창 위에 떠 있게 해요.';
        $('pinToggle').addEventListener('change', function () {
          DESKTOP.setPin($('pinToggle').checked).then(function (p) { setPinned(p); });
        });
      }
    }

    /* 설정 */
    document.querySelectorAll('[data-theme-pick]').forEach(function (b) {
      b.addEventListener('click', function () { applyTheme(b.dataset.themePick); });
    });
    $('opacity').addEventListener('input', function (e) { applyOpacity(e.target.value); });
    document.querySelectorAll('#fontSeg button').forEach(function (b) {
      b.addEventListener('click', function () { applyFont(b.dataset.font); });
    });
    $('soundToggle').addEventListener('change', function (e) { applySound(e.target.checked); });
    $('payRate').addEventListener('change', function (e) {
      state.settings.payPerChar = Number(e.target.value) || 10;
      save();
      toast('글자당 ' + payPerChar() + '원으로 바꿨어요');
    });
    $('resetStats').addEventListener('click', function () {
      state.stats = JSON.parse(JSON.stringify(DEFAULTS.stats));
      state.practice = { days: {} };
      save(true);
      renderStats();
      updateStreakUI();
      $('rainBest').textContent = '0';
      toast('타자 기록을 지웠어요');
    });

    /* 산성비 */
    $('rainSet').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      syncSeg($('rainSet'), 'set', b.dataset.set);
      state.rainSet = b.dataset.set;
      save();
      if (rain.running) { stopRainToMenu(); }
      refreshRainIntro();
      focusTypingSoon();
    });
    $('rainDiff').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      syncSeg($('rainDiff'), 'diff', b.dataset.diff);
      $('rainBest').textContent = String(state.stats.rain[b.dataset.diff] || 0);
      if (rain.running) stopRainToMenu();
      refreshRainIntro();
      focusTypingSoon();
    });
    $('rainOverlay').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      const act = b.dataset.act || 'start';
      if (act === 'start' || act === 'again') startRain();
      else if (act === 'resume') resumeRain();
      else if (act === 'addwords') openPasteModal();
      else if (act === 'dailyset') {
        syncSeg($('rainSet'), 'set', 'daily');
        state.rainSet = 'daily';
        save();
        refreshRainIntro();
      }
    });
    $('rainPause').addEventListener('click', function () {
      if (!rain.running) return;
      if (rain.paused) resumeRain(); else pauseRain(false);
    });
    $('field').addEventListener('mousedown', function (e) {
      if (e.target.closest('button')) return;
      focusTyping();
    });

    /* 힐링 문장 */
    $('qFilter').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      setQuoteFilter(b.dataset.filter);
      buildQueue('quote', true);
      focusTypingSoon();
    });
    $('qAdd').addEventListener('click', function () { openQuoteModal(null); });
    $('qAddBook').addEventListener('click', function () { openBookModal(null); });
    $('qPrint').addEventListener('click', openPrintModal);
    $('qSkip').addEventListener('click', function () { nextSentence('quote'); });
    $('qFav').addEventListener('click', function (e) {
      e.stopPropagation();
      const item = sess.quote.items[sess.quote.index];
      if (!item || item.empty) return;
      const nowFav = toggleFav(item.fid);
      renderFavChip(item);
      toast(nowFav ? '⭐ 즐겨찾기에 담았어요' : '즐겨찾기에서 뺐어요');
      if (ui.quoteFilter === 'fav') {
        const fid = item.fid;
        buildQueue('quote', true);
        const idx = sess.quote.items.findIndex(function (x) { return x.fid === fid; });
        if (idx >= 0) { sess.quote.index = idx; loadSentence('quote'); }
      }
    });
    $('qGoal').addEventListener('change', function (e) {
      applyGoal(e.target.value);
      toast(state.settings.goalCpm ? '🎯 목표 ' + state.settings.goalCpm + '타/분' : '목표 없이 연습해요');
    });
    $('dqHeal').addEventListener('click', function () { practiceDaily('healing'); });
    $('dqQuote').addEventListener('click', function () { practiceDaily('quote'); });
    $('dqBook').addEventListener('click', function () { practiceDaily('book'); });
    $('qNext').addEventListener('click', function () { nextSentence('quote'); });
    $('qPad').addEventListener('mousedown', function (e) {
      if (e.target.closest('button')) return;
      focusTyping();
    });

    /* 대화상자 */
    $('modalScrim').addEventListener('click', closeModal);
    $('qModalCancel').addEventListener('click', closeModal);
    $('qModalSave').addEventListener('click', saveQuoteModal);
    $('qModalDelete').addEventListener('click', deleteQuoteItem);
    $('qModalFetch').addEventListener('click', fetchFromLink);
    $('bookModalCancel').addEventListener('click', closeModal);
    $('bookModalSave').addEventListener('click', saveBookModal);
    $('bookModalDelete').addEventListener('click', deleteBookItem);
    $('bookImportCancel').addEventListener('click', closeBookImport);
    $('bookImportSave').addEventListener('click', saveBookImport);
    $('bookModalText').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); saveBookModal(); }
    });
    $('bookModalText').addEventListener('input', function () {
      $('bookModalWarn').hidden = true;
      updateBookModalCount();
    });
    $('bookModalTitleInput').addEventListener('input', function () { $('bookModalWarn').hidden = true; });
    $('bookOcrBtn').addEventListener('click', function () {
      const inp = $('bookOcrFile');
      inp.value = '';
      inp.click();
    });
    $('bookOcrFile').addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      if (f) openBookStage(f);
      e.target.value = '';
    });
    $('bookTxtBtn').addEventListener('click', function () {
      const inp = $('bookTxtFile');
      inp.value = '';
      inp.click();
    });
    $('bookTxtFile').addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      if (f) handleBookFile(f);
      e.target.value = '';
    });
    const bookBox = $('bookModal');
    bookBox.addEventListener('dragover', function (e) {
      e.preventDefault();
      bookBox.classList.add('dragging');
    });
    bookBox.addEventListener('dragleave', function (e) {
      if (!bookBox.contains(e.relatedTarget)) bookBox.classList.remove('dragging');
    });
    bookBox.addEventListener('drop', function (e) {
      e.preventDefault();
      bookBox.classList.remove('dragging');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleBookFile(f);
    });

    /* 책 페이지 사진 위 형광펜(드래그) 선택 — 마우스·터치 모두 pointer 이벤트로 처리 */
    const stageView = $('bookStageView');
    const boxesLayer = $('bookStageBoxes');
    let hlDrag = null;
    const pct = function (v) { return Math.max(0, Math.min(100, v)); };
    stageView.addEventListener('pointerdown', function (e) {
      if ($('bookStage').hidden) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const r = stageView.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const sx = pct(((e.clientX - r.left) / r.width) * 100);
      const sy = pct(((e.clientY - r.top) / r.height) * 100);
      hlDrag = { id: e.pointerId, sx: sx, sy: sy };
      try { stageView.setPointerCapture(e.pointerId); } catch (err) {}
      const draft = document.createElement('div');
      draft.className = 'hl-box draft';
      boxesLayer.appendChild(draft);
      hlDrag.el = draft;
      e.preventDefault();
    });
    stageView.addEventListener('pointermove', function (e) {
      if (!hlDrag || e.pointerId !== hlDrag.id) return;
      const r = stageView.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = pct(((e.clientX - r.left) / r.width) * 100);
      const y = pct(((e.clientY - r.top) / r.height) * 100);
      const box = { x: Math.min(hlDrag.sx, x), y: Math.min(hlDrag.sy, y), w: Math.abs(x - hlDrag.sx), h: Math.abs(y - hlDrag.sy) };
      hlDrag.box = box;
      if (hlDrag.el) {
        hlDrag.el.style.left = box.x + '%';
        hlDrag.el.style.top = box.y + '%';
        hlDrag.el.style.width = box.w + '%';
        hlDrag.el.style.height = box.h + '%';
      }
    });
    const endHlDrag = function (e) {
      if (!hlDrag || (e && e.pointerId !== undefined && e.pointerId !== hlDrag.id)) return;
      const box = hlDrag.box;
      if (hlDrag.el && hlDrag.el.parentNode) hlDrag.el.parentNode.removeChild(hlDrag.el);
      try { stageView.releasePointerCapture(hlDrag.id); } catch (err) {}
      hlDrag = null;
      if (box && box.w >= 3 && box.h >= 1.2) {
        stageBoxes.push(box);
        renderStageBoxes();
      }
    };
    stageView.addEventListener('pointerup', endHlDrag);
    stageView.addEventListener('pointercancel', endHlDrag);
    $('bookStageClear').addEventListener('click', function () {
      stageBoxes.length = 0;
      renderStageBoxes();
    });
    $('bookStageClose').addEventListener('click', closeBookStage);
    $('bookStageAll').addEventListener('click', runStageAllOcr);
    $('bookStageOcr').addEventListener('click', runStageSelectionOcr);
    $('pasteCancel').addEventListener('click', closeModal);
    $('pasteSave').addEventListener('click', savePasteModal);
    $('pasteText').addEventListener('input', updatePasteCount);

    /* 인쇄 / 따라쓰기 모달 */
    $('printCancel').addEventListener('click', closeModal);
    $('printGo').addEventListener('click', doPrint);
    $('printPdf').addEventListener('click', doPDF);
    $('printCat').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      printState.cat = b.dataset.pcat;
      syncPrintControls();
      refreshPrintModal();
    });
    $('printMode').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      printState.mode = b.dataset.pmode;
      syncPrintControls();
      refreshPrintModal();
    });
    $('printCount').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      printState.count = b.dataset.pcount;
      syncPrintControls();
      refreshPrintModal();
    });
    $('printSize').addEventListener('click', function (e) {
      const b = e.target.closest('button');
      if (!b) return;
      printState.size = b.dataset.psize;
      syncPrintControls();
      refreshPrintModal();
    });
    $('printShuffle').addEventListener('change', function (e) {
      printState.shuffle = !!e.target.checked;
      refreshPrintModal();
    });
    $('printBookPick').addEventListener('change', function (e) {
      printState.book = e.target.value || 'all';
      refreshPrintModal();
    });
    $('confirmCancel').addEventListener('click', function () {
      const back = modal.returnTo;
      modal.returnTo = null;
      modal.confirmOk = null;
      if (back) openDialog(back); else closeModal();
    });
    $('confirmOk').addEventListener('click', function () {
      const fn = modal.confirmOk;
      modal.confirmOk = null;
      modal.returnTo = null;
      if (fn) fn(); else closeModal();
    });
    $('qModalText').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        saveQuoteModal();
      }
    });

    /* 내 용어 관리 시트 */
    $('manageClose').addEventListener('click', preventDefaultAnd(closeSheet));
    $('manageWords').addEventListener('click', function () { openManage(); });
    $('wordAdd').addEventListener('click', function () { openPasteModal(); });

    /* 데이터 백업 */
    $('dataExport').addEventListener('click', exportData);
    $('dataImport').addEventListener('click', function () { $('importFile').click(); });
    $('importFile').addEventListener('change', function (e) {
      const f = e.target.files && e.target.files[0];
      importData(f);
      e.target.value = '';
    });

    /* 바깥을 클릭하면 입력칸으로 돌아오기 (타자 게임이 계속 받도록) */
    document.addEventListener('mouseup', function (e) {
      if (anyDialog()) return;
      if (e.target.closest('input, textarea, select, .modal, .sheet, .topbar')) return;
      if (activeView === 'quote' || (activeView === 'rain' && rain.running)) {
        if (e.target.closest('.pad, .field, .typebar, .toolrow')) focusTyping();
      }
    });

    /* 창이 다른 곳을 보면 산성비는 잠시 멈춤 */
    window.addEventListener('blur', function () {
      if (activeView === 'rain' && rain.running && !rain.paused && !rain.over) pauseRain(true);
    });
    window.addEventListener('focus', function () {
      if (activeView === 'quote' || (activeView === 'rain' && rain.running && !rain.paused)) focusTyping();
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (modal.open) { closeModal(); return; }
        if (sheetOpen()) { closeSheet(); return; }
      }
    }, true);

    /* 어딘가를 눌러 입력칸 포커스가 풀린 채로 타자를 시작하면, 첫 글자를 놓치더라도
       바로 입력칸으로 돌아와 다음 글자부터는 들어가게 한다 (v1.0.5) */
    document.addEventListener('keydown', function (e) {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (anyDialog()) return;
      if (!e.key || e.key.length !== 1) return;
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
      if (activeView === 'stats') return;
      focusTyping();
    }, true);

    /* PC 앱: 창이 앞으로 오면 바로 칠 수 있게 */
    if (DESKTOP && DESKTOP.onFocused) {
      DESKTOP.onFocused(function () {
        if (anyDialog()) return;
        if (activeView === 'quote' || (activeView === 'rain' && rain.running && !rain.paused)) {
          focusTyping();
        }
      });
    }
  }

  function preventDefaultAnd(fn) {
    return function (e) { if (e) e.preventDefault(); fn(); };
  }

  function setPinned(p) {
    $('btnPin').classList.toggle('on', !!p);
    $('pinToggle').checked = !!p;
  }

  /* ── PC 위젯(.exe) — 창 크기·미니 바·자동 업데이트 ───────
     웹에서는 그대로 두고, window.typingWidget 다리가 있을 때만 켜집니다. */
  const PRESET_NAME = { mini: '미니', standard: '표준', wide: '넓게' };
  let widgetPreset = 'standard';
  let updateInfo = { stage: 'idle' };

  function widgetVersion(v) {
    const el = $('pcVer');
    if (el && v) el.textContent = 'v' + String(v).replace(/^v/i, '');
  }

  /* 미니 바 — 오늘 원고료와 오늘 친 타수만 보여 줍니다 */
  function updateMiniBar() {
    if (!DESKTOP || !$('miniBar')) return;
    const info = streakInfo();
    const days = (state.earn && state.earn.days) || {};
    const today = days[dayKey()] || 0;
    const t = todayStat();
    const fire = $('mbFire');
    if (fire) fire.classList.toggle('off', info.streak === 0);
    const s = $('mbStreak');
    if (s) s.textContent = info.streak > 0 ? info.streak + '일' : '오늘부터';
    const e = $('mbEarn');
    if (e) e.textContent = '오늘 ' + won(today);
    const ty = $('mbTyped');
    if (ty) ty.textContent = Math.round(t.chars || 0).toLocaleString('ko-KR') + '타';
  }

  function applyWidgetPreset(preset) {
    const next = PRESET_NAME[preset] ? preset : 'standard';
    widgetPreset = next;
    document.body.dataset.winPreset = next;
    document.body.classList.toggle('is-mini', next === 'mini');
    $('miniBar').hidden = next !== 'mini';
    document.querySelectorAll('#sizePop .size-opt').forEach(function (b) {
      b.setAttribute('aria-checked', b.dataset.preset === next ? 'true' : 'false');
    });
    document.querySelectorAll('#pcSizeSeg button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.preset === next);
    });
    if (next === 'mini') {
      if (rain.running && !rain.paused && !rain.over) pauseRain('mini');
      updateMiniBar();
    } else {
      focusTypingSoon();
    }
  }

  function chooseWidgetPreset(preset) {
    if (!DESKTOP || !PRESET_NAME[preset]) return;
    applyWidgetPreset(preset);          /* 화면을 먼저 바꾸고 창은 뒤따라 */
    if (DESKTOP.setPreset) DESKTOP.setPreset(preset);
    toggleSizePop(false);
    toast(PRESET_NAME[preset] + ' 크기로 바꿨어요');
  }

  function toggleSizePop(force) {
    const pop = $('sizePop');
    const btn = $('btnSize');
    if (!pop || !btn) return;
    const open = typeof force === 'boolean' ? force : pop.hidden;
    pop.hidden = !open;
    btn.classList.toggle('on', open);
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      document.querySelectorAll('#sizePop .size-opt').forEach(function (b) {
        b.setAttribute('aria-checked', b.dataset.preset === widgetPreset ? 'true' : 'false');
      });
    }
  }

  /* ── 자동 업데이트 안내 ─────────────────────────────── */
  function renderUpdate(s) {
    updateInfo = s && typeof s === 'object' ? s : { stage: 'idle' };
    const banner = $('updateBanner');
    const text = $('updateText');
    const action = $('updateAction');
    const bar = $('updateBar');
    const fill = $('updateBarFill');
    const note = $('pcUpdateNote');
    if (!banner || !text) return;
    const stage = updateInfo.stage || 'idle';
    const ver = updateInfo.version ? ' v' + String(updateInfo.version).replace(/^v/i, '') : '';
    banner.classList.toggle('busy', stage === 'checking' || stage === 'downloading');
    bar.hidden = stage !== 'downloading';
    action.hidden = !(stage === 'available' || stage === 'downloaded');
    if (stage === 'checking') {
      banner.hidden = false;
      text.textContent = '새 버전을 확인하는 중이에요';
      if (note) note.textContent = '새 버전을 확인하는 중이에요…';
    } else if (stage === 'available') {
      banner.hidden = false;
      text.textContent = '새 버전' + ver + '이 나왔어요';
      action.textContent = '내려받기';
      if (note) note.textContent = '새 버전' + ver + '이 있어요. 내려받아 두면 다음에 켤 때 적용돼요.';
    } else if (stage === 'downloading') {
      const pct = Math.max(0, Math.min(100, Math.round(Number(updateInfo.percent) || 0)));
      banner.hidden = false;
      text.textContent = '새 버전' + ver + ' 내려받는 중 ' + pct + '%';
      fill.style.width = pct + '%';
      if (note) note.textContent = '새 버전' + ver + ' 내려받는 중이에요 (' + pct + '%)';
    } else if (stage === 'downloaded') {
      banner.hidden = false;
      text.textContent = '새 버전' + ver + ' 준비 완료 — 다시 시작하면 적용돼요';
      action.textContent = '다시 시작';
      if (note) note.textContent = '업데이트가 준비됐어요. 앱을 다시 시작하면 새 버전으로 열려요.';
    } else if (stage === 'none') {
      banner.hidden = true;
      if (note) note.textContent = '지금이 최신 버전이에요.';
      toast('지금이 최신 버전이에요');
    } else if (stage === 'error') {
      banner.hidden = true;
      if (note) note.textContent = '업데이트를 확인하지 못했어요. 잠시 뒤 다시 해 볼게요.';
    } else if (stage === 'dev') {
      banner.hidden = true;
      if (note) note.textContent = '개발 중인 파일 실행이라 자동 업데이트는 건너뛰어요.';
    } else {
      banner.hidden = true;
    }
  }

  function actOnUpdate() {
    if (!DESKTOP) return;
    const stage = updateInfo.stage;
    if (stage === 'downloaded') {
      if (DESKTOP.installUpdate) DESKTOP.installUpdate();
      return;
    }
    if (stage === 'available' && DESKTOP.downloadUpdate) {
      $('updateAction').hidden = true;
      $('updateBar').hidden = false;
      $('updateBarFill').style.width = '0%';
      $('updateText').textContent = '새 버전 내려받기를 시작했어요';
      if ($('pcUpdateNote')) $('pcUpdateNote').textContent = '새 버전을 내려받는 중이에요…';
      DESKTOP.downloadUpdate();
    }
  }

  function openSheet() {
    $('sheet').hidden = false;
    $('sheetScrim').hidden = false;
    $('opacity').value = String(state.settings.opacity);
    $('opVal').textContent = state.settings.opacity + '%';
  }
  function closeSheet() {
    $('sheet').hidden = true;
    $('manage').hidden = true;
    $('sheetScrim').hidden = true;
    if (modal.open) return;
    focusTypingSoon();
  }

  /* ── 시작 ────────────────────────────────────────── */
  function init() {
    document.body.classList.toggle('desktop', !!DESKTOP);

    applyTheme(state.settings.theme);
    applyFont(state.settings.font || 'm');
    applySound(state.settings.sound !== false);
    applyOpacity(state.settings.opacity || 100);
    $('verNum').textContent = APP_VERSION;
    if (!DESKTOP) $('pinBlock').hidden = true;   /* PC 앱에서만 쓰는 기능 */
    const printNote = $('printNote');
    if (printNote) {
      printNote.textContent = (DESKTOP && DESKTOP.printPDF)
        ? '🖨️ 인쇄하기로 종이에 인쇄하거나, 📄 PDF로 저장을 눌러 파일로 바로 저장해요. (A4 필사 노트)'
        : '인쇄 창에서 ‘대상’을 ‘PDF로 저장’으로 고르면 PDF 파일로도 받을 수 있어요. (A4 필사 노트)';
    }
    const addBook = $('qAddBook');
    if (addBook) addBook.hidden = ui.quoteFilter !== 'book';
    else {
      const foot = document.querySelector('.set-foot');
      if (foot) foot.textContent = '온기 타자 v' + APP_VERSION + ' PC · 내 데이터는 이 PC에만';
      document.body.dataset.winPreset = 'standard';
      $('miniBar').hidden = true;
    }

    $('rainBest').textContent = String(state.stats.rain.normal || 0);
    syncSeg($('rainSet'), 'set', state.rainSet === 'mine' ? 'mine' : 'daily');
    drawLives();
    renderRainTyped();
    updateChrome();
    buildQueue('quote', true);
    refreshManage();
    renderDaily();
    updateStreakUI();
    applyGoal(state.settings.goalCpm || 0);
    $('payRate').value = String(payPerChar());
    updateEarnUI();
    updateHint();
    bind();

    /* 첫 화면: 산성비 시작 카드 */
    stopRainToMenu();
    if (DESKTOP && DESKTOP.ready) DESKTOP.ready();
    setTimeout(updateChrome, 500);

    /* 웹(PWA)에서만 서비스 워커 등록 — PC 앱은 내장 파일을 그대로 씁니다 */
    if (!DESKTOP && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
