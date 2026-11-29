import * as THREE from 'three';
import { mulberry32 } from '../math.js';

const TILE = 128;
const SIZE = TILE * 2;

function makeAtlas() {
  const color = new Uint8Array(SIZE * SIZE * 4);
  const windows = new Uint8Array(SIZE * SIZE * 4);
  const walls = [
    [52, 76, 104], [166, 160, 145], [96, 112, 126], [78, 84, 92],
  ];
  for (let tile = 0; tile < 4; tile++) {
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const windowX = x % 24, windowY = y % 24;
      const isWindow = tile !== 3 && windowX >= 4 && windowX < 19 && windowY >= 5 && windowY < 19;
      const isFrame = tile !== 3 && (windowX < 2 || windowY < 2);
      const isRooftopUnit = tile === 3 && x > 37 && x < 91 && y > 38 && y < 87;
      const lit = isWindow && ((Math.floor(x / 24) * 7 + Math.floor(y / 24) * 11 + tile * 13) % 5 < 2);
      const wall = walls[tile];
      const px = (x + (tile % 2) * TILE + (y + Math.floor(tile / 2) * TILE) * SIZE) * 4;
      const rgb = isRooftopUnit ? [121, 128, 132] : isWindow
        ? (lit ? [132, 160, 184] : [38, 58, 75])
        : isFrame ? wall.map(v => Math.min(255, v + 24)) : wall;
      color.set([...rgb, 255], px);
      windows.set(lit ? [90, 74, 46, 255] : [0, 0, 0, 255], px);
    }
  }
  const texture = (data, colorSpace) => {
    const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
    t.colorSpace = colorSpace;
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  return { map: texture(color, THREE.SRGBColorSpace), emissiveMap: texture(windows, THREE.SRGBColorSpace) };
}

function boxPart(width, height, depth, bottom, tile, x = 0, z = 0) {
  const g = new THREE.BoxGeometry(width, height, depth);
  const u = tile % 2, v = Math.floor(tile / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const face = Math.floor(i / 4);
    const isTop = face === 2;
    uv.setXY(i, (u + (isTop ? 3 / 2 : uv.getX(i) / 2)) / 2,
      (v + (isTop ? 3 / 2 : uv.getY(i) / 2)) / 2);
  }
  g.translate(x, bottom + height / 2, z);
  return g;
}

function roofRim(width, depth, bottom, height = 0.03) {
  return [
    boxPart(width, height, 0.05, bottom, 3, 0, -depth / 2),
    boxPart(width, height, 0.05, bottom, 3, 0, depth / 2),
    boxPart(0.05, height, depth, bottom, 3, -width / 2),
    boxPart(0.05, height, depth, bottom, 3, width / 2),
  ];
}

function mergeParts(parts) {
  const merged = new THREE.BufferGeometry();
  const positions = [], normals = [], uvs = [], indices = [];
  let offset = 0;
  for (const part of parts) {
    const p = part.attributes.position, n = part.attributes.normal, uv = part.attributes.uv;
    positions.push(...p.array); normals.push(...n.array); uvs.push(...uv.array);
    for (const index of part.index.array) indices.push(index + offset);
    offset += p.count;
    part.dispose();
  }
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  return merged;
}

export function createBuildingAssets() {
  const atlas = makeAtlas();
  const material = new THREE.MeshStandardMaterial({
    map: atlas.map, emissive: 0xffffff, emissiveMap: atlas.emissiveMap,
    emissiveIntensity: 0.28, roughness: 0.72, metalness: 0.12,
  });
  const parts = [
    [boxPart(1, 0.8, 1, 0, 0), boxPart(0.9, 0.2, 0.9, 0.8, 3), ...roofRim(0.9, 0.9, 0.98)],
    [boxPart(1, 0.1, 1, 0, 3), boxPart(0.86, 0.82, 0.86, 0.1, 1),
      boxPart(0.35, 0.08, 0.3, 0.92, 3), ...roofRim(0.86, 0.86, 0.92)],
    [boxPart(1, 0.16, 1, 0, 2), boxPart(0.88, 0.66, 0.88, 0.16, 0),
      boxPart(0.62, 0.16, 0.62, 0.82, 3), ...roofRim(0.88, 0.88, 0.82)],
    [boxPart(1, 0.55, 1, 0, 1), boxPart(0.78, 0.36, 0.78, 0.55, 2),
      boxPart(0.42, 0.09, 0.38, 0.91, 3), ...roofRim(0.78, 0.78, 0.91)],
  ];
  const geometries = parts.map(mergeParts);
  return { material, geometries, dispose() {
    atlas.map.dispose(); atlas.emissiveMap.dispose();
    material.dispose(); geometries.forEach(g => g.dispose());
  } };
}

export function createDistrictBuildings(group, district, heightAt, options = {}) {
  const assets = createBuildingAssets();
  const random = mulberry32(options.seed ?? 2026);
  const records = district.lots.map(lot => {
    const yaw = Math.round(lot.rotationY / (Math.PI / 2)) * (Math.PI / 2);
    const width = lot.width * (0.82 + random() * 0.16);
    const depth = lot.depth * (0.82 + random() * 0.16);
    return { ...lot, yaw, width, depth,
      base: heightAt(lot.x, lot.z) - 0.5,
      color: new THREE.Color().setHSL(0.55 + random() * 0.1, 0.18 + random() * 0.25, 0.72 + random() * 0.2),
    };
  });
  const batches = assets.geometries.map((geometry, archetype) => {
    const instances = records.filter(record => record.archetype === archetype);
    instances.forEach(record => { record.batch = archetype; });
    if (!instances.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, assets.material, instances.length);
    mesh.name = `seoul-buildings-${archetype}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const dummy = new THREE.Object3D();
    instances.forEach((record, index) => {
      dummy.position.set(record.x, record.base, record.z);
      dummy.rotation.y = record.yaw;
      dummy.scale.set(record.width, record.height, record.depth);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, record.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    group.add(mesh);
    return mesh;
  }).filter(Boolean);
  return { assets, records, batches };
}
