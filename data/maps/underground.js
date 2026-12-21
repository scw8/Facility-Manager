// 지하 1~3층. 실제 단지 지하 구조를 참고해 좌우를 뒤집고 단순화했다 (동 번호는 게임용 1~9동).
// 층마다 구역을 나눠 방화문·계단·경사로로 잇는다. 1칸 ≈ 2.7m.
//
//   지하 1층  A구역(1·2·3·6·7동, 열교환기실, 사무실 계단) ─방화문─ B구역(4·5·8·9동)
//   지하 2층  A구역 ─방화문─ B구역                     (주차장, 당직 순찰)
//   지하 3층  기계·전기 구역(기계실·전기실·발전기실) ─방화문─ 주차 구역
//
// 동 코어의 계단실은 지하 1층 ↔ 지하 2층으로 이어진다.
// 지하 2층 ↔ 지하 3층은 A구역 계단실(지하 3층행)과 B구역 차량 경사로로 이어진다.

import { parkingZone, core, AISLES_Y } from './builder.js';

const ZONE_W = 47;
const [AISLE_N, AISLE_MID, AISLE_S] = AISLES_Y;

const liftDoor = (bldg, [x, y]) => ({
  x,
  y,
  lift: bldg, // 민원이 접수된 동이면 세대로 올라간다 (js/systems/complaints.js)
  label: `${bldg}동 엘리베이터`,
});

const stairDoor = (id, to, toDoor, [x, y], label = '계단실') => ({ id, x, y, to, toDoor, label });

// 동 코어를 붙이고 엘리베이터·계단실 문 정보를 만든다.
// floor: 'b1' | 'b2'. 같은 동의 계단실끼리 위아래로 잇는다.
function addCores(g, floor, list) {
  const doors = [];
  const other = floor === 'b1' ? 'b2' : 'b1';
  for (const { bldg, x, side, zone } of list) {
    const c = core(g, x, side);
    doors.push(liftDoor(bldg, c.lift));
    doors.push(stairDoor(`${floor}-${bldg}`, `${other}${zone}`, `${other}-${bldg}`, c.stair, `${bldg}동 계단실`));
  }
  return doors;
}

const CORES_A = [
  { bldg: 1, x: 6, side: 'north', zone: 'a' },
  { bldg: 2, x: 20, side: 'north', zone: 'a' },
  { bldg: 3, x: 34, side: 'north', zone: 'a' },
  { bldg: 6, x: 14, side: 'south', zone: 'a' },
  { bldg: 7, x: 30, side: 'south', zone: 'a' },
];
const CORES_B = [
  { bldg: 4, x: 10, side: 'north', zone: 'b' },
  { bldg: 5, x: 30, side: 'north', zone: 'b' },
  { bldg: 8, x: 6, side: 'south', zone: 'b' },
  { bldg: 9, x: 24, side: 'south', zone: 'b' },
];

const PARKING = { theme: { floor: 'parking' }, lamps: { spacing: 3, offsetX: 1, offsetY: 1 } };

// ----- 지하 1층 A구역 -----
function b1a() {
  const g = parkingZone(ZONE_W, [1, 23, 43]);
  const doors = addCores(g, 'b1', CORES_A);

  // 열교환기실 (남서쪽). 안쪽 벽에 감시반 2대·열량계, 양옆 벽은 배관
  g.room(0, 16, 11, 9);
  g.fill(0, 17, 1, 7, '%').fill(10, 17, 1, 7, '%');
  g.put([[2, 24], [4, 24]], 'H').set(6, 24, 'M').set(8, 24, 'E');
  g.put([[1, 24], [3, 24], [5, 24], [7, 24], [9, 24]], '%');
  g.set(5, 16, '.'); // 열교환기실 출입구
  g.fill(4, 15, 3, 1, '.');

  // 북쪽 벽 배관 덕트 (누수 날 수 있는 곳)
  g.fill(27, 0, 6, 1, '%');

  g.set(0, AISLE_N, 'D'); // 사무실 계단
  g.set(ZONE_W - 1, AISLE_MID, 'D').set(ZONE_W - 1, AISLE_S, 'D'); // B구역 방화문

  return {
    id: 'b1a',
    name: '지하 1층 A구역',
    labels: [{ x: 5, y: 20, text: '열교환기실' }], // 지도(Tab)에 적는 실 이름
    tiles: g.rows(),
    spawn: { x: 1.5, y: AISLE_N + 0.5, angle: 0 },
    ...PARKING,
    objects: [
      { x: 2, y: 24, name: '열교환기 감시반 (저층부)', zone: 'low' },
      { x: 4, y: 24, name: '열교환기 감시반 (고층부)', zone: 'high' },
    ],
    doors: [
      ...doors,
      { id: 'b1a-office', x: 0, y: AISLE_N, to: 'office', toDoor: 'office-b1', label: '사무실 계단' },
      { id: 'b1a-east1', x: ZONE_W - 1, y: AISLE_MID, to: 'b1b', toDoor: 'b1b-west1', label: '방화문' },
      { id: 'b1a-east2', x: ZONE_W - 1, y: AISLE_S, to: 'b1b', toDoor: 'b1b-west2', label: '방화문' },
    ],
  };
}

