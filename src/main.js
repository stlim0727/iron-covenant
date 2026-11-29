import * as THREE from 'three';
import { Terrain } from './terrain.js';
import { Player } from './player.js';
import { Enemy } from './enemies.js';
import { WeaponSystem, WEAPONS } from './weapons.js';
import { clamp, damp } from './math.js';
import { SEOUL_LANDMARKS } from './geo/geodata.js';
import { PilotAI } from './ai/pilot.js';
import { BUILD } from './build-info.js';

const ARENAS = [
  { id: 'seoul', label: 'SEOUL URBAN ZONE', subtitle: 'DOWNTOWN — TERRARIUM DEM + PROCEDURAL COVER' },
  { id: 'hills', label: 'IRON RIDGE', subtitle: 'HIGHLAND PROVING GROUND' },
  { id: 'city', label: 'NEON RUINS', subtitle: 'URBAN COMBAT ZONE' },
  { id: 'dungeon', label: 'THE VAULT', subtitle: 'SUBTERRANEAN COMPLEX' },
];

const app = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(76, window.innerWidth / window.innerHeight, 0.1, 400);
const skyLight = new THREE.HemisphereLight(0xffffff, 0x3a4048, 1.2);
scene.fog = new THREE.Fog(0x98a9b4, 32, 155);
scene.add(skyLight);
const sun = new THREE.DirectionalLight(0xfff0d0, 2.5);
sun.position.set(45, 85, 32);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -90;
sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90;
sun.shadow.camera.bottom = -90;
sun.shadow.camera.far = 240;
sun.shadow.bias = -0.0008;
scene.add(sun);

const hud = document.createElement('div');
hud.id = 'hud';
hud.innerHTML = `
  <div id="damage-flash"></div>
  <div id="topbar">
    <div class="brand">IRON COVENANT<small>MECH COMBAT SIMULATOR // v0.1</small></div>
    <div id="build-info" class="build-info">
      <div><b id="build-commit">${BUILD.commit}</b> <span id="build-age">—</span></div>
      <small id="build-message">${BUILD.message}</small>
    </div>
    <button id="lobby-btn" title="Open lobby">LOBBY</button>
    <div id="mission"><div class="kills"><span id="kill-count">0</span> / <span id="kill-total">8</span> KILLS</div><div id="objective-line">ELIMINATE HOSTILE MECHS</div></div>
  </div>
  <div id="crosshair"><i></i></div>
  <div id="center-msg"></div>
  <div id="bottom">
    <div id="armor" class="panel">
      <div class="label">Mech Integrity</div>
      <div class="readout"><span id="armor-value">100</span><span> / 100</span></div>
      <div class="bar"><i id="armor-bar"></i></div>
      <div id="jetpack-row" class="label">JETPACK <span id="jetpack-value">100%</span></div>
      <div class="bar"><i id="jetpack-bar"></i></div>
    </div>
    <div id="weapon" class="panel">
      <div id="weapon-name">AC/20 AUTOCANNON</div>
      <div class="readout"><span id="ammo-value">90</span><span> / <span id="reserve-value">360</span> AMMO</span></div>
      <div id="heat-row"><div class="label">HEAT</div><div class="bar"><i id="heat-bar"></i></div></div>
      <div id="lock-label" class="label hidden">LOCK ACQUIRED</div>
    </div>
  </div>
`;
app.appendChild(hud);

const overlay = document.createElement('div');
overlay.id = 'overlay';
app.appendChild(overlay);

const isTouch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
if (isTouch) document.body.classList.add('touch');

const touchControls = document.createElement('div');
touchControls.id = 'touch-controls';
touchControls.innerHTML = `
  <div id="touch-look"></div>
  <div id="joystick"><div id="joystick-knob"></div></div>
  <div id="touch-actions"><button id="touch-view">VIEW</button><button id="touch-weapon">WEAPON ▸</button><button id="touch-reload">RELOAD</button></div>
  <button id="touch-fire">FIRE</button>
`;
app.appendChild(touchControls);

