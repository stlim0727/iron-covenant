import * as THREE from 'three';
import { clamp, damp, lerp } from './math.js';

const boxCache = new Map();
function boxGeo(w, h, d) {
  const key = `${w}|${h}|${d}`;
  if (!boxCache.has(key)) boxCache.set(key, new THREE.BoxGeometry(w, h, d));
  return boxCache.get(key);
}

export function makeMech({ team = 'enemy', scale = 1, variant = 0 } = {}) {
  const hostile = team === 'enemy';
  const primary = new THREE.MeshStandardMaterial({
    color: hostile ? 0x5c2a24 : 0x254758, metalness: 0.72, roughness: 0.48,
  });
  const secondary = new THREE.MeshStandardMaterial({
    color: hostile ? 0x27272b : 0x1a303c, metalness: 0.85, roughness: 0.4,
  });
  const trim = new THREE.MeshStandardMaterial({
    color: hostile ? 0xa0482d : 0x4a90a8, metalness: 0.65, roughness: 0.4,
  });
  const glow = new THREE.MeshStandardMaterial({
    color: hostile ? 0xff5533 : 0x64e0ff,
    emissive: hostile ? 0xff3a1a : 0x3ac8ff,
    emissiveIntensity: 2.4, metalness: 0.2, roughness: 0.3,
  });

  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const hipBlock = new THREE.Group();
  hipBlock.position.y = 4.35;
  root.add(hipBlock);

  function block(parent, w, h, d, x, y, z, mat) {
    const mesh = new THREE.Mesh(boxGeo(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  block(hipBlock, 2.7, 1.3, 1.8, 0, 0, 0, secondary);
  block(hipBlock, 3.0, 0.35, 1.9, 0, 0.7, 0, trim);
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.8, 0.7, 10), secondary);
  waist.position.y = 0.9;
  waist.castShadow = true;
  hipBlock.add(waist);

  // The torso pivots independently of the hips/legs, like a MechWarrior cockpit.
  const torso = new THREE.Group();
  torso.position.y = 5.35;
  root.add(torso);
  block(torso, 3.25, 2.5, 2.1, 0, 0.25, 0, primary);
  block(torso, 2.0, 0.75, 0.35, 0, 0.85, 1.12, secondary);
  block(torso, 1.25, 0.45, 0.16, 0, 0.85, 1.33, glow);

  const cockpit = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.62, 0.9), secondary);
  cockpit.position.set(0, 1.35, 0.46);
  cockpit.castShadow = true;
  torso.add(cockpit);
  block(torso, 1.25, 0.14, 0.16, 0, 1.45, 0.96, glow);
  block(torso, 0.42, 0.3, 0.5, -0.78, 1.26, -0.85, secondary);
  block(torso, 0.42, 0.3, 0.5, 0.78, 1.26, -0.85, secondary);

  block(torso, 5.6, 0.45, 1.1, 0, 1.45, -0.25, trim);
  for (const side of [-1, 1]) {
    block(torso, 0.9, 1.4, 1.35, side * 2.1, 0.45, 0, secondary);
    block(torso, 0.16, 0.8, 0.9, side * 2.57, 0.5, 0, glow);

    // Madcat-style boxy LRM racks perched over each shoulder.
    const rack = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.85, 1.65), secondary);
    rack.position.set(side * 2.75, 2.1, -0.3);
    rack.rotation.y = side * 0.18;
    rack.castShadow = true;
    torso.add(rack);
    for (let column = 0; column < 5; column++) {
      for (let row = 0; row < 2; row++) {
        block(torso, 0.3, 0.18, 0.18,
          side * 2.75 + (column - 2) * 0.39 * (side > 0 ? 1 : -1),
          2.3 + row * 0.25,
          -0.3 + 0.86 * Math.cos(side * 0.18), glow);
      }
    }
    block(torso, 0.2, 0.35, 1.5, side * 3.9, 1.9, -0.3, primary);
  }

  const legs = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 1.15, 4.5, 0);
    root.add(hip);
    block(hip, 1.45, 1.2, 1.6, 0, 0, 0, secondary);

    const upper = new THREE.Group();
    upper.position.y = -0.55;
    hip.add(upper);
    block(upper, 1.25, 2.0, 1.4, 0, -1.0, 0, primary);
    block(upper, 1.5, 0.3, 0.35, 0, -1.0, 0.78, trim);

    const knee = new THREE.Group();
    knee.position.y = -2.0;
    upper.add(knee);
    const kneeCap = new THREE.Mesh(new THREE.SphereGeometry(0.64, 8, 6), trim);
    kneeCap.scale.set(1, 0.8, 1.1);
    kneeCap.castShadow = true;
    knee.add(kneeCap);

    const lower = new THREE.Group();
    knee.add(lower);
    block(lower, 1.5, 1.7, 1.6, 0, -0.95, 0, secondary);
    block(lower, 1.7, 0.4, 1.0, 0, -1.6, 0.5, trim);

    const ankle = new THREE.Group();
    ankle.position.y = -1.85;
    lower.add(ankle);
    const foot = block(ankle, 2.0, 0.55, 3.2, 0, -0.15, 0.55, primary);
    block(ankle, 0.4, 0.3, 2.4, side * 0.8, -0.4, 0.55, secondary);
    foot.castShadow = true;

    legs.push({ hip, upper, knee, lower, ankle, side, phase: side > 0 ? 0 : Math.PI });
  }

  const arms = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 2.35, 1.1, 0);
    torso.add(shoulder);
    const pauldron = block(shoulder, 1.7, 1.55, 2.0, 0, 0, 0, primary);
    pauldron.castShadow = true;
    block(shoulder, 0.18, 0.9, 1.3, side * 0.9, 0.1, 0, glow);

    const elbow = new THREE.Group();
    elbow.position.y = -1.35;
    shoulder.add(elbow);
    block(elbow, 1.0, 2.0, 1.15, 0, -1.0, 0, secondary);

    const wrist = new THREE.Group();
    wrist.position.y = -2.0;
    elbow.add(wrist);
    block(wrist, 1.2, 0.9, 1.2, 0, -0.4, 0, primary);

    if (side > 0) {
      const weapon = new THREE.Group();
      weapon.position.set(0, -0.55, 0.45);
      wrist.add(weapon);
      block(weapon, 0.85, 0.65, 4.8, 0, 0, 1.8, secondary);
      block(weapon, 1.0, 0.3, 1.1, 0, 0.35, 1.1, trim);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 3.0, 10), secondary);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, 0, 4.8);
      weapon.add(barrel);
      const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.3, 10), glow);
      muzzle.rotation.x = Math.PI / 2;
      muzzle.position.set(0, 0, 6.2);
      weapon.add(muzzle);
      arms.push({ shoulder, elbow, wrist, side, weapon, muzzle });
    } else {
      const shield = block(wrist, 0.45, 2.9, 2.5, -0.8, -0.5, 0.3, secondary);
      block(wrist, 0.1, 2.0, 0.3, -1.05, -0.5, 0.3, trim);
      shield.castShadow = true;
      arms.push({ shoulder, elbow, wrist, side, shield });
    }
  }

  return {
    root, hipBlock, torso, legs, arms, materials: { primary, secondary, trim, glow },
  };
}

