// 자정 당직 순찰: 지하 2·3층 주차장의 태그 리더기 6곳을 찍는다.
// 순찰 중에는 주차장이 어두워지고, "당직 시 주의사항"을 어기게 만드는 일이 생긴다.
// 규칙을 세 번 어기면 기절한다. 규칙 문구와 쪽지는 data/patrol.js.

import { PATROL_TAGS, VIOLATION_EFFECTS } from '../../data/patrol.js';
import { TILE } from '../world/tiles.js';
import { ghostReady } from './story.js';

const EVENT_GAP = [18, 34]; // 이벤트 사이 간격 (현실 초)
const RED_MINUTES = 15; // 빨간불이 켜져 있는 시간 (게임 분)
const FIGURE_SECONDS = [4, 3];
const LOOK_LIMIT = 1.2; // 열린 엘리베이터를 이만큼(초) 바라보면 위반
const MOVE_LIMIT = 0.25; // 정전 중 이만큼(칸) 움직이면 위반
const SCARE_SECONDS = 0.7; // 깜짝 연출(얼굴·화면 흔들림) 길이
const BEHIND_DIST = 1.1; // 경비 귀신이 서는 거리
const FACING = 0.45; // 이 각도(라디안) 안에 들어오면 마주 본 것

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function createPatrol() {
  return {
    active: false,
    done: false,
    missed: false,
    fainted: false,
    tagged: [],
    violations: 0,
    red: {}, // 태그 key → 빨간불이 꺼지는 시각(분)
    radio: false, // 사무실 복귀 무전을 받았는지
    minimapOff: false,
    event: null,
    nextEventIn: 12,
    figure: null,
  };
}

// 순찰 분위기가 드는 맵 (지하 2·3층)
export const isPatrolMap = (mapId) => /^b[234]/.test(mapId);

export const tagKey = (obj) => `${obj.mapId}:${obj.x},${obj.y}`;

function allTags(world) {
  const tags = [];
  for (const map of world.maps.values()) {
    for (const obj of map.objects.values()) if (obj.type === 'tag') tags.push(obj);
  }
  return tags;
}

export function startPatrol(state, world) {
  const patrol = createPatrol();
  patrol.active = true;
  // 처음부터 빨간불인 리더기 1~2곳
  const candidates = allTags(world).filter((t) => !t.seventh);
  for (let i = 0; i < 1 + Math.floor(Math.random() * 2); i++) {
    patrol.red[tagKey(pick(candidates))] = state.clock.minutes + RED_MINUTES;
  }
  state.patrol = patrol;
}

// 'off' 순찰 시간이 아님 | 'done' 찍음 | 'red' 빨간불 | 'green'
export function tagStatus(state, tag) {
  const patrol = state.patrol;
  if (!patrol?.active) return 'off';
  const key = tagKey(tag);
  if (patrol.tagged.includes(key) || (tag.seventh && patrol.seventh)) return 'done';
  if ((patrol.red[key] ?? 0) > state.clock.minutes) return 'red';
  return 'green';
}

export function patrolCount(state) {
  return state.patrol?.tagged.length ?? 0;
}

// 태그를 찍는다. 돌려주는 값: { text, violation?, done? }
export function touchTag(state, tag) {
  const patrol = state.patrol;
  const status = tagStatus(state, tag);
  if (status === 'off') return { text: '지금은 순찰 시간이 아니다 (00:00~01:30)' };
  if (status === 'done') return { text: '이미 찍은 리더기다' };
  if (status === 'red') return { text: '삑— 빨간불이었다', violation: 'red' };
  if (tag.seventh) {
    if (patrol.seventh) return { text: '이미 찍은 리더기다' };
    patrol.seventh = true;
    return { text: `삑— ${patrol.tagged.length + 1}/${PATROL_TAGS}`, violation: 'seventh' };
  }
  patrol.tagged.push(tagKey(tag));
  const count = patrol.tagged.length;
  if (count >= PATROL_TAGS) {
    patrol.active = false;
    patrol.done = true;
    patrol.event = null;
    patrol.figure = null;
    return { text: `삑— ${PATROL_TAGS}/${PATROL_TAGS} 순찰 완료. 이제 쉬어도 된다`, done: true };
  }
  return { text: `삑— 순찰 ${count}/${PATROL_TAGS}` };
}

// 01:30까지 다 못 찍었다
export function endPatrolMissed(state) {
  const patrol = state.patrol;
  if (!patrol?.active) return false;
  patrol.active = false;
  patrol.missed = true;
  patrol.event = null;
  patrol.figure = null;
  return true;
}

