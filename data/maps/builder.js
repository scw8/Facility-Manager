// 큰 지하 맵을 문자열 한 줄씩 적는 대신, 주차장 틀을 만들고 방·코어를 찍어서 만든다.
// 1칸 ≈ 2.7m. 기둥 간격 8.1m = 3칸, 주차칸 깊이 5.1m ≈ 2칸, 차로 ≈ 3칸.
//
// 범례는 tiles.js 참고. 주차장에서 쓰는 것: , 주차칸(선이 세로)  P 기둥  L 엘리베이터  W 경사로

export function createGrid(w, h, fill = '#') {
  const cells = Array.from({ length: h }, () => Array(w).fill(fill));
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;

  const grid = {
    w,
    h,
    get: (x, y) => (inside(x, y) ? cells[y][x] : '#'),
    set(x, y, ch) {
      if (inside(x, y)) cells[y][x] = ch;
      return grid;
    },
    // 사각형을 한 글자로 채운다
    fill(x, y, rw, rh, ch) {
      for (let j = y; j < y + rh; j++) for (let i = x; i < x + rw; i++) grid.set(i, j, ch);
      return grid;
    },
    // 벽으로 둘러싼 방: 테두리는 wall, 안쪽은 바닥
    room(x, y, rw, rh, wall = '#', floor = '.') {
      grid.fill(x, y, rw, rh, wall);
      grid.fill(x + 1, y + 1, rw - 2, rh - 2, floor);
      return grid;
    },
    // 여러 칸에 같은 글자: [[x, y], ...]
    put(points, ch) {
      for (const [x, y] of points) grid.set(x, y, ch);
      return grid;
    },
    rows: () => cells.map((row) => row.join('')),
  };
  return grid;
}

// 주차장 틀: 바깥 벽, 남북으로 이어진 주차칸 줄과 동서 방향 차로 3개, 기둥 2줄, 남북 연결 차로.
//   y: 0 벽 | 1-2 주차 | 3-5 차로 | 6-7 주차 | 8 기둥 | 9-10 주차 | 11-13 차로 | 14-15 주차 |
//      16 기둥 | 17-18 주차 | 19-21 차로 | 22-23 주차 | 24 벽   (높이 25)
// crossX: 남북으로 가로지르는 연결 차로(폭 3칸)의 왼쪽 x 목록
export const PARKING_H = 25;
export const AISLES_Y = [4, 12, 20]; // 차로 가운데 줄 (문·경사로를 달기 좋은 자리)

export function parkingZone(w, crossX = []) {
  const g = createGrid(w, PARKING_H, '#');
  for (const [y0, y1] of [[1, 2], [6, 7], [9, 10], [14, 15], [17, 18], [22, 23]]) {
    g.fill(1, y0, w - 2, y1 - y0 + 1, ',');
  }
  for (const y of [8, 16]) {
    for (let x = 1; x < w - 1; x++) g.set(x, y, x % 3 === 0 ? 'P' : ',');
  }
  for (const y of [3, 11, 19]) g.fill(1, y, w - 2, 3, '.');
  for (const x of crossX) g.fill(x, 1, 3, PARKING_H - 2, '.');
  return g;
}

// 동 코어(엘리베이터·계단실)를 북쪽 벽이나 남쪽 벽에 붙인다. 폭 5칸.
// 앞면(차로 쪽): [엘리베이터 L][벽][분전반 E][벽][계단실 문 D]
// 돌려주는 값: 문을 달 좌표 { lift: [x, y], panel: [x, y], stair: [x, y] }
export function core(g, x, side) {
  const y0 = side === 'north' ? 1 : PARKING_H - 3;
  const front = side === 'north' ? y0 + 1 : y0;
  g.fill(x, y0, 5, 2, '#');
  g.set(x, front, 'L').set(x + 2, front, 'E').set(x + 4, front, 'D');
  // 코어 앞은 차로로 비운다 (주차칸에 막히지 않게)
  const aisleY = side === 'north' ? front + 1 : front - 1;
  g.fill(x, aisleY, 5, 1, '.');
  return { lift: [x, front], panel: [x + 2, front], stair: [x + 4, front] };
}
