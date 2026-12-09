// 상호작용 오브젝트(분전반, 문, 배식대 …)의 종류별 동작.
// 새 오브젝트 종류를 추가할 때는 HANDLERS에 prompt와 interact만 더하면 된다.
//
// game은 main.js가 넘겨주는 창구다:
//   state, world, showMessage(), goTo(), startWork(), onRepaired(), commute(), openInspection(), openStorage()
// prompt(obj, state)는 바라볼 때 띄울 안내, interact(obj, game)는 E를 눌렀을 때 동작이다.

import { PANEL_STATE } from '../world/world.js';
import { isFloorTile } from '../world/tiles.js';
import { tagStatus } from './patrol.js';
import { activeHere, repairJob, unitName } from './complaints.js';
import { completeRepair } from './progress.js';
import { applyEffect, EFFECTS } from './stats.js';
import { isBetween, skipFor, skipUntil } from '../core/clock.js';
import {
  MORNING_EFFECTS,
  WASH_MINUTES,
  BREAKFAST_MINUTES,
  SNOOZE_MINUTES,
  COMMUTE_MINUTES,
} from './life.js';
import { INSPECTION_START, PIPE_REPLACE_SECONDS } from './inspection.js';
import { checkTask, consumeTask } from './inventory.js';
import { STORAGES } from '../../data/items.js';
import { withDirection } from '../core/korean.js';

// 작업에 필요한 아이템이 없으면 안내하고 false
function ready(game, taskId) {
  const problem = checkTask(game.state, taskId);
  if (problem) game.showMessage(problem, COLOR.ALERT, 3);
  return !problem;
}
import { COLOR } from '../render/hud.js';

const PATROL_WAKE = '23:50'; // 휴식 중 자정 순찰 전에 깨는 시각

const INTERACT_RANGE = 1.8; // 칸
const OK_SECONDS = 1.2;
const SMILE_SECONDS = 1.5;

const COMPLAINT_REPAIR_SECONDS = 3.5; // 세대 설비 수리
const REPAIR_SECONDS = 2.5; // 누전 수리에 E를 누르고 있어야 하는 시간 (정상 컨디션 기준)
const MEAL_MINUTES = 20;
const SHOWER_MINUTES = 15;
const REST_FROM = '22:00'; // 야간 휴게 시간
const REST_UNTIL = '06:00';

// 터치 기기에는 E키가 없으므로 안내 문구에서 뺀다
const KEY_HINT = window.matchMedia('(pointer: coarse)').matches ? '' : '[E] ';

const atHome = (state) => state.phase === 'home';
const pointKey = (obj, state) => `${state.mapId}:${obj.x},${obj.y}`;
const inspectionOpen = (state) => isBetween(state.clock, INSPECTION_START, '08:00');

// 검침 지점(감시반·열량계·발전기·비트 배관)의 공통 동작
const inspectionPoint = {
  prompt(obj, state) {
    const point = state.inspection?.points[pointKey(obj, state)];
    if (obj.leaking && point?.judged === 'abnormal') return `${KEY_HINT}누르고 있으면 배관 교체`;
    if (point?.judged) return `${obj.name} · 점검 완료`;
    return `${KEY_HINT}${obj.name} 점검`;
  },

  interact(obj, game) {
    const { state } = game;
    const key = pointKey(obj, state);
    const point = state.inspection?.points[key];
    if (!point) return;
    if (obj.leaking && point.judged === 'abnormal') {
      if (!ready(game, 'pipeReplace')) return;
      game.startWork({
        target: obj,
        seconds: PIPE_REPLACE_SECONDS,
        label: '누수 배관 교체 중',
        onComplete: () => {
          consumeTask(state, 'pipeReplace');
          point.fixed = true;
          obj.leaking = false;
          applyEffect(state.stats, EFFECTS.repair);
          game.showMessage('배관 교체 완료. 누수가 멈췄다', COLOR.GOOD);
        },
      });
      return;
    }
    if (point.judged) {
      game.showMessage('이미 점검했다');
      return;
    }
    if (!inspectionOpen(state)) {
      game.showMessage(`검침은 ${INSPECTION_START}부터입니다`);
      return;
    }
    if (obj.type === 'pit' && checkTask(state, 'pitCheck')) {
      game.showMessage('비트 안이 어두워 보이지 않는다. 손전등이 필요하다', COLOR.ALERT, 3);
      return;
    }
    game.openInspection(key);
  },
};