// ----- 지하 1층 B구역 -----
function b1b() {
  const g = parkingZone(ZONE_W, [1, 19, 43]);
  const doors = addCores(g, 'b1', CORES_B);
  g.fill(16, 24, 6, 1, '%').fill(38, 0, 5, 1, '%');
  g.set(0, AISLE_MID, 'D').set(0, AISLE_S, 'D');
  g.set(ZONE_W - 1, AISLE_N, 'W');
  return {
    id: 'b1b',
    name: '지하 1층 B구역',
    tiles: g.rows(),
    spawn: { x: 1.5, y: AISLE_MID + 0.5, angle: 0 },
    ...PARKING,
    doors: [
      ...doors,
      { id: 'b1b-west1', x: 0, y: AISLE_MID, to: 'b1a', toDoor: 'b1a-east1', label: '방화문' },
      { id: 'b1b-west2', x: 0, y: AISLE_S, to: 'b1a', toDoor: 'b1a-east2', label: '방화문' },
      { id: 'b1b-ramp', x: ZONE_W - 1, y: AISLE_N, to: 'b2b', toDoor: 'b2b-ramp1', label: '차량 경사로' },
    ],
  };
}

// ----- 지하 2층 A구역 -----
function b2a() {
  const g = parkingZone(ZONE_W, [1, 23, 43]);
  const doors = addCores(g, 'b2', CORES_A);
  // 지하 3층 계단실 (동 없음)
  g.fill(38, 22, 5, 2, '#').set(40, 22, 'D');
  g.fill(10, 0, 8, 1, '%').fill(1, 24, 6, 1, '%');
  g.set(ZONE_W - 1, AISLE_MID, 'D').set(ZONE_W - 1, AISLE_S, 'D');
  // 순찰 태그 리더기 (기둥에 붙어 있다)
  g.put([[12, 8], [36, 16]], 'Q');
  return {
    id: 'b2a',
    name: '지하 2층 A구역',
    tiles: g.rows(),
    spawn: { x: 24.5, y: AISLE_MID + 0.5, angle: 0 },
    ...PARKING,
    doors: [
      ...doors,
      { id: 'b2a-b3', x: 40, y: 22, to: 'b3a', toDoor: 'b3a-stair', label: '계단실' },
      { id: 'b2a-east1', x: ZONE_W - 1, y: AISLE_MID, to: 'b2b', toDoor: 'b2b-west1', label: '방화문' },
      { id: 'b2a-east2', x: ZONE_W - 1, y: AISLE_S, to: 'b2b', toDoor: 'b2b-west2', label: '방화문' },
    ],
  };
}

// ----- 지하 2층 B구역 -----
function b2b() {
  const g = parkingZone(ZONE_W, [1, 19, 43]);
  const doors = addCores(g, 'b2', CORES_B);
  g.fill(36, 24, 6, 1, '%').fill(20, 0, 6, 1, '%');
  g.set(0, AISLE_MID, 'D').set(0, AISLE_S, 'D');
  g.set(ZONE_W - 1, AISLE_N, 'W').set(ZONE_W - 1, AISLE_S, 'W');
  g.put([[9, 16], [33, 8]], 'Q');
  return {
    id: 'b2b',
    name: '지하 2층 B구역',
    tiles: g.rows(),
    spawn: { x: 1.5, y: AISLE_MID + 0.5, angle: 0 },
    ...PARKING,
    doors: [
      ...doors,
      { id: 'b2b-west1', x: 0, y: AISLE_MID, to: 'b2a', toDoor: 'b2a-east1', label: '방화문' },
      { id: 'b2b-west2', x: 0, y: AISLE_S, to: 'b2a', toDoor: 'b2a-east2', label: '방화문' },
      { id: 'b2b-ramp1', x: ZONE_W - 1, y: AISLE_N, to: 'b1b', toDoor: 'b1b-ramp', label: '차량 경사로 (오르막)' },
      { id: 'b2b-ramp2', x: ZONE_W - 1, y: AISLE_S, to: 'b3b', toDoor: 'b3b-ramp', label: '차량 경사로 (내리막)' },
    ],
  };
}

