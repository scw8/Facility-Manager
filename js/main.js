// 게임 시작점: 상태 생성, 저장 불러오기, 근무 흐름, 플레이어 이동, 게임 루프.

import { START_MAP_ID } from '../data/maps/index.js';
import { createWorld, frontOf } from './world/world.js';
import { setupInput } from './core/input.js';
import { beginTransition, updateTransition } from './core/transition.js';
import { saveGame, loadGame, clearSave } from './core/save.js';
import {
  createClock,
  advanceClock,
  createSchedule,
  isSkipping,
  isBetween,
  skipUntil,
  cancelSkip,
  skipFor,
  absoluteMinutes,
  formatDate,
  formatTime,
  shiftMinute,
  SHIFT_START,
  toggleSpeed,
} from './core/clock.js';
import {
  createProgress,
  addExp,
  monthlyReview,
  promotionStatus,
  RANKS,
  FAULT_EXP,
} from './systems/progress.js';
import {
  createInspection,
  applyInspectionToWorld,
  inspectionLines,
  progressCount,
  scoreInspection,
  SCORE,
  INSPECTION_DEADLINE,
} from './systems/inspection.js';
import {
  createStats,
  tickStats,
  addWalkFatigue,
  applyEffect,
  breakdown,
  EFFECTS,
  LIMITS,
} from './systems/stats.js';
import { startWork, updateWork } from './systems/work.js';
import {
  createLife,
  createMorning,
  fatigueMultiplier,
  beginOffDay,
  doActivity,
  wakeUp,
  OFFDAY_SLOTS,
  OFFDAY_ACTIVITIES,
  WAKE_OPTIONS,
  COMMUTE_MINUTES,
  FORCE_COMMUTE_AT,
  MORNING_EFFECTS,
} from './systems/life.js';
import { findTarget, promptFor, interact } from './systems/interactions.js';
import { createBag, capacity, selectSlot, cycleSlot, toggleItem, hasItem, heldItem } from './systems/inventory.js';
import { SALARY, START_MONEY, SHOP_ITEMS, owns, buy, formatWon, isPayday } from './systems/economy.js';
import { ITEMS, STORAGES } from '../data/items.js';
import { INTRO_PAGES, TIPS, currentObjective } from './systems/guide.js';
import {
  createPatrol,
  startPatrol,
  touchTag,
  tagStatus,
  endPatrolMissed,
  violate,
  updatePatrol,
  patrolPrompt,
  isPatrolMap,
  allTags,
  scare,
} from './systems/patrol.js';
import { PATROL_START, PATROL_DEADLINE, PATROL_SCORE, FAINT_EFFECT } from '../data/patrol.js';
import { SEVENTH_ENDING, SIX_ENDING, LITTER_HINT, NOTEBOOK_SIZE } from '../data/story.js';
import {
  createStory,
  storyFinale,
  ruleLines,
  sheetTitle,
  sheetVersion,
  maybeDropNote,
  dropNear,
  pickUpNote,
  litterWhere,
  notebookPage,
  notebookList,
  PICKUP_RANGE,
} from './systems/story.js';
import {
  KIND_LABEL,
  isUnitMap,
  canCall,
  ringComplaint,
  unitName,
  updateComplaints,
  acceptComplaint,
  prepareUnit,
  activeHere,
  diagnosis,
  repairJob,
  talkScene,
  startTalk,
  chatterDue,
  finishComplaint,
  unfinishedPenalty,
  RESIDENTS,
  COMPLAINT_SCORE,
} from './systems/complaints.js';
import { withDirection } from './core/korean.js';
import { createRenderer } from './render/renderer.js';
import { updateAudio, toggleMute, isMuted, playSfx } from './core/audio.js';
import {
  createTextLayer,
  drawHudGraphics,
  drawHudText,
  drawScare,
  slotRects,
  HUD_FONT,
  COLOR,
} from './render/hud.js';
import { drawScreenGraphics, drawScreenText } from './render/screens.js';
import { drawSiteMap, drawSiteMapText, floorOf, SITE_FLOORS } from './render/sitemap.js';

const MOVE_SPEED = 2.6; // 칸/초
const BIKE_SPEED = 6.0; // 자전거 (지하 주차장에서만)
const BIKE_TURN = 1.15; // 자전거 회전 배율
const BIKE_FATIGUE = 0.3; // 걸을 때보다 피로가 덜 쌓이는 배율
const isRideMap = (mapId) => /^b\d/.test(mapId);
const TURN_SPEED = 2.2; // 라디안/초
const PLAYER_RADIUS = 0.25;
const MAX_FRAME_SECONDS = 0.05; // 탭 전환 등으로 프레임이 튀어도 벽을 뚫지 않게 제한

const INITIAL_FAULTS = 1;
// 일감(분전반 누전·배관 누수·세대 민원)은 한 번에 하나씩 온다.
// 하나를 끝내면 이만큼(게임 분) 쉰 뒤 다음 일감이 생긴다 [초기값]
const JOB_GAP = [20, 45];
const JOB_GAP_NIGHT = [90, 150]; // 22:00~06:00
const FIRST_JOB = [15, 30]; // 출근 뒤 첫 일감까지
// 어떤 일감이 올지 (민원은 전화 받는 시간에만)
const JOB_WEIGHTS = { panel: 4, leak: 3, complaint: 4 };
const FAST_REPAIR_MINUTES = 60; // 이 안에 고치면 평판 가산
const NEGLECT_MINUTES = 120; // 고장을 이만큼 방치할 때마다 평판 감점
const AUTOSAVE_SECONDS = 5;
const DRILL_BONUS = 1.3;

const viewCanvas = document.getElementById('view');
const viewCtx = viewCanvas.getContext('2d');
viewCtx.imageSmoothingEnabled = false;

const renderer = createRenderer(viewCtx);
const textLayer = createTextLayer(document.getElementById('hud-text'), viewCanvas);
const world = createWorld();

const DEFAULT_NICKNAME = '김상덕'; // 닉네임을 비워 두면 쓰는 이름

const state = {
  mapId: START_MAP_ID,
  player: { ...world.getMap(START_MAP_ID).spawn, walked: 0 },
  progress: createProgress(),
  stats: createStats(),
  life: createLife(),
  clock: createClock(),
  phase: 'home', // 'home' 출근 전 집 | 'work' 근무 중
  morning: createMorning(), // 아침 루틴 (씻었는지, 먹었는지)
  offday: { slots: [] }, // 휴무일에 고른 활동 id들
  inspection: null, // 오늘의 검침 데이터 (근무 시작 때 만든다)
  inspecting: null, // 검침 화면에서 보고 있는 지점 key
  patrol: createPatrol(), // 자정 당직 순찰
  story: createStory(), // 당직 이야기: 수첩 쪽지·결말 (js/systems/story.js)
  noteReturn: null, // 쪽지를 닫으면 돌아갈 화면 (수첩에서 열었을 때)
  litter: null, // 주민이 알려 주는 쪽지 위치 대사
  note: null, // 읽고 있는 쪽지 id ('rules'는 당직 시 주의사항)
  complaint: null, // 세대 민원 (js/systems/complaints.js)
  talk: null, // 주민 대화 { node, index }
  riding: false, // 자전거를 타고 있는지
  mapFloor: 0, // 지도(Tab)에서 보고 있는 층
  bag: createBag(), // 아이템 슬롯
  money: START_MONEY,
  owned: [], // 상점에서 산 장비 id
  storage: null, // 열어 둔 공구실 보관함 id
  screenNote: '', // 공구실·상점 화면에 띄울 짧은 결과 문구
  shift: null, // createShiftLog()로 채운다
  // 게임을 멈추고 띄우는 화면:
  // 'intro' 시작 설명·도움말 | 'tip' 처음 안내 | 'wake' 기상 시각 | 'inspect' 검침 | 'storage' 공구실 | 'shop' 상점
  // 'report' 업무일지 | 'offday' 휴무일 | 'collapse' 쓰러짐 | 'fired' 해고 | 'note' 쪽지 | 'faint' 순찰 중 기절
  // 'call' 민원 전화 | 'diagnose' 세대 설비 진단 | 'talk' 주민 대화 | 'map' 단지 지도 | 'ending7' 7번째 리더기
  // 'pause' 일시정지(Esc) | 'name' 새 게임 닉네임 입력 | 'notebook' 전임자 수첩 | 'litter' 주민이 알려 주는 쪽지 위치
  screen: 'intro',
  nickname: DEFAULT_NICKNAME, // 새 게임에서 정하는 시설기사 이름
  screenReturn: 'wake', // 설명·안내 화면을 닫으면 돌아갈 화면 (null이면 게임으로)
  introPage: 0,
  tip: null, // 지금 보여주는 안내 id
  tipsSeen: [], // 이미 본 안내
  tipQueue: [], // 게임 중 띄울 차례를 기다리는 안내
  objective: '', // 화면 왼쪽 위 "할 일"
  menuIndex: 0, // 선택지 화면에서 고른 줄
  work: null, // 진행 중인 작업 게이지
  time: 0,
  nextJobTimer: 0, // 다음 일감까지 (게임 분). 일감이 남아 있는 동안은 줄지 않는다
  lastRepaired: null,
  prompt: null,
  transition: null,
  autosaveTimer: AUTOSAVE_SECONDS,
  effects: {
    message: '',
    messageColor: COLOR.INFO,
    messageTimer: 0,
    okTimer: 0,
    smileTimer: 0,
    promotionTimer: 0,
    promotionRank: '',
  },
};

