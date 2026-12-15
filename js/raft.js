import * as THREE from 'three';
import {
  WATER_LEVEL,
  getHeightAt,
  getPondFactor,
  getNearestPondCenter,
} from './world.js';

// === ДЕРЕВЯННЫЙ ПЛОТ ДЛЯ РЕКИ И ОЗЕРА (v1.8) ===

const CARGO_MAX_ITEMS = 20;
const CARGO_MAX_TOOLS = 2;

const MATS = {
  log: new THREE.MeshStandardMaterial({ color: 0x62442c, roughness: 0.92, flatShading: true }),
  logDark: new THREE.MeshStandardMaterial({ color: 0x4c3422, roughness: 0.94, flatShading: true }),
  rope: new THREE.MeshStandardMaterial({ color: 0xc8b082, roughness: 0.85 }),
  crate: new THREE.MeshStandardMaterial({ color: 0x735235, roughness: 0.9, flatShading: true }),
  crateTrim: new THREE.MeshStandardMaterial({ color: 0x4f3823, roughness: 0.92, flatShading: true }),
  paddle: new THREE.MeshStandardMaterial({ color: 0x856040, roughness: 0.86, flatShading: true }),
  hitbox: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
};

const GEO = {
  log: new THREE.CylinderGeometry(0.16, 0.17, 2.75, 7),
  beam: new THREE.CylinderGeometry(0.085, 0.085, 1.88, 6),
  rope: new THREE.BoxGeometry(1.94, 0.06, 0.08),
  box: new THREE.BoxGeometry(1, 1, 1),
  paddleShaft: new THREE.CylinderGeometry(0.032, 0.032, 1.75, 6),
  paddleBlade: new THREE.BoxGeometry(0.24, 0.035, 0.56),
  hit: new THREE.BoxGeometry(2.15, 0.85, 2.9),
};

function injectRaftStyles() {
  if (document.getElementById('wild-raft-styles')) return;
  const st = document.createElement('style');
  st.id = 'wild-raft-styles';
  st.textContent = `
    .raft-hud-bar {
      position: fixed;
      left: 50%;
      bottom: 84px;
      transform: translateX(-50%);
      display: flex;
      gap: 8px;
      z-index: 26;
      pointer-events: auto;
    }
    .raft-hud-bar.hidden { display: none !important; }
    .raft-hud-btn {
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid rgba(182, 224, 152, 0.45);
      background: rgba(24, 34, 28, 0.86);
      color: #edf5e8;
      font: 600 12px/1.1 system-ui, -apple-system, sans-serif;
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      cursor: pointer;
      white-space: nowrap;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
    }
    .raft-hud-btn.accent {
      background: rgba(86, 134, 66, 0.9);
      border-color: rgba(169, 228, 128, 0.72);
      color: #f4faef;
    }
    .raft-hud-btn:active { transform: scale(0.96); }
  `;
  document.head.appendChild(st);
}

