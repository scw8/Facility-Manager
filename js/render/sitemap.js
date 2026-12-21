// 주머니 지도 (Tab): 지하 층 전체를 한 장에 보여 준다.
// 동 위치(엘리베이터), 분전반, 열교환기실·전기실 같은 실 이름, 계단·경사로, 고장·누수, 내 위치.

import { SCREEN_W, SCREEN_H } from './renderer.js';
import { TILE, isFloorTile } from '../world/tiles.js';
import { PANEL_STATE } from '../world/world.js';

export const SITE_FLOORS = [
  { name: '지하 1층', zones: ['b1a', 'b1b'] },
  { name: '지하 2층', zones: ['b2a', 'b2b'] },
  { name: '지하 3층', zones: ['b3a', 'b3b'] },
];

// 지금 있는 곳의 층 (사무실·세대 등 지상은 지하 1층 지도를 연다)
export function floorOf(mapId) {
  const m = /^b(\d)/.exec(mapId);
  return m ? Math.min(Number(m[1]) - 1, SITE_FLOORS.length - 1) : 0;
}

const CELL = 3;
const TOP = 34;
const GAP = 4;
const INSPECT_TILES = new Set([TILE.HMI, TILE.HEATMETER, TILE.GENERATOR, TILE.PIT]);

const COLORS = {
  bg: '#101210',
  floor: '#3b403c',
  pipes: '#6e5f2a',
  panel: '#f0d020',
  fault: '#ff3020',
  lift: '#e8eef4',
  liftJob: '#ff9a30',
  door: '#a8703e',
  ramp: '#e0a030',
  inspect: '#40c8e8',
  leak: '#3aa0ff',
  player: '#ff5ad0',
};

// 층의 구역들을 왼쪽부터 나란히 놓는다. 돌려주는 값: [{ map, x, y }]
function layout(world, floor) {
  const maps = SITE_FLOORS[floor].zones.map((id) => world.getMap(id));
  const width = maps.reduce((sum, m) => sum + m.width * CELL, 0) + GAP * (maps.length - 1);
  let x = Math.round((SCREEN_W - width) / 2);
  return maps.map((map) => {
    const placed = { map, x, y: TOP };
    x += map.width * CELL + GAP;
    return placed;
  });
}

function playerSpot(state, placed) {
  // 지하에 있으면 그 자리, 지상(사무실·세대 등)이면 지하 1층 사무실 계단 앞
  for (const p of placed) {
    if (p.map.id === state.mapId) return { p, x: state.player.x, y: state.player.y, angle: state.player.angle };
  }
  if (/^b/.test(state.mapId)) return null;
  const b1a = placed.find((p) => p.map.id === 'b1a');
  if (!b1a) return null;
  const from = state.complaint?.from;
  if (from && state.mapId === state.complaint.mapId) {
    const p = placed.find((q) => q.map.id === from.mapId);
    if (p) return { p, x: from.spawn.x, y: from.spawn.y };
  }
  return { p: b1a, x: 1.5, y: 4.5 };
}

