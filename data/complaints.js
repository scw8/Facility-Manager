// 세대 민원: 사무실 전화로 접수 → 동 엘리베이터로 세대 방문 → 진단·수리 → 주민 응대.
// 문구와 수치는 자유롭게 고쳐도 된다.
//
// 민원 종류
//   heating  난방 불량. 주방 싱크대 아래 난방 분배기(B)를 보고 원인을 골라야 한다
//   pressure 수압 저하. 현관 계량기함의 감압밸브(J)를 점검하고 교체한다
// 주민 유형
//   normal  평범한 주민
//   demand  엉뚱한 요구·배상 (수리를 마치면 요구가 이어진다)
//   threat  소장 부르라며 협박 (들어서자마자 언성을 높인다)
//   chatter 작업 중 계속 말 걸기 (작업을 끊는다)

export const CALL_HOURS = ['09:00', '20:00']; // 이 시간에만 민원 전화가 온다
export const CALL_GAP = [120, 200]; // 민원 처리 뒤 다음 전화까지 (게임 분)
export const FIRST_CALL = [60, 120]; // 출근(08:30) 뒤 첫 전화까지
export const RING_LIMIT = 60; // 이만큼 안 받으면 부재중 (게임 분)
export const NAG_MINUTES = 120; // 접수하고 이만큼 못 고칠 때마다 독촉 전화
export const DIFFICULT_CHANCE = 0.45; // 진상 주민일 확률

export const COMPLAINT_SCORE = {
  done: { exp: 70, reputation: 3 },
  slow: { reputation: 1 }, // 접수 뒤 FAST_MINUTES를 넘겨 고쳤을 때 (done 대신)
  difficultBonus: { exp: 20 }, // 진상 주민을 끝까지 응대
  missed: { reputation: -4, stress: 4 }, // 전화를 안 받음
  nag: { reputation: -3, stress: 5 }, // 독촉 전화
  unfinished: { reputation: -4 }, // 퇴근 때까지 못 고침
  wrongGuess: { stress: 5 }, // 분배기 진단을 잘못함
};
export const FAST_MINUTES = 90;

// 세대 평면 (맵 id → 방 이름)
export const UNIT_TYPES = {
  unit59: { area: 59, rooms: ['안방', '침실1', '거실'] },
  unit84: { area: 84, rooms: ['안방', '침실1', '침실2', '거실'] },
};
export const BUILDINGS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
export const FLOORS = [2, 25];

// 전화로 듣는 증상. {room}은 난방이 안 되는 방
export const SYMPTOMS = {
  heating: [
    '{room}만 바닥이 얼음장이에요. 보일러는 돌아가는데요.',
    '어제부터 {room} 난방이 하나도 안 들어와요.',
    '{room}이 너무 추워서 애가 잠을 못 자요.',
  ],
  pressure: [
    '샤워기 물이 졸졸 나와요. 머리를 못 감겠어요.',
    '부엌 수도 물살이 갑자기 약해졌어요.',
    '세탁기가 물이 안 받아진다고 에러가 떠요.',
  ],
};

// 난방 원인과 분배기에서 보이는 단서, 고치는 작업
export const HEATING_CAUSES = {
  valve: {
    label: '밸브가 잠겨 있다',
    clues: ['{room} 밸브 손잡이가 배관과 직각으로 돌아가 있다', '구동기 표시등: 켜짐', '{room} 공급관·환수관 모두 차갑다'],
    task: 'valveOpen',
    work: '밸브 여는 중',
    done: '밸브를 열었다. 따뜻한 물이 돌기 시작한다',
  },
  actuator: {
    label: '구동기가 고장 났다',
    clues: ['{room} 밸브 손잡이는 열림 방향이다', '구동기 표시등: 꺼짐 (온도조절기는 켜져 있다)', '{room} 공급관부터 차갑다'],
    task: 'actuatorReplace',
    work: '난방 구동기 교체 중',
    done: '구동기를 갈았다. 표시등이 들어온다',
  },
  air: {
    label: '배관에 공기가 찼다',
    clues: ['{room} 밸브 손잡이는 열림 방향이다', '구동기 표시등: 켜짐', '공급관은 뜨거운데 환수관이 차갑다. 꾸르륵 소리가 난다'],
    task: 'airBleed',
    work: '에어 빼는 중',
    done: '쉬익— 공기가 빠지고 환수관이 데워진다',
  },
};