function buildRaftMesh() {
  const g = new THREE.Group();

  // 5 связанных брёвен корпуса
  for (let i = -2; i <= 2; i++) {
    const log = new THREE.Mesh(GEO.log, i % 2 === 0 ? MATS.log : MATS.logDark);
    log.rotation.x = Math.PI / 2;
    const lenScale = 1 - Math.abs(i) * 0.045;
    log.scale.set(1, lenScale, 1);
    log.position.set(i * 0.34, 0.02, 0);
    log.castShadow = true;
    log.receiveShadow = true;
    g.add(log);
  }

  // 2 поперечные балки и верёвочная обвязка
  for (const bz of [-0.88, 0.88]) {
    const beam = new THREE.Mesh(GEO.beam, MATS.logDark);
    beam.rotation.z = Math.PI / 2;
    beam.position.set(0, 0.16, bz);
    beam.castShadow = true;
    g.add(beam);

    const rope = new THREE.Mesh(GEO.rope, MATS.rope);
    rope.position.set(0, 0.19, bz);
    g.add(rope);
  }

  // Бортовой грузовой ящик на корме
  const crate = new THREE.Group();
  crate.position.set(0, 0.38, -0.78);
  const cBody = new THREE.Mesh(GEO.box, MATS.crate);
  cBody.scale.set(0.86, 0.44, 0.56);
  cBody.castShadow = true;
  cBody.receiveShadow = true;
  crate.add(cBody);

  const cLid = new THREE.Mesh(GEO.box, MATS.crateTrim);
  cLid.scale.set(0.9, 0.07, 0.6);
  cLid.position.y = 0.24;
  cLid.castShadow = true;
  crate.add(cLid);
  g.add(crate);

  // Весло на правом борту (анимируется при гребле)
  const paddle = new THREE.Group();
  paddle.position.set(0.74, 0.24, 0.18);
  const shaft = new THREE.Mesh(GEO.paddleShaft, MATS.paddle);
  shaft.rotation.x = Math.PI / 2;
  paddle.add(shaft);
  const blade = new THREE.Mesh(GEO.paddleBlade, MATS.paddle);
  blade.position.set(0, 0, -0.82);
  paddle.add(blade);
  g.add(paddle);

  const hit = new THREE.Mesh(GEO.hit, MATS.hitbox);
  hit.position.y = 0.32;
  g.add(hit);

  g.userData.paddle = paddle;
  return g;
}

