// 타일 종류와 맵 문자열 범례.

export const TILE = {
  FLOOR: 0,
  CONCRETE: 1,
  PIPES: 2,
  PANEL: 3,
  DOOR: 4,
  COUNTER: 5, // 구내식당 배식대
  BED: 6, // 휴게실 침상
  SHOWER: 7, // 샤워부스
  TABLE: 8, // 집 식탁
  HMI: 9, // 열교환기 감시반
  HEATMETER: 10, // 적산열량계·유량계
  GENERATOR: 11, // 비상발전기
  PIT: 12, // 비트 내 배관
  TOOLWALL: 13, // 벽걸이 공구판
  TOOLBOX: 14, // 공구함
  SHELF: 15, // 자재 선반
  STALL_X: 16, // 주차칸 바닥 (주차선이 x 방향 경계에) — 걸어 다닐 수 있다
  STALL_Y: 17, // 주차칸 바닥 (주차선이 y 방향 경계에) — 걸어 다닐 수 있다
  PILLAR: 18, // 주차장 기둥
  ELEVATOR: 19, // 동 엘리베이터 (문처럼 상호작용)
  RAMP: 20, // 차량 경사로 (문처럼 다른 층으로 이어진다)
  TAG: 21, // 순찰 태그 리더기
  NOTE: 22, // 벽·기둥에 붙은 쪽지 (사무실의 당직 주의사항 포함)
  MANIFOLD: 23, // 세대 난방 분배기 (주방 싱크대 아래)
  PRV: 24, // 세대 계량기함 감압밸브
  PHONE: 25, // 사무실 민원 전화
};

// 걸어 다닐 수 있고 광선이 통과하는 바닥 타일 (레이캐스터가 많이 부르므로 배열로 조회)
const FLOOR_FLAGS = new Uint8Array(32);
for (const t of [TILE.FLOOR, TILE.STALL_X, TILE.STALL_Y]) FLOOR_FLAGS[t] = 1;
export const isFloorTile = (tile) => FLOOR_FLAGS[tile] === 1;
// 문처럼 다른 맵으로 이어질 수 있는 타일
export const DOOR_TILES = new Set([TILE.DOOR, TILE.ELEVATOR, TILE.RAMP]);

// 맵 데이터는 사람이 읽기 쉽게 문자열로 적고, 불러올 때 숫자로 바꾼다.
export const TILE_CHARS = {
  '.': TILE.FLOOR,
  '#': TILE.CONCRETE,
  '%': TILE.PIPES,
  E: TILE.PANEL, // 분전반 (Electric)
  D: TILE.DOOR,
  C: TILE.COUNTER,
  R: TILE.BED, // Rest
  S: TILE.SHOWER,
  T: TILE.TABLE,
  H: TILE.HMI,
  M: TILE.HEATMETER, // Meter
  G: TILE.GENERATOR,
  V: TILE.PIT, // 비트(Vault)
  K: TILE.TOOLWALL,
  X: TILE.TOOLBOX,
  Z: TILE.SHELF,
  ',': TILE.STALL_X,
  ';': TILE.STALL_Y,
  P: TILE.PILLAR,
  L: TILE.ELEVATOR, // Lift
  W: TILE.RAMP, // Way
  Q: TILE.TAG,
  N: TILE.NOTE,
  B: TILE.MANIFOLD, // 분배기
  J: TILE.PRV, // 감압밸브
  O: TILE.PHONE,
};

// 타일 자체가 상호작용 오브젝트인 경우, 맵을 불러올 때 이 모양으로 오브젝트를 만든다
export const TILE_OBJECTS = {
  [TILE.PANEL]: () => ({ type: 'panel', state: 'normal', faultType: null, faultSince: 0, lastPenalty: 0 }),
  [TILE.COUNTER]: () => ({ type: 'counter' }),
  [TILE.BED]: () => ({ type: 'bed' }),
  [TILE.SHOWER]: () => ({ type: 'shower' }),
  [TILE.TABLE]: () => ({ type: 'table' }),
  [TILE.HMI]: () => ({ type: 'hmi', name: '열교환기 감시반' }),
  [TILE.HEATMETER]: () => ({ type: 'heatmeter', name: '적산열량계·유량계' }),
  [TILE.GENERATOR]: () => ({ type: 'generator', name: '비상발전기' }),
  [TILE.PIT]: () => ({ type: 'pit', name: '비트 내 배관', leaking: false }),
  [TILE.TOOLWALL]: () => ({ type: 'storage', storage: 'toolwall' }),
  [TILE.TOOLBOX]: () => ({ type: 'storage', storage: 'toolbox' }),
  [TILE.SHELF]: () => ({ type: 'storage', storage: 'shelf' }),
  [TILE.TAG]: () => ({ type: 'tag', name: '순찰 태그 리더기' }),
  [TILE.NOTE]: () => ({ type: 'note', name: '쪽지' }),
  [TILE.MANIFOLD]: () => ({ type: 'manifold', name: '난방 분배기' }),
  [TILE.PRV]: () => ({ type: 'prv', name: '감압밸브' }),
  [TILE.PHONE]: () => ({ type: 'phone', name: '민원 전화' }),
};