// 세대 설비(난방 분배기·감압밸브): 먼저 살펴서 원인을 고르고, 맞히면 누르고 있어 고친다
function complaintPoint(kind, normalText) {
  const mine = (state) => {
    const c = activeHere(state);
    return c && c.kind === kind && !c.fixed ? c : null;
  };
  return {
    prompt(obj, state) {
      const c = mine(state);
      if (!c) return normalText;
      if (c.diagnosed) return `${KEY_HINT}누르고 있으면 ${repairJob(c).label.replace(' 중', '')}`;
      return `${KEY_HINT}${obj.name} 살펴보기`;
    },
    interact(obj, game) {
      const c = mine(game.state);
      if (!c) {
        game.showMessage(normalText);
        return;
      }
      if (!c.diagnosed) {
        game.openDiagnose();
        return;
      }
      const job = repairJob(c);
      if (!ready(game, job.task)) return;
      game.startWork({
        target: obj,
        seconds: COMPLAINT_REPAIR_SECONDS,
        label: job.label,
        onComplete: () => {
          consumeTask(game.state, job.task);
          game.showMessage(job.done, COLOR.GOOD, 3);
          game.onComplaintFixed();
        },
      });
    },
  };
}

function currentMeal(clock) {
  if (isBetween(clock, '12:00', '13:00')) return 'lunch';
  if (isBetween(clock, '18:00', '19:00')) return 'dinner';
  return null;
}

function finishRepair(panel, game) {
  const { state } = game;
  const { effects } = state;
  const faultType = panel.faultType;
  completeRepair(state.progress, faultType);
  panel.state = PANEL_STATE.FIXED;
  panel.faultType = null;
  state.lastRepaired = panel;

  effects.okTimer = OK_SECONDS;
  effects.smileTimer = SMILE_SECONDS;
  game.showMessage('누전 수리 완료', COLOR.GOOD);

  game.onRepaired(panel, faultType);
}

