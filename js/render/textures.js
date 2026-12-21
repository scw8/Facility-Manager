import { TILE } from '../world/tiles.js';

// 이미지 파일 없이 코드로 만드는 32×32 텍스처.
// 각 텍스처는 Uint32Array(픽셀 하나 = 0xAABBGGRR, ImageData와 같은 배치).

export const TEX_SIZE = 32;

// 새로고침해도 무늬가 같도록 고정 시드 난수를 쓴다.
function makeRandom(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createTexture(paint, wear) {
  const pixels = new Uint32Array(TEX_SIZE * TEX_SIZE);
  const put = (x, y, r, g, b) => {
    if (x < 0 || y < 0 || x >= TEX_SIZE || y >= TEX_SIZE) return;
    pixels[y * TEX_SIZE + x] =
      (0xff000000 | (clamp255(b) << 16) | (clamp255(g) << 8) | clamp255(r)) >>> 0;
  };
  const rect = (x, y, w, h, r, g, b) => {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) put(i, j, r, g, b);
    }
  };
  paint(put, rect);
  if (wear) applyWear(pixels, wear);
  return pixels;
}

function clamp255(v) {
  return Math.max(0, Math.min(255, Math.round(v)));
}

// ----- 풍화: 때, 녹·벗겨짐 얼룩, 흘러내린 자국, 금, 페인트 조각 -----

function mixPixel(pixels, x, y, color, amount) {
  const i = y * TEX_SIZE + x;
  const c = pixels[i];
  const mix = (v, target) => clamp255(v + (target - v) * amount);
  const r = mix(c & 0xff, color[0]);
  const g = mix((c >> 8) & 0xff, color[1]);
  const b = mix((c >> 16) & 0xff, color[2]);
  pixels[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}

// 부드러운 얼룩 노이즈 (0~1). 가장자리를 0.5로 고정해서
// 서로 다른 변형 텍스처가 맞닿아도 경계가 튀지 않는다.
function createBlotchNoise(rnd) {
  const cells = 4;
  const size = TEX_SIZE / cells;
  const grid = [];
  for (let j = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++) {
      const isEdge = i === 0 || j === 0 || i === cells || j === cells;
      grid.push(isEdge ? 0.5 : rnd());
    }
  }
  const at = (i, j) => grid[j * (cells + 1) + i];
  return (x, y) => {
    const i = Math.floor(x / size);
    const j = Math.floor(y / size);
    const fx = x / size - i;
    const fy = y / size - j;
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

function applyWear(pixels, wear) {
  const rnd = makeRandom(wear.seed);
  const grimeNoise = createBlotchNoise(rnd);
  const patchNoise = createBlotchNoise(rnd);
  const randomCoord = () => Math.floor(rnd() * TEX_SIZE);

  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      if (wear.patch) {
        // 픽셀마다 흔들어서 얼룩 가장자리가 까슬까슬해 보이게 한다
        const edge = patchNoise(x, y) + (rnd() - 0.5) * 0.1 - wear.patch.threshold;
        if (edge > 0) {
          const strength = Math.min(1, edge / 0.12) * wear.patch.amount;
          mixPixel(pixels, x, y, wear.patch.color, strength);
        }
      }
      mixPixel(pixels, x, y, [0, 0, 0], wear.grime * grimeNoise(x, y));
    }
  }

  // 위에서 아래로 흘러내린 물때·녹물
  if (wear.streaks) {
    for (let n = 0; n < wear.streaks.count; n++) {
      const x = randomCoord();
      const width = rnd() < 0.4 ? 2 : 1;
      const length = 8 + Math.floor(rnd() * 20);
      for (let y = 0; y < length; y++) {
        const strength = wear.streaks.strength * (1 - y / length);
        for (let w = 0; w < width; w++) {
          mixPixel(pixels, (x + w) % TEX_SIZE, y, wear.streaks.color, strength);
        }
      }
    }
  }

  // 금·긁힌 자국
  if (wear.lines) {
    for (let n = 0; n < wear.lines.count; n++) {
      let x = randomCoord();
      let y = randomCoord();
      const length = 7 + Math.floor(rnd() * 10);
      for (let s = 0; s < length; s++) {
        mixPixel(pixels, x, y, wear.lines.color, wear.lines.strength);
        x = (x + (rnd() < 0.6 ? 1 : 0)) % TEX_SIZE;
        y = Math.min(TEX_SIZE - 1, y + (rnd() < 0.7 ? 1 : 0));
      }
    }
  }

  // 떨어져 나간 조각
  if (wear.chips) {
    for (let n = 0; n < wear.chips.count; n++) {
      mixPixel(pixels, randomCoord(), randomCoord(), wear.chips.color, 0.75);
    }
  }
}

