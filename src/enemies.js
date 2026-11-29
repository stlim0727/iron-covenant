import * as THREE from 'three';
import { makeMech, MechAnimator } from './mech.js';
import { clamp, damp } from './math.js';
import { PilotAI } from './ai/pilot.js';

const ENEMY_NAMES = ['MARAUDER', 'WARHAWK', 'RAVEN', 'JUGGERNAUT', 'SPECTRE', 'VULCAN'];

function jetpackLanded(enemy) {
  enemy.rig.materials.primary.color.setHex(0x8b3a2e);
  enemy.rig.materials.glow.emissive.setHex(0xff3a1e);
  enemy.healthBar.position.y = 9.6;
}

export class Enemy {
  constructor(scene, position, index, tier = 0) {
    this.scene = scene;
    this.index = index;
    this.tier = tier;
    this.maxHp = 115 + tier * 28;
    this.hp = this.maxHp;
    this.speed = 3.4 + tier * 0.25;
    this.attackRange = 54 + tier * 3;
    this.attackCooldown = 1 + Math.random() * 1.6;
    this.state = 'patrol';
    this.ambushTimer = 1.5 + Math.random() * 3;
    this.ambushing = false;
    this.alerted = false;
    this.home = position.clone();
    this.flying = index % 3 === 2;
    this.hoverHeight = 10 + Math.random() * 7;
    this.jetpack = 1;
    this.verticalVelocity = 0;
    this.airborne = this.flying;
    this.flightPhase = Math.random() * Math.PI * 2;
    this.flightRadius = 9 + Math.random() * 8;
    this.flightCenter = position.clone();
    this.name = ENEMY_NAMES[index % ENEMY_NAMES.length];
    this.destination = position.clone();
    this.retarget = 0;
    this.rig = makeMech({ team: 'enemy', scale: 1, variant: index % 2 });
    this.rig.materials.primary.color.setHex(0x8b3a2e);
    this.rig.materials.secondary?.color?.setHex?.(0xa4553c);
    this.rig.materials.glow.emissive.setHex(0xff3a1e);
    this.animator = new MechAnimator(this.rig);
    this.group = new THREE.Group();
    this.group.position.copy(position);
    this.group.add(this.rig.root);
    this.group.traverse(obj => {
      if (obj.isMesh) obj.userData.enemyPart = true;
    });
    this.group.userData.enemyRoot = this;
    this.group.userData.velocity = new THREE.Vector3();
    scene.add(this.group);

    this.healthBar = this.makeHealthBar();
    this.group.add(this.healthBar);
    if (this.flying) {
      this.healthBar.position.y = 4.8;
      this.rig.materials.primary.color.setHex(0x4d3556);
      this.rig.materials.glow.color.setHex(0xb35cff);
      this.rig.materials.glow.emissive.setHex(0x8c32ff);
    }
    this.flashTimer = 0;
    this.dead = false;
    this.deathTimer = 0;
    this.pilot = new PilotAI({ seed: 400 + index * 37, reaction: 0.6 + Math.random() * 0.3,
      aimError: 0.09, aggression: 0.6 + Math.random() * 0.25 });
  }

