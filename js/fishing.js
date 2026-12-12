import * as THREE from 'three';
import { getSkillLevel } from './craft.js';

const FISH_SPECIES = [
  {
    id: 'crucian',
    name: 'Лесной карась',
    minKg: 0.25,
    maxKg: 0.9,
    weightBias: 42,
    biteWindow: 1.85,
    pullDiff: 0.85,
    thrashChance: 0.22,
    portions: 1,
    xp: 0.65,
  },
  {
    id: 'perch',
    name: 'Речной окунь',
    minKg: 0.4,
    maxKg: 1.55,
    weightBias: 32,
    biteWindow: 1.55,
    pullDiff: 1.15,
    thrashChance: 0.38,
    portions: 1,
    xp: 0.85,
  },
  {
    id: 'pike',
    name: 'Щука',
    minKg: 1.2,
    maxKg: 3.4,
    weightBias: 18,
    biteWindow: 1.35,
    pullDiff: 1.48,
    thrashChance: 0.55,
    portions: 2,
    xp: 1.15,
  },
  {
    id: 'catfish',
    name: 'Лесной сом',
    minKg: 2.8,
    maxKg: 6.2,
    weightBias: 8,
    biteWindow: 1.25,
    pullDiff: 1.82,
    thrashChance: 0.68,
    portions: 3,
    xp: 1.55,
  },
];

