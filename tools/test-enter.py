#!/usr/bin/env python3
"""온기 타자 — '엔터로 완료·넘김' 동작 자동 점검 (Playwright)

화면(app/)을 실제 브라우저에 띄워, 문장 입력칸에서 일어나는 일을 그대로 확인합니다.

  · 빈 입력에서 엔터 → 넘어가지 않고 기록도 늘지 않는다
  · 부분 입력(정확) 후 엔터 → 완료로 기록하고 바로 다음 문장, 정확도는 100%가 아니다
  · 틀린 글자만 친 뒤 엔터 → 넘어가되 맞힌 글자가 0이라 원고료도 0, NaN 없음
  · 다 친 문장에서 엔터 → 2.6초를 기다리지 않고 바로 다음 문장
  · 한글 조합 중 누른 엔터 → 조합이 끝나는 순간 완료·넘김 (엔터 두 번 필요 없음)
  · 이어서 누른 엔터가 두 문장을 건너뛰지 않는다

사용: python3 tools/test-enter.py [--root 폴더] [--port 8899]
"""
import argparse
import json
import pathlib
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

KEY = 'studytype_open_v2_k91f'

MOCK = r"""
window.typingWidget = {
  isDesktop: true, platform: 'win32',
  minimize(){}, close(){}, hide(){}, quit(){}, reload(){},
  setOpacity(){ return Promise.resolve(1); },
  setBackground(){ return Promise.resolve(true); },
  togglePin(){ return Promise.resolve(false); }, setPin(){ return Promise.resolve(false); },
  isPinned(){ return Promise.resolve(false); }, onPinChanged(){},
  getWidgetState(){ return Promise.resolve({ preset: 'standard', pinned: false, version: '1.0.2',
    isPackaged: false, bounds: null, platform: 'win32' }); },
  setPreset(p){ return Promise.resolve(p); }, onPreset(){},
  checkUpdate(){ return Promise.resolve({ ok: true }); },
  downloadUpdate(){ return Promise.resolve({ ok: true }); },
  installUpdate(){ return Promise.resolve({ ok: true }); },
  onUpdate(){}, ready(){}, version(){ return Promise.resolve('1.0.2'); }, onFocused(){}
};
"""

fail = 0
def ok(cond, msg, extra=None):
    global fail
    print(('PASS ' if cond else 'FAIL ') + msg + ('' if cond or extra is None else ' → ' + json.dumps(extra, ensure_ascii=False)))
    if not cond:
        fail += 1

def make_handler(root):
    class H(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(root), **kw)
        def log_message(self, *a):
            pass
    return H

def read_state(page):
    raw = page.evaluate("window.localStorage.getItem(%r)" % KEY)
    return json.loads(raw) if raw else {}

def sentence(page):
    return page.evaluate("document.getElementById('qSentence').textContent")

def set_input(page, text, composing=False):
    """입력칸 값을 바꾸고 input 이벤트를 보낸다 (IME 조합 중이면 isComposing)."""
    page.evaluate("""([t, comp]) => {
        const inp = document.getElementById('qInput');
        inp.focus();
        inp.value = t;
        inp.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: t, isComposing: comp }));
    }""", [text, composing])

def enter(page, composing=False):
    page.evaluate("""(comp) => {
        document.getElementById('qInput').dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, isComposing: comp }));
    }""", composing)

