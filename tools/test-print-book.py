#!/usr/bin/env python3
"""온기 타자 — '책 문장' + '인쇄 / 따라쓰기(필사 노트)' 자동 검수 (Playwright)

한 번에 확인하는 것
  · 6개 카테고리(전체·힐링 문장·명언·내 문장·책 문장·★ 즐겨찾기) 전환과 빈 상태 안내
  · 책 문장 추가(단건) · 여러 줄 일괄 붙여넣기 · 편집 · 삭제 · 즐겨찾기 · 오늘의 추천
  · 책 페이지 사진 위 형광펜 드래그 → 선택 영역만 크롭 OCR(Tesseract.js kor+eng) → 전체 사진 OCR
  · .txt(UTF-8/CP949) · .csv(노션) · .md(노션) · .pdf(텍스트) · 스캔 PDF(→드래그 OCR) 불러오기 미리보기
  · 인쇄/따라쓰기 모달: 카테고리 자동 반영, 쓰기 방식 3종, 문장 수, 글씨 크기, 순서 섞기, 책 제목별 고르기
  · A4 PDF 실제 출력 검사(pypdf): 헤더·페이지 크기·문장 카드가 페이지 중간에서 잘리지 않는지·UI 숨김
  · 인쇄 버튼 동작: 웹=window.print / PC(.exe)=Electron IPC(printPaper·printPDF)
  · 콘솔·페이지 오류 0건

사용: python3 tools/test-print-book.py [--root 폴더] [--mode auto|web|pc] [--out 폴더] [--port 8933]
필요: playwright(chromium) · pypdf · PIL · PyMuPDF(fitz) · 한글 폰트(OCR/PDF 시험지용, 없으면 해당 항목 건너뜀)
"""
import argparse
import json
import os
import pathlib
import re
import sys
import tempfile
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

KEY = 'studytype_open_v2_k91f'
SAFE_ID = re.compile(r'[^0-9A-Za-z가-힣._-]+')

PC_MOCK = r"""
window.__pcPrint = { paper: 0, pdf: [] };
window.typingWidget = {
  isDesktop: true, platform: 'win32',
  minimize(){}, close(){}, hide(){}, quit(){}, reload(){},
  setOpacity(){ return Promise.resolve(1); },
  setBackground(){ return Promise.resolve(true); },
  togglePin(){ return Promise.resolve(false); }, setPin(){ return Promise.resolve(false); },
  isPinned(){ return Promise.resolve(false); }, onPinChanged(){},
  getWidgetState(){ return Promise.resolve({ preset: 'standard', pinned: false, version: '1.1.1',
    isPackaged: false, bounds: null, platform: 'win32' }); },
  setPreset(p){ return Promise.resolve(p); }, onPreset(){},
  checkUpdate(){ return Promise.resolve({ ok: true }); },
  downloadUpdate(){ return Promise.resolve({ ok: true }); },
  installUpdate(){ return Promise.resolve({ ok: true }); },
  onUpdate(){}, ready(){}, version(){ return Promise.resolve('1.1.1'); }, onFocused(){},
  printPaper(){ window.__pcPrint.paper += 1; },
  printPDF(name){ window.__pcPrint.pdf.push(String(name || '')); return Promise.resolve({ ok: true, path: 'X:/' + name }); }
};
"""

fail = 0
passes = 0


def ok(cond, msg, extra=None):
    global fail, passes
    print(('PASS ' if cond else 'FAIL ') + msg + ('' if cond or extra is None else ' → ' + json.dumps(extra, ensure_ascii=False)[:300]))
    if cond:
        passes += 1
    else:
        fail += 1


def make_handler(root):
    class H(SimpleHTTPRequestHandler):
        def __init__(self, *a, **kw):
            super().__init__(*a, directory=str(root), **kw)

        def log_message(self, *a):
            pass
    return H


def find_korean_font():
    for p in ['/workspace/NanumGothic-Bold.ttf', '/workspace/NanumGothic-Regular.ttf',
              '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Bold.otf',
              '/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.otf',
              'C:/Windows/Fonts/malgunbd.ttf', 'C:/Windows/Fonts/malgun.ttf']:
        if pathlib.Path(p).exists():
            return p
    return None


def build_fixtures(fx):
    """시험용 책 페이지 사진 · txt · csv · md · pdf(텍스트/스캔)"""
    from PIL import Image, ImageDraw, ImageFont
    font_path = find_korean_font()
    if not font_path:
        return False
    fx.mkdir(parents=True, exist_ok=True)
    img = Image.new('RGB', (1200, 520), '#fdfbf5')
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(font_path, 46)
    d.text((70, 80), '우리는 모두 별을 보며 살아간다.', font=f, fill='#1a1a1a')
    d.text((70, 200), '가장 중요한 것은 눈에 보이지 않아.', font=f, fill='#1a1a1a')
    d.text((70, 320), '그 아이는 아주 작은 목소리로 말했다.', font=f, fill='#1a1a1a')
    img.save(fx / 'bookpage.png')

    (fx / 'notes_utf8.txt').write_text('첫 번째 밑줄 문장이에요.\n\n두 번째 밑줄 문장이에요.\n', encoding='utf-8')
    (fx / 'notes_cp949.txt').write_text('옛 메모장으로 적은 문장 하나.\n옛 메모장으로 적은 문장 둘.\n', encoding='cp949')

    csv = ('\ufeff"이름","밑줄","도서명","작가","쪽수"\n'
           '"어린왕자 노트","사람들은 별이 어디 있는지 알지 못한다, 정말로.","어린 왕자","생텍쥐페리","42"\n'
           '"어린왕자 노트2","""가장 중요한 것은 눈에 보이지 않는다.""","어린 왕자","생텍쥐페리","p.63"\n'
           '"별 헤는 밤","별 하나에 추억과\n별 하나에 사랑과","별 헤는 밤","윤동주",""\n'
           '"메모","","","",""\n')
    (fx / 'notion.csv').write_text(csv, encoding='utf-8')

    md = """# 어린 왕자

Created: 2026년 12월 20일
Tags: #독서, #소설
저자: 생텍쥐페리
Status: 읽는 중

## 밑줄 모음

> 사람들은 별이 어디 있는지 알지 못한다, 정말로.

> 가장 중요한 것은 눈에 보이지 않는다.

- 여우가 말했다. "네가 나를 길들인다면..."
- **우리**는 모두 별을 보며 살아간다.

작성일: 2026-12-20
---
![image.png](image.png)
그냥 문단 줄 하나가 더 있어요.
"""
    (fx / 'notion.md').write_text(md, encoding='utf-8')

    try:
        import pymupdf
    except Exception:
        return True
    if not (fx / 'book.pdf').exists():
        doc = pymupdf.open()
        pages = [
            ['첫째 쪽 문장입니다. 책에서 밑줄 그은 문장을 적어 둡니다.', '두 번째 문장은 이어서 나옵니다.'],
            ['둘째 쪽에는 다른 문장이 있습니다. 이것도 오래 기억하고 싶어요.'],
        ]
        for lines in pages:
            page = doc.new_page(width=420, height=595)
            font = pymupdf.Font(fontfile=font_path)
            tw = pymupdf.TextWriter(page.rect)
            for k, line in enumerate(lines):
                tw.append((50, 100 + k * 50), line, font=font, fontsize=13)
            tw.write_text(page)
        doc.set_metadata({'title': '마음의 문장 노트', 'author': '시험 필자'})
        doc.save(fx / 'book.pdf')
        doc.close()
        scan = pymupdf.open()
        page = scan.new_page(width=420, height=595)
        page.insert_image(pymupdf.Rect(30, 30, 390, 186), filename=str(fx / 'bookpage.png'))  # 1200×520 비율 그대로
        scan.save(fx / 'scanned.pdf')
        scan.close()
    return True


