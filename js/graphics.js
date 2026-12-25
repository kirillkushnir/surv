import * as THREE from 'three';
import { getHeightAt, getSoilAt, getPondFactor } from './world.js';

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 1. Процедурная карта окружения (IBL) для мягких теней и бликов воды/камня
function buildSkyEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(20, 24, 16);
  const pos = skyGeo.attributes.position;
  const cols = [];
  const topCol = new THREE.Color(0x88b0c4);
  const horCol = new THREE.Color(0xd8e0d2);
  const gndCol = new THREE.Color(0x3a4732);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const ny = pos.getY(i) / 20;
    if (ny >= 0) {
      tmp.copy(horCol).lerp(topCol, Math.pow(ny, 0.7));
    } else {
      tmp.copy(horCol).lerp(gndCol, Math.min(1, Math.pow(-ny, 0.55) * 1.3));
    }
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  skyGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));

  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // Мягкое солнечное пятно для живых бликов на воде и мокром камне
  const sunDisc = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff0cc })
  );
  sunDisc.position.set(10, 11, 6);
  envScene.add(sunDisc);

  const envRT = pmrem.fromScene(envScene, 0.04);

  skyGeo.dispose();
  skyMat.dispose();
  sunDisc.geometry.dispose();
  sunDisc.material.dispose();
  pmrem.dispose();

  return envRT.texture;
}

// Геометрия пучка травы (3 перекрещенные травинки, нормали вверх для мягкого света)
function createGrassTuftGeometry() {
  const positions = [];
  const normals = [];
  const angles = [0, Math.PI / 3, (2 * Math.PI) / 3];

  for (const a of angles) {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const w = 0.085;
    const h = 0.34;
    const lean = 0.06;

    positions.push(
      -w * c, 0, -w * s,
      w * c, 0, w * s,
      lean * -s, h, lean * c
    );
    normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

// 2. Инстансированный 3D-подлесок (трава + мелкие камешки = всего 2 draw-call'а)
function populateGroundDetail(scene, world) {
  const rng = createRng(202612);
  const half = world.WORLD_SIZE / 2 - 8;

  // --- Трава ---
  const GRASS_MAX = 5500;
  const grassGeo = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, GRASS_MAX);
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  const cBase = new THREE.Color(0x5b7a3d);
  const cDry = new THREE.Color(0x7d7e42);
  const cLush = new THREE.Color(0x436932);

  let gCount = 0;
  for (let i = 0; i < GRASS_MAX * 2 && gCount < GRASS_MAX; i++) {
    const x = (rng() - 0.5) * half * 2;
    const z = (rng() - 0.5) * half * 2;
    if (getPondFactor(x, z) < 10.6) continue;

    const soil = getSoilAt(x, z);
    if (soil.id === 'water' || soil.id === 'sand') continue;
    if (soil.id === 'rocky' && rng() < 0.72) continue;
    if (soil.id === 'clay' && rng() < 0.45) continue;

    const y = getHeightAt(x, z);
    dummy.position.set(x, y - 0.02, z);
    dummy.rotation.set(
      (rng() - 0.5) * 0.14,
      rng() * Math.PI * 2,
      (rng() - 0.5) * 0.14
    );
    const s = 0.72 + rng() * 0.78;
    dummy.scale.set(s, s * (0.75 + rng() * 0.6), s);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gCount, dummy.matrix);

    const t = rng();
    if (t < 0.55) col.copy(cBase).lerp(cLush, rng() * 0.65);
    else col.copy(cBase).lerp(cDry, rng() * 0.6);
    col.multiplyScalar(0.86 + rng() * 0.24);
    grassMesh.setColorAt(gCount, col);
    gCount++;
  }
  grassMesh.count = gCount;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  scene.add(grassMesh);

  // --- Мелкие камешки и галька ---
  const PEBBLE_MAX = 900;
  const pebbleGeo = new THREE.OctahedronGeometry(0.09, 0);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
  });
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, PEBBLE_MAX);
  pebbleMesh.castShadow = false;
  pebbleMesh.receiveShadow = true;

  const pCol = new THREE.Color();
  let pCount = 0;
  for (let i = 0; i < PEBBLE_MAX * 3 && pCount < PEBBLE_MAX; i++) {
    const x = (rng() - 0.5) * half * 2;
    const z = (rng() - 0.5) * half * 2;
    if (getPondFactor(x, z) < 7.6) continue;

    const soil = getSoilAt(x, z);
    if (soil.id === 'loam' && rng() < 0.78) continue;

    const y = getHeightAt(x, z);
    dummy.position.set(x, y + 0.02, z);
    dummy.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    const sx = 0.6 + rng() * 1.1;
    const sy = 0.35 + rng() * 0.45;
    const sz = 0.6 + rng() * 1.1;
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(pCount, dummy.matrix);

    const shade = 0.42 + rng() * 0.32;
    pCol.setRGB(shade, shade * 0.99, shade * 0.95);
    pebbleMesh.setColorAt(pCount, pCol);
    pCount++;
  }
  pebbleMesh.count = pCount;
  pebbleMesh.instanceMatrix.needsUpdate = true;
  if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
  scene.add(pebbleMesh);
}

