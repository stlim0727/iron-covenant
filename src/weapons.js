import * as THREE from 'three';
import { clamp, damp } from './math.js';

export const WEAPONS = [
  {
    id: 'autocannon', name: 'AC/20 AUTOCANNON', kind: 'gun', damage: 19,
    cooldown: 0.24, heat: 0.075, range: 145, ammo: 90, reserve: 360,
    spread: 0.012, recoil: 0.55, projectileSpeed: 190, color: 0xffd070,
    shotCount: 1, radius: 0.16,
    description: 'Rapid kinetic slugs · low heat',
  },
  {
    id: 'gauss', name: 'GAUSS RIFLE', kind: 'ballistic', damage: 58,
    cooldown: 1.0, heat: 0.14, range: 260, ammo: 20, reserve: 80,
    spread: 0.002, recoil: 1.8, projectileSpeed: 390, color: 0x8ceaff,
    shotCount: 1, radius: 0.28, charge: true,
    description: 'Charged hypervelocity penetrator',
  },
  {
    id: 'missile', name: 'LRM-15 MISSILE POD', kind: 'missile', damage: 9,
    cooldown: 1.55, heat: 0.32, range: 175, ammo: 45, reserve: 135,
    spread: 0.11, recoil: 0.9, projectileSpeed: 72, color: 0xff8548,
    shotCount: 5, radius: 0.22,
    description: 'Lock-on salvo · high heat',
  },
];

function weaponRange(weapon) { return weapon.range; }

export class WeaponSystem {
  constructor(scene, camera, terrain, onEvent) {
    this.scene = scene;
    this.camera = camera;
    this.terrain = terrain;
    this.onEvent = onEvent;
    this.index = 0;
    this.cooldown = 0;
    this.heat = 0;
    this.overheated = false;
    this.charge = 0;
    this.ammo = WEAPONS.map(w => w.ammo);
    this.reserve = WEAPONS.map(w => w.reserve);
    this.projectiles = [];
    this.effects = [];
    this.lockedTarget = null;
    this.lockProgress = 0;
  }

  get weapon() { return WEAPONS[this.index]; }

  switchTo(index) {
    if (index === this.index || index < 0 || index >= WEAPONS.length) return;
    this.index = index;
    this.cooldown = Math.max(this.cooldown, 0.35);
    this.charge = 0;
    this.onEvent?.('switch', this.weapon);
  }

  cycle(direction = 1) {
    this.switchTo((this.index + direction + WEAPONS.length) % WEAPONS.length);
  }

  update(dt, input, aimPoint, hostiles, firing) {
    this._aimPoint = aimPoint;
    const weapon = this.weapon;
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.heat = clamp(this.heat - dt * (this.overheated ? 0.34 : 0.22), 0, 1);
    if (this.overheated && this.heat < 0.25) this.overheated = false;

    if (weapon.charge && firing && !this.overheated) {
      this.charge = clamp(this.charge + dt / 0.85, 0, 1);
    } else if (weapon.charge && !firing) {
      if (this.charge > 0.25) this.fire(aimPoint, this.charge);
      this.charge = 0;
    }

    if (!weapon.charge && firing && this.cooldown <= 0 && !this.overheated) {
      this.fire(aimPoint, 1);
    }

    if (weapon.id === 'missile') {
      let best = null, bestDist = 0.965;
      const aimDirection = this.camera.getWorldDirection(new THREE.Vector3());
      for (const enemy of hostiles) {
        if (enemy.hp <= 0) continue;
        const center = enemy.group.position.clone().add(new THREE.Vector3(0, enemy.flying ? 2.6 : 4.2, 0));
        const dir = center.clone().sub(this.camera.position).normalize();
        const dot = dir.dot(aimDirection);
        if (dot > bestDist && this.terrain.hasLineOfSight(this.camera.position, center)) {
          best = enemy; bestDist = dot;
        }
      }
      if (best !== this.lockedTarget) {
        this.lockedTarget = best;
        this.lockProgress = 0;
        this.onEvent?.('lock', best);
      }
      this.lockProgress = clamp(this.lockProgress + dt / 0.55, 0, 1);
    } else {
      this.lockedTarget = null;
      this.lockProgress = 0;
    }

    this.hostiles = hostiles;
    this.playerHitbox = this.scene.children.find(child => child.userData?.playerRoot);
    this.updateProjectiles(dt);
    this.updateEffects(dt);
  }

