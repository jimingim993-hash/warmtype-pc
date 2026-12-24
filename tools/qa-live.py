#!/usr/bin/env python3
"""온기 타자 PC 위젯 — 브라우저 QA + 시안 스크린샷

Electron 창을 띄우지 않고, preload 가 넣어 주는 window.typingWidget 다리를
똑같이 흉내 낸 채로 화면(app/)을 띄워 크기별 배치·콘솔 오류·가로 넘침을 본다.
"""
import json
import pathlib
import sys
import threading
from datetime import date, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'app'
OUT = pathlib.Path('/workspace/downloads')
PORT = 8899

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)
    def log_message(self, *a):
        pass

MOCK = r"""
window.__tw = { preset:'standard', pinned:false, updateCb:null, presetCb:null, calls:[] };
window.typingWidget = {
  isDesktop: true, platform: 'win32',
  minimize(){ window.__tw.calls.push(['minimize']); },
  close(){ window.__tw.calls.push(['close']); },
  hide(){}, quit(){},
  reload(){ window.__tw.calls.push(['reload']); },
  setOpacity(){ return Promise.resolve(1); },
  setBackground(){ return Promise.resolve(true); },
  togglePin(){ window.__tw.pinned = !window.__tw.pinned; return Promise.resolve(window.__tw.pinned); },
  setPin(v){ window.__tw.pinned = !!v; return Promise.resolve(window.__tw.pinned); },
  isPinned(){ return Promise.resolve(!!window.__tw.pinned); },
  onPinChanged(cb){ window.__tw.pinCb = cb; },
  getWidgetState(){ return Promise.resolve({ preset: window.__tw.preset, pinned: !!window.__tw.pinned,
    version: '1.0.0', isPackaged: false, bounds: null, platform: 'win32' }); },
  setPreset(p){ window.__tw.preset = p; window.__tw.calls.push(['preset', p]);
    if (window.__tw.presetCb) window.__tw.presetCb(p); return Promise.resolve(p); },
  onPreset(cb){ window.__tw.presetCb = cb; },
  checkUpdate(){ window.__tw.calls.push(['checkUpdate']); return Promise.resolve({ ok: true }); },
  downloadUpdate(){ window.__tw.calls.push(['downloadUpdate']); return Promise.resolve({ ok: true }); },
  installUpdate(){ window.__tw.calls.push(['installUpdate']); return Promise.resolve({ ok: true }); },
  onUpdate(cb){ window.__tw.updateCb = cb; },
  ready(){}, version(){ return Promise.resolve('1.0.0'); }, onFocused(){}
};
"""

def seed_state():
    today = date.today()
    days = {}
    for i in range(4):
        d = (today - timedelta(days=i)).isoformat()
        days[d] = {'seconds': 380 + i * 110, 'chars': 290 + i * 60}
    practice = {}
    for i in range(4):
        d = (today - timedelta(days=i)).isoformat()
        practice[d] = {'sentences': 4 + i, 'words': 28 + i * 7}
    earn_days = {}
    for i, v in enumerate([1240, 980, 1520, 760]):
        earn_days[(today - timedelta(days=i)).isoformat()] = v
    return {
        'v': 3,
        'settings': {'theme': 'cream', 'sound': True, 'opacity': 100, 'font': 'm',
                     'goalCpm': 300, 'payPerChar': 10},
        'stats': {'seconds': 3420, 'chars': 2310, 'judged': 1980, 'correct': 1942,
                  'sentences': 21, 'days': days, 'bestCpm': 412, 'bestAcc': 98,
                  'modeBest': {}, 'rain': {'slow': 6, 'normal': 14, 'fast': 3}},
        'rainSet': 'mine',
        'words': ['산책', '다정함', '햇살', '포근함', '노을', '한 걸음'],
        'myQuotes': [], 'favs': [],
        'practice': {'days': practice},
        'earn': {'total': 18400, 'days': earn_days},
    }