  makeHealthBar() {
    const group = new THREE.Group();
    group.position.y = 9.6;
    const back = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 0.28),
      new THREE.MeshBasicMaterial({ color: 0x120c0c, side: THREE.DoubleSide })
    );
    group.add(back);
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 0.2),
      new THREE.MeshBasicMaterial({ color: 0xff4d3d, side: THREE.DoubleSide })
    );
    fill.position.z = 0.02;
    group.add(fill);
    group.userData.fill = fill;
    return group;
  }

  takeDamage(amount, source) {
    if (this.dead) return;
    this.hp -= amount;
    this.flashTimer = 0.12;
    const fill = this.healthBar.userData.fill;
    const ratio = clamp(this.hp / this.maxHp, 0, 1);
    fill.scale.x = ratio;
    fill.position.x = -(1 - ratio) * 1.55;
    if (this.hp <= 0) {
      this.dead = true;
      this.deathTimer = 1.2;
      this.state = 'dead';
      this.healthBar.visible = false;
      this.rig.materials.glow.emissiveIntensity = 0;
      this.rig.materials.primary.color.setHex(0x1b1717);
    } else {
      this.destination.copy(this.group.position);
      this.state = 'engage';
    }
  }

  update(dt, player, terrain, onFire) {
    if (this.dead) {
      this.deathTimer -= dt;
      this.rig.root.rotation.z = damp(this.rig.root.rotation.z, 1.25, 3, dt);
      this.rig.root.position.y = damp(this.rig.root.position.y, -2.5, 2, dt);
      return;
    }
    this.flashTimer = Math.max(0, this.flashTimer - dt);
    this.rig.materials.glow.emissiveIntensity = this.flashTimer > 0 ? 5 : 2.4;

    if (this.airborne) this.updateFlight(dt, player, terrain);

    const toPlayer = player.position.clone().sub(this.group.position);
    toPlayer.y = 0;
    const distance = toPlayer.length();
    const lineOfSight = terrain.hasLineOfSight(
      this.group.position.clone().add(new THREE.Vector3(0, 6.5, 0)),
      player.position.clone()
    );

    this.retarget -= dt;
    if (this.retarget <= 0) {
      this.retarget = 2 + Math.random() * 3;
      if (distance > this.attackRange || !lineOfSight) {
        const angle = Math.random() * Math.PI * 2;
        const stride = 12 + Math.random() * 18;
        const next = player.position.clone().add(new THREE.Vector3(Math.cos(angle) * stride, 0, Math.sin(angle) * stride));
        next.x = clamp(next.x, -95, 95);
        next.z = clamp(next.z, -95, 95);
        this.destination.copy(next);
      } else {
        const strafe = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize().multiplyScalar((Math.random() - 0.5) * 24);
        this.destination.copy(this.group.position).add(strafe);
      }
    }

    const pilotSelf = { ...this, position: this.group.position, yaw: this.group.rotation.y, pitch: 0, weapons: null };
    const tactic = this.pilot.update(dt, pilotSelf, [player], terrain, performance.now() / 1000);
    this.group.rotation.y = pilotSelf.yaw;
    const move = new THREE.Vector3();
    move.set(tactic.forward ? 1 : 0, 0, 0)
      .addScaledVector(new THREE.Vector3(0, 0, -1), tactic.backward ? 1 : 0)
      .addScaledVector(new THREE.Vector3(-1, 0, 0), tactic.left ? 1 : 0)
      .addScaledVector(new THREE.Vector3(1, 0, 0), tactic.right ? 1 : 0);
    const moveLength = this.airborne ? Math.hypot(move.x, move.z) > 0 ? 1 : 0 : move.length();
    if (moveLength > 0) {
      move.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y).normalize().multiplyScalar(this.speed * dt);
      const beforeY = this.group.position.y;
      this.group.position.add(move);
      terrain.resolveMove(this.group.position, 2.3);
      if (this.airborne) this.group.position.y = Math.max(beforeY, terrain.heightAt(this.group.position.x, this.group.position.z));
      else this.group.position.y = terrain.heightAt(this.group.position.x, this.group.position.z);
    }
    if (!this.alerted && (distance < 32 || lineOfSight)) {
      this.alerted = true;
      this.ambushTimer = Math.min(this.ambushTimer, 0.8);
    }
    this.ambushTimer -= dt;
    if (this.alerted && !this.ambushing && this.ambushTimer <= 0 && distance < 90 && lineOfSight) {
      this.ambushing = true;
      this.ambushTimer = 7 + Math.random() * 5;
      onFire(this, this.group.position.clone().add(new THREE.Vector3(2.35, 5, 5).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y)), true);
    } else if (this.ambushing && this.ambushTimer < 4) {
      this.ambushing = false;
      this.ambushTimer = 7 + Math.random() * 5;
    }

    this.animator.update(dt, moveLength > 0.01 ? this.speed : 0, this.speed, 0, false);

    this.group.userData.velocity.copy(move).divideScalar(Math.max(dt, 0.001));
    this.healthBar.lookAt(player.camera.position);
    this.attackCooldown -= dt;
    if (lineOfSight && distance < this.attackRange && this.attackCooldown <= 0 && !this.ambushing) {
      this.attackCooldown = 2.2 + Math.random() * 1.7;
      this.animator.fire();
      const muzzle = new THREE.Vector3(2.35, 5.0, 5.0).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.group.rotation.y);
      onFire(this, this.group.position.clone().add(muzzle));
    }
  }

  updateFlight(dt, player, terrain) {
    const ground = terrain.heightAt(this.group.position.x, this.group.position.z);
    if (this.jetpack > 0 && this.airborne) {
      this.jetpack = Math.max(0, this.jetpack - dt * 0.16);
      this.flightPhase += dt * (0.42 + this.tier * 0.04);
      const orbit = this.flightCenter.clone().lerp(player.position, 0.22);
      const desiredX = orbit.x + Math.cos(this.flightPhase) * this.flightRadius;
      const desiredZ = orbit.z + Math.sin(this.flightPhase) * this.flightRadius;
      const desiredY = ground + this.hoverHeight + Math.sin(this.flightPhase * 1.7) * 1.6;
      const previous = this.group.position.clone();
      this.group.position.x = damp(this.group.position.x, desiredX, 1.6, dt);
      this.group.position.z = damp(this.group.position.z, desiredZ, 1.6, dt);
      this.verticalVelocity = damp(this.verticalVelocity, (desiredY - this.group.position.y) * 1.5, 3, dt);
    } else {
      this.verticalVelocity -= 20 * dt;
      this.group.rotation.z = damp(this.group.rotation.z, 0, 3, dt);
      if (this.group.position.y <= ground + 0.05) {
        this.group.position.y = ground;
        this.verticalVelocity = 0;
        this.airborne = false;
        this.flying = false;
        this.group.rotation.z = 0;
        jetpackLanded(this);
      }
    }
    this.group.position.y += this.verticalVelocity * dt;
    this.group.position.y = Math.max(this.group.position.y, ground);
    const velocity = this.group.userData.velocity;
    velocity.y = this.verticalVelocity;
    const facing = Math.atan2(player.position.x - this.group.position.x, player.position.z - this.group.position.z);
    this.group.rotation.y = damp(this.group.rotation.y, facing, 2.5, dt);
    this.animator.update(dt, Math.min(velocity.length(), this.speed), this.speed, 0, this.airborne);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(obj => {
      if (obj.isMesh && obj.geometry && !obj.userData.shared) obj.geometry.dispose();
    });
  }
}
