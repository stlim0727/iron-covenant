import * as THREE from 'three';
import { clamp, damp, mulberry32 } from '../math.js';

const VIEW_RANGE = 170;
const AWARENESS_HALF_ANGLE = Math.PI * 0.42;

export class PilotAI {
  constructor(options = {}) {
    this.seed = options.seed ?? 7;
    this.random = mulberry32(this.seed);
    this.reaction = options.reaction ?? 0.45;
    this.aimError = options.aimError ?? 0.055;
    this.aggression = options.aggression ?? 0.75;
    this.memory = new Map();
    this.thinkTimer = this.random() * this.reaction;
    this.state = 'patrol';
    this.targetId = null;
    this.lastSeen = -Infinity;
    this.lastKnown = new THREE.Vector3();
    this.aimOffset = new THREE.Vector2();
    this.input = { forward: false, backward: false, left: false, right: false, sprint: false, fire: false };
    this.desiredYaw = 0;
    this.desiredPitch = 0;
    this.weaponTimer = 2 + this.random() * 4;
    this.coverTimer = 1 + this.random() * 2;
    this.strafeDir = this.random() > 0.5 ? 1 : -1;
  }

  canSee(from, target, terrain, now, facingYaw = this.yaw ?? 0) {
    const distance = from.distanceTo(target);
    if (distance > VIEW_RANGE) return false;
    const to = target.clone().sub(from);
    const facing = new THREE.Vector3(-Math.sin(facingYaw), 0, -Math.cos(facingYaw));
    if (facing.dot(to.clone().setY(0).normalize()) < Math.cos(AWARENESS_HALF_ANGLE)) return false;
    return terrain.hasLineOfSight(from.clone().add(new THREE.Vector3(0, 5.6, 0)), target.clone().add(new THREE.Vector3(0, 3.6, 0)));
  }

  chooseTarget(self, hostiles, terrain, now) {
    let best = null, bestScore = -Infinity;
    for (const hostile of hostiles) {
      if (hostile.hp <= 0 || hostile === self) continue;
      const point = PilotAI.targetPosition(hostile);
      if (!point) continue;
      const distance = self.position.distanceTo(point);
      const seen = this.canSee(self.position, point, terrain, now, self.yaw);
      const member = this.memory.get(hostile.uuid ?? hostile);
      if (!seen && (!member || now - member.time > 4)) continue;
      const score = (seen ? 60 : 18) - distance * 0.3 + (member ? 6 : 0);
      if (score > bestScore) { bestScore = score; best = hostile; }
    }
    return best;
  }

  think(self, hostiles, terrain, now) {
    const target = this.chooseTarget(self, hostiles, terrain, now);
    if (!target) {
      this.state = 'patrol';
      this.targetId = null;
      this.desiredYaw = self.yaw + (this.random() - 0.5) * 1.6;
      this.input.forward = true;
      this.input.backward = false;
      this.input.left = this.random() > 0.72;
      this.input.right = this.random() > 0.72;
      this.input.sprint = this.random() > 0.8;
      this.input.fire = false;
      if (Math.abs(self.position.x) > 88 || Math.abs(self.position.z) > 88) {
        const towardCenter = new THREE.Vector3(-self.position.x, 0, -self.position.z);
        this.desiredYaw = Math.atan2(-towardCenter.x, -towardCenter.z);
        this.input.forward = true;
        this.input.left = false;
        this.input.right = false;
      }
      return;
    }
    const point = PilotAI.targetPosition(target);
    this.targetId = target.uuid ?? target;
    if (this.canSee(self.position, point, terrain, now)) {
      this.lastSeen = now;
      this.lastKnown.copy(point);
    }
    const distance = self.position.distanceTo(this.lastKnown);
    this.aimDistance = Math.max(12, Math.min(150, distance));
    const dx = this.lastKnown.x - self.position.x;
    const dz = this.lastKnown.z - self.position.z;
    this.desiredYaw = Math.atan2(-dx, -dz);
    this.desiredPitch = clamp(-Math.atan2((target.flying ? 8 : 4) - 5.4, Math.max(distance, 1)), -0.35, 0.35);
    this.aimOffset.set((this.random() - 0.5) * this.aimError, (this.random() - 0.5) * this.aimError * 0.5);

    this.weaponTimer -= this.reaction;
    if (this.weaponTimer <= 0) {
      this.weaponTimer = 5 + this.random() * 8;
      if ((self.weapons?.ammo?.[self.weapons.index] ?? 99) < 12) self.weapons?.reload?.();
      self.weapons?.switchTo?.(Math.floor(this.random() * 2));
    }
    const visible = now - this.lastSeen < 0.4;
    this.input.fire = visible && distance < 130 && this.random() < this.aggression;
    this.input.sprint = distance > 55 || !visible;
    if (distance < 24) {
      this.state = 'fallback';
      this.input.forward = false;
      this.input.backward = this.strafeDir > 0;
      this.input.left = this.strafeDir < 0;
      this.input.right = this.strafeDir > 0;
    } else if (distance > 45 || !visible) {
      this.state = 'advance';
      this.input.forward = true;
      this.input.backward = false;
      this.input.left = this.random() > 0.85;
      this.input.right = this.random() > 0.85;
    } else {
      this.state = 'duel';
      this.input.forward = this.random() > 0.6;
      this.input.backward = false;
      this.input.left = this.strafeDir < 0 && this.random() > 0.3;
      this.input.right = this.strafeDir > 0 && this.random() > 0.3;
    }
    if (this.random() < 0.15) this.strafeDir *= -1;
  }

  update(dt, self, hostiles, terrain, now) {
    this.thinkTimer -= dt;
    if (this.thinkTimer <= 0) {
      this.thinkTimer = this.reaction * (0.7 + this.random() * 0.6);
      this.think(self, hostiles, terrain, now);
    }
    const turnRate = 0.6;
    let delta = this.desiredYaw - self.yaw;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    self.yaw += clamp(delta, -turnRate * dt, turnRate * dt);
    self.pitch = damp(self.pitch, this.desiredPitch, 2.4, dt);
    return this.input;
  }

  aimPoint(camera, fallback) {
    const direction = camera.getWorldDirection(new THREE.Vector3());
    direction.x += this.aimOffset.x;
    direction.y += this.aimOffset.y;
    return camera.position.clone().add(direction.normalize().multiplyScalar(this.aimDistance ?? 80));
  }

  static targetPosition(hostile) {
    return hostile?.group?.position ?? hostile?.position ?? null;
  }
}
