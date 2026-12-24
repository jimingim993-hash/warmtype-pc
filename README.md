# 온기 타자 (WarmType) PC 위젯 (v1.1.1)

> 마음에 온기를 한 문장씩. 하루 몇 분, 타자 연습으로 쉬어 가는 작은 위젯입니다.

집중과 힐링, 한글 타자 연습 — **크기를 내 마음대로 바꾸는 데스크톱 타자 위젯**.
공용 웹 버전 `온기 타자 v2.5.1`(`typing-widget-open`)의 화면과 기능을 그대로 담고,
PC 위젯에 필요한 창 크기·항상 위·자동 업데이트를 더했습니다.

- 웹(무료 체험): <https://jimingim993-hash.github.io/typing-widget-open/>
- PC 위젯 내려받기: <https://github.com/jimingim993-hash/warmtype-pc/releases/tag/v1.1.1>
  - `WarmType-Setup-1.1.1.exe` 설치본(자동 업데이트 대상) · `WarmType-1.1.1-portable.exe` 포터블
  - 이전 버전: <https://github.com/jimingim993-hash/warmtype-pc/releases/tag/v1.1.0> · <https://github.com/jimingim993-hash/warmtype-pc/releases/tag/v1.0.2> · <https://github.com/jimingim993-hash/warmtype-pc/releases/tag/v1.0.1> · <https://github.com/jimingim993-hash/warmtype-pc/releases/tag/v1.0.0>
- 저장소: <https://github.com/jimingim993-hash/warmtype-pc> (public — 자동 업데이트가 릴리스를 읽어야 해서 공개)

## 창 크기 (핵심)

| 프리셋 | 크기 | 설명 |
| --- | --- | --- |
| 미니(접힘) | 380 × 64 | 오늘 원고료·오늘 친 타수·연속 출석만 보이는 콤팩트 바 |
| 표준 | 460 × 680 | 기본 위젯. 연습하기 좋은 세로 화면 |
| 넓게 | 820 × 620 | 왼쪽에 오늘 요약·최근 7일, 오른쪽에 넓은 연습장 |

- 창 테두리·모서리를 **마우스로 끌어 자유롭게** 크기 조절 (최소 340 × 420, 미니일 때만 잠금).
- 마지막 **크기·위치·프리셋·항상 위 상태**를 `%APPDATA%\WarmType\window-state.json` 에 저장해
  다음 실행에 그대로 복원합니다. 모니터를 뽑아 화면 밖이 되면 기본 위치로 돌아옵니다.

## 기능

- **타자 연습**: 산성비(일상 단어/내 용어, 느림·보통·빠름), 힐링 문장·명언 130개, 내 문장(글·링크).
- **매일 바뀌는 오늘의 추천**: 힐링 문장 + 명언, 날짜(YYYY-MM-DD)를 씨앗으로.
- **매일 바뀌는 문장 순서**: 내 문장을 비롯한 목록도 날짜를 씨앗으로 섞어, 같은 날은 순서가 그대로이고
  날이 바뀌면 다른 문장부터 시작합니다. 새 문장을 담으면 그 문장부터 바로 연습합니다. (v1.0.1)
- **엔터로 다음 문장**: 한 글자라도 쳤으면 덜 쳐도·틀려도 `Enter` 한 번으로 완료 기록 후 바로 다음 문장.
  안 친 칸은 틀린 것으로 세어 정확도가 부풀지 않고, 가상 원고료도 실제로 맞힌 글자만큼만 쌓입니다. (v1.0.2)