// 이번 근무 동안의 기록. 퇴근할 때 업무일지에 쓴다.
function createShiftLog() {
  return {
    repairs: 0,
    exp: 0,
    promotion: null, // 월말 인사발령으로 오른 직급 이름
    meals: [], // 'lunch' | 'dinner'
    showered: false,
    neglected: 0, // 고장 방치로 감점된 횟수
    reputationStart: state.stats.reputation,
    notes: [], // 업무일지에 덧붙일 특이사항
    ending: null, // 쓰러졌다면 'fatigue' | 'hunger' | 'burnout'
    inspection: null, // 퇴근 때 매긴 검침 결과
    pay: 0, // 이번 근무에 받은 월급 (월급날만)
    complaints: 0, // 처리한 세대 민원
  };
}
state.shift = createShiftLog();

const currentMap = () => world.getMap(state.mapId);

function showMessage(text, color = COLOR.INFO, seconds = 2.5) {
  const { effects } = state;
  effects.message = text;
  effects.messageColor = color;
  effects.messageTimer = seconds;
}


const randomIn = ([min, max]) => min + Math.random() * (max - min);

function nextJobDelay() {
  return randomIn(isBetween(state.clock, '22:00', '06:00') ? JOB_GAP_NIGHT : JOB_GAP);
}

// 처리할 일감이 남아 있는지 (검침 누수·순찰은 시간표 일이라 따로 센다)
let jobOpen = false; // 지난 프레임에 일감이 남아 있었는지
const hasJob = () => world.faults().length > 0 || !!state.complaint;

// 상호작용 오브젝트가 게임에 영향을 줄 때 쓰는 창구
const game = {
  state,
  world,
  showMessage,
  goTo(mapId, spawn) {
    const map = world.getMap(mapId);
    beginTransition(state, mapId, spawn || map.spawn, map.name);
  },
  startWork(job) {
    startWork(state, job, owns(state, 'drill') ? DRILL_BONUS : 1);
  },
  openStorage(id) {
    state.storage = id;
    state.screenNote = '';
    openScreen('storage');
  },
  commute: () => commute(),
  touchTag(tag) {
    const result = touchTag(state, tag);
    if (result.violation === 'seventh') {
      seventhEnding();
      return;
    }
    showMessage(result.text, result.violation ? COLOR.ALERT : COLOR.INFO, 2.5);
    if (result.violation) handleViolation(result.violation);
    if (result.done) finishPatrol();
  },
  openNote(id) {
    state.note = id;
    state.noteReturn = null;
    openScreen('note');
  },
  answerPhone() {
    const c = state.complaint;
    if (c?.status === 'ringing') {
      openScreen('call');
      return;
    }
    if (c?.status === 'accepted') {
      showMessage(`접수된 민원: ${unitName(c)} ${KIND_LABEL[c.kind]} (${c.bldg}동 엘리베이터)`, COLOR.INFO, 3);
      return;
    }
    showMessage('전화가 조용하다. 민원은 09:00~20:00에 들어온다');
  },
  // 동 엘리베이터: 접수한 민원 세대로 올라간다
  rideLift(door) {
    // 이야기의 마지막 밤: 처음 보는 B4 버튼
    if (state.patrol?.active && storyFinale(state.story)) {
      stopActivities();
      beginTransition(state, 'b4', { x: 1.5, y: 4.5, angle: 0 }, '지하 4층 · 버튼에 불이 들어왔다');
      return;
    }
    const c = state.complaint;
    if (c?.status !== 'accepted') {
      showMessage(`${door.label} · 올라갈 일이 없다 (민원을 접수하면 세대로 간다)`);
      return;
    }
    if (c.bldg !== door.lift) {
      showMessage(`${door.label} · 민원 세대는 ${c.bldg}동이다`);
      return;
    }
    c.from = { mapId: state.mapId, spawn: frontOf(currentMap(), door) };
    const unit = prepareUnit(world, c);
    stopActivities();
    beginTransition(state, unit.id, unit.spawn, `${c.bldg}동 ${c.floor}층 · ${unit.name}`);
  },
  openDiagnose() {
    openScreen('diagnose');
  },
  onComplaintFixed() {
    const c = state.complaint;
    c.fixed = true;
    state.shift.repairs += 1;
    state.progress.repairs += 1;
    state.effects.okTimer = 1.2;
    state.effects.smileTimer = 1.5;
    if (startTalk(state, 'done')) openScreen('talk');
  },
  openInspection(key) {
    state.inspecting = key;
    openScreen('inspect');
  },
  onRepaired(panel, faultType) {
    const { shift, stats } = state;
    shift.repairs += 1;
    shift.exp += FAULT_EXP[faultType];
    applyEffect(stats, EFFECTS.repair);
    const waited = absoluteMinutes(state.clock) - panel.faultSince;
    applyEffect(stats, waited <= FAST_REPAIR_MINUTES ? EFFECTS.repairFast : EFFECTS.repairSlow);
  },
};

function switchMap(mapId, spawn) {
  state.mapId = mapId;
  Object.assign(state.player, spawn);
  if (state.riding && !isRideMap(mapId)) {
    state.riding = false;
    showMessage('자전거는 주차장에 세워 두었다 (지하에서 B로 다시 타기)');
  }
  const c = state.complaint;
  if (c?.status === 'done' && !isUnitMap(mapId)) state.complaint = null;
  if (c && mapId === c.mapId && !c.greeted) {
    c.greeted = true;
    if (startTalk(state, 'greet')) openScreen('talk');
  }
  const patrol = state.patrol;
  if (patrol?.active && patrol.radio && !patrol.radioBroken && mapId === 'office') {
    patrol.radioBroken = true;
    showMessage('사무실은 텅 비어 있다. 무전을 한 사람은 없다', COLOR.ALERT, 3.5);
    handleViolation('radio');
  }
  saveGame(state, world);
}

// ----- 근무 흐름 -----
// 08:00 퇴근 → 업무일지 → 휴무일 → 다음 근무
// 쓰러짐 → 쓰러짐 화면 → 업무일지 → …     평판 0 → 해고 화면 → 처음부터

function stopActivities() {
  state.work = null;
  cancelSkip(state.clock);
}

// 검침을 채점해 경험치·평판에 반영하고 업무일지에 남긴다.
// countUnfinished: 마감 전에 쓰러졌다면 미완료 감점을 하지 않는다
function finishInspection(countUnfinished) {
  const { shift, stats } = state;
  if (!state.inspection || shift.inspection) return;
  const result = scoreInspection(state.inspection);
  if (result.notDone && !countUnfinished) {
    result.reputation -= SCORE.notDone.reputation;
    result.stress -= SCORE.notDone.stress;
    result.notDone = false;
  }
  shift.inspection = result;
  shift.exp += result.exp;
  addExp(state.progress, result.exp);
  applyEffect(stats, { reputation: result.reputation, stress: result.stress });

  if (result.missed) shift.notes.push(`검침: 놓친 이상 ${result.missed}곳 (평판 ${result.missed * SCORE.missed.reputation})`);
  if (result.falseAlarms) shift.notes.push(`검침: 잘못된 이상 보고 ${result.falseAlarms}곳`);
  if (result.unfixed) shift.notes.push(`검침: 누수 배관 미교체 (평판 ${result.unfixed * SCORE.unfixedLeak.reputation})`);
  if (result.notDone) shift.notes.push(`검침 미완료 (평판 ${SCORE.notDone.reputation})`);
}

// 그 달의 마지막 근무면 월급을 받고 인사발령을 받는다
function payday() {
  const { shift } = state;
  if (shift.pay || !isPayday(state.clock.day)) return;
  shift.pay = SALARY[state.progress.rank];
  state.money += shift.pay;
  shift.promotion = monthlyReview(state.progress);
}

