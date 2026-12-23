// 太陽與空氣：必須和 tools/real/bake_plants.py 一致（植物的光影是照這顆太陽算好的）
import * as THREE from 'three';

export const SUN_AZ = 62, SUN_EL = 36; // 度；方位從 +z 往 +x
export const U_SUN = 0.595; // 太陽在天空貼圖的橫向位置
export let SUN_INTENSITY = 11, SUN_COLOR = [1, 0.95, 0.86];
export const HAZE = new THREE.Color(0.52, 0.56, 0.62);
export let FOG_DENSITY = 0.00042;
export let RAIN = false; // 雨夜：載入時決定，換天氣要重新載入
export let BAKED = 1; // 植物的光影是照白天太陽烘好的，夜裡整體壓暗
/** 建立任何材質之前呼叫：太陽換成高處的泛光燈，空氣變成帶水氣的深灰 */
export function setRain() {
  RAIN = true; BAKED = 0.075;
  SUN_INTENSITY = 1.35; SUN_COLOR = [0.86, 0.94, 1];
  HAZE.setRGB(0.013, 0.0148, 0.0175); FOG_DENSITY = 0.0019;
}
const rad = THREE.MathUtils.degToRad;
export const sunDir = new THREE.Vector3(Math.cos(rad(SUN_EL)) * Math.sin(rad(SUN_AZ)), Math.sin(rad(SUN_EL)), Math.cos(rad(SUN_EL)) * Math.cos(rad(SUN_AZ)));