const WEAR = {
  concrete: {
    seed: 101,
    grime: 0.26,
    patch: { color: [66, 72, 54], amount: 0.34, threshold: 0.6 },
    streaks: { count: 3, color: [36, 34, 30], strength: 0.42 },
    lines: { count: 1, color: [30, 30, 28], strength: 0.5 },
    chips: { count: 5, color: [168, 164, 150] },
  },
  pipes: {
    seed: 211,
    grime: 0.22,
    patch: { color: [122, 68, 32], amount: 0.55, threshold: 0.6 },
    streaks: { count: 2, color: [98, 56, 28], strength: 0.32 },
    chips: { count: 6, color: [42, 38, 34] },
  },
  panel: {
    seed: 307,
    grime: 0.16,
    patch: { color: [120, 76, 44], amount: 0.5, threshold: 0.66 },
    streaks: { count: 1, color: [84, 62, 44], strength: 0.36 },
    chips: { count: 5, color: [58, 58, 58] },
  },
  door: {
    seed: 409,
    grime: 0.2,
    patch: { color: [78, 46, 28], amount: 0.6, threshold: 0.6 },
    lines: { count: 1, color: [154, 136, 110], strength: 0.25 },
    chips: { count: 5, color: [46, 34, 26] },
  },
  floor: {
    seed: 503,
    grime: 0.2,
    patch: { color: [94, 100, 86], amount: 0.46, threshold: 0.6 }, // 에폭시가 닳은 자리
    lines: { count: 2, color: [122, 134, 116], strength: 0.3 },
    chips: { count: 6, color: [26, 34, 28] },
  },
  ceiling: {
    seed: 601,
    grime: 0.26,
    patch: { color: [82, 64, 40], amount: 0.5, threshold: 0.6 }, // 누수 얼룩
    chips: { count: 4, color: [22, 22, 22] },
  },
  lamp: { seed: 701, grime: 0.12 },
  device: {
    seed: 1401,
    grime: 0.14,
    patch: { color: [110, 100, 80], amount: 0.3, threshold: 0.66 },
  },
  wallpaper: {
    seed: 1201,
    grime: 0.1,
    patch: { color: [180, 160, 120], amount: 0.25, threshold: 0.66 }, // 누렇게 바랜 자리
  },
  wood: {
    seed: 1301,
    grime: 0.12,
    lines: { count: 1, color: [70, 44, 24], strength: 0.25 },
  },
  counter: {
    seed: 809,
    grime: 0.12,
    streaks: { count: 1, color: [70, 70, 66], strength: 0.25 },
  },
  bed: {
    seed: 907,
    grime: 0.18,
    patch: { color: [90, 84, 70], amount: 0.3, threshold: 0.66 },
  },
  table: {
    seed: 1103,
    grime: 0.12,
    patch: { color: [120, 100, 70], amount: 0.3, threshold: 0.66 },
  },
  shower: {
    seed: 1009,
    grime: 0.16,
    patch: { color: [150, 140, 96], amount: 0.35, threshold: 0.62 }, // 물때
    streaks: { count: 2, color: [120, 110, 80], strength: 0.25 },
  },
};

// 회색 블록 + 줄눈
function paintConcrete(put) {
  const rnd = makeRandom(11);
  for (let y = 0; y < TEX_SIZE; y++) {
    const row = Math.floor(y / 8);
    const offset = row % 2 === 0 ? 0 : 8;
    for (let x = 0; x < TEX_SIZE; x++) {
      const isJoint = y % 8 === 7 || (x + offset) % 16 === 15;
      const v = isJoint ? 62 : 118 + rnd() * 18;
      put(x, y, v, v, v - 4);
    }
  }
}

// 노란 가스배관, 파란 급수배관, 플랜지
function paintPipes(put, rect) {
  const rnd = makeRandom(23);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 52 + rnd() * 10;
      put(x, y, v, v, v + 4);
    }
  }
  const pipe = (top, height, r, g, b) => {
    for (let j = 0; j < height; j++) {
      // 위쪽은 밝고 아래쪽은 어둡게 해서 둥근 관처럼 보이게 한다
      const shade = 1.25 - (j / (height - 1)) * 0.75;
      rect(0, top + j, TEX_SIZE, 1, r * shade, g * shade, b * shade);
    }
    rect(0, top + height, TEX_SIZE, 1, 26, 26, 28); // 벽에 지는 그림자
  };
  const flange = (x, top, height) => {
    for (let j = -1; j < height + 1; j++) {
      const shade = 1.25 - ((j + 1) / (height + 1)) * 0.75;
      rect(x, top + j, 3, 1, 150 * shade, 150 * shade, 155 * shade);
    }
  };
  pipe(6, 7, 214, 172, 36);
  pipe(20, 6, 52, 108, 196);
  flange(9, 6, 7);
  flange(24, 20, 6);
}

// 회색 함체 + 경고 삼각 스티커 + 손잡이 + 상태 표시등
function paintPanel(put, rect, lamp, tint) {
  const rnd = makeRandom(37);
  rect(0, 0, TEX_SIZE, TEX_SIZE, 72, 74, 76);
  for (let y = 2; y < 30; y++) {
    for (let x = 3; x < 29; x++) {
      const v = 138 + rnd() * 8;
      put(x, y, v + tint[0], v + tint[1], v + tint[2]);
    }
  }
  rect(3, 2, 26, 1, 176 + tint[0], 176 + tint[1], 178 + tint[2]);
  rect(3, 29, 26, 1, 88, 88, 90);
  rect(15, 2, 1, 28, 96, 96, 98); // 양문 가운데 틈

  // 경고 삼각형
  for (let j = 0; j < 9; j++) {
    const half = Math.floor(j * 0.75);
    rect(8 - half, 7 + j, half * 2 + 1, 1, 236, 190, 30);
  }
  rect(8, 10, 1, 3, 20, 20, 20);
  rect(8, 14, 1, 1, 20, 20, 20);

  // 손잡이
  rect(21, 14, 2, 7, 40, 40, 42);

  // 표시등
  rect(22, 5, 4, 4, 30, 30, 30);
  rect(23, 6, 2, 2, lamp[0], lamp[1], lamp[2]);
}

// 갈색 철문 + 유리창 + 녹색 비상구등
function paintDoor(put, rect) {
  const rnd = makeRandom(41);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = rnd() * 8;
      put(x, y, 112 + v, 74 + v, 44 + v);
    }
  }
  rect(0, 0, 3, TEX_SIZE, 58, 40, 26);
  rect(29, 0, 3, TEX_SIZE, 58, 40, 26);
  rect(11, 9, 10, 8, 30, 44, 50); // 유리창
  rect(12, 10, 3, 2, 120, 160, 170); // 유리 반사광
  rect(10, 8, 12, 1, 58, 40, 26);
  rect(10, 17, 12, 1, 58, 40, 26);
  rect(24, 18, 3, 3, 196, 186, 120); // 손잡이
  rect(8, 1, 16, 5, 28, 190, 88); // 비상구등
  rect(10, 3, 12, 1, 214, 255, 226);
}