// 바라보는 방향으로 dist칸 앞(벽 앞까지)에 검은 형체를 세운다
export function spawnFigure(state, map, dist, seconds) {
  const { player } = state;
  const dx = Math.cos(player.angle);
  const dy = Math.sin(player.angle);
  let d = 1;
  while (d < dist && map.isWalkable(Math.floor(player.x + dx * (d + 1)), Math.floor(player.y + dy * (d + 1)))) d += 1;
  if (d < 2) return;
  state.patrol.figure = { x: player.x + dx * d, y: player.y + dy * d, timer: seconds };
}

// 규칙 위반. 돌려주는 값: 'faint' | 효과 문구
export function violate(state, map, rule) {
  const patrol = state.patrol;
  if (patrol.event) patrol.event.violated = true;
  patrol.violations += 1;
  if (patrol.violations >= 3) return { faint: true, rule };
  const effect = VIOLATION_EFFECTS[patrol.violations - 1];
  if (patrol.violations >= 2) patrol.minimapOff = true;
  spawnFigure(state, map, patrol.violations === 1 ? 10 : 5, FIGURE_SECONDS[patrol.violations - 1]);
  return { effect, rule };
}

// 순찰 이벤트 진행. api: { map, lookingAt(obj, range), message(text, alert), violate(rule) }
export function updatePatrol(state, dt, api) {
  const patrol = state.patrol;
  if (!patrol?.active) return;

  if (patrol.figure) {
    const f = patrol.figure;
    f.timer -= dt;
    const near = !f.keep && Math.hypot(f.x - state.player.x, f.y - state.player.y) < 2.5;
    // 기둥 뒤 아이: 눈이 마주치면 쏙 숨는다
    if (f.peek && facing(state.player, f) < 0.15) f.timer = Math.min(f.timer, 0.25);
    if (f.timer <= 0 || near) patrol.figure = null;
  }

  const ev = patrol.event;
  if (ev) {
    ev.timer -= dt;
    if (ev.type === 'blackout' && !ev.violated) {
      if (Math.hypot(state.player.x - ev.x, state.player.y - ev.y) > MOVE_LIMIT) api.violate('blackout');
    }
    if (ev.type === 'elevator' && !ev.violated) {
      if (api.lookingAt(ev.lift, 14)) ev.look += dt;
      if (ev.look > LOOK_LIMIT) {
        if (ev.worker) scare(state, api, 'shake');
        api.violate('elevator');
      }
    }
    if (ev.type === 'guard') {
      updateGuard(state, ev, api);
      if (ev.over) {
        patrol.event = null;
        return;
      }
    }
    if (ev.timer <= 0) {
      if (ev.type === 'elevator') ev.lift.open = false;
      if (ev.type === 'blackout') api.message('불이 다시 들어왔다');
      patrol.event = null;
    }
    return;
  }

  if (!isPatrolMap(state.mapId)) return;
  patrol.nextEventIn -= dt;
  if (patrol.nextEventIn > 0) return;
  patrol.nextEventIn = rand(...EVENT_GAP);
  startEvent(state, api);
}

// 바라보는 방향과 obj 방향 사이 각도 (라디안)
function facing(player, obj) {
  const toward = Math.atan2(obj.y - player.y, obj.x - player.x);
  let diff = Math.abs(toward - player.angle) % (Math.PI * 2);
  if (diff > Math.PI) diff = Math.PI * 2 - diff;
  return diff;
}

// 깜짝 연출: 'face' 화면 가득 얼굴 | 'shake' 화면 흔들림
export function scare(state, api, kind) {
  state.patrol.scare = { kind, timer: SCARE_SECONDS };
  api.sfx('scream');
}