// ----- 지하 3층 기계·전기 구역 -----
// 북쪽은 주차 통로, 남쪽에 실이 나란히 있다:
//   저수조 | 기계실(비트) | 계단실 | 전기실(수배전반) | 발전기실 / 소화수조
function b3a() {
  const w = 37;
  const tiles = [
    '#####################################',
    '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
    '#,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,#',
    '#...................................#',
    '#...................................D',
    '#...................................#',
    '####D#######.#####D#####.######.#####',
    '#######%.......%#####.......#.....###',
    '#######%.......%#####.......#.....###',
    '#######%.......%#####.......#.....###',
    '#######%.......%#####.......#.....###',
    '#######%.......%#####.......##E#G####',
    '#######%.......%#####.......########',
    '#######%.......%#####.......########',
    '#######%.......%#####.......########',
    '#######%.......%#####.......########',
    '#######%%V%%V%E%#####EE#E#EE#########',
  ];
  // 줄 길이를 맞춘다 (오른쪽 끝은 벽)
  const rows = tiles.map((r) => r.padEnd(w, '#').slice(0, w));
  return {
    id: 'b3a',
    name: '지하 3층 기계·전기 구역',
    labels: [
      { x: 3, y: 10, text: '저수조' },
      { x: 11, y: 10, text: '기계실' },
      { x: 24, y: 10, text: '전기실' },
      { x: 31, y: 8, text: '발전기실' },
    ],
    tiles: rows,
    spawn: { x: 18.5, y: 5.5, angle: -Math.PI / 2 },
    theme: { floor: 'parking' },
    lamps: { spacing: 3, offsetX: 1, offsetY: 1 },
    objects: [
      { x: 9, y: 16, name: '비트 내 배관 (서측)' },
      { x: 12, y: 16, name: '비트 내 배관 (중앙)' },
    ],
    doors: [
      { x: 4, y: 6, label: '저수조', locked: '저수조 · 수조 청소 때만 엽니다' },
      { id: 'b3a-stair', x: 18, y: 6, to: 'b2a', toDoor: 'b2a-b3', label: '계단실' },
      { id: 'b3a-east', x: w - 1, y: 4, to: 'b3b', toDoor: 'b3b-west', label: '방화문' },
    ],
  };
}

// ----- 지하 3층 주차 구역 -----
function b3b() {
  const w = 41;
  const g = parkingZone(w, [1, 19, 37]);
  g.fill(8, 24, 6, 1, '%');
  g.set(0, AISLE_N, 'D');
  g.set(w - 1, AISLE_S, 'W');
  g.put([[9, 8], [30, 16]], 'Q');
  return {
    id: 'b3b',
    name: '지하 3층 주차 구역',
    tiles: g.rows(),
    spawn: { x: 1.5, y: AISLE_N + 0.5, angle: 0 },
    ...PARKING,
    doors: [
      { id: 'b3b-west', x: 0, y: AISLE_N, to: 'b3a', toDoor: 'b3a-east', label: '방화문' },
      { id: 'b3b-ramp', x: w - 1, y: AISLE_S, to: 'b2b', toDoor: 'b2b-ramp2', label: '차량 경사로 (오르막)' },
    ],
  };
}

// ----- 지하 4층 (준공 때 메운 층) -----
// 당직 이야기의 마지막 밤에만 엘리베이터 B4 버튼으로 온다 (js/systems/story.js).
// 지하 3층 주차 구역을 좌우로 뒤집은 모양. 형광등이 거의 없고, 7번째 리더기가 있다.
function b4() {
  const w = 41;
  const g = parkingZone(w, [1, 19, 37]);
  g.fill(27, 24, 6, 1, '%');
  g.set(w - 1, AISLE_N, 'L'); // 타고 온 엘리베이터
  g.put([[30, 16]], 'Q');
  const rows = g.rows().map((r) => [...r].reverse().join(''));
  // 뒤집기 전 좌표 x → 뒤집은 뒤 w-1-x
  return {
    id: 'b4',
    name: '지하 4층',
    hidden: true, // 단지 지도(Tab)에 나오지 않는다
    tiles: rows,
    spawn: { x: 1.5, y: AISLE_N + 0.5, angle: 0 },
    theme: { floor: 'parking' },
    lamps: { spacing: 9, offsetX: 4, offsetY: 4 },
    objects: [{ x: w - 1 - 30, y: 16, seventh: true }],
    doors: [{ id: 'b4-lift', x: 0, y: AISLE_N, to: 'b2a', toDoor: 'b2a-b3', label: '엘리베이터 (지하 2층)' }],
  };
}

export default [b1a(), b1b(), b2a(), b2b(), b3a(), b3b(), b4()];