function endShift() {
  stopActivities();
  finishInspection(true);
  payday();
  const { stats, shift } = state;
  const unfinished = unfinishedPenalty(state);
  if (unfinished) shift.notes.push(unfinished);
  state.complaint = null;
  if (isUnitMap(state.mapId)) {
    const office = world.getMap('office');
    state.mapId = office.id;
    Object.assign(state.player, office.spawn);
  }
  if (stats.hygiene <= LIMITS.dirty) {
    applyEffect(stats, EFFECTS.dirtyAtShiftEnd);
    shift.notes.push(`위생 불량으로 동료들의 눈총 (평판 ${EFFECTS.dirtyAtShiftEnd.reputation})`);
  }
  state.screen = stats.reputation <= 0 ? 'fired' : 'report';
  saveGame(state, world);
}

function collapse(reason) {
  stopActivities();
  finishInspection(state.clock.minutes >= shiftMinute(INSPECTION_DEADLINE));
  payday();
  state.shift.ending = reason;
  applyEffect(state.stats, reason === 'burnout' ? EFFECTS.burnout : EFFECTS.collapse);
  state.screen = 'collapse';
  saveGame(state, world);
}

function fire() {
  stopActivities();
  state.screen = 'fired';
  saveGame(state, world);
}

// 고른 시각에 집에서 일어난다
function wakeAtHome(option) {
  const home = world.getMap('home');
  wakeUp(state.stats, option);
  state.clock.minutes = option.minutes;
  cancelSkip(state.clock);
  state.phase = 'home';
  state.mapId = home.id;
  Object.assign(state.player, home.spawn);
  state.morning = createMorning();
  state.screen = null;
  showMessage('씻고, 먹고, 08:00까지 출근!', COLOR.INFO, 4);
  queueTip('home');
  saveGame(state, world);
}

// 현관문을 나서면 30분 뒤 사무실에 도착한다. 08:00을 넘기면 지각.
function commute() {
  if (state.transition || state.phase !== 'home') return;
  const office = world.getMap('office');
  const arrival = state.clock.minutes + COMMUTE_MINUTES;
  const late = Math.round(arrival - SHIFT_START);

  stopActivities();
  state.clock.minutes = Math.max(arrival, SHIFT_START);
  state.phase = 'work';
  state.shift = createShiftLog();
  maybeDropNote(state.story, world, state.clock.day); // 오늘 지하 어딘가에 수첩 쪽지가 떨어질 수도 있다
  if (late > 0) {
    applyEffect(state.stats, MORNING_EFFECTS.late);
    let penalty = MORNING_EFFECTS.late.reputation;
    if (late > 30) {
      applyEffect(state.stats, MORNING_EFFECTS.veryLate);
      penalty += MORNING_EFFECTS.veryLate.reputation;
    }
    state.shift.notes.push(`지각 ${late}분 (평판 ${penalty})`);
    showMessage(`${late}분 지각했다…`, COLOR.ALERT, 4);
  } else {
    showMessage(`${formatDate(state.clock.day)} 출근. ${nick()} 기사, 오늘도 안전 근무!`, COLOR.INFO, 3.5);
  }

  // 남은 고장은 오늘 새로 접수된 것으로 본다 (쉬는 동안의 방치 감점이 한꺼번에 쏟아지지 않게)
  const now = absoluteMinutes(state.clock);
  for (const panel of world.faults()) {
    panel.faultSince = now;
    panel.lastPenalty = now;
  }
  state.nextJobTimer = randomIn(FIRST_JOB);

  state.patrol = createPatrol();
  state.complaint = null;
  state.talk = null;
  state.inspection = createInspection(world, state.clock.day);
  applyInspectionToWorld(state.inspection, world);

  beginTransition(state, office.id, office.spawn, '출근 중…');
  queueTip('office');
}

// ----- 자정 순찰 -----

function beginPatrol() {
  if (state.phase !== 'work') return;
  const { story } = state;
  startPatrol(state, world);
  const finale = storyFinale(story);
  showMessage(
    finale ? '자정 순찰 시작. 엘리베이터 버튼판에 처음 보는 버튼이 생겼다: B4' : '자정 순찰 시작! 지하 2·3층 태그 리더기 6곳 (01:30까지)',
    COLOR.ALERT,
    5
  );
  // 주의사항 종이가 바뀌었으면(첫 당직 포함) 종이를 다시 펼친다
  const version = sheetVersion(story);
  if (version > story.sheetSeen) {
    story.sheetSeen = version;
    if (version > 0 && !finale) showMessage('사무실 주의사항 종이가 어제와 다르다', COLOR.ALERT, 4);
    game.openNote('rules');
  }
}

// 7번째 당직 이후 7번째 리더기를 찍었다: 결말 '일곱'
function seventhEnding() {
  const patrol = state.patrol;
  stopActivities();
  patrol.active = false;
  patrol.done = true;
  patrol.event = null;
  patrol.figure = null;
  closeOpenLifts();
  state.story.ending = 'seventh';
  state.shift.notes.push('자정 순찰 7/6');
  openScreen('ending7');
}

function wakeFromSeventh() {
  const office = world.getMap('office');
  state.clock.minutes = Math.max(state.clock.minutes, shiftMinute('06:00'));
  applyEffect(state.stats, SEVENTH_ENDING.effect);
  state.mapId = office.id;
  state.riding = false;
  Object.assign(state.player, { x: 7.5, y: 2.5, angle: Math.PI / 2 });
  showMessage(SEVENTH_ENDING.wake, COLOR.ALERT, 5);
  game.openNote('nb:0'); // 바닥의 종이 (수첩 1장과 같은 문장, 내 서명)
  saveGame(state, world);
}

function finishPatrol() {
  const { shift, stats } = state;
  shift.exp += PATROL_SCORE.done.exp;
  addExp(state.progress, PATROL_SCORE.done.exp);
  applyEffect(stats, { reputation: PATROL_SCORE.done.reputation });
  shift.notes.push(`자정 순찰 완료 (경험치 +${PATROL_SCORE.done.exp}, 규칙 위반 ${state.patrol.violations}회)`);
  // 마지막 밤에 B4로 가지 않고 6곳만 찍었다: 결말 '여섯'
  if (storyFinale(state.story)) {
    state.story.ending = 'six';
    shift.notes.push(SIX_ENDING.log(nick()));
    setTimeoutMessage(SIX_ENDING.message);
  }
}

function patrolDeadline() {
  if (!endPatrolMissed(state)) return;
  applyEffect(state.stats, PATROL_SCORE.missed);
  state.shift.notes.push(`자정 순찰 미완료 (평판 ${PATROL_SCORE.missed.reputation})`);
  showMessage('순찰 마감 시간이 지났습니다', COLOR.ALERT, 3.5);
}

function closeOpenLifts() {
  for (const map of world.maps.values()) {
    for (const obj of map.objects.values()) if (obj.open) obj.open = false;
  }
}

function handleViolation(rule) {
  const patrol = state.patrol;
  if (!patrol?.active) return;
  const result = violate(state, currentMap(), rule);
  if (result.faint) {
    stopActivities();
    patrol.active = false;
    patrol.fainted = true;
    patrol.event = null;
    patrol.figure = null;
    closeOpenLifts();
    openScreen('faint');
    return;
  }
  applyEffect(state.stats, { stress: result.effect.stress });
  showMessage(result.effect.text, COLOR.ALERT, 3.5);
}

// 기절에서 깨어난다: 06:00 휴게실
function wakeFromFaint() {
  const office = world.getMap('office');
  state.clock.minutes = Math.max(state.clock.minutes, shiftMinute('06:00'));
  applyEffect(state.stats, FAINT_EFFECT);
  state.shift.notes.push(`순찰 중 기절 (평판 ${FAINT_EFFECT.reputation})`);
  state.mapId = office.id;
  Object.assign(state.player, { x: 7.5, y: 2.5, angle: Math.PI / 2 });
  state.screen = null;
  showMessage('…휴게실 침상이다. 어떻게 돌아왔는지 기억나지 않는다', COLOR.ALERT, 4);
  saveGame(state, world);
}

function restartGame() {
  resetting = true;
  clearSave();
  window.location.reload();
}

// ----- 닉네임 -----

const NICKNAME_MAX = 8;
const nameInput = document.getElementById('name-input');
const gameEl = document.getElementById('game');

const nick = () => state.nickname || DEFAULT_NICKNAME;

// 대사 속 "기사님"을 "김상덕 기사님"처럼 부른다
function personalize(text) {
  if (typeof text !== 'string' || !text.includes('기사님') || text.includes(`${nick()} 기사님`)) return text;
  return text.replace('기사님', `${nick()} 기사님`);
}

function personalizeContent(content) {
  return {
    ...content,
    lines: content.lines?.map((line) => (typeof line === 'string' ? personalize(line) : { ...line, text: personalize(line.text) })),
  };
}