export const PRV_READING = ['1차측 압력 4.6bar', '2차측 압력 0.6bar (설정 2.5bar)', '감압밸브 2차측 압력이 너무 낮다'];

// ----- 주민 대사 -----
// 대화 한 장면: { lines: [주민이 하는 말], options: [{ label, effect, minutes, reply }] }
//   effect: 스탯 변화 { stress, reputation }   minutes: 시간이 흐름   reply: 고른 뒤 화면 아래 문구

const OK = { label: '확인해 보겠습니다', reply: '"네, 부탁해요."' };

export const RESIDENTS = {
  normal: {
    label: '주민',
    greet: [
      { lines: ['아이고, 오셨어요. 추운데 고생 많으세요.', '이쪽이에요.'], options: [OK] },
      { lines: ['바쁘실 텐데 빨리 와 주셨네요.'], options: [OK] },
    ],
    done: [
      {
        lines: ['벌써 됐어요? 정말 고마워요.', '이거 하나 드시고 가세요.'],
        options: [
          { label: '감사히 먹겠습니다', effect: { stress: -6 }, reply: '음료수 한 병을 받았다. 기분이 좋아진다' },
          { label: '괜찮습니다, 마음만 받을게요', effect: { stress: -3, reputation: 1 }, reply: '"어머, 착실하시네."' },
        ],
      },
    ],
  },

  demand: {
    label: '주민',
    greet: [
      { lines: ['이제 오셨네? 어제부터 불편했던 거 다 기억해 둘 거예요.'], options: [OK] },
    ],
    done: [
      {
        lines: ['고친 김에 베란다 샷시도 좀 봐 줘요.', '그리고 그동안 추웠던 거, 관리비에서 빼 주는 거죠?'],
        options: [
          { label: '세대 내 샷시와 관리비 감면은 어렵습니다', desc: '원칙대로', effect: { stress: 4 }, reply: '"관리사무소가 하는 게 뭐야?" 문이 쾅 닫혔다' },
          { label: '샷시만 잠깐 봐 드릴게요', desc: '30분', effect: { stress: 8, reputation: 2 }, minutes: 30, reply: '샷시 레일을 닦고 기름칠을 해 줬다' },
          { label: '그런 건 직접 하세요!', effect: { stress: -2, reputation: -5 }, reply: '"민원 넣을 거예요!" 평판이 떨어졌다' },
        ],
      },
      {
        lines: ['아까 기사님 들어오면서 현관 바닥에 흠집 낸 거 같은데?', '배상해 주셔야겠어요.'],
        options: [
          { label: '같이 확인해 보시죠', desc: '15분', effect: { stress: 5 }, minutes: 15, reply: '원래 있던 흠집이었다. 주민은 말끝을 흐렸다' },
          { label: '사무실에 정식으로 접수해 주세요', effect: { stress: 3 }, reply: '"그래요, 접수할게요!"' },
          { label: '제가 안 그랬습니다!', effect: { stress: -1, reputation: -4 }, reply: '언성이 높아졌다. 평판이 떨어졌다' },
        ],
      },
    ],
  },

  threat: {
    label: '주민',
    greet: [
      {
        lines: ['관리소장 당장 불러와요!', '내가 이 아파트에 몇 년을 살았는데 이딴 식이야?'],
        options: [
          { label: '제가 담당 기사입니다. 바로 봐 드리겠습니다', effect: { stress: 6 }, reply: '"…빨리 해요."' },
          { label: '소장님은 지금 자리에 안 계십니다', effect: { stress: 3, reputation: -2 }, reply: '"그럼 전화번호 내놔요! 구청에 민원 넣을 거야!"' },
          { label: '그럼 소장님께 직접 말씀하세요', desc: '그냥 수리만', effect: { stress: -2, reputation: -5 }, reply: '주민이 휴대폰을 꺼내 어딘가로 전화를 건다. 평판이 떨어졌다' },
        ],
      },
      {
        lines: ['내가 입주자대표 누구랑 아는 사이인지 알아요?', '오늘 안에 안 고치면 당신 이름 적어서 올릴 거야.'],
        options: [
          { label: '오늘 안에 꼭 해결해 드리겠습니다', effect: { stress: 6 }, reply: '"두고 볼 거예요."' },
          { label: '성함 적으셔도 됩니다', effect: { stress: 2, reputation: -3 }, reply: '주민이 정말로 수첩에 뭔가를 적는다' },
        ],
      },
    ],
    done: [
      {
        lines: ['…된 거예요? 진작 이렇게 했어야지.'],
        options: [
          { label: '불편 드려 죄송합니다', effect: { stress: 2, reputation: 1 }, reply: '"다음엔 빨리 와요."' },
          { label: '(대답하지 않고 나간다)', effect: { stress: -2, reputation: -1 }, reply: '등 뒤에서 혀 차는 소리가 들린다' },
        ],
      },
    ],
  },

  chatter: {
    label: '주민',
    greet: [
      { lines: ['어머 기사님 젊으시네. 결혼은 했어요?', '아유 농담이에요, 들어와요 들어와.'], options: [OK] },
    ],
    // 작업 중 끼어드는 말 (작업 게이지가 끊긴다)
    chatter: [
      {
        lines: ['근데 기사님, 월급은 얼마나 받아요?', '우리 조카도 이런 일 하려고 하거든.'],
        options: [
          { label: '네, 네… (들어 준다)', desc: '10분', effect: { stress: 4, reputation: 1 }, minutes: 10, reply: '조카 이야기를 한참 들었다' },
          { label: '작업 중이라 나중에 말씀드릴게요', effect: { stress: 1, reputation: -1 }, reply: '"아유, 깐깐하시네."' },
        ],
      },
      {
        lines: ['윗집이 밤마다 쿵쿵거려요. 애들이 뛰나 봐.', '그것도 좀 해결해 줘요.'],
        options: [
          { label: '층간소음은 사무실에 접수해 주세요', effect: { stress: 2 }, reply: '"아니 그러니까 지금 말하잖아요."' },
          { label: '네, 네… (들어 준다)', desc: '10분', effect: { stress: 5, reputation: 1 }, minutes: 10, reply: '윗집 욕을 한참 들었다' },
        ],
      },
      {
        lines: ['이거 고치는 거 어렵지도 않네.', '우리 남편도 할 수 있겠다. 그쵸?'],
        options: [
          { label: '…그러게요', effect: { stress: 4 }, reply: '공구를 쥔 손에 힘이 들어간다' },
          { label: '자격증이 있어야 합니다', effect: { stress: 2 }, reply: '"어머, 그래요?"' },
        ],
      },
      {
        lines: ['커피 한잔 하고 해요. 믹스 타 줄까?'],
        options: [
          { label: '감사합니다 (잠깐 쉰다)', desc: '10분', effect: { stress: -3 }, minutes: 10, reply: '달달한 믹스커피를 마셨다' },
          { label: '괜찮습니다, 금방 끝내겠습니다', effect: { stress: 1 }, reply: '"그럼 이따 드세요."' },
        ],
      },
    ],
    done: [
      {
        lines: ['벌써 가요? 다음에 또 와요, 기사님.'],
        options: [{ label: '네, 안녕히 계세요', effect: { stress: -2 }, reply: '드디어 끝났다' }],
      },
    ],
  },
};

// 주민 대사 중간에 끼어드는 간격 (현실 초)
export const CHATTER_GAP = [14, 22];
export const CHATTER_MAX = 3;