// 초록 에폭시 체크무늬
function paintFloor(put) {
  const rnd = makeRandom(53);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const checker = (x < 16) === (y < 16);
      const v = rnd() * 6;
      if (checker) put(x, y, 44 + v, 104 + v, 70 + v);
      else put(x, y, 34 + v, 84 + v, 56 + v);
    }
  }
}

// 어두운 천장
function paintCeiling(put) {
  const rnd = makeRandom(61);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = x % 16 === 0 || y % 16 === 0 ? 34 : 50 + rnd() * 6;
      put(x, y, v, v, v + 2);
    }
  }
}

function paintLamp(put, rect, tube) {
  paintCeiling(put);
  rect(4, 12, 24, 8, 88, 88, 90);
  rect(5, 14, 22, 4, tube[0], tube[1], tube[2]);
}

// 스테인리스 배식대 + 유리 가림막 + 반찬통 + 위쪽 메뉴판
function paintCounter(put, rect) {
  const rnd = makeRandom(71);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 96 + rnd() * 6;
      put(x, y, v + 10, v + 6, v - 4); // 연한 노란 벽
    }
  }
  rect(3, 2, 26, 7, 30, 44, 34); // 메뉴판
  rect(5, 4, 9, 1, 214, 220, 200);
  rect(5, 6, 14, 1, 170, 180, 160);
  rect(0, 14, TEX_SIZE, 2, 150, 176, 180); // 유리 가림막
  rect(0, 16, TEX_SIZE, 2, 196, 198, 196); // 배식대 상판
  const trays = [[214, 92, 40], [236, 220, 120], [80, 150, 60], [240, 240, 230]];
  trays.forEach(([r, g, b], i) => {
    rect(2 + i * 8, 18, 6, 3, 120, 122, 124);
    rect(3 + i * 8, 18, 4, 2, r, g, b); // 반찬
  });
  for (let y = 21; y < TEX_SIZE; y++) {
    const v = 150 - (y - 21) * 3;
    rect(0, y, TEX_SIZE, 1, v, v + 2, v + 6); // 스테인리스 하부장
  }
  rect(15, 22, 1, 10, 96, 98, 102);
}

// 2층 침상: 파란 매트리스, 흰 베개, 회색 담요
function paintBed(put, rect) {
  const rnd = makeRandom(83);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 70 + rnd() * 6;
      put(x, y, v + 6, v + 4, v); // 어두운 벽지
    }
  }
  const bunk = (top) => {
    rect(1, top, 30, 2, 60, 62, 70); // 철제 프레임
    rect(2, top - 4, 28, 4, 46, 74, 140); // 매트리스
    rect(3, top - 6, 7, 3, 222, 222, 214); // 베개
    rect(12, top - 5, 17, 2, 120, 118, 112); // 담요
  };
  bunk(13);
  bunk(28);
  rect(1, 0, 2, TEX_SIZE, 60, 62, 70); // 기둥
  rect(29, 0, 2, TEX_SIZE, 60, 62, 70);
}

// 흰 타일 벽 + 샤워기 + 반쯤 친 커튼
function paintShower(put, rect) {
  const rnd = makeRandom(97);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const joint = x % 8 === 7 || y % 8 === 7;
      const v = joint ? 150 : 206 + rnd() * 8;
      put(x, y, v - 6, v, v + 4);
    }
  }
  rect(18, 3, 2, 12, 160, 164, 170); // 샤워 봉
  rect(15, 3, 8, 3, 190, 194, 200); // 샤워 헤드
  for (let j = 7; j < 14; j += 2) rect(16 + (j % 3), j, 1, 1, 120, 180, 230); // 물줄기
  rect(19, 20, 4, 2, 200, 60, 50); // 수전 손잡이
  for (let y = 1; y < TEX_SIZE; y++) {
    const fold = Math.floor(y / 2) % 2 === 0 ? 0 : 10;
    rect(0, y, 9, 1, 70 + fold, 140 + fold, 170 + fold); // 커튼
  }
  rect(0, 0, TEX_SIZE, 1, 120, 124, 130); // 커튼 레일
}

// 부엌 벽 + 위쪽 찬장 + 식탁 위 밥·국·반찬
function paintTable(put, rect) {
  const rnd = makeRandom(103);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 176 + rnd() * 8;
      put(x, y, v, v - 6, v - 20); // 크림색 벽지
    }
  }
  rect(1, 1, 30, 9, 150, 104, 64); // 찬장
  rect(15, 1, 1, 9, 110, 74, 44);
  rect(12, 5, 2, 2, 220, 200, 150);
  rect(17, 5, 2, 2, 220, 200, 150);
  rect(0, 19, TEX_SIZE, 3, 168, 116, 70); // 식탁 상판
  rect(0, 22, TEX_SIZE, 1, 110, 74, 44);
  rect(3, 22, 2, 10, 120, 82, 50); // 다리
  rect(27, 22, 2, 10, 120, 82, 50);
  rect(5, 15, 6, 4, 240, 240, 236); // 밥공기
  rect(6, 14, 4, 1, 250, 250, 250);
  rect(13, 15, 7, 4, 120, 60, 40); // 국그릇
  rect(14, 15, 5, 1, 200, 120, 60);
  rect(22, 17, 6, 2, 80, 150, 60); // 반찬
}

