// 세대 민원: 사무실 전화 → 동 엘리베이터 → 세대 방문 → 진단·수리 → 주민 응대.
// 문구·수치는 data/complaints.js, 세대 평면은 data/maps/units.js.
//
// state.complaint (한 번에 하나)
//   status   'ringing' 전화가 울리는 중 | 'accepted' 접수함 | 'done' 처리 끝 (세대를 나가면 비운다)
//   kind     'heating' | 'pressure'
//   bldg, floor, line, mapId(세대 평면), room(난방이 안 되는 방), cause(난방 원인)
//   resident 주민 유형, diagnosed 원인을 맞혔는지, fixed 고쳤는지
//   from     타고 올라온 엘리베이터 앞 { mapId, spawn } — 현관문을 나가면 여기로 돌아간다

import {
  CALL_HOURS,
  CALL_GAP,
  FIRST_CALL,
  RING_LIMIT,
  NAG_MINUTES,
  DIFFICULT_CHANCE,
  COMPLAINT_SCORE,
  FAST_MINUTES,
  UNIT_TYPES,
  BUILDINGS,
  FLOORS,
  SYMPTOMS,
  HEATING_CAUSES,
  PRV_READING,
  RESIDENTS,
  CHATTER_GAP,
  CHATTER_MAX,
} from '../../data/complaints.js';
import { isBetween, absoluteMinutes } from '../core/clock.js';
import { applyEffect } from './stats.js';
import { addExp } from './progress.js';

const rand = (min, max) => min + Math.random() * (max - min);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const randInt = (min, max) => Math.floor(rand(min, max + 1));

export const KIND_LABEL = { heating: '난방 불량', pressure: '수압 저하' };
export const isUnitMap = (mapId) => mapId.startsWith('unit');

export const firstCallDelay = () => rand(...FIRST_CALL);

export function unitName(c) {
  return `${c.bldg}동 ${c.floor}${String(c.line).padStart(2, '0')}호`;
}

export function makeComplaint(now) {
  const line = randInt(1, 4);
  const mapId = line <= 2 ? 'unit84' : 'unit59';
  const kind = Math.random() < 0.55 ? 'heating' : 'pressure';
  const room = pick(UNIT_TYPES[mapId].rooms);
  const difficult = Math.random() < DIFFICULT_CHANCE;
  return {
    status: 'ringing',
    ringSince: now,
    kind,
    bldg: pick(BUILDINGS),
    floor: randInt(...FLOORS),
    line,
    mapId,
    room,
    cause: kind === 'heating' ? pick(Object.keys(HEATING_CAUSES)) : 'prv',
    symptom: pick(SYMPTOMS[kind]).replace('{room}', room),
    resident: difficult ? pick(['demand', 'threat', 'chatter']) : 'normal',
    diagnosed: false,
    fixed: false,
    greeted: false,
    wrong: 0,
    chats: 0,
    chatTimer: rand(...CHATTER_GAP),
    acceptedAt: 0,
    lastNag: 0,
    from: null,
  };
}

// 게임 시간이 흐를 때: 전화 울리기, 부재중, 독촉. api: { alert(text), note(text) }
export function updateComplaints(state, minutes, api) {
  const now = absoluteMinutes(state.clock);
  const c = state.complaint;

  if (!c) {
    if (!isBetween(state.clock, ...CALL_HOURS)) return;
    state.nextCallTimer -= minutes;
    if (state.nextCallTimer > 0) return;
    state.complaint = makeComplaint(now);
    api.alert('사무실 민원 전화가 울린다!');
    return;
  }

  if (c.status === 'ringing' && now - c.ringSince >= RING_LIMIT) {
    applyEffect(state.stats, COMPLAINT_SCORE.missed);
    api.note(`민원 전화 부재중 (평판 ${COMPLAINT_SCORE.missed.reputation})`);
    api.alert('민원 전화를 놓쳤다. 주민이 화가 났다');
    state.complaint = null;
    state.nextCallTimer = rand(...CALL_GAP);
    return;
  }

  if (c.status === 'accepted' && !c.fixed && now - c.lastNag >= NAG_MINUTES) {
    c.lastNag += NAG_MINUTES;
    applyEffect(state.stats, COMPLAINT_SCORE.nag);
    api.note(`${unitName(c)} 독촉 전화 (평판 ${COMPLAINT_SCORE.nag.reputation})`);
    api.alert(`${unitName(c)}에서 독촉 전화가 왔다!`);
  }
}