function openNameScreen() {
  state.screen = 'name';
  nameInput.value = nick();
  nameInput.hidden = false;
  nameInput.focus();
  nameInput.select();
}

function submitName() {
  const name = nameInput.value.trim().slice(0, NICKNAME_MAX);
  state.nickname = name || DEFAULT_NICKNAME;
  nameInput.hidden = true;
  nameInput.blur();
  state.screen = 'intro';
  state.introPage = 0;
}

nameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    submitName();
  }
});

function openScreen(kind) {
  state.screen = kind;
  state.menuIndex = 0;
}

// ----- 안내 -----

// 게임 중 처음 겪는 상황: 화면이 비면 띄운다
function queueTip(id) {
  if (!state.tipsSeen.includes(id) && !state.tipQueue.includes(id)) state.tipQueue.push(id);
}

// 지금 떠 있는 화면 위에 바로 띄운다 (닫으면 원래 화면으로)
function showTip(id) {
  if (state.tipsSeen.includes(id)) return;
  state.tipsSeen.push(id);
  state.screenReturn = state.screen;
  state.tip = id;
  state.screen = 'tip';
}

function openHelp() {
  if (state.screen === 'intro' || state.screen === 'tip') return;
  state.screenReturn = state.screen;
  state.introPage = 0;
  state.screen = 'intro';
}

function closeGuide() {
  state.screen = state.screenReturn;
  state.screenReturn = null;
  state.tip = null;
}

// 화면 아래 배속 버튼 글자를 현재 배속에 맞춘다
function syncSpeedButtons() {
  const speed = state.clock.speed ?? 1;
  for (const button of document.querySelectorAll('.speed-btn')) {
    button.textContent = speed === 1 ? '▶ 1배속' : '▶▶ 2배속';
    button.classList.toggle('fast', speed !== 1);
  }
}

function syncMuteButtons() {
  for (const button of document.querySelectorAll('.mute-btn')) {
    button.textContent = isMuted() ? '🔇 소리 끔' : '🔊 소리';
  }
}

// Esc: 공구실 보관함·쇼핑·도움말처럼 닫을 수 있는 창을 닫는다
function closeScreen() {
  if (!state.screen) {
    // 열린 창이 없으면 일시정지
    if (!state.transition) openScreen('pause');
    return;
  }
  if (state.screen === 'pause') state.screen = null;
  else if (state.screen === 'storage') state.screen = null;
  else if (state.screen === 'shop') openScreen('offday');
  else if (state.screen === 'intro' || state.screen === 'tip') closeGuide();
  else if (state.screen === 'note') closeNote();
  else if (state.screen === 'diagnose' || state.screen === 'map' || state.screen === 'notebook' || state.screen === 'litter') state.screen = null;
}

// ----- 세대 민원 화면 -----

function diagnoseOptions() {
  return [...diagnosis(state.complaint).options, CLOSE];
}

function chooseDiagnosis(option) {
  const c = state.complaint;
  state.screen = null;
  if (option === CLOSE) return;
  if (!option.correct) {
    c.wrong += 1;
    applyEffect(state.stats, COMPLAINT_SCORE.wrongGuess);
    showMessage('아니었다… 단서를 다시 살펴보자', COLOR.ALERT, 3);
    return;
  }
  c.diagnosed = true;
  showMessage(`원인 확인! 누르고 있으면 ${repairJob(c).label.replace(' 중', '')}`, COLOR.GOOD, 3.5);
}

function chooseTalk(option) {
  const { talk } = state;
  state.talk = null;
  state.screen = null;
  if (option.effect) applyEffect(state.stats, option.effect);
  if (option.minutes) skipFor(state.clock, option.minutes, '주민 응대 중…');
  if (option.reply) showMessage(option.reply, option.effect?.reputation < 0 ? COLOR.ALERT : COLOR.INFO, 3.5);
  if (talk.node === 'done') {
    const exp = finishComplaint(state);
    const c = state.complaint;
    setTimeoutMessage(`민원 처리 완료! 경험치 +${exp} · 현관문으로 나가자`);
    if (c.resident !== 'normal') state.shift.notes.push(`진상 민원 응대: ${unitName(c)} (${RESIDENT_KIND[c.resident]})`);
    // 하루 넘게 방치된 수첩 쪽지: 주민이 "종이 쓰레기" 위치를 알려 준다
    const where = litterWhere(state.story, world, state.clock.day);
    if (where) {
      state.story.drop.hinted = state.clock.day;
      state.litter = (c.resident === 'normal' ? LITTER_HINT.normal : LITTER_HINT.rude)(where);
      openScreen('litter');
    }
  }
}

// ----- 전임자 수첩 -----

const NOTEBOOK_PAGE = 8;

function pickUpDrop() {
  const index = pickUpNote(state.story);
  state.note = `nb:${index}`;
  state.noteReturn = null;
  openScreen('note');
  showMessage(`전임자 수첩 ${state.story.found}/${NOTEBOOK_SIZE} · N 키로 다시 읽기`, COLOR.INFO, 4);
  saveGame(state, world);
}

function openNotebook() {
  if (state.screen === 'notebook') {
    state.screen = null;
    return;
  }
  if (state.screen || state.transition || isSkipping(state.clock)) return;
  if (state.story.found === 0) {
    showMessage('수첩에 끼워 둔 쪽지가 아직 없다. 지하 바닥을 잘 살펴보자');
    return;
  }
  state.work = null;
  openScreen('notebook');
}

function closeNote() {
  if (state.noteReturn === 'notebook') {
    const index = Number(state.note.slice(3));
    openScreen('notebook');
    state.menuIndex = index;
  } else state.screen = null;
  state.noteReturn = null;
}

const RESIDENT_KIND = { demand: '무리한 요구', threat: '협박', chatter: '수다' };

// 대답 문구가 사라진 뒤 띄울 안내
let pendingMessage = null;
function setTimeoutMessage(text) {
  pendingMessage = text;
}

// 지금 화면의 선택지 (없으면 null)
const CLOSE = 'close';
const SHOP_OPTION = { id: 'shop', label: '인터넷 쇼핑', desc: '시간을 쓰지 않음' };

// Esc 일시정지 메뉴
const PAUSE_OPTIONS = ['resume', 'help', 'mute', 'restart'];

function choosePause(id) {
  if (id === 'resume') state.screen = null;
  else if (id === 'help') openHelp();
  else if (id === 'mute') {
    toggleMute();
    syncMuteButtons();
  } else if (id === 'restart' && window.confirm('저장된 진행 상황을 지우고 처음부터 시작할까요?')) restartGame();
}

const INSPECT_OPTIONS = [
  { label: '정상', desc: '이상 없음' },
  { label: '이상', desc: '이상 보고' },
];

function screenOptions() {
  if (state.screen === 'wake') return WAKE_OPTIONS;
  if (state.screen === 'inspect') return INSPECT_OPTIONS;
  if (state.screen === 'offday' && state.offday.slots.length < OFFDAY_SLOTS.length) {
    return [...OFFDAY_ACTIVITIES, SHOP_OPTION];
  }
  if (state.screen === 'storage') return [...STORAGES[state.storage].items, CLOSE];
  if (state.screen === 'shop') return [...SHOP_ITEMS, CLOSE];
  if (state.screen === 'pause') return PAUSE_OPTIONS;
  if (state.screen === 'notebook') return notebookList(state.story);
  if (state.screen === 'diagnose') return diagnoseOptions();
  if (state.screen === 'talk') return talkScene(state.complaint, state.talk).options;
  return null;
}