// 집 벽지: 연한 줄무늬 + 아래쪽 걸레받이
function paintWallpaper(put, rect) {
  const rnd = makeRandom(113);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const stripe = x % 8 < 4 ? 6 : 0;
      const v = 190 + stripe + rnd() * 5;
      put(x, y, v, v - 4, v - 18);
    }
  }
  rect(0, 28, TEX_SIZE, 4, 120, 86, 56);
  rect(0, 28, TEX_SIZE, 1, 150, 112, 76);
}

// 마룻바닥: 엇갈린 나무 판자
function paintWood(put) {
  const rnd = makeRandom(127);
  for (let y = 0; y < TEX_SIZE; y++) {
    const plank = Math.floor(y / 8);
    const offset = plank % 2 === 0 ? 0 : 12;
    for (let x = 0; x < TEX_SIZE; x++) {
      const joint = y % 8 === 7 || (x + offset) % 24 === 23;
      const grain = Math.sin((x + plank * 5) * 0.9) * 4;
      const v = joint ? -40 : rnd() * 8 + grain;
      put(x, y, 150 + v, 102 + v, 62 + v);
    }
  }
}

// 콘크리트 벽에 설비를 붙일 때 바탕
function paintDeviceWall(put) {
  const rnd = makeRandom(131);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 100 + rnd() * 12;
      put(x, y, v, v, v - 4);
    }
  }
}

// 열교환기 감시반: 회색 함체 + 노란 터치화면 + 배관 그림 + 수치 칸
function paintHmi(put, rect) {
  paintDeviceWall(put);
  rect(3, 4, 26, 22, 196, 198, 196); // 함체
  rect(5, 6, 22, 15, 60, 60, 56);
  rect(6, 7, 20, 13, 214, 206, 140); // 화면
  rect(6, 7, 20, 2, 170, 40, 40); // 제목줄
  rect(8, 11, 5, 3, 20, 20, 20);
  rect(9, 12, 3, 1, 240, 220, 60); // 수치 칸
  rect(19, 11, 5, 3, 20, 20, 20);
  rect(20, 12, 3, 1, 240, 220, 60);
  rect(8, 16, 16, 1, 180, 70, 50); // 배관
  rect(14, 15, 3, 3, 90, 90, 100); // 펌프
  rect(5, 23, 4, 1, 230, 120, 40); // 전원등
}

// 적산열량계(노란 명판) + 파란 원형 유량계
function paintHeatMeter(put, rect) {
  paintDeviceWall(put);
  rect(2, 6, 14, 20, 236, 236, 230);
  rect(3, 8, 12, 9, 236, 200, 30); // 노란 명판
  rect(4, 10, 10, 3, 150, 160, 140); // LCD
  rect(5, 11, 8, 1, 60, 70, 60);
  for (let j = 0; j < 12; j++) {
    for (let i = 0; i < 12; i++) {
      const dx = i - 5.5;
      const dy = j - 5.5;
      const d = dx * dx + dy * dy;
      if (d < 36) put(18 + i, 9 + j, 40, 150, 210);
      if (d < 14) put(18 + i, 9 + j, 230, 120, 40); // 주황 표시창
    }
  }
  rect(18, 22, 12, 4, 30, 30, 34); // 배선함
  rect(20, 23, 2, 1, 80, 255, 80);
}

// 비상발전기: 녹색 엔진 함체 + 라디에이터 그릴 + 계기판
function paintGenerator(put, rect) {
  paintDeviceWall(put);
  rect(1, 8, 30, 22, 50, 104, 60);
  rect(1, 8, 30, 2, 80, 140, 90);
  for (let y = 12; y < 27; y += 2) rect(3, y, 12, 1, 24, 40, 28); // 그릴
  rect(18, 12, 10, 7, 30, 30, 32); // 계기판
  rect(19, 13, 3, 2, 200, 200, 120);
  rect(23, 13, 4, 2, 80, 220, 120);
  rect(19, 16, 8, 1, 200, 60, 40);
  rect(1, 29, 30, 3, 40, 40, 42); // 받침
  rect(24, 2, 3, 6, 70, 70, 74); // 배기관
}

// 비트 내 배관: 어두운 구덩이 벽 + 굵은 배관 + 보온재. leak면 물방울과 물 고임
function paintPit(put, rect, leak) {
  const rnd = makeRandom(149);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 58 + rnd() * 8;
      put(x, y, v, v, v + 2);
    }
  }
  const pipe = (top, color) => {
    for (let j = 0; j < 6; j++) {
      const shade = 1.2 - j * 0.12;
      rect(0, top + j, TEX_SIZE, 1, color[0] * shade, color[1] * shade, color[2] * shade);
    }
  };
  pipe(6, [200, 200, 196]); // 은색 보온재
  pipe(17, leak ? [120, 130, 150] : [196, 196, 192]);
  rect(14, 5, 3, 8, 150, 150, 156); // 이음부 플랜지
  rect(14, 16, 3, 8, 150, 150, 156);
  if (leak) {
    for (const [x, y] of [[15, 24], [15, 26], [16, 28], [13, 25]]) rect(x, y, 1, 2, 120, 190, 240);
    rect(6, 30, 20, 2, 60, 110, 170); // 물 고임
    rect(9, 30, 6, 1, 150, 200, 240);
  }
}

