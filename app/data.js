/* 온기 타자 — 타자 연습 위젯 데이터
   · 힐링 문장·명언(QUOTES)과 일상 단어(DAILY_WORDS)는 모든 사람이 함께 쓰는 기본 자료입니다.
   · 산성비의 '내 용어'는 들어 있지 않습니다. 쓰는 사람이 자기 단어를 직접 넣습니다.
   · 아래 SAMPLE_WORDS 는 '어떻게 넣는지' 보여 주는 예시일 뿐이고, 내 용어 관리에서 지울 수 있습니다. */
(function () {
  'use strict';

  /* ── 산성비 · 일상 단어 ─────────────────────────────── */
  const DAILY_WORDS = [
  "구름",
  "햇살",
  "포근",
  "다정",
  "산책",
  "노을",
  "별빛",
  "바람",
  "소나기",
  "이불",
  "코코아",
  "쿠키",
  "고양이",
  "강아지",
  "도서관",
  "기숙사",
  "강의실",
  "노트북",
  "연필",
  "필통",
  "시간표",
  "과제",
  "발표",
  "시험",
  "휴강",
  "방학",
  "친구",
  "선배",
  "후배",
  "동기",
  "카톡",
  "문자",
  "통화",
  "산책길",
  "벚꽃",
  "단풍",
  "눈송이",
  "목도리",
  "장갑",
  "우산",
  "무지개",
  "일기장",
  "명상",
  "호흡",
  "스트레칭",
  "요가",
  "차한잔",
  "딸기우유",
  "붕어빵",
  "호떡",
  "김밥",
  "라면",
  "만두",
  "귤",
  "감",
  "사과",
  "복숭아",
  "수박",
  "토마토",
  "오이",
  "당근",
  "감자",
  "고구마",
  "도토리",
  "숲길",
  "호숫가",
  "바닷가",
  "파도",
  "모래",
  "조약돌",
  "잔디",
  "민들레",
  "해바라기",
  "라벤더",
  "편지",
  "엽서",
  "사진첩",
  "필름",
  "음악",
  "피아노",
  "기타",
  "드럼",
  "노래방",
  "영화관",
  "팝콘",
  "드라마",
  "웹툰",
  "소설",
  "시집",
  "서점",
  "북카페",
  "창가",
  "커튼",
  "촛불",
  "조명",
  "먼지",
  "온기",
  "여유",
  "마음",
  "다짐",
  "위로",
  "안부",
  "인사",
  "약속",
  "기다림",
  "설렘",
  "고마움",
  "미소",
  "웃음",
  "눈물",
  "한숨",
  "숨고르기",
  "새벽",
  "아침",
  "점심",
  "저녁",
  "밤하늘",
  "달빛",
  "빗소리",
  "담요"
  ];

  /* ── 산성비 · 예시 용어 (지우고 내 단어로 바꿔 쓰세요) ── */
  const SAMPLE_WORDS = [
  "개념", "정의", "이론", "근거", "사례", "분석", "비교", "요약", "적용", "평가"
  ];

  /* ── 힐링 문장 · 명언 (함께 쓰는 기본 문장) ─────────── */
  const QUOTES = [
    {
      "text": "지금 이 순간, 당신이 숨을 쉬고 있다는 것만으로도 충분히 잘하고 있는 거예요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "아무리 느린 걸음이라도 멈추지 않으면 언젠가는 도착해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "감정은 밀어내면 더 크게 돌아와요. 잠깐 이름을 붙여 주는 것만으로도 훨씬 가벼워져요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "당신의 예민함은 약점이 아니라, 세상을 더 섬세하게 읽는 힘이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "힘든 날에는 잘 쉬는 것도 아주 중요한 일이에요. 아무것도 못 한 날이 아니라, 버틴 날이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "말하지 않아도 괜찮아요. 곁에 있어 주는 것만으로도 위로가 될 때가 있으니까요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "당신이 흘린 눈물은 약함이 아니라, 마음이 살아 있다는 증거예요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "어제의 나보다 오늘의 내가 한 뼘 더 다정해지면, 그걸로 충분해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "누군가에게 기대는 연습도 사랑에 포함된다는 걸 잊지 마세요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "좋아하는 것을 좋아한다고 말하는 데에는 용기가 필요해요. 그 용기가 참 예뻐요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음이 무거운 날엔 마음의 크기만큼 쉬어 가도 괜찮아요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "잘 자란다는 건 천천히 자라도 괜찮다는 뜻이에요. 조금씩만 가요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "당신의 하루를 누구와 비교하지 않아도 돼요. 오늘의 당신이면 충분해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "숨을 깊게 들이마시고 천천히 내쉬어 보세요. 그것만으로도 지금은 충분해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "오늘 하루도 버텨 낸 당신에게, 따뜻한 코코아 한 잔을 건네고 싶어요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "지금 잘하고 있어요. 정말로요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "우리는 위대한 일을 할 수 없습니다. 다만 위대한 사랑으로 작은 일을 할 수 있을 뿐입니다.",
      "source": "마더 테레사",
      "category": "quote"
    },
    {
      "text": "이상하고 모순된 나 자신을 있는 그대로 받아들일 수 있을 때, 우리는 비로소 변화합니다.",
      "source": "칼 로저스",
      "category": "quote"
    },
    {
      "text": "그럼에도 불구하고 나는 사람들이 마음속으로는 참 좋은 사람이라고 믿어요.",
      "source": "안네 프랑크, 『안네의 일기』",
      "category": "quote"
    },
    {
      "text": "삶이 우리에게 의미를 묻고 있습니다. 우리가 삶의 의미를 묻는 것이 아니라, 매 순간 삶이 우리에게 묻고 있답니다.",
      "source": "빅터 프랭클",
      "category": "quote"
    },
    {
      "text": "흔들리지 않고 피는 꽃이 어디 있으랴. 이 세상 어느 꽃도 흔들리며 피었으니.",
      "source": "도종환, 「흔들리며 피는 꽃」",
      "category": "quote"
    },
    {
      "text": "결국 모든 것이 잘 될 거예요. 잘 되지 않는다면, 그건 아직 끝이 아니니까요.",
      "source": "영화 <베스트 엑조틱 마리골드 호텔>",
      "category": "quote"
    },
    {
      "text": "인생은 초콜릿 상자와 같아. 무엇이 들었는지는 열어 봐야 알지.",
      "source": "영화 <포레스트 검프>",
      "category": "quote"
    },
    {
      "text": "우리가 반복해서 하는 행동이 우리 자신입니다. 그러니 뛰어남은 행동이 아니라 습관입니다.",
      "source": "윌 듀런트",
      "category": "quote"
    },
    {
      "text": "가장 어두운 밤도 끝나면 아침이 옵니다. 그 아침을 기다리는 마음이 우리를 살게 합니다.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "나는 나를 사랑하는 일을 서두르지 않기로 했어요. 그건 평생 걸려도 되는 일이니까요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "천 리 길도 한 걸음부터 시작된다.",
      "source": "노자, 『도덕경』",
      "category": "quote"
    },
    {
      "text": "배우고 때때로 익히면 또한 기쁘지 아니한가.",
      "source": "공자, 『논어』",
      "category": "quote"
    },
    {
      "text": "배우기만 하고 생각하지 않으면 얻는 것이 없고, 생각만 하고 배우지 않으면 위태롭다.",
      "source": "공자, 『논어』",
      "category": "quote"
    },
    {
      "text": "아는 사람은 좋아하는 사람만 못하고, 좋아하는 사람은 즐기는 사람만 못하다.",
      "source": "공자, 『논어』",
      "category": "quote"
    },
    {
      "text": "세 사람이 길을 가면 그 가운데 반드시 나의 스승이 있다.",
      "source": "공자, 『논어』",
      "category": "quote"
    },
    {
      "text": "아는 것을 안다 하고 모르는 것을 모른다 하는 것, 이것이 아는 것이다.",
      "source": "공자, 『논어』",
      "category": "quote"
    },
    {
      "text": "아는 것이 힘이다.",
      "source": "프랜시스 베이컨",
      "category": "quote"
    },
    {
      "text": "독서는 충실한 사람을, 토론은 준비된 사람을, 글쓰기는 정확한 사람을 만든다.",
      "source": "프랜시스 베이컨, 「학문에 대하여」",
      "category": "quote"
    },
    {
      "text": "기하학에는 왕도가 없습니다.",
      "source": "유클리드",
      "category": "quote"
    },
    {
      "text": "모든 일의 시작은 작다.",
      "source": "키케로",
      "category": "quote"
    },
    {
      "text": "떨어지는 물방울이 바위를 뚫는다.",
      "source": "오비디우스",
      "category": "quote"
    },
    {
      "text": "인내는 쓰다. 그러나 그 열매는 달다.",
      "source": "장 자크 루소",
      "category": "quote"
    },
    {
      "text": "상상력은 지식보다 중요하다. 지식은 한계가 있지만 상상력은 세상을 감싼다.",
      "source": "알베르트 아인슈타인",
      "category": "quote"
    },
    {
      "text": "인생은 자전거를 타는 것과 같다. 균형을 잡으려면 계속 움직여야 한다.",
      "source": "알베르트 아인슈타인",
      "category": "quote"
    },
    {
      "text": "중요한 것은 질문을 멈추지 않는 것이다.",
      "source": "알베르트 아인슈타인",
      "category": "quote"
    },
    {
      "text": "교육은 세상을 바꿀 수 있는 가장 강력한 무기입니다.",
      "source": "넬슨 만델라",
      "category": "quote"
    },
    {
      "text": "한 명의 아이, 한 명의 선생님, 한 권의 책, 한 자루의 펜이 세상을 바꿀 수 있습니다.",
      "source": "말랄라 유사프자이",
      "category": "quote"
    },
    {
      "text": "늘 갈망하고, 우직하게 나아가라.",
      "source": "스티브 잡스, 스탠퍼드 졸업 연설",
      "category": "quote"
    },
    {
      "text": "여러분의 시간은 한정되어 있습니다. 다른 사람의 삶을 사느라 시간을 낭비하지 마세요.",
      "source": "스티브 잡스, 스탠퍼드 졸업 연설",
      "category": "quote"
    },
    {
      "text": "중요한 것은 눈에 보이지 않아.",
      "source": "생텍쥐페리, 『어린 왕자』",
      "category": "quote"
    },
    {
      "text": "네가 길들인 것에 너는 언제까지나 책임이 있어.",
      "source": "생텍쥐페리, 『어린 왕자』",
      "category": "quote"
    },
    {
      "text": "네 장미를 그토록 소중하게 만든 건 네가 장미에게 쏟은 시간이야.",
      "source": "생텍쥐페리, 『어린 왕자』",
      "category": "quote"
    },
    {
      "text": "산다는 것은 천천히 태어나는 것이다.",
      "source": "생텍쥐페리",
      "category": "quote"
    },
    {
      "text": "하루라도 책을 읽지 않으면 입안에 가시가 돋는다.",
      "source": "안중근",
      "category": "quote"
    },
    {
      "text": "죽는 날까지 하늘을 우러러 한 점 부끄럼이 없기를.",
      "source": "윤동주, 「서시」",
      "category": "quote"
    },
    {
      "text": "오직 한없이 가지고 싶은 것은 높은 문화의 힘이다.",
      "source": "김구, 「나의 소원」",
      "category": "quote"
    },
    {
      "text": "죽고자 하면 살 것이요, 살고자 하면 죽을 것이다.",
      "source": "이순신",
      "category": "quote"
    },
    {
      "text": "신에게는 아직 열두 척의 배가 남아 있사옵니다.",
      "source": "이순신",
      "category": "quote"
    },
    {
      "text": "나는 생각한다, 그러므로 나는 존재한다.",
      "source": "르네 데카르트",
      "category": "quote"
    },
    {
      "text": "검토하지 않는 삶은 살 가치가 없다.",
      "source": "소크라테스, 플라톤 『변론』",
      "category": "quote"
    },
    {
      "text": "우리는 바람의 방향을 바꿀 수 없지만, 돛의 방향은 바꿀 수 있다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "시작이 반이다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "로마는 하루아침에 이루어지지 않았다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "티끌 모아 태산.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "고생 끝에 낙이 온다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "실패는 성공의 어머니이다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "늦었다고 생각할 때가 가장 빠를 때다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "넘어지는 것은 실패가 아니다. 넘어진 자리에 머무는 것이 실패다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "칭찬은 고래도 춤추게 한다.",
      "source": "켄 블랜차드",
      "category": "quote"
    },
    {
      "text": "세상에서 가장 어려운 일은 사람이 마음을 바꾸는 일이고, 가장 아름다운 일도 그것이다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "오늘 하루도 무사히 지나갔다는 것, 그걸로 충분히 잘한 하루예요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음이 복잡한 날에는 창밖을 한참 바라보는 것도 좋은 쉼이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "천천히 걷는 사람이 더 많은 것을 보고 오더라고요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "잘 못한 날도 있었기에 잘한 날이 더 반짝여요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "스스로에게 다정한 말을 건네는 연습, 오늘부터 해 봐요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "아무 일도 일어나지 않은 하루가 가장 큰 선물일 때가 있어요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음의 속도에 맞춰 살아도 늦지 않아요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "숨을 고르는 동안에는 아무것도 하지 않아도 괜찮아요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "조금 지친 마음에는 짧은 낮잠 한 번이 약이 돼요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "나를 아끼는 일은 사치가 아니라 기본이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "오늘의 커피 한 잔이 내일의 나를 조금 더 버티게 해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "누군가의 하루에 작은 온기가 되어 주는 것만으로도 충분해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음을 내려놓는 건 포기가 아니라 잠깐 쉬어 가는 거예요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "다정한 말 한마디가 먼 길을 데워 줘요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "기분이 가라앉는 날엔 좋아하는 노래부터 틀어 봐요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "손끝으로 무언가를 두드리는 동안 마음이 조금씩 정돈돼요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "잘 자는 것도 오늘 하루를 잘 보낸 방법 중 하나예요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "어제의 실수는 오늘의 나를 설명하지 않아요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "아침 햇살은 늘 같은 자리에서 기다리고 있어요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "서툰 하루도 쌓이면 나만의 리듬이 돼요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음에 여백을 두면 좋은 생각이 그 자리에 앉아요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "괜찮다는 말이 어려운 날엔 아직은 힘들다고 말해도 돼요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "내가 나를 믿는 일부터 시작하면 돼요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "작은 약속을 지키는 하루가 자신감을 만들어요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "밤에 떠오른 걱정은 아침에 다시 봐도 괜찮아요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "잠깐의 산책이 긴 고민을 짧게 만들어요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "오늘 흘린 땀은 내일의 나에게 주는 작은 선물이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음이 무거울수록 천천히, 아주 천천히 걸어 보세요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "누구에게나 처음은 서툴고, 그 서툼이 자라서 실력이 돼요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "하루에 하나만 잘해도 그날은 성공한 날이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "따뜻한 물로 손을 씻는 작은 시간도 나를 돌보는 일이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "완벽하지 않아도 오늘을 시작한 나를 응원해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음의 날씨가 흐린 날엔 우산 대신 말 한마디를 챙겨요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "하고 싶은 일을 미뤄 두는 건 마음의 숙제예요. 오늘 하나만 풀어 봐요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "나만의 느린 하루에도 나름의 속도가 있어요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "다정함은 멀리서도 전해져요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "지친 하루 끝에 스스로에게 수고했어라고 말해 주세요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "내일의 나는 오늘의 나를 기억하고 힘을 낼 거예요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "마음이 머무는 곳이 곳 집이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "기다림도 사랑의 한 모양이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "실수해도 다시 시작할 수 있는 게 사람이에요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "조용한 저녁, 따뜻한 한 끼가 마음을 채워요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "한 걸음씩 걸으면 어느새 다른 풍경이 보여요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "오늘의 나를 잘 돌봤다면 그걸로 충분해요.",
      "source": "포근 문장",
      "category": "healing"
    },
    {
      "text": "나는 실패한 것이 아니다. 잘 되지 않는 만 가지 방법을 발견했을 뿐이다.",
      "source": "토머스 에디슨",
      "category": "quote"
    },
    {
      "text": "가장 큰 영광은 결코 넘어지지 않는 데 있지 않고, 넘어질 때마다 다시 일어서는 데 있다.",
      "source": "공자",
      "category": "quote"
    },
    {
      "text": "당신이 할 수 있다고 생각하든 할 수 없다고 생각하든, 그 생각은 옳습니다.",
      "source": "헨리 포드",
      "category": "quote"
    },
    {
      "text": "인생은 우리가 다른 계획을 세우는 동안 일어나는 일이다.",
      "source": "존 레논",
      "category": "quote"
    },
    {
      "text": "행복은 이미 완성된 것이 아니라, 당신의 행동에서 나옵니다.",
      "source": "달라이 라마",
      "category": "quote"
    },
    {
      "text": "미래는 꿈의 아름다움을 믿는 사람들의 것입니다.",
      "source": "엘리너 루스벨트",
      "category": "quote"
    },
    {
      "text": "할 수 있는 일을 하고, 지금 할 수 있는 일을 하고, 지금 있는 자리에서 시작하세요.",
      "source": "아서 애시",
      "category": "quote"
    },
    {
      "text": "성공은 최종적이지 않고, 실패는 치명적이지 않습니다. 계속 나아가는 용기가 중요합니다.",
      "source": "윈스턴 처칠",
      "category": "quote"
    },
    {
      "text": "아는 길도 물어 가라.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "열 번 찍어 안 넘어가는 나무 없다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "하늘이 무너져도 솟아날 구멍이 있다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "돌다리도 두들겨 보고 건너라.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "가는 말이 고와야 오는 말이 곱다.",
      "source": "속담",
      "category": "quote"
    },
    {
      "text": "원하는 것을 말하지 않으면 얻을 수 없고, 말한 뒤에 한 걸음 내디뎌야 한다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "내가 변하지 않으면 아무것도 변하지 않는다. 그러나 내가 조금만 바뀌어도 세상은 다르게 보인다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "자기 자신을 다스리는 사람이 가장 강한 사람이다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "배움은 매일 쌓이고, 실력은 매일 조금씩 자란다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "오늘 하지 않은 일은 내일의 나에게도 그대로 남는다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "우리는 이해받을 때 변하고, 비난받을 때 방어한다.",
      "source": "격언",
      "category": "quote"
    },
    {
      "text": "두려움은 마음속에서만 자라고, 한 걸음 내디디면 작아진다.",
      "source": "격언",
      "category": "quote"
    }
  ];

  window.TW_DATA = {
    DAILY_WORDS: DAILY_WORDS,
    SAMPLE_WORDS: SAMPLE_WORDS,
    QUOTES: QUOTES
  };
})();