- **연속 출석 · 가상 원고료**(글자 수 × 단가 × 속도 배율, 최대 3배) · 목표 타수 · 즐겨찾기.
- **테마 3종**(크림·밤하늘·포근 민트), 글자 크기, 투명도, 타건음.
- **기록**: 오늘/누적 시간, 최고 타수, 정확도, 완료 문장, 최근 7일.
- **책 문장(책 밑줄)**: 책에서 밑줄 그은 문장을 책 제목·저자·쪽수와 함께 담아 타자 연습·즐겨찾기·인쇄까지 다른 문장과 똑같이 씁니다. (v1.1.0)
  - 📸 사진으로 글자 인식 — 책 페이지 사진을 올려 문장 위를 드래그하면 형광펜 영역이 잡히고, 그 부분만 잘라(크롭) Tesseract.js(`kor+eng`)로 읽습니다. 전체 사진 글자 뽑기·드래그 영역 여러 곳 고르기도 지원. Tesseract.js는 사진을 고를 때만 CDN에서 지연 로드되고 사진은 어디에도 올라가지 않습니다.
  - 📄 파일 불러오기 — `.txt` · `.csv`(노션 독서 기록장 내보내기, 컬럼 자동 매핑) · `.md`(노션 마크다운: `# 제목`·`> 인용구`·`- 불릿`) · `.pdf`(PDF.js 지연 로드, 쪽별 문장 추출 + `p.N` 자동 후보; 글자 없는 스캔본은 1쪽을 사진처럼 띄워 드래그 OCR로 연결). 미리보기에서 체크·편집 후 일괄 저장.
- **🖨️ 인쇄 / 따라쓰기**: 지금 고른 카테고리(`전체`·`힐링 문장`·`명언`·`내 문장`·`책 문장`·`★ 즐겨찾기`)로 A4 필사 노트를 만들어 인쇄하거나 PDF로 저장. 쓰기 방식 3종(흐린 글씨 따라쓰기·보고 아래에 쓰기·둘 다), 문장 수 10/20/30/전체, 순서 섞기, 글씨 크기 보통/크게, 책 문장은 책 제목별 고르기. PC 앱은 `📄 PDF로 저장`으로 파일로 바로 저장합니다. (v1.1.0)
- **내 데이터 내보내기/가져오기(.json)** — 서버로 보내지 않고 이 PC에만 저장.

### 공부메이트에서 가져온 PC 위젯 기본 기능

- `F5` / `Ctrl+R` 새로고침
- `Alt+1` 미니 · `Alt+2` 표준 · `Alt+3` 넓게
- **항상 위(Always on Top)** 핀 토글 (미니일 때는 항상 위 고정)
- 위젯 창 드래그 이동 (`-webkit-app-region: drag`, 버튼·입력칸은 `no-drag`)
- **트레이 상주**: 닫기(✕)는 종료가 아니라 트레이로 숨김, 트레이 메뉴에서 열기/크기/핀/업데이트/종료
- **자동 업데이트**(electron-updater + GitHub Releases): 시작 7초 뒤 조용히 확인 →
  새 버전이 있으면 상단 띠에 안내 → `내려받기` → `다시 시작`으로 적용.

## 폴더 구조

```
studytype-pc/
├─ app/                    # 화면(정적 파일 그대로, 서버 없음)
│  ├─ index.html           # 미니 바 · 크기 메뉴 · 업데이트 띠 · 넓게 요약 패널
│  ├─ styles.css           # PC 위젯 크기별 반응형 (340~820px)
│  ├─ app.js               # v2.5.0 기능 + 창 프리셋/미니/업데이트 다리
│  ├─ data.js  audio.js    # 문장 130개 · 효과음
│  └─ icons/
├─ electron/
│  ├─ main.js              # 창·프리셋·트레이·F5·electron-updater
│  └─ preload.js           # window.typingWidget 다리
├─ build/                  # icon.png / icon.ico / tray.png
├─ tools/
│  ├─ verify.mjs           # 구문·구조 CI 점검
│  └─ qa-live.py           # 브라우저 QA + 시안 스크린샷 (Playwright)
├─ .github/workflows/release.yml
└─ package.json
```

## 개발 실행

```bash
npm install
npm start
```

