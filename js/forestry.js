import * as THREE from 'three';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { rollBarkHarvest, FUNGUS_TINDER_ITEM } from './barkSystem.js';

/**
 * Модуль лесозаготовки и жизни пней (v1.9.0 Beta):
 * 1. Поваленные деревья (felled_tree) как постоянные интерактивные источники дров, веток (6–10 шт.),
 *    коры/бересты и личинок (свежие + повышенный шанс при гниении через 1–2 игровых дня).
 * 2. Живые пни (living_stump): после 1–2 игровых дней и прошедшего дождя на пнях вырастают
 *    грибы или трутовик/мох (растопка для костра).
 * Оптимизация: вся 3D-геометрия стволов и наростов на пнях рендерится глобальными InstancedMesh
 * (0 draw calls пока пусто, 1–2 dc на всю карту при наличии объектов).
 */

function mergeNonIndexed(geos) {
  const arr = geos.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.attributes.normal) ni.computeVertexNormals();
    if (!ni.attributes.uv) {
      ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ni.attributes.position.count * 2), 2));
    }
    g.dispose();
    return ni;
  });
  const out = mergeGeometries(arr, false);
  for (const a of arr) a.dispose();
  return out;
}

function buildFelledLogGeo() {
  const parts = [];
  // Основной лежащий ствол (вытянут вдоль оси +Z, ~4.2 м длиной, основание у -2.0, вершина у +2.2)
  const trunk = new THREE.CylinderGeometry(0.11, 0.21, 4.2, 8);
  trunk.rotateX(Math.PI / 2);
  trunk.translate(0, 0.16, 0.1);
  parts.push(trunk);

  // Несколько сучьев, торчащих из поваленного ствола
  const branches = [
    { x: 0.18, y: 0.28, z: 0.55, rx: 0.45, rz: -0.78, len: 0.85 },
    { x: -0.16, y: 0.26, z: 1.05, rx: -0.35, rz: 0.82, len: 0.78 },
    { x: 0.14, y: 0.24, z: 1.52, rx: 0.55, rz: -0.68, len: 0.65 },
    { x: -0.12, y: 0.30, z: -0.35, rx: -0.4, rz: 0.72, len: 0.62 },
  ];
  for (const b of branches) {
    const br = new THREE.CylinderGeometry(0.025, 0.048, b.len, 5);
    br.rotateX(b.rx);
    br.rotateZ(b.rz);
    br.translate(b.x, b.y, b.z);
    parts.push(br);
  }
  return mergeNonIndexed(parts);
}

function buildLogCutEndGeo() {
  const cut = new THREE.CircleGeometry(0.205, 8);
  cut.rotateY(Math.PI);
  cut.translate(0, 0.16, -2.005);
  return cut;
}

function buildStumpMushroomsGeo() {
  const parts = [];
  const specs = [
    { x: 0.05, y: 0.33, z: 0.04, r: 0.095, h: 0.12 },
    { x: -0.07, y: 0.32, z: -0.03, r: 0.072, h: 0.095 },
    { x: 0.02, y: 0.32, z: -0.08, r: 0.058, h: 0.075 },
  ];
  for (const sp of specs) {
    const stem = new THREE.CylinderGeometry(sp.r * 0.28, sp.r * 0.36, sp.h, 6);
    stem.translate(sp.x, sp.y + sp.h * 0.5, sp.z);
    const stemColors = new Float32Array(stem.attributes.position.count * 3);
    for (let i = 0; i < stem.attributes.position.count; i++) {
      stemColors[i * 3] = 0.90;
      stemColors[i * 3 + 1] = 0.86;
      stemColors[i * 3 + 2] = 0.74;
    }
    stem.setAttribute('color', new THREE.BufferAttribute(stemColors, 3));
    parts.push(stem);

    const cap = new THREE.SphereGeometry(sp.r, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.56);
    cap.scale(1.0, 0.65, 1.0);
    cap.translate(sp.x, sp.y + sp.h * 0.92, sp.z);
    const capColors = new Float32Array(cap.attributes.position.count * 3);
    for (let i = 0; i < cap.attributes.position.count; i++) {
      capColors[i * 3] = 0.56;
      capColors[i * 3 + 1] = 0.36;
      capColors[i * 3 + 2] = 0.19;
    }
    cap.setAttribute('color', new THREE.BufferAttribute(capColors, 3));
    parts.push(cap);
  }
  return mergeNonIndexed(parts);
}