const bootNote = document.createElement('div');
bootNote.id = 'boot-note';
bootNote.textContent = 'SYSTEM ONLINE';
app.appendChild(bootNote);

const el = id => document.getElementById(id);
const crosshair = el('crosshair');
const centerMsg = el('center-msg');
const damageFlash = el('damage-flash');

let terrain, player, weapons, enemies = [];
let demoPilot = null;
let demoMode = false;
let arenaIndex = 0;
let running = false;
let kills = 0;
let killTotal = 8;
let wave = 0;
let messageTimer = 0;
let hitMarker = 0;
let flashTimer = 0;
const input = { forward: false, backward: false, left: false, right: false, sprint: false, jetpack: false, descend: false, fire: false };
const shake = { x: 0, y: 0, kick: 0 };
const clock = new THREE.Clock();

function showMessage(text, duration = 2.2) {
  centerMsg.textContent = text;
  messageTimer = duration;
}

function showMenu() {
  running = false;
  demoMode = false;
  overlay.classList.remove('hidden');
  document.exitPointerLock?.();
  const cards = ARENAS.map((arena, i) => `
    <div style="flex:1;min-width:150px;border:1px solid var(--line);padding:14px;cursor:pointer;background:${i === arenaIndex ? 'rgba(255,182,72,.16)' : 'rgba(10,18,24,.75)'}" data-arena="${i}">
      <div class="label">0${i + 1} / BATTLEFIELD</div>
      <div style="font-size:22px;font-weight:700;letter-spacing:.08em;color:${i === arenaIndex ? 'var(--amber)' : '#cfe0e7'};margin:6px 0">${arena.label}</div>
      <div class="label">${arena.subtitle}</div>
    </div>`).join('');
  overlay.innerHTML = `
    <div class="card">
      <h1>IRON <em>COVENANT</em></h1>
      <div class="tagline">HEAVY MECH COMBAT // THIRD PERSON</div>
      <p>Pilot a 30-ton assault mech. Your legs carry the mass; your torso and weapons track independently. Heat is the enemy as much as the opposing pilots. Start in third person; toggle to cockpit view with V.</p>
      <div style="display:flex;gap:10px;margin-bottom:22px">${cards}</div>
      <div class="keys">
        <div><span>MOVE</span><b>W A S D</b></div>
        <div><span>AIM / TURN TORSO</span><b>MOUSE</b></div>
        <div><span>FIRE / CHARGE</span><b>LMB / HOLD</b></div>
        <div><span>SPRINT</span><b>SHIFT</b></div>
        <div><span>SWITCH WEAPON</span><b>1 2 3 / Q</b></div>
        <div><span>RELOAD / PAUSE</span><b>R / ESC</b></div>
        <div><span>TOGGLE VIEW</span><b>V</b></div>
      </div>
      <button id="start-btn">DEPLOY</button>
      <div class="hint">CLICK TO CAPTURE POINTER · ESC TO RELEASE</div>
    </div>`;
  overlay.querySelectorAll('[data-arena]').forEach(node => {
    node.addEventListener('click', () => {
      arenaIndex = Number(node.dataset.arena);
      showMenu();
    });
  });
  el('start-btn').addEventListener('click', startGame);
}