export class MechAnimator {
  constructor(rig) {
    this.rig = rig;
    this.stride = 0;
    this.recoil = 0;
  }

  update(dt, speed, maxSpeed, aimPitch = 0, aiming = false) {
    const normalized = clamp(speed / maxSpeed, 0, 1);
    this.stride += dt * (0.35 + normalized * 1.05);
    const bob = Math.sin(this.stride * 2) * 0.025 * normalized;
    this.rig.torso.position.y = damp(this.rig.torso.position.y, 5.35 + bob, 4.5, dt);
    this.rig.hipBlock.position.y = damp(this.rig.hipBlock.position.y, 4.35 + bob * 0.45, 4, dt);
    this.rig.torso.rotation.z = damp(this.rig.torso.rotation.z, Math.sin(this.stride) * 0.012 * normalized, 3.5, dt);
    this.rig.torso.rotation.x = damp(this.rig.torso.rotation.x, aimPitch * 0.11 + (aiming ? 0.025 : 0), 3.2, dt);
    this.rig.torso.position.z = damp(this.rig.torso.position.z, -this.recoil * 0.28, 4, dt);
    this.recoil = damp(this.recoil, 0, 3.5, dt);

    for (const leg of this.rig.legs) {
      const wave = Math.sin(this.stride + leg.phase);
      const lift = Math.max(0, wave);
      const reach = Math.cos(this.stride + leg.phase) * 0.32 * normalized;
      leg.hip.rotation.x = damp(leg.hip.rotation.x, reach + this.recoil * 0.06, 5.5, dt);
      leg.upper.rotation.x = damp(leg.upper.rotation.x, -reach * 0.4 - lift * 0.22 * normalized, 5, dt);
      leg.knee.rotation.x = damp(leg.knee.rotation.x, lift * 0.5 * normalized + 0.08, 5, dt);
      leg.ankle.rotation.x = damp(leg.ankle.rotation.x, -lift * 0.18 * normalized, 4.5, dt);
      leg.hip.position.y = damp(leg.hip.position.y, 4.5 - lift * 0.09 * normalized, 4, dt);
    }
    for (const arm of this.rig.arms) {
      const swing = Math.sin(this.stride + arm.side * Math.PI * 0.5) * 0.08 * normalized;
      arm.shoulder.rotation.x = damp(arm.shoulder.rotation.x, aiming ? -0.07 : swing, 4.5, dt);
      arm.shoulder.rotation.z = damp(arm.shoulder.rotation.z, arm.side > 0 ? 0.1 : -0.12, 4, dt);
      arm.elbow.rotation.x = damp(arm.elbow.rotation.x, aiming ? -0.1 : 0.08 + swing * 0.3, 4, dt);
      arm.wrist.rotation.x = damp(arm.wrist.rotation.x, aiming ? -0.09 : 0.04, 4, dt);
    }
  }

  fire() { this.recoil = 1; }
}