// 벽걸이 공구판: 타공판에 걸린 스패너·렌치·손전등·사다리
function paintToolWall(put, rect) {
  rect(0, 0, TEX_SIZE, TEX_SIZE, 150, 120, 80);
  rect(1, 1, 30, 30, 186, 150, 100); // 타공판
  for (let y = 3; y < 30; y += 4) for (let x = 3; x < 30; x += 4) put(x, y, 110, 86, 56);
  rect(4, 4, 2, 12, 170, 172, 178); // 몽키스패너
  rect(3, 4, 4, 3, 170, 172, 178);
  rect(10, 4, 3, 14, 200, 40, 40); // 파이프렌치 손잡이
  rect(9, 4, 5, 3, 120, 122, 128);
  rect(17, 5, 4, 9, 230, 200, 40); // 손전등
  rect(17, 5, 4, 2, 250, 250, 210);
  rect(24, 4, 1, 24, 200, 200, 210); // 사다리
  rect(28, 4, 1, 24, 200, 200, 210);
  for (let y = 7; y < 28; y += 5) rect(24, y, 5, 1, 200, 200, 210);
  rect(5, 20, 12, 2, 230, 180, 40); // 드라이버
  rect(5, 20, 4, 2, 40, 90, 200);
}

// 빨간 공구함: 서랍 3단
function paintToolbox(put, rect) {
  paintDeviceWall(put);
  rect(3, 6, 26, 25, 190, 36, 30);
  rect(3, 6, 26, 1, 230, 80, 70);
  for (const y of [9, 16, 23]) {
    rect(5, y, 22, 6, 160, 28, 24);
    rect(13, y + 2, 6, 1, 200, 200, 206); // 손잡이
  }
  rect(3, 31, 26, 1, 40, 40, 40);
}

// 자재 선반: 철제 선반 위 상자와 부품
function paintShelf(put, rect) {
  paintDeviceWall(put);
  rect(2, 2, 1, 30, 140, 144, 150);
  rect(29, 2, 1, 30, 140, 144, 150);
  for (const y of [9, 19, 29]) rect(2, y, 28, 2, 160, 164, 170);
  rect(4, 3, 8, 6, 180, 140, 90); // 상자
  rect(14, 5, 6, 4, 230, 230, 236); // 감지기
  rect(16, 6, 2, 2, 200, 60, 50);
  rect(22, 4, 6, 5, 200, 160, 40); // 감압밸브
  rect(4, 15, 24, 2, 236, 236, 230); // 형광등
  rect(4, 13, 10, 2, 120, 124, 130); // 배관
  rect(4, 23, 7, 6, 90, 120, 160); // 구동기
  rect(14, 22, 12, 7, 180, 140, 90);
}

// 누수 중인 배관벽: 이음부에서 물방울이 떨어지고 아래가 젖어 있다
function paintPipesLeak(put, rect) {
  paintPipes(put, rect);
  rect(9, 13, 3, 2, 110, 170, 220); // 가스배관 아래로 맺힌 물
  for (const [x, y] of [[10, 15], [11, 17], [10, 19], [24, 26], [25, 28]]) rect(x, y, 1, 2, 130, 190, 240);
  rect(20, 27, 9, 5, 50, 80, 120); // 젖은 벽
  rect(4, 30, 26, 2, 60, 110, 170); // 바닥 물 고임
  rect(8, 30, 6, 1, 150, 200, 240);
}

// 주차장 바닥: 회녹색 에폭시, 체크무늬 없이 닳은 자국만
function paintParkingFloor(put) {
  const rnd = makeRandom(71);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = rnd() * 7;
      put(x, y, 70 + v, 88 + v, 78 + v);
    }
  }
}

// 주차칸: 에폭시 바닥 + 칸 경계의 흰 주차선. vertical이면 선이 왼쪽 가장자리, 아니면 위쪽 가장자리
function paintStall(put, rect, vertical) {
  paintParkingFloor(put);
  if (vertical) rect(0, 0, 2, TEX_SIZE, 214, 214, 200);
  else rect(0, 0, TEX_SIZE, 2, 214, 214, 200);
}

// 주차장 기둥: 매끈한 콘크리트, 아래는 초록 도장, 모서리에 노랑·검정 보호띠
function paintPillar(put, rect) {
  const rnd = makeRandom(83);
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 150 + rnd() * 12;
      put(x, y, v, v, v - 4);
    }
  }
  rect(0, 18, TEX_SIZE, 14, 46, 120, 84); // 아래쪽 초록 도장
  rect(0, 17, TEX_SIZE, 1, 230, 230, 220);
  for (let y = 22; y < 32; y++) {
    for (let x = 0; x < 4; x++) {
      const stripe = Math.floor((x + y) / 2) % 2 === 0;
      put(x, y, stripe ? 230 : 30, stripe ? 190 : 30, stripe ? 30 : 30);
      put(31 - x, y, stripe ? 230 : 30, stripe ? 190 : 30, stripe ? 30 : 30);
    }
  }
}

// 엘리베이터: 스테인리스 양문 + 위쪽 층 표시창 + 호출 버튼
function paintElevator(put, rect) {
  rect(0, 0, TEX_SIZE, TEX_SIZE, 96, 98, 102);
  for (let y = 6; y < TEX_SIZE; y++) {
    for (let x = 4; x < 28; x++) {
      const v = 150 + ((x * 7) % 5) * 6 + (y % 9 === 0 ? -14 : 0);
      put(x, y, v, v + 2, v + 6);
    }
  }
  rect(15, 6, 2, 26, 70, 72, 76); // 문 가운데 틈
  rect(4, 6, 24, 1, 200, 202, 206);
  rect(11, 1, 10, 4, 20, 20, 22); // 층 표시창
  rect(13, 2, 2, 2, 255, 120, 40);
  rect(17, 2, 2, 2, 255, 120, 40);
  rect(29, 16, 2, 4, 40, 40, 44); // 호출 버튼
  rect(29, 17, 2, 1, 120, 220, 255);
}