function startGame() {
  if (terrain) disposeWorld();
  const arena = ARENAS[arenaIndex];
  terrain = new Terrain(scene, arena.id);
  scene.fog.color.setHex(terrain.ambient.fog);
  scene.fog.near = terrain.ambient.fogNear;
  scene.fog.far = terrain.ambient.fogFar;
  renderer.setClearColor(terrain.ambient.fog);
  skyLight.color.setHex(terrain.ambient.color);
  skyLight.intensity = terrain.ambient.intensity;
  sun.intensity = arena.id === 'dungeon' ? 1.5 : arena.id === 'city' ? 2.2 : 2.7;
  if (arena.id === 'seoul') sun.intensity = 2.4;
  if (terrain.ground) {
    terrain.onTerrainReady = ready => {
      if (ready) showMessage('TERRAIN STREAM READY // TERRARIUM DEM', 2.2);
    };
  }
  player = new Player(camera, scene, terrain);
  weapons = new WeaponSystem(scene, camera, terrain, onWeaponEvent);
  demoPilot = new PilotAI({ seed: 8102, reaction: 0.5, aimError: 0.07, aggression: 0.95 });
  demoMode = true;
  enemies = [];
  kills = 0;
  wave = 0;
  killTotal = 8;
  el('kill-total').textContent = killTotal;
  if (arena.id === 'seoul') {
    const position = terrain.ground.fromWgs84(SEOUL_LANDMARKS[0].lat, SEOUL_LANDMARKS[0].lon);
    console.info('Seoul anchor offset', SEOUL_LANDMARKS[0].name, position);
  }
  spawnWave();
  overlay.classList.add('hidden');
  running = true;
  showMessage(`${arena.label} // ${arena.subtitle}`, 3);
  showMessage('AUTO DEMO // TAKE CONTROL WITH WASD OR MOUSE', 3.5);
  if (!isTouch && !headlessDemo) {
    renderer.domElement.requestPointerLock?.()?.catch?.(() => {
      if (!demoMode) showMessage('CLICK THE VIEW TO CAPTURE MOUSE', 2);
    });
  }
}

function disposeWorld() {
  if (terrain) scene.remove(terrain.group);
  terrain?.ground?.dispose?.();
  terrain?.urban?.assets?.dispose?.();
  if (player) scene.remove(player.rig.root);
  for (const enemy of enemies) enemy.dispose();
  if (weapons) {
    for (const p of weapons.projectiles) scene.remove(p.mesh);
    for (const e of weapons.effects) scene.remove(e.object);
  }
}

function disableDemo(reason) {
  if (!demoMode) return;
  demoMode = false;
  Object.keys(input).forEach(key => { input[key] = false; });
  showMessage(reason || 'PILOT CONTROL — MANUAL', 1.6);
}

function spawnWave() {
  wave++;
  const count = 4 + wave;
  for (let i = 0; i < count; i++) {
    let spot = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      const candidate = terrain.spawnPoints.length
        ? terrain.spawnPoints[Math.floor(Math.random() * terrain.spawnPoints.length)].clone()
        : new THREE.Vector3((Math.random() - 0.5) * 150, 0, (Math.random() - 0.5) * 150);
      if (candidate.distanceTo(player.position) > 35) { spot = candidate; break; }
    }
    if (!spot) spot = new THREE.Vector3(60, 0, 60);
    spot.x += (Math.random() - 0.5) * 8;
    spot.z += (Math.random() - 0.5) * 8;
    terrain.resolveMove(spot, 2.4);
    const enemy = new Enemy(scene, spot, enemies.length + wave * 7, Math.min(3, Math.floor(wave / 2)));
    enemies.push(enemy);
  }
  killTotal = enemies.length + kills;
  el('kill-total').textContent = killTotal;
  showMessage(`WAVE ${wave} // ${count} HOSTILES DETECTED`, 2.6);
}

function onWeaponEvent(type, data) {
  if (type === 'fire') {
    player.addRecoil(data.recoil);
    shake.x += (Math.random() - 0.5) * data.recoil * 0.35;
    shake.y += data.recoil * 0.22;
    shake.kick += data.recoil * 0.16;
    player.animator.fire();
    if (data.weapon.id !== 'missile') showMessage('', 0);
  }
  if (type === 'reload') showMessage('RELOADING', 0.8);
  if (type === 'empty') showMessage('AMMO DEPLETED — PRESS R', 1);
  if (type === 'overheat') showMessage('!! REACTOR OVERHEAT !!', 2.2);
  if (type === 'lock') showMessage(data ? 'TARGET LOCK ACQUIRED' : 'LOCK LOST', 0.9);
  if (type === 'noLock') showMessage('NO LOCK — KEEP ENEMY IN CROSSHAIR', 1.2);
  if (type === 'switch') showMessage(data.name, 1.1);
  if (type === 'playerHit') {
    const dead = player.takeDamage(data.damage);
    flashTimer = 0.4;
    shake.x += (Math.random() - 0.5) * 0.5;
    shake.y += (Math.random() - 0.5) * 0.5;
    if (dead) {
      running = false;
      player.respawn();
      showMenu();
    }
  }
  if (type === 'impact') {
    weapons.spawnExplosion(data.point, data.color, data.enemy ? 0.7 : 0.4);
    if (data.enemy) {
      data.enemy.takeDamage(data.damage, player.position);
      hitMarker = 0.18;
      if (data.enemy.dead) {
        kills++;
        el('kill-count').textContent = kills;
        showMessage(`TARGET DESTROYED // ${data.enemy.name}`, 1.5);
      }
    }
  }
}