// E(사용)를 눌렀을 때: 선택지가 있으면 고른 것을 실행하고, 없으면 다음 화면으로
function advanceScreen() {
  const options = screenOptions();
  switch (state.screen) {
    case 'name':
      submitName();
      return;
    case 'intro':
      if (state.introPage < INTRO_PAGES.length - 1) {
        state.introPage += 1;
        return;
      }
      closeGuide();
      break;
    case 'tip':
      closeGuide();
      break;
    case 'note':
      closeNote();
      return;
    case 'notebook':
      state.note = `nb:${state.menuIndex}`;
      state.noteReturn = 'notebook';
      state.screen = 'note';
      return;
    case 'litter':
      state.litter = null;
      state.screen = null;
      return;
    case 'faint':
      wakeFromFaint();
      return;
    case 'ending7':
      wakeFromSeventh();
      return;
    case 'map':
      state.screen = null;
      return;
    case 'pause':
      choosePause(options[state.menuIndex]);
      return;
    case 'call':
      acceptComplaint(state);
      state.screen = null;
      showMessage(`접수! ${state.complaint.bldg}동 엘리베이터로 ${state.complaint.floor}층 ${unitName(state.complaint)}`, COLOR.INFO, 4);
      queueTip('complaint');
      break;
    case 'diagnose':
      chooseDiagnosis(options[state.menuIndex]);
      break;
    case 'talk':
      chooseTalk(options[state.menuIndex]);
      break;
    case 'wake':
      wakeAtHome(options[state.menuIndex]);
      return;
    case 'inspect':
      judgeInspection(state.menuIndex === 0 ? 'normal' : 'abnormal');
      break;
    case 'collapse':
      openScreen(state.stats.reputation <= 0 ? 'fired' : 'report');
      break;
    case 'report':
      state.clock.day += 1; // 퇴근 → 휴무일
      beginOffDay(state.stats);
      state.offday = { slots: [] };
      openScreen('offday');
      showTip('offday');
      break;
    case 'storage': {
      const id = options[state.menuIndex];
      if (id === CLOSE) {
        state.screen = null;
        return;
      }
      state.screenNote = toggleItem(state, id);
      return;
    }
    case 'shop': {
      const item = options[state.menuIndex];
      if (item === CLOSE) {
        openScreen('offday');
        break;
      }
      state.screenNote = buy(state, item.id) ?? `${item.name} 구매 완료`;
      break;
    }
    case 'offday':
      if (options) {
        const activity = options[state.menuIndex];
        if (activity.id === 'shop') {
          state.screenNote = '';
          openScreen('shop');
          return;
        }
        const problem = doActivity(activity.id, state);
        if (problem) {
          state.screenNote = problem;
          return;
        }
        state.screenNote = '';
        state.offday.slots.push(activity.id);
      } else {
        state.clock.day += 1; // 잠자리에 든다 → 다음 근무일 아침
        openScreen('wake');
      }
      break;
    case 'fired':
      restartGame();
      return;
    default:
      return;
  }
  saveGame(state, world);
}

function judgeInspection(verdict) {
  const key = state.inspecting;
  const point = state.inspection.points[key];
  const [mapId, cell] = key.split(':');
  const obj = world.getMap(mapId).objects.get(cell);
  point.judged = verdict;
  state.screen = null;
  state.inspecting = null;

  if (verdict === 'abnormal' && obj.leaking) {
    showMessage('누수 확인! 누르고 있으면 배관을 교체합니다', COLOR.ALERT, 3.5);
  } else {
    showMessage(`${obj.name}: ${verdict === 'normal' ? '정상' : '이상'}으로 기록`);
  }

  const { judged, total } = progressCount(state.inspection);
  if (judged === total) {
    state.inspection.done = true;
    showMessage('검침 완료! 이제 샤워실에서 씻을 수 있습니다', COLOR.GOOD, 3.5);
  }
}

function moveMenu({ move, pick }) {
  const options = screenOptions();
  if (!options) return;
  if (pick !== undefined) {
    if (pick >= options.length) return;
    state.menuIndex = pick;
    advanceScreen();
    return;
  }
  state.menuIndex = (state.menuIndex + move + options.length) % options.length;
}

const soon = (text) => () => showMessage(text, COLOR.INFO, 3);

const schedule = createSchedule([
  { time: '11:50', run: () => !state.shift.meals.includes('lunch') && soon('10분 후 점심시간!')() },
  { time: '17:50', run: () => !state.shift.meals.includes('dinner') && soon('10분 후 저녁시간!')() },
  { time: '18:50', run: soon('10분 후 검침 시작!') },
  { time: '21:50', run: () => state.inspection && !state.inspection.done && soon('10분 후 검침 마감!')() },
  { time: '12:00', run: () => showMessage('점심시간입니다. 구내식당으로!', COLOR.INFO, 3.5) },
  { time: '13:00', run: () => showMessage('점심시간이 끝났습니다') },
  { time: '18:00', run: () => showMessage('저녁시간입니다. 구내식당으로!', COLOR.INFO, 3.5) },
  {
    time: '19:00',
    run: () => {
      showMessage('검침 시간! 지하 1층 열교환기실과 지하 3층 기계·전기실을 점검하세요', COLOR.ALERT, 4);
      queueTip('inspection');
    },
  },
  {
    time: INSPECTION_DEADLINE,
    run: () => {
      if (!state.inspection?.done) showMessage('검침 마감 시간이 지났습니다', COLOR.ALERT, 3.5);
    },
  },
  { time: '22:00', run: () => showMessage('야간 휴게 시간입니다. 휴게실에서 쉴 수 있습니다') },
  { time: PATROL_START, run: beginPatrol },
  { time: PATROL_DEADLINE, run: patrolDeadline },
  { time: '07:30', run: () => showMessage('퇴근 30분 전입니다') },
  { time: '08:00', run: endShift },
]);

// ----- 안내 화면 내용 -----

const COLLAPSE_TEXT = {
  fatigue: { title: '과로로 쓰러짐', cause: '피로가 한계에 달해 쓰러졌다.' },
  hunger: { title: '허기로 쓰러짐', cause: '끼니를 거르다 결국 쓰러졌다.' },
  burnout: { title: '번아웃', cause: '스트레스를 견디지 못하고 근무지를 이탈했다.' },
};

const signed = (n) => (n >= 0 ? `+${n}` : `${n}`);