export function createFishingSystem(ctx) {
  const {
    scene,
    world,
    state,
    playerMesh,
    getNearestPondCenter,
    addItem,
    damageTool,
    gainSkill,
    updateInventoryBadge,
    syncPlayerVisuals,
    closeAllPanels,
    showToast,
    playerAnim,
    clamp,
  } = ctx;

  // 3D-поплавок и леска
  const bobberGroup = new THREE.Group();
  const bobberRed = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.22, 6),
    new THREE.MeshBasicMaterial({ color: 0xe34a3b })
  );
  bobberRed.position.y = 0.12;
  bobberGroup.add(bobberRed);

  const bobberWhite = new THREE.Mesh(
    new THREE.ConeGeometry(0.09, 0.18, 6),
    new THREE.MeshBasicMaterial({ color: 0xf4f4ef })
  );
  bobberWhite.rotation.x = Math.PI;
  bobberWhite.position.y = -0.06;
  bobberGroup.add(bobberWhite);
  bobberGroup.visible = false;
  scene.add(bobberGroup);

  const lineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(),
  ]);
  const fishingLine = new THREE.Line(
    lineGeo,
    new THREE.LineBasicMaterial({ color: 0xeaece6 })
  );
  fishingLine.visible = false;
  scene.add(fishingLine);

  // Элементы интерфейса рыбалки
  const barEl = document.getElementById('fishing-bar');
  const labelEl = document.getElementById('fishing-label');
  const speciesEl = document.getElementById('fishing-species');
  const fillEl = document.getElementById('fishing-fill');
  const tensionWrap = document.getElementById('fishing-tension-wrap');
  const tensionFill = document.getElementById('fishing-tension-fill');
  const btnAction = document.getElementById('btn-fish-action');
  const btnCancel = document.getElementById('btn-fish-cancel');

  let holdingPull = false;

  function pickFish(baitName, fishLvl) {
    const bonusBig = (baitName === 'Испорченная рыба' ? 1.55 : baitName === 'Дождевой червь' ? 1.2 : 1.0) * (1 + (fishLvl - 1) * 0.1);
    const weights = FISH_SPECIES.map((s) =>
      s.portions >= 2 ? s.weightBias * bonusBig : s.weightBias
    );
    const sum = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    let chosen = FISH_SPECIES[0];
    for (let i = 0; i < FISH_SPECIES.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        chosen = FISH_SPECIES[i];
        break;
      }
    }
    const sizeFactor = Math.pow(Math.random(), 1.25);
    const kg = Number((chosen.minKg + (chosen.maxKg - chosen.minKg) * sizeFactor).toFixed(2));
    const bonusPortion = chosen.id === 'perch' && kg >= 1.15 ? 1 : 0;
    return {
      ...chosen,
      kg,
      portions: chosen.portions + bonusPortion,
      diff: chosen.pullDiff * (0.88 + sizeFactor * 0.34),
    };
  }

  function handleActionPress() {
    const f = state.fishing;
    if (!f) return;

    if (f.phase === 'waiting') {
      cancel();
      showToast('Слишком рано — рыба ещё не клюнула');
      return;
    }

    if (f.phase === 'bite') {
      f.phase = 'reeling';
      f.progress = 30;
      f.tension = 22;
      f.thrashing = false;
      f.thrashTimer = 1.1 + Math.random() * 1.0;
      holdingPull = true;
      playerAnim.spawnBurst(f.bobberX, -0.25, f.bobberZ, 'water');
      updateActionButton();
      return;
    }

    if (f.phase === 'reeling') {
      holdingPull = true;
    }
  }

  function handleActionRelease() {
    holdingPull = false;
  }

  if (btnAction) {
    btnAction.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleActionPress();
    });
    const stopPull = (e) => {
      e.stopPropagation();
      handleActionRelease();
    };
    btnAction.addEventListener('pointerup', stopPull);
    btnAction.addEventListener('pointercancel', stopPull);
    btnAction.addEventListener('pointerleave', stopPull);
  }

  if (btnCancel) {
    btnCancel.addEventListener('click', (e) => {
      e.stopPropagation();
      cancel();
      showToast('Ты смотал удочку');
    });
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && state.fishing) {
      e.preventDefault();
      if (!e.repeat) handleActionPress();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') handleActionRelease();
  });

  function updateActionButton() {
    const f = state.fishing;
    if (!f || !btnAction) return;

    btnAction.classList.remove('bite-now', 'thrash-warn');
    if (f.phase === 'waiting') {
      btnAction.textContent = 'Ждём поклёвку...';
      if (tensionWrap) tensionWrap.classList.add('hidden');
      if (speciesEl) speciesEl.textContent = `Наживка: ${f.baitName}`;
    } else if (f.phase === 'bite') {
      btnAction.textContent = 'ПОДСЕЧЬ!';
      btnAction.classList.add('bite-now');
      if (speciesEl) speciesEl.textContent = 'Поплавок ушёл под воду — жми сейчас!';
    } else if (f.phase === 'reeling') {
      if (tensionWrap) tensionWrap.classList.remove('hidden');
      if (f.thrashing) {
        btnAction.textContent = 'Рывок! Отпусти леску';
        btnAction.classList.add('thrash-warn');
      } else {
        btnAction.textContent = 'Удерживай — ТЯНУТЬ!';
        btnAction.classList.add('bite-now');
      }
      if (speciesEl) speciesEl.textContent = `На крючке: ${f.fish.name} (~${f.fish.kg} кг)`;
    }
  }

  function start(rod) {
    closeAllPanels();

    let baitName = 'Испорченная рыба';
    if ((state.inventory['Дождевой червь'] || 0) > 0) {
      state.inventory['Дождевой червь']--;
      baitName = 'Дождевой червь';
    } else if ((state.inventory['Личинка'] || 0) > 0) {
      state.inventory['Личинка']--;
      baitName = 'Личинка';
    } else if ((state.inventory['Испорченная рыба'] || 0) > 0) {
      state.inventory['Испорченная рыба']--;
      baitName = 'Испорченная рыба';
    } else {
      showToast('Нужна наживка — червь, личинка или испорченная рыба');
      return;
    }
    updateInventoryBadge();

    const pond = getNearestPondCenter(state.x, state.z);
    const dx = pond.x - state.x;
    const dz = pond.z - state.z;
    const dist = Math.hypot(dx, dz) || 1;
    state.rotY = Math.atan2(dx, dz);

    const castDist = Math.min(4.8, Math.max(2.7, dist - 3.4));
    const bobberX = state.x + (dx / dist) * castDist;
    const bobberZ = state.z + (dz / dist) * castDist;

    const fishLvl = getSkillLevel(state.skills.fishing);
    const fish = pickFish(baitName, fishLvl);
    const biteDuration = fish.biteWindow + Math.min(0.6, (fishLvl - 1) * 0.08);

    holdingPull = false;
    state.fishing = {
      phase: 'waiting', // 'waiting' -> 'bite' -> 'reeling'
      elapsed: 0,
      waitDuration: 2.0 + Math.random() * 2.6,
      biteElapsed: 0,
      biteDuration,
      progress: 0,
      tension: 0,
      thrashing: false,
      thrashTimer: 1.2,
      bobberX,
      bobberZ,
      rod,
      baitName,
      fish,
    };

    bobberGroup.position.set(bobberX, -0.3, bobberZ);
    bobberGroup.visible = true;
    fishingLine.visible = true;
    if (barEl) barEl.classList.remove('hidden');
    if (labelEl) labelEl.textContent = 'Заброс... ждём поклёвку';
    if (fillEl) fillEl.style.width = '0%';
    if (tensionFill) tensionFill.style.width = '0%';
    updateActionButton();
    syncPlayerVisuals();
  }

  function cancel() {
    if (!state.fishing) return;
    holdingPull = false;
    state.fishing = null;
    bobberGroup.visible = false;
    fishingLine.visible = false;
    if (barEl) barEl.classList.add('hidden');
    playerMesh.userData.armR.rotation.x = 0;
    syncPlayerVisuals();
  }

  function finishCatch(f) {
    const { rod, fish } = f;
    cancel();

    damageTool(rod, 1);
    state.timeMinutes += 14;
    addItem('Сырая рыба', fish.portions);
    gainSkill('fishing', fish.xp);
    gainSkill('fitness', 0.18 * fish.diff);

    if (!state.fishRecords) state.fishRecords = { bestKg: 0, bestName: '', total: 0 };
    state.fishRecords.total++;
    const isRecord = fish.kg > state.fishRecords.bestKg;
    if (isRecord) {
      state.fishRecords.bestKg = fish.kg;
      state.fishRecords.bestName = fish.name;
    }

    const portionsTxt = fish.portions > 1 ? ` · Сырая рыба ×${fish.portions}` : '';
    const recTxt = isRecord ? ' 🏆 РЕКОРД!' : '';
    showToast(`Улов: ${fish.name} (${fish.kg} кг)${portionsTxt}${recTxt}`);
  }

  function finishFail(f, msg, xp) {
    const { rod } = f;
    cancel();
    damageTool(rod, 1);
    state.timeMinutes += 10;
    gainSkill('fishing', xp);
    showToast(msg);
  }

  function update(dt, now) {
    const f = state.fishing;
    if (!f) return;

    const fishLvl = getSkillLevel(state.skills.fishing);
    const qualityBonus = Math.max(0, (f.rod.quality - 100) * 0.14);
    let bobY = -0.3 + Math.sin(now * 0.007) * 0.03;
    let bobOffsetX = 0;

    if (f.phase === 'waiting') {
      f.elapsed += dt;
      const p = Math.min(1, f.elapsed / f.waitDuration);
      if (fillEl) fillEl.style.width = `${Math.round(p * 100)}%`;
      if (labelEl) labelEl.textContent = 'Ждём поклёвку...';
      playerMesh.userData.armR.rotation.x = -0.95 + Math.sin(now * 0.004) * 0.04;

      if (f.elapsed >= f.waitDuration) {
        f.phase = 'bite';
        f.biteElapsed = 0;
        playerAnim.spawnBurst(f.bobberX, -0.28, f.bobberZ, 'water');
        updateActionButton();
      }
    } else if (f.phase === 'bite') {
      f.biteElapsed += dt;
      const leftRatio = Math.max(0, 1 - f.biteElapsed / f.biteDuration);
      if (fillEl) fillEl.style.width = `${Math.round(leftRatio * 100)}%`;
      if (labelEl) labelEl.textContent = 'КЛЮЁТ! Жми «Подсечь!»';
      bobY = -0.47 + Math.sin(now * 0.045) * 0.06;
      playerMesh.userData.armR.rotation.x = -1.1 + Math.sin(now * 0.03) * 0.08;

      if (f.biteElapsed >= f.biteDuration) {
        finishFail(f, 'Не успел подсечь — рыба стащила наживку', 0.25);
        return;
      }
    } else if (f.phase === 'reeling') {
      f.thrashTimer -= dt;
      if (f.thrashTimer <= 0) {
        if (f.thrashing) {
          f.thrashing = false;
          f.thrashTimer = 1.2 + Math.random() * 1.1;
        } else {
          f.thrashing = Math.random() < f.fish.thrashChance;
          f.thrashTimer = f.thrashing ? 0.8 + Math.random() * 0.65 : 1.0 + Math.random() * 0.8;
          if (f.thrashing) playerAnim.spawnBurst(f.bobberX, -0.26, f.bobberZ, 'water');
        }
        updateActionButton();
      }

      const skillBoost = 1 + (fishLvl - 1) * 0.1 + qualityBonus * 0.015;
      if (holdingPull) {
        const gain = (30 * skillBoost) / f.fish.diff;
        f.progress = clamp(f.progress + gain * dt);
        const tensionRate = f.thrashing ? 56 * f.fish.diff : 15 * f.fish.diff;
        f.tension = clamp(f.tension + tensionRate * dt);
        state.stats.stamina = clamp(state.stats.stamina - dt * 2.2);
      } else {
        const slip = f.thrashing ? 11 * f.fish.diff : 6 * f.fish.diff;
        f.progress = clamp(f.progress - slip * dt);
        f.tension = clamp(f.tension - 46 * dt);
      }

      if (fillEl) fillEl.style.width = `${Math.round(f.progress)}%`;
      if (tensionFill) {
        tensionFill.style.width = `${Math.round(f.tension)}%`;
        tensionFill.style.background = f.tension > 72 ? '#e04f43' : f.tension > 45 ? '#e0a943' : '#7ac26b';
      }
      if (labelEl) {
        labelEl.textContent = f.thrashing
          ? 'Рыба рвётся! Отпусти, чтобы не порвать леску'
          : `Вываживание: ${Math.round(f.progress)}%`;
      }

      bobY = -0.38 + Math.sin(now * (f.thrashing ? 0.05 : 0.02)) * 0.07;
      bobOffsetX = Math.sin(now * (f.thrashing ? 0.035 : 0.012)) * (f.thrashing ? 0.34 : 0.12);
      playerMesh.userData.armR.rotation.x = holdingPull ? -1.42 : -0.95;

      if (f.tension >= 100) {
        finishFail(f, `${f.fish.name} (${f.fish.kg} кг) оборвал леску! Отпускай во время рывков`, 0.35);
        return;
      }
      if (f.progress <= 0) {
        finishFail(f, `${f.fish.name} сорвался с крючка`, 0.25);
        return;
      }
      if (f.progress >= 100) {
        finishCatch(f);
        return;
      }
    }

    const bx = f.bobberX + bobOffsetX;
    bobberGroup.position.set(bx, bobY, f.bobberZ);

    const py = world.getHeightAt(state.x, state.z);
    const tipX = state.x + Math.sin(state.rotY) * 1.65 + Math.cos(state.rotY) * 0.35;
    const tipY = py + (holdingPull ? 2.02 : 1.85);
    const tipZ = state.z + Math.cos(state.rotY) * 1.65 - Math.sin(state.rotY) * 0.35;

    const posAttr = fishingLine.geometry.attributes.position;
    posAttr.setXYZ(0, tipX, tipY, tipZ);
    posAttr.setXYZ(1, bx, bobY + 0.14, f.bobberZ);
    posAttr.needsUpdate = true;
  }

  return { start, cancel, update };
}