// 차량 경사로 입구: 어두운 구멍 + 노랑·검정 사선 테두리 + 화살표
function paintRamp(put, rect) {
  for (let y = 0; y < TEX_SIZE; y++) {
    for (let x = 0; x < TEX_SIZE; x++) {
      const v = 18 + (y / TEX_SIZE) * 30;
      put(x, y, v, v, v + 4);
    }
  }
  for (let x = 0; x < TEX_SIZE; x++) {
    for (let y = 0; y < 4; y++) {
      const stripe = Math.floor((x + y) / 3) % 2 === 0;
      put(x, y, stripe ? 236 : 24, stripe ? 190 : 24, stripe ? 30 : 24);
    }
  }
  rect(15, 12, 2, 12, 236, 236, 220); // 아래쪽(내려가는 길)을 가리키는 화살표
  for (let j = 0; j < 4; j++) rect(12 + j, 20 + j, 8 - 2 * j, 1, 236, 236, 220);
  rect(0, 28, TEX_SIZE, 4, 90, 92, 88); // 경사로 바닥
}

// 순찰 태그 리더기: 기둥에 붙은 검은 단말기 + 상태 불빛
function paintTagReader(put, rect, led) {
  paintPillar(put, rect);
  rect(10, 5, 12, 12, 24, 26, 28);
  rect(11, 6, 10, 10, 44, 48, 52);
  rect(13, 8, 6, 4, 70, 90, 96); // 태그 대는 자리
  rect(14, 13, 4, 2, led[0], led[1], led[2]);
  rect(15, 17, 2, 1, 24, 26, 28);
}

// 기둥에 테이프로 붙인 쪽지
function paintNote(put, rect, base) {
  base(put, rect);
  rect(10, 6, 12, 14, 214, 206, 176);
  rect(10, 6, 12, 1, 236, 230, 204);
  for (const y of [9, 11, 13, 15, 17]) rect(12, y, 6 + (y % 3), 1, 70, 64, 60); // 글씨
  rect(14, 5, 4, 2, 200, 200, 190); // 테이프
}

// 사무실 벽의 당직 주의사항 (벽지 위 A4)
function paintRulesSheet(put, rect) {
  paintWallpaper(put, rect);
  rect(9, 5, 14, 19, 236, 236, 228);
  rect(11, 7, 10, 2, 180, 40, 40); // 빨간 제목
  for (let y = 11; y < 23; y += 2) rect(11, y, 9, 1, 70, 70, 76);
}

// 열린 엘리베이터: 문이 양옆으로 열리고 안은 새까맣다. 층 표시창에 "B4"
function paintElevatorOpen(put, rect) {
  paintElevator(put, rect);
  rect(6, 7, 20, 25, 6, 6, 8);
  rect(15, 14, 3, 3, 30, 30, 34); // 안쪽 어둠 속 무언가
  rect(11, 1, 10, 4, 20, 20, 22);
  rect(12, 2, 3, 2, 255, 60, 40);
  rect(16, 2, 1, 2, 255, 60, 40);
  rect(18, 2, 1, 2, 255, 60, 40);
}

// 검은 형체 (투명 배경 스프라이트)
function paintFigure(put) {
  const body = (x, y) => put(x, y, 34, 32, 36);
  for (let y = 3; y < 10; y++) {
    for (let x = 12; x < 20; x++) {
      const dx = x - 15.5;
      const dy = y - 6;
      if (dx * dx + dy * dy * 1.3 < 14) body(x, y);
    }
  }
  for (let y = 10; y < 32; y++) {
    const half = y < 14 ? 3 + (y - 10) * 1.2 : y < 24 ? 7 : 5;
    for (let x = Math.round(16 - half); x < Math.round(16 + half); x++) body(x, y);
  }
  put(14, 6, 236, 232, 220); // 어둠 속에서도 보이는 눈
  put(17, 6, 236, 232, 220);
}

// ----- 당직 이야기 (data/story.js) -----

// 바닥에 떨어진 수첩 쪽지: 스프라이트 맨 아래에 구겨진 종이
function paintPaper(put) {
  for (let y = 27; y < 31; y++) {
    for (let x = 12; x < 21; x++) {
      if ((x + y) % 7 === 0 && y === 27) continue; // 구겨진 가장자리
      const crease = (x * 3 + y * 5) % 4 === 0 ? -26 : 0;
      put(x, y, 196 + crease, 190 + crease, 168 + crease);
    }
  }
  put(14, 28, 70, 70, 90); // 글씨 자국
  put(15, 28, 70, 70, 90);
  put(17, 29, 70, 70, 90);
  put(18, 29, 70, 70, 90);
}

// 숨바꼭질하는 아이: 노란 우비, 작은 키, 하얀 얼굴에 까만 눈
function paintChild(put) {
  const coat = [150, 128, 36];
  for (let y = 13; y < 21; y++) {
    for (let x = 12; x < 20; x++) {
      const dx = x - 15.5;
      const dy = y - 17;
      if (dx * dx + dy * dy * 1.1 < 14) put(x, y, ...(y < 15 ? coat : [214, 210, 200]));
    }
  }
  put(14, 17, 0, 0, 0);
  put(17, 17, 0, 0, 0);
  put(14, 18, 0, 0, 0);
  put(17, 18, 0, 0, 0);
  for (let y = 21; y < 32; y++) {
    const half = y < 23 ? 3 + (y - 21) : 5;
    for (let x = 16 - half; x < 16 + half; x++) put(x, y, ...coat);
  }
}

