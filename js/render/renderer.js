// 레이캐스팅 렌더러: 바닥·천장·벽을 320×200 픽셀 버퍼에 그린다.

import { TILE } from '../world/tiles.js';
import { PANEL_STATE } from '../world/world.js';
import { TEX_SIZE, TEXTURE_VARIANTS, TEXTURES } from './textures.js';

export const SCREEN_W = 320;
export const SCREEN_H = 200;
export const FOV_PLANE = 0.9; // 시야 평면 길이 (약 84도). 클수록 넓게 보이고 벽이 작아진다
const PROJECTION = SCREEN_W / 2 / FOV_PLANE; // 벽 칸이 정사각형으로 보이는 투영 배율

const TEX_MASK = TEX_SIZE - 1;
const SHADE_ONE = 256; // 밝기 1.0을 뜻하는 고정소수점 값
const SIDE_SHADE = 176; // 벽 측면은 한 단계 어둡게
const EMISSIVE_MIN_SHADE = 190; // 고장 분전반은 멀리서도 빨갛게 보이게

const LAMP_MIN_SHADE = 150; // 켜진 형광등은 멀리서도 빛나 보이게

// 화면 위치별 밝기. 미리 계산해 둔다.
//   normal: 평소. 가운데는 밝고 가장자리는 조금 어둡다
//   torch: 순찰 중 손전등. 가운데 둥근 빛 밖은 거의 깜깜하다
//   dark: 순찰 중 손전등 없음. 전체가 어둡다
function createMask(lightAt) {
  const mask = new Uint16Array(SCREEN_W * SCREEN_H);
  for (let y = 0; y < SCREEN_H; y++) {
    for (let x = 0; x < SCREEN_W; x++) {
      const dx = (x - SCREEN_W / 2) / (SCREEN_W / 2);
      const dy = (y - SCREEN_H / 2) / (SCREEN_H / 2);
      mask[y * SCREEN_W + x] = Math.round(lightAt(dx * dx * 0.9 + dy * dy * 0.75) * SHADE_ONE);
    }
  }
  return mask;
}
const clamp01 = (v, lo) => Math.max(lo, Math.min(1, v));
const MASKS = {
  normal: createMask((r2) => clamp01(1.15 - r2 * 0.75, 0.42)),
  torch: createMask((r2) => clamp01(1.3 - r2 * 2.6, 0.1)),
  dark: createMask((r2) => clamp01(0.55 - r2 * 0.3, 0.2)),
};
let mask = MASKS.normal;

// 거리에 따른 밝기 (0~256). fog가 클수록 멀리가 빨리 어두워진다
const FOG = { normal: 0.05, patrol: 0.14 };
let fog = FOG.normal;
function distanceShade(dist) {
  return Math.max(10, Math.round(SHADE_ONE / (1 + dist * dist * fog)));
}