def pick_sentence(page):
    """지금 화면의 문장을 '아직 안 친' 상태로 만든다 (앞 판이 남긴 입력 지우기)."""
    page.evaluate("document.getElementById('qInput').value = ''")
    return sentence(page)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=str(pathlib.Path(__file__).resolve().parent.parent / 'app'))
    ap.add_argument('--port', type=int, default=8899)
    args = ap.parse_args()
    root = pathlib.Path(args.root).resolve()

    srv = ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/index.html' % args.port

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={'width': 460, 'height': 680})
        errors = []
        page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(MOCK)
        page.goto(url)
        page.wait_for_function("document.getElementById('qSentence').textContent.length > 0")
        page.wait_for_timeout(300)

        # ── 1. 빈 입력 엔터는 무시 ────────────────────────────────
        first = pick_sentence(page)
        before = read_state(page)
        enter(page)
        page.wait_for_timeout(650)
        after = read_state(page)
        ok(sentence(page) == first, '빈 입력 + 엔터: 문장이 그대로 (실수로 넘어가지 않음)')
        ok((after.get('stats', {}).get('sentences', 0)) == (before.get('stats', {}).get('sentences', 0)),
           '빈 입력 + 엔터: 완료 문장 수 그대로', after.get('stats'))

        # ── 2. 부분 입력(정확) + 엔터 ─────────────────────────────
        target = pick_sentence(page)
        tlen = len(target)
        head = target[:2]
        before = read_state(page)
        set_input(page, head)
        page.wait_for_timeout(60)
        enter(page)
        page.wait_for_timeout(650)
        after = read_state(page)
        b, a = before.get('stats', {}), after.get('stats', {})
        ok(sentence(page) != target, '부분 입력 + 엔터: 바로 다음 문장으로')
        ok(a.get('sentences', 0) == b.get('sentences', 0) + 1, '부분 입력 + 엔터: 완료 문장 +1', [b.get('sentences'), a.get('sentences')])
        ok(a.get('judged', 0) - b.get('judged', 0) == tlen, '부분 입력 + 엔터: 안 친 칸도 판정에 포함(정확도 왜곡 없음)',
           {'target_len': tlen, 'judged_delta': a.get('judged', 0) - b.get('judged', 0)})
        ok(a.get('correct', 0) - b.get('correct', 0) == 2, '부분 입력 + 엔터: 맞힌 글자 2개만 기록',
           {'correct_delta': a.get('correct', 0) - b.get('correct', 0)})
        earn_delta = sum(after.get('earn', {}).get('days', {}).values()) - sum(before.get('earn', {}).get('days', {}).values())
        full_pay = tlen * 10 + 120          # 다 쳤을 때의 최소 원고료 (단가 10, 완료 보너스 120)
        ok(0 < earn_delta < full_pay, '부분 입력 + 엔터: 원고료는 친 만큼만 (완료 보너스 없음)',
           {'earn_delta': earn_delta, 'full_pay_at_least': full_pay})
        ok(a.get('bestCpm', 0) == b.get('bestCpm', 0), '부분 입력 + 엔터: 최고 타수 기록은 그대로',
           [b.get('bestCpm'), a.get('bestCpm')])
        acc = round(a.get('correct', 0) / max(1, a.get('judged', 0)) * 100, 1)
        ok(acc <= 100 and a.get('correct', 0) <= a.get('judged', 0), '부분 입력 + 엔터: 누적 정확도가 100%를 넘지 않음', acc)
        toast = page.evaluate("document.getElementById('toast').textContent")
        ok('정확도' in toast and '정확도 100%' not in toast, '부분 입력 + 엔터: 결과 토스트에 실제 정확도', toast)

        # ── 2-1. 완료 뒤 2.6초 타이머가 문장을 또 넘기지 않는지 ──
        held = sentence(page)
        held_n = read_state(page).get('stats', {}).get('sentences', 0)
        page.wait_for_timeout(2800)
        ok(sentence(page) == held and read_state(page).get('stats', {}).get('sentences', 0) == held_n,
           '일찍 완료 → 다음 문장: 2.6초 뒤 저절로 또 넘어가지 않음 (타이머 정리)')

        # ── 3. 틀린 글자 + 엔터 ──────────────────────────────────
        target = pick_sentence(page)
        tlen = len(target)
        before = read_state(page)
        set_input(page, 'ㅋㅋ')
        page.wait_for_timeout(60)
        enter(page)
        page.wait_for_timeout(650)
        after = read_state(page)
        b, a = before.get('stats', {}), after.get('stats', {})
        ok(sentence(page) != target, '틀린 글자 + 엔터: 넘어감 (틀려도 넘어가기)')
        ok(a.get('judged', 0) - b.get('judged', 0) == tlen, '틀린 글자 + 엔터: 판정 길이 = 문장 길이')
        ok(a.get('correct', 0) == b.get('correct', 0), '틀린 글자 + 엔터: 맞힌 글자 0')
        page.wait_for_timeout(100)

        # ── 4. 다 친 문장 + 엔터 (2.6초 대기 없이) ───────────────
        target = pick_sentence(page)
        before = read_state(page)
        set_input(page, target)
        page.wait_for_timeout(650)
        mid = read_state(page)
        ok(mid.get('stats', {}).get('sentences', 0) == before.get('stats', {}).get('sentences', 0) + 1,
           '다 친 문장: 입력만으로 자동 완료(기존 동작 유지)')
        enter(page)
        page.wait_for_timeout(650)
        after = read_state(page)
        ok(sentence(page) != target, '다 친 문장 + 엔터: 2.6초 안 기다리고 바로 다음 문장')
        ok(after.get('stats', {}).get('sentences', 0) == mid.get('stats', {}).get('sentences', 0),
           '다 친 문장 + 엔터: 완료를 두 번 세지 않음')

        # ── 5. 이어 누른 엔터가 두 문장을 건너뛰지 않음 ──────────
        cur = pick_sentence(page)
        enter(page)
        page.wait_for_timeout(650)
        ok(sentence(page) == cur, '빈 상태에서 이어 누른 엔터는 무시 (한 번에 한 문장만)')

        # ── 6. 한글 조합 중 엔터 ─────────────────────────────────
        target = pick_sentence(page)
        before = read_state(page)
        page.evaluate("""() => {
            const inp = document.getElementById('qInput');
            inp.focus();
            inp.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
        }""")
        set_input(page, target[:1], composing=True)
        page.evaluate("document.getElementById('qInput').dispatchEvent(new CompositionEvent('compositionupdate', { bubbles: true, data: %r }))" % target[:1])
        enter(page, composing=True)
        page.wait_for_timeout(200)
        ok(sentence(page) == target, '한글 조합 중 엔터: 조합이 끝날 때까지 기다림')
        page.evaluate("document.getElementById('qInput').dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: %r }))" % target[:1])
        page.wait_for_timeout(650)
        after = read_state(page)
        ok(sentence(page) != target, '한글 조합 중 엔터: 조합이 끝나면 완료·넘김 (엔터 한 번)')
        ok(after.get('stats', {}).get('sentences', 0) == before.get('stats', {}).get('sentences', 0) + 1,
           '한글 조합 중 엔터: 완료 문장 +1')

        # ── 7. 화면 숫자에 NaN·음수 없음 ────────────────────────
        metrics = page.evaluate("""() => ['qCpm', 'qAcc', 'qTime'].map(id => document.getElementById(id).textContent)""")
        ok(all(m and m.upper() != 'NAN' and not m.startswith('-') for m in metrics), '화면 지표에 NaN·음수 없음', metrics)

        ok(not errors, '콘솔 오류 0', errors[:3])
        browser.close()

    srv.shutdown()
    if fail:
        print('\n%d FAIL' % fail)
        sys.exit(1)
    print('\n엔터 완료·넘김 점검 ALL PASS')

if __name__ == '__main__':
    main()