// 먼저 순찰하던 경비: 남색 근무복과 모자, 잿빛 얼굴, 웃는 입. 결말 '여섯' 뒤에는 노란 안전모
function paintGuard(put, helmet) {
  const uniform = [30, 36, 64];
  const face = [206, 204, 194]; // 밝은 픽셀이라 어둠 속에서도 하얗게 떠 보인다
  for (let y = 3; y < 11; y++) {
    for (let x = 12; x < 20; x++) {
      const dx = x - 15.5;
      const dy = y - 7;
      if (dx * dx + dy * dy * 1.2 < 15) put(x, y, ...face);
    }
  }
  const cap = helmet ? [214, 180, 30] : [24, 28, 50];
  for (let x = 11; x < 21; x++) put(x, 3, ...cap);
  for (let x = 12; x < 20; x++) put(x, 2, ...cap);
  if (!helmet) for (let x = 10; x < 15; x++) put(x, 4, ...cap); // 모자 챙
  put(14, 6, 240, 240, 230); // 어둠 속에서 빛나는 눈
  put(17, 6, 240, 240, 230);
  for (let x = 13; x < 19; x++) put(x, 9, 20, 10, 10); // 귀까지 찢어진 웃음
  put(12, 8, 20, 10, 10);
  put(19, 8, 20, 10, 10);
  for (let y = 11; y < 32; y++) {
    const half = y < 13 ? 4 + (y - 11) : 6;
    for (let x = 16 - half; x < 16 + half; x++) put(x, y, ...uniform);
  }
  for (let y = 13; y < 26; y++) {
    put(9, y, ...uniform);
    put(22, y, ...uniform);
  }
  put(13, 14, 200, 170, 60); // 명찰
  put(14, 14, 200, 170, 60);
}

// 열린 엘리베이터 안에 선 B4의 인부. look이면 이쪽으로 고개를 돌렸다
function paintElevatorWorker(put, rect, look) {
  paintElevatorOpen(put, rect);
  rect(13, 10, 7, 2, 120, 100, 30); // 바랜 안전모
  rect(14, 9, 5, 1, 120, 100, 30);
  rect(14, 12, 5, 4, 50, 46, 44); // 얼굴
  rect(12, 16, 9, 16, 34, 32, 30); // 작업복
  rect(12, 20, 9, 1, 110, 110, 70); // 반사띠
  if (look) {
    put(15, 13, 250, 250, 240);
    put(17, 13, 250, 250, 240);
  }
}

// 주방 싱크대 아래 난방 분배기: 하부장 문을 열어 둔 모습. 황동 헤더 + 방마다 밸브·구동기
function paintManifold(put, rect) {
  paintWallpaper(put, rect);
  rect(0, 4, TEX_SIZE, 3, 200, 196, 186); // 싱크대 상판
  rect(1, 7, 30, 21, 40, 34, 30); // 하부장 안쪽
  rect(3, 11, 26, 3, 180, 140, 60); // 공급 헤더
  rect(3, 20, 26, 3, 160, 122, 52); // 환수 헤더
  rect(3, 12, 26, 1, 220, 180, 90);
  for (let i = 0; i < 4; i++) {
    const x = 5 + i * 6;
    rect(x, 8, 3, 3, 230, 236, 240); // 구동기 머리
    rect(x + 1, 9, 1, 1, i === 2 ? 60 : 90, i === 2 ? 200 : 90, 80);
    rect(x + 1, 14, 1, 6, 170, 130, 56); // 배관
    rect(x, 16, 3, 2, 190, 40, 30); // 밸브 손잡이
  }
  rect(0, 28, TEX_SIZE, 4, 120, 86, 56);
}

// 현관 계량기함: 회색 철문을 열면 수도 계량기와 감압밸브, 압력계
function paintPrv(put, rect) {
  paintWallpaper(put, rect);
  rect(5, 3, 22, 24, 150, 152, 150);
  rect(6, 4, 20, 22, 60, 62, 60);
  rect(6, 18, 20, 3, 170, 130, 56); // 배관
  rect(9, 15, 5, 8, 190, 150, 70); // 감압밸브 몸통
  rect(10, 11, 3, 4, 200, 160, 80); // 조정 나사
  rect(18, 9, 6, 6, 230, 230, 224); // 압력계
  rect(20, 11, 3, 1, 30, 30, 30);
  rect(19, 15, 2, 3, 120, 120, 120);
  rect(7, 6, 6, 3, 50, 90, 140); // 계량기 표시창
}

// 사무실 벽 민원 전화: 선반 위 전화기. ringing이면 빨간 불
function paintPhone(put, rect, ringing) {
  paintWallpaper(put, rect);
  rect(4, 18, 24, 3, 120, 90, 60); // 선반
  rect(8, 12, 16, 6, 210, 204, 186); // 본체
  rect(7, 9, 18, 3, 196, 190, 170); // 수화기
  rect(7, 9, 3, 4, 196, 190, 170);
  rect(22, 9, 3, 4, 196, 190, 170);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) rect(11 + i * 3, 13 + j * 2, 2, 1, 90, 90, 96);
  rect(21, 13, 2, 2, ringing ? 255 : 90, ringing ? 50 : 40, ringing ? 40 : 40);
  rect(4, 22, 24, 6, 236, 236, 228); // 민원 접수 메모
  rect(6, 24, 14, 1, 90, 90, 100);
}

// 세대 주민 (투명 배경). shirt: 윗옷 색, face: 얼굴 색
function paintResident(put, rect, shirt, face) {
  const hair = [40, 34, 30];
  for (let y = 3; y < 11; y++) {
    for (let x = 12; x < 20; x++) {
      const dx = x - 15.5;
      const dy = y - 7;
      if (dx * dx + dy * dy * 1.2 < 15) put(x, y, ...(y < 6 ? hair : face));
    }
  }
  put(14, 7, 30, 26, 24);
  put(17, 7, 30, 26, 24);
  rect(14, 9, 4, 1, face[0] - 50, face[1] - 50, face[2] - 50);
  for (let y = 11; y < 24; y++) {
    const half = y < 13 ? 4 + (y - 11) : 6;
    for (let x = 16 - half; x < 16 + half; x++) put(x, y, ...shirt);
  }
  rect(10, 13, 2, 9, ...shirt); // 팔
  rect(20, 13, 2, 9, ...shirt);
  rect(13, 24, 6, 8, 70, 70, 84); // 바지
  rect(15, 26, 1, 6, 50, 50, 60);
}