export function acceptComplaint(state) {
  const c = state.complaint;
  const now = absoluteMinutes(state.clock);
  c.status = 'accepted';
  c.acceptedAt = now;
  c.lastNag = now;
}

// 세대 맵에 이번 민원의 이름과 현관문 목적지를 단다
export function prepareUnit(world, c) {
  const map = world.getMap(c.mapId);
  map.name = unitName(c);
  const door = [...map.objects.values()].find((o) => o.type === 'door');
  door.to = c.from.mapId;
  door.spawn = c.from.spawn;
  door.toName = world.getMap(c.from.mapId).name;
  door.label = '현관문 · 엘리베이터';
  return map;
}

// 지금 이 세대가 민원 세대인지 (진단·수리 대상)
export const activeHere = (state) => {
  const c = state.complaint;
  return c && c.status === 'accepted' && state.mapId === c.mapId ? c : null;
};

// 진단 화면 내용: { lines, options: [{ label, correct }] }
export function diagnosis(c) {
  if (c.kind === 'heating') {
    const options = Object.entries(HEATING_CAUSES).map(([id, cause]) => ({ label: cause.label, correct: id === c.cause }));
    return {
      title: '난방 분배기',
      lines: [`${c.room} 난방이 안 된다. 분배기를 살펴보니:`, ...HEATING_CAUSES[c.cause].clues.map((t) => t.replace('{room}', c.room)), '다른 방 배관은 모두 따뜻하다.'],
      options,
    };
  }
  return {
    title: '감압밸브',
    lines: ['세대 계량기함 안 감압밸브 압력계:', ...PRV_READING],
    options: [
      { label: '감압밸브가 고장 났다', correct: true },
      { label: '정상이다 (다른 원인)', correct: false },
    ],
  };
}

// 진단이 끝난 뒤 할 작업 { task, label, done }
export function repairJob(c) {
  if (c.kind === 'heating') {
    const cause = HEATING_CAUSES[c.cause];
    return { task: cause.task, label: cause.work, done: cause.done };
  }
  return { task: 'prvReplace', label: '감압밸브 교체 중', done: '감압밸브를 갈았다. 물살이 세졌다' };
}

// ----- 주민 대화 -----

export function talkScene(c, talk) {
  return RESIDENTS[c.resident][talk.node][talk.index];
}

export function startTalk(state, node) {
  const c = state.complaint;
  const scenes = RESIDENTS[c.resident][node];
  if (!scenes) return false;
  state.talk = { node, index: Math.floor(Math.random() * scenes.length) };
  return true;
}

// 작업 중 수다 주민이 말을 거는 차례인지
export function chatterDue(state, dt) {
  const c = activeHere(state);
  if (!c || c.resident !== 'chatter' || c.fixed || !c.greeted || c.chats >= CHATTER_MAX) return false;
  c.chatTimer -= dt;
  if (c.chatTimer > 0) return false;
  c.chatTimer = rand(...CHATTER_GAP);
  c.chats += 1;
  return true;
}

// 수리를 마치고 마지막 대화까지 끝냈다. 돌려주는 값: 얻은 경험치
export function finishComplaint(state) {
  const c = state.complaint;
  const now = absoluteMinutes(state.clock);
  const fast = now - c.acceptedAt <= FAST_MINUTES;
  let exp = COMPLAINT_SCORE.done.exp;
  if (c.resident !== 'normal') exp += COMPLAINT_SCORE.difficultBonus.exp;
  addExp(state.progress, exp);
  state.shift.exp += exp;
  applyEffect(state.stats, { reputation: fast ? COMPLAINT_SCORE.done.reputation : COMPLAINT_SCORE.slow.reputation });
  state.shift.complaints = (state.shift.complaints ?? 0) + 1;
  c.status = 'done';
  state.nextCallTimer = rand(...CALL_GAP);
  return exp;
}

// 퇴근 때까지 못 고친 민원
export function unfinishedPenalty(state) {
  const c = state.complaint;
  if (!c || c.status !== 'accepted') return null;
  applyEffect(state.stats, COMPLAINT_SCORE.unfinished);
  return `민원 미처리: ${unitName(c)} ${KIND_LABEL[c.kind]} (평판 ${COMPLAINT_SCORE.unfinished.reputation})`;
}

export { COMPLAINT_SCORE, RESIDENTS };
