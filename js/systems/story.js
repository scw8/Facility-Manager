// 당직 이야기 「종이와 수첩」: 전임자 수첩 쪽지가 근무일마다 확률로 지하 바닥에 한 장씩 떨어진다.
//   - 주울 때까지 그 자리에 남고, 한 번에 한 장만 떨어져 있다.
//   - 하루가 지나도 그대로면 민원 주민이 위치를 알려 준다.
//   - 모은 수(found)에 따라 귀신이 나오고, 사무실 주의사항 종이가 몰래 바뀐다.
//   - 다 모은 다음 자정 순찰에 엘리베이터 B4 버튼이 생긴다 → 두 결말.
// 문구는 data/story.js.

import { NOTEBOOK, NOTEBOOK_SIZE, NOTE_KIND, GHOST_FROM, RULES, SEVENTH_ENDING } from '../../data/story.js';

const DROP_CHANCE = 0.4; // 근무 시작 때 쪽지가 떨어질 확률
const DROP_GUARANTEE = 2; // 이만큼 연속으로 안 떨어지면 다음 근무에는 반드시 떨어진다 (3번 근무 안에 1장)
const DROP_MAPS = ['b1a', 'b1b', 'b2a', 'b2b', 'b3b'];
export const PICKUP_RANGE = 1.8; // 가까이 가면 화면 아래 아이템칸에 가려지므로 조금 떨어져서도 주울 수 있게

export function createStory() {
  return {
    found: 0, // 주운 수첩 쪽지 수
    drop: null, // 바닥에 떨어진 쪽지 { mapId, x, y, day, hinted }
    dry: 0, // 쪽지 없이 지나간 근무 수
    sheetSeen: -1, // 마지막으로 펼쳐 본 주의사항 종이 판
    ending: null, // 'six' | 'seventh'
  };
}

// 예전 저장(회차식 이야기)이면 새로 시작한다
export const loadStory = (data) => (data && typeof data.found === 'number' ? { ...createStory(), ...data } : createStory());

export const storyComplete = (story) => story.found >= NOTEBOOK_SIZE;
// 마지막 밤: 다 모았고 아직 결말이 안 났다 (B4 버튼이 생긴다)
export const storyFinale = (story) => storyComplete(story) && !story.ending;

export const ghostReady = (story, ghost) => story.found >= GHOST_FROM[ghost];

// ----- 쪽지 떨어뜨리기 -----

const rand = (n) => Math.floor(Math.random() * n);

function dropSpot(world) {
  for (let tries = 0; tries < 200; tries++) {
    const map = world.getMap(DROP_MAPS[rand(DROP_MAPS.length)]);
    const x = rand(map.width);
    const y = rand(map.height);
    if (!map.isWalkable(x, y)) continue;
    // 문 바로 앞은 피한다 (들어오자마자 밟지 않게)
    let nearDoor = false;
    for (const obj of map.objects.values()) {
      if (obj.type === 'door' && Math.abs(obj.x - x) + Math.abs(obj.y - y) < 4) nearDoor = true;
    }
    if (!nearDoor) return { mapId: map.id, x: x + 0.5, y: y + 0.5 };
  }
  return null;
}

// 근무를 시작할 때 부른다
export function maybeDropNote(story, world, day) {
  if (storyComplete(story) || story.drop) return;
  if (story.dry < DROP_GUARANTEE && Math.random() >= DROP_CHANCE) {
    story.dry += 1;
    return;
  }
  const spot = dropSpot(world);
  if (!spot) return;
  story.drop = { ...spot, day, hinted: -1 };
  story.dry = 0;
}

export function dropNear(story, mapId, player, range) {
  const d = story.drop;
  return !!d && d.mapId === mapId && Math.hypot(d.x - player.x, d.y - player.y) <= range;
}

export function dropDistance(story, mapId, player) {
  const d = story.drop;
  if (!d || d.mapId !== mapId) return Infinity;
  return Math.hypot(d.x - player.x, d.y - player.y);
}

// 줍는다. 돌려주는 값: 방금 주운 쪽지 번호 (0부터)
export function pickUpNote(story) {
  story.drop = null;
  story.found += 1;
  return story.found - 1;
}

// 하루 넘게 방치된 쪽지면 위치 설명 ("지하 2층 5동 엘리베이터 근처")
export function litterWhere(story, world, day) {
  const d = story.drop;
  if (!d || d.day >= day || d.hinted === day) return null;
  const map = world.getMap(d.mapId);
  let best = null;
  let bestDist = Infinity;
  for (const obj of map.objects.values()) {
    if (obj.type !== 'door' || !obj.lift) continue;
    const dist = Math.hypot(obj.x - d.x, obj.y - d.y);
    if (dist < bestDist) {
      best = obj;
      bestDist = dist;
    }
  }
  const floor = map.name.split(' ').slice(0, 2).join(' ');
  return best && bestDist < 18 ? `${floor} ${best.label} 근처` : `${map.name} 어딘가`;
}

// ----- 사무실 주의사항 종이 -----

// 종이가 몇 번 바뀌었는지 (순찰 시작 때 새 판이면 종이를 다시 펼친다)
export function sheetVersion(story) {
  const marks = [RULES.countFrom, ...RULES.lines.flatMap((l) => [l.from, l.later?.from])].filter((n) => n !== undefined);
  let version = marks.filter((n) => n <= story.found).length;
  if (story.ending === 'seventh') version += 1; // 8번이 사라졌다
  return version;
}

export function sheetTitle(story) {
  return story.found >= RULES.countFrom ? `${RULES.title} (총 9개 항목)` : RULES.title;
}

export function ruleLines(story) {
  return RULES.lines
    .filter((line) => (line.from ?? 0) <= story.found && !(line.gone && line.gone === story.ending))
    .map((line) => ({
      text: line.later && story.found >= line.later.from ? line.later.text : line.text,
      hand: !!line.hand,
    }));
}

// ----- 수첩 -----

// 수첩 쪽지 내용 { title, sub, lines, color }
export function notebookPage(story, index, nick) {
  if (story.ending === 'seventh') {
    // 7번째를 찍은 뒤 수첩은 비어 있고, 바닥의 종이 한 장만 남았다
    if (index === 0) return { title: '바닥의 종이', sub: '…내 글씨다', lines: SEVENTH_ENDING.final(nick), color: NOTE_KIND.memo.color };
    return { title: '빈 페이지', sub: '찢긴 자국만 있다', lines: [], color: NOTE_KIND.memo.color };
  }
  const page = NOTEBOOK[index];
  const kind = NOTE_KIND[page.kind ?? 'memo'];
  return { title: `${kind.title} ${index + 1}/${NOTEBOOK_SIZE}`, sub: page.sub ?? kind.sub, lines: page.lines, color: kind.color };
}

// 수첩 목록에 보일 줄 (첫 문장)
export function notebookList(story) {
  if (story.ending === 'seventh') return [{ label: '바닥의 종이', desc: '내 글씨' }];
  return NOTEBOOK.slice(0, story.found).map((page, i) => ({
    label: page.lines[0].slice(0, 22),
    desc: NOTE_KIND[page.kind ?? 'memo'].title,
  }));
}