// 3. Запуск экрана предзагрузки + компиляция шейдеров WebGL
export async function runGraphicsPreload({
  renderer,
  scene,
  camera,
  world,
  visuals = null,
  assets = null,
  fauna = null,
  wildlife = null,
  playerAnim = null,
  playerModel = null,
  animalModels = null,
  envModels = null,
}) {
  const loader = document.getElementById('boot-loader');
  const statusEl = document.getElementById('boot-status');
  const fillEl = document.getElementById('boot-fill');

  const setProgress = (pct, text) => {
    if (fillEl) fillEl.style.width = `${pct}%`;
    if (statusEl) statusEl.textContent = text;
  };

  setProgress(20, 'Генерация PBR-текстур и рельефа...');
  await nextFrame();

  setProgress(42, 'Сборка освещения и отражений неба...');
  await nextFrame();
  scene.environment = buildSkyEnvironment(renderer);
  scene.environmentIntensity = 0.52;

  if (playerModel || animalModels || envModels) {
    setProgress(50, 'Загрузка 3D-моделей персонажа, фауны и леса...');
    await nextFrame();
    await Promise.all([
      playerModel ? playerModel.load() : Promise.resolve(false),
      animalModels ? animalModels.preloadAll() : Promise.resolve([]),
      envModels
        ? envModels.preloadAll((ratio) => {
            setProgress(50 + Math.round(ratio * 22), 'Загрузка 3D-моделей окружения (.glb)...');
          })
        : Promise.resolve([]),
    ]);
    if (animalModels) {
      if (fauna && fauna.applyAnimalModels) fauna.applyAnimalModels(animalModels);
      if (wildlife && wildlife.applyAnimalModels) wildlife.applyAnimalModels(animalModels);
    }
    if (envModels && world && world.applyEnvModels) {
      world.applyEnvModels(envModels);
    }
  }

  if (assets) {
    await assets.preloadAll();
    world.applyGlbModels(assets);
    if (fauna && fauna.applyGlbModels) fauna.applyGlbModels(assets);
    if (playerAnim && playerAnim.attachGlbCharacter) playerAnim.attachGlbCharacter(assets);
  }

  setProgress(76, 'Высадка травы, папоротников и шейдеров воды...');
  await nextFrame();
  if (visuals) visuals.buildGroundDetail();
  else populateGroundDetail(scene, world);

  setProgress(92, 'Компиляция шейдеров WebGL...');
  await nextFrame();
  if (typeof renderer.compileAsync === 'function') {
    await renderer.compileAsync(scene, camera);
  } else {
    renderer.compile(scene, camera);
  }

  setProgress(100, 'Готово!');
  await nextFrame();

  if (loader) {
    loader.classList.add('fade-out');
    setTimeout(() => loader.remove(), 420);
  }
}