export function createRaftSystem(ctx) {
  const {
    scene,
    world,
    state,
    playerMesh,
    showToast,
    addItem,
    consumeOldestRawFish,
    placeToolIntoBestSlot,
    getTotalResources,
    getResourceCapacity,
    updateInventoryBadge,
    syncPlayerVisuals,
    openActionMenu,
    playerAnim,
    gainSkill,
    getBestTool,
    startFishing,
    clamp,
    isClimbing,
    isSleeping,
  } = ctx;

  injectRaftStyles();

  const rafts = [];
  let activeRaft = null;
  let rowPhase = 0;
  let splashTimer = 0;

  // Компактная панель управления, появляющаяся только во время плавания
  const hudBar = document.createElement('div');
  hudBar.className = 'raft-hud-bar hidden';
  hudBar.innerHTML = `
    <button type="button" id="raft-btn-land" class="raft-hud-btn accent">Сойти на берег</button>
    <button type="button" id="raft-btn-menu" class="raft-hud-btn">Плот / Ящик</button>
  `;
  document.body.appendChild(hudBar);

  hudBar.querySelector('#raft-btn-land').onclick = () => {
    if (activeRaft) tryDisembark(activeRaft);
  };
  hudBar.querySelector('#raft-btn-menu').onclick = () => {
    if (activeRaft) interactWithRaft(activeRaft);
  };

  function syncHudBar() {
    const show = !!activeRaft && !(isSleeping && isSleeping());
    hudBar.classList.toggle('hidden', !show);
  }

  function isWaterPoint(x, z, margin = 0.04) {
    const limit = world.WORLD_SIZE / 2 - 5;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    return getHeightAt(x, z) <= WATER_LEVEL + margin;
  }

  function isWalkableShore(x, z) {
    const limit = world.WORLD_SIZE / 2 - 5;
    if (Math.abs(x) > limit || Math.abs(z) > limit) return false;
    if (getPondFactor(x, z) < 7.5 || getHeightAt(x, z) < WATER_LEVEL + 0.04) return false;
    for (let i = 0; i < world.colliders.length; i++) {
      const c = world.colliders[i];
      if (Math.hypot(x - c.x, z - c.z) < c.radius + 0.45) return false;
    }
    return true;
  }

  // Поиск точки на воде перед игроком или у ближайшего берега для спуска плота
  function getPlacementSpot() {
    const dirs = [
      state.rotY,
      state.rotY + 0.45,
      state.rotY - 0.45,
      state.rotY + 0.9,
      state.rotY - 0.9,
    ];
    const pond = getNearestPondCenter ? getNearestPondCenter(state.x, state.z) : null;
    if (pond && Number.isFinite(pond.x)) {
      dirs.push(Math.atan2(pond.x - state.x, pond.z - state.z));
    }

    for (const ang of dirs) {
      for (let d = 2.0; d <= 5.6; d += 0.6) {
        const wx = state.x + Math.sin(ang) * d;
        const wz = state.z + Math.cos(ang) * d;
        if (getHeightAt(wx, wz) < WATER_LEVEL - 0.06) {
          const overlaps = rafts.some((r) => Math.hypot(r.x - wx, r.z - wz) < 2.6);
          if (!overlaps) {
            return { ok: true, x: wx, z: wz, rotY: ang };
          }
        }
      }
    }
    return { ok: false, x: state.x, z: state.z, rotY: state.rotY };
  }

  function validateSpot(spot) {
    if (!spot || !spot.ok) {
      showToast('Подойди ближе к воде (реке или озеру), чтобы спустить плот');
      return false;
    }
    return true;
  }

  function createRaft(x, z, rotY = 0, extra = null) {
    const mesh = buildRaftMesh();
    mesh.position.set(x, WATER_LEVEL, z);
    mesh.rotation.y = rotY;

    const data = {
      id: `raft_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'raft',
      name: 'Деревянный плот',
      mesh,
      x,
      z,
      rotY,
      radius: 1.45,
      bobSeed: Math.random() * Math.PI * 2,
      cargoItems: extra?.cargoItems ? { ...extra.cargoItems } : {},
      cargoTools: Array.isArray(extra?.cargoTools) ? extra.cargoTools.map((t) => ({ ...t })) : [],
    };

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    rafts.push(data);
    return data;
  }

  function removeRaft(raft) {
    if (activeRaft === raft) {
      activeRaft = null;
      syncHudBar();
    }
    const idx = rafts.indexOf(raft);
    if (idx !== -1) rafts.splice(idx, 1);
    world.removeInteractable(raft);
  }

  function getCargoCount(raft) {
    return Object.values(raft.cargoItems || {}).reduce((a, b) => a + Math.max(0, b), 0);
  }

  function findDisembarkPoint(raft) {
    const radii = [1.8, 2.5, 3.3, 4.1];
    let best = null;
    let bestScore = Infinity;

    for (const r of radii) {
      for (let i = 0; i < 16; i++) {
        const ang = raft.rotY + (i / 16) * Math.PI * 2;
        const tx = raft.x + Math.sin(ang) * r;
        const tz = raft.z + Math.cos(ang) * r;
        if (!isWalkableShore(tx, tz)) continue;
        // Небольшой приоритет направлению взгляда игрока
        const score = r + Math.abs(Math.atan2(Math.sin(ang - state.rotY), Math.cos(ang - state.rotY))) * 0.35;
        if (score < bestScore) {
          bestScore = score;
          best = { x: tx, z: tz };
        }
      }
      if (best) return best;
    }
    return null;
  }

  function boardRaft(raft) {
    if (isClimbing && isClimbing()) return showToast('Сначала слезь с дерева');
    if (state.fishing) return showToast('Сначала смотай удочку');
    activeRaft = raft;
    state.x = raft.x;
    state.z = raft.z;
    state.rotY = raft.rotY;
    playerMesh.position.set(raft.x, WATER_LEVEL + 0.18, raft.z);
    playerMesh.rotation.y = state.rotY;
    syncHudBar();
    showToast('Ты на плоту! Управляй джойстиком/WASD — на воде хищники не достанут');
  }

  function tryDisembark(raft) {
    if (state.fishing) return showToast('Сначала смотай удочку');
    const pt = findDisembarkPoint(raft);
    if (!pt) {
      showToast('Подплыви ближе к сухому берегу, чтобы сойти с плота');
      return false;
    }
    activeRaft = null;
    state.x = pt.x;
    state.z = pt.z;
    const py = getHeightAt(pt.x, pt.z);
    playerMesh.position.set(pt.x, py, pt.z);
    syncHudBar();
    showToast('Ты пристал к берегу и сошёл с плота');
    return true;
  }

  function forceExit() {
    if (!activeRaft) return;
    activeRaft = null;
    syncHudBar();
  }

  // === БОРТОВОЙ ЯЩИК ПЛОТА ===
  function openCargoDeposit(raft) {
    const used = getCargoCount(raft);
    const free = Math.max(0, CARGO_MAX_ITEMS - used);
    const actions = [];

    const entries = Object.entries(state.inventory).filter(([, c]) => c > 0);
    for (const [name, cnt] of entries) {
      if (free <= 0) break;
      actions.push({
        label: `Положить: ${name} (у тебя ${cnt})`,
        hint: '1 шт в ящик',
        run: () => {
          if (name === 'Сырая рыба') consumeOldestRawFish();
          else state.inventory[name]--;
          raft.cargoItems[name] = (raft.cargoItems[name] || 0) + 1;
          updateInventoryBadge();
          syncPlayerVisuals();
          openCargoDeposit(raft);
        },
      });
    }

    if (raft.cargoTools.length < CARGO_MAX_TOOLS) {
      for (const tool of state.tools) {
        if (tool.toolType === 'torch' && tool.lit) continue;
        actions.push({
          label: `Положить инструмент: ${tool.name}`,
          hint: `кач. ${tool.quality}%`,
          run: () => {
            state.tools = state.tools.filter((t) => t.uid !== tool.uid);
            raft.cargoTools.push({ ...tool, slot: 'raft' });
            updateInventoryBadge();
            syncPlayerVisuals();
            openCargoDeposit(raft);
          },
        });
      }
    }

    actions.push({
      label: '← Назад к плоту',
      hint: `${used}/${CARGO_MAX_ITEMS}`,
      run: () => interactWithRaft(raft),
    });

    openActionMenu(
      'Загрузить на плот',
      `Ящик: ${used}/${CARGO_MAX_ITEMS} · Инструменты: ${raft.cargoTools.length}/${CARGO_MAX_TOOLS}`,
      actions
    );
  }

  function openCargoWithdraw(raft) {
    const actions = [];

    for (const [name, cnt] of Object.entries(raft.cargoItems || {})) {
      if (cnt <= 0) continue;
      actions.push({
        label: `Забрать: ${name} ×${cnt}`,
        hint: 'взять 1 шт',
        accent: true,
        run: () => {
          if (getTotalResources() >= getResourceCapacity()) {
            return showToast('В руках и рюкзаке нет места');
          }
          raft.cargoItems[name]--;
          if (raft.cargoItems[name] <= 0) delete raft.cargoItems[name];
          addItem(name, 1);
          openCargoWithdraw(raft);
        },
      });
    }

    for (let i = 0; i < raft.cargoTools.length; i++) {
      const tool = raft.cargoTools[i];
      actions.push({
        label: `Забрать: ${tool.name}`,
        hint: `кач. ${tool.quality}%`,
        accent: true,
        run: () => {
          const ok = placeToolIntoBestSlot({ ...tool }, false);
          if (ok) {
            raft.cargoTools.splice(i, 1);
            openCargoWithdraw(raft);
          }
        },
      });
    }

    actions.push({
      label: '← Назад к плоту',
      hint: 'закрыть ящик',
      run: () => interactWithRaft(raft),
    });

    openActionMenu('Бортовой ящик плота', 'Перевози припасы по реке и озеру', actions);
  }

  function interactWithRaft(raft) {
    const used = getCargoCount(raft);
    const tCount = raft.cargoTools.length;
    const onThis = activeRaft === raft;
    const actions = [];

    if (onThis) {
      actions.push({
        label: 'Сойти на берег',
        hint: 'пристать к суше',
        accent: true,
        run: () => tryDisembark(raft),
      });

      const rod = getBestTool ? getBestTool('rod') : null;
      const hasBait =
        (state.inventory['Дождевой червь'] || 0) > 0 ||
        (state.inventory['Личинка'] || 0) > 0 ||
        (state.inventory['Испорченная рыба'] || 0) > 0;
      if (rod && hasBait && startFishing) {
        actions.push({
          label: 'Закинуть удочку с плота',
          hint: 'рыбалка на глубине',
          accent: true,
          staminaCost: 7,
          run: () => startFishing(rod),
        });
      }
    } else {
      actions.push({
        label: 'Встать на плот и отплыть',
        hint: 'плавание и рыбалка',
        accent: true,
        run: () => boardRaft(raft),
      });
    }

    actions.push({
      label: 'Положить груз в ящик',
      hint: `мест: ${CARGO_MAX_ITEMS - used}`,
      run: () => openCargoDeposit(raft),
    });

    if (used > 0 || tCount > 0) {
      actions.push({
        label: 'Забрать груз из ящика',
        hint: `вещей: ${used}, орудий: ${tCount}`,
        accent: true,
        run: () => openCargoWithdraw(raft),
      });
    }

    if (!onThis) {
      actions.push({
        label: 'Разобрать плот',
        hint: used + tCount > 0 ? 'сначала разгрузи ящик' : '+Дрова ×4, Верёвка ×2',
        staminaCost: 8,
        run: () => {
          if (used > 0 || tCount > 0) return showToast('Сначала забери всё из бортового ящика');
          removeRaft(raft);
          addItem('Дрова', 4);
          addItem('Верёвка', 2);
          playerAnim.play('gather');
          showToast('Плот разобран (+Дрова ×4, Верёвка ×2)');
        },
      });
    }

    const sub = onThis
      ? `На воде · Ящик: ${used}/${CARGO_MAX_ITEMS}, орудий: ${tCount}/${CARGO_MAX_TOOLS}`
      : `У берега · Ящик: ${used}/${CARGO_MAX_ITEMS}, орудий: ${tCount}/${CARGO_MAX_TOOLS}`;

    openActionMenu(raft.name, sub, actions);
  }

  // === ДВИЖЕНИЕ ПЛОТА И ПОКАЧИВАНИЕ НА ВОЛНАХ ===
  function update(dt, now, move = null) {
    syncHudBar();

    const t = now * 0.001;
    let isRowing = false;

    if (activeRaft && move) {
      const r = activeRaft;
      const mag = Math.hypot(move.moveX, move.moveZ);
      if (mag > 0.05 && !state.fishing) {
        isRowing = true;
        const speed = move.sprinting && state.stats.stamina > 8 ? 5.6 : 3.6;
        const step = speed * dt;
        const nx = r.x + move.moveX * step;
        const nz = r.z + move.moveZ * step;

        let moved = false;
        if (isWaterPoint(nx, nz, 0.03)) {
          r.x = nx;
          r.z = nz;
          moved = true;
        } else if (isWaterPoint(nx, r.z, 0.03)) {
          r.x = nx;
          moved = true;
        } else if (isWaterPoint(r.x, nz, 0.03)) {
          r.z = nz;
          moved = true;
        }

        const targetAng = Math.atan2(move.moveX, move.moveZ);
        const twoPi = Math.PI * 2;
        const diff = ((((targetAng - r.rotY + Math.PI) % twoPi) + twoPi) % twoPi) - Math.PI;
        r.rotY += THREE.MathUtils.clamp(diff, -dt * 4.5, dt * 4.5);

        if (moved) {
          const drain = move.sprinting ? 1.6 : 0.75;
          state.stats.stamina = clamp(state.stats.stamina - dt * drain);
          gainSkill('fitness', dt * 0.03);
          rowPhase += dt * (move.sprinting ? 8.5 : 5.5);

          splashTimer -= dt;
          if (splashTimer <= 0) {
            splashTimer = move.sprinting ? 0.34 : 0.55;
            playerAnim.spawnBurst(
              r.x + Math.cos(r.rotY) * 0.75,
              WATER_LEVEL + 0.08,
              r.z - Math.sin(r.rotY) * 0.75,
              'water'
            );
          }
        }
      } else {
        state.stats.stamina = clamp(state.stats.stamina + dt * 3.0);
      }

      const bob = Math.sin(t * 2.1 + r.bobSeed) * 0.04;
      state.x = r.x;
      state.z = r.z;
      state.rotY = r.rotY;
      playerMesh.position.set(r.x, WATER_LEVEL + 0.18 + bob, r.z);
      playerMesh.rotation.y = r.rotY;

      const ud = playerMesh.userData;
      if (ud && ud.legL && ud.legR) {
        ud.legL.rotation.x *= 0.8;
        ud.legR.rotation.x *= 0.8;
        if (ud.armR && !state.fishing) {
          ud.armR.rotation.x = isRowing ? -0.45 + Math.sin(rowPhase) * 0.45 : ud.armR.rotation.x * 0.85;
        }
      }
    }

    // Покачивание всех плотов на волнах и анимация весла
    for (let i = 0; i < rafts.length; i++) {
      const r = rafts[i];
      const bob = Math.sin(t * 2.1 + r.bobSeed) * 0.04;
      r.mesh.position.set(r.x, WATER_LEVEL + bob, r.z);
      r.mesh.rotation.y = r.rotY;
      r.mesh.rotation.z = Math.sin(t * 1.6 + r.bobSeed) * 0.035;
      r.mesh.rotation.x = Math.cos(t * 1.4 + r.bobSeed) * 0.025;

      const paddle = r.mesh.userData.paddle;
      if (paddle) {
        if (r === activeRaft && isRowing) {
          paddle.rotation.x = Math.sin(rowPhase) * 0.45;
          paddle.rotation.z = -0.35 + Math.cos(rowPhase) * 0.25;
        } else {
          paddle.rotation.x *= 0.85;
          paddle.rotation.z *= 0.85;
        }
      }
    }
  }

  function clear() {
    activeRaft = null;
    for (const r of [...rafts]) removeRaft(r);
    syncHudBar();
  }

  function serialize() {
    return {
      activeIndex: activeRaft ? rafts.indexOf(activeRaft) : -1,
      list: rafts.map((r) => ({
        x: r.x,
        z: r.z,
        rotY: r.rotY,
        cargoItems: { ...(r.cargoItems || {}) },
        cargoTools: (r.cargoTools || []).map((t) => ({ ...t })),
      })),
    };
  }

  function restore(payload) {
    clear();
    if (!payload) return;
    const list = Array.isArray(payload) ? payload : payload.list || [];
    for (const item of list) {
      createRaft(item.x, item.z, item.rotY || 0, item);
    }
    const idx = !Array.isArray(payload) ? payload.activeIndex : -1;
    if (idx >= 0 && rafts[idx]) {
      activeRaft = rafts[idx];
      state.x = activeRaft.x;
      state.z = activeRaft.z;
      state.rotY = activeRaft.rotY;
      playerMesh.position.set(activeRaft.x, WATER_LEVEL + 0.18, activeRaft.z);
      playerMesh.rotation.y = activeRaft.rotY;
    }
    syncHudBar();
  }

  return {
    rafts,
    isSailing: () => activeRaft !== null,
    getActiveRaft: () => activeRaft,
    getPlacementSpot,
    validateSpot,
    createRaft,
    interactWithRaft,
    tryDisembark,
    forceExit,
    update,
    clear,
    serialize,
    restore,
  };
}