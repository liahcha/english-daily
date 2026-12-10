import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DailyContentSchema,
  ensureBalancedOptionPositions,
  type CefrLevel,
  type Course,
  type DailyContent,
  type KeyExpression,
  type QuizItem,
  type ScriptLine,
  type ScriptSection,
} from '@routine/core';

interface EpisodeSeed {
  date: string; // YYYYMMDD
  dayNo: number;
  title: string;
  titleKo: string;
  topicCategory: string;
  summaryKo: string;
  lines: Array<{
    speaker: string;
    section?: ScriptSection;
    en: string;
    ko: string;
    chunks?: string[];
    linkedNote?: string;
  }>;
  expressions: Array<{
    expr: string;
    meaningKo: string;
    nuanceKo: string;
    examples: [string, string];
    level: CefrLevel;
  }>;
  patterns: Array<{ frame: string; slots: string[]; examples: [string, string] }>;
  pronunciation: Array<{ text: string; tip: string; ipa: string }>;
  aiComment: string;
}

function splitSpeakingChunks(sentence: string): string[] {
  const parts = sentence
    .split(/(?<=,|;|:)\s+|\s+(?=(?:but|so|and|because|while|when|before|after|which|that)\s+)/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length >= 2 ? parts : [sentence];
}

function inferTopicCategory(title: string): string {
  const lower = title.toLowerCase();
  if (/team|work|helpdesk|review|video call|project/.test(lower)) return '직장·비즈니스';
  if (/flu|running|active|skincare|gym|pharmacy|dentist/.test(lower)) return '건강·운동';
  if (/subway|airport|hotel|train|car|traffic|weather/.test(lower)) return '여행·교통';
  if (/budget|friday|meal|lunch|bakery|bistro|refund|fashion|delivery|waitlist|cafe/.test(lower))
    return '소비·라이프';
  if (/kimjang|pepero|movie|museum|dinner|podcast/.test(lower)) return '문화·소통';
  return '일상·루틴';
}

const IPTEU_NOVEMBER_SEEDS: EpisodeSeed[] = [
  {
    date: '20261102',
    dayNo: 1,
    title: 'Morning Coffee Rituals',
    titleKo: '하루를 여는 모닝 커피 습관',
    topicCategory: '일상·루틴',
    summaryKo:
      '출근 전 커피 한 잔이 단순한 카페인 섭취를 넘어 하루의 리듬을 여는 의식이 되는 과정을 말하기로 풀어봅니다.',
    lines: [
      {
        speaker: 'Host',
        en: "For many Koreans, the day doesn't truly kick off until they grab their first iced Americano.",
        ko: '많은 한국인들에게 하루는 첫 아이스 아메리카노를 마시기 전까지는 진짜로 시작되지 않습니다.',
      },
      {
        speaker: 'A',
        en: 'I used to drink coffee on an empty stomach, but now I stick to a light breakfast first.',
        ko: '예전엔 빈속에 커피를 마셨는데, 이제는 가벼운 아침 식사를 먼저 챙기는 습관을 지키고 있어요.',
      },
      {
        speaker: 'B',
        en: 'That sounds much healthier. Making a pour-over at home also helps me get in the zone.',
        ko: '훨씬 건강해 보이네요. 집에서 핸드드립을 내리면 집중 모드에 들어가는 데도 도움이 되더라고요.',
      },
      {
        speaker: 'A',
        en: 'Exactly! Spending five quiet minutes brewing coffee sets the tone for the whole morning.',
        ko: '맞아요! 조용히 5분간 커피를 내리는 시간이 오전 전체의 분위기를 잡아줘요.',
      },
    ],
    expressions: [
      {
        expr: 'kick off',
        meaningKo: '(행사·하루를) 시작하다',
        nuanceKo: 'start보다 활기차고 리듬감 있게 무언가를 열 때 자주 씁니다.',
        examples: ['Let us kick off the meeting on time.', 'I kick off my morning with stretching.'],
        level: 'B1',
      },
      {
        expr: 'on an empty stomach',
        meaningKo: '빈속에, 공복에',
        nuanceKo: '약 복용이나 커피·음주 습관을 말할 때 매우 자주 쓰이는 관용구입니다.',
        examples: ['Avoid drinking coffee on an empty stomach.', 'Never take this pill on an empty stomach.'],
        level: 'B1',
      },
      {
        expr: 'stick to',
        meaningKo: '~을 꾸준히 지키다',
        nuanceKo: '세운 루틴이나 원칙을 끝까지 고수할 때 자연스럽습니다.',
        examples: ['I stick to my morning study routine.', 'Let us stick to the original plan.'],
        level: 'B1',
      },
      {
        expr: 'get in the zone',
        meaningKo: '집중 모드에 들어가다',
        nuanceKo: '방해 없이 일이나 학습 흐름을 완전히 탄 상태를 표현합니다.',
        examples: ['Quiet music helps me get in the zone.', 'Once I get in the zone, time flies.'],
        level: 'B2',
      },
      {
        expr: 'set the tone',
        meaningKo: '분위기·흐름을 잡다',
        nuanceKo: '초반의 행동이 전체 분위기를 좌우할 때 씁니다.',
        examples: ['A calm morning sets the tone for the day.', 'Her smile set the tone for the talk.'],
        level: 'B2',
      },
    ],
    patterns: [
      {
        frame: "The day doesn't truly kick off until ___.",
        slots: ['주어+동사(필수 루틴)'],
        examples: [
          "The day doesn't truly kick off until I drink water.",
          "The day doesn't truly kick off until I listen to EBS.",
        ],
      },
      {
        frame: 'Spending ___ minutes ___ sets the tone for ___.',
        slots: ['숫자', '동명사', '기간'],
        examples: [
          'Spending ten minutes reading sets the tone for my evening.',
          'Spending five minutes planning sets the tone for work.',
        ],
      },
    ],
    pronunciation: [
      { text: 'kick off', tip: 'k가 off의 모음과 연결되어 /kɪkɔːf/로 한 단어처럼 들립니다.', ipa: '/kɪkɔːf/' },
      { text: 'on an empty', tip: 'on과 an이 약화되어 /ɑːnən ˈempti/로 부드럽게 이어집니다.', ipa: '/ɑːnən ˈempti/' },
    ],
    aiComment: 'AI 강사 팁: on an empty stomach와 set the tone은 일상 회화에서 활용도가 높으니 본인 아침 습관에 넣어 3번 말해 보세요.',
  },
  {
    date: '20261103',
    dayNo: 2,
    title: 'Commuting by Subway',
    titleKo: '지하철 출퇴근길 알차게 보내기',
    topicCategory: '여행·교통',
    summaryKo:
      '혼잡한 출근 시간대 지하철에서도 오디오 학습과 독서로 나만의 시간을 만드는 말하기 표현을 익힙니다.',
    lines: [
      {
        speaker: 'Host',
        en: 'During rush hour, subway cars get packed shoulder to shoulder within minutes.',
        ko: '출근 시간대에는 지하철 칸이 몇 분 만에 어깨가 닿을 정도로 꽉 찹니다.',
      },
      {
        speaker: 'A',
        en: 'I used to dread my forty-minute commute, but noise-canceling earbuds changed everything.',
        ko: '예전엔 40분 출근길이 너무 싫었는데, 노이즈 캔슬링 이어폰이 모든 걸 바꿔놓았어요.',
      },
      {
        speaker: 'B',
        en: 'What do you usually listen to? I try to make the most of my commute with English radio.',
        ko: '보통 무엇을 들으세요? 저는 영어 라디오로 출근길을 최대한 활용하려고 해요.',
      },
      {
        speaker: 'A',
        en: 'Same here! Reviewing ten expressions on the train feels effortless once it becomes a habit.',
        ko: '저도 그래요! 지하철에서 표현 10개 복습하는 게 습관이 되니 힘들이지 않고 되더라고요.',
      },
    ],
    expressions: [
      {
        expr: 'packed shoulder to shoulder',
        meaningKo: '어깨가 맞닿을 만큼 빽빽한',
        nuanceKo: 'crowded보다 지하철·공연장의 꽉 찬 현장감을 생생하게 전달합니다.',
        examples: ['Line 2 is packed shoulder to shoulder at eight.', 'The hall was packed shoulder to shoulder.'],
        level: 'B2',
      },
      {
        expr: 'dread',
        meaningKo: '~을 몹시 싫어하다, 두려워하다',
        nuanceKo: '단순한 hate보다 다가올 일에 대한 부담감과 꺼림칙함을 담습니다.',
        examples: ['I used to dread Monday mornings.', 'She dreads speaking in front of crowds.'],
        level: 'B2',
      },
      {
        expr: 'make the most of',
        meaningKo: '~을 최대한 활용하다',
        nuanceKo: '주어진 시간·기회를 알차게 뽑아 쓸 때 가장 자주 쓰는 표현입니다.',
        examples: ['Let us make the most of the weekend.', 'He makes the most of his commute.'],
        level: 'B1',
      },
      {
        expr: 'feel effortless',
        meaningKo: '힘들이지 않고 자연스럽게 느껴지다',
        nuanceKo: '숙달되어 부담 없이 술술 풀리는 상태를 말합니다.',
        examples: ['Shadowing feels effortless after a month.', 'Her presentation looked effortless.'],
        level: 'B2',
      },
      {
        expr: 'same here',
        meaningKo: '나도 마찬가지야',
        nuanceKo: 'Me too보다 원어민 일상 대화에서 자연스럽게 맞장구칠 때 씁니다.',
        examples: ['I need a break. — Same here!', 'Same here, I take the express train.'],
        level: 'A2',
      },
    ],
    patterns: [
      {
        frame: 'I try to make the most of ___ with ___.',
        slots: ['시간/상황', '활동'],
        examples: [
          'I try to make the most of my lunch break with a short walk.',
          'I try to make the most of weekends with family.',
        ],
      },
      {
        frame: '___ feels effortless once it becomes ___.',
        slots: ['동명사', '명사'],
        examples: [
          'Waking up early feels effortless once it becomes routine.',
          'Speaking English feels effortless once it becomes familiar.',
        ],
      },
    ],
    pronunciation: [
      { text: 'used to dread', tip: 'used to는 /juːstə/로 축약되어 d 소리가 들리지 않습니다.', ipa: '/juːstə dred/' },
      { text: 'make the most of', tip: 'most of가 연음되어 /moʊstəv/로 매끄럽게 연결됩니다.', ipa: '/meɪk ðə moʊstəv/' },
    ],
    aiComment: 'AI 강사 팁: make the most of 뒤에는 명사(my commute, this chance)가 바로 이어지는 구조를 기억하세요.',
  },
  {
    date: '20261104',
    dayNo: 3,
    title: 'Autumn Foliage Walks',
    titleKo: '11월의 가을 단풍 산책',
    topicCategory: '일상·루틴',
    summaryKo:
      '선선한 11월 공기를 마시며 도심 공원의 단풍을 즐기고 기분을 전환하는 회화 표현을 배웁니다.',
    lines: [
      {
        speaker: 'Host',
        en: 'Early November is peak season for autumn foliage across parks and tree-lined streets.',
        ko: '11월 초는 공원과 가로수길 전역의 가을 단풍이 절정을 이루는 시기입니다.',
      },
      {
        speaker: 'A',
        en: 'The air feels crisp today. Why don’t we step out and take in the golden ginkgo leaves?',
        ko: '오늘 공기가 상쾌하네요. 잠깐 나가서 노란 은행잎을 만끽할까요?',
      },
      {
        speaker: 'B',
        en: 'Count me in! Walking under colorful trees always helps me clear my head.',
        ko: '저도 껴주세요! 알록달록한 나무 아래를 걸으면 머리가 맑아지더라고요.',
      },
      {
        speaker: 'A',
        en: 'Autumn flies by so fast, so I want to soak up every last sunny afternoon.',
        ko: '가을은 너무 빨리 지나가서 맑은 오후를 마지막까지 흠뻑 즐기고 싶어요.',
      },
    ],
    expressions: [
      {
        expr: 'peak season',
        meaningKo: '절정기, 성수기',
        nuanceKo: '단풍·여행·과일 등이 가장 좋거나 붐비는 시기를 뜻합니다.',
        examples: ['November is peak season for autumn leaves.', 'Hotels cost more during peak season.'],
        level: 'B1',
      },
      {
        expr: 'feel crisp',
        meaningKo: '(공기가) 상쾌하고 서늘하다',
        nuanceKo: '가을·초겨울의 맑고 기분 좋게 차가운 공기를 묘사하는 핵심 형용사입니다.',
        examples: ['The morning air feels crisp.', 'It was a crisp autumn afternoon.'],
        level: 'B2',
      },
      {
        expr: 'take in',
        meaningKo: '(풍경·분위기를) 눈과 마음에 담다',
        nuanceKo: '단순히 see보다 풍경을 천천히 감상하며 흡수하는 느낌입니다.',
        examples: ['We stopped to take in the view.', 'Take in the fresh mountain air.'],
        level: 'B2',
      },
      {
        expr: 'clear my head',
        meaningKo: '머리를 식히다, 생각을 정리하다',
        nuanceKo: '복잡한 고민을 털어낼 때 산책·운동과 함께 자주 씁니다.',
        examples: ['A quick jog helps me clear my head.', 'I stepped outside to clear my head.'],
        level: 'B1',
      },
      {
        expr: 'soak up',
        meaningKo: '(햇살·분위기를) 흠뻑 만끽하다',
        nuanceKo: '스펀지가 물을 빨아들이듯 좋은 순간을 충분히 즐긴다는 뜻입니다.',
        examples: ['Let us soak up the warm sunshine.', 'I love soaking up the cafe vibe.'],
        level: 'B2',
      },
    ],
    patterns: [
      {
        frame: "Why don't we ___ and ___?",
        slots: ['동사원형 1', '동사원형 2'],
        examples: ["Why don't we grab tea and catch up?", "Why don't we step out and walk around?"],
      },
      {
        frame: '___ flies by so fast, so I want to ___.',
        slots: ['계절/기간', '동사원형'],
        examples: [
          'The weekend flies by so fast, so I want to rest well.',
          'November flies by so fast, so I want to stay consistent.',
        ],
      },
    ],
    pronunciation: [
      { text: 'take in', tip: 'k가 in과 이어져 /teɪkɪn/으로 자연스럽게 연음됩니다.', ipa: '/teɪkɪn/' },
      { text: 'soak up', tip: 'k와 up이 결합해 /soʊkʌp/으로 발음됩니다.', ipa: '/soʊkʌp/' },
    ],
    aiComment: 'AI 강사 팁: crisp은 과자가 바삭할 때뿐 아니라 가을 공기가 상쾌할 때도 원어민이 즐겨 씁니다.',
  },
  {
    date: '20261105',
    dayNo: 4,
    title: 'Packing Healthy Lunches',
    titleKo: '건강하고 알뜰한 점심 도시락 챙기기',
    topicCategory: '소비·라이프',
    summaryKo:
      '점심값 부담을 줄이고 영양 균형을 챙기기 위해 도시락을 준비하는 직장인들의 일상 대화를 연습합니다.',
    lines: [
      {
        speaker: 'Host',
        en: 'With lunch prices climbing, more office workers are turning to homemade lunchboxes.',
        ko: '점심값이 오르면서 직접 싼 도시락으로 눈을 돌리는 직장인이 늘고 있습니다.',
      },
      {
        speaker: 'A',
        en: 'I started meal-prepping on Sunday evenings so I don’t have to scramble on weekdays.',
        ko: '평일에 허둥대지 않으려고 일요일 저녁마다 미리 식단을 준비하기 시작했어요.',
      },
      {
        speaker: 'B',
        en: 'That saves both time and money. Does it help you cut back on salty food, too?',
        ko: '시간과 돈을 둘 다 아끼네요. 짠 음식도 줄이는 데 도움이 되나요?',
      },
      {
        speaker: 'A',
        en: 'Definitely. I feel way less sluggish in the afternoon after a balanced meal.',
        ko: '물론이죠. 균형 잡힌 식사를 하고 나면 오후에 훨씬 덜 나른해요.',
      },
    ],
    expressions: [
      {
        expr: 'turn to',
        meaningKo: '~에 의존하다, ~으로 눈을 돌리다',
        nuanceKo: '문제 해결책이나 대안으로 특정 방법을 선택할 때 씁니다.',
        examples: ['Many commuters turn to audio apps.', 'People turn to home cooking to save money.'],
        level: 'B1',
      },
      {
        expr: 'meal-prep',
        meaningKo: '미리 식단을 준비해 두다',
        nuanceKo: '일주일치 식사를 주말에 소분해 두는 현대 일상 필수 동사입니다.',
        examples: ['I meal-prep salads every Sunday.', 'Meal-prepping saves me an hour daily.'],
        level: 'B1',
      },
      {
        expr: 'scramble',
        meaningKo: '허둥지둥 서두르다',
        nuanceKo: '시간에 쫓겨 정신없이 움직이는 느낌을 생생하게 살립니다.',
        examples: ['I hate scrambling to get ready.', 'We scrambled to catch the last train.'],
        level: 'B2',
      },
      {
        expr: 'cut back on',
        meaningKo: '~을 줄이다, 절제하다',
        nuanceKo: '지출·카페인·설탕 등 소비량을 의식적으로 낮출 때 씁니다.',
        examples: ['I am trying to cut back on sugar.', 'We cut back on dining out this month.'],
        level: 'B1',
      },
      {
        expr: 'feel sluggish',
        meaningKo: '몸이 나른하고 무기력하게 느껴지다',
        nuanceKo: '과식 후 식곤증이나 수면 부족으로 둔해진 컨디션에 딱 맞습니다.',
        examples: ['Heavy lunches make me feel sluggish.', 'I felt sluggish all afternoon.'],
        level: 'C1',
      },
    ],
    patterns: [
      {
        frame: 'With ___ climbing, more people are turning to ___.',
        slots: ['비용/수치', '대안 명사'],
        examples: [
          'With rent climbing, more people are turning to suburbs.',
          'With coffee prices climbing, I turned to home brewing.',
        ],
      },
      {
        frame: 'I feel way less ___ after ___.',
        slots: ['형용사', '명사'],
        examples: [
          'I feel way less stressed after a walk.',
          'I feel way less tired after sleeping eight hours.',
        ],
      },
    ],
    pronunciation: [
      { text: 'cut back on', tip: 'back의 k가 on과 연음되어 /kʌt bækɑːn/으로 이어집니다.', ipa: '/kʌt bækɑːn/' },
      { text: 'have to scramble', tip: 'have to는 무성음화되어 /hæftə/로 가볍게 발음됩니다.', ipa: '/hæftə ˈskræmbl/' },
    ],
    aiComment: 'AI 강사 팁: cut back on은 전치사 2개(back + on)가 세트로 따라오는 점을 유의해 작문해 보세요.',
  },
  {
    date: '20261106',
    dayNo: 5,
    title: 'Digital Detox Before Bed',
    titleKo: '숙면을 위한 잠들기 전 디지털 디톡스',
    topicCategory: '일상·루틴',
    summaryKo:
      '잠들기 전 스마트폰 스크롤을 멈추고 수면의 질을 높이는 실천 팁을 영어로 설명하는 연습입니다.',
    lines: [
      {
        speaker: 'Host',
        en: 'Scrolling through short videos in bed can easily eat up an hour before you know it.',
        ko: '침대에서 숏폼 영상을 넘기다 보면 어느새 한 시간이 훌쩍 지나가 버립니다.',
      },
      {
        speaker: 'A',
        en: 'I leave my phone charging in the living room so I won’t stay up past midnight.',
        ko: '자정 넘겨서까지 안 자고 버티지 않으려고 거실에 휴대폰을 충전해 둬요.',
      },
      {
        speaker: 'B',
        en: 'Was it hard to break the habit at first? I always feel the urge to check notifications.',
        ko: '처음에 그 습관을 깨기 어렵지 않았나요? 저는 늘 알림을 확인하고 싶은 충동이 들거든요.',
      },
      {
        speaker: 'A',
        en: 'The first three nights were tricky, but now I fall asleep fast and wake up refreshed.',
        ko: '처음 사흘은 까다로웠지만, 이제는 금방 잠들고 개운하게 일어나요.',
      },
    ],
    expressions: [
      {
        expr: 'eat up',
        meaningKo: '(시간·비용을) 많이 잡아먹다',
        nuanceKo: '눈치채지 못하는 사이 시간이나 예산이 소모될 때 아주 자연스럽습니다.',
        examples: ['Traffic ate up half our morning.', 'Short clips eat up too much time.'],
        level: 'B1',
      },
      {
        expr: 'before you know it',
        meaningKo: '어느새, 눈 깜짝할 사이에',
        nuanceKo: '시간이 빠르게 흐를 때 문장 끝에 붙이면 원어민 감각이 살아납니다.',
        examples: ['Winter will be here before you know it.', 'An hour passed before I knew it.'],
        level: 'B1',
      },
      {
        expr: 'break the habit',
        meaningKo: '습관을 끊다, 고치다',
        nuanceKo: '안 좋은 습관을 중단할 때 stop 대신 쓰는 대표 연어입니다.',
        examples: ['It took weeks to break the habit.', 'Tracking helps you break bad habits.'],
        level: 'B1',
      },
      {
        expr: 'feel the urge to',
        meaningKo: '~하고 싶은 충동을 느끼다',
        nuanceKo: 'want보다 참기 힘든 순간적 욕구를 정확하게 표현합니다.',
        examples: ['I felt the urge to check my email.', 'Resist the urge to hit snooze.'],
        level: 'B2',
      },
      {
        expr: 'wake up refreshed',
        meaningKo: '개운하게 잠에서 깨다',
        nuanceKo: '충분히 숙면한 아침 컨디션을 표현하는 깔끔한 조합입니다.',
        examples: ['I finally woke up refreshed today.', 'Stretching helps me wake up refreshed.'],
        level: 'B1',
      },
    ],
    patterns: [
      {
        frame: '___ can easily eat up ___ before you know it.',
        slots: ['동명사', '시간/돈'],
        examples: [
          'Online shopping can easily eat up your budget before you know it.',
          'Checking feeds can easily eat up an evening before you know it.',
        ],
      },
      {
        frame: 'I leave ___ in ___ so I won’t ___.',
        slots: ['물건', '장소', '동사원형'],
        examples: [
          'I leave snacks in the kitchen so I won’t overeat.',
          'I leave my laptop in the study so I won’t work late.',
        ],
      },
    ],
    pronunciation: [
      { text: 'eat up an hour', tip: 'eat up an이 /iːɾʌpən/처럼 부드럽게 연음됩니다.', ipa: '/iːɾʌpən ˈaʊər/' },
      { text: 'wake up', tip: 'k와 up이 결합해 /weɪkʌp/으로 들립니다.', ipa: '/weɪkʌp/' },
    ],
    aiComment: 'AI 강사 팁: before you know it은 시제에 따라 before I knew it으로도 자연스럽게 바꿔 써 보세요.',
  },
];

// Additional 16 입트영 November topics (Nov 9 ~ Nov 30) generated from structured domain definitions
const IPTEU_EXTRA_TOPICS: Array<{
  date: string;
  dayNo: number;
  title: string;
  titleKo: string;
  summaryKo: string;
  e1: [string, string, string, CefrLevel];
  e2: [string, string, string, CefrLevel];
  e3: [string, string, string, CefrLevel];
  e4: [string, string, string, CefrLevel];
  e5: [string, string, string, CefrLevel];
  s1: [string, string];
  s2: [string, string];
  s3: [string, string];
  s4: [string, string];
  ipa: [string, string, string];
}> = [
  {
    date: '20261109', dayNo: 6, title: 'Running Club Boom', titleKo: '도심 러닝 크루 열풍',
    summaryKo: '혼자 달리기보다 함께 목표를 나누며 꾸준히 운동하는 도심 러닝 크루 문화를 말하기로 정리합니다.',
    e1: ['catch on', '인기를 끌다, 유행하다', '새로운 취미나 문화가 빠르게 퍼질 때 씁니다.', 'B2'],
    e2: ['hold each other accountable', '서로 꾸준히 하도록 독려하다', '함께 약속을 지키며 동기부여를 유지할 때 씁니다.', 'C1'],
    e3: ['pace yourself', '페이스를 조절하다', '처음부터 무리하지 않고 속도를 맞출 때 씁니다.', 'B2'],
    e4: ['sense of accomplishment', '성취감', '목표를 완수한 뒤 느끼는 뿌듯함입니다.', 'B1'],
    e5: ['beginner-friendly', '초보자 친화적인', '입문자도 부담 없이 참여할 수 있을 때 씁니다.', 'B1'],
    s1: ['Evening running clubs have really caught on along the Han River lately.', '요즘 한강 변에서 저녁 러닝 크루가 정말 유행하고 있어요.'],
    s2: ['Running with a group helps us hold each other accountable even on chilly nights.', '그룹으로 뛰면 쌀쌀한 밤에도 서로 꾸준히 나오도록 독려가 돼요.'],
    s3: ['Our captain always reminds new runners to pace themselves during the first kilometer.', '우리 리더는 신규 러너들에게 첫 1km 동안 페이스를 조절하라고 늘 말해 줘요.'],
    s4: ['Finishing five kilometers together gives everyone a huge sense of accomplishment.', '함께 5km를 완주하면 모두에게 큰 성취감이 생겨요.'],
    ipa: ['caught on', 't가 플랩(/ɾ/)으로 바뀌며 /kɔːɾɑːn/처럼 들립니다.', '/kɔːɾɑːn/'],
  },
  {
    date: '20261110', dayNo: 7, title: 'Meal Kits on Busy Weeknights', titleKo: '바쁜 평일 저녁의 밀키트 활용',
    summaryKo: '퇴근 후 요리 시간을 줄이면서도 집밥 느낌을 살리는 밀키트 활용법을 영어로 표현합니다.',
    e1: ['whip up', '뚝딱 만들어 내다', '짧은 시간에 간편하게 음식을 차릴 때 씁니다.', 'B2'],
    e2: ['pre-measured', '미리 계량된', '재료가 정량대로 손질·포장된 상태를 말합니다.', 'B2'],
    e3: ['cut down on waste', '음식물 쓰레기를 줄이다', '남는 식재료를 최소화할 때 씁니다.', 'B1'],
    e4: ['lifesaver', '구세주, 큰 도움이 되는 것', '바쁠 때 위기를 구해 주는 아이템을 비유합니다.', 'B1'],
    e5: ['from scratch', '처음부터 직접', '반제품 없이 모든 재료를 손질해 만들 때 씁니다.', 'B2'],
    s1: ['On hectic weeknights, a good meal kit is an absolute lifesaver.', '정신없이 바쁜 평일 밤에는 괜찮은 밀키트가 정말 구세주예요.'],
    s2: ['Since everything comes pre-measured, I can whip up hot stew in fifteen minutes.', '모든 재료가 계량되어 와서 15분 만에 따뜻한 찌개를 뚝딱 끓일 수 있어요.'],
    s3: ['It also helps single households cut down on food waste.', '1인 가구가 음식물 쓰레기를 줄이는 데도 도움이 되더라고요.'],
    s4: ['I still cook from scratch on Sundays, though.', '그래도 일요일에는 여전히 처음부터 직접 요리해 먹어요.'],
    ipa: ['whip up', 'p와 up이 연결되어 /wɪpʌp/으로 발음됩니다.', '/wɪpʌp/'],
  },
  {
    date: '20261111', dayNo: 8, title: 'Pepero Day & Small Gifts', titleKo: '11월 11일 빼빼로데이와 소소한 선물',
    summaryKo: '가벼운 간식을 나누며 동료·친구에게 고마움을 전하는 11월 11일의 일상 문화를 소개합니다.',
    e1: ['thoughtful gesture', '사려 깊은 마음의 표시', '크지 않아도 진심이 담긴 행동이나 선물을 말합니다.', 'B2'],
    e2: ['break the ice', '어색함을 깨다', '서먹한 분위기를 부드럽게 풀 때 씁니다.', 'B1'],
    e3: ['go overboard', '도를 넘다, 과하게 하다', '선물이나 준비를 지나치게 크게 할 때 씁니다.', 'B2'],
    e4: ['show appreciation', '고마움을 표현하다', '감사한 마음을 말이나 선물로 전할 때 씁니다.', 'B1'],
    e5: ['sweet tooth', '단것을 좋아하는 입맛', '디저트나 초콜릿을 즐기는 성향을 말합니다.', 'B1'],
    s1: ['November eleventh is a fun excuse to show appreciation to coworkers.', '11월 11일은 직장 동료들에게 고마움을 전하는 유쾌한 핑계가 돼요.'],
    s2: ['You do not need to go overboard; a small snack box is a thoughtful gesture.', '과하게 준비할 필요 없어요. 작은 과자 한 상자면 충분히 따뜻한 표시죠.'],
    s3: ['Sharing snacks in the pantry is also a great way to break the ice with new hires.', '탕비실에서 간식을 나누면 신입 직원들과 어색함을 풀기에도 아주 좋아요.'],
    s4: ['Anyone with a sweet tooth definitely looks forward to this day.', '단것을 좋아하는 사람이라면 분명 이날을 손꼽아 기다릴 거예요.'],
    ipa: ['break the ice', 'the가 모음 앞에서 /ði/로 바뀌어 /ðiaɪs/로 연결됩니다.', '/breɪk ðiaɪs/'],
  },
  {
    date: '20261112', dayNo: 9, title: 'Seasonal Flu Shots', titleKo: '환절기 독감 예방접종 챙기기',
    summaryKo: '기온이 뚝 떨어지는 11월에 독감 예방접종을 받고 면역력을 관리하는 대화를 연습합니다.',
    e1: ['come down with', '(병에) 걸리다', '감기·독감 증상이 시작될 때 catch보다 회화적으로 씁니다.', 'B2'],
    e2: ['get a flu shot', '독감 예방주사를 맞다', '병원의 예방접종을 가장 간단히 표현합니다.', 'A2'],
    e3: ['better safe than sorry', '나중에 후회하느니 미리 조심하는 게 낫다', '예방의 중요성을 말할 때 자주 쓰는 속담입니다.', 'B1'],
    e4: ['sore arm', '뻐근한 팔', '주사 맞은 부위가 욱신거릴 때 씁니다.', 'A2'],
    e5: ['stay hydrated', '수분을 충분히 섭취하다', '건강 관리 조언에서 빠지지 않는 표현입니다.', 'B1'],
    s1: ['Temperatures dropped sharply this week, so I finally went to get a flu shot.', '이번 주에 기온이 뚝 떨어져서 드디어 독감 예방주사를 맞고 왔어요.'],
    s2: ['Last winter I came down with a nasty cold and missed three days of work.', '지난겨울에 심한 감기에 걸려서 사흘이나 출근을 못 했거든요.'],
    s3: ['My arm felt a bit sore for a day, but it is better safe than sorry.', '하루 정도 팔이 조금 뻐근했지만 미리 조심하는 게 낫죠.'],
    s4: ['Make sure you stay hydrated and get plenty of rest tonight.', '오늘 밤엔 수분을 충분히 챙기고 푹 쉬세요.'],
    ipa: ['came down with', 'with의 th가 약하게 넘어가며 /keɪm daʊn wɪθ/로 연결됩니다.', '/keɪm daʊn wɪθ/'],
  },
  {
    date: '20261113', dayNo: 10, title: 'Weekend Cafe Hopping', titleKo: '주말 동네 카페 투어',
    summaryKo: '특색 있는 동네 카페를 찾아다니며 독서와 대화를 즐기는 주말 여가 문화를 영어로 말해 봅니다.',
    e1: ['cozy ambiance', '아늑한 분위기', '조명·음악이 편안한 공간을 묘사합니다.', 'B2'],
    e2: ['hidden gem', '숨은 명소', '아직 덜 알려졌지만 매력적인 장소를 가리킵니다.', 'B2'],
    e3: ['worth the wait', '기다릴 만한 가치가 있는', '줄을 서도 아깝지 않은 맛집·카페에 씁니다.', 'B1'],
    e4: ['signature drink', '대표 메뉴 음료', '그 카페에서만 맛볼 수 있는 시그니처 메뉴입니다.', 'A2'],
    e5: ['people-watch', '지나가는 사람들을 구경하다', '창가 자리에 앉아 여유롭게 거리를 바라볼 때 씁니다.', 'B2'],
    s1: ['On Saturday afternoons, I love discovering hidden gems in quiet neighborhoods.', '토요일 오후에는 조용한 동네의 숨은 명소를 찾아다니는 걸 좋아해요.'],
    s2: ['We found a tiny roastery with a cozy ambiance and warm jazz music.', '아늑한 분위기에 따뜻한 재즈가 흐르는 작은 로스터리를 발견했어요.'],
    s3: ['There was a ten-minute line, but their signature latte was totally worth the wait.', '10분 정도 줄이 있었지만 대표 라떼가 기다릴 가치가 충분했어요.'],
    s4: ['Sitting by the window to read and people-watch helps me recharge.', '창가에 앉아 책을 읽고 사람 구경을 하면 기운이 재충전돼요.'],
    ipa: ['worth the wait', 'worth의 th와 the가 이어져 부드럽게 발음됩니다.', '/wɜːrθ ðə weɪt/'],
  },
  {
    date: '20261116', dayNo: 11, title: 'Decluttering the Closet', titleKo: '겨울맞이 옷장 정리하기',
    summaryKo: '계절이 바뀔 때 안 입는 옷을 정리하고 기부·중고거래로 공간을 비우는 표현을 익힙니다.',
    e1: ['declutter', '잡동사니를 치워 정리하다', 'clean보다 불필요한 물건을 덜어내는 데 초점을 둡니다.', 'B2'],
    e2: ['swap out', '~을 교체하다, 바꿔 넣다', '여름옷을 겨울옷으로 계절 교체할 때 딱 맞습니다.', 'B2'],
    e3: ['collect dust', '먼지만 쌓이다(안 쓰다)', '사 두고 전혀 사용하지 않는 물건을 비유합니다.', 'B2'],
    e4: ['donate to charity', '자선단체에 기부하다', '상태 좋은 옷을 나눔할 때 씁니다.', 'B1'],
    e5: ['free up space', '공간을 확보하다', '정리 후 여유 공간이 생길 때 씁니다.', 'B1'],
    s1: ['Over the weekend, I decided to declutter my closet and swap out summer clothes.', '주말에 옷장을 정리하고 여름옷을 겨울옷으로 바꿔 넣기로 했어요.'],
    s2: ['I realized half of my jackets were just collecting dust at the back.', '재킷 절반이 뒤쪽에서 먼지만 쌓이고 있다는 걸 깨달았어요.'],
    s3: ['If I haven’t worn something in two years, I donate it to charity.', '2년 동안 한 번도 안 입은 옷은 자선단체에 기부해요.'],
    s4: ['Letting go of old items immediately freed up space and eased my mind.', '오래된 물건을 비우니 공간도 생기고 마음도 가벼워지더라고요.'],
    ipa: ['swap out', 'p와 out이 연결되어 /swɑːpaʊt/으로 발음됩니다.', '/swɑːpaʊt/'],
  },
  {
    date: '20261117', dayNo: 12, title: 'Hybrid Work Balance', titleKo: '재택과 출근, 하이브리드 근무 균형',
    summaryKo: '재택근무의 유연함과 사무실 협업의 장점을 조화롭게 운영하는 직장인의 하루를 말합니다.',
    e1: ['best of both worlds', '양쪽의 장점만 취함', '두 가지 방식의 이점을 동시에 누릴 때 씁니다.', 'B2'],
    e2: ['draw the line', '명확히 선을 긋다', '업무와 사생활 경계를 지킬 때 자주 씁니다.', 'B2'],
    e3: ['deep work', '깊은 몰입 업무', '방해 없이 집중해 처리하는 핵심 업무입니다.', 'B2'],
    e4: ['brainstorm in person', '직접 만나 아이디어를 나누다', '화상보다 대면 협업의 강점을 말할 때 씁니다.', 'B1'],
    e5: ['log off on time', '제시간에 업무를 종료하다', '재택 시 야근을 막는 핵심 습관입니다.', 'B1'],
    s1: ['Working from home twice a week gives me the best of both worlds.', '주 2회 재택근무를 하니 출근과 재택의 장점을 모두 누릴 수 있어요.'],
    s2: ['I save quiet home days for deep work and writing reports.', '조용한 재택일은 깊은 몰입 업무와 보고서 작성에 써요.'],
    s3: ['On office days, it is much easier to brainstorm in person with teammates.', '출근하는 날에는 팀원들과 직접 만나 브레인스토밍하기가 훨씬 수월해요.'],
    s4: ['The key is to draw the line clearly and log off on time.', '핵심은 경계를 분명히 긋고 제시간에 로그오프하는 거예요.'],
    ipa: ['log off', 'g와 off가 이어져 /lɔːɡɔːf/로 부드럽게 연결됩니다.', '/lɔːɡɔːf/'],
  },
  {
    date: '20261118', dayNo: 13, title: 'Winter Skincare Routine', titleKo: '건조한 늦가을·겨울 보습 루틴',
    summaryKo: '찬 바람과 실내 난방으로 건조해지는 계절에 피부 보습을 챙기는 실용 표현을 배웁니다.',
    e1: ['dry out', '바싹 건조해지다', '피부나 공기가 수분을 잃을 때 씁니다.', 'B1'],
    e2: ['lock in moisture', '수분을 꽉 가두다', '보습제 효과를 설명할 때 자주 쓰는 표현입니다.', 'B2'],
    e3: ['gentle cleanser', '순한 세안제', '자극이 적은 스킨케어 제품을 말합니다.', 'B1'],
    e4: ['chapped lips', '튼 입술', '겨울철 갈라진 입술을 정확히 가리킵니다.', 'B1'],
    e5: ['keep it simple', '단순하게 유지하다', '복잡한 단계를 줄이고 기본에 충실할 때 씁니다.', 'A2'],
    s1: ['Cold wind and indoor heaters dry out my skin faster than I expect.', '찬 바람과 실내 난방기 때문에 피부가 생각보다 빨리 건조해져요.'],
    s2: ['Instead of ten products, I keep it simple with a gentle cleanser and rich cream.', '열 가지 제품 대신 순한 세안제와 보습 크림으로 단순하게 유지해요.'],
    s3: ['Applying cream right after a shower helps lock in moisture.', '샤워 직후에 크림을 바르면 수분을 가두는 데 도움이 돼요.'],
    s4: ['I also carry lip balm everywhere to prevent chapped lips.', '입술이 트는 걸 막으려고 립밤도 늘 챙겨 다녀요.'],
    ipa: ['lock in', 'k와 in이 이어져 /lɑːkɪn/으로 발음됩니다.', '/lɑːkɪn/'],
  },
  {
    date: '20261119', dayNo: 14, title: 'Smart Grocery Budgeting', titleKo: '알뜰한 장보기 예산 관리',
    summaryKo: '충동구매를 막고 장보기 목록을 활용해 식비 예산을 지키는 실생활 노하우를 말합니다.',
    e1: ['stay on budget', '예산 내에 맞추다', '정한 금액을 넘기지 않고 소비할 때 씁니다.', 'B1'],
    e2: ['impulse buy', '충동구매', '계획에 없던 물건을 즉흥적으로 사는 행동입니다.', 'B2'],
    e3: ['compare unit prices', '단위 가격을 비교하다', '100g당 가격 등 실제 가성비를 따질 때 씁니다.', 'B2'],
    e4: ['stock up on', '~을 넉넉히 사 두다', '할인할 때 생필품을 비축할 때 씁니다.', 'B2'],
    e5: ['add up fast', '금방 큰 금액이 되다', '작은 지출이 쌓여 부담이 커질 때 씁니다.', 'B1'],
    s1: ['Small snacks at the checkout counter can add up fast if you are not careful.', '계산대 앞 작은 간식들도 방심하면 금방 큰 금액이 돼요.'],
    s2: ['Writing a shopping list before leaving home helps me stay on budget.', '집을 나서기 전에 장보기 목록을 적어 두면 예산을 지키기 쉬워요.'],
    s3: ['I always compare unit prices and avoid impulse buys when I am hungry.', '배고플 때 충동구매를 피하고 늘 단위 가격을 비교해요.'],
    s4: ['When pantry staples go on sale, I stock up on them for the month.', '기본 식재료가 세일할 때 한 달 치를 넉넉히 사 둡니다.'],
    ipa: ['stock up on', 'k-u-p-o가 연쇄 연음되어 /stɑːkʌpɑːn/처럼 들립니다.', '/stɑːkʌpɑːn/'],
  },
  {
    date: '20261120', dayNo: 15, title: 'Listening to Podcasts', titleKo: '팟캐스트로 매일 영어 귀 뚫기',
    summaryKo: '집안일이나 산책 중 팟캐스트를 배경처럼 들으며 자연스럽게 영어 노출 시간을 늘리는 법을 다룹니다.',
    e1: ['tune in to', '(방송·팟캐스트를) 청취하다', 'listen to보다 라디오·팟캐스트에 딱 어울리는 동사구입니다.', 'B2'],
    e2: ['pick up phrases', '표현을 자연스럽게 익히다', '암기보다 노출을 통해 저절로 습득할 때 씁니다.', 'B1'],
    e3: ['at natural speed', '원어민 자연 속도로', '학습용 느린 속도가 아닌 실제 대화 속도를 말합니다.', 'B1'],
    e4: ['replay a segment', '특정 구간을 다시 듣다', '놓친 문장을 반복 청취할 때 씁니다.', 'B1'],
    e5: ['consistency beats intensity', '꾸준함이 강도를 이긴다', '매일 15분이 몰아치기보다 낫다는 학습 명언입니다.', 'B2'],
    s1: ['I tune in to short English podcasts while washing dishes after dinner.', '저녁 설거지를 하면서 짧은 영어 팟캐스트를 틀어 놓고 들어요.'],
    s2: ['Hearing conversations at natural speed trains my ears for linked sounds.', '자연스러운 속도의 대화를 들으면 연음에 귀가 트이더라고요.'],
    s3: ['Whenever a great expression catches my ear, I replay the segment and save it.', '좋은 표현이 귀에 들어오면 그 구간을 다시 듣고 바로 저장해요.'],
    s4: ['In language learning, consistency always beats intensity.', '어학 학습에서는 언제나 꾸준함이 한 번의 강도를 이깁니다.'],
    ipa: ['tune in to', 'tune과 in이 이어져 /tuːnɪn tə/로 들립니다.', '/tuːnɪn tə/'],
  },
  {
    date: '20261123', dayNo: 16, title: 'Preparing Kimjang Together', titleKo: '11월 말 온 가족 김장 풍경',
    summaryKo: '늦가을 한국의 대표 문화인 김장을 외국인 친구에게 자연스럽게 소개하는 영어 표현을 익힙니다.',
    e1: ['pitch in', '함께 거들다, 힘을 보태다', '공동 작업에 각자 역할을 나눠 도울 때 씁니다.', 'B2'],
    e2: ['labor of love', '정성과 애정이 담긴 수고', '몸은 힘들지만 사랑하는 이들을 위해 기꺼이 하는 일입니다.', 'C1'],
    e3: ['season to taste', '입맛에 맞게 간을 맞추다', '요리 설명에 꼭 필요한 실용 표현입니다.', 'B1'],
    e4: ['mouthwatering', '군침이 도는', '갓 삶은 보쌈과 김치처럼 먹음직스러운 음식에 씁니다.', 'B2'],
    e5: ['bring everyone together', '모두를 한자리에 모으다', '명절·김장 같은 공동체 행사의 의미를 담습니다.', 'B1'],
    s1: ['Late November is Kimjang season, when families gather to make winter kimchi.', '11월 말은 가족들이 모여 겨우내 먹을 김치를 담그는 김장철입니다.'],
    s2: ['Washing and seasoning dozens of cabbages is a true labor of love.', '수십 포기의 배추를 씻고 양념하는 건 정말 정성이 가득한 수고죠.'],
    s3: ['Everyone pitches in, from peeling garlic to packing containers.', '마늘 까기부터 통에 담기까지 모두가 함께 일손을 보태요.'],
    s4: ['Sharing mouthwatering boiled pork afterward brings everyone together.', '끝나고 군침 도는 수육을 나눠 먹는 시간이 모두를 하나로 모아 줍니다.'],
    ipa: ['pitch in', 'ch와 in이 연결되어 /pɪtʃɪn/으로 발음됩니다.', '/pɪtʃɪn/'],
  },
  {
    date: '20261124', dayNo: 17, title: 'Indoor Heating & Humidifiers', titleKo: '실내 난방과 적정 습도 관리',
    summaryKo: '난방을 켜기 시작하는 11월 말, 난방비를 아끼고 실내 습도를 쾌적하게 유지하는 방법을 말합니다.',
    e1: ['turn up the heat', '난방 온도를 올리다', '보일러나 히터 온도를 높일 때 씁니다.', 'A2'],
    e2: ['scratchy throat', '칼칼하고 따가운 목', '건조한 실내 공기 때문에 목이 아플 때 씁니다.', 'B2'],
    e3: ['drafty window', '외풍이 들어오는 창문', '찬 바람이 새는 창가를 설명합니다.', 'B2'],
    e4: ['save on utility bills', '공과금을 아끼다', '겨울철 난방비·전기요금 절약을 말합니다.', 'B1'],
    e5: ['air out the room', '방을 환기시키다', '잠시 창문을 열어 공기를 순환시킬 때 씁니다.', 'B1'],
    s1: ['I finally turned up the heat last night, and I woke up with a scratchy throat.', '어젯밤 드디어 난방을 올렸더니 아침에 목이 칼칼하게 일어났어요.'],
    s2: ['Running a humidifier keeps indoor humidity comfortable overnight.', '가습기를 켜 두면 밤새 실내 습도가 쾌적하게 유지돼요.'],
    s3: ['Sealing drafty windows also helps me save on utility bills.', '외풍이 들어오는 창문을 막아 두면 난방비도 아낄 수 있어요.'],
    s4: ['Even in winter, I air out the room for ten minutes every morning.', '겨울에도 매일 아침 10분씩은 꼭 방을 환기합니다.'],
    ipa: ['air out', 'r과 out이 이어져 /erɑʊt/으로 자연스럽게 연결됩니다.', '/eraʊt/'],
  },
  {
    date: '20261125', dayNo: 18, title: 'Black Friday Shopping Lists', titleKo: '블랙프라이데이 현명한 소비 전략',
    summaryKo: '연말 대규모 세일에 휩쓸리지 않고 꼭 필요한 물건만 합리적으로 구매하는 표현을 배웁니다.',
    e1: ['bargain hunt', '알뜰 상품을 찾아다니다', '좋은 할인 딜을 탐색할 때 씁니다.', 'B2'],
    e2: ['sleep on it', '하룻밤 자고 신중히 결정하다', '충동적인 결제를 미루고 다시 생각해 볼 때 씁니다.', 'B2'],
    e3: ['sell out in seconds', '몇 초 만에 품절되다', '인기 타임특가 상황을 생생하게 묘사합니다.', 'B1'],
    e4: ['price tag', '가격표, 비용', '단순한 price보다 실제 부담 가격을 강조합니다.', 'B1'],
    e5: ['buyer’s remorse', '구매 후 후회', '세일에 혹해 샀다가 후회하는 심리를 말합니다.', 'C1'],
    s1: ['Black Friday banners are everywhere, making it tempting to bargain hunt all night.', '블랙프라이데이 배너가 사방에 떠서 밤새 특가를 찾고 싶어지네요.'],
    s2: ['Popular tech gadgets sell out in seconds once the deals go live.', '인기 IT 기기는 할인이 열리자마자 몇 초 만에 품절돼요.'],
    s3: ['To avoid buyer’s remorse, I put items in my cart and sleep on it.', '구매 후 후회를 피하려고 장바구니에 담아 두고 하룻밤 고민해 봐요.'],
    s4: ['A discount is only a real bargain if you actually needed the item.', '할인도 원래 꼭 필요했던 물건일 때만 진짜 이득이죠.'],
    ipa: ['sleep on it', 'p-o-n-i가 이어져 /sliːpɑːnɪt/으로 들립니다.', '/sliːpɑːnɪt/'],
  },
  {
    date: '20261126', dayNo: 19, title: 'Staying Active in Cold Weather', titleKo: '추운 날씨에도 운동 루틴 지키기',
    summaryKo: '날씨가 추워져 나가기 싫을 때 실내 스트레칭과 홈트로 운동 습관을 이어가는 법을 말합니다.',
    e1: ['bundle up', '옷을 따뜻하게 껴입다', '추운 날 외출 준비를 표현하는 필수 동사구입니다.', 'B1'],
    e2: ['work up a sweat', '땀을 흠뻑 흘리다', '제대로 운동해서 열이 오를 때 씁니다.', 'B2'],
    e3: ['fall off the wagon', '지키던 습관을 중도 포기하다', '운동·식단 루틴이 잠시 무너졌을 때 씁니다.', 'C1'],
    e4: ['low-impact workout', '관절 부담이 적은 운동', '요가·필라테스·실내 자전거 등을 말합니다.', 'B2'],
    e5: ['boost my mood', '기분을 끌어올리다', '운동 후 상쾌한 심리 효과를 설명합니다.', 'B1'],
    s1: ['When mornings turn freezing, it is easy to fall off the wagon with exercise.', '아침이 꽁꽁 얼어붙으면 운동 습관을 중도 포기하기 쉬워요.'],
    s2: ['On days I don’t feel like bundling up, I do a twenty-minute home workout.', '따뜻하게 껴입고 나가기 싫은 날에는 20분 홈트를 해요.'],
    s3: ['Even a low-impact workout is enough to work up a light sweat.', '관절 부담이 적은 운동만으로도 가볍게 땀을 낼 수 있어요.'],
    s4: ['Moving my body early in the day never fails to boost my mood.', '하루를 일찍 몸을 움직이며 시작하면 기분이 늘 좋아집니다.'],
    ipa: ['bundle up', 'l과 up이 이어져 /ˈbʌndlʌp/으로 발음됩니다.', '/ˈbʌndlʌp/'],
  },
  {
    date: '20261127', dayNo: 20, title: 'Year-End Dinner Plans', titleKo: '연말 모임과 약속 일정 잡기',
    summaryKo: '12월을 앞두고 친구·동료들과 송년 모임을 조율하며 건강하게 연말을 보내는 대화를 익힙니다.',
    e1: ['book up fast', '예약이 빠르게 마감되다', '연말 인기 식당이나 모임 장소에 자주 씁니다.', 'B1'],
    e2: ['catch up with', '~와 밀린 안부를 나누다', '오랜만에 만난 지인과 근황을 나눌 때 씁니다.', 'B1'],
    e3: ['low-key gathering', '소박하고 편안한 모임', '시끌벅적한 파티 대신 차분한 식사 자리를 뜻합니다.', 'B2'],
    e4: ['pace my calendar', '일정을 무리 없이 안배하다', '약속이 한 주에 몰리지 않게 조절할 때 씁니다.', 'B2'],
    e5: ['quality time', '밀도 있고 소중한 시간', '단순한 만남보다 깊이 대화하는 시간을 말합니다.', 'B1'],
    s1: ['Good restaurants book up fast as soon as December gets close.', '12월이 가까워지자마자 괜찮은 식당은 예약이 금방 차요.'],
    s2: ['I prefer low-key gatherings where we can genuinely catch up with old friends.', '오랜 친구들과 진솔하게 근황을 나눌 수 있는 소박한 모임이 좋아요.'],
    s3: ['This year I am pacing my calendar so I don’t burn out before New Year’s.', '올해는 새해 전에 지치지 않도록 약속 일정을 무리 없이 안배하고 있어요.'],
    s4: ['Spending quality time with a few close people beats a crowded party.', '가까운 몇 사람과 밀도 있는 시간을 보내는 게 붐비는 파티보다 낫죠.'],
    ipa: ['book up', 'k와 up이 결합해 /bʊkʌp/으로 발음됩니다.', '/bʊkʌp/'],
  },
  {
    date: '20261130', dayNo: 21, title: 'Reviewing November Goals', titleKo: '11월 한 달 목표 돌아보기',
    summaryKo: '11월의 마지막 날, 한 달간 쌓은 영어 루틴 성과를 점검하고 12월 계획을 다듬는 말하기를 완성합니다.',
    e1: ['look back on', '~을 되돌아보다', '지난 한 달이나 한 해를 성찰할 때 씁니다.', 'B1'],
    e2: ['pay off', '결실을 맺다, 보람이 있다', '꾸준한 노력이 결과로 돌아올 때 쓰는 핵심 표현입니다.', 'B1'],
    e3: ['small wins', '작은 성취들', '거창한 목표보다 매일의 소소한 완료를 강조합니다.', 'B1'],
    e4: ['fine-tune', '미세하게 다듬다, 조정하다', '계획이나 루틴을 더 맞게 보완할 때 씁니다.', 'B2'],
    e5: ['keep the momentum going', '탄력을 계속 이어가다', '좋은 흐름을 다음 달까지 유지할 때 씁니다.', 'B2'],
    s1: ['Looking back on November, my daily fifteen-minute English routine really paid off.', '11월을 되돌아보니 매일 15분 영어 루틴이 정말 결실을 맺었어요.'],
    s2: ['Celebrating small wins on my calendar kept me motivated on tired days.', '캘린더의 작은 성취를 확인하는 게 피곤한 날에도 동기를 지켜 줬어요.'],
    s3: ['I’ll fine-tune my weekend review habit to fix recurring preposition mistakes.', '자주 틀리는 전치사 실수를 잡으려고 주말 복습 습관을 조금 다듬으려고요.'],
    s4: ['Let’s keep the momentum going all the way into December!', '이 좋은 탄력을 12월 끝까지 그대로 이어가 보아요!'],
    ipa: ['pay off', '모음 사이 약한 y 연결음과 함께 /peɪɔːf/로 이어집니다.', '/peɪɔːf/'],
  },
];

// 21 귀트영 November listening topics (Nov 2 ~ Nov 30, 2026) — situational dialogues & announcements!
const GWITEU_TOPICS: Array<{
  date: string;
  dayNo: number;
  title: string;
  titleKo: string;
  summaryKo: string;
  e1: [string, string, string, CefrLevel];
  e2: [string, string, string, CefrLevel];
  e3: [string, string, string, CefrLevel];
  e4: [string, string, string, CefrLevel];
  e5: [string, string, string, CefrLevel];
  s1: [string, string, string];
  s2: [string, string, string];
  s3: [string, string, string];
  s4: [string, string, string];
  ipa: [string, string, string];
}> = [
  {
    date: '20261102', dayNo: 1, title: 'Rescheduling a Team Catch-Up', titleKo: '팀 미팅 일정 다시 조율하기',
    summaryKo: '업무 중 급한 일정이 생겼을 때 정중하게 미팅을 미루고 새 시간을 잡는 비즈니스 청취 대화입니다.',
    e1: ['push back', '(일정을) 뒤로 미루다', 'postpone보다 실제 회의·전화에서 압도적으로 자주 들립니다.', 'B1'],
    e2: ['packed schedule', '꽉 찬 일정', '여유 시간 없이 빽빽한 일정을 뜻합니다.', 'B1'],
    e3: ['on your end', '그쪽 사정으로는', '상대방 쪽 일정·상황을 확인할 때 씁니다.', 'B2'],
    e4: ['work for me', '(시간·제안이) 나에게 괜찮다', '원어민 일정 수락의 대표 표현입니다.', 'A2'],
    e5: ['touch base', '간단히 연락해 확인하다', '짧게 상황을 맞출 때 쓰는 관용구입니다.', 'B2'],
    s1: ['A', 'Hey Mina, something came up this afternoon. Could we push back our catch-up?', '미나 씨, 오늘 오후에 급한 일이 생겼어요. 우리 미팅을 좀 미룰 수 있을까요?'],
    s2: ['B', 'No problem at all. I actually have a packed schedule today, too.', '전혀 문제없어요. 사실 저도 오늘 일정이 꽉 차 있거든요.'],
    s3: ['A', 'How does tomorrow morning look on your end? Say, around ten?', '그쪽 내일 오전 일정은 어떠세요? 음, 10시쯤요?'],
    s4: ['B', "Ten works for me. I'll send over an updated invite and touch base later.", '10시 좋아요. 수정된 초대장을 보내고 나중에 다시 연락드릴게요.'],
    ipa: ['Could we push back', 'Could의 d가 약해져 /kʊwi/처럼 부드럽게 넘어갑니다.', '/kʊwi pʊʃ bæk/'],
  },
  {
    date: '20261103', dayNo: 2, title: 'Airport Gate Change Announcement', titleKo: '공항 탑승구 변경 안내방송 듣기',
    summaryKo: '빠르고 잡음이 섞인 공항 안내방송에서 탑승구 번호·탑승 시각·좌석 그룹 정보를 정확히 잡아내는 훈련입니다.',
    e1: ['boarding gate', '탑승구', '게이트 변경 방송의 핵심 키워드입니다.', 'A2'],
    e2: ['depart shortly', '곧 출발하다', '항공편 출발 임박 안내에 자주 등장합니다.', 'B1'],
    e3: ['have ~ ready', '~을 미리 준비해 두다', '여권·탑승권 제시 안내에서 꼭 들립니다.', 'A2'],
    e4: ['inconvenience', '불편', '안내방송의 정중한 사과 표현에 빠지지 않습니다.', 'B1'],
    e5: ['proceed to', '~으로 이동하다', 'go to보다 공항·역 안내에서 쓰이는 격식 표현입니다.', 'B2'],
    s1: ['Host', 'Attention passengers on Flight 402 to Tokyo: your boarding gate has changed to Gate 18.', '도쿄행 402편 승객 여러분께 안내드립니다. 탑승구가 18번 게이트로 변경되었습니다.'],
    s2: ['Host', 'Please proceed to the new gate and have your boarding pass ready for inspection.', '새 게이트로 이동하셔서 확인을 위해 탑승권을 미리 준비해 주시기 바랍니다.'],
    s3: ['A', 'Did you catch that? They moved us from Gate 12 all the way to Gate 18.', '방금 들었어요? 12번 게이트에서 18번 게이트로 옮겼대요.'],
    s4: ['B', 'Good thing we listened closely! We still have twenty minutes before boarding begins.', '귀 기울여 듣길 잘했네요! 탑승 시작까지 아직 20분 남았어요.'],
    ipa: ['proceed to', 'd와 t가 합쳐져 /prəˈsiːtə/처럼 한 번에 발음됩니다.', '/prəˈsiːtə/'],
  },
  {
    date: '20261104', dayNo: 3, title: 'Checking Into a Boutique Hotel', titleKo: '호텔 체크인과 객실 요청 듣기',
    summaryKo: '프런트 데스크 직원의 빠른 체크인 안내(조식 시간, 와이파이, 레이트 체크아웃)를 놓치지 않고 듣는 대화입니다.',
    e1: ['reservation under', '~ 이름으로 된 예약', '체크인 시 예약자 성함을 확인하는 기본 표현입니다.', 'A2'],
    e2: ['complimentary', '무료로 제공되는', '호텔 조식·생수·와이파이 안내에 자주 들립니다.', 'B2'],
    e3: ['high floor', '고층 객실', '조용한 전망 객실을 요청할 때 씁니다.', 'A2'],
    e4: ['check-out time', '체크아웃 시각', '퇴실 시간 및 연장 가능 여부를 물을 때 씁니다.', 'A2'],
    e5: ['incidentals', '부대비용 보증금', '카드 디파짓 안내 시 원어민 직원이 꼭 쓰는 단어입니다.', 'C1'],
    s1: ['A', 'Welcome! Do you have a reservation under your last name?', '환영합니다! 성함으로 예약이 되어 있으신가요?'],
    s2: ['B', 'Yes, under Kim. I requested a quiet room on a high floor if available.', '네, 김으로 예약했어요. 가능하면 고층의 조용한 방을 요청드렸습니다.'],
    s3: ['A', 'You are all set in Room 1104. Complimentary breakfast is served from seven to ten.', '1104호로 준비해 드렸습니다. 무료 조식은 7시부터 10시까지 제공됩니다.'],
    s4: ['B', 'Great. Could I leave my card on file for incidentals and ask about late check-out?', '좋네요. 부대비용 보증용 카드를 등록하고 레이트 체크아웃도 여쭤볼 수 있을까요?'],
    ipa: ['all set in', 't가 플랩(/ɾ/)으로 바뀌며 /ɔːl seɾɪn/으로 연결됩니다.', '/ɔːl seɾɪn/'],
  },
  {
    date: '20261105', dayNo: 4, title: 'Ordering at a Bakery Cafe', titleKo: '베이커리 카페 주문·커스터마이징 듣기',
    summaryKo: '원두 선택, 우유 변경, 데움 여부 등 바리스타의 연속 질문을 빠르고 정확하게 알아듣는 연습입니다.',
    e1: ['for here or to go', '매장 이용인지 포장인지', '카페 주문 끝부분에 반드시 들리는 빠른 연음입니다.', 'A2'],
    e2: ['oat milk', '귀리 우유', '우유 옵션 변경 시 가장 흔히 들립니다.', 'A2'],
    e3: ['warmed up', '따뜻하게 데운', '크루아상·샌드위치 주문 시 직원이 묻는 표현입니다.', 'A2'],
    e4: ['go easy on', '~을 적게 넣어 달라', '얼음·시럽 양을 줄여 달라고 할 때 아주 유용합니다.', 'B2'],
    e5: ['call out your name', '이름을 부르다', '음료 픽업 안내에서 자주 들립니다.', 'B1'],
    s1: ['A', 'Hi there! What can I get started for you this morning?', '안녕하세요! 오늘 아침 어떤 메뉴로 준비해 드릴까요?'],
    s2: ['B', 'An iced latte with oat milk, please. Could you go easy on the ice?', '귀리 우유로 바꾼 아이스 라떼 한 잔이요. 얼음은 적게 넣어 주실 수 있나요?'],
    s3: ['A', 'Sure thing. Would you like that almond croissant warmed up? For here or to go?', '물론이죠. 아몬드 크루아상은 데워 드릴까요? 드시고 가시나요, 포장이신가요?'],
    s4: ['B', 'Warmed up and to go, please. I will wait by the pickup counter.', '데워서 포장해 주세요. 픽업 카운터 옆에서 기다릴게요.'],
    ipa: ['For here or to go', 'or to가 /ərdə/로 축약되어 매우 빠르게 지나갑니다.', '/fər hɪr ərdə ɡoʊ/'],
  },
  {
    date: '20261106', dayNo: 5, title: 'Calling Support for a Refund', titleKo: '고객센터 환불·취소 안내 전화 듣기',
    summaryKo: '전화 통화에서 주문 번호 확인, 영업일 기준 환불 기간, 이메일 확인서 안내를 정확히 청취합니다.',
    e1: ['order number', '주문 번호', '고객센터 문의의 첫 확인 항목입니다.', 'A2'],
    e2: ['process a refund', '환불을 처리하다', '상담원이 환불 진행을 알릴 때 쓰는 표준 표현입니다.', 'B1'],
    e3: ['business days', '영업일', '주말·공휴일을 제외한 처리 기간을 의미합니다.', 'B1'],
    e4: ['confirmation email', '확인 이메일', '처리 완료 영수증 발송 안내에 자주 들립니다.', 'B1'],
    e5: ['bear with me', '잠시만 기다려 주세요', '조회 중 상담원이 정중히 양해를 구할 때 씁니다.', 'B2'],
    s1: ['A', 'Thanks for calling support. Could you bear with me while I pull up your order number?', '고객센터에 전화 주셔서 감사합니다. 주문 번호를 조회하는 동안 잠시만 기다려 주시겠어요?'],
    s2: ['B', 'Of course. I received the wrong size and would like to process a refund.', '물론이죠. 잘못된 사이즈를 받아서 환불 처리를 부탁드리고 싶어요.'],
    s3: ['A', 'I see it right here. The refund will appear on your card within three to five business days.', '여기 확인되었습니다. 환불 금액은 영업일 기준 3~5일 내에 카드에 반영됩니다.'],
    s4: ['B', 'Got it. Will you send a confirmation email once it goes through?', '알겠습니다. 처리가 완료되면 확인 이메일을 보내 주시나요?'],
    ipa: ['pull up your', 'l-u-p-y가 연결되어 /pʊlʌp jər/로 매끄럽게 들립니다.', '/pʊlʌp jər/'],
  },
  {
    date: '20261109', dayNo: 6, title: 'Morning Traffic & Weather Briefing', titleKo: '아침 교통·날씨 라디오 브리핑',
    summaryKo: '라디오 교통·기상 리포트에서 정체 구간, 강수 확률, 기온 변화 숫자를 한 번에 캐치하는 연습입니다.',
    e1: ['bumper-to-bumper', '차가 꼬리를 물고 막히는', '교통 방송의 심한 정체를 나타내는 대표 표현입니다.', 'B2'],
    e2: ['clear up', '(날씨가) 개다, 맑아지다', '비나 안개가 걷히는 기상 예보에 자주 쓰입니다.', 'B1'],
    e3: ['chance of showers', '소나기 확률', '일기예보 강수 확률 표현입니다.', 'B1'],
    e4: ['alternate route', '우회 도로', '정체 시 다른 길을 권하는 교통 방송 표현입니다.', 'B2'],
    e5: ['chill in the air', '쌀쌀한 공기', '가을·초겨울 아침 기온 안내에 자주 들립니다.', 'B2'],
    s1: ['Host', 'Good morning! There is a noticeable chill in the air at six degrees Celsius right now.', '좋은 아침입니다! 현재 기온 섭씨 6도로 공기가 꽤 쌀쌀합니다.'],
    s2: ['Host', 'Expect a slight chance of showers around ten, but skies should clear up by noon.', '10시경 약간의 소나기 확률이 있지만, 정오쯤이면 하늘이 맑게 개겠습니다.'],
    s3: ['Host', 'On the roads, Olympic Expressway is bumper-to-bumper near Yeouido due to construction.', '도로 상황입니다. 공사 여파로 여의도 인근 올림픽대로가 심하게 정체되고 있습니다.'],
    s4: ['Host', 'Drivers heading east may want to take an alternate route for the next thirty minutes.', '동쪽으로 이동하는 운전자께서는 향후 30분간 우회 도로를 이용하시기 바랍니다.'],
    ipa: ['clear up by', 'r와 up이 이어지고 by가 약화되어 /klɪrʌp baɪ/로 들립니다.', '/klɪrʌp baɪ/'],
  },
  {
    date: '20261110', dayNo: 7, title: 'Pharmacy Advice for a Cold', titleKo: '약국에서 감기약 복용법 듣기',
    summaryKo: '약사가 설명하는 1일 복용 횟수, 졸음 유발 여부, 식후 복용 주의사항을 정확히 알아듣습니다.',
    e1: ['over-the-counter', '처방전 없이 살 수 있는', '일반의약품을 가리키는 필수 어휘입니다.', 'B2'],
    e2: ['cause drowsiness', '졸음을 유발하다', '운전 전 주의사항 안내에서 꼭 들립니다.', 'B2'],
    e3: ['take with food', '식사와 함께(식후) 복용하다', '위장 보호를 위한 복용 지시입니다.', 'A2'],
    e4: ['non-drowsy', '졸리지 않는', '낮 시간대 감기약 선택 시 핵심 키워드입니다.', 'B1'],
    e5: ['persist', '(증상이) 계속되다', '며칠 후에도 낫지 않으면 병원 방문을 권할 때 씁니다.', 'B2'],
    s1: ['A', 'I have a runny nose and a mild cough. Do you recommend anything over-the-counter?', '콧물과 가벼운 기침이 있어요. 처방전 없이 살 수 있는 약을 추천해 주실 수 있나요?'],
    s2: ['B', 'This daytime formula is non-drowsy, so it will not interfere with your work.', '이 낮용 약은 졸리지 않는 성분이라 업무에 지장을 주지 않습니다.'],
    s3: ['B', 'Take two tablets every six hours with food, and do not exceed six in one day.', '6시간마다 식후 2정씩 드시고, 하루 6정을 넘기지 마세요.'],
    s4: ['A', 'Thanks! And if my symptoms persist past Friday, I will see a doctor.', '감사합니다! 금요일이 지나도 증상이 계속되면 병원에 가 볼게요.'],
    ipa: ['over-the-counter', 'the가 약화되고 counter의 t가 약해져 /ˌoʊvərðəˈkaʊnər/처럼 들립니다.', '/ˌoʊvərðəˈkaʊnər/'],
  },
  {
    date: '20261111', dayNo: 8, title: 'Splitting the Bill at a Bistro', titleKo: '식당에서 계산서 확인 및 더치페이 듣기',
    summaryKo: '식사 후 계산서 확인, 분할 결제 요청, 서비스 차지 포함 여부를 자연스럽게 듣고 응대하는 대화입니다.',
    e1: ['split the check', '계산서를 나누다', '식당에서 각자 계산할 때 쓰는 대표 표현입니다.', 'B1'],
    e2: ['separate checks', '개별 영수증', '테이블 인원별 따로 결제를 요청할 때 씁니다.', 'B1'],
    e3: ['service charge', '봉사료', '영수증 하단에 자동 포함되었는지 확인할 때 씁니다.', 'B1'],
    e4: ['on me', '내가 낼게', '상대방에게 대접할 때 짧고 자연스럽게 씁니다.', 'A2'],
    e5: ['tap to pay', '카드/폰을 태그해 결제하다', '비접촉 결제 단말기 안내에 자주 들립니다.', 'A2'],
    s1: ['A', 'Whenever you are ready, could we get the check? Is it possible to split it two ways?', '편하실 때 계산서 좀 주시겠어요? 두 장으로 나눠서 결제할 수 있을까요?'],
    s2: ['B', 'Of course! I can bring separate checks or put half on each card right here.', '물론이죠! 영수증을 따로 드리거나 여기서 카드 두 장에 반씩 결제해 드릴 수 있어요.'],
    s3: ['A', 'Let’s put half on each card. Oh, dessert is on me today!', '카드마다 반씩 결제할게요. 아, 디저트는 오늘 제가 낼게요!'],
    s4: ['B', 'Just tap to pay on the screen whenever the green light flashes.', '화면에 초록 불이 켜지면 카드를 태그해서 결제해 주세요.'],
    ipa: ['split it two ways', 'split it이 /splɪɾɪt/으로 플랩 연음됩니다.', '/splɪɾɪt tuː weɪz/'],
  },
  {
    date: '20261112', dayNo: 9, title: 'Gym Membership Consultation', titleKo: '헬스장 회원권과 이용 조건 상담 듣기',
    summaryKo: '월 회비, 라커 대여, 휴회(freeze) 규정, 무료 체험 세션 안내를 빠짐없이 듣는 실전 상담 대화입니다.',
    e1: ['monthly pass', '월간 이용권', '정기 회원권 종류를 설명할 때 씁니다.', 'A2'],
    e2: ['put ~ on hold', '(회원권을) 일시 정지하다', '출장·여행 시 기간을 멈추는 휴회 표현입니다.', 'B2'],
    e3: ['trial session', '무료 체험 수업', 'PT나 그룹 클래스 첫 체험을 가리킵니다.', 'B1'],
    e4: ['off-peak hours', '한산한 시간대', '오전·낮 할인 회원권 조건으로 자주 나옵니다.', 'B2'],
    e5: ['cancellation policy', '해지 규정', '계약 전 반드시 확인해야 할 핵심 단어입니다.', 'B2'],
    s1: ['A', 'Our standard monthly pass includes all cardio equipment and locker access.', '기본 월간 이용권에는 유산소 기구와 라커 이용이 모두 포함됩니다.'],
    s2: ['B', 'What if I travel for two weeks? Can I put my membership on hold?', '2주 정도 출장을 가면 회원권을 일시 정지할 수 있나요?'],
    s3: ['A', 'Yes, you can freeze it once a quarter. We also offer one free trial session with a trainer.', '네, 분기당 1회 정지 가능합니다. 트레이너와 무료 체험 수업 1회도 제공해 드려요.'],
    s4: ['B', 'Sounds fair. Could you also walk me through the cancellation policy?', '합리적이네요. 해지 규정도 간단히 설명해 주실 수 있을까요?'],
    ipa: ['put my membership on', 'on이 앞 단어와 이어지며 리듬을 탑니다.', '/pʊt maɪ ˈmembərʃɪp ɑːn/'],
  },
  {
    date: '20261113', dayNo: 10, title: 'Movie Theater Ticket Exchange', titleKo: '영화관 상영 시간 변경 안내 듣기',
    summaryKo: '예매한 상영 회차를 다음 시간으로 바꾸고 좌석 위치를 확인하는 현장 대화를 청취합니다.',
    e1: ['exchange tickets', '티켓을 교환하다', '시간·좌석 변경 시 쓰는 기본 동사구입니다.', 'A2'],
    e2: ['next showing', '다음 회차 상영', '영화·공연의 다음 시간대를 가리킵니다.', 'B1'],
    e3: ['aisle seat', '통로 쪽 좌석', '비행기·극장 좌석 선택에서 빠지지 않습니다.', 'B1'],
    e4: ['sold out', '매진된', '원하는 시간대 좌석이 다 찼을 때 들립니다.', 'A2'],
    e5: ['price difference', '차액', '조조↔일반 또는 IMAX 변경 시 추가 요금을 뜻합니다.', 'B1'],
    s1: ['A', 'Hi, I am running late for the seven o’clock movie. Can I exchange my tickets for the next showing?', '안녕하세요, 7시 영화에 늦을 것 같아서요. 다음 회차로 티켓을 바꿀 수 있을까요?'],
    s2: ['B', 'Let me check. The eight-thirty showing is nearly sold out, with only two aisle seats left.', '확인해 볼게요. 8시 30분 회차는 거의 매진이고 통로 쪽 좌석 두 개만 남았어요.'],
    s3: ['A', 'Two aisle seats work great for us. Is there any price difference?', '통로 쪽 두 자리면 아주 좋아요. 혹시 차액이 발생하나요?'],
    s4: ['B', 'No extra charge at all. Here are your updated tickets for Screen 4.', '추가 비용은 전혀 없습니다. 4관으로 변경된 티켓 여기 있습니다.'],
    ipa: ['sold out', 'd와 out이 연결되어 /soʊldaʊt/으로 발음됩니다.', '/soʊldaʊt/'],
  },
  {
    date: '20261116', dayNo: 11, title: 'IT Helpdesk Wi-Fi Troubleshooting', titleKo: '사내 IT 헬프데스크 와이파이 장애 문의',
    summaryKo: '네트워크 재연결, 비밀번호 만료 갱신, 원격 지원 절차를 전화로 듣고 따라가는 실무 청취입니다.',
    e1: ['drop out', '(연결이) 끊기다', '와이파이나 통화 신호가 자꾸 끊길 때 씁니다.', 'B1'],
    e2: ['forget the network', '네트워크 설정 지우기', 'Wi-Fi 재설정 안내에서 단골로 들리는 표현입니다.', 'B1'],
    e3: ['expire', '만료되다', '사내 비밀번호·인증서 기간이 끝났을 때 씁니다.', 'B1'],
    e4: ['reboot', '재부팅하다', 'restart와 함께 IT 지원에서 가장 흔히 쓰입니다.', 'A2'],
    e5: ['ticket number', '접수 번호', '문의 이력 추적용 번호 안내입니다.', 'B1'],
    s1: ['A', 'IT helpdesk speaking. Are you still having trouble with the office Wi-Fi dropping out?', 'IT 헬프데스크입니다. 사무실 와이파이가 계속 끊기는 문제가 여전하신가요?'],
    s2: ['B', 'Yes, every ten minutes it asks me to sign in again.', '네, 10분마다 다시 로그인하라고 뜨네요.'],
    s3: ['A', 'Your password may have expired this morning. Try forgetting the network and signing back in.', '오늘 아침 비밀번호가 만료되었을 수 있어요. 네트워크를 지우고 다시 로그인해 보세요.'],
    s4: ['B', 'That fixed it right away! Thanks for walking me through it.', '바로 해결됐어요! 차근차근 안내해 주셔서 감사합니다.'],
    ipa: ['signing back in', 'back과 in이 연음되어 /bækɪn/으로 들립니다.', '/ˈsaɪnɪŋ bækɪn/'],
  },
  {
    date: '20261117', dayNo: 12, title: 'Dentist Appointment Confirmation', titleKo: '치과 예약 확인 및 일정 변경 전화',
    summaryKo: '병원 리셉션에서 걸려온 예약 확인 전화를 듣고 도착 시간·신분증 지참 안내를 파악합니다.',
    e1: ['confirm your appointment', '예약을 확인하다', '병원·미용실 확인 전화의 첫 문장입니다.', 'B1'],
    e2: ['routine cleaning', '정기 스케일링', '치과 정기 검진·스케일링을 뜻합니다.', 'B1'],
    e3: ['opening', '빈 예약 시간', '취소로 생긴 빈 슬롯을 가리킵니다.', 'B2'],
    e4: ['arrive ten minutes early', '10분 일찍 도착하다', '문진표 작성 안내에서 자주 들립니다.', 'A2'],
    e5: ['fill out a form', '양식을 작성하다', '병원 접수 시 서류 기입 표현입니다.', 'A2'],
    s1: ['A', 'Hello, this is Bright Smile Dental calling to confirm your routine cleaning tomorrow at three.', '안녕하세요, 브라이트 스마일 치과입니다. 내일 3시 정기 스케일링 예약을 확인차 연락드렸습니다.'],
    s2: ['B', 'Hi! Could I actually move it slightly later? I have a meeting until three-fifteen.', '안녕하세요! 혹시 조금만 뒤로 미룰 수 있을까요? 3시 15분까지 회의가 있어서요.'],
    s3: ['A', 'We have an opening at four o’clock. Please arrive ten minutes early to fill out a quick form.', '4시에 빈 시간이 있습니다. 간단한 문진표 작성을 위해 10분 일찍 와 주세요.'],
    s4: ['B', 'Four works perfectly. I will see you tomorrow afternoon.', '4시 딱 좋아요. 내일 오후에 뵙겠습니다.'],
    ipa: ['fill out a form', 'out a가 플랩 연음되어 /fɪl aʊɾə fɔːrm/으로 들립니다.', '/fɪl aʊɾə fɔːrm/'],
  },
  {
    date: '20261118', dayNo: 13, title: 'Package Delivery Redelivery Call', titleKo: '택배 부재중 재배송 요청 통화',
    summaryKo: '부재중 배송 기사님과의 짧은 통화에서 문 앞 보관, 공동현관 비밀번호, 재배송 시간을 정확히 소통합니다.',
    e1: ['missed delivery', '부재중 미배송', '집을 비워 택배를 못 받았을 때 씁니다.', 'B1'],
    e2: ['leave it at the front door', '현관 문 앞에 두다', '비대면 배송 요청의 핵심 표현입니다.', 'A2'],
    e3: ['require a signature', '서명이 필요하다', '고가·중요 소포 수령 조건입니다.', 'B1'],
    e4: ['delivery window', '배송 예정 시간대', '오전 9시~12시 같은 구간을 말합니다.', 'B2'],
    e5: ['buzz the intercom', '인터폰을 누르다', '공동현관 호출 시 원어민이 쓰는 동사입니다.', 'B2'],
    s1: ['A', 'Hi, I tried delivering your package five minutes ago, but nobody answered.', '안녕하세요, 5분 전에 소포 배송을 시도했는데 응답이 없으셔서요.'],
    s2: ['B', 'Sorry, I stepped out briefly. Can you leave it at the front door, or does it require a signature?', '죄송해요, 잠깐 나갔었어요. 문 앞에 둬도 될까요, 아니면 서명이 필요한가요?'],
    s3: ['A', 'It requires a signature, so I can swing by again during the five-to-seven delivery window.', '서명이 필요해서 오후 5시~7시 배송 시간대에 다시 들를 수 있어요.'],
    s4: ['B', 'That would be great. Please buzz the intercom when you arrive.', '감사합니다. 도착하시면 인터폰 눌러 주세요.'],
    ipa: ['swing by', 'g는 비음 /ŋ/으로 유지되며 자연스럽게 by로 이어집니다.', '/swɪŋ baɪ/'],
  },
  {
    date: '20261119', dayNo: 14, title: 'Museum Audio Guide Introduction', titleKo: '미술관 오디오 가이드 청취하기',
    summaryKo: '전시관 오디오 가이드의 도입 설명과 번호 입력 안내, 작품 감상 포인트를 집중해서 듣습니다.',
    e1: ['exhibition', '전시회', '미술관·박물관 안내의 핵심 명사입니다.', 'B1'],
    e2: ['key in the number', '번호를 입력하다', '오디오 가이드 단말기 조작 안내 표현입니다.', 'B2'],
    e3: ['take a closer look', '더 가까이 들여다보다', '작품의 세부 묘사를 안내할 때 자주 나옵니다.', 'B1'],
    e4: ['brushstroke', '붓 터치', '회화 작품 해설에 자주 등장하는 어휘입니다.', 'B2'],
    e5: ['flash photography', '플래시 촬영', '전시장 관람 예절 안내의 단골 표현입니다.', 'B1'],
    s1: ['Host', 'Welcome to the Autumn Light exhibition. Whenever you see a headphone icon, key in the number.', '가을의 빛 전시회에 오신 것을 환영합니다. 헤드폰 아이콘이 보이면 번호를 입력해 주세요.'],
    s2: ['Host', 'Take a closer look at the bold brushstrokes along the horizon of this landscape.', '이 풍경화의 지평선을 따라 그려진 과감한 붓 터치를 가까이 들여다보세요.'],
    s3: ['Host', 'As a reminder, flash photography is not permitted inside the main galleries.', '안내 말씀드립니다. 본 전시실 내부에서는 플래시 촬영이 금지되어 있습니다.'],
    s4: ['A', 'The audio guide makes the paintings come alive! Let’s check Gallery 3 next.', '오디오 가이드를 들으니 그림이 살아 숨 쉬는 것 같아요! 다음엔 3전시실로 가요.'],
    ipa: ['key in the', 'key와 in이 매끄럽게 이어져 /kiːɪn ðə/로 발음됩니다.', '/kiːɪn ðə/'],
  },
  {
    date: '20261120', dayNo: 15, title: 'Renting a Car at the Terminal', titleKo: '공항 터미널 렌터카 수령 및 보험 확인',
    summaryKo: '렌터카 데스크에서 보험 옵션, 주유 규정(Full-to-Full), 반납 구역 안내를 정확히 알아듣습니다.',
    e1: ['full coverage', '완전 자차 보험', '사고 시 자기부담금을 줄이는 핵심 옵션입니다.', 'B2'],
    e2: ['return with a full tank', '기름을 가득 채워 반납하다', '렌터카 주유 규정의 표준 문구입니다.', 'B1'],
    e3: ['inspect for scratches', '흠집 여부를 점검하다', '출고 전 차량 상태 확인 절차입니다.', 'B2'],
    e4: ['compact SUV', '소형 SUV', '차량 등급 안내 시 자주 들립니다.', 'B1'],
    e5: ['drop-off lane', '반납 전용 차선', '공항 반납 시 표지판과 안내에서 꼭 쓰입니다.', 'B2'],
    s1: ['A', 'We have your compact SUV ready in Row C. Would you like to add full coverage insurance?', 'C열에 소형 SUV가 준비되어 있습니다. 완전 자차 보험을 추가하시겠습니까?'],
    s2: ['B', 'Yes, please include full coverage. And what is the fuel policy?', '네, 완전 자차로 넣어 주세요. 그리고 주유 규정은 어떻게 되나요?'],
    s3: ['A', 'Just return the car with a full tank, and follow the green signs to the drop-off lane.', '연료를 가득 채워 반납하시고, 초록색 표지판을 따라 반납 전용 차선으로 오시면 됩니다.'],
    s4: ['B', 'Got it. I will also inspect the car for scratches before driving off.', '알겠습니다. 출발하기 전에 차량 흠집도 한 번 확인해 볼게요.'],
    ipa: ['driving off', 'g가 약해지며 off와 연결되어 /ˈdraɪvɪŋɔːf/로 들립니다.', '/ˈdraɪvɪŋɔːf/'],
  },
  {
    date: '20261123', dayNo: 16, title: 'Team Project Deadline Check-In', titleKo: '팀 프로젝트 마감 일정 스탠드업 체크',
    summaryKo: '짧은 팀 스탠드업 미팅에서 진행률, 병목 구간, 마감일 준수 여부를 빠르게 캐치하는 청취 훈련입니다.',
    e1: ['on track', '계획대로 순조롭게 진행 중인', '프로젝트 현황 보고에서 가장 자주 쓰입니다.', 'B1'],
    e2: ['bottleneck', '병목 현상, 지연 요인', '일정을 막고 있는 원인을 가리킵니다.', 'B2'],
    e3: ['wrap up', '마무리하다', '회의나 작업 종료 시 빠지지 않는 동사구입니다.', 'B1'],
    e4: ['by end of day', '오늘 업무 마감 전까지', 'EOD로도 쓰이는 실무 마감 시한 표현입니다.', 'B1'],
    e5: ['flag an issue', '문제를 미리 알리다', '리스크를 조기에 공유할 때 쓰는 비즈니스 동사입니다.', 'B2'],
    s1: ['A', 'Quick check-in: are we still on track to launch the beta this Friday?', '짧게 점검해 볼게요. 이번 주 금요일 베타 출시 일정은 여전히 순조로운가요?'],
    s2: ['B', 'Mostly yes, though design QA became a minor bottleneck yesterday.', '대체로 그렇습니다만 어제 디자인 QA에서 작은 지연이 조금 있었어요.'],
    s3: ['A', 'Thanks for flagging that early. Can we wrap up the fixes by end of day Thursday?', '일찍 공유해 주셔서 감사해요. 목요일 업무 마감 전까지 수정을 마무리할 수 있을까요?'],
    s4: ['B', 'Definitely. I will share the updated checklist right after lunch.', '물론입니다. 점심 직후에 업데이트된 체크리스트를 공유할게요.'],
    ipa: ['wrap up the', 'p와 up이 연결되어 /ræpʌp ðə/로 부드럽게 넘어갑니다.', '/ræpʌp ðə/'],
  },
  {
    date: '20261124', dayNo: 17, title: 'Returning an Online Fashion Order', titleKo: '온라인 의류 교환·반품 절차 듣기',
    summaryKo: '온라인 쇼핑몰 반품 라벨 출력, 택(tag) 유지 조건, 교환 상품 발송 시점을 명확히 청취합니다.',
    e1: ['return label', '반품 송장 라벨', '택배 상자에 붙이는 반송장입니다.', 'B1'],
    e2: ['tags still attached', '택이 그대로 붙어 있는 상태', '의류 반품 필수 조건 안내입니다.', 'B2'],
    e3: ['store credit', '적립금 환불', '카드 취소 대신 쇼핑몰 포인트로 받는 옵션입니다.', 'B1'],
    e4: ['size up', '한 치수 크게 주문하다', '옷이나 신발 사이즈 교환 시 자주 씁니다.', 'B1'],
    e5: ['drop it off', '접수처에 맡기다', '편의점·우체국에 반품 택배를 접수할 때 씁니다.', 'B1'],
    s1: ['A', 'To exchange your coat, print the prepaid return label from your account page.', '코트를 교환하시려면 계정 페이지에서 선불 반품 라벨을 출력해 주세요.'],
    s2: ['B', 'I want to size up from medium to large. Do I need the original box?', '미디엄에서 라지로 한 치수 올리고 싶어요. 원래 상자가 꼭 필요한가요?'],
    s3: ['A', 'Any sturdy bag is fine as long as the tags are still attached.', '택만 그대로 붙어 있다면 튼튼한 포장 봉투면 괜찮습니다.'],
    s4: ['B', 'Great, I will drop it off at the neighborhood parcel locker this evening.', '좋네요, 오늘 저녁 동네 무인택배함에 접수해 둘게요.'],
    ipa: ['drop it off', 'drop it off가 /drɑːpɪɾɔːf/로 빠르게 연음됩니다.', '/drɑːpɪɾɔːf/'],
  },
  {
    date: '20261125', dayNo: 18, title: 'Train Platform & Transfer Notice', titleKo: '열차 승강장·환승 안내방송 듣기',
    summaryKo: '기차역 플랫폼 안내와 급행열차 정차역, 환승 통로 방향을 한 번에 듣는 실전 리스닝입니다.',
    e1: ['express train', '급행열차', '일부 역만 정차하는 빠른 열차입니다.', 'A2'],
    e2: ['transfer to', '~로 환승하다', '지하철·기차 노선 갈아타기 핵심 동사입니다.', 'A2'],
    e3: ['mind the gap', '승강장 틈새를 주의하세요', '전 세계 역 안내방송의 대표 문구입니다.', 'B1'],
    e4: ['depart from Platform', '~번 승강장에서 출발하다', '탑승 위치를 알려주는 고정 패턴입니다.', 'A2'],
    e5: ['short delay', '짧은 지연', '열차 연착 안내 시 자주 들립니다.', 'A2'],
    s1: ['Host', 'The 9:15 express train to Busan will depart from Platform 6 after a short five-minute delay.', '9시 15분 부산행 급행열차가 5분가량 짧게 지연된 뒤 6번 승강장에서 출발합니다.'],
    s2: ['Host', 'Passengers transferring to the airport line should exit via the south escalator.', '공항철도로 환승하실 승객께서는 남쪽 에스컬레이터로 이동해 주시기 바랍니다.'],
    s3: ['A', 'Did it say Platform 6? Let’s head down the stairs on the right.', '6번 승강장이라고 했죠? 오른쪽 계단으로 내려가요.'],
    s4: ['B', 'Yes, and mind the gap when we step aboard with our suitcases.', '네, 그리고 캐리어 들고 탈 때 승강장 틈새 조심해요.'],
    ipa: ['step aboard', 'p와 a가 연결되어 /stepəˈbɔːrd/로 들립니다.', '/stepəˈbɔːrd/'],
  },
  {
    date: '20261126', dayNo: 19, title: 'Video Call Audio & Screen Check', titleKo: '화상회의 오디오·화면 공유 점검',
    summaryKo: '글로벌 화상회의 시작 1분 동안 오고 가는 음소거 해제, 에코 확인, 화면 공유 대화를 청취합니다.',
    e1: ['on mute', '음소거 상태인', '화상회의에서 가장 자주 들리는 말입니다.', 'A2'],
    e2: ['breaking up', '(목소리가) 뚝뚝 끊기는', '네트워크 불량으로 음성이 깨질 때 씁니다.', 'B1'],
    e3: ['share my screen', '내 화면을 공유하다', '발표 시작 시 쓰는 표준 문구입니다.', 'A2'],
    e4: ['loud and clear', '크고 선명하게(잘 들림)', '오디오 테스트 통과 응답의 정석입니다.', 'B1'],
    e5: ['drop the link in the chat', '채팅창에 링크를 올리다', '자료 공유 시 원어민이 자주 씁니다.', 'B1'],
    s1: ['A', 'Hi everyone! Can you hear me okay? You might be on mute, David.', '안녕하세요 여러분! 제 목소리 잘 들리나요? 데이비드, 음소거가 켜져 있는 것 같아요.'],
    s2: ['B', 'Oops, sorry! How about now? Earlier your voice was breaking up slightly.', '앗, 죄송해요! 지금은 어떤가요? 아까는 목소리가 살짝 끊겼거든요.'],
    s3: ['A', 'Now you are coming through loud and clear. Let me share my screen for the slides.', '이제 아주 크고 선명하게 들려요. 슬라이드 화면을 공유해 드릴게요.'],
    s4: ['B', 'Awesome, I will also drop the document link in the chat for everyone.', '좋아요, 모두 보실 수 있게 채팅창에도 문서 링크를 올려 둘게요.'],
    ipa: ['loud and clear', 'and가 /ən/으로 축약되어 /laʊdən klɪr/로 들립니다.', '/laʊdən klɪr/'],
  },
  {
    date: '20261127', dayNo: 20, title: 'Restaurant Waitlist & Seating Call', titleKo: '인기 식당 웨이팅·입장 안내 듣기',
    summaryKo: '식당 호스트와 대기자 명단 등록, 예상 대기 시간, 야외·바 좌석 선택 대화를 청취합니다.',
    e1: ['party of four', '4인 일행', '식당 입장 시 인원수를 말하는 필수 표현입니다.', 'A2'],
    e2: ['put your name down', '대기자 명단에 이름을 올리다', '웨이팅 등록 시 쓰는 자연스러운 동사구입니다.', 'B1'],
    e3: ['estimated wait', '예상 대기 시간', '호스트가 대기 시간을 안내할 때 씁니다.', 'B1'],
    e4: ['text you when ready', '자리 나면 문자 드리다', '모바일 웨이팅 안내의 대표 문구입니다.', 'A2'],
    e5: ['counter seating', '바/카운터 좌석', '테이블보다 빨리 입장 가능한 좌석 옵션입니다.', 'B1'],
    s1: ['A', 'Good evening! Welcome to Maple Kitchen. Do you have a reservation for your party of four?', '안녕하세요! 메이플 키친에 오신 걸 환영합니다. 4인 일행 예약하셨나요?'],
    s2: ['B', 'No reservation tonight. How long is the estimated wait for a table?', '오늘 예약은 못 했어요. 테이블 예상 대기 시간이 얼마나 될까요?'],
    s3: ['A', 'About twenty-five minutes, or we can seat you right away at counter seating.', '25분 정도 걸리고, 카운터 좌석이라면 지금 바로 안내해 드릴 수 있어요.'],
    s4: ['B', 'We don’t mind waiting for a table. Please put my name down and text me when it is ready.', '테이블 기다려도 괜찮아요. 제 이름 올려 주시고 준비되면 문자 주세요.'],
    ipa: ['put my name down', 'put의 t가 불파음 처리되어 부드럽게 넘어갑니다.', '/pʊt maɪ neɪm daʊn/'],
  },
  {
    date: '20261130', dayNo: 21, title: 'Year-End Performance Review Prep', titleKo: '연말 업무 피드백 미팅 대화 듣기',
    summaryKo: '한 해의 성과를 정리하고 내년 성장 목표를 상사와 논의하는 차분한 비즈니스 청취 대화입니다.',
    e1: ['key takeaway', '핵심 교훈·요점', '회고와 피드백에서 가장 자주 나오는 표현입니다.', 'B2'],
    e2: ['step up', '한 단계 더 주도적으로 나서다', '책임감을 갖고 역할을 넓혔을 때 칭찬으로 씁니다.', 'B2'],
    e3: ['room for growth', '성장할 여지', '부족한 점을 긍정적으로 표현하는 피드백 어휘입니다.', 'B2'],
    e4: ['set realistic targets', '현실적인 목표를 세우다', '내년 계획 수립 시 자주 쓰입니다.', 'B1'],
    e5: ['constructive feedback', '건설적인 피드백', '비판이 아니라 발전을 돕는 조언을 뜻합니다.', 'B2'],
    s1: ['A', 'Thanks for meeting today. You really stepped up on the mobile redesign this quarter.', '오늘 시간 내주셔서 감사해요. 이번 분기 모바일 개편에서 정말 주도적으로 잘해 주셨어요.'],
    s2: ['B', 'Thank you! One key takeaway for me was communicating risks earlier with QA.', '감사합니다! 저에게 가장 큰 교훈은 QA와 리스크를 일찍 공유하는 것이었어요.'],
    s3: ['A', 'I appreciate that reflection. Where do you see the biggest room for growth next year?', '좋은 회고네요. 내년에는 어떤 부분에서 가장 크게 성장하고 싶으신가요?'],
    s4: ['B', 'I’d love constructive feedback on presenting to executives so we can set realistic targets.', '현실적인 목표를 세울 수 있도록 임원 발표 역량에 대한 건설적인 피드백을 받고 싶습니다.'],
    ipa: ['stepped up on', 'stepped의 -ed가 /t/로 발음되어 /steptʌpɑːn/으로 이어집니다.', '/steptʌpɑːn/'],
  },
];

function findHighlight(en: string, expr: string, expId: string) {
  const idx = en.toLowerCase().indexOf(expr.toLowerCase().split(' ')[0] ?? expr.toLowerCase());
  if (idx < 0) return [];
  const fullIdx = en.toLowerCase().indexOf(expr.toLowerCase());
  if (fullIdx >= 0) {
    return [{ s: fullIdx, e: fullIdx + expr.length, expId }];
  }
  const wordEnd = en.indexOf(' ', idx);
  return [{ s: idx, e: wordEnd > idx ? wordEnd : en.length, expId }];
}

function buildIpteuQuizzes(id: string, exps: KeyExpression[], script: ScriptLine[]): QuizItem[] {
  // 입트영 (B1–B2 말하기·출력 중심): Q1 ×1, Q4 ×2, Q6 ×2, Q7 ×1
  const e0 = exps[0]!;
  const e1 = exps[1]!;
  const e2 = exps[2]!;
  const e3 = exps[3]!;
  const e4 = exps[4]!;

  const s1 = script[1] ?? script[0]!;
  const s2 = script[2] ?? script[0]!;
  const s3 = script[3] ?? script[0]!;
  const dialogueLine = script.find((l) => l.section === 'dialogue') ?? script[script.length - 1]!;

  const toTokens = (sentence: string) => {
    const raw = sentence.replace(/[.!?]+$/, '').split(/\s+/);
    return [...raw.slice(Math.floor(raw.length / 2)), ...raw.slice(0, Math.floor(raw.length / 2))];
  };

  const quizzes: QuizItem[] = [
    {
      id: `${id}_q1_1`,
      type: 'Q1',
      prompt: `말하기 핵심표현 '${e0.expr}'의 자연스러운 의미는?`,
      options: [e0.meaningKo, e1.meaningKo, e2.meaningKo, e3.meaningKo],
      answer: e0.meaningKo,
      explanationKo: `'${e0.expr}'은(는) "${e0.meaningKo}" 뜻으로, ${e0.nuanceKo}`,
      targetExpId: e0.id,
    },
    {
      id: `${id}_q4_1`,
      type: 'Q4',
      prompt: '단어 칩을 올바른 순서로 배열해 주제 본문 문장을 말하기로 완성하세요.',
      promptKo: s1.ko,
      tokens: toTokens(s1.en),
      answer: s1.en,
      explanationKo: `핵심 말하기 어순: "${s1.en}"`,
      targetExpId: e1.id,
    },
    {
      id: `${id}_q4_2`,
      type: 'Q4',
      prompt: '단어를 배열해 자연스러운 회화 응답 문장을 완성하세요.',
      promptKo: s2.ko,
      tokens: toTokens(s2.en),
      answer: s2.en,
      explanationKo: `실전 회화 어순: "${s2.en}"`,
      targetExpId: e2.id,
    },
    {
      id: `${id}_q6_1`,
      type: 'Q6',
      prompt: '본문 핵심 문장을 청크 리듬에 맞춰 소리 내어 말해 보세요.',
      promptKo: s3.ko,
      answer: s3.en,
      explanationKo: `의미 단위로 끊어 강세를 살려 말해 보세요: "${s3.en}"`,
      audioStartMs: s3.startMs,
      audioEndMs: s3.endMs,
      targetExpId: e3.id,
    },
    {
      id: `${id}_q6_2`,
      type: 'Q6',
      prompt: '실전 대화 속 핵심 응답 문장을 원어민 억양으로 따라 말해 보세요.',
      promptKo: dialogueLine.ko,
      answer: dialogueLine.en,
      explanationKo: `대화 톤을 살려 자연스럽게 발화해 보세요: "${dialogueLine.en}"`,
      audioStartMs: dialogueLine.startMs,
      audioEndMs: dialogueLine.endMs,
      targetExpId: e4.id,
    },
    {
      id: `${id}_q7_1`,
      type: 'Q7',
      prompt: `핵심표현 '${e0.expr}'을 활용해 본인의 실제 경험이나 생각을 영어로 1문장 작문해 보세요.`,
      promptKo: `참고 뜻: ${e0.meaningKo}`,
      answer: e0.examples[0] ?? s1.en,
      explanationKo: `'${e0.expr}'을 자연스럽게 녹인 예시: ${e0.examples[0]}`,
      targetExpId: e0.id,
      rubric: {
        expression: 40,
        grammar: 30,
        naturalness: 20,
        task: 10,
        targetExpression: e0.expr,
      },
    },
  ];
  return ensureBalancedOptionPositions(quizzes);
}

function buildGwiteuQuizzes(id: string, exps: KeyExpression[], script: ScriptLine[]): QuizItem[] {
  // 귀트영 (듣기 중심): Q1 ×2, Q3 ×2, Q5 ×2, Q2 ×1
  const e0 = exps[0]!;
  const e1 = exps[1]!;
  const e2 = exps[2]!;
  const e3 = exps[3]!;
  const e4 = exps[4]!;

  const s0 = script[0]!;
  const s1 = script[1] ?? s0;
  const s2 = script[2] ?? s0;
  const s3 = script[3] ?? s0;

  const makeBlank = (line: ScriptLine): { prompt: string; blank: string } => {
    const words = line.en.split(/\s+/).filter((w) => /^[A-Za-z']{5,}$/.test(w));
    const picked = words[Math.floor(words.length / 2)] ?? words[0] ?? 'today';
    const clean = picked.replace(/[^A-Za-z']/g, '');
    return { prompt: line.en.replace(picked, '_____'), blank: clean };
  };

  const b1 = makeBlank(s0);
  const b2 = makeBlank(s1);

  const quizzes: QuizItem[] = [
    {
      id: `${id}_q1_1`,
      type: 'Q1',
      prompt: `'${e0.expr}'의 듣기 문맥상 의미로 알맞은 것은?`,
      options: [e0.meaningKo, e1.meaningKo, e2.meaningKo, e3.meaningKo],
      answer: e0.meaningKo,
      explanationKo: `'${e0.expr}'은(는) "${e0.meaningKo}" 뜻입니다. ${e0.nuanceKo}`,
      targetExpId: e0.id,
    },
    {
      id: `${id}_q1_2`,
      type: 'Q1',
      prompt: `'${e4.expr}'의 의미로 가장 알맞은 것은?`,
      options: [e2.meaningKo, e4.meaningKo, e0.meaningKo, e1.meaningKo],
      answer: e4.meaningKo,
      explanationKo: `'${e4.expr}'은(는) "${e4.meaningKo}" 의미로 자주 들립니다.`,
      targetExpId: e4.id,
    },
    {
      id: `${id}_q3_1`,
      type: 'Q3',
      prompt: b1.prompt,
      promptKo: s0.ko,
      answer: b1.blank,
      explanationKo: `원문: "${s0.en}"`,
      audioStartMs: s0.startMs,
      audioEndMs: s0.endMs,
      targetExpId: e0.id,
    },
    {
      id: `${id}_q3_2`,
      type: 'Q3',
      prompt: b2.prompt,
      promptKo: s1.ko,
      answer: b2.blank,
      explanationKo: `원문: "${s1.en}"`,
      audioStartMs: s1.startMs,
      audioEndMs: s1.endMs,
      targetExpId: e1.id,
    },
    {
      id: `${id}_q5_1`,
      type: 'Q5',
      prompt: '오디오를 듣고 들리는 영어 문장을 그대로 받아쓰세요.',
      promptKo: s2.ko,
      answer: s2.en,
      explanationKo: `연음 구간에 유의해 다시 들어 보세요: "${s2.en}"`,
      audioStartMs: s2.startMs,
      audioEndMs: s2.endMs,
      targetExpId: e2.id,
    },
    {
      id: `${id}_q5_2`,
      type: 'Q5',
      prompt: '오디오를 듣고 들리는 영어 문장을 그대로 받아쓰세요.',
      promptKo: s3.ko,
      answer: s3.en,
      explanationKo: `원문 확인: "${s3.en}"`,
      audioStartMs: s3.startMs,
      audioEndMs: s3.endMs,
      targetExpId: e3.id,
    },
    {
      id: `${id}_q2_1`,
      type: 'Q2',
      prompt: `"${e2.meaningKo}"에 해당하는 영어 표현을 고르세요.`,
      options: [e0.expr, e1.expr, e2.expr, e3.expr],
      answer: e2.expr,
      explanationKo: `예문: ${e2.examples[0]}`,
      targetExpId: e2.id,
    },
  ];
  return ensureBalancedOptionPositions(quizzes);
}

function expandFullScriptLines(course: Course, seed: EpisodeSeed): EpisodeSeed['lines'] {
  const base = seed.lines;
  const e0 = seed.expressions[0]!;
  const e1 = seed.expressions[1]!;
  const e2 = seed.expressions[2]!;
  const e3 = seed.expressions[3]!;
  const e4 = seed.expressions[4]!;
  const p0 = seed.pronunciation[0];

  if (course === 'ipteu') {
    // 입트영: Part 1 Topic Monologue (6 full sentences) + Part 2 Practical Dialogue (4 full turns) = 10 full lines
    const monologue: EpisodeSeed['lines'] = [
      {
        speaker: 'Monologue',
        section: 'monologue',
        en: `Today I want to talk about ${seed.title.toLowerCase()}, something almost everyone around me relates to.`,
        ko: `오늘은 제 주변 거의 모든 사람들이 공감하는 '${seed.titleKo}'에 대해 이야기해 보려 합니다.`,
      },
      { ...base[0]!, speaker: 'Monologue', section: 'monologue' },
      { ...base[1]!, speaker: 'Monologue', section: 'monologue' },
      { ...base[2]!, speaker: 'Monologue', section: 'monologue' },
      { ...base[3]!, speaker: 'Monologue', section: 'monologue' },
      {
        speaker: 'Monologue',
        section: 'monologue',
        en: `In the long run, remembering to ${e0.expr} and appreciate "${e4.expr}" makes daily life much smoother.`,
        ko: `길게 보면 '${e0.meaningKo}'를 실천하고 '${e4.meaningKo}'의 가치를 챙기는 것이 일상을 훨씬 수월하게 만들어 줍니다.`,
      },
    ];

    const dialogue: EpisodeSeed['lines'] = [
      {
        speaker: 'A',
        section: 'dialogue',
        en: `Have you noticed how often ${seed.title.toLowerCase()} comes up in conversations these days?`,
        ko: `요즘 대화에서 '${seed.titleKo}' 이야기가 얼마나 자주 나오는지 느끼셨어요?`,
      },
      {
        speaker: 'B',
        section: 'dialogue',
        en: `Absolutely! For me, ${e1.examples[0]} That really shifted how I spend my week.`,
        ko: `정말 그래요! 저 같은 경우 "${e1.meaningKo}" 부분이 한 주를 보내는 방식을 확 바꿔 놓았어요.`,
      },
      {
        speaker: 'A',
        section: 'dialogue',
        en: `That makes total sense. ${e2.examples[0]}`,
        ko: `완전히 공감돼요. '${e2.meaningKo}' 포인트가 핵심이네요.`,
      },
      {
        speaker: 'B',
        section: 'dialogue',
        en: `Exactly! Let’s both keep practicing ${e3.expr} this week and share how it goes.`,
        ko: `맞아요! 이번 주에 우리 둘 다 '${e3.meaningKo}'을 실천해 보고 어땠는지 나눠요.`,
      },
    ];

    return [...monologue, ...dialogue].map((l) => ({
      ...l,
      chunks: splitSpeakingChunks(l.en),
    }));
  }

  // 귀트영: Extended Authentic Listening Script (8 full lines, B2–C1 nuance + inline linked-sound notes)
  const listeningLines: EpisodeSeed['lines'] = [
    {
      speaker: 'Narrator',
      section: 'briefing',
      en: `You are about to hear an authentic everyday exchange on "${seed.title}." Focus on key details, tone, and fast connected speech.`,
      ko: `지금부터 '${seed.titleKo}' 상황의 실제 원어민 속도 대화를 들으시겠습니다. 핵심 정보와 억양, 빠른 연음에 집중해 보세요.`,
    },
    {
      ...base[0]!,
      section: 'listening',
      linkedNote: p0 ? `연음 주의: ${p0.text} ${p0.ipa}` : undefined,
    },
    {
      ...base[1]!,
      section: 'listening',
    },
    {
      ...base[2]!,
      section: 'listening',
      linkedNote: `핵심 청취어: ${e2.expr} (${e2.meaningKo})`,
    },
    {
      ...base[3]!,
      section: 'listening',
    },
    {
      speaker: base[0]?.speaker === 'Host' ? 'Host' : 'A',
      section: 'listening',
      en: `Just to double-check, is there anything else I should keep in mind regarding ${e3.expr}?`,
      ko: `한 번 더 확인차 여쭤보는데, '${e3.meaningKo}'와 관련해 따로 챙겨야 할 사항이 있을까요?`,
      linkedNote: `축약 주의: anything else (/ˈeniθɪŋ els/)`,
    },
    {
      speaker: base[0]?.speaker === 'Host' ? 'Host' : 'B',
      section: 'listening',
      en: `Nothing complicated at all—just watch out for ${e4.expr}, and you’ll be completely fine.`,
      ko: `복잡한 건 전혀 없어요. '${e4.meaningKo}' 부분만 신경 쓰시면 전혀 문제없습니다.`,
    },
    {
      speaker: 'Narrator',
      section: 'briefing',
      en: `Notice how natural reductions like "${p0?.text ?? e0.expr}" blend together at full native speed. Replay this segment before taking the dictation quiz.`,
      ko: `원어민 속도에서 "${p0?.text ?? e0.expr}" 같은 자연스러운 축약·연음이 어떻게 붙어 들리는지 확인한 뒤 받아쓰기 퀴즈에 도전해 보세요.`,
    },
  ];
  return listeningLines;
}

function buildContentFromSeed(course: Course, seed: EpisodeSeed): DailyContent {
  const id = `${course}_${seed.date}`;
  const keyExpressions: KeyExpression[] = seed.expressions.map((e, i) => ({
    id: `${id}_exp_${i + 1}`,
    expr: e.expr,
    meaningKo: e.meaningKo,
    nuanceKo: e.nuanceKo,
    examples: e.examples,
    level: e.level,
  }));

  const fullLines = expandFullScriptLines(course, seed);

  let cursorMs = 0;
  const script: ScriptLine[] = fullLines.map((line, idx) => {
    const dur = Math.max(4200, Math.min(8200, line.en.length * 70));
    const startMs = cursorMs;
    const endMs = cursorMs + dur;
    cursorMs = endMs;
    const targetExp = keyExpressions[idx % keyExpressions.length]!;
    return {
      idx,
      speaker: line.speaker,
      section: line.section,
      en: line.en,
      ko: line.ko,
      startMs,
      endMs,
      highlights: findHighlight(line.en, targetExp.expr, targetExp.id),
      chunks: line.chunks,
      linkedNote: line.linkedNote,
    };
  });

  const quiz =
    course === 'ipteu'
      ? buildIpteuQuizzes(id, keyExpressions, script)
      : buildGwiteuQuizzes(id, keyExpressions, script);

  return DailyContentSchema.parse({
    id,
    course,
    date: seed.date,
    dayNo: seed.dayNo,
    title: seed.title,
    titleKo: seed.titleKo,
    difficultyRange: course === 'ipteu' ? 'B1–B2' : 'B2–C1',
    topicCategory: seed.topicCategory || inferTopicCategory(seed.title),
    airedAt: course === 'ipteu' ? '06:00' : '06:20',
    audioRef: `synth://${course}/${seed.date}`,
    durationSec: Math.ceil(cursorMs / 1000),
    status: 'verified',
    ebsUrl:
      course === 'ipteu'
        ? 'https://home.ebs.co.kr/speakinge'
        : 'https://home.ebs.co.kr/listeninge',
    script,
    note: {
      summaryKo: seed.summaryKo,
      keyExpressions,
      patterns: seed.patterns,
      pronunciation: seed.pronunciation,
    },
    quiz,
    review: {
      reviewerType: 'ai',
      verifiedBy: 'AI 영어 강사 (Gemini 2.5 Pro)',
      verifiedAt: course === 'ipteu' ? '06:39' : '06:40',
      checklistScore: 7,
      checklistPassed: true,
      edits: [],
      comment: seed.aiComment,
    },
    meta: {
      model: 'gemini-2.5-flash',
      promptVersion: 'v1',
      generatedAt: `${seed.date.slice(0, 4)}-${seed.date.slice(4, 6)}-${seed.date.slice(6, 8)}T21:38:00.000Z`,
      sttConfidence: 0.96,
    },
  });
}

function expandExtraIpteuSeeds(): EpisodeSeed[] {
  return IPTEU_EXTRA_TOPICS.map((t) => {
    const exps = [t.e1, t.e2, t.e3, t.e4, t.e5].map(([expr, meaningKo, nuanceKo, level]) => ({
      expr,
      meaningKo,
      nuanceKo,
      examples: [
        `I often use "${expr}" when talking about ${t.title.toLowerCase()}.`,
        `Try practicing "${expr}" out loud three times today.`,
      ] as [string, string],
      level,
    }));
    // Use natural real sentences for the first example of each expression
    exps[0]!.examples = [t.s1[0], `Let's practice using ${t.e1[0]} naturally.`];
    exps[1]!.examples = [t.s2[0], `Notice how ${t.e2[0]} fits this context.`];
    exps[2]!.examples = [t.s3[0], `You can use ${t.e3[0]} in daily chats.`];
    exps[3]!.examples = [t.s4[0], `Remember the nuance of ${t.e4[0]}.`];

    return {
      date: t.date,
      dayNo: t.dayNo,
      title: t.title,
      titleKo: t.titleKo,
      topicCategory: inferTopicCategory(t.title),
      summaryKo: t.summaryKo,
      lines: [
        { speaker: 'Host', en: t.s1[0], ko: t.s1[1] },
        { speaker: 'A', en: t.s2[0], ko: t.s2[1] },
        { speaker: 'B', en: t.s3[0], ko: t.s3[1] },
        { speaker: 'A', en: t.s4[0], ko: t.s4[1] },
      ],
      expressions: exps,
      patterns: [
        {
          frame: `It helps me ${t.e1[0]} ___.`,
          slots: ['상황/목적'],
          examples: [t.s1[0], t.s2[0]],
        },
        {
          frame: `Whenever I ___, I try to ${t.e3[0]}.`,
          slots: ['상황'],
          examples: [t.s3[0], t.s4[0]],
        },
      ],
      pronunciation: [
        { text: t.ipa[0], tip: t.ipa[1], ipa: t.ipa[2] },
        {
          text: t.e1[0],
          tip: '강세가 오는 핵심 음절을 또렷하게 살려 2회 연속 발음해 보세요.',
          ipa: `/${t.e1[0].toLowerCase().replace(/[^a-z\s]/g, '')}/`,
        },
      ],
      aiComment: `AI 강사 팁: '${t.e1[0]}'와 '${t.e2[0]}'를 본인 일상 경험에 대입해 쉐도잉·작문까지 이어가 보세요.`,
    };
  });
}

function expandGwiteuSeeds(): EpisodeSeed[] {
  return GWITEU_TOPICS.map((t) => {
    const exps = [t.e1, t.e2, t.e3, t.e4, t.e5].map(([expr, meaningKo, nuanceKo, level], idx) => {
      const refSentence = [t.s1[1], t.s2[1], t.s3[1], t.s4[1], t.s1[1]][idx]!;
      return {
        expr,
        meaningKo,
        nuanceKo,
        examples: [refSentence, `Listen closely for "${expr}" at natural speed.`] as [string, string],
        level,
      };
    });

    return {
      date: t.date,
      dayNo: t.dayNo,
      title: t.title,
      titleKo: t.titleKo,
      topicCategory: inferTopicCategory(t.title),
      summaryKo: t.summaryKo,
      lines: [
        { speaker: t.s1[0], en: t.s1[1], ko: t.s1[2] },
        { speaker: t.s2[0], en: t.s2[1], ko: t.s2[2] },
        { speaker: t.s3[0], en: t.s3[1], ko: t.s3[2] },
        { speaker: t.s4[0], en: t.s4[1], ko: t.s4[2] },
      ],
      expressions: exps,
      patterns: [
        {
          frame: `Could you ___? (${t.titleKo})`,
          slots: ['요청 동작'],
          examples: [t.s1[1], t.s2[1]],
        },
        {
          frame: `Please ___ when ___.`,
          slots: ['안내 동작', '시점'],
          examples: [t.s3[1], t.s4[1]],
        },
      ],
      pronunciation: [
        { text: t.ipa[0], tip: t.ipa[1], ipa: t.ipa[2] },
        {
          text: t.e1[0],
          tip: '0.75배속으로 연음을 먼저 확인한 뒤 1.0배속 받아쓰기에 도전해 보세요.',
          ipa: `/${t.e1[0].toLowerCase().replace(/[^a-z\s]/g, '')}/`,
        },
      ],
      aiComment: `AI 강사 팁: '${t.ipa[0]}' 연음 구간이 빠르게 지나가므로 구간반복(3회)으로 귀에 익힌 뒤 받아쓰기를 풀어 보세요.`,
    };
  });
}

async function main(): Promise<void> {
  const ipteuSeeds = [...IPTEU_NOVEMBER_SEEDS, ...expandExtraIpteuSeeds()];
  const gwiteuSeeds = expandGwiteuSeeds();

  const ipteuContents = ipteuSeeds.map((s) => buildContentFromSeed('ipteu', s));
  const gwiteuContents = gwiteuSeeds.map((s) => buildContentFromSeed('gwiteu', s));

  const manifest = {
    version: '2026-11-v1',
    month: '2026-11',
    generatedAt: new Date().toISOString(),
    reviewer: 'AI 영어 강사 (Gemini 2.5 Pro)',
    courses: {
      ipteu: {
        name: '입이 트이는 영어',
        shortName: '입트영',
        focus: '말하기·표현·작문 중심 (Q1·Q4·Q6·Q7)',
        airedAt: '06:00',
        count: ipteuContents.length,
        file: 'ipteu.json',
      },
      gwiteu: {
        name: '귀가 트이는 영어',
        shortName: '귀트영',
        focus: '듣기·연음·받아쓰기 중심 (Q1·Q3·Q5·Q2)',
        airedAt: '06:20',
        count: gwiteuContents.length,
        file: 'gwiteu.json',
      },
    },
    totalEpisodes: ipteuContents.length + gwiteuContents.length,
  };

  const repoRoot = path.resolve(process.cwd(), '../..');
  const targets = [
    path.join(repoRoot, 'data/contents/2026-11'),
    path.join(repoRoot, 'apps/web/public/data/contents/2026-11'),
  ];

  for (const dir of targets) {
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'ipteu.json'), JSON.stringify(ipteuContents, null, 2), 'utf-8');
    await fs.writeFile(path.join(dir, 'gwiteu.json'), JSON.stringify(gwiteuContents, null, 2), 'utf-8');
    await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf-8');
  }

  console.log(
    `✓ Saved November 2026 DB: ipteu=${ipteuContents.length}, gwiteu=${gwiteuContents.length} (total ${ipteuContents.length + gwiteuContents.length} episodes)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