> `npm install` 은 처음 한 번만. `electron-updater` 는 **설치본(NSIS)** 에서만 실제로 동작하고,
> `npm start`(개발 실행)에서는 설정에 "개발 중인 파일 실행이라 자동 업데이트는 건너뛰어요"로 표시됩니다.

## Windows 빌드

```bash
npm run dist
# dist/WarmType-Setup-1.1.1.exe      (설치본 · 자동 업데이트 대상)
# dist/WarmType-1.1.1-portable.exe   (포터블 · 자동 업데이트 없음)
# dist/latest.yml                     (업데이트 정보)
```

새 버전을 낼 때는 `package.json` 의 `version` 을 올리고 같은 이름의 태그(예: `v1.1.1`)를 밀면
Actions 가 빌드해 Releases 에 **바로 공개**합니다(`publish.releaseType: release`).

## GitHub Releases 자동 업데이트 준비

1. GitHub 저장소: `jimingim993-hash/warmtype-pc` (만들어 둠, `package.json > build.publish` 와 이름 일치)
2. `v1.1.1` 태그를 밀면 `.github/workflows/release.yml` 이
   Windows 러너에서 NSIS + 포터블을 만들어 Releases 에 올리고 `latest.yml` 을 함께 게시합니다.
3. 설치본 사용자는 앱을 켤 때 자동으로 새 버전을 확인합니다.

## 데이터 위치

| 무엇 | 어디 |
| --- | --- |
| 창 크기·위치·핀 상태 | `%APPDATA%\WarmType\window-state.json` |
| 내 문장·내 용어·기록·원고료·출석 | Electron `localStorage` (같은 `%APPDATA%\WarmType` 아래) |
| 백업/이동 | 설정 → 내 데이터 내보내기(.json) / 가져오기 |

앱을 지워도(`deleteAppDataOnUninstall: false`) 기록은 남습니다.

## 점검

```bash
node tools/verify.mjs        # 구문·구조·원본 기능 보존 (CI 에서도 실행)
node tools/test-main.mjs     # Electron 없이 창 프리셋·저장/복원·F5·Alt+1/2/3 로직
python3 tools/test-print-book.py   # 책 문장(추가·OCR 드래그·csv/md/pdf·편집·삭제) + 인쇄/따라쓰기(A4 PDF) 검수
python3 tools/qa-live.py     # 440×660 / 820×600 / 360×560 / 340×420 / 미니 바 + 콘솔 오류 0
```

시안 스크린샷은 `downloads/studytype-pc-compact.png`, `studytype-pc-wide.png` 등으로 저장됩니다.

## 아직 하지 않은 일 (대표 컨펌 후)

- ~~GitHub 저장소 생성·푸시, `v1.0.0` 릴리스, 실제 `.exe` 빌드~~ → 2026-12-09 완료
  (`.github/workflows/release.yml` 이 Windows 러너에서 NSIS + 포터블을 만들어 Releases 에 올립니다)
- ~~내 문장 날짜별 순서 셔플 + 담은 문장 바로 연습~~ → `v1.0.1` (2026-12-10)
- ~~엔터로 (덜 쳐도·틀려도) 완료하고 다음 문장~~ → `v1.0.2` (2026-12-10)
- ~~책 문장(책 밑줄)·사진 드래그 OCR·csv/md/pdf 불러오기·인쇄/따라쓰기 필사 노트~~ → `v1.1.0`~`v1.1.1` (2026-12-25)
- 크몽 상품 등록(가격·상품 설명·스크린샷)
- Windows 실기기에서 설치·자동 업데이트 확인

## 이름

서비스 이름은 **온기 타자 (WarmType)** 입니다. 화면·트레이·설치본 이름은 `온기 타자`,
영문 표기와 실행 파일·저장소 이름은 `WarmType` 으로 맞춰 두었습니다.

## 라이선스

PC 위젯은 판매용이라 `UNLICENSED`(비공개)입니다. 공용 웹 버전(`typing-widget-open`)은 MIT 그대로입니다.
