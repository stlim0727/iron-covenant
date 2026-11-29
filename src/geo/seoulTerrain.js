import { wgs84ToEnu, enuToWgs84 } from './geodesy.js';
import { createTerrariumProvider } from '../../vendor/flightsim-core/terrain/TerrariumElevationProvider.js';
import { resolveGroundHeight } from '../../vendor/flightsim-core/terrain/TerrainProvider.js';
import { fbm } from '../math.js';

export const SEOUL = Object.freeze({ lat: 37.5665, lon: 126.978, height: 38 });
export const SEOUL_TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

function tileLoader(timeoutMs = 6000) {
  const cache = new Map();
  return async (z, x, y) => {
    const key = `${z}/${x}/${y}`;
    if (cache.has(key)) return cache.get(key);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = SEOUL_TILE_URL.replace('{z}', z).replace('{x}', x).replace('{y}', y);
      const response = await fetch(url, { mode: 'cors', signal: controller.signal });
      if (!response.ok) throw new Error(`Terrarium tile ${response.status}`);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 256;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close?.();
      const rgba = ctx.getImageData(0, 0, 256, 256).data;
      if (cache.size >= 24) cache.delete(cache.keys().next().value);
      cache.set(key, rgba);
      return rgba;
    } finally {
      clearTimeout(timer);
    }
  };
}

function proceduralSeoul(x, z) {
  const ridge = fbm(x * 0.0016 + 11, z * 0.0016 - 7, 4) - 0.5;
  const detail = fbm(x * 0.006 - 3, z * 0.006 + 5, 3) - 0.5;
  return ridge * 26 + detail * 4.5;
}

export function createSeoulGround(options = {}) {
  const anchor = options.anchor || SEOUL;
  const toWgs84 = (x, z) => {
    const point = enuToWgs84(x, -z, 0, anchor);
    return { lat: point.latitude, lon: point.longitude };
  };
  let provider = null;
  try {
    provider = createTerrariumProvider({
      toWgs84,
      loadTile: tileLoader(),
      zoom: options.zoom ?? 14,
      maxTiles: 24,
      prefetchRadius: 1,
      simOffset: { x: 0, z: 0 },
      flatZones: options.flatZones ?? [],
    });
  } catch (error) {
    console.warn('Terrarium provider unavailable; using procedural Seoul terrain.', error);
  }
  const height = resolveGroundHeight(() => provider, proceduralSeoul);
  return {
    provider,
    toWgs84,
    fromWgs84(lat, lon) {
      const enu = wgs84ToEnu(lat, lon, anchor);
      return { x: enu.east, z: -enu.north };
    },
    heightAt(x, z) { return height(x, z); },
    isReady(x, z) { return Boolean(provider?.isReady(x, z)); },
    update(x, z) { provider?.update?.(x, z); },
    dispose() { provider?.dispose?.(); },
  };
}
