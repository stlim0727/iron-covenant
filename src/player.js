import * as THREE from 'three';
import { clamp, damp } from './math.js';
import { makeMech, MechAnimator } from './mech.js';

const EYE_HEIGHT = 5.4;
const WALK_SPEED = 7.2;
const SPRINT_SPEED = 12.0;

export class Player {
  constructor(camera, scene, terrain) {
    this.camera = camera;
    this.scene = scene;
    this.terrain = terrain;
    this.position = new THREE.Vector3(0, 0, 18);
    this.velocity = new THREE.Vector3();
    this.yaw = Math.PI;
    this.pitch = -0.07;
    this.height = EYE_HEIGHT;
    this.viewMode = 'third';
    this.cameraDistance = 13.5;
    this.cameraHeight = 9.2;
    this.maxArmor = 100;
    this.armor = 100;
    this.recoil = 0;
    this.stepPhase = 0;
    this.sprinting = false;
    this.jetpack = 1;
    this.verticalVelocity = 0;
    this.airborne = false;
    this.rig = makeMech({ team: 'player', scale: 1, variant: 1 });
    this.hitbox = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 5.2, 8), new THREE.MeshBasicMaterial({ visible: false }));
    this.hitbox.position.y = 2.6;
    this.hitbox.userData.playerRoot = this;
    scene.add(this.hitbox);
    this.animator = new MechAnimator(this.rig);
    this.rig.root.traverse(obj => { if (obj.isMesh) obj.visible = false; });
    scene.add(this.rig.root);
  }

  look(dx, dy) {
    const sensitivity = 0.0021;
    this.yaw -= dx * sensitivity;
    this.pitch = clamp(this.pitch - dy * sensitivity, -1.25, 1.25);
  }

  update(dt, input, cameraShake) {
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const wish = new THREE.Vector3();
    if (input.forward) wish.add(forward);
    if (input.backward) wish.sub(forward);
    if (input.right) wish.add(right);
    if (input.left) wish.sub(right);
    const wishLength = wish.length();
    if (wishLength > 0) wish.normalize();

    this.sprinting = input.sprint && input.forward && this.armor > 0;
    this.torsoYaw = 0;
    const targetSpeed = this.sprinting ? SPRINT_SPEED : WALK_SPEED;
    const acceleration = this.sprinting ? 5.5 : 8;
    this.velocity.x = damp(this.velocity.x, wish.x * targetSpeed, acceleration, dt);
    this.velocity.z = damp(this.velocity.z, wish.z * targetSpeed, acceleration, dt);

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    const ground = this.terrain.heightAt(this.position.x, this.position.z);
    const thrust = Boolean(input.jetpack || input.jump);
    if (thrust && this.jetpack > 0) {
      this.jetpack = Math.max(0, this.jetpack - dt * 0.22);
      this.verticalVelocity = damp(this.verticalVelocity, 9, 5, dt);
      this.airborne = true;
    } else {
      this.verticalVelocity -= 22 * dt;
    }
    if (input.descend && this.airborne) this.verticalVelocity -= 12 * dt;
    this.position.y += this.verticalVelocity * dt;
    if (this.position.y <= ground + 0.05) {
      this.position.y = ground;
      this.verticalVelocity = 0;
      this.airborne = false;
      this.jetpack = Math.min(1, this.jetpack + dt * 0.32);
    }
    this.position.y = Math.max(this.position.y, ground);
    this.terrain.resolveMove(this.position, 1.9);
    this.position.y = Math.max(this.position.y, ground);

    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    this.stepPhase += dt * (0.9 + speed * 0.42);
    const bob = Math.sin(this.stepPhase * 2) * 0.06 * clamp(speed / WALK_SPEED, 0, 1);
    this.recoil = damp(this.recoil, 0, 8, dt);

    cameraShake.x = damp(cameraShake.x, 0, 9, dt);
    cameraShake.y = damp(cameraShake.y, 0, 9, dt);
    cameraShake.kick = damp(cameraShake.kick, 0, 10, dt);

    this.hitbox.position.x = this.position.x;
    this.hitbox.position.y = this.position.y + 2.6;
    this.hitbox.position.z = this.position.z;

    const sway = Math.sin(performance.now() * 0.01) * 0.012 * speed * 0.1;
    if (this.viewMode === 'third') {
      const follow = 1 - Math.exp(-10 * dt);
      const viewDistance = this.cameraDistance;
      const viewHeight = this.cameraHeight;
      const desired = new THREE.Vector3(
        this.position.x + Math.sin(this.yaw) * viewDistance,
        this.position.y + viewHeight + this.pitch * viewDistance * 0.8,
        this.position.z + Math.cos(this.yaw) * viewDistance
      );
      if (!this.thirdCameraReady) {
        this.thirdCamera = desired.clone();
        this.thirdCameraReady = true;
      }
      this.thirdCamera.lerp(desired, follow);
      this.camera.position.set(
        this.thirdCamera.x + sway + cameraShake.x,
        this.thirdCamera.y + bob + cameraShake.kick,
        this.thirdCamera.z + cameraShake.y
      );
      this.camera.lookAt(
        this.position.x + Math.sin(this.yaw) * -6,
        this.position.y + 4.4 + this.pitch * -8,
        this.position.z + Math.cos(this.yaw) * -6
      );
    } else {
      this.camera.position.set(
        this.position.x + sway + cameraShake.x,
        this.position.y + this.height + bob + cameraShake.kick,
        this.position.z + cameraShake.y
      );
      this.camera.rotation.set(this.pitch - cameraShake.kick * 0.18, this.yaw, 0, 'YXZ');
    }

    this.rig.root.position.copy(this.position);
    const moveYaw = speed > 0.4 ? Math.atan2(this.velocity.x, this.velocity.z) : this.yaw;
    this.rig.root.rotation.y = damp(this.rig.root.rotation.y, moveYaw, 3.2, dt);
    this.torsoYaw = (this.yaw + Math.PI) - moveYaw;
    while (this.torsoYaw > Math.PI) this.torsoYaw -= Math.PI * 2;
    while (this.torsoYaw < -Math.PI) this.torsoYaw += Math.PI * 2;
    this.rig.torso.rotation.y = damp(this.rig.torso.rotation.y, clamp(this.torsoYaw, -0.85, 0.85), 9, dt);
    this.rig.hipBlock.rotation.y = damp(this.rig.hipBlock.rotation.y, clamp(-this.torsoYaw * 0.1, -0.1, 0.1), 6, dt);
    this.animator.update(dt, speed, targetSpeed, this.pitch, true);
    this.rig.root.visible = this.viewMode === 'third';
    if (this.rig.root.visible) {
      this.rig.root.traverse(obj => { if (obj.isMesh) obj.visible = true; });
    }
  }

  muzzleWorld() {
    for (const arm of this.rig.arms) {
      if (!arm.muzzle) continue;
      arm.muzzle.getWorldPosition(this._muzzlePosition || (this._muzzlePosition = new THREE.Vector3()));
      return this._muzzlePosition.clone();
    }
    return null;
  }

  getAimPoint() {
    if (this.viewMode === 'first') {
      return this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(100));
    }
    return this.camera.position.clone().add(this.camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(100));
  }

  toggleView() {
    this.viewMode = this.viewMode === 'third' ? 'first' : 'third';
    this.thirdCameraReady = false;
    return this.viewMode;
  }

  takeDamage(amount) {
    this.armor = Math.max(0, this.armor - amount);
    return this.armor <= 0;
  }

  addRecoil(amount) {
    this.recoil = Math.min(1.4, this.recoil + amount * 0.15);
    this.pitch = clamp(this.pitch + amount * 0.012, -1.25, 1.25);
  }

  respawn() {
    this.position.set(0, 0, 18);
    this.velocity.set(0, 0, 0);
    this.yaw = Math.PI;
    this.pitch = -0.07;
    this.thirdCameraReady = false;
    this.armor = this.maxArmor;
  }
}