function buildStumpTinderGeo() {
  // Трутовик (веерообразные пластинки на боку пня) + пучок мха сверху
  const parts = [];
  const shelves = [
    { x: 0.16, y: 0.22, z: 0.04, sx: 0.13, sy: 0.045, sz: 0.11, col: [0.68, 0.49, 0.28] },
    { x: 0.14, y: 0.15, z: -0.07, sx: 0.10, sy: 0.038, sz: 0.09, col: [0.58, 0.41, 0.24] },
    { x: -0.06, y: 0.33, z: 0.05, sx: 0.14, sy: 0.05, sz: 0.12, col: [0.34, 0.50, 0.25] },
  ];
  for (const sh of shelves) {
    const g = new THREE.SphereGeometry(1, 6, 5);
    g.scale(sh.sx, sh.sy, sh.sz);
    g.translate(sh.x, sh.y, sh.z);
    const cols = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < g.attributes.position.count; i++) {
      cols[i * 3] = sh.col[0];
      cols[i * 3 + 1] = sh.col[1];
      cols[i * 3 + 2] = sh.col[2];
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    parts.push(g);
  }
  return mergeNonIndexed(parts);
}

export function createForestrySystem(ctx) {
  const {
    scene,
    world,
    state,
    showToast,
    addItem,
    getBestTool,
    damageTool,
    gainSkill,
    openActionMenu,
    playerAnim,
    getTotalGameDays,
  } = ctx;

  const MAX_LOGS = 96;
  const MAX_STUMPS = 160;

  const logGeo = buildFelledLogGeo();
  const logCutGeo = buildLogCutEndGeo();
  const stumpMushGeo = buildStumpMushroomsGeo();
  const stumpTinderGeo = buildStumpTinderGeo();

  const logHitGeo = new THREE.BoxGeometry(1.15, 0.78, 4.4);
  const stumpHitGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.65, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });

  const barkPineMat = (world.materials && world.materials.bark && world.materials.bark.pine) ||
    new THREE.MeshStandardMaterial({ color: 0x5c432e, roughness: 0.94 });
  const barkBirchMat = (world.materials && world.materials.bark && world.materials.bark.birch) ||
    new THREE.MeshStandardMaterial({ color: 0xe3dfd2, roughness: 0.85 });
  const woodCutMat = (world.materials && world.materials.woodCut) ||
    new THREE.MeshStandardMaterial({ color: 0xcfb284, roughness: 0.88 });
  const growthMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });

  const createPool = (geo, mat, cap, receiveShadow = true) => {
    const im = new THREE.InstancedMesh(geo, mat, cap);
    im.count = 0;
    im.visible = false;
    im.frustumCulled = false;
    im.castShadow = false;
    im.receiveShadow = receiveShadow;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(im);
    return im;
  };

  const logPineInst = createPool(logGeo, barkPineMat, MAX_LOGS, true);
  const logBirchInst = createPool(logGeo, barkBirchMat, MAX_LOGS, true);
  const logCutInst = createPool(logCutGeo, woodCutMat, MAX_LOGS, true);
  const stumpMushInst = createPool(stumpMushGeo, growthMat, MAX_STUMPS, false);
  const stumpTinderInst = createPool(stumpTinderGeo, growthMat, MAX_STUMPS, false);

  const dummy = new THREE.Object3D();
  const felledLogs = [];
  const livingStumps = [];
  let growthTimer = 2.0;

  function getNowDays() {
    if (typeof getTotalGameDays === 'function') return getTotalGameDays();
    return Math.max(0, (state.day || 1) - 1 + ((state.timeMinutes || 0) / 1440));
  }

  function treeTitleFor(treeType) {
    if (treeType === 'birch') return 'Поваленная берёза';
    if (treeType === 'apple') return 'Поваленная яблоня';
    return 'Поваленная ель';
  }

  function rebuildLogInstances() {
    let pineIdx = 0;
    let birchIdx = 0;
    let cutIdx = 0;
    for (let i = 0; i < felledLogs.length; i++) {
      const log = felledLogs[i];
      if (log.removed) continue;
      dummy.position.set(log.x, log.y, log.z);
      dummy.rotation.set(log.pitch || 0, log.rotY || 0, 0);
      const s = log.scale || 1;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      if (log.treeType === 'birch') {
        if (birchIdx < MAX_LOGS) logBirchInst.setMatrixAt(birchIdx++, dummy.matrix);
      } else {
        if (pineIdx < MAX_LOGS) logPineInst.setMatrixAt(pineIdx++, dummy.matrix);
      }
      if (cutIdx < MAX_LOGS) logCutInst.setMatrixAt(cutIdx++, dummy.matrix);
    }
    logPineInst.count = pineIdx;
    logPineInst.visible = pineIdx > 0;
    if (pineIdx > 0) logPineInst.instanceMatrix.needsUpdate = true;

    logBirchInst.count = birchIdx;
    logBirchInst.visible = birchIdx > 0;
    if (birchIdx > 0) logBirchInst.instanceMatrix.needsUpdate = true;

    logCutInst.count = cutIdx;
    logCutInst.visible = cutIdx > 0;
    if (cutIdx > 0) logCutInst.instanceMatrix.needsUpdate = true;
  }

  function rebuildStumpGrowthInstances() {
    let mushIdx = 0;
    let tinderIdx = 0;
    for (let i = 0; i < livingStumps.length; i++) {
      const st = livingStumps[i];
      if (!st.growth) continue;
      dummy.position.set(st.x, st.y, st.z);
      dummy.rotation.set(0, st.rotY || 0, 0);
      const s = THREE.MathUtils.clamp((st.scale || 1) * 1.05, 0.85, 1.25);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      if (st.growth === 'mushroom' && mushIdx < MAX_STUMPS) {
        stumpMushInst.setMatrixAt(mushIdx++, dummy.matrix);
      } else if (st.growth === 'tinder' && tinderIdx < MAX_STUMPS) {
        stumpTinderInst.setMatrixAt(tinderIdx++, dummy.matrix);
      }
    }
    stumpMushInst.count = mushIdx;
    stumpMushInst.visible = mushIdx > 0;
    if (mushIdx > 0) stumpMushInst.instanceMatrix.needsUpdate = true;

    stumpTinderInst.count = tinderIdx;
    stumpTinderInst.visible = tinderIdx > 0;
    if (tinderIdx > 0) stumpTinderInst.instanceMatrix.needsUpdate = true;
  }

  function syncStumpInteractable(st) {
    if (st.growth && !st.hitMesh) {
      const hit = new THREE.Mesh(stumpHitGeo, hitMat);
      hit.position.set(st.x, st.y + 0.34, st.z);
      const data = {
        id: st.id,
        kind: 'living_stump',
        name: st.growth === 'mushroom' ? 'Пень с грибами' : 'Пень с трутовиком',
        stump: st,
        mesh: hit,
        x: st.x,
        z: st.z,
        radius: 0.55,
      };
      hit.userData.interactable = data;
      scene.add(hit);
      world.interactables.push(data);
      st.hitMesh = hit;
      st.interactable = data;
    } else if (!st.growth && st.hitMesh) {
      if (st.hitMesh.parent) st.hitMesh.parent.remove(st.hitMesh);
      const idx = world.interactables.indexOf(st.interactable);
      if (idx !== -1) world.interactables.splice(idx, 1);
      st.hitMesh = null;
      st.interactable = null;
    } else if (st.growth && st.interactable) {
      st.interactable.name = st.growth === 'mushroom' ? 'Пень с грибами' : 'Пень с трутовиком';
    }
  }

  function spawnFelledTree(opts) {
    const scale = THREE.MathUtils.clamp(opts.scale || 1, 0.78, 1.32);
    const rotY = typeof opts.rotY === 'number' ? opts.rotY : Math.random() * Math.PI * 2;
    const x = opts.x;
    const z = opts.z;
    const y = world.getHeightAt(x, z);

    // Считаем мягкий наклон по рельефу вдоль ствола
    const fwdX = Math.sin(rotY);
    const fwdZ = Math.cos(rotY);
    const yFront = world.getHeightAt(x + fwdX * 1.8, z + fwdZ * 1.8);
    const yBack = world.getHeightAt(x - fwdX * 1.8, z - fwdZ * 1.8);
    const pitch = THREE.MathUtils.clamp(Math.atan2(yBack - yFront, 3.6), -0.32, 0.32);

    const hit = new THREE.Mesh(logHitGeo, hitMat);
    hit.position.set(x, y + 0.34, z);
    hit.rotation.set(pitch, rotY, 0);

    const defaultBranches = Math.max(6, Math.min(10, Math.round(6 + (scale - 0.8) * 8)));
    const defaultWood = Math.max(3, Math.min(5, Math.round(3 + (scale - 0.85) * 4)));

    const log = {
      id: opts.id || `flog_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'felled_tree',
      treeType: opts.treeType || 'pine',
      name: treeTitleFor(opts.treeType || 'pine'),
      x,
      y,
      z,
      rotY,
      pitch,
      scale,
      felledDay: typeof opts.felledDay === 'number' ? opts.felledDay : getNowDays(),
      woodLeft: typeof opts.woodLeft === 'number' ? opts.woodLeft : defaultWood,
      branchesLeft: typeof opts.branchesLeft === 'number' ? opts.branchesLeft : defaultBranches,
      barkLeft: typeof opts.barkLeft === 'number' ? opts.barkLeft : 3,
      larvaeCheckedFresh: !!opts.larvaeCheckedFresh,
      larvaeCheckedRotted: !!opts.larvaeCheckedRotted,
      mesh: hit,
      radius: 1.4,
      removed: false,
    };

    hit.userData.interactable = log;
    scene.add(hit);
    world.interactables.push(log);
    felledLogs.push(log);
    rebuildLogInstances();
    return log;
  }

  function removeFelledTree(log) {
    if (!log || log.removed) return;
    log.removed = true;
    if (log.mesh && log.mesh.parent) log.mesh.parent.remove(log.mesh);
    const i1 = world.interactables.indexOf(log);
    if (i1 !== -1) world.interactables.splice(i1, 1);
    const i2 = felledLogs.indexOf(log);
    if (i2 !== -1) felledLogs.splice(i2, 1);
    rebuildLogInstances();
  }

  function registerStump(opts) {
    // Избегаем дублирования пня в одной и той же точке
    for (let i = 0; i < livingStumps.length; i++) {
      const s = livingStumps[i];
      if (Math.hypot(s.x - opts.x, s.z - opts.z) < 0.75) return s;
    }
    const y = world.getHeightAt(opts.x, opts.z);
    const nowDays = getNowDays();
    const stump = {
      id: opts.id || `stump_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      x: opts.x,
      y,
      z: opts.z,
      rotY: typeof opts.rotY === 'number' ? opts.rotY : ((Math.abs(opts.x * 13 + opts.z * 7)) % 6.28),
      treeType: opts.treeType || 'pine',
      scale: opts.scale || 1,
      felledDay: typeof opts.felledDay === 'number' ? opts.felledDay : nowDays,
      lastHarvestDay: typeof opts.lastHarvestDay === 'number' ? opts.lastHarvestDay : (typeof opts.felledDay === 'number' ? opts.felledDay : nowDays),
      rainedSince: !!opts.rainedSince,
      nextRollDay: typeof opts.nextRollDay === 'number' ? opts.nextRollDay : ((typeof opts.lastHarvestDay === 'number' ? opts.lastHarvestDay : nowDays) + 1.0),
      growth: opts.growth || null, // null | 'mushroom' | 'tinder'
      mushItem: opts.mushItem || 'Белый гриб',
      hitMesh: null,
      interactable: null,
    };
    livingStumps.push(stump);
    if (livingStumps.length > MAX_STUMPS) {
      const old = livingStumps.shift();
      old.growth = null;
      syncStumpInteractable(old);
    }
    syncStumpInteractable(stump);
    rebuildStumpGrowthInstances();
    return stump;
  }

  function interactWithFelledTree(log) {
    if (!log || log.removed) return;
    const axe = getBestTool('axe');
    const knife = getBestTool('knife');
    const nowDays = getNowDays();
    const ageDays = Math.max(0, nowDays - (log.felledDay || 0));
    const isRotting = ageDays >= 1.0;

    const actions = [];

    // 1. Нарубить поленьев / дров (строго топором; после полной рубки ствол исчезает)
    if (log.woodLeft > 0) {
      actions.push({
        label: axe ? 'Нарубить поленьев (топор)' : 'Нарубить поленьев (нужен топор)',
        hint: axe ? `ост. ${log.woodLeft} · +${axe.quality >= 130 ? 2 : 1} дрова` : 'возьми каменный топор',
        accent: !!axe,
        staminaCost: axe ? (axe.quality >= 120 ? 8 : 11) : 0,
        run: () => {
          if (!axe) return showToast('Чтобы разрубить ствол на дрова, нужен топор');
          log.woodLeft--;
          playerAnim.play('chop');
          playerAnim.spawnBurst(log.x, log.y + 0.35, log.z, 'wood');
          const bonus = axe.quality >= 130 ? 2 : 1;
          addItem('Дрова', bonus);
          damageTool(axe, 1);
          gainSkill('fitness', 0.28);
          if (log.woodLeft <= 0) {
            removeFelledTree(log);
            showToast(`Ствол полностью разрублен на дрова (+Дрова ×${bonus})`);
          } else {
            showToast(`Нарублено: Дрова ×${bonus} (осталось рубок: ${log.woodLeft})`);
          }
        },
      });
    }

    // 2. Наломать веток (значительно больше, чем со стоящего: 6–10 шт., по 2–3 за действие)
    if (log.branchesLeft > 0) {
      const batch = Math.min(log.branchesLeft, axe ? 3 : 2);
      actions.push({
        label: axe ? 'Обрубить ветки (топор)' : 'Наломать веток (руками)',
        hint: `+${batch} шт. · ост. ${log.branchesLeft}`,
        accent: !axe,
        staminaCost: axe ? 5 : 7,
        run: () => {
          const take = Math.min(log.branchesLeft, axe ? 3 : 2);
          log.branchesLeft -= take;
          playerAnim.play(axe ? 'chop' : 'gather');
          playerAnim.spawnBurst(log.x, log.y + 0.35, log.z, 'leaves');
          addItem('Ветка', take);
          if (axe && Math.random() < 0.35) damageTool(axe, 1);
          gainSkill('fitness', 0.14);
          showToast(`Добыто с поваленного ствола: Ветка ×${take}`);
        },
      });
    }

    // 3. Снять кору / бересту (по новой 4-уровневой системе качества)
    if (log.barkLeft > 0) {
      const isBirch = log.treeType === 'birch';
      actions.push({
        label: isBirch ? 'Снять бересту' : 'Снять кору',
        hint: knife ? `нож · шанс идеальной · ост. ${log.barkLeft}` : `руками (крошится) · ост. ${log.barkLeft}`,
        staminaCost: knife ? 4 : 6,
        run: () => {
          log.barkLeft--;
          playerAnim.play('gather');
          const res = rollBarkHarvest(log.treeType, knife, true);
          if (knife) damageTool(knife, 1);
          addItem(res.item, res.qty);
          showToast(
            res.tier === 'tinder'
              ? `Кора раскрошилась в руках: ${res.item} ×${res.qty} (для цельной нужен нож)`
              : `Снято со ствола: ${res.item} ×${res.qty}`
          );
        },
      });
    }

    // 4. Поискать личинок под корой (1× на свежем, ещё раз с повышенным шансом на подгнившем через 1+ день)
    const canSearchFresh = !log.larvaeCheckedFresh;
    const canSearchRotted = isRotting && !log.larvaeCheckedRotted;
    if (canSearchFresh || canSearchRotted) {
      actions.push({
        label: canSearchRotted ? 'Поискать личинок в гнили' : 'Поискать личинок под корой',
        hint: canSearchRotted ? 'ствол подгнил · высокий шанс!' : '1 раз на свежем стволе',
        accent: canSearchRotted,
        staminaCost: 4,
        run: () => {
          playerAnim.play('gather');
          if (canSearchRotted) {
            log.larvaeCheckedFresh = true;
            log.larvaeCheckedRotted = true;
            if (Math.random() < 0.92) {
              const qty = 2 + Math.floor(Math.random() * 3); // 2–4 личинки
              addItem('Личинка', qty);
              showToast(`В трухлявой коре нашлись жирные личинки: Личинка ×${qty}!`);
            } else {
              showToast('Под отсыревшей корой пусто');
            }
          } else {
            log.larvaeCheckedFresh = true;
            if (Math.random() < 0.58) {
              const qty = Math.random() < 0.35 ? 2 : 1;
              addItem('Личинка', qty);
              showToast(`Под корой нашлась добыча: Личинка ×${qty}`);
            } else {
              showToast('Ствол ещё свежий — личинок нет (загляни через день, когда подгниёт)');
            }
          }
        },
      });
    }

    const ageLabel = isRotting ? `подгнивший (${ageDays.toFixed(1)} дн.)` : 'свежий ствол';
    const sub = `${ageLabel} · Поленьев: ${log.woodLeft} · Веток: ${log.branchesLeft} · Коры: ${log.barkLeft}`;
    openActionMenu(log.name, sub, actions);
  }

  function interactWithLivingStump(obj) {
    const st = obj && obj.stump ? obj.stump : obj;
    if (!st || !st.growth) return;

    const isMush = st.growth === 'mushroom';
    const itemName = isMush ? (st.mushItem || 'Белый гриб') : FUNGUS_TINDER_ITEM;
    const actions = [
      {
        label: isMush ? `Собрать грибы (${itemName})` : 'Собрать трутовик / мох',
        hint: isMush ? 'выросли после дождя' : 'отличная растопка для костра',
        accent: true,
        staminaCost: 3,
        run: () => {
          const qty = Math.random() < 0.45 ? 2 : 1;
          st.growth = null;
          st.rainedSince = false;
          st.lastHarvestDay = getNowDays();
          st.nextRollDay = st.lastHarvestDay + 1.0;
          syncStumpInteractable(st);
          rebuildStumpGrowthInstances();
          playerAnim.play('gather');
          playerAnim.spawnBurst(st.x, st.y + 0.35, st.z, 'leaves');
          addItem(itemName, qty);
          showToast(
            isMush
              ? `Собран урожай со старого пня: ${itemName} ×${qty}`
              : `Собран ${itemName} ×${qty} (отличная растопка для костра!)`
          );
        },
      },
    ];

    openActionMenu(
      isMush ? 'Старый пень (грибы)' : 'Старый пень (трутовик)',
      'После дождя древесина отсырела и дала ростки',
      actions
    );
  }

  function update(dt, rainIntensity) {
    if (!livingStumps.length) return;
    const raining = rainIntensity > 0.22;
    if (raining) {
      for (let i = 0; i < livingStumps.length; i++) {
        livingStumps[i].rainedSince = true;
      }
    }

    growthTimer -= dt;
    if (growthTimer > 0) return;
    growthTimer = 4.0;

    const nowDays = getNowDays();
    let changed = false;
    for (let i = 0; i < livingStumps.length; i++) {
      const st = livingStumps[i];
      if (st.growth || !st.rainedSince) continue;
      if (nowDays < (st.nextRollDay || 0)) continue;

      const elapsed = nowDays - (st.lastHarvestDay || st.felledDay || 0);
      if (elapsed < 1.0) continue;

      // Шанс роста после 1–2 игровых дней и прошедшего дождя
      const chance = elapsed >= 2.0 ? 0.72 : 0.45;
      st.nextRollDay = nowDays + 0.35;
      if (Math.random() < chance) {
        if (Math.random() < 0.55) {
          st.growth = 'mushroom';
          st.mushItem = Math.random() < 0.6 ? 'Белый гриб' : 'Сыроежка';
        } else {
          st.growth = 'tinder';
        }
        syncStumpInteractable(st);
        changed = true;
      }
    }
    if (changed) rebuildStumpGrowthInstances();
  }

  function clearAll() {
    for (const log of [...felledLogs]) removeFelledTree(log);
    for (const st of livingStumps) {
      st.growth = null;
      syncStumpInteractable(st);
    }
    livingStumps.length = 0;
    rebuildLogInstances();
    rebuildStumpGrowthInstances();
  }

  function serialize() {
    return {
      felledLogs: felledLogs
        .filter((l) => !l.removed)
        .map((l) => ({
          id: l.id,
          treeType: l.treeType,
          x: l.x,
          z: l.z,
          rotY: l.rotY,
          scale: l.scale,
          felledDay: l.felledDay,
          woodLeft: l.woodLeft,
          branchesLeft: l.branchesLeft,
          barkLeft: l.barkLeft,
          larvaeCheckedFresh: l.larvaeCheckedFresh,
          larvaeCheckedRotted: l.larvaeCheckedRotted,
        })),
      livingStumps: livingStumps.map((s) => ({
        id: s.id,
        treeType: s.treeType,
        x: s.x,
        z: s.z,
        rotY: s.rotY,
        scale: s.scale,
        felledDay: s.felledDay,
        lastHarvestDay: s.lastHarvestDay,
        rainedSince: s.rainedSince,
        nextRollDay: s.nextRollDay,
        growth: s.growth,
        mushItem: s.mushItem,
      })),
    };
  }

  function restore(saved) {
    clearAll();
    if (!saved) return;
    for (const l of saved.felledLogs || []) {
      spawnFelledTree(l);
    }
    for (const s of saved.livingStumps || []) {
      registerStump(s);
    }
  }

  return {
    felledLogs,
    livingStumps,
    spawnFelledTree,
    removeFelledTree,
    registerStump,
    interactWithFelledTree,
    interactWithLivingStump,
    update,
    clearAll,
    serialize,
    restore,
  };
}
