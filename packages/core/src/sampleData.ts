import { addDaysKST, startOfDayKST, toKstDateKey } from './date';
import type { Course, DailyContent } from './schemas';

export interface WordGlossaryEntry {
  word: string;
  ipa: string;
  meaningKo: string;
  example: string;
}

export const BUILTIN_GLOSSARY: Record<string, WordGlossaryEntry> = {
  wrap: {
    word: 'wrap up',
    ipa: '/ræp ʌp/',
    meaningKo: '마무리하다, 끝내다',
    example: "Let's wrap it up before lunch.",
  },
  commute: {
    word: 'commute',
    ipa: '/kəˈmjuːt/',
    meaningKo: '통근하다, 출퇴근길',
    example: 'My morning commute takes about forty minutes.',
  },
  hectic: {
    word: 'hectic',
    ipa: '/ˈhektɪk/',
    meaningKo: '정신없이 바쁜, 빡빡한',
    example: "It's been a hectic week at the office.",
  },
  recharge: {
    word: 'recharge',
    ipa: '/ˌriːˈtʃɑːrdʒ/',
    meaningKo: '재충전하다, 기운을 회복하다',
    example: 'I need a quiet weekend to recharge my batteries.',
  },
  procrastinate: {
    word: 'procrastinate',
    ipa: '/prəˈkræstɪneɪt/',
    meaningKo: '미루다, 꾸물거리다',
    example: 'I tend to procrastinate when a task feels huge.',
  },
  unwind: {
    word: 'unwind',
    ipa: '/ʌnˈwaɪnd/',
    meaningKo: '긴장을 풀다, 휴식을 취하다',
    example: 'A warm cup of tea helps me unwind after work.',
  },
  affordable: {
    word: 'affordable',
    ipa: '/əˈfɔːrdəbl/',
    meaningKo: '가격이 합리적인, 감당할 수 있는',
    example: 'That neighborhood cafe has really affordable lunch sets.',
  },
  trend: {
    word: 'catch on',
    ipa: '/kætʃ ɑːn/',
    meaningKo: '유행하다, 인기를 끌다',
    example: 'Morning running clubs have really caught on lately.',
  },
  routine: {
    word: 'stick to',
    ipa: '/stɪk tuː/',
    meaningKo: '~을 꾸준히 지키다, 고수하다',
    example: "It's hard to stick to a morning routine at first.",
  },
  burnout: {
    word: 'burnout',
    ipa: '/ˈbɜːrnaʊt/',
    meaningKo: '번아웃, 극심한 피로',
    example: 'Short daily breaks help prevent burnout.',
  },
  schedule: {
    word: 'packed schedule',
    ipa: '/pækt ˈskedʒuːl/',
    meaningKo: '꽉 찬 일정',
    example: 'I have a packed schedule this Thursday.',
  },
  reschedule: {
    word: 'reschedule',
    ipa: '/ˌriːˈskedʒuːl/',
    meaningKo: '일정을 다시 잡다',
    example: 'Could we reschedule our meeting to Friday afternoon?',
  },
  forecast: {
    word: 'forecast',
    ipa: '/ˈfɔːrkæst/',
    meaningKo: '일기 예보, 예측',
    example: 'According to the forecast, it will clear up by noon.',
  },
  budget: {
    word: 'stay on budget',
    ipa: '/steɪ ɑːn ˈbʌdʒɪt/',
    meaningKo: '예산 내에 맞추다',
    example: 'Cooking at home makes it easier to stay on budget.',
  },
};