def demo_seed():
    """사용자처럼 '내 문장 100개'가 있는 상태를 흉내 냄 (모두 시험용 일반 문장)"""
    my = [{'id': 'mq%03d' % i, 'text': '오늘도 나를 응원하는 내 문장 %03d번이에요.' % i, 'source': '내 문장', 'url': ''} for i in range(1, 101)]
    return {
        'v': 3,
        'settings': {'theme': 'cream', 'sound': False, 'opacity': 100, 'font': 'm', 'goalCpm': 0, 'payPerChar': 10},
        'stats': {'seconds': 0, 'chars': 0, 'judged': 0, 'correct': 0, 'sentences': 0, 'days': {}, 'bestCpm': 0, 'bestAcc': 0,
                  'modeBest': {}, 'rain': {'slow': 0, 'normal': 0, 'fast': 0}},
        'rainSet': 'daily', 'words': ['테스트'], 'myQuotes': my, 'bookQuotes': [], 'favs': [],
        'practice': {'days': {}}, 'earn': {'total': 0, 'days': {}}
    }


def read_state(page):
    raw = page.evaluate("localStorage.getItem(%r)" % KEY)
    return json.loads(raw) if raw else {}


def screen_text(page, sel):
    return page.evaluate("(s) => { const e = document.querySelector(s); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : ''; }", sel)


def norm_ws(s):
    return re.sub(r'\s+', '', s or '')