function enemyFire(enemy, muzzle, ambush = false) {
  const origin = muzzle.clone();
  const target = player.position.clone().add(new THREE.Vector3(0, 4.6, 0));
  const dir = target.sub(origin).normalize();
  dir.x += (Math.random() - 0.5) * 0.09;
  dir.y += (Math.random() - 0.5) * 0.05;
  dir.z += (Math.random() - 0.5) * 0.09;
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xff6a35 })
  );
  mesh.position.copy(origin);
  scene.add(mesh);
  const light = new THREE.PointLight(0xff6a35, 6, 12, 2);
  mesh.add(light);
  weapons.projectiles.push({
    mesh, velocity: dir.normalize().multiplyScalar(ambush ? 105 : 76),
    damage: (ambush ? 12 : 7) + enemy.tier * 2,
    life: 2.5, kind: 'ballistic', color: ambush ? 0xff2d18 : 0xff6a35, hostile: true,
  });
  enemy.animator.fire();
  if (ambush) showMessage(enemy.flying ? '!! AIRBORNE AMBUSH !!' : '!! AMBUSH — INCOMING FIRE !!', 1.8);
}

function updateHud(dt) {
  el('armor-value').textContent = Math.ceil(player.armor);
  const armorBar = el('armor-bar');
  armorBar.style.width = `${(player.armor / player.maxArmor) * 100}%`;
  armorBar.classList.toggle('low', player.armor < 35);
  el('jetpack-value').textContent = `${Math.round(player.jetpack * 100)}%`;
  el('jetpack-bar').style.width = `${player.jetpack * 100}%`;
  const ageMinutes = Math.max(0, Math.floor((Date.now() - Date.parse(BUILD.committedAt)) / 60000));
  el('build-age').textContent = ageMinutes < 1 ? 'just now' : `${ageMinutes} min ago`;
  el('weapon-name').textContent = weapons.weapon.name;
  el('ammo-value').textContent = weapons.ammo[weapons.index];
  el('reserve-value').textContent = weapons.reserve[weapons.index];
  const heatBar = el('heat-bar');
  heatBar.style.width = `${weapons.heat * 100}%`;
  heatBar.classList.toggle('over', weapons.overheated);
  const lockLabel = el('lock-label');
  lockLabel.classList.toggle('hidden', weapons.weapon.id !== 'missile' || !weapons.lockedTarget);
  lockLabel.textContent = weapons.lockProgress >= 1 ? 'LOCK ACQUIRED — FIRE' : `LOCKING ${Math.round(weapons.lockProgress * 100)}%`;
  if (weapons.weapon.charge) {
    el('weapon-name').textContent = `GAUSS RIFLE ${weapons.charge > 0 ? `[${Math.round(weapons.charge * 100)}%]` : ''}`;
  }
  hitMarker = Math.max(0, hitMarker - dt);
  crosshair.classList.toggle('hit', hitMarker > 0);
  flashTimer = Math.max(0, flashTimer - dt);
  damageFlash.style.opacity = flashTimer > 0 ? (flashTimer / 0.4) * 0.9 : 0;
  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) centerMsg.textContent = '';
  }
  bootNote.textContent = `${ARENAS[arenaIndex].label} // ${wave ? `WAVE ${wave}` : 'STANDBY'} // ${Math.round(1 / Math.max(dt, 0.001))} FPS`;
}

