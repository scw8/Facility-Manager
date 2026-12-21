// 자정 당직 순찰 수치. 게임이 지켜보는 규칙:
//   red      빨간불 태그를 찍으면 위반
//   call     누가 부를 때 대답(E)하면 위반
//   blackout 불이 꺼졌을 때 움직이면 위반
//   elevator 열린 엘리베이터를 들여다보면 위반
//   radio    순찰을 마치기 전에 사무실로 돌아가면 위반

export const PATROL_START = '00:00';
export const PATROL_DEADLINE = '01:30';
export const PATROL_TAGS = 6;

// 이야기(수첩·주의사항 종이·결말)는 data/story.js.

// 규칙을 어길 때마다 (1번째, 2번째). 3번째에는 기절한다.
export const VIOLATION_EFFECTS = [
  { stress: 12, text: '등 뒤가 서늘하다. 무언가 따라온다…' },
  { stress: 18, text: '숨이 막힌다. 미니맵이 먹통이 됐다' },
];
export const FAINT_EFFECT = { stress: 20, reputation: -10, fatigue: 10 };

export const PATROL_SCORE = {
  done: { exp: 40, reputation: 2 },
  missed: { reputation: -8 }, // 01:30까지 다 못 찍음
};