function screenContent(kind) {
  const { shift, progress, clock, stats } = state;
  const subtitle = formatDate(clock.day);

  if (kind === 'report') {
    const status = promotionStatus(progress);
    let rankLine = `직급: ${RANKS[progress.rank]}`;
    if (shift.promotion) rankLine = `인사발령: ${withDirection(shift.promotion)} 승진!`;
    else if (status) {
      rankLine += ` · 승진 조건 경험치 ${status.exp}/${status.expNeed}, 근속 ${status.months}/${status.monthsNeed}개월`;
    }
    const repStart = Math.round(shift.reputationStart);
    const repNow = Math.round(stats.reputation);
    const insp = shift.inspection;
    const lines = [
      { text: `처리 ${shift.repairs}건 (세대 민원 ${shift.complaints ?? 0}건) · 경험치 +${shift.exp}` },
      { text: rankLine, color: shift.promotion ? '#9a6a00' : undefined, size: shift.promotion ? 8 : 6 },
      {
        text: insp ? `검침: ${insp.total}곳 중 ${insp.correct}곳 정확 판정` : '검침: 기록 없음',
        color: insp && insp.correct < insp.total ? '#a83020' : undefined,
      },
      {
        text: `평판: ${repStart} → ${repNow} (${signed(repNow - repStart)})`,
        color: repNow < repStart ? '#a83020' : undefined,
      },
      {
        text: `피로 ${Math.round(stats.fatigue)} · 포만 ${Math.round(stats.satiety)} · 위생 ${Math.round(stats.hygiene)} · 스트레스 ${Math.round(stats.stress)}`,
      },
      {
        text: shift.pay
          ? `월급날! +${formatWon(shift.pay)} · 잔고 ${formatWon(state.money)}`
          : `잔고 ${formatWon(state.money)} (월급은 매달 3번째 근무 후)`,
        color: shift.pay ? '#2a7a2a' : '#5a5648',
      },
    ];
    if (shift.neglected > 0) {
      lines.push({ text: `고장 방치 ${shift.neglected}회 (평판 감점)`, color: '#a83020' });
    }
    for (const note of shift.notes) lines.push({ text: note, color: '#a83020' });
    return { title: `업무일지 · ${nick()}`, subtitle, lines: lines.slice(0, 8), action: '퇴근하기' };
  }

  if (kind === 'collapse') {
    const text = COLLAPSE_TEXT[shift.ending];
    const penalty = shift.ending === 'burnout' ? EFFECTS.burnout : EFFECTS.collapse;
    return {
      title: text.title,
      subtitle,
      lines: [
        { text: text.cause },
        { text: '오늘 근무는 여기까지다.' },
        { text: `평판 ${penalty.reputation}`, color: '#a83020' },
      ],
      action: '업무일지 보기',
    };
  }

  if (kind === 'fired') {
    return {
      title: '해고',
      subtitle,
      lines: [
        { text: '평판이 바닥나 해고되었다.' },
        { text: `최종 직급: ${RANKS[progress.rank]}` },
        { text: `총 처리 건수: ${progress.repairs}건` },
      ],
      action: '처음부터 다시',
    };
  }

  const statLine = {
    text: `피로 ${Math.round(stats.fatigue)} · 포만 ${Math.round(stats.satiety)} · 위생 ${Math.round(stats.hygiene)} · 스트레스 ${Math.round(stats.stress)}`,
    color: '#5a5648',
  };

  if (kind === 'intro') {
    const page = INTRO_PAGES[state.introPage];
    const last = state.introPage === INTRO_PAGES.length - 1;
    return {
      title: page.title,
      subtitle: `도움말 ${state.introPage + 1}/${INTRO_PAGES.length}`,
      lines: page.lines.map((text) => ({ text, size: 7 })),
      action: last ? (state.screenReturn === 'wake' ? '시작하기' : '닫기') : '다음',
    };
  }

  if (kind === 'tip') {
    const tip = TIPS[state.tip];
    return {
      title: tip.title,
      subtitle: '처음 안내 · H키로 도움말을 다시 볼 수 있다',
      lines: tip.lines.map((text) => ({ text, size: 7 })),
      action: '확인',
    };
  }

  if (kind === 'note') {
    if (state.note === 'rules') {
      return {
        title: sheetTitle(state.story),
        subtitle: '사무실 벽에 붙은 종이',
        lines: ruleLines(state.story).map(({ text, hand }) => ({ text, size: 6, color: hand ? '#a02018' : undefined })),
        action: '닫기',
        closable: true,
      };
    }
    const page = notebookPage(state.story, Number(state.note.slice(3)), nick());
    return {
      title: page.title,
      subtitle: page.sub,
      lines: page.lines.map((text) => ({ text, size: 8, color: page.color })),
      action: state.noteReturn === 'notebook' ? '수첩으로' : '수첩에 끼운다',
      closable: true,
    };
  }

  if (kind === 'notebook') {
    // 한 쪽에 8줄씩 (고른 줄이 있는 쪽)
    const all = notebookList(state.story);
    const start = Math.floor(state.menuIndex / NOTEBOOK_PAGE) * NOTEBOOK_PAGE;
    const list = all.slice(start, start + NOTEBOOK_PAGE);
    return {
      title: '전임자 수첩',
      subtitle: state.story.ending === 'seventh' ? '수첩이 비어 있다' : `찢어진 쪽지 ${state.story.found}/${NOTEBOOK_SIZE} · 앞장에 "정"이라고 적혀 있다`,
      lines: [],
      options: list,
      optionStart: start,
      selected: state.menuIndex - start,
      closable: true,
    };
  }

  if (kind === 'litter') {
    const c = state.complaint;
    return {
      title: c ? `${unitName(c)} 주민` : '주민',
      subtitle: '현관을 나서려는데',
      lines: (state.litter ?? []).map((text) => ({ text: `"${text}"`, size: 7 })),
      action: '알겠습니다',
    };
  }

  if (kind === 'call') {
    const c = state.complaint;
    return {
      title: hasItem(state, 'radio') && state.mapId !== 'office' ? '무전 · 민원 접수' : '민원 전화',
      subtitle: hasItem(state, 'radio') && state.mapId !== 'office' ? `치지직… 사무실에서 돌려 준 전화 · ${formatTime(clock.minutes)}` : `따르릉… · ${formatTime(clock.minutes)}`,
      lines: [
        { text: `"여보세요, ${nick()} 기사님이죠? ${unitName(c)}인데요."`, size: 7 },
        { text: `"${c.symptom}"`, size: 7 },
        { text: `${KIND_LABEL[c.kind]} · ${c.bldg}동 엘리베이터로 ${c.floor}층`, color: '#5a5648' },
        { text: c.kind === 'heating' ? '난방: 주방 싱크대 아래 분배기를 본다' : '수압: 현관 계량기함 감압밸브를 본다', color: '#5a5648' },
      ],
      action: '민원 접수',
    };
  }

  if (kind === 'diagnose') {
    const d = diagnosis(state.complaint);
    return {
      title: d.title,
      subtitle: `${unitName(state.complaint)} · 원인을 골라 보자`,
      lines: d.lines.map((text, i) => ({ text, size: 6, color: i === 0 ? undefined : '#3a4a5a' })),
      options: [...d.options.map((o) => ({ label: o.label })), { label: '닫기' }],
      selected: state.menuIndex,
      closable: true,
    };
  }

  if (kind === 'talk') {
    const c = state.complaint;
    const scene = talkScene(c, state.talk);
    const mood = { normal: '', demand: '팔짱을 끼고 있다', threat: '언성이 높다', chatter: '말이 많다' }[c.resident];
    return {
      title: `${unitName(c)} ${RESIDENTS[c.resident].label}`,
      subtitle: mood || formatTime(clock.minutes),
      lines: scene.lines.map((text) => ({ text: `"${text}"`, size: 7 })),
      options: scene.options.map((o) => ({ label: o.label, desc: o.desc ?? '' })),
      selected: state.menuIndex,
    };
  }

  if (kind === 'name') {
    return {
      title: '시설기사 이름',
      subtitle: '관리사무소 근무표에 적을 이름 (최대 8글자)',
      lines: [{ text: '주민과 무전이 이 이름으로 부른다.', color: '#5a5648' }],
      action: 'Enter로 시작',
    };
  }

  if (kind === 'pause') {
    return {
      title: '일시정지',
      subtitle: `${formatDate(clock.day)} · ${formatTime(clock.minutes)} · 시간이 멈춰 있다`,
      lines: [],
      options: [
        { label: '계속하기', desc: 'Esc' },
        { label: '도움말', desc: '조작·규칙' },
        { label: isMuted() ? '소리 켜기' : '소리 끄기', desc: 'M' },
        { label: '처음부터', desc: '저장을 지운다' },
      ],
      selected: state.menuIndex,
      closable: true,
    };
  }

  if (kind === 'ending7') {
    return {
      title: SEVENTH_ENDING.title,
      subtitle,
      lines: SEVENTH_ENDING.lines.map((text) => ({ text, size: 8, color: '#3a3040' })),
      action: '…',
    };
  }

  if (kind === 'faint') {
    return {
      title: '기절',
      subtitle,
      lines: [
        { text: '규칙을 너무 많이 어겼다.' },
        { text: '숨이 막히고, 눈앞이 까맣게 꺼졌다.' },
        { text: `평판 ${FAINT_EFFECT.reputation} · 스트레스 +${FAINT_EFFECT.stress}`, color: '#8a3a12' },
      ],
      action: '정신을 차린다',
    };
  }

  if (kind === 'storage') {
    const storage = STORAGES[state.storage];
    return {
      title: storage.name,
      subtitle: `아이템 슬롯 ${state.bag.items.length}/${capacity(state)}${state.screenNote ? ` · ${state.screenNote}` : ''}`,
      lines: [],
      options: [
        ...storage.items.map((id) => ({
          label: ITEMS[id].name,
          desc: hasItem(state, id) ? '챙김 ✓ (다시 누르면 돌려놓기)' : ITEMS[id].kind === 'part' ? '부품' : '',
        })),
        { label: '닫기' },
      ],
      selected: state.menuIndex,
      closable: true,
    };
  }

  if (kind === 'shop') {
    return {
      title: '인터넷 쇼핑',
      subtitle: `잔고 ${formatWon(state.money)}${state.screenNote ? ` · ${state.screenNote}` : ''}`,
      lines: [],
      options: [
        ...SHOP_ITEMS.map((item) => ({
          label: `${item.name} ${formatWon(item.price)}`,
          desc: owns(state, item.id) ? '보유 ✓' : item.desc,
        })),
        { label: '돌아가기' },
      ],
      selected: state.menuIndex,
      closable: true,
    };
  }

  if (kind === 'inspect') {
    const [mapId, cell] = state.inspecting.split(':');
    const obj = world.getMap(mapId).objects.get(cell);
    const point = state.inspection.points[state.inspecting];
    return {
      title: obj.name,
      subtitle: `검침 · ${formatTime(clock.minutes)}`,
      lines: inspectionLines(obj, point).map((line) =>
        typeof line === 'string' ? { text: line, size: 7 } : { text: line.text, size: 6, color: '#6a5a30' }
      ),
      options: INSPECT_OPTIONS,
      selected: state.menuIndex,
    };
  }

  if (kind === 'wake') {
    return {
      title: '기상',
      subtitle,
      lines: [
        { text: '몇 시에 일어날까? (08:00까지 출근)' },
        { text: '씻기 15분 · 아침 20분 · 출근 30분', color: '#5a5648' },
      ],
      options: WAKE_OPTIONS.map((o) => ({ label: `${o.time} 기상`, desc: `피로 +${o.fatigue} · ${o.desc}` })),
      selected: state.menuIndex,
    };
  }

  // 휴무일
  const { slots } = state.offday;
  const labelOf = (id) => OFFDAY_ACTIVITIES.find((a) => a.id === id).label;
  const plan = OFFDAY_SLOTS.map((name, i) => `${name} ${slots[i] ? labelOf(slots[i]) : '…'}`).join(' · ');
  const lifeLine = {
    text: `공부 ${Math.round(state.life.study)}% · 체력 ${state.life.fitness} · 잔고 ${formatWon(state.money)}`,
    color: '#5a5648',
  };
  if (slots.length < OFFDAY_SLOTS.length) {
    return {
      title: '휴무일',
      subtitle: `${subtitle} · ${state.screenNote || `${OFFDAY_SLOTS[slots.length]}에는 뭘 할까?`}`,
      lines: [{ text: plan }, statLine, lifeLine],
      options: [...OFFDAY_ACTIVITIES, SHOP_OPTION].map((a) => ({ label: a.label, desc: a.desc })),
      selected: state.menuIndex,
    };
  }
  return {
    title: '휴무일',
    subtitle,
    lines: [{ text: plan }, statLine, lifeLine, { text: '내일은 근무일이다.' }],
    action: '잠자리에 들기',
  };
}