def main():
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()

    errors = []
    report = []
    state = json.dumps(seed_state(), ensure_ascii=False)

    with sync_playwright() as p:
        browser = p.chromium.launch(args=['--no-sandbox', '--font-render-hinting=none'])
        ctx = browser.new_context(viewport={'width': 440, 'height': 660}, device_scale_factor=2,
                                  locale='ko-KR')
        page = ctx.new_page()
        page.on('console', lambda m: errors.append('console.' + m.type + ': ' + m.text)
                if m.type in ('error', 'warning') else None)
        page.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
        page.add_init_script(MOCK)
        page.add_init_script(
            "try{localStorage.setItem('studytype_open_v2_k91f', %s);}catch(e){}" % json.dumps(state))

        page.goto('http://127.0.0.1:%d/index.html' % PORT, wait_until='load')
        page.wait_for_timeout(700)

        def overflow(label):
            d = page.evaluate("""() => {
              const app = document.getElementById('app');
              const view = document.querySelector('.view.on');
              return {
                docW: document.documentElement.scrollWidth,
                winW: window.innerWidth,
                appW: app ? app.scrollWidth : 0,
                appCW: app ? app.clientWidth : 0,
                viewW: view ? view.scrollWidth : 0,
                viewCW: view ? view.clientWidth : 0,
                preset: document.body.dataset.winPreset,
                miniHidden: document.getElementById('miniBar').hidden
              };
            }""")
            ok = d['docW'] <= d['winW'] + 1 and d['appW'] <= d['appCW'] + 1 and d['viewW'] <= d['viewCW'] + 1
            report.append((label, d, ok))
            return d

        # ── 1. 440×660 콤팩트(표준) 위젯 — 힐링 문장 화면 ──────────────
        page.click('.tab[data-view="quote"]')
        page.wait_for_timeout(450)
        overflow('440x660 quote')
        page.screenshot(path=str(OUT / 'studytype-pc-compact.png'))

        # 창 크기 메뉴를 연 모습도 한 장
        page.click('#btnSize')
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / 'studytype-pc-size-menu.png'))
        page.click('#btnSize')

        # ── 2. 820×600 넓게 ─────────────────────────────────────────
        page.set_viewport_size({'width': 820, 'height': 600})
        page.wait_for_timeout(400)
        overflow('820x600 quote')
        page.screenshot(path=str(OUT / 'studytype-pc-wide.png'))

        # 산성비 화면(넓게)
        page.click('.tab[data-view="rain"]')
        page.wait_for_timeout(450)
        overflow('820x600 rain')
        page.screenshot(path=str(OUT / 'studytype-pc-wide-rain.png'))

        # ── 3. 460×680 표준 ────────────────────────────────────────
        page.set_viewport_size({'width': 460, 'height': 680})
        page.wait_for_timeout(300)
        overflow('460x680 rain')

        # ── 4. 360×560, 340×420 최소 크기 ───────────────────────────
        for w, h in ((360, 560), (340, 420), (460, 420), (820, 620)):
            page.set_viewport_size({'width': w, 'height': h})
            page.wait_for_timeout(300)
            overflow('%dx%d rain' % (w, h))

        # 넓은데 낮은 창(820x420)에서도 겹치지 않는지
        page.set_viewport_size({'width': 820, 'height': 420})
        page.click('.tab[data-view="quote"]')
        page.wait_for_timeout(300)
        overflow('820x420 quote')
        short = page.evaluate("""() => ({
          pad: Math.round(document.getElementById('qPad').getBoundingClientRect().height),
          side: Math.round(document.getElementById('wideSide').getBoundingClientRect().height),
          typebar: Math.round(document.getElementById('qBar').getBoundingClientRect().top),
          padBottom: Math.round(document.getElementById('qPad').getBoundingClientRect().bottom)
        })""")

        # 설정 시트의 PC 위젯 칸
        page.set_viewport_size({'width': 440, 'height': 660})
        page.wait_for_timeout(200)
        page.click('#btnSettings')
        page.wait_for_timeout(250)
        pc = page.evaluate("""() => ({
          pcHidden: document.getElementById('pcBlock').hidden,
          pcVer: document.getElementById('pcVer').textContent,
          sizeOn: (document.querySelector('#pcSizeSeg button.on')||{}).textContent || '',
          foot: (document.querySelector('.set-foot')||{}).textContent || ''
        })""")
        page.evaluate("document.getElementById('pcBlock').scrollIntoView({ block: 'center' })")
        page.wait_for_timeout(250)
        page.screenshot(path=str(OUT / 'studytype-pc-settings.png'))
        page.click('#sheetClose')
        page.wait_for_timeout(200)

        # ── 5. 미니(접힘) 바 380×78 ────────────────────────────────
        page.click('#btnMini')
        page.wait_for_timeout(350)
        page.set_viewport_size({'width': 380, 'height': 64})
        page.wait_for_timeout(350)
        mini = page.evaluate("""() => ({
          preset: document.body.dataset.winPreset,
          miniHidden: document.getElementById('miniBar').hidden,
          earn: document.getElementById('mbEarn').textContent,
          typed: document.getElementById('mbTyped').textContent,
          streak: document.getElementById('mbStreak').textContent,
          topbar: getComputedStyle(document.getElementById('topbar')).display,
          main: getComputedStyle(document.getElementById('main')).display,
          calls: window.__tw.calls
        })""")
        page.screenshot(path=str(OUT / 'studytype-pc-mini.png'))

        # 펼치기
        page.click('#mbExpand')
        page.wait_for_timeout(300)
        page.set_viewport_size({'width': 460, 'height': 680})
        page.wait_for_timeout(300)
        page.click('.tab[data-view="quote"]')
        page.wait_for_timeout(2600)   # '표준 크기로 바꿨어요' 토스트가 사라질 때까지
        expand = page.evaluate("""() => ({
          preset: document.body.dataset.winPreset,
          miniHidden: document.getElementById('miniBar').hidden,
          topbar: getComputedStyle(document.getElementById('topbar')).display,
          calls: window.__tw.calls
        })""")

        # ── 6. 업데이트 안내 배너 ──────────────────────────────────
        page.evaluate("window.__tw.updateCb({stage:'available', version:'1.0.1'})")
        page.wait_for_timeout(250)
        upd = page.evaluate("""() => ({
          hidden: document.getElementById('updateBanner').hidden,
          text: document.getElementById('updateText').textContent,
          action: document.getElementById('updateAction').textContent
        })""")
        page.screenshot(path=str(OUT / 'studytype-pc-update.png'))
        page.click('#updateAction')
        page.wait_for_timeout(150)
        page.evaluate("window.__tw.updateCb({stage:'downloading', version:'1.0.1', percent:64})")
        page.wait_for_timeout(200)
        upd2 = page.evaluate("""() => ({
          text: document.getElementById('updateText').textContent,
          bar: document.getElementById('updateBar').hidden,
          fill: document.getElementById('updateBarFill').style.width
        })""")
        page.evaluate("window.__tw.updateCb({stage:'downloaded', version:'1.0.1'})")
        page.wait_for_timeout(150)
        page.click('#updateAction')
        page.evaluate("window.__tw.updateCb({stage:'none'})")
        page.wait_for_timeout(150)

        # ── 7. 기본 조작 ──────────────────────────────────────────
        page.click('#btnTheme')
        theme = page.evaluate("document.body.dataset.theme")
        page.click('#btnTheme'); page.click('#btnTheme')

        # 값을 넣고 실제로 한 문장을 따라 쳐 본다
        target = page.evaluate("document.getElementById('qSentence').textContent.trim()")
        page.click('.tab[data-view="quote"]')
        page.wait_for_timeout(300)
        page.click('#qInput')
        page.fill('#qInput', '')
        for ch in target[:6]:
            page.type('#qInput', ch, delay=10)
        page.wait_for_timeout(200)
        typed = page.evaluate("""() => ({
          okChars: document.querySelectorAll('#qSentence .char.ok').length,
          input: document.getElementById('qInput').value
        })""")
        page.screenshot(path=str(OUT / 'studytype-pc-typing.png'))

        page.close()
        browser.close()

    server.shutdown()

    print('== 화면 크기별 검사 ==')
    bad = 0
    for label, d, ok in report:
        print(('PASS ' if ok else 'FAIL ') + label + ' ' + json.dumps(d, ensure_ascii=False))
        if not ok:
            bad += 1
    print('== 짧은 넓은 창 ==', json.dumps(short, ensure_ascii=False))
    print('== 설정 시트 ==', json.dumps(pc, ensure_ascii=False))
    print('== 미니 바 ==', json.dumps(mini, ensure_ascii=False))
    print('== 펼치기 ==', json.dumps(expand, ensure_ascii=False))
    print('== 업데이트 ==', json.dumps(upd, ensure_ascii=False), json.dumps(upd2, ensure_ascii=False))
    print('== 테마/타이핑 ==', theme, json.dumps(typed, ensure_ascii=False))
    print('== 콘솔 오류 ==', len(errors))
    for e in errors:
        print('  ', e)

    ok = bad == 0 and not errors and short['pad'] > 90 and short['padBottom'] <= short['typebar'] + 1 and not mini['miniHidden'] and pc['pcHidden'] is False \
        and 'v1.0.0' in pc['pcVer'] and upd['hidden'] is False and typed['okChars'] >= 1
    print('RESULT', 'PASS' if ok else 'FAIL')
    return 0 if ok else 1

if __name__ == '__main__':
    sys.exit(main())
