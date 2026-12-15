import * as THREE from 'three';
import { getHeightAt } from './world.js';

// === СИСТЕМА СЛЕДОВ И ВЫСЛЕЖИВАНИЯ (v1.6) ===
// Использует InstancedMesh: до 180 следов на карте за 4 draw call'а.

const MAX_TRACKS = 180;
const BASE_LIFETIME = 165; // секунд до полного исчезновения в сухую погоду

const ANIMAL_NAMES = {
  hare: 'Лесной заяц',
  deer: 'Лесной олень',
  boar: 'Дикий кабан',
  wolf: 'Серый волк',
  alpha_wolf: 'Альфа-волк (вожак стаи)',
  bear: 'Бурый медведь',
};

const COMPASS_DIRS = [
  'на север',
  'на северо-восток',
  'на восток',
  'на юго-восток',
  'на юг',
  'на юго-запад',
  'на запад',
  'на северо-запад',
];

function angleToCompassText(rotY) {
  // В мире: -Z — север, +X — восток, +Z — юг, -X — запад
  const fx = Math.sin(rotY);
  const fz = Math.cos(rotY);
  const deg = ((Math.atan2(fx, -fz) * 180) / Math.PI + 360) % 360;
  const idx = Math.round(deg / 45) % 8;
  return COMPASS_DIRS[idx];
}

// Форма копыта (олень / кабан), остриё направлено в -Y (после rotateX(-PI/2) -> +Z)
function createHoofGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.02, -0.14);
  s.quadraticCurveTo(-0.11, -0.05, -0.09, 0.09);
  s.quadraticCurveTo(-0.04, 0.13, -0.015, 0.06);
  s.lineTo(-0.015, -0.08);
  s.closePath();

  const s2 = new THREE.Shape();
  s2.moveTo(0.02, -0.14);
  s2.quadraticCurveTo(0.11, -0.05, 0.09, 0.09);
  s2.quadraticCurveTo(0.04, 0.13, 0.015, 0.06);
  s2.lineTo(0.015, -0.08);
  s2.closePath();

  const geo = new THREE.ShapeGeometry([s, s2], 5);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// Форма лапы (волк / заяц), пальцы направлены в -Y (после rotateX(-PI/2) -> +Z)