export function lookupWordGlossary(rawWord: string): WordGlossaryEntry {
  const clean = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  const direct = BUILTIN_GLOSSARY[clean];
  if (direct) return direct;

  for (const [key, entry] of Object.entries(BUILTIN_GLOSSARY)) {
    if (clean.startsWith(key) || key.startsWith(clean)) {
      return entry;
    }
  }

  return {
    word: rawWord.replace(/[^A-Za-z'-]/g, '') || rawWord,
    ipa: `/${clean}/`,
    meaningKo: '문맥 속 핵심 단어 (내 표현함에 저장해 복습하세요)',
    example: `Try using "${rawWord.replace(/[^A-Za-z'-]/g, '')}" in your own sentence today.`,
  };
}

/**
 * Generates realistic 7-day sample contents for both 입트영(ipteu) and 귀트영(gwiteu),
 * anchored around `referenceDate` (KST) so the app always showcases today's episode + recent history.
 */
export function buildSampleContents(referenceDate: Date = new Date()): DailyContent[] {
  const todayStart = startOfDayKST(referenceDate);
  const d0 = toKstDateKey(todayStart);
  const d1 = toKstDateKey(addDaysKST(todayStart, -1));
  const d2 = toKstDateKey(addDaysKST(todayStart, -2));
  const d3 = toKstDateKey(addDaysKST(todayStart, -3));

  const ipteuToday: DailyContent = {
    id: `ipteu_${d0}`,
    course: 'ipteu',
    date: d0,
    dayNo: 245,
    title: 'Sticking to a Morning Routine',
    titleKo: '아침 루틴 꾸준히 지키기',
    difficultyRange: 'B1–B2',
    topicCategory: '일상·루틴',
    airedAt: '06:00',
    audioRef: 'synth://ipteu/today',
    durationSec: 42,
    status: 'verified',
    ebsUrl: 'https://home.ebs.co.kr/speakinge/etc/70/bandi',
    replayUrl:
      'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKC0000000014&stepId=01BK0KAKC0000000014&prodId=200',
    script: [
      {
        idx: 0,
        speaker: 'Host',
        en: "Many people try to build a morning routine, but it's tough to stick to it for more than a week.",
        ko: '많은 사람들이 아침 루틴을 만들려 하지만, 일주일 넘게 꾸준히 지키기는 쉽지 않습니다.',
        startMs: 0,
        endMs: 6500,
        highlights: [{ s: 58, e: 69, expId: 'exp_1' }],
      },
      {
        idx: 1,
        speaker: 'A',
        en: "I used to hit the snooze button three times, so my mornings always felt hectic.",
        ko: '예전엔 알람 스누즈를 세 번씩 눌러서 아침마다 늘 정신없이 바빴어요.',
        startMs: 6500,
        endMs: 12800,
        highlights: [{ s: 72, e: 78, expId: 'exp_2' }],
      },
      {
        idx: 2,
        speaker: 'B',
        en: 'What made the difference? Did you start going to bed earlier?',
        ko: '무엇이 변화를 만들었나요? 일찍 잠자리에 들기 시작하셨나요?',
        startMs: 12800,
        endMs: 18000,
        highlights: [{ s: 5, e: 24, expId: 'exp_3' }],
      },
      {
        idx: 3,
        speaker: 'A',
        en: "Actually, I started small. Even ten minutes of English listening helps me get in the zone.",
        ko: '사실 작게 시작했어요. 영어 듣기를 딱 10분만 해도 집중 모드에 들어가는 데 도움이 되더라고요.',
        startMs: 18000,
        endMs: 25200,
        highlights: [{ s: 74, e: 89, expId: 'exp_4' }],
      },
      {
        idx: 4,
        speaker: 'B',
        en: "That makes sense. Once you build momentum, it becomes second nature.",
        ko: '그럴 듯하네요. 한 번 탄력이 붙으면 제2의 천성처럼 자연스러워지죠.',
        startMs: 25200,
        endMs: 31800,
        highlights: [{ s: 54, e: 67, expId: 'exp_5' }],
      },
      {
        idx: 5,
        speaker: 'Host',
        en: "Before we wrap it up, pick one tiny habit you can repeat tomorrow morning.",
        ko: '마무리하기 전에, 내일 아침에 반복할 수 있는 아주 작은 습관 하나를 골라 보세요.',
        startMs: 31800,
        endMs: 39000,
        highlights: [{ s: 10, e: 20, expId: 'exp_1' }],
      },
    ],
    note: {
      summaryKo:
        '아침 루틴은 거창한 계획보다 10분짜리 작은 습관에서 시작할 때 오래 갑니다. 일단 탄력이 붙으면 자연스러운 일상이 된다는 흐름을 말하기 패턴으로 익혀 봅니다.',
      keyExpressions: [
        {
          id: 'exp_1',
          expr: 'stick to',
          meaningKo: '~을 꾸준히 지키다, 고수하다',
          nuanceKo: '계획·규칙·식단 등을 중도 포기하지 않고 끝까지 유지할 때 가장 자연스럽게 씁니다.',
          examples: [
            "It's hard to stick to a strict diet.",
            'Let us stick to the original schedule.',
          ],
          level: 'B1',
        },
        {
          id: 'exp_2',
          expr: 'feel hectic',
          meaningKo: '정신없이 바쁘게 느껴지다',
          nuanceKo: '단순히 busy보다 일정이 몰려 분주하고 숨 가쁜 느낌을 강조합니다.',
          examples: ['Monday mornings always feel hectic.', 'My week has been super hectic.'],
          level: 'B2',
        },
        {
          id: 'exp_3',
          expr: 'make the difference',
          meaningKo: '차이를 만들어내다, 결정적 역할을 하다',
          nuanceKo: '결과를 바꾼 핵심 요인을 묻거나 강조할 때 자주 씁니다.',
          examples: ['Good sleep really makes the difference.', 'One small tip made all the difference.'],
          level: 'B1',
        },
        {
          id: 'exp_4',
          expr: 'get in the zone',
          meaningKo: '완전히 몰입하다, 집중 모드에 들어가다',
          nuanceKo: '운동·공부·업무에서 흐름을 타고 집중력이 최고조에 오른 상태입니다.',
          examples: ['Lo-fi music helps me get in the zone.', 'Once I get in the zone, time flies.'],
          level: 'B2',
        },
        {
          id: 'exp_5',
          expr: 'become second nature',
          meaningKo: '제2의 천성이 되다, 몸에 완전히 배다',
          nuanceKo: '처음엔 의식적으로 노력했지만 이제는 생각 없이도 할 만큼 익숙해진 습관에 씁니다.',
          examples: [
            'Driving eventually becomes second nature.',
            'Checking my notes has become second nature.',
          ],
          level: 'C1',
        },
      ],
      patterns: [
        {
          frame: "It's tough to ___ for more than ___.",
          slots: ['동사원형(행동)', '기간'],
          examples: [
            "It's tough to stick to a workout for more than a month.",
            "It's tough to stay focused for more than an hour.",
          ],
        },
        {
          frame: 'Even ___ helps me ___.',
          slots: ['작은 행동/시간', '동사원형(효과)'],
          examples: [
            'Even a five-minute walk helps me clear my head.',
            'Even ten minutes of reading helps me unwind.',
          ],
        },
        {
          frame: 'Once you ___, it becomes ___.',
          slots: ['조건(현재시제)', '결과 명사/형용사'],
          examples: [
            'Once you build momentum, it becomes second nature.',
            'Once you get used to it, it becomes effortless.',
          ],
        },
      ],
      pronunciation: [
        {
          text: 'wrap it up',
          tip: 'p와 i, t와 u가 이어지며 t가 가벼운 플랩(/ɾ/)처럼 들립니다.',
          ipa: '/ræpɪɾʌp/',
        },
        {
          text: 'stick to it',
          tip: 'to가 약화되어 /tə/처럼 짧게 발음되고 it과 매끄럽게 연결됩니다.',
          ipa: '/stɪk tə wɪt/',
        },
        {
          text: 'used to',
          tip: 'd와 t가 합쳐져 /juːstə/로 한 덩어리처럼 축약됩니다.',
          ipa: '/ˈjuːstə/',
        },
      ],
    },
    quiz: [
      {
        id: `ipteu_${d0}_q1_1`,
        type: 'Q1',
        prompt: "'stick to'의 의미로 가장 자연스러운 것은?",
        options: [
          '~을 꾸준히 지키다',
          '갑자기 방향을 바꾸다',
          '미루고 나중으로 넘기다',
          '우연히 마주치다',
        ],
        answer: '~을 꾸준히 지키다',
        explanationKo: 'stick to는 정한 계획이나 루틴을 포기하지 않고 고수한다는 뜻입니다.',
        targetExpId: 'exp_1',
      },
      {
        id: `ipteu_${d0}_q1_2`,
        type: 'Q1',
        prompt: "'get in the zone'이 문맥에서 뜻하는 바는?",
        options: [
          '출입 금지 구역에 들어가다',
          '완전히 집중 모드에 들어가다',
          '일정을 취소하고 쉬다',
          '길을 잃고 헤매다',
        ],
        answer: '완전히 집중 모드에 들어가다',
        explanationKo: 'get in the zone은 공부나 일에 몰입해 흐름을 탄 상태를 가리킵니다.',
        targetExpId: 'exp_4',
      },
      {
        id: `ipteu_${d0}_q4_1`,
        type: 'Q4',
        prompt: '단어를 올바른 순서로 배열해 문장을 완성하세요.',
        promptKo: '한 번 탄력이 붙으면 제2의 천성처럼 자연스러워지죠.',
        tokens: ['second', 'becomes', 'Once', 'momentum,', 'you', 'it', 'build', 'nature.'],
        answer: 'Once you build momentum, it becomes second nature.',
        explanationKo: 'Once + 주어 + 동사 절 뒤에 주절(it becomes second nature)이 이어집니다.',
        targetExpId: 'exp_5',
      },
      {
        id: `ipteu_${d0}_q4_2`,
        type: 'Q4',
        prompt: '단어를 배열해 "영어 듣기 10분만 해도 집중에 도움이 돼요"를 완성하세요.',
        promptKo: '영어 듣기를 딱 10분만 해도 집중 모드에 들어가는 데 도움이 되더라고요.',
        tokens: ['in', 'listening', 'helps', 'the', 'me', 'English', 'get', 'zone.'],
        answer: 'English listening helps me get in the zone.',
        explanationKo: 'help + 목적어 + 동사원형(get) 구조로 자연스럽게 연결됩니다.',
        targetExpId: 'exp_4',
      },
      {
        id: `ipteu_${d0}_q6_1`,
        type: 'Q6',
        prompt: '핵심 문장을 듣고 똑같이 소리 내어 말해 보세요.',
        promptKo: '예전엔 알람 스누즈를 세 번씩 눌러서 아침마다 늘 정신없이 바빴어요.',
        answer: 'I used to hit the snooze button three times, so my mornings always felt hectic.',
        explanationKo: 'used to(/juːstə/) 연음과 hectic 강세(HEC-tic)에 유의해 보세요.',
        audioStartMs: 6500,
        audioEndMs: 12800,
        targetExpId: 'exp_2',
      },
      {
        id: `ipteu_${d0}_q7_1`,
        type: 'Q7',
        prompt: "목표 표현 'stick to'를 활용해 본인의 아침·공부 습관에 대한 영어 문장을 1문장 작성해 보세요.",
        promptKo: "예: 나는 매일 아침 영어 루틴을 꾸준히 지키려고 노력한다.",
        answer: 'I try to stick to my morning English routine every single day.',
        explanationKo: 'stick to 뒤에는 명사(my routine, a plan)가 바로 옵니다.',
        targetExpId: 'exp_1',
        rubric: {
          expression: 40,
          grammar: 30,
          naturalness: 20,
          task: 10,
          targetExpression: 'stick to',
        },
      },
    ],
    review: {
      reviewerType: 'ai',
      verifiedBy: 'AI 영어 강사 (Gemini 2.5 Pro)',
      verifiedAt: '06:39',
      checklistScore: 7,
      checklistPassed: true,
      edits: [],
      comment: 'used to 연음과 stick to 전치사 결합을 입에 붙여 두시면 회화에서 바로 쓰기 좋습니다.',
    },
    meta: {
      model: 'gemini-2.5-flash',
      promptVersion: 'v1',
      generatedAt: new Date(todayStart.getTime() + 6.6 * 3600 * 1000).toISOString(),
      sttConfidence: 0.96,
    },
  };

  const gwiteuToday: DailyContent = {
    id: `gwiteu_${d0}`,
    course: 'gwiteu',
    date: d0,
    dayNo: 245,
    title: 'Rescheduling a Team Catch-Up',
    titleKo: '팀 미팅 일정 다시 조율하기',
    difficultyRange: 'B2–C1',
    topicCategory: '직장·비즈니스',
    airedAt: '06:20',
    audioRef: 'synth://gwiteu/today',
    durationSec: 38,
    status: 'verified',
    ebsUrl: 'https://home.ebs.co.kr/listene/main',
    replayUrl:
      'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKG0000000001&stepId=01BK0KAKG0000000001&prodId=207',
    script: [
      {
        idx: 0,
        speaker: 'A',
        en: 'Hey Mina, something came up this afternoon. Could we push back our catch-up?',
        ko: '미나 씨, 오늘 오후에 급한 일이 생겼어요. 우리 미팅을 좀 미룰 수 있을까요?',
        startMs: 0,
        endMs: 6200,
        highlights: [{ s: 53, e: 62, expId: 'gexp_1' }],
      },
      {
        idx: 1,
        speaker: 'B',
        en: "No problem at all. I actually have a packed schedule today, too.",
        ko: '전혀 문제없어요. 사실 저도 오늘 일정이 꽉 차 있거든요.',
        startMs: 6200,
        endMs: 11800,
        highlights: [{ s: 37, e: 52, expId: 'gexp_2' }],
      },
      {
        idx: 2,
        speaker: 'A',
        en: 'How does tomorrow morning look on your end? Say, around ten?',
        ko: '그쪽 내일 오전 일정은 어떠세요? 음, 10시쯤요?',
        startMs: 11800,
        endMs: 17400,
        highlights: [{ s: 31, e: 42, expId: 'gexp_3' }],
      },
      {
        idx: 3,
        speaker: 'B',
        en: "Ten works for me. I'll send over an updated calendar invite right away.",
        ko: '10시 좋아요. 수정된 캘린더 초대장을 바로 보내드릴게요.',
        startMs: 17400,
        endMs: 23600,
        highlights: [{ s: 0, e: 16, expId: 'gexp_4' }],
      },
      {
        idx: 4,
        speaker: 'A',
        en: "Thanks for being so flexible. Let's touch base if anything changes.",
        ko: '유연하게 맞춰주셔서 감사해요. 변동 사항이 있으면 다시 연락해요.',
        startMs: 23600,
        endMs: 30000,
        highlights: [{ s: 35, e: 45, expId: 'gexp_5' }],
      },
    ],
    note: {
      summaryKo:
        '직장·일상에서 약속을 정중하게 미루고 새 시간을 잡는 핵심 청취 표현을 다룹니다. push back, on your end, works for me처럼 짧지만 빠르게 지나가는 연음을 정확히 캐치하는 연습입니다.',
      keyExpressions: [
        {
          id: 'gexp_1',
          expr: 'push back',
          meaningKo: '(일정을) 뒤로 미루다, 연기하다',
          nuanceKo: 'postpone보다 일상·비즈니스 대화에서 훨씬 자연스럽고 자주 들립니다.',
          examples: ['Can we push back the deadline?', 'The flight was pushed back an hour.'],
          level: 'B1',
        },
        {
          id: 'gexp_2',
          expr: 'packed schedule',
          meaningKo: '빈틈없이 꽉 찬 일정',
          nuanceKo: 'tight schedule보다 훨씬 빽빽하게 몰린 뉘앙스를 줍니다.',
          examples: ['I have a packed schedule all week.', 'Her Tuesday is completely packed.'],
          level: 'B1',
        },
        {
          id: 'gexp_3',
          expr: 'on your end',
          meaningKo: '그쪽 사정으로는, 상대방 입장에서는',
          nuanceKo: '이메일·전화에서 상대방 쪽 상황이나 일정을 확인할 때 관용적으로 씁니다.',
          examples: ['Does the audio sound clear on your end?', 'Everything looks good on my end.'],
          level: 'B2',
        },
        {
          id: 'gexp_4',
          expr: 'work for me',
          meaningKo: '(시간·조건이) 나에게 괜찮다',
          nuanceKo: '일정 수락 시 "That is okay"보다 훨씬 원어민다운 응답입니다.',
          examples: ['Friday afternoon works for me.', 'Either option works for me.'],
          level: 'A2',
        },
        {
          id: 'gexp_5',
          expr: 'touch base',
          meaningKo: '간단히 연락하다, 상황을 공유하다',
          nuanceKo: '길지 않게 안부나 진행 상황을 확인할 때 쓰는 비즈니스 필수 표현입니다.',
          examples: ["Let's touch base next Monday.", 'I just wanted to touch base with you.'],
          level: 'B2',
        },
      ],
      patterns: [
        {
          frame: 'How does ___ look on your end?',
          slots: ['시간/날짜'],
          examples: [
            'How does Thursday afternoon look on your end?',
            'How does next week look on your end?',
          ],
        },
        {
          frame: 'Could we push back ___ to ___?',
          slots: ['일정/회의', '새 시간'],
          examples: [
            'Could we push back the call to three?',
            'Could we push back lunch to tomorrow?',
          ],
        },
      ],
      pronunciation: [
        {
          text: 'Could we push back',
          tip: 'Could의 d가 약해져 /kʊwi/처럼 부드럽게 넘어갑니다.',
          ipa: '/kʊwi pʊʃ bæk/',
        },
        {
          text: 'send over an',
          tip: 'send의 d가 over와 연음되고 over의 r이 an과 연결됩니다.',
          ipa: '/senˈdoʊvərən/',
        },
      ],
    },
    quiz: [
      {
        id: `gwiteu_${d0}_q1_1`,
        type: 'Q1',
        prompt: "'push back our catch-up'의 의미로 알맞은 것은?",
        options: [
          '미팅 시간을 앞당기다',
          '미팅을 뒤로 미루다',
          '미팅 장소를 바꾸다',
          '미팅 안건을 취소하다',
        ],
        answer: '미팅을 뒤로 미루다',
        explanationKo: 'push back은 예정된 일정이나 마감일을 뒤로 연기한다는 뜻입니다.',
        targetExpId: 'gexp_1',
      },
      {
        id: `gwiteu_${d0}_q1_2`,
        type: 'Q1',
        prompt: "'touch base'의 자연스러운 한국어 뜻은?",
        options: [
          '간단히 연락해 상황을 확인하다',
          '계약을 공식적으로 해지하다',
          '처음부터 다시 시작하다',
          '중요한 서류를 분실하다',
        ],
        answer: '간단히 연락해 상황을 확인하다',
        explanationKo: 'touch base는 야구에서 유래한 표현으로, 짧게 소통하며 현황을 맞출 때 씁니다.',
        targetExpId: 'gexp_5',
      },
      {
        id: `gwiteu_${d0}_q3_1`,
        type: 'Q3',
        prompt: 'I actually have a _____ schedule today, too.',
        promptKo: '사실 저도 오늘 일정이 꽉 차 있거든요.',
        answer: 'packed',
        explanationKo: '꽉 찬 일정은 packed schedule이라고 합니다.',
        audioStartMs: 6200,
        audioEndMs: 11800,
        targetExpId: 'gexp_2',
      },
      {
        id: `gwiteu_${d0}_q3_2`,
        type: 'Q3',
        prompt: 'How does tomorrow morning look on your _____?',
        promptKo: '그쪽 내일 오전 일정은 어떠세요?',
        answer: 'end',
        explanationKo: '상대방 쪽 사정을 물을 때 on your end를 씁니다.',
        audioStartMs: 11800,
        audioEndMs: 17400,
        targetExpId: 'gexp_3',
      },
      {
        id: `gwiteu_${d0}_q5_1`,
        type: 'Q5',
        prompt: '오디오를 듣고 들리는 영어 문장을 그대로 받아쓰세요.',
        promptKo: '10시 좋아요. 수정된 캘린더 초대장을 바로 보내드릴게요.',
        answer: "Ten works for me. I'll send over an updated calendar invite right away.",
        explanationKo: 'send over an 연음과 updated의 발음을 정확히 구분해 들어 보세요.',
        audioStartMs: 17400,
        audioEndMs: 23600,
        targetExpId: 'gexp_4',
      },
      {
        id: `gwiteu_${d0}_q5_2`,
        type: 'Q5',
        prompt: '오디오를 듣고 들리는 영어 문장을 받아쓰세요.',
        promptKo: '유연하게 맞춰주셔서 감사해요. 변동 사항이 있으면 다시 연락해요.',
        answer: "Thanks for being so flexible. Let's touch base if anything changes.",
        explanationKo: 'flexible과 touch base를 문장 흐름 속에서 한 번에 잡아내는 연습입니다.',
        audioStartMs: 23600,
        audioEndMs: 30000,
        targetExpId: 'gexp_5',
      },
      {
        id: `gwiteu_${d0}_q2_1`,
        type: 'Q2',
        prompt: '"(시간이) 나에게 괜찮다"에 해당하는 가장 자연스러운 표현은?',
        options: ['push back', 'touch base', 'work for me', 'on your end'],
        answer: 'work for me',
        explanationKo: '"Ten works for me."처럼 특정 시간이나 제안이 괜찮을 때 사용합니다.',
        targetExpId: 'gexp_4',
      },
    ],
    review: {
      reviewerType: 'ai',
      verifiedBy: 'AI 영어 강사 (Gemini 2.5 Pro)',
      verifiedAt: '06:40',
      checklistScore: 7,
      checklistPassed: true,
      edits: [],
      comment: 'Could we와 send over an 연음은 0.75배속으로 먼저 확인한 뒤 1.0배속으로 들어보세요.',
    },
    meta: {
      model: 'gemini-2.5-flash',
      promptVersion: 'v1',
      generatedAt: new Date(todayStart.getTime() + 6.62 * 3600 * 1000).toISOString(),
      sttConfidence: 0.94,
    },
  };

  // Yesterday's episode (ai_draft for console review demo as well as past review)
  const ipteuYesterday: DailyContent = {
    id: `ipteu_${d1}`,
    course: 'ipteu',
    date: d1,
    dayNo: 244,
    title: 'Unwinding After a Long Day',
    titleKo: '긴 하루를 마친 뒤 긴장 풀기',
    difficultyRange: 'B1–B2',
    topicCategory: '일상·루틴',
    airedAt: '06:00',
    audioRef: 'synth://ipteu/d1',
    durationSec: 28,
    status: 'ai_draft',
    ebsUrl: 'https://home.ebs.co.kr/speakinge/etc/70/bandi',
    replayUrl:
      'https://5dang.ebs.co.kr/auschool/sub/replay?courseId=BK0KAKC0000000014&stepId=01BK0KAKC0000000014&prodId=200',
    script: [
      {
        idx: 0,
        speaker: 'A',
        en: 'How do you usually unwind after a long day at work?',
        ko: '직장에서 긴 하루를 보낸 뒤에 보통 어떻게 긴장을 푸세요?',
        startMs: 0,
        endMs: 5200,
        highlights: [{ s: 19, e: 25, expId: 'yexp_1' }],
      },
      {
        idx: 1,
        speaker: 'B',
        en: 'I put my phone on silent and take a slow walk around the neighborhood.',
        ko: '휴대폰을 무음으로 해두고 동네를 천천히 한 바퀴 걸어요.',
        startMs: 5200,
        endMs: 11200,
        highlights: [{ s: 2, e: 24, expId: 'yexp_2' }],
      },
      {
        idx: 2,
        speaker: 'A',
        en: 'That sounds like a great way to recharge your batteries without spending money.',
        ko: '돈 쓰지 않고도 기운을 재충전하는 아주 좋은 방법 같네요.',
        startMs: 11200,
        endMs: 17800,
        highlights: [{ s: 32, e: 54, expId: 'yexp_3' }],
      },
    ],
    note: {
      summaryKo:
        '퇴근 후 피로를 푸는 일상 루틴을 설명하는 표현을 배웁니다. unwind와 recharge your batteries는 일상 스몰토크에서 활용도가 높습니다.',
      keyExpressions: [
        {
          id: 'yexp_1',
          expr: 'unwind',
          meaningKo: '긴장을 풀다, 편히 쉬다',
          nuanceKo: '감겨 있던 태엽을 풀듯 하루의 긴장을 서서히 내려놓는 느낌입니다.',
          examples: ['Music helps me unwind.', 'We went to a cafe to unwind.'],
          level: 'B2',
        },
        {
          id: 'yexp_2',
          expr: 'put ~ on silent',
          meaningKo: '~을 무음 모드로 해두다',
          nuanceKo: '휴대폰 알림을 끌 때 turn off 대신 자연스럽게 씁니다.',
          examples: ['Please put your phone on silent.', 'I put my phone on silent at night.'],
          level: 'B1',
        },
        {
          id: 'yexp_3',
          expr: 'recharge your batteries',
          meaningKo: '에너지를 재충전하다',
          nuanceKo: '휴식이나 여행으로 체력과 기분을 회복할 때 자주 쓰는 관용구입니다.',
          examples: ['I need a nap to recharge my batteries.', 'Weekends help me recharge my batteries.'],
          level: 'B1',
        },
      ],
      patterns: [
        {
          frame: 'That sounds like a great way to ___.',
          slots: ['동사원형'],
          examples: [
            'That sounds like a great way to stay active.',
            'That sounds like a great way to meet people.',
          ],
        },
      ],
      pronunciation: [
        {
          text: 'put my phone on',
          tip: 'phone의 n이 on과 이어져 /foʊnɑːn/으로 들립니다.',
          ipa: '/pʊt maɪ foʊnɑːn/',
        },
      ],
    },
    quiz: [
      {
        id: `ipteu_${d1}_q1_1`,
        type: 'Q1',
        prompt: "'unwind'의 의미로 가장 알맞은 것은?",
        options: ['긴장을 풀고 쉬다', '급히 서두르다', '계획을 세우다', '실수를 만회하다'],
        answer: '긴장을 풀고 쉬다',
        explanationKo: 'unwind는 바쁜 하루 뒤 긴장을 풀고 휴식한다는 뜻입니다.',
        targetExpId: 'yexp_1',
      },
      {
        id: `ipteu_${d1}_q3_1`,
        type: 'Q3',
        prompt: 'I put my phone on _____ before going to bed.',
        promptKo: '자기 전에 휴대폰을 무음으로 해둬요.',
        answer: 'silent',
        explanationKo: '무음 모드로 두다는 put ~ on silent입니다.',
        audioStartMs: 5200,
        audioEndMs: 11200,
        targetExpId: 'yexp_2',
      },
    ],
    review: {
      reviewerType: 'ai',
      edits: [],
    },
    meta: {
      model: 'gemini-2.5-flash',
      promptVersion: 'v1',
      generatedAt: new Date(addDaysKST(todayStart, -1).getTime() + 6.6 * 3600 * 1000).toISOString(),
      sttConfidence: 0.89,
    },
  };

  const gwiteuYesterday: DailyContent = {
    ...gwiteuToday,
    id: `gwiteu_${d1}`,
    date: d1,
    dayNo: 244,
    title: 'Checking the Weekend Forecast',
    titleKo: '주말 날씨와 나들이 계획 확인하기',
    status: 'verified',
    script: [
      {
        idx: 0,
        speaker: 'A',
        en: 'Did you check the forecast? It looks like rain is on the way.',
        ko: '일기 예보 확인했어요? 비가 올 것 같던데요.',
        startMs: 0,
        endMs: 5400,
        highlights: [{ s: 38, e: 56, expId: 'gd1_1' }],
      },
      {
        idx: 1,
        speaker: 'B',
        en: "Yeah, it's supposed to clear up by noon, so we can still grab brunch.",
        ko: '네, 정오쯤이면 갠다고 하니까 브런치는 여전히 먹을 수 있어요.',
        startMs: 5400,
        endMs: 11500,
        highlights: [{ s: 23, e: 31, expId: 'gd1_2' }],
      },
    ],
    note: {
      summaryKo: '날씨 예보를 묻고 변동에 맞춰 약속을 조정하는 실용 청취 표현입니다.',
      keyExpressions: [
        {
          id: 'gd1_1',
          expr: 'on the way',
          meaningKo: '곧 오고 있는, 다가오는',
          nuanceKo: '배달·사람뿐 아니라 비·눈 같은 날씨에도 자연스럽게 씁니다.',
          examples: ['A cold front is on the way.', 'Help is on the way.'],
          level: 'A2',
        },
        {
          id: 'gd1_2',
          expr: 'clear up',
          meaningKo: '(날씨가) 개다, 맑아지다',
          nuanceKo: '비나 안개가 걷히고 하늘이 맑아질 때 씁니다.',
          examples: ['I hope the sky clears up soon.', 'It cleared up right after lunch.'],
          level: 'B1',
        },
      ],
      patterns: [
        {
          frame: "It's supposed to ___ by ___.",
          slots: ['동사원형', '시점'],
          examples: ["It's supposed to clear up by noon.", "It's supposed to arrive by five."],
        },
      ],
      pronunciation: [
        {
          text: 'supposed to',
          tip: 'd와 t가 만나 /səˈpoʊstə/로 발음됩니다.',
          ipa: '/səˈpoʊstə/',
        },
      ],
    },
    quiz: [
      {
        id: `gwiteu_${d1}_q1_1`,
        type: 'Q1',
        prompt: "'clear up'이 날씨 문맥에서 뜻하는 바는?",
        options: ['비가 거세지다', '날씨가 개다', '바람이 불다', '기온이 떨어지다'],
        answer: '날씨가 개다',
        explanationKo: 'clear up은 흐리거나 비 오던 날씨가 맑아진다는 뜻입니다.',
        targetExpId: 'gd1_2',
      },
    ],
  };

  // Additional past episodes for weekly review & heatmap navigation
  const ipteuD2: DailyContent = {
    ...ipteuYesterday,
    id: `ipteu_${d2}`,
    date: d2,
    dayNo: 243,
    title: 'Staying on Budget While Dining Out',
    titleKo: '외식할 때도 예산 지키기',
    status: 'verified',
  };

  const ipteuD3: DailyContent = {
    ...ipteuYesterday,
    id: `ipteu_${d3}`,
    date: d3,
    dayNo: 242,
    title: 'Beating Afternoon Procrastination',
    titleKo: '오후의 미루는 습관 이겨내기',
    status: 'verified',
  };

  return [ipteuToday, gwiteuToday, ipteuYesterday, gwiteuYesterday, ipteuD2, ipteuD3];
}

export function getCourseLabel(course: Course): {
  name: string;
  shortName: string;
  time: string;
  level: string;
  focus: string;
} {
  if (course === 'ipteu') {
    return {
      name: 'Speaking',
      shortName: 'Speaking',
      time: 'Speaking Practice',
      level: 'B1–B2',
      focus: '주제 에세이 + 실전 대화 · 말하기/작문 중심',
    };
  }
  return {
    name: 'Listening',
    shortName: 'Listening',
    time: 'Listening Practice',
    level: 'B2–C1',
    focus: 'PART 01~03 원문 청취 · 이해/받아쓰기 중심',
  };
}
