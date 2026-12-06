// 사무실 (관리사무소, 임시 배치).
// 위쪽 왼쪽 방: 휴게실(침상) / 위쪽 오른쪽 방: 샤워실
// 아래쪽 왼쪽 방: 공구실 (벽걸이 공구판 K, 공구함 X, 자재 선반 Z)
// 서쪽 문: 구내식당 / 동쪽 문: 계단으로 지하 1층 A구역 / 아래쪽 벽 O: 민원 전화
//
// 범례: . 바닥  # 콘크리트  % 배관벽  E 분전반  D 문  C 배식대  R 침상  S 샤워부스  T 식탁
//       H 감시반  M 열량계  G 발전기  V 비트 배관  K 공구판  X 공구함  Z 자재 선반

export default {
  id: 'office',
  name: '사무실',
  tiles: [
    '##N###########',
    '#....#R.R#S.S#',
    '#....#...#...#',
    '#....##.###.##',
    '#............#',
    'D............D',
    '#............#',
    'K....#.......#',
    '#....#.......#',
    '#KXZK###O#####',
  ],
  spawn: { x: 11.5, y: 5.5, angle: Math.PI },
  lamps: { spacing: 3, offsetX: 1, offsetY: 2 },
  theme: { wall: 'wallpaper' },
  objects: [{ x: 2, y: 0, note: 'rules', name: '당직 시 주의사항' }],
  doors: [
    { x: 0, y: 5, to: 'cafeteria', spawn: { x: 8.5, y: 3.5, angle: Math.PI } },
    { id: 'office-b1', x: 13, y: 5, to: 'b1a', toDoor: 'b1a-office', label: '계단' },
  ],
};
