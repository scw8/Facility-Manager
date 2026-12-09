// 당직 이야기: 자정 순찰 회차(night)에 따라 쪽지·사건·주의사항 줄이 하나씩 풀린다.
// 7번째 당직에는 사무실 종이 8번과 마지막 쪽지가 서로 반대로 말한다.
//   7번째 리더기를 찍으면 결말 'seventh', 안 찍고 순찰을 마치면 결말 'six'.
// 이야기 문구와 회차표는 data/patrol.js.

import { NIGHTS, STORY_NIGHTS, RULES, NOTES } from '../../data/patrol.js';

export function createStory() {
  return { night: 0, ending: null }; // night: 시작한 자정 순찰 수
}

// 쪽지 id → 붙는 회차
const NOTE_NIGHT = {};
NIGHTS.forEach((n, i) => {
  if (n.note) NOTE_NIGHT[n.note] = i + 1;
});
const SEVENTH_NIGHT = NIGHTS.findIndex((n) => n.seventh) + 1;

export const nightInfo = (story) => NIGHTS[story.night - 1] ?? null;

// 이야기의 마지막 회차에 와 있고 아직 결말이 안 났는지
export const storyFinale = (story) => story.night >= STORY_NIGHTS && !story.ending;

export function noteVisible(story, id) {
  if (id === 'rules') return true;
  // 7번째를 찍은 뒤에는 전임자의 쪽지가 모두 사라지고 마지막 자리 하나만 남는다
  if (story.ending === 'seventh') return id === 'b3b3';
  return (NOTE_NIGHT[id] ?? 1) <= story.night;
}

export const seventhVisible = (story) => story.night >= SEVENTH_NIGHT;

// 맵의 쪽지·7번째 리더기를 이번 회차에 맞게 숨기거나 드러낸다
export function applyStory(story, world) {
  for (const map of world.maps.values()) {
    for (const obj of map.objects.values()) {
      if (obj.type === 'note') obj.hidden = !noteVisible(story, obj.note);
      if (obj.type === 'tag' && obj.seventh) obj.hidden = !seventhVisible(story);
    }
  }
}

// 이번 회차까지 풀린 순찰 사건 종류
export function eventPool(story) {
  const upTo = Math.max(1, Math.min(story.night, STORY_NIGHTS));
  return NIGHTS.slice(0, upTo).flatMap((n) => n.events);
}

// 지금 사무실 종이에 보이는 줄
export function ruleLines(story) {
  const night = Math.max(1, story.night);
  return RULES.lines.filter((line) => (line.from ?? 1) <= night && !(line.gone && line.gone === story.ending));
}

// 쪽지 내용 { lines, sub? }
export function noteContent(story, id) {
  const note = NOTES[id];
  if (!note) return { lines: ['…'] };
  if (Array.isArray(note)) return { lines: note };
  return note[story.ending ?? 'story'] ?? note.story;
}
