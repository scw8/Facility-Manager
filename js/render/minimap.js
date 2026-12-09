// 우측 상단 미니맵. 맵이 표시 범위보다 크면 플레이어를 따라 스크롤한다.

import { TILE, isFloorTile } from '../world/tiles.js';
import { PANEL_STATE } from '../world/world.js';
import { SCREEN_W, FOV_PLANE } from './renderer.js';

const CELL = 3;
const MAX_COLS = 22;
const MAX_ROWS = 16;
const MARGIN = 3;
const CONE_RADIUS = 4 * CELL;
const TILE_COLORS = {
  [TILE.CONCRETE]: '#77797a',
  [TILE.PIPES]: '#a88f2e',
  [TILE.PANEL]: '#c4ccd0',
  [TILE.DOOR]: '#99633a',
  [TILE.COUNTER]: '#e0c060',
  [TILE.BED]: '#5a7ac8',
  [TILE.SHOWER]: '#8fd0e8',
  [TILE.TABLE]: '#c08850',
  [TILE.HMI]: '#e8e0b0',
  [TILE.HEATMETER]: '#f0d020',
  [TILE.GENERATOR]: '#4a8a4a',
  [TILE.PIT]: '#4a6aa8',
  [TILE.TOOLWALL]: '#d07030',
  [TILE.TOOLBOX]: '#d03030',
  [TILE.SHELF]: '#a0a0b0',
  [TILE.PILLAR]: '#5c5e60',
  [TILE.ELEVATOR]: '#d0d8e0',
  [TILE.RAMP]: '#e0b030',
  [TILE.TAG]: '#30e070',
  [TILE.NOTE]: '#e8e0c0',
  [TILE.MANIFOLD]: '#e0a040',
  [TILE.PRV]: '#e0a040',
  [TILE.PHONE]: '#f06060',
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// 미니맵이 화면에서 차지하는 영역. HUD가 그 아래에 글자를 놓을 때도 쓴다.
export function minimapRect(map) {
  const cols = Math.min(map.width, MAX_COLS);
  const rows = Math.min(map.height, MAX_ROWS);
  const w = cols * CELL;
  const h = rows * CELL;
  return { x: SCREEN_W - w - MARGIN, y: MARGIN, w, h, cols, rows };
}

// view: { radius } 순찰 중엔 주변 몇 칸만, { off: true }면 먹통
export function drawMinimap(ctx, map, player, time, view = {}) {
  const rect = minimapRect(map);
  const blinkOn = Math.floor(time * 3) % 2 === 0;
  if (view.off) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    // 지직거리는 잡음
    for (let i = 0; i < 40; i++) {
      const v = Math.floor(Math.random() * 120);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(rect.x + Math.floor(Math.random() * rect.w), rect.y + Math.floor(Math.random() * rect.h), 1, 1);
    }
    return;
  }

  // 보이는 범위의 왼쪽 위 칸. 플레이어를 가운데 두되 맵 밖으로는 나가지 않는다.
  const startX = clamp(Math.floor(player.x - rect.cols / 2), 0, map.width - rect.cols);
  const startY = clamp(Math.floor(player.y - rect.rows / 2), 0, map.height - rect.rows);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  for (let j = 0; j < rect.rows; j++) {
    for (let i = 0; i < rect.cols; i++) {
      const x = startX + i;
      const y = startY + j;
      if (view.radius && Math.hypot(x + 0.5 - player.x, y + 0.5 - player.y) > view.radius) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
        ctx.fillRect(rect.x + i * CELL, rect.y + j * CELL, CELL, CELL);
        continue;
      }
      const tile = map.tileAt(x, y);
      if (isFloorTile(tile)) continue;
      let color = map.objectAt(x, y)?.hidden ? TILE_COLORS[TILE.PILLAR] : TILE_COLORS[tile];
      if (map.objectAt(x, y)?.type === 'leak') color = blinkOn ? '#3aa0ff' : '#10305a';
      if (tile === TILE.PANEL) {
        const { state } = map.objectAt(x, y);
        if (state === PANEL_STATE.FIXED) color = '#3cff6e';
        if (state === PANEL_STATE.FAULT) color = blinkOn ? '#ff2a20' : '#5a1410';
      }
      ctx.fillStyle = color;
      ctx.fillRect(rect.x + i * CELL, rect.y + j * CELL, CELL, CELL);
    }
  }

  const px = rect.x + (player.x - startX) * CELL;
  const py = rect.y + (player.y - startY) * CELL;
  const halfFov = Math.atan(FOV_PLANE);

  // 시야각 부채꼴. 미니맵 밖으로 삐져나가지 않게 자른다.
  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 224, 70, 0.4)';
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.arc(px, py, CONE_RADIUS, player.angle - halfFov, player.angle + halfFov);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = '#ffe046';
  ctx.fillRect(Math.round(px) - 1, Math.round(py) - 1, 2, 2);
}