  fire(aimPoint, power = 1) {
    const weapon = this.weapon;
    if (this.overheated || this.cooldown > 0) return;
    if (weapon.id === 'missile' && (!this.lockedTarget || this.lockProgress < 1 || this.lockedTarget.hp <= 0)) {
      this.onEvent?.('noLock');
      this.cooldown = 0.4;
      return;
    }
    if (this.ammo[this.index] <= 0) {
      if (this.reserve[this.index] > 0) this.reload();
      else this.onEvent?.('empty');
      return;
    }
    this.cooldown = weapon.cooldown * (weapon.charge ? 1 : 1);
    const heatAdded = weapon.heat * (weapon.charge ? 0.5 + power * 0.7 : 1);
    this.heat = clamp(this.heat + heatAdded, 0, 1);
    if (this.heat >= 1) {
      this.overheated = true;
      this.onEvent?.('overheat');
    }
    this.ammo[this.index]--;

    const thirdPerson = this.player?.viewMode === 'third';
    const muzzleWorld = thirdPerson ? this.player.muzzleWorld() : null;
    const origin = thirdPerson && muzzleWorld
      ? muzzleWorld.clone()
      : this.camera.position.clone()
        .add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(1.3))
        .add(new THREE.Vector3(0.35, -0.55, 0));
    const target = aimPoint.clone();
    const count = weapon.id === 'missile' ? weapon.shotCount : 1;
    for (let i = 0; i < count; i++) {
      const dir = target.clone().sub(origin).normalize();
      const spread = weapon.id === 'missile' ? 0 : weapon.spread;
      dir.x += (Math.random() - 0.5) * spread;
      dir.y += (Math.random() - 0.5) * spread;
      dir.z += (Math.random() - 0.5) * spread;
      if (weapon.id === 'missile' && this.lockedTarget) {
        dir.x += (Math.random() - 0.5) * weapon.spread * 0.7;
        dir.y += (Math.random() - 0.5) * weapon.spread * 0.35;
        dir.z += (Math.random() - 0.5) * weapon.spread * 0.7;
      }
      if (weapon.id !== 'missile') dir.normalize();
      const geo = weapon.id === 'missile'
        ? new THREE.ConeGeometry(0.22, 0.9, 6)
        : new THREE.SphereGeometry(weapon.radius, 8, 6);
      const mat = new THREE.MeshBasicMaterial({ color: weapon.color });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin);
      if (weapon.id === 'missile') mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      else mesh.scale.z = weapon.id === 'gauss' ? 4 : 2.2;
      this.scene.add(mesh);
      const light = new THREE.PointLight(weapon.color, weapon.id === 'gauss' ? 8 : 3, 12, 2);
      mesh.add(light);
      this.projectiles.push({
        mesh, velocity: dir.multiplyScalar(weapon.projectileSpeed * (weapon.charge ? 0.8 + power * 0.4 : 1)),
        damage: weapon.damage * (weapon.charge ? 0.45 + power * 0.75 : 1),
        life: weapon.range / weapon.projectileSpeed + 2.2,
        kind: weapon.kind, color: weapon.color, target: weapon.id === 'missile' ? this.lockedTarget : null,
        launchTime: 0, launchDir: dir.clone(), targetOffset: new THREE.Vector3(
          (Math.random() - 0.5) * 3.5, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 3.5),
      });
    }
    this.spawnMuzzle(origin, weapon.color);
    this.onEvent?.('fire', { weapon, power, recoil: weapon.recoil * (weapon.charge ? power : 1) });
  }

  reload() {
    const weapon = this.weapon;
    if (this.reserve[this.index] <= 0 || this.ammo[this.index] >= weapon.ammo) return;
    const needed = weapon.ammo - this.ammo[this.index];
    const taken = Math.min(needed, this.reserve[this.index]);
    this.ammo[this.index] += taken;
    this.reserve[this.index] -= taken;
    this.cooldown = Math.max(this.cooldown, 0.5);
    this.onEvent?.('reload');
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      if (p.kind === 'missile' && p.target) {
        p.launchTime += dt;
        const speed = p.velocity.length();
        if (p.target.hp > 0) {
          const aim = p.target.group.position.clone().add(new THREE.Vector3(0, p.target.flying ? 2.6 : 4.2, 0));
          if (p.launchTime < 0.28) {
            p.velocity.copy(p.launchDir).multiplyScalar(speed);
            p.velocity.y += 17 * dt;
          } else {
            const predicted = aim.clone().addScaledVector(p.target.group.userData.velocity || new THREE.Vector3(), 0.16);
            const toTarget = predicted.sub(p.mesh.position);
            const desired = toTarget.normalize().multiplyScalar(speed);
            const steerAmount = clamp(dt * (1.8 + Math.min(2.5, p.launchTime)), 0, 1);
            p.velocity.lerp(desired, steerAmount);
            p.velocity.setLength(Math.min(speed + dt * 75, speed * 1.6));
          }
          p.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p.velocity.clone().normalize());
          if (p.launchTime > 0.2 && Math.random() < 0.8) this.spawnTrail(p.mesh.position, p.color);
        }
      }
      const step = p.velocity.clone().multiplyScalar(dt);
      const next = p.mesh.position.clone().add(step);
      let hit = null;
      if (p.kind !== 'missile' && this.terrain) {
        const groundY = this.terrain.heightAt(next.x, next.z);
        if (next.y <= groundY + 0.2) hit = 'terrain';
      }
      if (!hit) {
        if (!p.hostile && p.kind !== 'missile' && p.hitscan === undefined) {
          p.hitscan = true;
          const forward = new THREE.Vector3();
          this.camera.getWorldDirection(forward);
          const aimTargets = [];
          for (const enemy of this.hostiles || []) aimTargets.push(enemy.group);
          const shotOrigin = this.player?.viewMode === 'third' && this.player?.muzzleWorld() ? this.player.muzzleWorld() : this.camera.position;
          const raycaster = new THREE.Raycaster(shotOrigin, (this._aimPoint || aimPoint).clone().sub(shotOrigin).normalize(), 0, weaponRange(this.weapon));
          const hits = raycaster.intersectObjects(aimTargets, true);
          let enemy = null;
          if (hits.length) {
            enemy = hits[0].object.userData?.enemyRoot || hits[0].object.parent?.userData?.enemyRoot;
            if (!enemy) {
              let node = hits[0].object;
              while (node && !node.userData?.enemyRoot) node = node.parent;
              enemy = node?.userData?.enemyRoot || null;
            }
          }
          if (!enemy) {
            let nearest = null, nearestDistance = 3.2;
            for (const candidate of this.hostiles || []) {
              const center = candidate.group.position.clone().add(new THREE.Vector3(0, 4.2, 0));
              const offset = center.clone().sub(shotOrigin);
              const along = offset.dot(forward);
              if (along <= 0) continue;
              const perpendicular = offset.clone().addScaledVector(forward, -along).length();
              if (perpendicular < nearestDistance && this.terrain.hasLineOfSight(shotOrigin, center)) {
                nearest = candidate;
                nearestDistance = perpendicular;
              }
            }
            enemy = nearest;
          }
          if (enemy && this.terrain.hasLineOfSight(shotOrigin, enemy.group.position.clone().add(new THREE.Vector3(0, 4.2, 0)))) {
            this.onEvent?.('impact', { point: enemy.group.position.clone().add(new THREE.Vector3(0, 4.2, 0)), enemy, damage: p.damage, color: p.color });
          }
        }
        const raycaster = new THREE.Raycaster(p.mesh.position, step.clone().normalize(), 0, step.length() + 0.2);
        const targets = [];
        for (const enemy of this.hostiles || []) targets.push(enemy.group);
        if (p.hostile && this.playerHitbox) targets.push(this.playerHitbox);
        const sceneHits = raycaster.intersectObjects(targets, true);
        for (const h of sceneHits) {
          if (p.hostile && h.object.userData.playerRoot) { hit = 'player'; break; }
          if (h.object.userData.enemyRoot || h.object.userData.enemyPart) { hit = h.object; break; }
        }
      }
      if (hit) {
        if (p.hostile) {
          const distance = p.mesh.position.distanceTo(this.camera.position);
          const horizontal = Math.hypot(p.mesh.position.x - this.camera.position.x, p.mesh.position.z - this.camera.position.z);
          if (distance < 2.8 || (horizontal < 2.4 && Math.abs(p.mesh.position.y - this.camera.position.y) < 2.5)) {
            this.onEvent?.('playerHit', { damage: p.damage, point: p.mesh.position.clone() });
          }
        } else if (hit !== 'terrain' && hit !== 'none') {
          const enemy = hit.userData?.enemyRoot || (hit.parent?.userData?.enemyRoot ?? null);
          if (enemy) this.onEvent?.('impact', { point: p.mesh.position.clone(), enemy, damage: p.damage, color: p.color });
        } else if (!p.hostile) {
          this.spawnExplosion(p.mesh.position.clone(), p.color, 0.4);
        }
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose(); p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
        continue;
      }
      p.mesh.position.copy(next);
      if (p.life <= 0 || Math.abs(next.x) > 115 || Math.abs(next.z) > 115) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose(); p.mesh.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  spawnMuzzle(position, color) {
    const flash = new THREE.PointLight(color, 22, 18, 2);
    flash.position.copy(position);
    this.scene.add(flash);
    this.effects.push({ object: flash, life: 0.12, maxLife: 0.12, type: 'flash' });
  }

  spawnTrail(position, color) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 5, 4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 })
    );
    mesh.position.copy(position);
    this.scene.add(mesh);
    this.effects.push({ object: mesh, life: 0.35, maxLife: 0.35, type: 'smoke' });
  }

  spawnExplosion(position, color, scale = 1) {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.1 * scale, 10, 8),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    mesh.position.copy(position);
    this.scene.add(mesh);
    this.effects.push({ object: mesh, life: 0.3, maxLife: 0.3, type: 'blast' });
    const light = new THREE.PointLight(color, 20, 20, 2);
    light.position.copy(position);
    this.scene.add(light);
    this.effects.push({ object: light, life: 0.2, maxLife: 0.2, type: 'flash' });
  }

  updateEffects(dt) {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      const e = this.effects[i];
      e.life -= dt;
      const t = clamp(e.life / e.maxLife, 0, 1);
      if (e.type === 'flash') e.object.intensity = 22 * t;
      else {
        e.object.material.opacity = t;
        if (e.type === 'blast') e.object.scale.setScalar(1 + (1 - t) * 3.5);
        if (e.type === 'smoke') e.object.scale.setScalar(1 + (1 - t) * 1.8);
      }
      if (e.life <= 0) {
        this.scene.remove(e.object);
        if (e.object.geometry) { e.object.geometry.dispose(); e.object.material.dispose(); }
        this.effects.splice(i, 1);
      }
    }
  }
}