function update(dt) {
  if (!running) return;
  terrain.update?.(dt);
  const now = clock.elapsedTime;
  let activeInput = input;
  if (demoMode && demoPilot) {
    const pilotSelf = { ...player, weapons, yaw: player.yaw, pitch: player.pitch };
    activeInput = demoPilot.update(dt, pilotSelf, enemies, terrain, now);
    player.yaw = pilotSelf.yaw;
    player.pitch = pilotSelf.pitch;
    if (weapons.weapon.charge && weapons.charge > 0.82) activeInput.fire = false;
  }
  player.update(dt, activeInput, shake);
  const aimDirection = camera.getWorldDirection(new THREE.Vector3());
  const aimPoint = demoMode && demoPilot ? demoPilot.aimPoint(camera, player.getAimPoint()) : player.getAimPoint();
  weapons.update(dt, activeInput, aimPoint, enemies, activeInput.fire);
  for (const enemy of enemies) {
    enemy.update(dt, player, terrain, enemyFire);
    if (enemy.dead && enemy.deathTimer <= 0) {
      enemy.dispose();
      enemies.splice(enemies.indexOf(enemy), 1);
    }
  }
  if (enemies.length === 0 && kills >= killTotal - 1) spawnWave();
  if (player.armor <= 0) {
    running = false;
    player.respawn();
    showMenu();
  }
  updateHud(dt);
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
}

