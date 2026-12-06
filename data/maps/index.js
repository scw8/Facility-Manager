// 게임에 쓰이는 맵 목록. 새 맵을 만들면 여기에 등록한다.

import underground from './underground.js';
import office from './office.js';
import cafeteria from './cafeteria.js';
import home from './home.js';
import units from './units.js';

export const MAP_DATA = [...underground, office, cafeteria, home, ...units];

// 게임은 집에서 일어나며 시작한다
export const START_MAP_ID = 'home';