// ----- 입력 -----

const input = setupInput({
  onMenu(e) {
    if (state.screen === 'map') {
      const n = SITE_FLOORS.length;
      if (e.pick !== undefined) state.mapFloor = e.pick < n ? e.pick : state.mapFloor;
      else state.mapFloor = (state.mapFloor + e.move + n) % n;
      return;
    }
    if (state.screen) moveMenu(e);
    else if (e.pick !== undefined) selectSlot(state, e.pick);
  },
  onHelp: openHelp,
  onPause: closeScreen,
  onNotebook: openNotebook,
  onMap() {
    if (state.screen === 'map') {
      state.screen = null;
      return;
    }
    if (state.screen || state.transition || isSkipping(state.clock)) return;
    state.mapFloor = floorOf(state.mapId);
    state.work = null;
    state.screen = 'map';
  },
  onBike() {
    if (state.screen) return;
    if (state.riding) {
      state.riding = false;
      showMessage('자전거에서 내렸다');
    } else if (!isRideMap(state.mapId)) {
      showMessage('자전거는 지하 주차장에서만 탈 수 있다');
    } else if (state.patrol?.event?.type === 'blackout') {
      showMessage('…움직이면 안 된다', COLOR.ALERT);
    } else {
      state.riding = true;
      showMessage('자전거를 탔다! (B 내리기)');
    }
  },
  onBack: closeScreen,
  onMute() {
    toggleMute();
    syncMuteButtons();
    showMessage(isMuted() ? '소리 끔' : '소리 켬');
  },
  onSpeed() {
    const speed = toggleSpeed(state.clock);
    syncSpeedButtons();
    showMessage(speed === 1 ? '1배속: 평소 속도' : '2배속: 시간이 두 배로 흐른다');
  },
  onWheel(delta) {
    if (!state.screen) cycleSlot(state, delta);
  },
  onTap(x, y) {
    if (state.screen) return;
    const index = slotRects(capacity(state)).findIndex(
      (r) => x >= r.x - 1 && x < r.x + r.w + 1 && y >= r.y - 1 && y < r.y + r.h + 1
    );
    if (index >= 0) selectSlot(state, index);
  },
  onInteract() {
    if (state.screen) {
      advanceScreen();
      return;
    }
    if (state.transition || state.work || isSkipping(state.clock)) return;
    if (patrolPrompt(state)) {
      showMessage('"네?" …대답해 버렸다', COLOR.ALERT, 2.5);
      // 이름을 부르는 여자: 대답하면 얼굴이 화면 가득
      if (state.story.found >= 7) scare(state, patrolApi, 'face');
      handleViolation('call');
      return;
    }
    if (dropNear(state.story, state.mapId, state.player, PICKUP_RANGE)) {
      pickUpDrop();
      return;
    }
    interact(findTarget(currentMap(), state.player), game);
  },
});

// ----- 플레이어 이동 -----

function isBlocked(map, x, y) {
  const r = PLAYER_RADIUS;
  return (
    !map.isWalkable(Math.floor(x - r), Math.floor(y - r)) ||
    !map.isWalkable(Math.floor(x + r), Math.floor(y - r)) ||
    !map.isWalkable(Math.floor(x - r), Math.floor(y + r)) ||
    !map.isWalkable(Math.floor(x + r), Math.floor(y + r))
  );
}

function updatePlayer(dt) {
  const { player } = state;
  const map = currentMap();

  const turn = Number(input.right) - Number(input.left);
  player.angle += turn * TURN_SPEED * (state.riding ? BIKE_TURN : 1) * dt;

  const move = Number(input.forward) - Number(input.back);
  if (move === 0) return;

  const speed = state.riding ? (move > 0 ? BIKE_SPEED : MOVE_SPEED * 0.5) : MOVE_SPEED;
  const stepX = Math.cos(player.angle) * move * speed * dt;
  const stepY = Math.sin(player.angle) * move * speed * dt;
  const startX = player.x;
  const startY = player.y;

  // 축별로 따로 검사해서 벽을 따라 미끄러지게 한다
  if (!isBlocked(map, player.x + stepX, player.y)) player.x += stepX;
  if (!isBlocked(map, player.x, player.y + stepY)) player.y += stepY;

  // 실제로 움직인 거리만 피로도에 반영한다 (벽에 비비는 동안은 오르지 않음)
  const moved = Math.hypot(player.x - startX, player.y - startY);
  player.walked += moved;
  addWalkFatigue(state.stats, moved * (state.riding ? BIKE_FATIGUE : owns(state, 'boots') ? 0.5 : 1));
}

// ----- 고장 -----

function updateFaults(minutes) {
  const now = absoluteMinutes(state.clock);

  const alert = (text) => {
    if (state.clock.skip?.resting) {
      cancelSkip(state.clock);
      showMessage(`${text} 휴식을 중단합니다`, COLOR.ALERT, 3);
    } else {
      showMessage(text, COLOR.ALERT, 3);
    }
  };

  // 일감이 남아 있으면 다음 일감은 기다린다. 다 끝내면 그때부터 다음 일감까지 센다
  if (hasJob()) {
    jobOpen = true;
  } else if (jobOpen) {
    // 방금 일감을 끝냈다: 다음 일감까지 간격을 이때 한 번만 뽑는다
    jobOpen = false;
    state.nextJobTimer = nextJobDelay();
  } else {
    state.nextJobTimer -= minutes;
    if (state.nextJobTimer <= 0) spawnJob(now, alert);
  }

  // 오래 방치된 고장은 평판을 깎는다
  for (const panel of world.faults()) {
    if (now - panel.lastPenalty >= NEGLECT_MINUTES) {
      panel.lastPenalty += NEGLECT_MINUTES;
      applyEffect(state.stats, EFFECTS.faultNeglected);
      state.shift.neglected += 1;
      showMessage('방치된 고장 때문에 평판이 떨어졌습니다', COLOR.ALERT);
    }
  }
}

function spawnJob(now, alert) {
  const kinds = Object.entries(JOB_WEIGHTS).filter(([kind]) => kind !== 'complaint' || canCall(state));
  let roll = Math.random() * kinds.reduce((sum, [, w]) => sum + w, 0);
  const [kind] = kinds.find(([, w]) => (roll -= w) < 0) ?? kinds[0];
  if (kind === 'complaint') {
    ringComplaint(state, now);
    alert(hasItem(state, 'radio') ? '무전: 민원 전화가 들어왔습니다' : '사무실 민원 전화가 울린다!');
  } else if (kind === 'leak') {
    const leak = world.spawnLeak(now);
    if (leak) alert(`${world.mapNameOf(leak)} 배관 누수 발생!`);
  } else {
    const panel = world.spawnFault(state.lastRepaired, now);
    if (panel) alert(`${world.mapNameOf(panel)} 분전반 누전 발생!`);
  }
}

// ----- 작업 -----

function updateCurrentWork(dt, target) {
  const result = updateWork(state, dt, { holding: input.use, target });
  if (result === 'failed') {
    applyEffect(state.stats, EFFECTS.repairFailed);
    showMessage('작업 실패! 컨디션이 좋지 않다. 다시 시도하세요', COLOR.ALERT, 3);
  } else if (result === 'cancelled') {
    showMessage('작업 중단');
  }
}

// 민원이 게임에 알릴 때 쓰는 창구
const complaintApi = {
  alert(text) {
    if (state.clock.skip?.resting) cancelSkip(state.clock);
    showMessage(text, COLOR.ALERT, 3.5);
  },
  note: (text) => state.shift.notes.push(text),
};

// 순찰 이벤트가 게임을 들여다볼 때 쓰는 창구
const patrolApi = {
  get map() {
    return currentMap();
  },
  // 정면으로 obj를 range칸 안에서 보고 있는지
  lookingAt(obj, range) {
    const { player } = state;
    const hit = currentMap().castRay(player.x, player.y, Math.cos(player.angle), Math.sin(player.angle));
    return hit.cellX === obj.x && hit.cellY === obj.y && hit.dist < range && obj.mapId === state.mapId;
  },
  message: (text, alarm) => showMessage(text, alarm ? COLOR.ALERT : COLOR.INFO, 3),
  violate: (rule) => handleViolation(rule),
  tags: () => allTags(world),
  sfx: (name) => playSfx(name),
};