def run(args):
    root = pathlib.Path(args.root).resolve()
    mode = args.mode
    html_path = root / 'index.html'
    if mode == 'auto':
        if (root / 'app' / 'index.html').exists() and (root / 'electron').exists():
            mode = 'pc'
        else:
            mode = 'web'
    if mode == 'pc':
        html_path = root / 'app' / 'index.html'
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    tag = 'pc-1.1.1' if mode == 'pc' else 'web-2.5.0'

    tmpdir = pathlib.Path(tempfile.mkdtemp(prefix='warmtype-print-' ))
    fx = pathlib.Path(args.fixtures) if args.fixtures else (tmpdir / 'fixtures')
    have_fixtures = build_fixtures(fx) if not args.fixtures else True

    srv = ThreadingHTTPServer(('127.0.0.1', args.port), make_handler(root))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/%s' % (args.port, 'app/index.html' if mode == 'pc' else 'index.html')
    vw, vh = (460, 680) if mode == 'pc' else (1100, 860)

    errors = []

    def watch(page, bucket=None):
        bucket = errors if bucket is None else bucket

        def on_console(m):
            if m.type == 'error':
                bucket.append('console: ' + m.text)
        page.on('console', on_console)
        page.on('pageerror', lambda e: bucket.append('pageerror: ' + str(e)))

    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        # ════════════════════════════════════════════════════════════════
        # A. 빈 상태 (처음 쓰는 사람) + CDN 오류 안내
        # ════════════════════════════════════════════════════════════════
        ctx0 = browser.new_context(viewport={'width': vw, 'height': vh})
        p0 = ctx0.new_page()
        watch(p0)
        if mode == 'pc':
            p0.add_init_script(PC_MOCK)
        p0.goto(url)
        p0.wait_for_timeout(400)
        p0.click('.tab[data-view="quote"]')
        p0.wait_for_timeout(250)

        filters = p0.eval_on_selector_all('#qFilter button', 'els => els.map(e => e.textContent.trim())')
        ok(filters == ['전체', '힐링 문장', '명언', '내 문장', '책 문장', '⭐ 즐겨찾기'], '카테고리 6개 (책 문장 추가)', filters)
        ok(p0.eval_on_selector('#qAddBook', 'e => e.hidden') is True, '처음엔 ＋ 책 문장 버튼 숨김')
        p0.click('#qFilter button[data-filter="book"]')
        p0.wait_for_timeout(150)
        ok(p0.eval_on_selector('#qAddBook', 'e => !e.hidden'), '책 문장 카테고리에서 ＋ 책 문장 버튼 보임')
        ok('아직 담은 책 문장이 없어요' in screen_text(p0, '#qSentence'), '책 문장 빈 상태 안내', screen_text(p0, '#qSentence')[:40])
        p0.click('#qPrint')
        p0.wait_for_timeout(200)
        ok(p0.eval_on_selector('#printModal', 'e => !e.hidden'), '빈 상태에서도 인쇄 모달 열림')
        ok(p0.eval_on_selector('#printCat button.on', 'e => e.dataset.pcat') == 'book', '인쇄 모달 카테고리 기본값 = 현재 책 문장')
        ok('책 문장' in screen_text(p0, '#printCatInfo') and '없어요' in screen_text(p0, '#printCatInfo'), '책 문장 0개 안내', screen_text(p0, '#printCatInfo'))
        ok(p0.eval_on_selector('#printGo', 'e => e.disabled') and p0.eval_on_selector('#printPdf', 'e => e.disabled'), '문장 0개면 인쇄·PDF 버튼 비활성')
        p0.click('#printCancel')
        p0.wait_for_timeout(100)
        p0.click('#qFilter button[data-filter="fav"]')
        p0.click('#qPrint')
        p0.wait_for_timeout(150)
        ok(p0.eval_on_selector('#printCat button.on', 'e => e.dataset.pcat') == 'fav', '즐겨찾기 선택 후 인쇄 모달 = 즐겨찾기')
        ok('즐겨찾기한 문장이 없어요' in screen_text(p0, '#printCatInfo'), '즐겨찾기 0개 안내')
        ok(p0.eval_on_selector('#printGo', 'e => e.disabled'), '즐겨찾기 0개면 인쇄 버튼 비활성')
        p0.click('#printCancel')

        # CDN이 막혔을 때(오프라인) OCR 안내
        if have_fixtures:
            cdn_errs = []
            watch(p0, cdn_errs)
            p0.route('**/cdn.jsdelivr.net/**', lambda route: route.abort())
            p0.click('#qFilter button[data-filter="book"]')
            p0.click('#qAddBook')
            p0.wait_for_timeout(150)
            p0.set_input_files('#bookOcrFile', str(fx / 'bookpage.png'))
            p0.wait_for_timeout(300)
            ok(p0.eval_on_selector('#bookStage', 'e => !e.hidden'), 'CDN이 막혀도 사진 미리보기(드래그 뷰)는 열림')
            box = p0.eval_on_selector('#bookStageView', 'e => { const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height}; }')
            p0.mouse.move(box['x'] + box['w'] * 0.06, box['y'] + box['h'] * 0.13)
            p0.mouse.down()
            p0.mouse.move(box['x'] + box['w'] * 0.62, box['y'] + box['h'] * 0.28, steps=6)
            p0.mouse.up()
            p0.click('#bookStageOcr')
            p0.wait_for_function("document.getElementById('bookModalNote').textContent.indexOf('직접 복사해 붙여넣어') >= 0 || document.getElementById('bookModalNote').textContent.indexOf('읽지 못했') >= 0", timeout=40000)
            ok(True, 'CDN 실패 시 친절한 안내(직접 붙여넣기)')
            ok(p0.eval_on_selector('#bookOcrBtn', 'e => !e.disabled'), '실패해도 앱·버튼이 멈추지 않음')
            p0.unroute('**/cdn.jsdelivr.net/**')
            p0.click('#bookModalCancel')
            p0.wait_for_timeout(100)
            for i in range(len(errors) - 1, -1, -1):
                if 'ERR_FAILED' in errors[i] or 'Failed to load resource' in errors[i]:
                    errors.pop(i)   # 일부러 CDN을 막았으므로 이 네트워크 오류만 제외
        ctx0.close()

        # ════════════════════════════════════════════════════════════════
        # B. 본 검사 — 내 문장 100개가 있는 상태
        # ════════════════════════════════════════════════════════════════
        ctx = browser.new_context(viewport={'width': vw, 'height': vh})
        page = ctx.new_page()
        watch(page)
        if mode == 'pc':
            page.add_init_script(PC_MOCK)
        page.add_init_script("""(() => { try {
            if (!localStorage.getItem(%r)) localStorage.setItem(%r, JSON.stringify(%s));
        } catch (e) {} })()""" % (KEY, KEY, json.dumps(demo_seed(), ensure_ascii=False)))
        page.goto(url)
        page.wait_for_timeout(450)
        page.click('.tab[data-view="quote"]')
        page.wait_for_timeout(250)
        title0 = page.title()

        ok(screen_text(page, '#qCount') == '1 / 230', '전체 = 힐링62 + 명언68 + 내 문장100 = 230', screen_text(page, '#qCount'))
        page.click('#qFilter button[data-filter="mine"]')
        page.wait_for_timeout(100)
        ok(screen_text(page, '#qCount') == '1 / 100', '내 문장 100개 보존', screen_text(page, '#qCount'))
        page.click('#qFilter button[data-filter="book"]')
        page.wait_for_timeout(100)
        ok(screen_text(page, '#qCount') == '1 / 1' and '아직 담은 책 문장' in screen_text(page, '#qSentence'), '책 문장 처음엔 빈 목록')

        # ── B1. 단건 추가
        page.click('#qAddBook')
        page.wait_for_timeout(150)
        page.fill('#bookModalText', '오늘 읽은 문장을 손으로 적어 봅니다.')
        page.fill('#bookModalTitleInput', '나의 첫 책')
        page.fill('#bookModalAuthor', '홍길동')
        page.fill('#bookModalPage', '7')
        ok(page.inner_text('#bookModalSave') == '담기', '한 줄이면 버튼 = 담기')
        page.click('#bookModalSave')
        page.wait_for_timeout(250)
        ok(screen_text(page, '#qCount') == '1 / 1', '책 문장 1개 담김', screen_text(page, '#qCount'))
        ok(screen_text(page, '#qMeta') == '『나의 첫 책』 · 홍길동 · p.7', '쪽수 자동 p.N + 출처 표기', screen_text(page, '#qMeta'))
        ok('책 문장에 담았어요' in screen_text(page, '#toast'), '담김 토스트')

        # ── B2. 여러 줄 한 번에 붙여넣기 (빈 줄·중복 제외)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        page.fill('#bookModalText', '여러 줄 첫 문장입니다.\n\n여러 줄 둘째 문장입니다.\n여러 줄 첫 문장입니다.\n')
        ok(page.inner_text('#bookModalSave') == '2문장 담기', '여러 줄이면 버튼 = N문장 담기', page.inner_text('#bookModalSave'))
        page.click('#bookModalSave')
        page.wait_for_timeout(250)
        st = read_state(page)
        ok(len(st['bookQuotes']) == 3, '여러 줄 일괄 등록(중복·빈 줄 제외) = 3개', len(st['bookQuotes']))
        ok(screen_text(page, '#qCount').endswith('/ 3'), '책 문장 목록 3개', screen_text(page, '#qCount'))

        # ── B3. 편집
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        page.fill('#bookModalText', '고칠 문장입니다.')
        page.fill('#bookModalTitleInput', '고칠 책')
        page.click('#bookModalSave')
        page.wait_for_timeout(200)
        # 방금 담은 문장이 현재 문장
        ok(screen_text(page, '#qMeta') == '『고칠 책』', '책 제목만 있어도 출처 표기', screen_text(page, '#qMeta'))
        page.click('.chip-edit')
        page.wait_for_timeout(150)
        ok(page.eval_on_selector('#bookModal', 'e => !e.hidden') and page.inner_text('#bookModalTitle') == '책 문장 고치기', '편집 모달 열림')
        ok(page.input_value('#bookModalText') == '고칠 문장입니다.' and page.input_value('#bookModalTitleInput') == '고칠 책', '편집 값 채워짐')
        page.fill('#bookModalText', '고친 문장입니다.')
        page.fill('#bookModalAuthor', '고친 작가')
        page.fill('#bookModalPage', 'p.99')
        page.click('#bookModalSave')
        page.wait_for_timeout(250)
        ok(screen_text(page, '#qSentence').replace('\n', '') == '고친 문장입니다.', '고친 문장 반영', screen_text(page, '#qSentence')[:30])
        ok(screen_text(page, '#qMeta') == '『고칠 책』 · 고친 작가 · p.99', '고친 출처 반영', screen_text(page, '#qMeta'))

        # ── B4. 즐겨찾기 → ★ 즐겨찾기 카테고리
        page.click('#qFav')
        page.wait_for_timeout(150)
        st = read_state(page)
        ok(len(st['favs']) == 1, '책 문장 즐겨찾기 저장', st['favs'])
        page.click('#qFilter button[data-filter="fav"]')
        page.wait_for_timeout(150)
        ok(screen_text(page, '#qCount') == '1 / 1' and '고친 문장입니다' in screen_text(page, '#qSentence'), '즐겨찾기에 책 문장 표시')
        ok(screen_text(page, '#qMeta') == '『고칠 책』 · 고친 작가 · p.99', '즐겨찾기에서도 출처 표기')

        # ── B5. 오늘의 추천 — 책 문장 줄
        page.click('#qFilter button[data-filter="all"]')
        page.wait_for_timeout(100)
        ok(page.eval_on_selector('#dqBook', 'e => !e.hidden'), '책 문장을 담으면 오늘의 추천에 책 문장 줄 표시')
        book_daily = screen_text(page, '#dqBookText')
        ok(len(book_daily) > 0, '오늘의 책 문장 텍스트 있음', book_daily)
        page.click('#dqBook')
        page.wait_for_timeout(200)
        ok(page.eval_on_selector('#qFilter button.on', 'e => e.dataset.filter') == 'book', '오늘의 책 문장 클릭 → 책 문장 카테고리')

        # ── B6. 사진 OCR — 형광펜 드래그 선택 → 선택 영역만 크롭 → 이어 붙이기 → 전체 사진
        if have_fixtures:
            page.click('#qAddBook')
            page.wait_for_timeout(150)
            page.set_input_files('#bookOcrFile', str(fx / 'bookpage.png'))
            page.wait_for_selector('#bookStage:not([hidden])', timeout=8000)
            page.wait_for_timeout(250)
            def drag(x0, y0, x1, y1):
                box = page.eval_on_selector('#bookStageView', 'e => { const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height}; }')
                page.mouse.move(box['x'] + box['w'] * x0, box['y'] + box['h'] * y0)
                page.mouse.down()
                page.mouse.move(box['x'] + box['w'] * ((x0 + x1) / 2), box['y'] + box['h'] * ((y0 + y1) / 2), steps=5)
                page.mouse.move(box['x'] + box['w'] * x1, box['y'] + box['h'] * y1, steps=5)
                page.mouse.up()
                page.wait_for_timeout(150)

            drag(0.06, 0.13, 0.62, 0.28)
            ok(page.eval_on_selector_all('.hl-box', 'els => els.length') == 1, '드래그하면 형광펜 박스 1개')
            ok(page.eval_on_selector('#bookStageOcr', 'e => !e.disabled'), '선택 후 [선택 영역 글자 뽑기] 활성')
            page.screenshot(path=str(out / ('warmtype-%s-book-ocr-stage.png' % tag)))

            t0 = time.time()
            page.click('#bookStageOcr')
            page.wait_for_function("document.getElementById('bookModalNote').textContent.indexOf('선택한 영역에서') >= 0", timeout=120000)
            first = page.input_value('#bookModalText')
            ok('별을 보며' in first and '가장 중요한' not in first, '선택 영역만 크롭 OCR (밑줄 친 첫 문장만 읽음, %.1fs)' % (time.time() - t0), first)
            ok(page.eval_on_selector_all('.hl-box', 'els => els.length') == 0, '읽어 낸 영역 박스는 비워짐')

            drag(0.06, 0.36, 0.62, 0.52)
            page.click('#bookStageOcr')
            page.wait_for_function("document.getElementById('bookModalText').value.indexOf('눈에 보이지 않아') >= 0", timeout=120000)
            both = page.input_value('#bookModalText')
            ok('별을 보며' in both and '눈에 보이지 않아' in both, '두 번째 드래그로 문장을 이어 붙임', both)

            page.click('#bookStageAll')
            page.wait_for_function("document.getElementById('bookModalNote').textContent.indexOf('사진 전체에서') >= 0", timeout=120000)
            full = page.input_value('#bookModalText')
            ok('작은 목소리' in full, '전체 사진 글자 뽑기로 세 번째 줄 추가', full)
            page.fill('#bookModalTitleInput', '어린 왕자')
            page.fill('#bookModalAuthor', '생텍쥐페리')
            page.fill('#bookModalPage', 'p.42')
            before = len(read_state(page)['bookQuotes'])
            page.click('#bookModalSave')
            page.wait_for_timeout(300)
            after = len(read_state(page)['bookQuotes'])
            ok(after == before + 3, 'OCR로 읽은 3줄이 책 문장에 담김', [before, after])
            ok(screen_text(page, '#qMeta') == '『어린 왕자』 · 생텍쥐페리 · p.42', 'OCR 문장에도 책 출처 기록')

        # ── B7. 파일 불러오기 — .txt(UTF-8/CP949)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        page.set_input_files('#bookTxtFile', str(fx / 'notes_utf8.txt'))
        page.wait_for_timeout(300)
        ok('첫 번째 밑줄 문장이에요.' in page.input_value('#bookModalText') and '두 번째 밑줄 문장이에요.' in page.input_value('#bookModalText'), '.txt UTF-8 불러오기 (빈 줄 제외)')
        ok('2줄을 불러왔어요' in screen_text(page, '#bookModalNote'), '.txt 안내 문구')
        page.fill('#bookModalText', '')
        page.set_input_files('#bookTxtFile', str(fx / 'notes_cp949.txt'))
        page.wait_for_timeout(250)
        ok('옛 메모장으로 적은 문장 하나.' in page.input_value('#bookModalText'), '.txt CP949(윈도우 메모장)도 깨지지 않음')
        page.fill('#bookModalTitleInput', '메모장 책')
        page.click('#bookModalSave')
        page.wait_for_timeout(250)
        st = read_state(page)
        ok(len([q for q in st['bookQuotes'] if q.get('title') == '메모장 책']) == 2, '.txt 2줄을 책 문장에 담음')

        # ── B8. .csv (노션 독자 기록장)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        page.set_input_files('#bookTxtFile', str(fx / 'notion.csv'))
        page.wait_for_selector('#bookImport:not([hidden])', timeout=8000)
        page.wait_for_timeout(150)
        info = screen_text(page, '#bookImportTitle')
        note = screen_text(page, '#bookImportNote')
        rows = page.evaluate("Array.from(document.querySelectorAll('#bookImportList .bi-row')).map(r => ({t:r.querySelector('.bi-text').value, ti:r.querySelector('.bi-title').value, a:r.querySelector('.bi-author').value, p:r.querySelector('.bi-page').value}))")
        ok(len(rows) == 3, '.csv에서 3문장 읽음 (빈 문장 행 제외)', info)
        ok("문장 ← ‘밑줄’" in note and "책 제목 ← ‘도서명’" in note and "저자 ← ‘작가’" in note and "쪽수 ← ‘쪽수’" in note, '.csv 컬럼 자동 매핑(한글)', note)
        ok(rows[0]['t'] == '사람들은 별이 어디 있는지 알지 못한다, 정말로.' and rows[0]['ti'] == '어린 왕자' and rows[0]['a'] == '생텍쥐페리' and rows[0]['p'] == '42', '.csv 따옴표·내부 쉼표 안전 파싱 + 필드', rows[0])
        ok(rows[1]['t'] == '"가장 중요한 것은 눈에 보이지 않는다."', '.csv 이중 따옴표 처리', rows[1]['t'])
        ok(rows[2]['t'] == '별 하나에 추억과 별 하나에 사랑과', '.csv 셀 안 줄바꿈 안전 처리', rows[2]['t'])
        page.screenshot(path=str(out / ('warmtype-%s-book-import-csv.png' % tag)))
        # 미리보기에서 편집·체크 해제
        page.fill('#bookImportList .bi-row:nth-child(1) .bi-page', 'p.44')
        page.uncheck('#bookImportList .bi-row:nth-child(3) .bi-check')
        ok(page.inner_text('#bookImportSave') == '선택한 2문장 담기', '체크 해제 → 버튼 문장 수 갱신', page.inner_text('#bookImportSave'))
        before = len(read_state(page)['bookQuotes'])
        page.click('#bookImportSave')
        page.wait_for_timeout(300)
        st = read_state(page)
        added = st['bookQuotes'][before:]
        ok(len(added) == 2 and added[0]['page'] == 'p.44' and added[0]['title'] == '어린 왕자', '.csv 미리보기에서 고친 쪽수·체크한 2문장만 저장', added)
        ok(not any('별 하나에' in q['text'] for q in added), '체크 해제한 줄은 담기지 않음')

        # ── B8b. 머리글 없는 한 컬럼 .csv → 모든 줄을 문장으로 (첫 줄을 헤더로 먹지 않음)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        one_csv = '첫 줄 문장입니다.\n둘째 줄 문장입니다.\n'
        page.set_input_files('#bookTxtFile', {'name': 'onecol.csv', 'mimeType': 'text/csv', 'buffer': one_csv.encode('utf-8')})
        page.wait_for_selector('#bookImport:not([hidden])', timeout=8000)
        page.wait_for_timeout(150)
        rows1 = page.evaluate("Array.from(document.querySelectorAll('#bookImportList .bi-row')).map(r => r.querySelector('.bi-text').value)")
        ok(rows1 == ['첫 줄 문장입니다.', '둘째 줄 문장입니다.'], '머리글 없는 한 컬럼 .csv → 첫 줄까지 문장으로 읽음', rows1)
        page.click('#bookImportCancel')
        page.wait_for_timeout(100)
        page.click('#bookModalCancel')
        page.wait_for_timeout(120)

        # ── B9. .md (노션 마크다운)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        page.set_input_files('#bookTxtFile', str(fx / 'notion.md'))
        page.wait_for_selector('#bookImport:not([hidden])', timeout=8000)
        page.wait_for_timeout(150)
        rows = page.evaluate("Array.from(document.querySelectorAll('#bookImportList .bi-row')).map(r => ({t:r.querySelector('.bi-text').value, ti:r.querySelector('.bi-title').value, a:r.querySelector('.bi-author').value}))")
        note = screen_text(page, '#bookImportNote')
        ok(len(rows) == 2, '.md에서 인용구(> ...) 2개 우선 추출', [r['t'] for r in rows])
        ok(all(r['ti'] == '어린 왕자' for r in rows), '.md # 제목 → 책 제목 후보', rows[0]['ti'])
        ok(all(r['a'] == '생텍쥐페리' for r in rows), '.md 저자: 메타데이터 추출')
        ok('인용구 2개' in note, '.md 안내에 추출 방식 표시', note)
        ok(not any('Created' in r['t'] or '작성일' in r['t'] or 'Status' in r['t'] or 'Tags' in r['t'] or 'image.png' in r['t'] for r in rows), '.md 메타데이터·이미지 줄 걸러냄')
        page.click('#bookImportSave')
        page.wait_for_timeout(250)
        st = read_state(page)
        ok(sum(1 for q in st['bookQuotes'] if q['text'].startswith('사람들은 별이 어디 있는지 알지 못한다, 정말로.') and q.get('title') == '어린 왕자') >= 1, '.md 2문장 저장')

        # ── B9b. 인용구·불릿이 없는 .md → 의미 있는 문단 줄 (메타데이터 줄은 걸러냄)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        para_md = '# 작은 습관\n\n작성일: 2026-12-25\n태그: #습관\n\n아주 작은 습관이 결국 우리의 하루를 만든다.\n이 문장은 그냥 문단 줄입니다.\n'
        page.set_input_files('#bookTxtFile', {'name': 'para.md', 'mimeType': 'text/markdown', 'buffer': para_md.encode('utf-8')})
        page.wait_for_selector('#bookImport:not([hidden])', timeout=8000)
        page.wait_for_timeout(150)
        rows_p = page.evaluate("Array.from(document.querySelectorAll('#bookImportList .bi-row')).map(r => ({t: r.querySelector('.bi-text').value, ti: r.querySelector('.bi-title').value}))")
        ok(len(rows_p) == 2 and all(r['ti'] == '작은 습관' for r in rows_p), '.md 인용구·불릿 없으면 문단 줄 추출 + # 제목', rows_p)
        ok(all('작성일' not in r['t'] and '태그' not in r['t'] for r in rows_p), '.md 문단 모드에서도 메타데이터 줄 제외')
        page.click('#bookImportCancel')
        page.wait_for_timeout(100)
        page.click('#bookModalCancel')
        page.wait_for_timeout(120)

        # ── B10. .pdf (텍스트 추출 + p.N + 미리보기)
        page.click('#qAddBook')
        page.wait_for_timeout(120)
        t0 = time.time()
        page.set_input_files('#bookTxtFile', str(fx / 'book.pdf'))
        page.wait_for_selector('#bookImport:not([hidden])', timeout=60000)
        page.wait_for_timeout(200)
        rows = page.evaluate("Array.from(document.querySelectorAll('#bookImportList .bi-row')).map(r => ({t:r.querySelector('.bi-text').value, ti:r.querySelector('.bi-title').value, a:r.querySelector('.bi-author').value, p:r.querySelector('.bi-page').value}))")
        note = screen_text(page, '#bookImportNote')
        ok(len(rows) >= 4, '.pdf 텍스트를 쪽별 문장으로 분리 (%.1fs)' % (time.time() - t0), [r['t'] for r in rows])
        ok(all(r['p'] in ('p.1', 'p.2') for r in rows) and any(r['p'] == 'p.1' for r in rows) and any(r['p'] == 'p.2' for r in rows), '.pdf 쪽 번호 p.N 자동 후보', [r['p'] for r in rows])
        ok(all(r['ti'] == '마음의 문장 노트' for r in rows), '.pdf 문서 제목 → 책 제목 후보', rows[0]['ti'])
        ok(any('첫째 쪽 문장입니다.' in r['t'] for r in rows), '.pdf 문장 분리(마침표 기준)', rows[0]['t'])
        ok('PDF 2쪽' in note and 'p.N' in note, '.pdf 안내 문구', note)
        page.uncheck('#bookImportList .bi-row:nth-child(1) .bi-check')
        want = len(rows) - 1
        ok(page.inner_text('#bookImportSave') == '선택한 %d문장 담기' % want, '.pdf 미리보기 체크 해제 반영', page.inner_text('#bookImportSave'))
        before = len(read_state(page)['bookQuotes'])
        page.click('#bookImportSave')
        page.wait_for_timeout(300)
        ok(len(read_state(page)['bookQuotes']) == before + want, '.pdf 선택 문장 일괄 저장')

        # ── B11. 스캔 PDF → 1쪽을 사진처럼 → 드래그 OCR로 연결
        if have_fixtures:
            page.click('#qAddBook')
            page.wait_for_timeout(120)
            page.set_input_files('#bookTxtFile', str(fx / 'scanned.pdf'))
            page.wait_for_selector('#bookStage:not([hidden])', timeout=60000)
            page.wait_for_timeout(400)
            ok('스캔본' in screen_text(page, '#bookModalNote'), '글자 없는 PDF → 스캔본 안내 + 드래그 뷰 연결', screen_text(page, '#bookModalNote')[:50])
            nat = page.eval_on_selector('#bookStageImg', 'e => [e.naturalWidth, e.naturalHeight]')
            ok(nat[0] > 500 and nat[1] > 500, '스캔 PDF 1쪽이 이미지로 렌더링됨', nat)
            box = page.eval_on_selector('#bookStageView', 'e => { const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height}; }')
            page.mouse.move(box['x'] + box['w'] * 0.11, box['y'] + box['h'] * 0.085)
            page.mouse.down()
            page.mouse.move(box['x'] + box['w'] * 0.59, box['y'] + box['h'] * 0.122, steps=6)
            page.mouse.up()
            page.wait_for_timeout(150)
            ok(page.eval_on_selector_all('.hl-box', 'els => els.length') == 1, '스캔 PDF 위 드래그 형광펜 박스')
            page.click('#bookStageOcr')
            page.wait_for_function("document.getElementById('bookModalNote').textContent.indexOf('선택한 영역에서') >= 0", timeout=120000)
            got = page.input_value('#bookModalText')
            ok('별을 보며' in got, '스캔 PDF 위 선택 영역 OCR 성공', got)
            page.click('#bookModalCancel')
            page.wait_for_timeout(100)

        # ── B12. 삭제
        page.click('#qFilter button[data-filter="book"]')
        page.wait_for_timeout(100)
        before = len(read_state(page)['bookQuotes'])
        page.click('.chip-edit')
        page.wait_for_timeout(150)
        page.click('#bookModalDelete')
        page.wait_for_timeout(150)
        ok('이 책 문장을 지울까요' in screen_text(page, '#confirmModal'), '삭제 확인 대화상자')
        page.click('#confirmOk')
        page.wait_for_timeout(250)
        ok(len(read_state(page)['bookQuotes']) == before - 1, '책 문장 삭제', [before, len(read_state(page)['bookQuotes'])])
        ok('책 문장에서 지웠어요' in screen_text(page, '#toast'), '삭제 토스트')
        # 즐겨찾기해 둔 문장이 삭제됐을 수 있으니, 남은 문장 하나를 다시 즐겨찾기 (인쇄 즐겨찾기 검사용)
        page.click('#qFilter button[data-filter="fav"]')
        page.wait_for_timeout(120)
        if '아직 즐겨찾기한 문장이 없어요' in screen_text(page, '#qSentence'):
            page.click('#qFilter button[data-filter="book"]')
            page.wait_for_timeout(120)
            if page.eval_on_selector('#qFav', 'e => e.textContent').strip() == '☆':
                page.click('#qFav')
                page.wait_for_timeout(150)
        st_fav = read_state(page)
        ok(len(st_fav['favs']) >= 1, '즐겨찾기 유지/재등록', len(st_fav['favs']))

        # ════════════════════════════════════════════════════════════════
        # C. 인쇄 / 따라쓰기
        # ════════════════════════════════════════════════════════════════
        st = read_state(page)
        nbooks = len(st['bookQuotes'])
        nall = 130 + 100 + nbooks

        def open_print(cat):
            page.click('#qFilter button[data-filter="%s"]' % cat)
            page.wait_for_timeout(120)
            page.click('#qPrint')
            page.wait_for_timeout(200)

        page.click('#qFilter button[data-filter="fav"]')
        page.wait_for_timeout(120)
        fav_n = int(screen_text(page, '#qCount').split('/')[1].strip())
        expect = {'all': nall, 'warm': 62, 'quote': 68, 'mine': 100, 'book': nbooks, 'fav': fav_n}
        labels = {'all': '전체', 'warm': '힐링 문장', 'quote': '명언', 'mine': '내 문장', 'book': '책 문장', 'fav': '즐겨찾기'}
        for cat in ['all', 'warm', 'quote', 'mine', 'book', 'fav']:
            open_print(cat)
            on = page.eval_on_selector('#printCat button.on', 'e => e.dataset.pcat')
            cnt = page.eval_on_selector_all('#printPreview .ps-item', 'els => els.length')
            head = screen_text(page, '#printPreview .ps-cat')
            ok(on == cat, '인쇄 모달 카테고리 자동 반영: ' + cat, on)
            ok(cnt == min(20, expect[cat]), '기본 20개(또는 전체) 인쇄 목록: %s = %d' % (cat, cnt), cnt)
            ok(head == labels[cat], '미리보기 헤더 카테고리: ' + head, head)
            page.click('#printCancel')
            page.wait_for_timeout(80)

        # 전체 인쇄 모달에서 옵션 바꾸기
        open_print('book')
        page.screenshot(path=str(out / ('warmtype-%s-print-modal.png' % tag)))
        ok(page.eval_on_selector('#printBookBlock', 'e => !e.hidden'), '책 문장 선택 시 책 제목 고르기 표시')
        opts = page.eval_on_selector_all('#printBookPick option', 'els => els.map(e => e.value)')
        ok(opts[0] == 'all' and len(opts) >= 5, '책 제목 목록(전체 책 + 제목별)', opts)
        # 책 제목별 고르기
        a_title = next(o for o in opts if o == '어린 왕자')
        page.select_option('#printBookPick', a_title)
        page.wait_for_timeout(150)
        want = sum(1 for q in st['bookQuotes'] if (q.get('title') or '').strip() == a_title)
        cnt = page.eval_on_selector_all('#printPreview .ps-item', 'els => els.length')
        tags = page.eval_on_selector_all('#printPreview .ps-tag', 'els => els.map(e => e.textContent)')
        ok(cnt == want, '책 제목별 필터: 어린 왕자 = %d문장' % want, cnt)
        ok(all('책 문장' in t and '『어린 왕자』' in t and '생텍쥐페리' in t for t in tags) and any(re.search(r'p\.\d+', t) for t in tags), '인쇄 태그에 책 제목·저자·쪽수', tags[:4])
        page.select_option('#printBookPick', 'all')
        page.wait_for_timeout(120)

        # 문장 수
        for ckey, want in [('10', 10), ('30', 30), ('all', nbooks)]:
            if nbooks < 10 and ckey != 'all':
                continue
            page.click('#printCount button[data-pcount="%s"]' % ckey)
            page.wait_for_timeout(120)
            c = page.eval_on_selector_all('#printPreview .ps-item', 'els => els.length')
            ok(c == min(want, nbooks), '문장 수 %s개 → %d' % (ckey, c), c)

        # 쓰기 방식 3종
        page.click('#printCount button[data-pcount="all"]')
        page.wait_for_timeout(120)
        page.click('#printMode button[data-pmode="trace"]')
        page.wait_for_timeout(150)
        s = page.evaluate("""() => ({
            items: document.querySelectorAll('#printPreview .ps-item').length,
            trace: document.querySelectorAll('#printPreview .ps-body > .ps-trace').length,
            orig: document.querySelectorAll('#printPreview .ps-body > .ps-orig').length,
            writes: document.querySelectorAll('#printPreview .ps-writes i').length })""")
        ok(s['items'] == nbooks and s['trace'] == nbooks and s['orig'] == 0 and s['writes'] == 0, '흐린 글씨 따라쓰기 구조', s)
        page.click('#printMode button[data-pmode="copy"]')
        page.wait_for_timeout(150)
        s = page.evaluate("""() => ({
            items: document.querySelectorAll('#printPreview .ps-item').length,
            trace: document.querySelectorAll('#printPreview .ps-body > .ps-trace').length,
            orig: document.querySelectorAll('#printPreview .ps-body > .ps-orig').length,
            writes: document.querySelectorAll('#printPreview .ps-writes i').length,
            per: Array.from(document.querySelectorAll('#printPreview .ps-item')).map(it => it.querySelectorAll('.ps-writes i').length) })""")
        ok(s['orig'] == nbooks and s['trace'] == 0 and s['writes'] >= nbooks and all(1 <= x <= 2 for x in s['per']), '보고 아래에 쓰기 구조(원문 + 빈 줄 1~2줄)', {'writes': s['writes'], 'per': s['per']})
        page.click('#printMode button[data-pmode="both"]')
        page.wait_for_timeout(150)
        s = page.evaluate("""() => ({
            trace: document.querySelectorAll('#printPreview .ps-body > .ps-trace').length,
            orig: document.querySelectorAll('#printPreview .ps-body > .ps-orig').length,
            writes: document.querySelectorAll('#printPreview .ps-writes i').length })""")
        ok(s['trace'] == nbooks and s['orig'] == 0 and s['writes'] == nbooks, '둘 다(따라쓰기 1줄 + 빈 줄 1줄) 구조', s)

        # 글씨 크기
        page.click('#printSize button[data-psize="l"]')
        page.wait_for_timeout(120)
        ok(page.eval_on_selector('#printPreview .ps-sheet', 'e => e.classList.contains("sz-l")'), '글씨 크기 크게 → sz-l')
        page.click('#printSize button[data-psize="m"]')
        page.wait_for_timeout(120)
        ok(page.eval_on_selector('#printPreview .ps-sheet', 'e => e.classList.contains("sz-m")'), '글씨 크기 보통 → sz-m')

        # 순서 섞기
        page.click('#printCat button[data-pcat="warm"]')
        page.click('#printCount button[data-pcount="all"]')
        page.wait_for_timeout(180)
        warm_all = page.eval_on_selector_all('#printPreview .ps-body > .ps-trace', 'els => els.map(e => e.textContent)')
        page.click('#printCount button[data-pcount="30"]')
        page.wait_for_timeout(150)
        before_order = page.eval_on_selector_all('#printPreview .ps-body > .ps-trace', 'els => els.map(e => e.textContent)')
        page.check('#printShuffle')
        page.wait_for_timeout(150)
        after_order = page.eval_on_selector_all('#printPreview .ps-body > .ps-trace', 'els => els.map(e => e.textContent)')
        ok(len(after_order) == 30 and len(set(after_order)) == 30 and all(t in warm_all for t in after_order), '순서 섞기: 62문장 중 무작위 30문장(중복 없음)',
           {'before': len(before_order), 'after': len(after_order), 'pool': len(warm_all)})
        ok(set(after_order) <= set(warm_all), '순서 섞기: 힐링 문장 안에서만 고름')
        ok('순서 섞음' in screen_text(page, '#printPreviewMeta'), '미리보기 표시에 순서 섞음')
        if after_order == before_order:
            page.uncheck('#printShuffle')
            page.check('#printShuffle')
            page.wait_for_timeout(150)
            after_order = page.eval_on_selector_all('#printPreview .ps-body > .ps-trace', 'els => els.map(e => e.textContent)')
        ok(after_order != before_order, '순서 섞기: 실제로 다른 순서', after_order[:2])
        page.uncheck('#printShuffle')
        page.wait_for_timeout(120)

        # 인쇄 버튼 동작 (웹 vs PC)
        if mode == 'web':
            page.evaluate("""() => {
                window.__printed = 0; window.__printTitle = '';
                window.print = function () {
                    window.__printed += 1;
                    window.__printTitle = document.title;
                    window.dispatchEvent(new Event('afterprint'));
                };
            }""")
            page.click('#printGo')
            page.wait_for_timeout(200)
            r = page.evaluate("({n: window.__printed, t: window.__printTitle, title: document.title})")
            ok(r['n'] == 1, '🖨️ 인쇄하기 → window.print() 1회', r['n'])
            ok(r['t'].startswith('온기 타자 필사 노트 - 힐링 문장'), '인쇄 중 문서 제목 = 필사 노트 이름', r['t'])
            ok(r['title'] == title0, '인쇄 뒤 문서 제목 원래대로', r['title'])
            page.click('#printPdf')
            page.wait_for_timeout(200)
            r = page.evaluate("({n: window.__printed, toast: document.getElementById('toast').textContent})")
            ok(r['n'] == 2 and 'PDF로 저장' in r['toast'], '📄 PDF로 저장(웹) → 인쇄 창 + PDF로 저장 안내', r)
            page.click('#printCancel')
        else:
            page.click('#printGo')
            page.wait_for_timeout(150)
            page.click('#printPdf')
            page.wait_for_timeout(250)
            r = page.evaluate("window.__pcPrint")
            ok(r['paper'] == 1, 'PC: 🖨️ 인쇄하기 → Electron printPaper IPC', r)
            ok(len(r['pdf']) == 1 and r['pdf'][0].startswith('온기 타자 필사 노트 - 힐링 문장') and r['pdf'][0].endswith('.pdf'), 'PC: 📄 PDF로 저장 → printPDF IPC(파일 이름)', r['pdf'])
            ok('PDF로 저장했어요' in screen_text(page, '#toast'), 'PC: PDF 저장 토스트')
            page.click('#printCancel')

        # ── C2. @media print / A4 PDF 품질
        def make_pdf(cat, mode_key, count_key, size_key='m', fname=None, shuffle=False):
            open_print(cat)
            page.click('#printCount button[data-pcount="%s"]' % count_key)
            page.click('#printMode button[data-pmode="%s"]' % mode_key)
            page.click('#printSize button[data-psize="%s"]' % size_key)
            if shuffle:
                page.check('#printShuffle')
            page.wait_for_timeout(180)
            page.emulate_media(media='print')
            page.wait_for_timeout(550)
            css = page.evaluate("""() => {
                const cs = (sel) => getComputedStyle(document.querySelector(sel));
                const app = document.getElementById('app');
                const sheet = document.getElementById('printSheet');
                const item = document.querySelector('#printSheet .ps-item');
                return {
                    appDisplay: getComputedStyle(app).display,
                    sheetDisplay: getComputedStyle(sheet).display,
                    bodyBg: getComputedStyle(document.body).backgroundColor,
                    itemBreak: item ? getComputedStyle(item).breakInside : '',
                    itemCount: document.querySelectorAll('#printSheet .ps-item').length,
                    previewVisible: getComputedStyle(document.getElementById('printPreview')).display,
                };
            }""")
            pdf_path = out / (fname or ('warmtype-%s-print-%s-%s.pdf' % (tag, cat, mode_key)))
            page.pdf(path=str(pdf_path), format='A4', print_background=True, prefer_css_page_size=True)
            page.emulate_media(media='screen')
            page.wait_for_timeout(120)
            page.click('#printCancel')
            page.wait_for_timeout(120)
            return css, pdf_path

        css, pdf_book_copy = make_pdf('book', 'copy', 'all')
        ok(css['appDisplay'] == 'none' and css['sheetDisplay'] == 'block', '@media print: 위젯 UI 숨기고 #printSheet만 표시', css)
        ok(css['itemBreak'] == 'avoid', '문장 카드 break-inside: avoid', css['itemBreak'])
        ok(css['itemCount'] == nbooks and css['bodyBg'] in ('rgb(255, 255, 255)', 'rgba(0, 0, 0, 0)'), '@media print: 흰 배경 + 책 문장 전체', css)

        # pypdf로 실제 PDF 검사
        try:
            from pypdf import PdfReader
        except Exception:
            PdfReader = None
        if PdfReader and pdf_book_copy.exists():
            rd = PdfReader(str(pdf_book_copy))
            ok(len(rd.pages) >= 1, '책 문장 PDF 생성 (%d쪽)' % len(rd.pages), len(rd.pages))
            mb = rd.pages[0].mediabox
            ok(abs(float(mb.width) - 595.3) < 2 and abs(float(mb.height) - 841.9) < 2, 'PDF 쪽 크기 A4 (595×842pt)', [float(mb.width), float(mb.height)])
            full = norm_ws('\n'.join((pg.extract_text() or '') for pg in rd.pages))
            ok('온기타자필사노트' in full, 'PDF 헤더: 온기 타자 필사 노트')
            ok('책문장' in full and str(nbooks) in full, 'PDF 헤더: 카테고리(책 문장) · 문장 수')
            today = time.strftime('%Y년 %-m월 %-d일') if os.name != 'nt' else None
            if not today:
                today = time.strftime('%Y년') + str(int(time.strftime('%m'))) .lstrip('0') + '월'
            ok(('년' in full and '월' in full and '요일' in full), 'PDF 헤더: 날짜')
            ok('산성비' not in full and '오늘의추천' not in full and '설정' not in full, 'PDF에 위젯 UI(산성비·오늘의 추천·설정) 없음')
            ok('『어린왕자』' in full and 'p.42' in full, 'PDF에 책 제목·쪽수 출처 표기')
            # 문장 카드가 페이지 중간에서 잘리지 않았는지: 각 문장이 한 쪽 안에 온전히 존재
            by_book = []
            seen_txt = set()
            for q in st['bookQuotes']:
                if q['text'] in seen_txt:
                    continue
                seen_txt.add(q['text'])
                by_book.append(q)
            pages_txt = [norm_ws(pg.extract_text() or '') for pg in rd.pages]
            whole = 0
            split = []
            for q in by_book:
                t = norm_ws(q['text'])[:40]
                if any(t and t in pt for pt in pages_txt):
                    whole += 1
                else:
                    split.append(q['text'][:20])
            ok(whole == len(by_book) and not split, '모든 책 문장 카드가 페이지 안에서 온전함 (중간 잘림 0)', {'whole': whole, 'total': len(by_book), 'split': split})
            # 태그(번호·출처) 확인
            ok('01' in full and '책문장·' in full.replace(' ', ''), 'PDF 각 항목 번호·태그 표시')

        # 다른 장면 PDF
        css2, pdf_all_both = make_pdf('all', 'both', '10', 'm', fname=('warmtype-%s-print-all-both-10.pdf' % tag))
        if PdfReader:
            rd2 = PdfReader(str(pdf_all_both))
            t2 = norm_ws('\n'.join((pg.extract_text() or '') for pg in rd2.pages))
            ok('전체' in t2 and '모두따라쓰기' in t2 or '둘다' in t2, '전체·둘 다 PDF 헤더', '전체' in t2)
            ok(str(nall) in t2, '전체 문장 수 표시', nall)
        css3, pdf_warm_l = make_pdf('warm', 'trace', '10', 'l', fname=('warmtype-%s-print-warm-trace-large-10.pdf' % tag))
        # 장면별 미리보기(모달) 스크린샷
        open_print('book')
        page.click('#printCount button[data-pcount="all"]')
        page.click('#printMode button[data-pmode="copy"]')
        page.wait_for_timeout(200)
        page.screenshot(path=str(out / ('warmtype-%s-print-modal-book-copy.png' % tag)))
        page.click('#printCancel')

        # 실물 PDF 첫 쪽 렌더 미리보기 (검수용 PNG)
        try:
            import pymupdf
            for pdf_file in [pdf_book_copy, pdf_all_both, pdf_warm_l]:
                if pdf_file.exists():
                    doc = pymupdf.open(str(pdf_file))
                    for pno in range(min(2, doc.page_count)):
                        pix = doc.load_page(pno).get_pixmap(dpi=110)
                        pix.save(str(pdf_file.with_name(pdf_file.stem + ('-p%d.png' % (pno + 1)))))
                    doc.close()
        except Exception as e:
            print('  (PDF PNG 미리보기 생략: %s)' % e)

        # ── C3. 작은 창(표준 460×680)에서 모달이 화면 안에 들어오는지
        page.click('#qFilter button[data-filter="book"]')
        page.wait_for_timeout(100)
        page.click('#qPrint')
        page.wait_for_timeout(200)
        box = page.eval_on_selector('#printModal', 'e => { const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height, vw: innerWidth, vh: innerHeight}; }')
        ok(box['x'] >= -1 and box['y'] >= -1 and box['x'] + box['w'] <= box['vw'] + 1 and box['y'] + box['h'] <= box['vh'] + 1, '표준 창에서 인쇄 모달이 화면 안에 들어옴', [round(box[k]) for k in ('x', 'y', 'w', 'h', 'vw', 'vh')])
        page.screenshot(path=str(out / ('warmtype-%s-print-modal-narrow.png' % tag)))
        page.click('#printCancel')

        # 넓게(820×620) 창에서도 확인 (PC 앱)
        if mode == 'pc':
            page.set_viewport_size({'width': 820, 'height': 620})
            page.wait_for_timeout(250)
            ov = page.evaluate("""() => {
                const tr = document.querySelector('.view.on .toolrow');
                return { sw: tr.scrollWidth, cw: tr.clientWidth, vw: innerWidth,
                         docSw: document.documentElement.scrollWidth };
            }""")
            ok(ov['sw'] <= ov['cw'] + 2 and ov['docSw'] <= ov['vw'], '넓게(820×620)에서 카테고리·도구 줄 넘침 없음', ov)
            page.click('#qPrint')
            page.wait_for_timeout(200)
            box = page.eval_on_selector('#printModal', 'e => { const r = e.getBoundingClientRect(); return {x:r.x, y:r.y, w:r.width, h:r.height, vw: innerWidth, vh: innerHeight}; }')
            ok(box['x'] >= -1 and box['y'] >= -1 and box['x'] + box['w'] <= box['vw'] + 1 and box['y'] + box['h'] <= box['vh'] + 1, '넓게 창에서도 인쇄 모달이 화면 안에 들어옴', [round(box[k]) for k in ('x', 'y', 'w', 'h', 'vw', 'vh')])
            page.screenshot(path=str(out / ('warmtype-%s-print-modal-wide.png' % tag)))
            page.click('#printCancel')
            page.set_viewport_size({'width': vw, 'height': vh})
            page.wait_for_timeout(200)

        # ── D. 기존 기능 회귀 최소 확인 (Enter 넘김·통계·저장 키)
        page.click('#qFilter button[data-filter="warm"]')
        page.wait_for_timeout(150)
        page.evaluate("""() => { const i = document.getElementById('qInput'); i.focus(); i.value = '완'; i.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:'완'})); i.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', code:'Enter', bubbles:true, cancelable:true})); }""")
        page.wait_for_timeout(900)
        st2 = read_state(page)
        ok(st2['stats']['sentences'] == 1 and len(st2['myQuotes']) == 100 and KEY, '기존 기능 유지: Enter 넘김 기록 + 내 문장 100개 + 저장 키 그대로', st2['stats'].get('sentences'))
        ok(page.evaluate("localStorage.getItem(%r)" % KEY) is not None, "localStorage 키 '%s' 유지" % KEY)

        ctx.close()
        browser.close()

    srv.shutdown()
    if errors:
        print('\n콘솔/페이지 오류:')
        for e in errors:
            print('  ', e)
    ok(len(errors) == 0, '콘솔 오류 0건', errors[:5])
    print('\n결과: %d PASS, %d FAIL' % (passes, fail))
    print('산출물: %s' % out)
    return 1 if fail else 0


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--root', default=str(pathlib.Path(__file__).resolve().parent.parent))
    ap.add_argument('--mode', default='auto', choices=['auto', 'web', 'pc'])
    ap.add_argument('--out', default=str(pathlib.Path(tempfile.gettempdir()) / 'warmtype-qa'))
    ap.add_argument('--fixtures', default='')
    ap.add_argument('--port', type=int, default=8933)
    a = ap.parse_args()
    sys.exit(run(a))