export function drawSiteMap(ctx, world, state, floor, time) {
  const blink = Math.floor(time * 3) % 2 === 0;
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
  const job = state.complaint && state.complaint.status !== 'done' ? state.complaint.bldg : null;

  for (const { map, x: ox, y: oy } of layout(world, floor)) {
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const tile = map.tileAt(x, y);
        const obj = map.objectAt(x, y);
        let color = null;
        if (isFloorTile(tile)) color = COLORS.floor;
        else if (obj?.type === 'leak' || obj?.leaking) color = blink ? COLORS.leak : COLORS.floor;
        else if (tile === TILE.PANEL) color = obj.state === PANEL_STATE.FAULT ? (blink ? COLORS.fault : '#5a1410') : COLORS.panel;
        else if (tile === TILE.ELEVATOR) color = obj?.lift === job ? (blink ? COLORS.liftJob : COLORS.lift) : COLORS.lift;
        else if (tile === TILE.RAMP) color = COLORS.ramp;
        else if (tile === TILE.DOOR) color = COLORS.door;
        else if (tile === TILE.PIPES) color = COLORS.pipes;
        else if (INSPECT_TILES.has(tile)) color = COLORS.inspect;
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(ox + x * CELL, oy + y * CELL, CELL, CELL);
      }
    }
  }

  const spot = playerSpot(state, layout(world, floor));
  if (spot && blink) {
    const px = spot.p.x + spot.x * CELL;
    const py = spot.p.y + spot.y * CELL;
    ctx.fillStyle = COLORS.player;
    ctx.fillRect(Math.round(px) - 2, Math.round(py) - 2, 5, 5);
    if (spot.angle !== undefined) {
      ctx.fillRect(Math.round(px + Math.cos(spot.angle) * 5), Math.round(py + Math.sin(spot.angle) * 5), 2, 2);
    }
  }

  // 범례 상자
  const legend = [
    [COLORS.panel, 20],
    [COLORS.fault, 74],
    [COLORS.leak, 120],
    [COLORS.inspect, 160],
    [COLORS.lift, 210],
    [COLORS.player, 262],
  ];
  for (const [color, x] of legend) {
    ctx.fillStyle = color;
    ctx.fillRect(x, SCREEN_H - 34, 5, 5);
  }
}

// 지도 위 글자 (동 번호, 실 이름, 계단·경사로, 범례)
export function drawSiteMapText(layer, world, state, floor) {
  const plain = { outline: true };
  layer.text(`단지 지도 · ${SITE_FLOORS[floor].name}`, SCREEN_W / 2, 4, { ...plain, align: 'center', size: 9 });
  const tabs = SITE_FLOORS.map((f, i) => (i === floor ? `[${f.name}]` : f.name)).join('   ');
  layer.text(tabs, SCREEN_W / 2, 18, { ...plain, align: 'center', size: 6, color: '#c8d0c8' });

  const job = state.complaint && state.complaint.status !== 'done' ? state.complaint.bldg : null;
  let panels = 0;
  for (const { map, x: ox, y: oy } of layout(world, floor)) {
    layer.text(map.name.replace(/^지하 \d층 /, ''), ox + 2, oy + map.height * CELL + 2, { ...plain, size: 5, color: '#9aa29a' });
    for (const obj of map.objects.values()) {
      if (obj.type === 'panel') panels += 1;
      if (obj.type !== 'door') continue;
      const cx = ox + obj.x * CELL + 1;
      // 북쪽 벽에 붙은 문은 아래쪽에, 남쪽 벽이면 위쪽에 글자를 쓴다
      const below = obj.y < map.height / 2;
      const ty = oy + obj.y * CELL + (below ? 5 : -9);
      let text = null;
      let color = '#f2f2e6';
      if (obj.lift) {
        text = `${obj.lift}동`;
        if (obj.lift === job) color = '#ffb050';
      } else if (obj.to === 'office') text = '사무실 계단';
      else if (obj.label?.includes('경사로')) text = floorOf(obj.to) > floor ? '경사로↓' : '경사로↑';
      else if (obj.id === 'b2a-b3') text = '계단↓B3';
      else if (obj.id === 'b3a-stair') text = '계단↑B2';
      if (text) layer.text(text, cx, ty, { ...plain, align: 'center', size: 5, color });
    }
    for (const label of map.labels) {
      layer.text(label.text, ox + label.x * CELL + 1, oy + label.y * CELL - 3, { ...plain, align: 'center', size: 6, color: '#80e8ff' });
    }
  }

  const y = SCREEN_H - 36;
  const legend = [['분전반', 27], ['고장', 81], ['누수', 127], ['검침', 167], ['엘리베이터', 217], ['나', 269]];
  for (const [text, x] of legend) layer.text(text, x, y, { ...plain, size: 5 });
  const note = job ? ` · 민원: ${job}동 (주황)` : '';
  layer.text(`이 층 분전반 ${panels}개${note}`, SCREEN_W / 2, SCREEN_H - 26, { ...plain, align: 'center', size: 6, color: '#f0d020' });
  layer.text('W/S·1~3 층 바꾸기 · Tab/Esc/E 닫기', SCREEN_W / 2, SCREEN_H - 14, { ...plain, align: 'center', size: 6, color: '#c8d0c8' });
}