function createPawGeometry() {
  const shapes = [];
  // Центральная подушечка
  const pad = new THREE.Shape();
  pad.absellipse(0, 0.05, 0.065, 0.055, 0, Math.PI * 2, false, 0);
  shapes.push(pad);

  // 4 пальца впереди (направление движения)
  const toes = [
    [-0.085, -0.025, 0.026, 0.036],
    [-0.032, -0.085, 0.026, 0.038],
    [0.032, -0.085, 0.026, 0.038],
    [0.085, -0.025, 0.026, 0.036],
  ];
  for (const [tx, ty, rx, ry] of toes) {
    const t = new THREE.Shape();
    t.absellipse(tx, ty, rx, ry, 0, Math.PI * 2, false, 0);
    shapes.push(t);
  }

  const geo = new THREE.ShapeGeometry(shapes, 5);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

// Капля крови или яда
function createDropGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.12);
  s.quadraticCurveTo(0.09, 0.01, 0.06, 0.09);
  s.quadraticCurveTo(0, 0.14, -0.06, 0.09);
  s.quadraticCurveTo(-0.09, 0.01, 0, -0.12);
  const geo = new THREE.ShapeGeometry(s, 5);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function makeDecalMat(color, opacity = 0.78) {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

// Временная 3D-стрелка направления после осмотра следа
function createGuideArrowMesh() {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(0, -0.62);
  s.lineTo(0.24, -0.18);
  s.lineTo(0.09, -0.18);
  s.lineTo(0.09, 0.35);
  s.lineTo(-0.09, 0.35);
  s.lineTo(-0.09, -0.18);
  s.lineTo(-0.24, -0.18);
  s.closePath();

  const arrowGeo = new THREE.ShapeGeometry(s);
  arrowGeo.rotateX(-Math.PI / 2);
  const arrow = new THREE.Mesh(
    arrowGeo,
    new THREE.MeshBasicMaterial({
      color: 0xf4dc8c,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  g.add(arrow);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.45, 0.56, 20),
    new THREE.MeshBasicMaterial({
      color: 0x9ce072,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);

  g.visible = false;
  g.userData.arrow = arrow;
  g.userData.ring = ring;
  return g;
}

export function createTrackingSystem(ctx) {
  const {
    scene,
    world,
    showToast,
    openActionMenu,
    playerAnim,
    gainSkill,
    getRainIntensity,
  } = ctx;

  const tracks = [];
  let dirty = false;

  const meshes = {
    hoof: new THREE.InstancedMesh(createHoofGeometry(), makeDecalMat(0x211912, 0.68), MAX_TRACKS),
    paw: new THREE.InstancedMesh(createPawGeometry(), makeDecalMat(0x261d16, 0.68), MAX_TRACKS),
    blood: new THREE.InstancedMesh(createDropGeometry(), makeDecalMat(0x9e1c1c, 0.86), MAX_TRACKS),
    poison: new THREE.InstancedMesh(createDropGeometry(), makeDecalMat(0x4fbf32, 0.85), MAX_TRACKS),
  };

  for (const m of Object.values(meshes)) {
    m.count = 0;
    m.frustumCulled = false;
    m.renderOrder = 2;
    scene.add(m);
  }

  const guideArrow = createGuideArrowMesh();
  scene.add(guideArrow);
  let guideTimer = 0;

  // Переиспользуемые векторы/матрицы — 0 аллокаций в игровом цикле
  const tmpNormal = new THREE.Vector3();
  const tmpFwd = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpFwdAligned = new THREE.Vector3();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpRotMat = new THREE.Matrix4();
  const tmpMat = new THREE.Matrix4();

  function buildSlopeMatrix(x, z, rotY, scale, yOff = 0.045) {
    const y = getHeightAt(x, z) + yOff;
    const hL = getHeightAt(x - 0.25, z);
    const hR = getHeightAt(x + 0.25, z);
    const hD = getHeightAt(x, z - 0.25);
    const hU = getHeightAt(x, z + 0.25);

    tmpNormal.set(hL - hR, 0.5, hD - hU).normalize();
    tmpFwd.set(Math.sin(rotY), 0, Math.cos(rotY));
    tmpRight.crossVectors(tmpNormal, tmpFwd).normalize();
    tmpFwdAligned.crossVectors(tmpRight, tmpNormal).normalize();

    tmpRotMat.makeBasis(tmpRight, tmpNormal, tmpFwdAligned);
    tmpPos.set(x, y, z);
    tmpScale.set(scale, scale, scale);
    tmpMat.copy(tmpRotMat).scale(tmpScale).setPosition(tmpPos);
    return tmpMat;
  }

  function addTrack({
    x,
    z,
    rotY,
    animalType,
    isAlpha = false,
    wounded = false,
    poisoned = false,
    running = false,
  }) {
    const soil = world.getSoilAt ? world.getSoilAt(x, z) : { id: 'loam' };
    // На твёрдых скалах обычные следы почти не остаются, а кровь/яд видны везде
    if (soil.id === 'rocky' && !wounded && !poisoned && Math.random() < 0.72) return;

    const kind = poisoned
      ? 'poison'
      : wounded
        ? 'blood'
        : animalType === 'deer' || animalType === 'boar'
          ? 'hoof'
          : 'paw';

    const baseScale =
      kind === 'blood' || kind === 'poison'
        ? 1.05
        : animalType === 'bear'
          ? 1.72
          : isAlpha
            ? 1.35
            : animalType === 'hare'
              ? 0.65
              : animalType === 'deer'
                ? 1.15
                : 1.0;

    if (tracks.length >= MAX_TRACKS) {
      tracks.shift();
    }

    tracks.push({
      x,
      z,
      rotY,
      animalType: isAlpha ? 'alpha_wolf' : animalType,
      kind,
      wounded,
      poisoned,
      running,
      scale: baseScale,
      age: 0,
      maxAge: wounded || poisoned ? BASE_LIFETIME * 1.35 : BASE_LIFETIME,
      inspected: false,
    });
    dirty = true;
  }

  function rebuildInstances() {
    const counts = { hoof: 0, paw: 0, blood: 0, poison: 0 };

    for (let i = 0; i < tracks.length; i++) {
      const t = tracks[i];
      const idx = counts[t.kind];
      if (idx >= MAX_TRACKS) continue;

      // Постепенно уменьшаем след в последние 25% жизни для плавного исчезновения
      const lifeRatio = 1 - t.age / t.maxAge;
      const fadeScale = lifeRatio < 0.25 ? t.scale * Math.max(0.15, lifeRatio / 0.25) : t.scale;
      const mat = buildSlopeMatrix(t.x, t.z, t.rotY, fadeScale);

      meshes[t.kind].setMatrixAt(idx, mat);
      counts[t.kind] = idx + 1;
    }

    for (const key of Object.keys(meshes)) {
      meshes[key].count = counts[key];
      meshes[key].instanceMatrix.needsUpdate = true;
    }
    dirty = false;
  }

  function findNearestTrack(x, z, maxDist = 2.4) {
    let best = null;
    let bestD = maxDist;
    for (let i = tracks.length - 1; i >= 0; i--) {
      const t = tracks[i];
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  function showDirectionGuide(track) {
    const mat = buildSlopeMatrix(track.x, track.z, track.rotY, 1.0, 0.08);
    guideArrow.position.setFromMatrixPosition(mat);
    guideArrow.quaternion.setFromRotationMatrix(mat);
    guideArrow.userData.arrow.material.color.setHex(
      track.poisoned ? 0x6ef04d : track.wounded ? 0xf25c54 : 0xf4dc8c
    );
    guideArrow.visible = true;
    guideTimer = 6.5;
  }

  function inspectTrack(track) {
    if (!track) return;
    const name = ANIMAL_NAMES[track.animalType] || 'Дикий зверь';
    const dir = angleToCompassText(track.rotY);

    let freshness;
    if (track.age < 25) freshness = 'совсем свежий (только что прошёл)';
    else if (track.age < 75) freshness = 'недавний (1–2 мин назад)';
    else freshness = 'старый след (скоро пропадёт)';

    const stateNote = track.poisoned
      ? 'Зверь отравлен ядом — иди по зелёным каплям!'
      : track.wounded
        ? 'На земле кровь — зверь ранен и ослаблен'
        : track.running
          ? 'Зверь бежал быстро'
          : 'Зверь шёл спокойно';

    showDirectionGuide(track);
    if (playerAnim) playerAnim.play('gather');

    if (!track.inspected) {
      track.inspected = true;
      if (gainSkill) gainSkill('fitness', 0.08);
    }

    const title = track.poisoned
      ? `Ядовитый след: ${name}`
      : track.wounded
        ? `Кровавый след: ${name}`
        : `След: ${name}`;

    if (openActionMenu) {
      openActionMenu(title, `${freshness} · Ушёл ${dir}`, [
        {
          label: `Идти по следу (${dir})`,
          hint: stateNote,
          accent: true,
          run: () => {
            showDirectionGuide(track);
            showToast(`${name}: ушёл ${dir} (${freshness})`);
          },
        },
      ]);
    } else {
      showToast(`${name} прошёл ${dir} — ${freshness}`);
    }
  }

  let syncAccum = 0;

  function update(dt, now) {
    if (guideTimer > 0) {
      guideTimer -= dt;
      if (guideTimer <= 0) {
        guideArrow.visible = false;
      } else {
        const pulse = 1 + Math.sin(now * 0.008) * 0.08;
        guideArrow.scale.setScalar(pulse);
      }
    }

    if (tracks.length === 0) return;

    // Дождь смывает следы почти в 3 раза быстрее
    const rain = getRainIntensity ? getRainIntensity() : 0;
    const ageStep = dt * (1 + rain * 2.2);

    let removed = false;
    for (let i = tracks.length - 1; i >= 0; i--) {
      tracks[i].age += ageStep;
      if (tracks[i].age >= tracks[i].maxAge) {
        tracks.splice(i, 1);
        removed = true;
      }
    }

    syncAccum += dt;
    if (dirty || removed || syncAccum >= 1.5) {
      syncAccum = 0;
      rebuildInstances();
    }
  }

  function clear() {
    tracks.length = 0;
    guideTimer = 0;
    guideArrow.visible = false;
    rebuildInstances();
  }

  return {
    tracks,
    addTrack,
    findNearestTrack,
    inspectTrack,
    update,
    clear,
  };
}