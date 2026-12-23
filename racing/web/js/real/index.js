// 寫實畫面模組的入口
export const REAL_TEX = ['sky.webp', 'trees1.webp', 'trees2.webp', 'asphalt_d.jpg', 'asphalt_n.jpg', 'asphalt2_d.jpg', 'grass_d.jpg', 'grass_n.jpg',
  'meadow_d.jpg', 'gravel_d.jpg', 'gravel_n.jpg', 'concrete_d.jpg', 'concrete_n.jpg', 'people_d.webp', 'people_n.webp'];
export const HANDS = 'assets/real/hands.gltf.json';

export { photorealMaterials, weatherBuildings } from './ground.js';
export { placePeople, buildBanks } from './people.js';
export { photorealSky } from './sky.js';
export { plantVegetation } from './plants.js';
export { FilmComposer } from './film.js';
export { DriverRig } from './driver.js';
export { buildLamps, makeHalo } from './lamps.js';
export { standLines, buildWarm } from './warm.js';
export { RainField, rainTime } from './rain.js';
export { Spray } from './spray.js';
export { setRain } from './sun.js';