// 바닥에 떨어진 수첩 쪽지
function dropSprites() {
  const d = state.story.drop;
  return d && d.mapId === state.mapId ? [{ x: d.x, y: d.y, texture: 'paper' }] : [];
}

// 민원 세대의 주민
function residentSprites() {
  const c = state.complaint;
  if (!c || state.mapId !== c.mapId) return [];
  const spot = currentMap().resident;
  if (!spot) return [];
  return [{ ...spot, texture: c.resident === 'threat' ? 'residentAngry' : 'resident' }];
}

// 렌더러에 넘길 분위기: 순찰 중 어둠, 손전등, 정전, 검은 형체
function worldMood() {
  const patrol = state.patrol;
  const here = patrol?.active && isPatrolMap(state.mapId);
  return {
    patrol: here,
    flashlight: heldItem(state) === 'flashlight' || owns(state, 'headlamp'),
    blackout: here && patrol.event?.type === 'blackout',
    sprites: [
      ...(here && patrol.figure ? [{ ...patrol.figure, texture: patrol.figure.texture ?? 'figure' }] : residentSprites()),
      ...dropSprites(),
    ],
    // 열린 엘리베이터 안의 B4 인부
    liftGhost: here && patrol.event?.type === 'elevator' && patrol.event.worker ? (patrol.event.look > 0.5 ? 'look' : 'still') : null,
    tagStatus: (obj) => tagStatus(state, obj),
    phoneRinging: state.complaint?.status === 'ringing',
  };
}

// ----- 게임 루프 -----

function update(dt) {
  const { effects, clock } = state;

  state.time += dt;
  // 깜짝 연출은 화면이 떠 있어도(기절 등) 끝까지 흘러간다
  const scareNow = state.patrol?.scare;
  if (scareNow && (scareNow.timer -= dt) <= 0) state.patrol.scare = null;
  if (state.screen) return; // 안내 화면이 떠 있는 동안은 멈춘다

  const resting = clock.skip?.resting ?? false;
  const prevMinutes = clock.minutes;
  advanceClock(clock, dt);
  const elapsed = clock.minutes - prevMinutes;
  tickStats(state.stats, elapsed, { resting, fatigueMultiplier: fatigueMultiplier(state.life) });
  schedule.tick(prevMinutes, clock.minutes);
  if (state.screen) return; // 방금 퇴근했다

  effects.messageTimer = Math.max(0, effects.messageTimer - dt);
  effects.okTimer = Math.max(0, effects.okTimer - dt);
  effects.smileTimer = Math.max(0, effects.smileTimer - dt);
  effects.promotionTimer = Math.max(0, effects.promotionTimer - dt);

  updateTransition(state, dt, switchMap);
  if (!state.transition && !isSkipping(clock)) updatePlayer(dt);

  const target = findTarget(currentMap(), state.player);
  updateCurrentWork(dt, target);
  if (state.phase === 'work') {
    updateFaults(elapsed);
    updateComplaints(state, elapsed, complaintApi);
  }
  // 무전기를 챙겼으면 민원 전화를 그 자리에서 받는다
  if (state.complaint?.status === 'ringing' && hasItem(state, 'radio') && !state.transition && !state.work && !isSkipping(clock)) {
    openScreen('call');
    return;
  }
  if (!state.transition && !isSkipping(clock) && chatterDue(state, dt) && startTalk(state, 'chatter')) {
    if (state.work) showMessage('작업이 끊겼다');
    state.work = null;
    openScreen('talk');
    return;
  }
  if (pendingMessage && effects.messageTimer <= 0) {
    showMessage(pendingMessage, COLOR.GOOD, 3.5);
    pendingMessage = null;
  }
  if (state.phase === 'work' && !state.transition) {
    updatePatrol(state, dt, patrolApi);
    if (state.screen) return; // 기절
  }

  // 집에서 너무 늑장 부리면 허겁지겁 뛰쳐나간다
  if (state.phase === 'home' && clock.minutes >= FORCE_COMMUTE_AT && !isSkipping(clock)) {
    commute();
  }

  const broken = breakdown(state.stats);
  if (broken) {
    collapse(broken);
    return;
  }
  if (state.stats.reputation <= 0) {
    fire();
    return;
  }

  state.prompt =
    patrolPrompt(state) ??
    (dropNear(state.story, state.mapId, state.player, PICKUP_RANGE) ? '[E] 바닥에 떨어진 종이 줍기' : promptFor(target, state));
  state.objective = currentObjective(state, world);

  // 기다리던 안내가 있으면 화면이 조용할 때 띄운다
  if (state.tipQueue.length > 0 && !state.transition && !state.work && !isSkipping(clock)) {
    showTip(state.tipQueue.shift());
    return;
  }

  state.autosaveTimer -= dt;
  if (state.autosaveTimer <= 0) {
    state.autosaveTimer = AUTOSAVE_SECONDS;
    saveGame(state, world);
  }
}

function draw() {
  const map = currentMap();
  renderer.drawWorld(map, state.player, state.time, worldMood());
  drawHudGraphics(viewCtx, state, map);
  // 깜짝 연출: 얼굴은 화면 위에 그리고, 흔들림은 게임 화면 전체를 흔든다
  const scareNow = state.patrol?.scare;
  if (scareNow?.kind === 'face') drawScare(viewCtx, scareNow, state.time);
  gameEl.style.transform = scareNow ? `translate(${(Math.random() - 0.5) * 14}px, ${(Math.random() - 0.5) * 10}px)` : '';
  if (state.screen === 'map') {
    drawSiteMap(viewCtx, world, state, state.mapFloor, state.time);
    textLayer.clear();
    drawSiteMapText(textLayer, world, state, state.mapFloor);
  } else if (state.screen) {
    const content = personalizeContent(screenContent(state.screen));
    drawScreenGraphics(viewCtx, content);
    textLayer.clear();
    drawScreenText(textLayer, content);
  } else if (scareNow?.kind === 'face') {
    textLayer.clear(); // 얼굴이 화면을 가득 채우는 동안은 글자도 지운다
  } else {
    drawHudText(textLayer, state, map);
  }
}

let lastFrame = performance.now();

function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, MAX_FRAME_SECONDS);
  lastFrame = now;
  update(dt);
  updateAudio(state, world, dt);
  draw();
  requestAnimationFrame(frame);
}

// ----- 저장 -----

let resetting = false;

// 탭을 닫거나 다른 앱으로 넘어갈 때 저장한다
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && !resetting) saveGame(state, world);
});
window.addEventListener('pagehide', () => {
  if (!resetting) saveGame(state, world);
});

document.getElementById('reset-btn').addEventListener('click', (e) => {
  e.currentTarget.blur(); // 포커스가 남으면 Space(상호작용)가 버튼을 다시 누른다
  if (!window.confirm('저장된 진행 상황을 지우고 처음부터 시작할까요?')) return;
  restartGame();
});

// ----- 시작 -----

if (loadGame(state, world)) {
  applyInspectionToWorld(state.inspection, world);
  // 세대 안에서 저장했다면 세대 이름·현관문을 다시 달고, 민원이 없으면 사무실로
  if (state.complaint?.from) prepareUnit(world, state.complaint);
  else if (isUnitMap(state.mapId)) {
    state.mapId = 'office';
    Object.assign(state.player, world.getMap('office').spawn);
  }
  if (state.screen === 'map' || state.screen === 'pause') state.screen = null;
  if (!state.screen) showMessage('이어서 진행합니다', COLOR.INFO, 3);
} else {
  // 새 게임: 이름을 정하고, 첫 근무일 아침 기상 시각을 고르는 화면부터 시작한다
  for (let i = 0; i < INITIAL_FAULTS; i++) world.spawnFault();
  openNameScreen();
}

syncSpeedButtons();

// 개발용: 주소에 ?debug를 붙이면 콘솔에서 상태를 보고 프레임을 직접 돌릴 수 있다
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__game = {
    state,
    world,
    input,
    interact: () => interact(findTarget(currentMap(), state.player), game),
    advanceScreen,
    skipUntil: (time) => skipUntil(state.clock, time),
    step(seconds, dt = 1 / 60) {
      for (let t = 0; t < seconds; t += dt) update(dt);
      draw();
    },
  };
}

document.fonts.load(`11px "${HUD_FONT}"`, '처리');
requestAnimationFrame(frame);
