import * as THREE from 'three';
import { makeMech, MechAnimator } from './mech.js';
import { clamp, damp } from './math.js';

const ENEMY_NAMES = ['MARAUDER', 'WARHAWK', 'RAVEN', 'JUGGERNAUT', 'SPECTRE', 'VULCAN'];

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
    this.flightPhase = Math.random() * Math.PI * 2;
    this.flightRadius = 9 + Math.random() * 8;
    this.flightCenter = position.clone();
    this.name = ENEMY_NAMES[index % ENEMY_NAMES.length];
    this.destination = position.clone();
    this.retarget = 0;
    this.rig = makeMech({ team: 'enemy', scale: 1, variant: index % 2 });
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
      const to = source.clone().sub(this.group.position);
      this.group.rotation.y = Math.atan2(to.x, to.z);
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

    if (this.flying) this.updateFlight(dt, player);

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

    let move = new THREE.Vector3();
    if (this.flying) {
      move.set(0, 0, 0);
    } else if (lineOfSight && distance < this.attackRange) {
      if (distance > this.attackRange * 0.72) move.copy(toPlayer).normalize();
      else if (distance < this.attackRange * 0.4) move.copy(toPlayer).normalize().multiplyScalar(-1);
      const strafe = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x).normalize();
      move.addScaledVector(strafe, Math.sin(this.index * 1.7 + performance.now() * 0.0003) * 0.55);
    } else {
      move.copy(this.destination).sub(this.group.position);
      if (move.length() > 3) move.normalize();
      else move.set(0, 0, 0);
    }
    move.y = 0;
    const moveLength = move.length();
    if (moveLength > 0.01) {
      move.normalize().multiplyScalar(this.speed * dt);
      this.group.position.add(move);
      terrain.resolveMove(this.group.position, 2.3);
    }

    const facing = Math.atan2(toPlayer.x, toPlayer.z);
    this.group.rotation.y = damp(this.group.rotation.y, facing, 3.2, dt);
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

  updateFlight(dt, player) {
    this.flightPhase += dt * (0.42 + this.tier * 0.04);
    const target = player.position;
    const orbit = this.flightCenter.clone().lerp(target, 0.22);
    const desired = new THREE.Vector3(
      orbit.x + Math.cos(this.flightPhase) * this.flightRadius,
      this.hoverHeight + Math.sin(this.flightPhase * 1.7) * 1.6,
      orbit.z + Math.sin(this.flightPhase) * this.flightRadius
    );
    const previous = this.group.position.clone();
    this.group.position.x = damp(this.group.position.x, desired.x, 1.6, dt);
    this.group.position.y = damp(this.group.position.y, desired.y, 1.6, dt);
    this.group.position.z = damp(this.group.position.z, desired.z, 1.6, dt);
    const velocity = desired.sub(previous).divideScalar(Math.max(dt, 0.001));
    this.group.userData.velocity.copy(velocity);
    const facing = Math.atan2(player.position.x - this.group.position.x, player.position.z - this.group.position.z);
    this.group.rotation.y = damp(this.group.rotation.y, facing, 2.5, dt);
    this.group.rotation.z = damp(this.group.rotation.z, -velocity.x * 0.012, 2, dt);
    this.animator.update(dt, Math.min(velocity.length(), this.speed), this.speed, 0, true);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse(obj => {
      if (obj.isMesh && obj.geometry && !obj.userData.shared) obj.geometry.dispose();
    });
  }
}