const LAMP_RED_ON = [255, 40, 30];
const LAMP_OFF = [70, 74, 70];
const LAMP_GREEN = [60, 255, 110];
const NO_TINT = [0, 0, 0];

// 같은 무늬가 반복되어 보이지 않도록 칸마다 고를 변형을 여러 장 만든다
export const TEXTURE_VARIANTS = 3;

function createVariants(paint, wear) {
  const variants = [];
  for (let i = 0; i < TEXTURE_VARIANTS; i++) {
    variants.push(createTexture(paint, { ...wear, seed: wear.seed + i * 97 }));
  }
  return variants;
}

export const TEXTURES = {
  [TILE.CONCRETE]: createVariants(paintConcrete, WEAR.concrete),
  [TILE.PIPES]: createVariants(paintPipes, WEAR.pipes),
  [TILE.DOOR]: [createTexture(paintDoor, WEAR.door)],
  [TILE.COUNTER]: [createTexture(paintCounter, WEAR.counter)],
  [TILE.BED]: [createTexture(paintBed, WEAR.bed)],
  [TILE.SHOWER]: [createTexture(paintShower, WEAR.shower)],
  [TILE.TABLE]: [createTexture(paintTable, WEAR.table)],
  [TILE.HMI]: [createTexture(paintHmi, WEAR.device)],
  [TILE.HEATMETER]: [createTexture(paintHeatMeter, WEAR.device)],
  [TILE.GENERATOR]: [createTexture(paintGenerator, WEAR.device)],
  [TILE.PIT]: [createTexture((p, r) => paintPit(p, r, false), WEAR.device)],
  pitLeak: createTexture((p, r) => paintPit(p, r, true), WEAR.device),
  pipesLeak: createTexture(paintPipesLeak, WEAR.pipes),
  [TILE.TOOLWALL]: [createTexture(paintToolWall, WEAR.device)],
  [TILE.TOOLBOX]: [createTexture(paintToolbox, WEAR.device)],
  [TILE.SHELF]: [createTexture(paintShelf, WEAR.device)],
  panelNormal: createTexture((p, r) => paintPanel(p, r, LAMP_OFF, NO_TINT), WEAR.panel),
  panelFaultOn: createTexture((p, r) => paintPanel(p, r, LAMP_RED_ON, [110, -70, -80]), WEAR.panel),
  panelFaultOff: createTexture((p, r) => paintPanel(p, r, [120, 20, 16], [24, -30, -34]), WEAR.panel),
  panelFixed: createTexture((p, r) => paintPanel(p, r, LAMP_GREEN, NO_TINT), WEAR.panel),
  floor: createVariants(paintFloor, WEAR.floor),
  parking: createVariants(paintParkingFloor, WEAR.floor),
  [TILE.STALL_X]: createVariants((p, r) => paintStall(p, r, true), WEAR.floor),
  [TILE.STALL_Y]: createVariants((p, r) => paintStall(p, r, false), WEAR.floor),
  [TILE.PILLAR]: createVariants(paintPillar, WEAR.concrete),
  [TILE.ELEVATOR]: [createTexture(paintElevator, WEAR.panel)],
  [TILE.RAMP]: [createTexture(paintRamp, WEAR.concrete)],
  [TILE.TAG]: [createTexture((p, r) => paintTagReader(p, r, [60, 70, 70]), WEAR.concrete)],
  tagGreen: createTexture((p, r) => paintTagReader(p, r, [60, 255, 110]), WEAR.concrete),
  tagRed: createTexture((p, r) => paintTagReader(p, r, [255, 40, 30]), WEAR.concrete),
  tagDone: createTexture((p, r) => paintTagReader(p, r, [70, 160, 255]), WEAR.concrete),
  [TILE.NOTE]: [createTexture((p, r) => paintNote(p, r, paintPillar), WEAR.concrete)],
  rulesSheet: createTexture(paintRulesSheet, WEAR.wallpaper),
  elevatorOpen: createTexture(paintElevatorOpen, WEAR.panel),
  figure: createTexture(paintFigure),
  paper: createTexture(paintPaper),
  ghostChild: createTexture(paintChild),
  ghostGuard: createTexture((p) => paintGuard(p, false)),
  ghostGuardHelmet: createTexture((p) => paintGuard(p, true)),
  elevatorWorker: createTexture((p, r) => paintElevatorWorker(p, r, false), WEAR.panel),
  elevatorWorkerLook: createTexture((p, r) => paintElevatorWorker(p, r, true), WEAR.panel),
  [TILE.MANIFOLD]: [createTexture(paintManifold, WEAR.device)],
  [TILE.PRV]: [createTexture(paintPrv, WEAR.device)],
  [TILE.PHONE]: [createTexture((p, r) => paintPhone(p, r, false), WEAR.wallpaper)],
  phoneRinging: createTexture((p, r) => paintPhone(p, r, true), WEAR.wallpaper),
  resident: createTexture((p, r) => paintResident(p, r, [96, 130, 150], [196, 160, 130])),
  residentAngry: createTexture((p, r) => paintResident(p, r, [150, 60, 60], [200, 130, 110])),
  wood: createVariants(paintWood, WEAR.wood),
  wallpaper: createVariants(paintWallpaper, WEAR.wallpaper),
  ceiling: createVariants(paintCeiling, WEAR.ceiling),
  lampOn: createTexture((p, r) => paintLamp(p, r, [255, 255, 236]), WEAR.lamp),
  lampOff: createTexture((p, r) => paintLamp(p, r, [74, 76, 72]), WEAR.lamp),
};
