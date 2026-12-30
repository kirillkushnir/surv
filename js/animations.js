import * as THREE from 'three';
import { pickAnimationClip } from './assetLoader.js';

const BURST_GEO_BOX = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const BURST_GEO_PUFF = new THREE.IcosahedronGeometry(0.11, 0);

const BURST_MATS = {
  wood: new THREE.MeshStandardMaterial({ color: 0xb88b58, roughness: 0.85 }),
  leaves: new THREE.MeshStandardMaterial({ color: 0x4d7d39, roughness: 0.85 }),
  dirt: new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.95 }),
  water: new THREE.MeshStandardMaterial({ color: 0x6ac4db, roughness: 0.2, transparent: true, opacity: 0.85 }),
  steam: new THREE.MeshStandardMaterial({ color: 0xdce4e2, roughness: 1.0, transparent: true, opacity: 0.72 }),
};

const ACTION_DURATIONS = {
  chop: 0.42,
  dig: 0.55,
  gather: 0.36,
  drink: 0.75,
  eat: 0.62,
  shoot: 0.38,
  build: 0.65,
  relief: 0.85,
};


export function createPlayerAnimator({ scene, playerMesh, world, playerModel = null, onAction = null }) {
  let walkPhase = 0;
  let active = null; // { type, elapsed, duration }
  const particles = [];
  let glbRig = null; // { root, mixer, actions, current, oneshotActive }

  function findBone(root, patterns) {
    let found = null;
    root.traverse((obj) => {
      if (found || !obj.isBone) return;
      for (const rx of patterns) {
        if (rx.test(obj.name)) {
          found = obj;
          break;
        }
      }
    });
    return found;
  }

  function attachSlotToBone(slot, bone, pos, rot) {
    if (!slot || !bone) return;
    bone.updateWorldMatrix(true, false);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    bone.add(slot);
    slot.position.set(pos[0] / ws.x, pos[1] / ws.y, pos[2] / ws.z);
    slot.rotation.set(rot[0], rot[1], rot[2]);
    slot.scale.set(1 / ws.x, 1 / ws.y, 1 / ws.z);
  }

  function attachGlbCharacter(assets) {
    if (playerModel && playerModel.isLoaded()) return true;
    if (!assets || !assets.has('player')) return false;
    const inst = assets.instantiate('player');
    if (!inst) return false;

    const ud = playerMesh.userData;
    // Скрываем только процедурные части тела, не трогая контейнеры экипировки
    for (const part of [ud.body, ud.head, ud.legL, ud.legR, ud.beltMesh, ud.slingStrap]) {
      if (part) part.visible = false;
    }
    for (const arm of [ud.armL, ud.armR]) {
      if (!arm) continue;
      for (const ch of arm.children) {
        if (ch.isMesh) ch.visible = false;
      }
    }

    const root = inst.scene;
    playerMesh.add(root);
    playerMesh.updateMatrixWorld(true);

    // Переносим слоты рук, рюкзака и лука на кости скелета
    const rightHand = findBone(root, [/righthand$/i, /hand[._-]?r/i, /mixamorig.*righthand$/i]);
    const leftHand = findBone(root, [/lefthand$/i, /hand[._-]?l/i, /mixamorig.*lefthand$/i]);
    const spine = findBone(root, [/spine2/i, /chest/i, /upperchest/i, /spine1/i, /spine/i]);
    const hips = findBone(root, [/hips/i, /pelvis/i]);

    if (rightHand && ud.handSlotR) attachSlotToBone(ud.handSlotR, rightHand, [0, 0.06, 0.04], [Math.PI / 2, 0, 0]);
    if (leftHand && ud.handSlotL) attachSlotToBone(ud.handSlotL, leftHand, [0, 0.06, 0.04], [Math.PI / 2, 0, 0]);
    if (spine) {
      if (ud.pack) attachSlotToBone(ud.pack, spine, [0, 0.06, -0.22], [0, 0, 0]);
      if (ud.bigPack) attachSlotToBone(ud.bigPack, spine, [0, -1.06, 0.08], [0, 0, 0]);
      if (ud.frontPack) attachSlotToBone(ud.frontPack, spine, [0, 0.04, 0.22], [0, 0, 0]);
      if (ud.bowBackSlot) attachSlotToBone(ud.bowBackSlot, spine, [0, 0.08, -0.24], [0, Math.PI / 2, -0.52]);
    }
    if (hips) {
      if (ud.beltSlotR) attachSlotToBone(ud.beltSlotR, hips, [0.24, -0.04, 0.02], [0.15, 0, -0.2]);
      if (ud.beltSlotL) attachSlotToBone(ud.beltSlotL, hips, [-0.24, -0.04, 0.02], [0.15, 0, 0.2]);
    }

    const mixer = new THREE.AnimationMixer(root);
    const clips = inst.animations || [];
    const idleClip = pickAnimationClip(clips, [/idle/i, /stand/i, /breath/i]) || clips[0] || null;
    const walkClip = pickAnimationClip(clips, [/walk/i, /jog/i]) || idleClip;
    const runClip = pickAnimationClip(clips, [/run/i, /sprint/i]) || walkClip;
    const actionClip = pickAnimationClip(clips, [/chop/i, /swing/i, /slash/i, /attack/i, /hit/i, /axe/i]);
    const gatherClip = pickAnimationClip(clips, [/gather/i, /pick/i, /interact/i, /crouch/i]) || actionClip;

    const actions = {
      idle: idleClip ? mixer.clipAction(idleClip) : null,
      walk: walkClip ? mixer.clipAction(walkClip) : null,
      run: runClip ? mixer.clipAction(runClip) : null,
      action: actionClip ? mixer.clipAction(actionClip) : null,
      gather: gatherClip ? mixer.clipAction(gatherClip) : null,
    };

    for (const k of ['action', 'gather']) {
      if (actions[k]) {
        actions[k].setLoop(THREE.LoopOnce, 1);
        actions[k].clampWhenFinished = false;
      }
    }

    if (actions.idle) actions.idle.play();
    glbRig = { root, mixer, actions, current: actions.idle };
    return true;
  }

  function fadeGlbTo(nextAction, dur = 0.18) {
    if (!glbRig || !nextAction || glbRig.current === nextAction) return;
    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    if (glbRig.current) glbRig.current.crossFadeTo(nextAction, dur, false);
    glbRig.current = nextAction;
  }

  function play(type) {
    const duration = ACTION_DURATIONS[type];
    if (!duration && type !== 'attack' && type !== 'Attack' && type !== 'Gather') return;
    if (playerModel && playerModel.isLoaded()) {
      playerModel.playAction(type);
      if (onAction) onAction(type);
      return;
    }
    if (!duration) return;
    active = { type, elapsed: 0, duration };
    if (onAction) onAction(type);
  }

  // === ЕДИНЫЙ ПУЛ МЯГКИХ БРЫЗГ ВОДЫ (без 3D-кубиков, 1 draw call) ===
  function createSoftDropletTexture(size = 64) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const half = size * 0.5;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, 'rgba(242, 252, 255, 0.95)');
    g.addColorStop(0.42, 'rgba(182, 228, 242, 0.72)');
    g.addColorStop(0.76, 'rgba(130, 198, 222, 0.24)');
    g.addColorStop(1.0, 'rgba(120, 190, 215, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  const SPLASH_MAX = 48;
  const sPos = new Float32Array(SPLASH_MAX * 3);
  const sAlpha = new Float32Array(SPLASH_MAX);
  const sSize = new Float32Array(SPLASH_MAX);
  const sLife = new Float32Array(SPLASH_MAX);
  const sVel = [];
  for (let i = 0; i < SPLASH_MAX; i++) {
    sPos[i * 3 + 1] = -999;
    sAlpha[i] = 0;
    sSize[i] = 0.08;
    sLife[i] = 0;
    sVel.push({ vx: 0, vy: 0, vz: 0, max: 0.5, baseSize: 0.12 });
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute('aAlpha', new THREE.BufferAttribute(sAlpha, 1));
  sGeo.setAttribute('aSize', new THREE.BufferAttribute(sSize, 1));
  const sTex = createSoftDropletTexture(64);
  const sMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uMap: { value: sTex },
    },
    vertexShader: `
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(aSize * (280.0 / max(1.5, -mv.z)), 2.0, 42.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a <= 0.01) discard;
        gl_FragColor = vec4(tex.rgb, a);
      }
    `,
  });
  const splashPoints = new THREE.Points(sGeo, sMat);
  splashPoints.frustumCulled = false;
  splashPoints.visible = false;
  scene.add(splashPoints);
  let splashCursor = 0;

  function spawnWaterSplash(x, y, z, count = 10) {
    for (let i = 0; i < count; i++) {
      const idx = splashCursor;
      splashCursor = (splashCursor + 1) % SPLASH_MAX;
      const a = Math.random() * Math.PI * 2;
      const spd = 0.45 + Math.random() * 1.15;
      sPos[idx * 3] = x + (Math.random() - 0.5) * 0.24;
      sPos[idx * 3 + 1] = y + 0.04 + Math.random() * 0.1;
      sPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 0.24;
      sLife[idx] = 0.001;
      const baseSize = 0.14 + Math.random() * 0.14;
      sSize[idx] = baseSize;
      sAlpha[idx] = 0.78;
      sVel[idx] = {
        vx: Math.cos(a) * spd,
        vy: 1.15 + Math.random() * 1.25,
        vz: Math.sin(a) * spd,
        max: 0.42 + Math.random() * 0.26,
        baseSize,
      };
    }
    splashPoints.visible = true;
    sGeo.attributes.position.needsUpdate = true;
    sGeo.attributes.aAlpha.needsUpdate = true;
    sGeo.attributes.aSize.needsUpdate = true;
  }

  function updateWaterSplashes(dt) {
    let activeCount = 0;
    let dirty = false;
    for (let i = 0; i < SPLASH_MAX; i++) {
      if (sLife[i] <= 0) continue;
      dirty = true;
      sLife[i] += dt;
      const ratio = sLife[i] / sVel[i].max;
      if (ratio >= 1) {
        sLife[i] = 0;
        sAlpha[i] = 0;
        sPos[i * 3 + 1] = -999;
      } else {
        activeCount++;
        sVel[i].vy -= 5.8 * dt;
        sPos[i * 3] += sVel[i].vx * dt;
        sPos[i * 3 + 1] += sVel[i].vy * dt;
        sPos[i * 3 + 2] += sVel[i].vz * dt;
        sSize[i] = sVel[i].baseSize * (1 + ratio * 0.65);
        sAlpha[i] = (1 - ratio) * (1 - ratio) * 0.82;
      }
    }
    splashPoints.visible = activeCount > 0;
    if (dirty) {
      sGeo.attributes.position.needsUpdate = true;
      sGeo.attributes.aAlpha.needsUpdate = true;
      sGeo.attributes.aSize.needsUpdate = true;
    }
  }

  function spawnBurst(x, y, z, kind = 'wood') {
    if (kind === 'water') {
      spawnWaterSplash(x, y, z, 10);
      return;
    }
    const mat = BURST_MATS[kind] || BURST_MATS.wood;
    const isSteam = kind === 'steam';
    const geo = isSteam ? BURST_GEO_PUFF : BURST_GEO_BOX;
    const count = isSteam ? 9 : 7;

    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      const a = Math.random() * Math.PI * 2;
      const spd = isSteam ? 0.4 + Math.random() * 0.7 : 1.1 + Math.random() * 1.9;
      m.position.set(
        x + (Math.random() - 0.5) * 0.25,
        y + (isSteam ? 0.15 : 0.2) + Math.random() * 0.25,
        z + (Math.random() - 0.5) * 0.25
      );
      const sc = isSteam ? 0.9 + Math.random() * 0.8 : 0.6 + Math.random() * 0.75;
      m.scale.setScalar(sc);
      scene.add(m);

      particles.push({
        mesh: m,
        vx: Math.cos(a) * spd,
        vy: isSteam ? 1.5 + Math.random() * 1.1 : 2.1 + Math.random() * 1.8,
        vz: Math.sin(a) * spd,
        gravity: isSteam ? -0.4 : 8.5,
        grow: isSteam ? 1.5 : -0.45,
        life: 0,
        maxLife: isSteam ? 0.95 + Math.random() * 0.4 : 0.45 + Math.random() * 0.22,
      });
    }
  }

  function updateParticles(dt) {
    updateWaterSplashes(dt);
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
        continue;
      }
      p.vy -= p.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 5;
      p.mesh.rotation.y += dt * 4;

      const s = Math.max(0.05, p.mesh.scale.x + p.grow * dt);
      p.mesh.scale.setScalar(s);
    }
  }

  function update(
    dt,
    now,
    { x, z, rotY, moving, sprinting, crouching = false, aimingBow = false, speedRatio = 1, fishing, wetness }
  ) {
    updateParticles(dt);

    const ud = playerMesh.userData;
    const baseY = world.getHeightAt(x, z);

    // Если загружен реалистичный 3D-персонаж из js/playerModel.js — крутим его AnimationMixer
    if (playerModel && playerModel.isLoaded()) {
      playerMesh.position.set(x, baseY, z);
      playerMesh.rotation.set(0, rotY, 0);
      playerModel.update(dt, { moving, sprinting, crouching, aimingBow, speedRatio });
      return;
    }

    // Фоллбэк для устаревшего glbRig из assetLoader
    if (glbRig) {
      playerMesh.position.set(x, baseY, z);
      playerMesh.rotation.set(0, rotY, 0);

      let targetAct = moving ? (sprinting ? glbRig.actions.run : glbRig.actions.walk) : glbRig.actions.idle;
      if (active) {
        active.elapsed += dt;
        const isGather = active.type === 'gather' || active.type === 'dig';
        const actClip = isGather ? glbRig.actions.gather : glbRig.actions.action;
        if (actClip) targetAct = actClip;
        if (active.elapsed >= active.duration) active = null;
      }
      if (targetAct) fadeGlbTo(targetAct, active ? 0.1 : 0.18);
      glbRig.mixer.update(dt);
      return;
    }

    // Базовые значения позы
    let bobY = 0;
    let tiltX = 0;
    let bodyY = 1.05;
    let headY = 1.65;
    let headRotX = 0;
    let legLX = 0;
    let legRX = 0;
    let armLX = 0;
    let armLZ = 0;
    let armRX = 0;
    let armRZ = 0;

    // 1. Покой, ходьба и бег
    if (moving) {
      const freq = sprinting ? 15.5 : 10.5;
      walkPhase += dt * freq;
      const swing = sprinting ? 0.88 : 0.55;
      const armSwing = sprinting ? 0.78 : 0.44;

      legLX = Math.sin(walkPhase) * swing;
      legRX = -Math.sin(walkPhase) * swing;
      armLX = -Math.sin(walkPhase) * armSwing;
      armRX = Math.sin(walkPhase) * armSwing;

      bobY = Math.abs(Math.sin(walkPhase)) * (sprinting ? 0.095 : 0.045);
      tiltX = sprinting ? 0.14 : 0.04;
    } else {
      walkPhase = 0;
      const breath = Math.sin(now * 0.0028) * 0.018;
      bodyY += breath;
      headY += breath * 1.15;
      armLZ = 0.04 + Math.sin(now * 0.0028) * 0.025;
      armRZ = -0.04 - Math.sin(now * 0.0028) * 0.025;

      // Лёгкая дрожь, если сильно промок
      if (wetness > 60) {
        const shiver = Math.sin(now * 0.055) * 0.035;
        armLZ += shiver;
        armRZ -= shiver;
      }
    }

    // 2. Поверх — одноразовая анимация действия
    if (active) {
      active.elapsed += dt;
      const p = Math.min(1, active.elapsed / active.duration);
      const wave = Math.sin(p * Math.PI);

      if (active.type === 'chop') {
        const strike = p < 0.4 ? -(p / 0.4) * 2.1 : -2.1 + ((p - 0.4) / 0.6) * 2.75;
        armRX = strike;
        armLX = -0.35 * wave;
        tiltX += 0.18 * wave;
      } else if (active.type === 'dig') {
        tiltX += 0.42 * wave;
        bobY -= 0.14 * wave;
        const scoop = Math.sin(p * Math.PI * 2);
        armRX = -0.85 - scoop * 0.45;
        armLX = -0.85 + scoop * 0.35;
      } else if (active.type === 'gather') {
        tiltX += 0.36 * wave;
        bobY -= 0.16 * wave;
        armRX = -1.05 * wave;
        armLX = -0.55 * wave;
      } else if (active.type === 'drink') {
        armRX = -1.75 * wave;
        armRZ = 0.28 * wave;
        headRotX = -0.32 * wave;
      } else if (active.type === 'eat') {
        const bite = Math.abs(Math.sin(p * Math.PI * 2));
        armRX = -1.5 * bite;
        armRZ = 0.25 * bite;
        headRotX = 0.16 * bite;
      } else if (active.type === 'shoot') {
        const draw = p < 0.55 ? p / 0.55 : 1 - (p - 0.55) / 0.45;
        armLX = -1.45 * draw;
        armRX = -1.15 * draw;
        armRZ = -0.35 * draw;
      } else if (active.type === 'build') {
        tiltX += 0.32 * wave;
        bobY -= 0.15 * wave;
        const hammer = Math.sin(p * Math.PI * 3);
        armRX = -0.95 + hammer * 0.5;
        armLX = -0.95 - hammer * 0.5;
      } else if (active.type === 'relief') {
        bobY -= 0.26 * wave;
        tiltX += 0.24 * wave;
        legLX = -0.45 * wave;
        legRX = -0.45 * wave;
      }

      if (active.elapsed >= active.duration) {
        active = null;
      }
    }

    playerMesh.position.set(x, baseY + bobY, z);
    playerMesh.rotation.y = rotY;
    playerMesh.rotation.x = tiltX;

    if (ud.body) ud.body.position.y = bodyY;
    if (ud.head) {
      ud.head.position.y = headY;
      ud.head.rotation.x = headRotX;
    }

    ud.legL.rotation.x = legLX;
    ud.legR.rotation.x = legRX;
    ud.armL.rotation.x = armLX;
    ud.armL.rotation.z = armLZ;
    if (!fishing) {
      ud.armR.rotation.x = armRX;
      ud.armR.rotation.z = armRZ;
    }
  }

  return { play, spawnBurst, update, updateParticles, attachGlbCharacter };
}