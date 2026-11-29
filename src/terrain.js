import * as THREE from 'three';
import { fbm, mulberry32, seededRange } from './math.js';
import { createSeoulGround } from './geo/seoulTerrain.js';
import { planDistrict } from './urban/district.js';
import { createDistrictBuildings } from './urban/buildings.js';

const GROUND = 220;
const palette = {
  metal: 0x26333b, metalDark: 0x1d2730, concrete: 0x39434a, rust: 0x6d3b27,
  stripe: 0xd7a341, cyan: 0x3bd4ff, lava: 0xff6b2c, stone: 0x55535e,
};

function box(group, w, h, d, x, y, z, material, rotationY = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.rotation.y = rotationY;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

function materials() {
  return {
    metal: new THREE.MeshStandardMaterial({ color: palette.metal, metalness: 0.72, roughness: 0.55 }),
    dark: new THREE.MeshStandardMaterial({ color: palette.metalDark, metalness: 0.65, roughness: 0.7 }),
    concrete: new THREE.MeshStandardMaterial({ color: palette.concrete, metalness: 0.08, roughness: 0.95 }),
    rust: new THREE.MeshStandardMaterial({ color: palette.rust, metalness: 0.4, roughness: 0.8 }),
    stone: new THREE.MeshStandardMaterial({ color: palette.stone, metalness: 0.05, roughness: 1 }),
    stripe: new THREE.MeshStandardMaterial({ color: palette.stripe, metalness: 0.45, roughness: 0.5 }),
    light: new THREE.MeshStandardMaterial({ color: palette.cyan, emissive: palette.cyan, emissiveIntensity: 1.4 }),
    lava: new THREE.MeshStandardMaterial({ color: palette.lava, emissive: palette.lava, emissiveIntensity: 1.1, roughness: 0.4 }),
  };
}

function perimeter(group, mats) {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(GROUND, 14, 2), mats.dark);
  wall.position.set(0, 7, -GROUND / 2);
  wall.receiveShadow = true;
  group.add(wall);
  for (let i = 0; i < 24; i++) {
    const x = -100 + i * 8.7;
    const p = new THREE.Mesh(new THREE.BoxGeometry(5, 1.2, 0.3), i % 3 === 0 ? mats.stripe : mats.light);
    p.position.set(x, 9, -GROUND / 2 + 1.2);
    group.add(p);
  }
  for (const side of [-1, 1]) {
    box(group, 2, 10, GROUND, side * GROUND / 2, 5, 0, mats.dark);
  }
}

function scatterDebris(group, mats, count, random, radius = 100) {
  for (let i = 0; i < count; i++) {
    const x = seededRange(random, -radius, radius);
    const z = seededRange(random, -radius, radius);
    const h = seededRange(random, 0.3, 1.4);
    box(group, seededRange(random, 0.7, 2.6), h, seededRange(random, 0.7, 2.4),
      x, h / 2, z, random() > 0.5 ? mats.rust : mats.concrete, random() * Math.PI);
  }
}

export class Terrain {
  constructor(scene, type) {
    this.type = type;
    this.group = new THREE.Group();
    this.obstacles = [];
    this.spawnPoints = [];
    this.random = mulberry32({ hills: 11, city: 29, dungeon: 47, seoul: 71 }[type]);
    this.terrainReady = false;
    this.urban = null;
    this.ground = type === 'seoul' ? createSeoulGround() : null;
    this.mats = materials();
    scene.add(this.group);

    this.ambient = { color: 0x8397a8, intensity: 1.35, fog: 0x98a9b4, fogNear: 32, fogFar: 155 };
    this.buildFlat();
    if (type === 'hills') this.buildHills();
    if (type === 'city') this.buildCity();
    if (type === 'dungeon') this.buildDungeon();
    if (type === 'seoul') this.buildSeoul();
    this.setLighting(scene);
  }