function onKey(event, isDown) {
  const key = event.code;
  if (isDown && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight', 'Space', 'ControlLeft', 'ControlRight'].includes(key)) disableDemo();
  if (key === 'KeyW') input.forward = isDown;
  if (key === 'KeyS') input.backward = isDown;
  if (key === 'KeyA') input.left = isDown;
  if (key === 'KeyD') input.right = isDown;
  if (key === 'ShiftLeft' || key === 'ShiftRight') input.sprint = isDown;
  if (key === 'Space') input.jetpack = isDown;
  if (key === 'ControlLeft' || key === 'ControlRight') input.descend = isDown;
  if (!isDown) return;
  if (key === 'Digit1') weapons?.switchTo(0);
  if (key === 'Digit2') weapons?.switchTo(1);
  if (key === 'Digit3') weapons?.switchTo(2);
  if (key === 'KeyQ') weapons?.cycle(1);
  if (key === 'KeyR') weapons?.reload();
  if (key === 'KeyV' && isDown && running && player) {
    const mode = player.toggleView();
    showMessage(mode === 'third' ? 'THIRD-PERSON VIEW' : 'COCKPIT VIEW', 1.3);
  }
}

window.addEventListener('keydown', e => { onKey(e, true); if (e.code === 'Space') e.preventDefault(); });
window.addEventListener('keyup', e => onKey(e, false));
function fireDown() { input.fire = true; }
function fireUp() { input.fire = false; }
window.addEventListener('mousedown', e => {
  if (isTouch) return;
  if (e.button !== 0) return;
  disableDemo();
  fireDown();
  if (running && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.()?.catch?.(() => {});
  }
});
window.addEventListener('mouseup', e => { if (e.button === 0) fireUp(); });
window.__mech = { get game() { return { player, weapons, enemies, terrain, scene, renderer, camera, input,
  get demoPilot() { return demoPilot; }, get running() { return running; } }; } };
window.addEventListener('contextmenu', e => e.preventDefault());
window.addEventListener('mousemove', e => {
  if (running && document.pointerLockElement === renderer.domElement) player.look(e.movementX, e.movementY);
});
document.addEventListener('pointerlockchange', () => {
  if (isTouch) return;
  if (running && document.pointerLockElement !== renderer.domElement) {
    running = false;
    input.fire = false;
    showMenu();
  }
});
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const joystick = el('joystick');
const knob = el('joystick-knob');
let joystickPointer = null;
let lookPointer = null;
let lastLook = { x: 0, y: 0 };

function resetJoystick() {
  input.forward = input.backward = input.left = input.right = false;
  input.sprint = false;
  knob.style.transform = '';
}

joystick.addEventListener('pointerdown', e => {
  joystickPointer = e.pointerId;
  try { joystick.setPointerCapture(e.pointerId); } catch {}
  updateJoystick(e);
});
joystick.addEventListener('pointermove', e => {
  if (e.pointerId === joystickPointer) updateJoystick(e);
});
const endJoystick = e => {
  if (e.pointerId === joystickPointer) { joystickPointer = null; resetJoystick(); }
};
joystick.addEventListener('pointerup', endJoystick);
joystick.addEventListener('pointercancel', endJoystick);

function updateJoystick(e) {
  const rect = joystick.getBoundingClientRect();
  const dx = e.clientX - (rect.left + rect.width / 2);
  const dy = e.clientY - (rect.top + rect.height / 2);
  const radius = Math.min(rect.width, rect.height) / 2;
  const magnitude = Math.min(radius - 10, Math.hypot(dx, dy));
  const angle = Math.atan2(dy, dx);
  const nx = Math.cos(angle) * magnitude / (radius - 10);
  const ny = Math.sin(angle) * magnitude / (radius - 10);
  knob.style.transform = `translate(${nx * 30}px, ${ny * 30}px)`;
  const dead = 0.22;
  input.forward = ny < -dead;
  input.backward = ny > dead;
  input.left = nx < -dead;
  input.right = nx > dead;
  input.sprint = magnitude > (radius - 10) * 0.9 && input.forward;
}

const lookSurface = el('touch-look');
lookSurface.addEventListener('pointerdown', e => {
  lookPointer = e.pointerId;
  lastLook = { x: e.clientX, y: e.clientY };
  try { lookSurface.setPointerCapture(e.pointerId); } catch {}
});
lookSurface.addEventListener('pointermove', e => {
  if (e.pointerId !== lookPointer || !running) return;
  player.look((e.clientX - lastLook.x) * 1.5, (e.clientY - lastLook.y) * 1.5);
  lastLook = { x: e.clientX, y: e.clientY };
});
const endLook = e => { if (e.pointerId === lookPointer) lookPointer = null; };
lookSurface.addEventListener('pointerup', endLook);
lookSurface.addEventListener('pointercancel', endLook);

const touchFire = el('touch-fire');
touchFire.addEventListener('pointerdown', e => {
  e.preventDefault();
  try { touchFire.setPointerCapture(e.pointerId); } catch {}
  touchFire.classList.add('active');
  fireDown();
});
const endFire = e => {
  e.preventDefault();
  touchFire.classList.remove('active');
  fireUp();
};
touchFire.addEventListener('pointerup', endFire);
touchFire.addEventListener('pointercancel', endFire);
el('touch-view').addEventListener('click', () => {
  if (!player) return;
  const mode = player.toggleView();
  showMessage(mode === 'third' ? 'THIRD-PERSON VIEW' : 'COCKPIT VIEW', 1.3);
});
el('touch-weapon').addEventListener('click', () => weapons?.cycle(1));
el('touch-reload').addEventListener('click', () => weapons?.reload());
el('lobby-btn').addEventListener('click', () => {
  disableDemo('LOBBY');
  showMenu();
});

const params = new URLSearchParams(location.search);
const headlessDemo = params.get('headless') === '1';
if (headlessDemo) {
  const originalRender = renderer.render.bind(renderer);
  renderer.render = () => {};
  window.__mech.step = (seconds = 10, step = 1 / 30) => {
    for (let i = 0; i < seconds / step; i++) {
      clock.getDelta();
      update(step);
    }
    const game = window.__mech.game;
    return {
      time: seconds, player: [game.player.position.x, game.player.position.z, game.player.armor],
      ammo: game.weapons.ammo[0], kills, enemies: game.enemies.length,
      states: game.enemies.map(enemy => enemy.pilot.state),
      demoState: game.demoPilot.state,
    };
  };
}
if (params.get('demo') !== '0') {
  requestAnimationFrame(() => startGame());
}

showMenu();
animate();