// 칸마다 고정된 값을 주는 해시. 어느 형광등이 고장 났는지 고를 때 쓴다.
function cellHash(x, y) {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

let lampsOut = false; // 정전
let patrolLamps = false; // 순찰 중: 대부분 꺼져 있다

function isLampLit(cellX, cellY, time) {
  if (lampsOut) return false;
  const hash = cellHash(cellX, cellY);
  if (patrolLamps && hash % 5 !== 0) return false;
  if (hash % 4 !== 0) return true; // 대부분은 정상 형광등
  // 불량 형광등: 몇 초에 한 번 짧게 지직거린다
  const t = time * (0.7 + (hash % 7) * 0.1) + (hash % 13);
  const cycle = t % 5;
  if (cycle > 0.5) return true;
  return Math.sin(t * 40) > 0;
}

export function createRenderer(ctx) {
  const image = ctx.createImageData(SCREEN_W, SCREEN_H);
  const buffer = new Uint32Array(image.data.buffer);

  const zBuffer = new Float32Array(SCREEN_W);

  function plot(index, color, shade) {
    const s = (shade * mask[index]) >> 8;
    const r = ((color & 0xff) * s) >> 8;
    const g = (((color >> 8) & 0xff) * s) >> 8;
    const b = (((color >> 16) & 0xff) * s) >> 8;
    buffer[index] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }

  function drawFloorAndCeiling(map, player, brightness, time) {
    const dirX = Math.cos(player.angle);
    const dirY = Math.sin(player.angle);
    const planeX = -dirY * FOV_PLANE;
    const planeY = dirX * FOV_PLANE;
    const leftX = dirX - planeX;
    const leftY = dirY - planeY;
    const halfH = SCREEN_H / 2;
    const { spacing, offsetX, offsetY } = map.lamps;
    const floorTexture = TEXTURES[map.theme.floor];

    for (let y = halfH; y < SCREEN_H; y++) {
      const rowDist = (0.5 * PROJECTION) / (y - halfH + 0.5);
      const stepX = (rowDist * 2 * planeX) / SCREEN_W;
      const stepY = (rowDist * 2 * planeY) / SCREEN_W;
      let worldX = player.x + rowDist * leftX;
      let worldY = player.y + rowDist * leftY;
      const shade = (distanceShade(rowDist) * brightness) >> 8;
      const floorRow = y * SCREEN_W;
      const ceilingRow = (SCREEN_H - 1 - y) * SCREEN_W;

      for (let x = 0; x < SCREEN_W; x++) {
        const cellX = Math.floor(worldX);
        const cellY = Math.floor(worldY);
        const texX = Math.floor((worldX - cellX) * TEX_SIZE) & TEX_MASK;
        const texY = Math.floor((worldY - cellY) * TEX_SIZE) & TEX_MASK;
        const texel = texY * TEX_SIZE + texX;

        const variant = cellHash(cellX, cellY) % TEXTURE_VARIANTS;
        const floorTile = map.tileAt(cellX, cellY);
        const cellFloor = floorTile === TILE.STALL_X || floorTile === TILE.STALL_Y ? TEXTURES[floorTile] : floorTexture;
        plot(floorRow + x, cellFloor[variant][texel], shade);

        let ceiling = TEXTURES.ceiling[variant];
        let ceilingShade = shade;
        if (
          ((cellX % spacing) + spacing) % spacing === offsetX &&
          ((cellY % spacing) + spacing) % spacing === offsetY
        ) {
          if (isLampLit(cellX, cellY, time)) {
            ceiling = TEXTURES.lampOn;
            ceilingShade = Math.max(shade, LAMP_MIN_SHADE);
          } else {
            ceiling = TEXTURES.lampOff;
          }
        }
        plot(ceilingRow + x, ceiling[texel], ceilingShade);

        worldX += stepX;
        worldY += stepY;
      }
    }
  }

  function wallTexture(map, hit, blinkOn, mood) {
    // 아직 나타나지 않은 쪽지·리더기는 기둥으로 보인다
    if ((hit.tile === TILE.TAG || hit.tile === TILE.NOTE) && map.objectAt(hit.cellX, hit.cellY)?.hidden) {
      return TEXTURES[TILE.PILLAR][cellHash(hit.cellX, hit.cellY) % TEXTURES[TILE.PILLAR].length];
    }
    if (hit.tile === TILE.TAG) {
      const status = mood.tagStatus ? mood.tagStatus(map.objectAt(hit.cellX, hit.cellY)) : 'off';
      if (status === 'green') return TEXTURES.tagGreen;
      if (status === 'red') return blinkOn ? TEXTURES.tagRed : TEXTURES[TILE.TAG][0];
      if (status === 'done') return TEXTURES.tagDone;
      return TEXTURES[TILE.TAG][0];
    }
    if (hit.tile === TILE.PHONE && mood.phoneRinging && blinkOn) return TEXTURES.phoneRinging;
    if (hit.tile === TILE.NOTE && map.objectAt(hit.cellX, hit.cellY)?.note === 'rules') return TEXTURES.rulesSheet;
    if (hit.tile === TILE.ELEVATOR && map.objectAt(hit.cellX, hit.cellY)?.open) return TEXTURES.elevatorOpen;
    if (hit.tile === TILE.PIT && map.objectAt(hit.cellX, hit.cellY).leaking) {
      return TEXTURES.pitLeak;
    }
    if (hit.tile === TILE.PIPES && map.objectAt(hit.cellX, hit.cellY)?.type === 'leak') {
      return TEXTURES.pipesLeak;
    }
    if (hit.tile !== TILE.PANEL) {
      const themed = hit.tile === TILE.CONCRETE && map.theme.wall;
      const variants = themed ? TEXTURES[map.theme.wall] : TEXTURES[hit.tile];
      return variants[cellHash(hit.cellX, hit.cellY) % variants.length];
    }
    const panel = map.objectAt(hit.cellX, hit.cellY);
    if (panel.state === PANEL_STATE.FAULT) {
      return blinkOn ? TEXTURES.panelFaultOn : TEXTURES.panelFaultOff;
    }
    if (panel.state === PANEL_STATE.FIXED) return TEXTURES.panelFixed;
    return TEXTURES.panelNormal;
  }

  function drawWalls(map, player, brightness, blinkOn, mood) {
    const dirX = Math.cos(player.angle);
    const dirY = Math.sin(player.angle);
    const planeX = -dirY * FOV_PLANE;
    const planeY = dirX * FOV_PLANE;

    for (let x = 0; x < SCREEN_W; x++) {
      const camera = (2 * x) / SCREEN_W - 1;
      const rayX = dirX + planeX * camera;
      const rayY = dirY + planeY * camera;
      const hit = map.castRay(player.x, player.y, rayX, rayY);
      const dist = Math.max(hit.dist, 0.001);
      zBuffer[x] = dist;

      // 벽면 어디에 맞았는지 → 텍스처 x좌표 (좌우가 뒤집히지 않게 면 방향별로 보정)
      const hitPos = hit.side === 0 ? player.y + dist * rayY : player.x + dist * rayX;
      let texX = Math.floor((hitPos - Math.floor(hitPos)) * TEX_SIZE) & TEX_MASK;
      if ((hit.side === 0 && rayX < 0) || (hit.side === 1 && rayY > 0)) {
        texX = TEX_MASK - texX;
      }

      const texture = wallTexture(map, hit, blinkOn, mood);
      let shade = (distanceShade(dist) * brightness) >> 8;
      if (hit.side === 1) shade = (shade * SIDE_SHADE) >> 8;
      if (texture === TEXTURES.panelFaultOn) shade = Math.max(shade, EMISSIVE_MIN_SHADE);

      const lineHeight = PROJECTION / dist;
      const top = SCREEN_H / 2 - lineHeight / 2;
      const startY = Math.max(0, Math.ceil(top));
      const endY = Math.min(SCREEN_H, Math.ceil(top + lineHeight));
      const texStep = TEX_SIZE / lineHeight;
      let texPos = (startY - top) * texStep;

      for (let y = startY; y < endY; y++) {
        const texY = Math.floor(texPos) & TEX_MASK;
        plot(y * SCREEN_W + x, texture[texY * TEX_SIZE + texX], shade);
        texPos += texStep;
      }
    }
  }

  // 세워진 스프라이트(검은 형체 등)를 벽 뒤에 가려지게 그린다
  function drawSprites(player, sprites, brightness) {
    const dirX = Math.cos(player.angle);
    const dirY = Math.sin(player.angle);
    const planeX = -dirY * FOV_PLANE;
    const planeY = dirX * FOV_PLANE;
    const invDet = 1 / (planeX * dirY - dirX * planeY);

    for (const sprite of sprites) {
      const relX = sprite.x - player.x;
      const relY = sprite.y - player.y;
      const transformX = invDet * (dirY * relX - dirX * relY);
      const depth = invDet * (-planeY * relX + planeX * relY);
      if (depth <= 0.2) continue;

      const screenX = Math.floor((SCREEN_W / 2) * (1 + transformX / depth));
      const size = Math.abs(PROJECTION / depth);
      const top = Math.floor(SCREEN_H / 2 - size / 2);
      const left = Math.floor(screenX - size / 2);
      const shade = Math.max(90, (distanceShade(depth) * brightness) >> 8);
      const texture = TEXTURES[sprite.texture];

      for (let x = Math.max(0, left); x < Math.min(SCREEN_W, left + size); x++) {
        if (depth >= zBuffer[x]) continue;
        const texX = Math.floor(((x - left) * TEX_SIZE) / size) & TEX_MASK;
        for (let y = Math.max(0, top); y < Math.min(SCREEN_H, top + size); y++) {
          const texY = Math.floor(((y - top) * TEX_SIZE) / size) & TEX_MASK;
          const color = texture[texY * TEX_SIZE + texX];
          if (color >>> 24 === 0) continue; // 투명
          // 밝은 픽셀(눈)은 어둠과 상관없이 보인다
          if ((color & 0xff) > 200) buffer[y * SCREEN_W + x] = color;
          else plot(y * SCREEN_W + x, color, shade);
        }
      }
    }
  }

  return {
    // mood: { patrol, flashlight, blackout, sprites: [{ x, y, texture }], tagStatus(obj), phoneRinging }
    drawWorld(map, player, time, mood = {}) {
      // 형광등이 지직거릴 때 건물 전체가 잠깐 어두워지는 B급 연출
      const flickerCycle = time % (mood.patrol ? 5 : 11);
      let brightness = flickerCycle < 0.35 && Math.sin(time * 55) > 0 ? 200 : SHADE_ONE;
      if (mood.blackout) brightness = 60;
      const blinkOn = Math.floor(time * 3) % 2 === 0;

      fog = mood.patrol ? FOG.patrol : FOG.normal;
      mask = !mood.patrol || mood.blackout ? (mood.blackout ? MASKS.dark : MASKS.normal) : mood.flashlight ? MASKS.torch : MASKS.dark;
      lampsOut = !!mood.blackout;
      patrolLamps = !!mood.patrol;

      drawFloorAndCeiling(map, player, brightness, time);
      drawWalls(map, player, brightness, blinkOn, mood);
      if (mood.sprites?.length) drawSprites(player, mood.sprites, brightness);
      ctx.putImageData(image, 0, 0);
    },
  };
}