  buildFlat() {
    const plane = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND, GROUND, 1, 1),
      this.mats.concrete
    );
    plane.rotation.x = -Math.PI / 2;
    plane.receiveShadow = true;
    this.group.add(plane);
    perimeter(this.group, this.mats);
  }

  setLighting(scene) {
    if (this.type === 'seoul') {
      this.ambient = { color: 0xc1d6e4, intensity: 1.85, fog: 0xb6c7d1, fogNear: 60, fogFar: 230 };
    } else if (this.type === 'dungeon') {
      this.ambient = { color: 0x9099b2, intensity: 1.45, fog: 0x1d1a26, fogNear: 26, fogFar: 110 };
    } else if (this.type === 'city') {
      this.ambient = { color: 0x8aa0b8, intensity: 1.5, fog: 0x8a9ba8, fogNear: 40, fogFar: 170 };
    } else {
      this.ambient = { color: 0xb2b8a6, intensity: 1.7, fog: 0xa9b7b4, fogNear: 55, fogFar: 200 };
    }
  }

  addObstacle(x, z, width, depth, height, material, rotationY = 0) {
    const mesh = box(this.group, width, height, depth, x, height / 2, z, material, rotationY);
    this.obstacles.push({ x, z, width, depth, height, rotationY, mesh });
    return mesh;
  }

  addSpawn(x, z) { this.spawnPoints.push(new THREE.Vector3(x, 0, z)); }

  buildSeoul() {
    const segments = 72;
    const geo = new THREE.PlaneGeometry(GROUND, GROUND, segments, segments);
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x46554e, roughness: 0.98 }));
    this.ambient = { color: 0xc1d6e4, intensity: 1.85, fog: 0xb6c7d1, fogNear: 60, fogFar: 230 };
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
    this.groundGeometry = geo;
    this.groundSegments = segments;
    this.groundMesh = ground;
    this.terrainReady = true;
    this.sampleGround();

    const district = planDistrict((x, z) => this.heightAt(x, z), {
      radius: 96, spacing: 22, roadWidth: 8, lotSize: 13, sampleStep: 4,
      maxGrade: 0.8, maxCrossSlope: 0.9, maxLotSlope: 0.9, maxFoundation: 12,
    });
    this.urban = createDistrictBuildings(this.group, district, (x, z) => this.heightAt(x, z));
    for (const lot of this.urban.records) {
      const proxy = new THREE.Mesh(
        new THREE.BoxGeometry(lot.width, lot.height, lot.depth),
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false })
      );
      proxy.position.set(lot.x, lot.base + lot.height / 2, lot.z);
      proxy.rotation.y = lot.yaw;
      proxy.userData.buildingCover = true;
      proxy.visible = true;
      proxy.layers.disable(0);
      proxy.layers.enable(1);
      this.group.add(proxy);
      this.obstacles.push({
        x: lot.x, z: lot.z, width: lot.width, depth: lot.depth,
        height: lot.height, base: lot.base, rotationY: lot.yaw, mesh: proxy,
        cover: true,
      });
    }
    const roadMat = new THREE.MeshStandardMaterial({ color: 0x34393d, roughness: 0.95 });
    for (const polygon of district.polygons) {
      const xs = polygon.map(p => p.x), zs = polygon.map(p => p.z);
      const width = Math.max(...xs) - Math.min(...xs);
      const depth = Math.max(...zs) - Math.min(...zs);
      const road = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), roadMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set((Math.max(...xs) + Math.min(...xs)) / 2,
        this.heightAt((Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2) + 0.08,
        (Math.max(...zs) + Math.min(...zs)) / 2);
      road.receiveShadow = true;
      this.group.add(road);
    }
    const coverSpots = [[-46, -36], [42, 38], [-38, 48], [54, -44], [0, 62], [0, -64]];
    for (const [x, z] of coverSpots) {
      this.addObstacle(x, z, 5, 3.2, 2.8, this.mats.concrete, (x + z) * 0.02);
      this.addSpawn(x * 1.15, z * 1.15);
    }
    perimeter(this.group, this.mats);
  }

  sampleGround() {
    if (!this.groundGeometry || !this.ground) return;
    const pos = this.groundGeometry.attributes.position;
    const previousReady = this.terrainReady;
    let ready = 0;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = -pos.getY(i);
      const height = this.ground.heightAt(x, z);
      if (this.ground.isReady(x, z)) ready++;
      pos.setZ(i, height);
    }
    pos.needsUpdate = true;
    this.groundGeometry.computeVertexNormals();
    const readyRatio = ready / pos.count;
    const readyNow = readyRatio > 0.5;
    if (previousReady !== readyNow) this.terrainReady = readyNow;
  }

  buildHills() {
    const segments = 56;
    const geo = new THREE.PlaneGeometry(GROUND, GROUND, segments, segments);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      const large = fbm(x * 0.008 + 4, y * 0.008 - 2, 5);
      const ridge = Math.pow(Math.abs(fbm(x * 0.014 - 8, y * 0.014 + 5, 3) - 0.5) * 2, 2);
      let h = large * 24 + ridge * 14 - 4;
      const flat = Math.max(0, 1 - Math.hypot(x, y) / 34);
      h *= 1 - flat;
      pos.setZ(i, h);
    }
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x4c5948, roughness: 1, metalness: 0.02 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.group.add(ground);
    this.groundGeometry = geo;
    this.groundSegments = segments;
    this.groundMesh = ground;

    const rock = new THREE.MeshStandardMaterial({ color: 0x4b4b47, roughness: 1, flatShading: true });
    const concrete = this.mats.concrete;
    const positions = [[-46, -38], [38, -42], [58, 28], [-52, 44], [0, 70], [-68, 8]];
    for (const [x, z] of positions) {
      this.addObstacle(x, z, 10, 12, 8, rock, this.random() * 0.5);
      this.addSpawn(x + 12, z + 7);
    }
    for (const [x, z] of [[-22, -18], [24, -16], [-26, 24], [20, 28], [0, -30], [0, 32], [-48, -8], [50, 10]]) {
      this.addObstacle(x, z, 9, 3.2, 8.5, this.mats.metal, (x + z) * 0.01);
      this.addObstacle(x + 4, z + 3, 3, 3, 4.2, this.mats.rust, 0.4);
    }
    for (let i = 0; i < 20; i++) {
      const x = seededRange(this.random, -85, 85), z = seededRange(this.random, -85, 85);
      if (Math.hypot(x, z) < 18) continue;
      this.addObstacle(x, z, seededRange(this.random, 5, 9), seededRange(this.random, 3, 6),
        seededRange(this.random, 7, 12), this.random() > 0.5 ? rock : concrete, this.random() * 3);
    }
    for (let i = 0; i < 35; i++) {
      const x = seededRange(this.random, -95, 95), z = seededRange(this.random, -95, 95);
      const r = seededRange(this.random, 1.2, 3.4);
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 0), rock);
      mesh.position.set(x, r * 0.35 + this.heightAt(x, z) * 0.4, z);
      mesh.rotation.set(this.random() * 2, this.random() * 2, this.random() * 2);
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(18, 18, 0.2, 40), new THREE.MeshStandardMaterial({ color: 0x3b4544, metalness: 0.3, roughness: 0.9 }));
    pad.position.y = 0.11;
    pad.receiveShadow = true;
    this.group.add(pad);
  }

  buildCity() {
    const windowMat = new THREE.MeshStandardMaterial({ color: 0xf3c869, emissive: 0xff9d3c, emissiveIntensity: 0.9 });
    const darkGlass = new THREE.MeshStandardMaterial({ color: 0x14222d, metalness: 0.85, roughness: 0.25 });
    const grid = [[-34, -35], [0, -43], [34, -35], [-43, 0], [43, 0], [-36, 38], [0, 45], [36, 38], [-16, -12], [18, -14]];
    for (const [x, z] of grid) {
      if (Math.hypot(x, z) < 18) continue;
      const w = seededRange(this.random, 12, 19);
      const d = seededRange(this.random, 12, 19);
      const h = seededRange(this.random, 16, 42);
      const b = box(this.group, w, h, d, x, h / 2, z, this.mats.concrete);
      this.obstacles.push({ x, z, width: w, depth: d, height: h, rotationY: 0, mesh: b });
      const bands = Math.floor(h / 5);
      for (let floor = 1; floor < bands; floor++) {
        const y = floor * 5;
        for (let side = 0; side < 2; side++) {
          const strip = box(this.group, w - 2, 1.3, 0.15, x, y, z + (side ? 1 : -1) * (d / 2 + 0.09),
            this.random() > 0.6 ? windowMat : darkGlass);
          strip.castShadow = false;
        }
      }
      box(this.group, w + 1, 0.7, d + 1, x, h + 0.35, z, this.mats.metal);
      this.addSpawn(x * 1.25, z * 1.25);
    }
    for (const [x, z] of [[-22, -22], [22, -22], [-22, 22], [22, 22], [0, -24], [0, 24], [-28, 0], [28, 0]]) {
      this.addObstacle(x, z, 11, 3, 9, this.mats.metal, (x * z) > 0 ? 0.25 : -0.25);
      box(this.group, 11, 0.25, 3.2, x, 9.15, z, this.mats.stripe);
    }
    for (let i = 0; i < 26; i++) {
      const x = seededRange(this.random, -82, 82), z = seededRange(this.random, -82, 82);
      if (Math.hypot(x, z) < 20) continue;
      const w = seededRange(this.random, 2.8, 6.5), h = seededRange(this.random, 7, 12);
      this.addObstacle(x, z, w, w, h, this.random() > 0.55 ? this.mats.rust : this.mats.concrete, this.random() * 3);
      if (this.random() > 0.5) box(this.group, w + 0.2, 0.3, w + 0.2, x, h + 0.15, z, this.mats.dark);
    }
    scatterDebris(this.group, this.mats, 50, this.random, 95);
    for (let i = 0; i < 10; i++) {
      const x = seededRange(this.random, -85, 85), z = seededRange(this.random, -85, 85);
      if (Math.hypot(x, z) < 25) continue;
      const lamp = new THREE.PointLight(0xffb45c, 12, 28, 2);
      lamp.position.set(x, 9, z);
      this.group.add(lamp);
      box(this.group, 0.4, 9, 0.4, x, 4.5, z, this.mats.metal);
      box(this.group, 1.8, 0.25, 1.8, x, 9, z, this.mats.stripe);
    }
  }

  buildDungeon() {
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x413c47, roughness: 1 });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(GROUND, GROUND), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    this.group.add(floor);
    const random = this.random;
    const rooms = [[0, 0, 34], [-42, -40, 26], [44, -38, 26], [-44, 42, 26], [44, 42, 28], [0, -62, 24]];
    for (const [cx, cz, size] of rooms) {
      const half = size / 2;
      const wallH = 11;
      const sections = [
        [cx, cz - half, size, 2.4], [cx, cz + half, size, 2.4],
        [cx - half, cz, 2.4, size], [cx + half, cz, 2.4, size],
      ];
      for (const [x, z, w, d] of sections) {
        const mesh = box(this.group, w, wallH, d, x, wallH / 2, z, this.mats.stone);
        this.obstacles.push({ x, z, width: w, depth: d, height: wallH, rotationY: 0, mesh });
      }
      if (cx !== 0 || cz !== 0) this.addSpawn(cx, cz);
      for (let i = 0; i < 9; i++) {
        const x = cx + seededRange(random, -half + 5, half - 5);
        const z = cz + seededRange(random, -half + 5, half - 5);
        if (Math.hypot(x, z) < 12) continue;
        const h = seededRange(random, 7.5, 10);
        const w = seededRange(random, 3, 5);
        this.addObstacle(x, z, w, w, h, random() > 0.55 ? this.mats.stone : this.mats.rust, random() * 0.5);
      }
      for (const side of [-1, 1]) {
        this.addObstacle(cx + side * (half - 8), cz, 2.2, 2.2, 9, this.mats.stone);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.5, 8), this.mats.stone);
        cap.position.set(cx + side * (half - 8), 9.2, cz);
        this.group.add(cap);
      }
      const brazier = new THREE.PointLight(0xff8a4a, 42, 44, 1.6);
      brazier.position.set(cx, 3.5, cz - half + 4);
      this.group.add(brazier);
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 0.7, 0.8, 10), this.mats.lava);
      bowl.position.set(cx, 2.6, cz - half + 4);
      this.group.add(bowl);
    }
    const corridors = [[-25, -40, 34, 6], [25, -40, 34, 6], [-25, 41, 34, 6], [25, 41, 34, 6], [0, -51, 6, 22]];
    for (const [x, z, w, d] of corridors) {
      box(this.group, w, 0.3, d, x, 0.15, z, this.mats.metal);
    }
    for (let i = 0; i < 22; i++) {
      const x = seededRange(random, -90, 90), z = seededRange(random, -90, 90);
      if (Math.hypot(x, z) < 20) continue;
      const h = seededRange(random, 10, 22);
      const w = seededRange(random, 6, 12);
      this.addObstacle(x, z, w, w, h, this.mats.stone, random() * 0.4);
    }
  }

  heightAt(x, z) {
    if (!this.groundGeometry || (this.type !== 'hills' && this.type !== 'seoul')) return 0;
    const segments = this.groundSegments;
    const gridX = (x / GROUND + 0.5) * segments;
    const gridZ = (-z / GROUND + 0.5) * segments;
    const col = Math.floor(gridX), row = Math.floor(gridZ);
    if (col < 0 || col >= segments || row < 0 || row >= segments) return 0;
    const pos = this.groundGeometry.attributes.position;
    const a = row * (segments + 1) + col;
    const h00 = pos.getZ(a), h10 = pos.getZ(a + 1);
    const h01 = pos.getZ(a + segments + 1), h11 = pos.getZ(a + segments + 2);
    const fx = gridX - col, fz = gridZ - row;
    return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz
      : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
  }

  update(dt) {
    if (this.type !== 'seoul' || !this.ground) return;
    this.ground.update(0, 0);
    this.refreshTimer = (this.refreshTimer ?? 0) - dt;
    if (this.refreshTimer > 0) return;
    this.refreshTimer = 1.2;
    const before = this.terrainReady;
    this.sampleGround();
    if (this.urban) {
      for (const lot of this.urban.records) {
        const height = this.heightAt(lot.x, lot.z);
        lot.base = height - 0.5;
      }
      for (const obstacle of this.obstacles) {
        if (!obstacle.cover) continue;
        obstacle.base = this.heightAt(obstacle.x, obstacle.z) - 0.5;
        obstacle.mesh.position.y = obstacle.base + obstacle.height / 2;
      }
      const dummy = new THREE.Object3D();
      const seen = [0, 0, 0, 0];
      for (const record of this.urban.records) {
        const mesh = this.urban.batches[record.batch];
        if (!mesh) continue;
        dummy.position.set(record.x, record.base, record.z);
        dummy.rotation.y = record.yaw;
        dummy.scale.set(record.width, record.height, record.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(seen[record.batch]++, dummy.matrix);
      }
      for (const mesh of this.urban.batches) mesh.instanceMatrix.needsUpdate = true;
    }
    if (before !== this.terrainReady && this.onTerrainReady) this.onTerrainReady(this.terrainReady);
  }

  resolveMove(position, radius, playerHeight = 3.4) {
    const limit = GROUND / 2 - 4;
    position.x = Math.max(-limit, Math.min(limit, position.x));
    position.z = Math.max(-limit, Math.min(limit, position.z));
    for (const o of this.obstacles) {
      if (o.height < 1.5) continue;
      const angle = -o.rotationY;
      const dx = position.x - o.x, dz = position.z - o.z;
      const lx = dx * Math.cos(angle) - dz * Math.sin(angle);
      const lz = dx * Math.sin(angle) + dz * Math.cos(angle);
      const hw = o.width / 2 + radius, hd = o.depth / 2 + radius;
      if (Math.abs(lx) < hw && Math.abs(lz) < hd) {
        const pushX = hw - Math.abs(lx), pushZ = hd - Math.abs(lz);
        if (pushX < pushZ) {
          const sign = Math.sign(lx) || 1;
          position.x += Math.cos(o.rotationY) * pushX * sign;
          position.z -= Math.sin(o.rotationY) * pushX * sign;
        } else {
          const sign = Math.sign(lz) || 1;
          position.x += Math.sin(o.rotationY) * pushZ * sign;
          position.z += Math.cos(o.rotationY) * pushZ * sign;
        }
      }
    }
    position.y = Math.max(position.y, this.heightAt(position.x, position.z));
  }

  hasLineOfSight(from, to) {
    const direction = to.clone().sub(from);
    const distance = direction.length();
    if (distance < 0.01) return true;
    direction.normalize();
    const raycaster = new THREE.Raycaster(from, direction, 0.1, distance - 0.4);
    raycaster.layers.enable(1);
    for (const obstacle of this.obstacles) {
      if (!obstacle.mesh) continue;
      obstacle.mesh.updateWorldMatrix(true, false);
      if (raycaster.intersectObject(obstacle.mesh, false).length) return false;
    }
    return true;
  }

  blocksLine(from, to) {
    return !this.hasLineOfSight(from, to);
  }
}
