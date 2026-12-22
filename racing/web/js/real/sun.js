// 太陽與空氣：必須和 tools/real/bake_plants.py 一致（植物的光影是照這顆太陽算好的）
import * as THREE from 'three';

export const SUN_AZ = 62, SUN_EL = 36; // 度；方位從 +z 往 +x
export const U_SUN = 0.595; // 太陽在天空貼圖的橫向位置
export const SUN_INTENSITY = 11, SUN_COLOR = [1, 0.95, 0.86];
export const HAZE = new THREE.Color(0.52, 0.56, 0.62), FOG_DENSITY = 0.00042;
const rad = THREE.MathUtils.degToRad;
export const sunDir = new THREE.Vector3(Math.cos(rad(SUN_EL)) * Math.sin(rad(SUN_AZ)), Math.sin(rad(SUN_EL)), Math.cos(rad(SUN_EL)) * Math.cos(rad(SUN_AZ)));