// 먼저 순찰하던 경비: 발소리가 따라오다 멈추고, 돌아보면 바로 뒤에 서 있다
function updateGuard(state, ev, api) {
  const patrol = state.patrol;
  const { player } = state;
  if (ev.phase === 'steps' && ev.timer <= 0) {
    ev.phase = 'quiet';
    ev.timer = 2.5;
    api.message('…발소리가 멈췄다');
  } else if (ev.phase === 'quiet' && ev.timer <= 0) {
    ev.phase = 'behind';
    ev.timer = 9;
    ev.dirX = Math.cos(player.angle);
    ev.dirY = Math.sin(player.angle);
    const texture = state.story?.ending === 'six' ? 'ghostGuardHelmet' : 'ghostGuard';
    patrol.figure = { x: player.x, y: player.y, timer: 99, keep: true, texture };
  } else if (ev.phase === 'behind') {
    const f = patrol.figure;
    if (!f) {
      ev.over = true;
      return;
    }
    // 처음 바라보던 방향의 반대편, 등 뒤에 붙어 따라온다
    let d = BEHIND_DIST;
    while (d > 0.6 && !api.map.isWalkable(Math.floor(player.x - ev.dirX * d), Math.floor(player.y - ev.dirY * d))) d -= 0.1;
    f.x = player.x - ev.dirX * d;
    f.y = player.y - ev.dirY * d;
    if (facing(player, f) < FACING) {
      scare(state, api, 'shake');
      f.timer = SCARE_SECONDS;
      f.keep = false;
      ev.over = true;
    } else if (ev.timer <= 0) {
      patrol.figure = null;
      ev.over = true;
    }
  }
}

// 기둥 뒤에서 고개를 내미는 아이. 정면 근처의 기둥을 찾지 못하면 멀리 형체만 보인다
function spawnChild(state, map) {
  const { player } = state;
  for (let tries = 0; tries < 8; tries++) {
    const angle = player.angle + (Math.random() - 0.5) * 0.9;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const hit = map.castRay(player.x, player.y, dx, dy);
    if (hit.tile !== TILE.PILLAR || hit.dist < 3 || hit.dist > 11) continue;
    const side = Math.random() < 0.5 ? -1 : 1;
    state.patrol.figure = {
      // 기둥 옆면 살짝 뒤: 몸 절반이 기둥에 가려진다
      x: hit.cellX + 0.5 - dy * 0.6 * side + dx * 0.35,
      y: hit.cellY + 0.5 + dx * 0.6 * side + dy * 0.35,
      timer: 1.6,
      peek: true,
      texture: 'ghostChild',
    };
    return true;
  }
  return false;
}

function startEvent(state, api) {
  const patrol = state.patrol;
  const lifts = [...api.map.objects.values()].filter(
    (o) => o.type === 'door' && o.label?.includes('엘리베이터') &&
      Math.hypot(o.x - state.player.x, o.y - state.player.y) < 16
  );
  // 귀신은 수첩 쪽지를 모은 만큼 나온다 (data/story.js GHOST_FROM)
  const story = state.story ?? { found: 99 };
  const options = ['call', 'blackout', 'red', 'glimpse', 'glimpse'];
  if (lifts.length) options.push('elevator', 'elevator');
  if (!patrol.radio) options.push('radio');
  if (ghostReady(story, 'guard')) options.push('guard', 'guard');
  const type = pick(options);

  if (type === 'call') {
    patrol.event = { type, timer: 6 };
  } else if (type === 'blackout') {
    patrol.event = { type, timer: 6, x: state.player.x, y: state.player.y };
    api.message('…불이 모두 꺼졌다', true);
  } else if (type === 'elevator') {
    const lift = pick(lifts);
    lift.open = true;
    patrol.event = { type, timer: 9, lift, look: 0, worker: ghostReady(story, 'worker') };
    api.message('어디선가 엘리베이터 문이 열리는 소리가 난다', true);
  } else if (type === 'radio') {
    patrol.radio = true;
    api.message(`무전: "${state.nickname || '김상덕'} 씨, 여기 사무실. 순찰 중단하고 바로 복귀하세요."`, true);
  } else if (type === 'red') {
    const tags = api.tags().filter((t) => !t.seventh && !patrol.tagged.includes(tagKey(t)));
    if (tags.length) patrol.red[tagKey(pick(tags))] = state.clock.minutes + RED_MINUTES;
  } else if (type === 'guard') {
    patrol.event = { type, phase: 'steps', timer: 4 };
    api.message('뒤에서 발소리가 따라온다', true);
  } else if (!spawnChild(state, api.map)) {
    spawnFigure(state, api.map, 12, 1.2);
  } else {
    api.message('…넷, 다섯, 여섯. 기둥 쪽에서 숫자 세는 소리가 난다');
    api.sfx('count');
  }
}

// 이벤트가 화면 아래 안내를 대신할 때 (누가 부를 때)
export function patrolPrompt(state) {
  const ev = state.patrol?.event;
  if (ev?.type === 'call' && !ev.violated) return `"${state.nickname || '김상덕'} 씨…" 누군가 이름을 부른다  [E] 대답하기`;
  return null;
}

export { allTags };