const HANDLERS = {
  panel: {
    prompt: (panel) =>
      panel.state === PANEL_STATE.FAULT ? `${KEY_HINT}누르고 있으면 누전 수리` : null,

    interact(panel, game) {
      if (panel.state !== PANEL_STATE.FAULT) {
        game.showMessage('이상 없음');
        return;
      }
      if (!ready(game, 'short')) return;
      game.startWork({
        target: panel,
        seconds: REPAIR_SECONDS,
        label: '누전 수리 중',
        onComplete: () => finishRepair(panel, game),
      });
    },
  },

  door: {
    prompt(door) {
      if (door.commute) return `${KEY_HINT}출근하기 → 사무실 (${COMMUTE_MINUTES}분)`;
      if (door.lift) return `${KEY_HINT}${door.label} 타기`;
      if (door.to && door.label) return `${KEY_HINT}${door.label} → ${withDirection(door.toName)} 이동`;
      if (door.to) return `${KEY_HINT}${withDirection(door.toName)} 이동`;
      return `${door.label || '문'} · 잠김`;
    },

    interact(door, game) {
      if (door.commute) {
        game.commute();
        return;
      }
      if (door.lift) {
        game.rideLift(door);
        return;
      }
      if (!door.to) {
        game.showMessage(door.locked || '잠겨 있습니다');
        return;
      }
      game.goTo(door.to, door.spawn);
    },
  },

  counter: {
    prompt: () => `${KEY_HINT}식사하기`,

    interact(_counter, game) {
      const { state } = game;
      const meal = currentMeal(state.clock);
      if (!meal) {
        game.showMessage('배식 시간이 아닙니다 (12:00~13:00, 18:00~19:00)');
        return;
      }
      if (state.shift.meals.includes(meal)) {
        game.showMessage('이번 끼니는 이미 먹었습니다');
        return;
      }
      state.shift.meals.push(meal);
      applyEffect(state.stats, EFFECTS.meal);
      skipFor(state.clock, MEAL_MINUTES, '식사 중…');
      game.showMessage('든든하게 먹었다', COLOR.GOOD);
    },
  },

  shower: {
    prompt: () => `${KEY_HINT}씻기`,

    interact(_shower, game) {
      const { state } = game;
      if (atHome(state)) {
        if (state.morning.washed) {
          game.showMessage('이미 씻었다');
          return;
        }
        state.morning.washed = true;
        applyEffect(state.stats, MORNING_EFFECTS.wash);
        skipFor(state.clock, WASH_MINUTES, '씻는 중…');
        return;
      }
      if (!state.inspection?.done) {
        game.showMessage('검침을 모두 마친 뒤에 씻을 수 있습니다');
        return;
      }
      if (state.shift.showered) {
        game.showMessage('오늘은 이미 씻었습니다');
        return;
      }
      state.shift.showered = true;
      applyEffect(state.stats, EFFECTS.shower);
      skipFor(state.clock, SHOWER_MINUTES, '샤워 중…');
      game.showMessage('개운하다', COLOR.GOOD);
    },
  },

  table: {
    prompt: () => `${KEY_HINT}아침 먹기 (${BREAKFAST_MINUTES}분)`,

    interact(_table, game) {
      const { state } = game;
      if (state.morning.ate) {
        game.showMessage('이미 먹었다');
        return;
      }
      state.morning.ate = true;
      applyEffect(state.stats, MORNING_EFFECTS.breakfast);
      skipFor(state.clock, BREAKFAST_MINUTES, '아침 먹는 중…');
    },
  },

  storage: {
    prompt: (obj) => `${KEY_HINT}${STORAGES[obj.storage].name} 열기`,
    interact: (obj, game) => game.openStorage(obj.storage),
  },

  leak: {
    prompt: () => `${KEY_HINT}누르고 있으면 누수 배관 교체`,

    interact(leak, game) {
      if (!ready(game, 'pipeReplace')) return;
      const { state } = game;
      game.startWork({
        target: leak,
        seconds: PIPE_REPLACE_SECONDS,
        label: '누수 배관 교체 중',
        onComplete: () => {
          consumeTask(state, 'pipeReplace');
          completeRepair(state.progress, 'leak');
          game.world.removeLeak(leak);
          state.effects.okTimer = OK_SECONDS;
          state.effects.smileTimer = SMILE_SECONDS;
          game.showMessage('누수 배관 교체 완료', COLOR.GOOD);
          game.onRepaired(leak, 'leak');
        },
      });
    },
  },

  hmi: inspectionPoint,
  heatmeter: inspectionPoint,
  generator: inspectionPoint,
  pit: inspectionPoint,

  tag: {
    prompt(tag, state) {
      const status = tagStatus(state, tag);
      if (status === 'off') return '순찰 태그 리더기 · 자정 순찰 때 찍는다';
      if (status === 'done') return '순찰 태그 리더기 · 찍음';
      return `${KEY_HINT}태그 찍기`;
    },
    interact(tag, game) {
      game.touchTag(tag);
    },
  },

  note: {
    prompt: (note) => (note.note === 'rules' ? `${KEY_HINT}당직 시 주의사항 읽기` : `${KEY_HINT}쪽지 읽기`),
    interact(note, game) {
      game.openNote(note.note);
    },
  },

  phone: {
    prompt(_phone, state) {
      const c = state.complaint;
      if (c?.status === 'ringing') return `${KEY_HINT}전화 받기 (따르릉!)`;
      if (c?.status === 'accepted') return `민원 전화 · 접수: ${unitName(c)}`;
      return '민원 전화 · 조용하다';
    },
    interact: (_phone, game) => game.answerPhone(),
  },

  manifold: complaintPoint('heating', '난방 분배기 · 모든 방 배관이 따뜻하다'),
  prv: complaintPoint('pressure', '감압밸브 · 2차측 2.5bar 정상'),

  bed: {
    prompt: (_bed, state) =>
      atHome(state)
        ? `${KEY_HINT}${SNOOZE_MINUTES}분 더 자기`
        : `${KEY_HINT}휴식 (${REST_FROM}~${REST_UNTIL})`,

    interact(_bed, game) {
      const { state } = game;
      if (atHome(state)) {
        applyEffect(state.stats, MORNING_EFFECTS.snooze);
        skipFor(state.clock, SNOOZE_MINUTES, '조금만 더…', true);
        return;
      }
      if (!isBetween(state.clock, REST_FROM, REST_UNTIL)) {
        game.showMessage(`야간 휴게 시간(${REST_FROM}~${REST_UNTIL})에만 쉴 수 있습니다`);
        return;
      }
      const patrol = state.patrol;
      if (patrol?.active) {
        game.showMessage('순찰 중에는 쉴 수 없다. 태그 리더기를 마저 찍자');
        return;
      }
      applyEffect(state.stats, EFFECTS.rest);
      // 자정 순찰 전이면 순찰 10분 전에 깬다
      const patrolPending = !patrol?.done && !patrol?.missed && !patrol?.fainted;
      if (patrolPending && isBetween(state.clock, REST_FROM, PATROL_WAKE)) {
        skipUntil(state.clock, PATROL_WAKE, '휴식 중… (자정 순찰 전에 깹니다)', true);
        return;
      }
      skipUntil(state.clock, REST_UNTIL, '휴식 중… (고장이 나면 깨어납니다)', true);
    },
  },
};

// 바라보는 방향, 손 닿는 거리 안의 오브젝트
export function findTarget(map, player) {
  const hit = map.castRay(player.x, player.y, Math.cos(player.angle), Math.sin(player.angle));
  if (isFloorTile(hit.tile) || hit.dist > INTERACT_RANGE) return null;
  const obj = map.objectAt(hit.cellX, hit.cellY);
  return obj?.hidden ? null : obj; // 아직 나타나지 않은 쪽지·리더기는 그냥 기둥이다
}

export function promptFor(obj, state) {
  if (!obj) return null;
  return HANDLERS[obj.type]?.prompt(obj, state) ?? null;
}

export function interact(obj, game) {
  if (!obj) {
    game.showMessage('상호작용할 대상이 없습니다');
    return;
  }
  HANDLERS[obj.type]?.interact(obj, game);
}
