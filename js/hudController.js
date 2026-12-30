/**
 * Контроллер 6-зонного мобильного HUD в стиле Alder County Winter (DayZ).
 * Управляет:
 * - Минималистичными иконками-индикаторами состояния в левом верхнем углу;
 * - Главной контекстной кнопкой в дуге большого пальца справа внизу (дерево, камень, вода, лут, костёр, рюкзак);
 * - Видимостью кнопки атаки строго при экипированном оружии в руках.
 */

const CONTEXT_ICONS = {
  pickup: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 19h14"/></svg>`,
  pack: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8 7V5a4 4 0 0 1 8 0v2"/><rect x="5" y="7" width="14" height="14" rx="2"/><path d="M9 12h6"/><path d="M9 16h6"/></svg>`,
  tree: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-6"/><path d="M5 16h14l-5-7h3l-5-6-5 6h3z"/></svg>`,
  rock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="4,18 7,9 14,6 20,12 18,18"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s6 7.2 6 11a6 6 0 1 1-12 0c0-3.8 6-11 6-11z"/></svg>`,
  fire: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2 3 5 5.4 5 9.5a5 5 0 1 1-10 0c0-1.9.9-3.7 2-5 .3 1.4 1.3 2 2 2-.4-2.5.1-4.8 1-6.5z"/></svg>`,
  bush: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="13" r="3"/><circle cx="15" cy="14" r="3"/><circle cx="12" cy="9" r="3"/><path d="M6 19h12"/></svg>`,
  raft: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16h18l-2 4H5z"/><path d="M7 16V9h10v7"/></svg>`,
  ground: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/></svg>`,
};

const MELEE_TOOL_TYPES = new Set(['spear', 'axe', 'knife']);

export function createHudController(ctx) {
  const {
    state,
    world,
    packStash,
    climbing,
    raft,
    sleepSys,
    getPondFactor,
    handlers,
  } = ctx;

  const btnContext = document.getElementById('btn-context');
  const ctxIconEl = btnContext ? btnContext.querySelector('.ctx-icon') : null;
  const ctxLabelEl = btnContext ? btnContext.querySelector('.ctx-label') : null;
  const btnAttack = document.getElementById('btn-attack');
  const btnShoot = document.getElementById('btn-shoot');

  const vitalEls = {
    health: document.querySelector('[data-vital="health"]'),
    hunger: document.querySelector('[data-vital="hunger"]'),
    thirst: document.querySelector('[data-vital="thirst"]'),
    sleep: document.querySelector('[data-vital="sleep"]'),
    stamina: document.querySelector('[data-vital="stamina"]'),
    toilet: document.querySelector('[data-vital="toilet"]'),
  };

  let activeTarget = null;
  let scanTimer = 0;
  let lastContextKey = '';

  function setContextButton(key, iconKey, label, accent = false, visible = true) {
    if (!btnContext) return;
    if (!visible) {
      if (lastContextKey !== 'hidden') {
        btnContext.classList.add('hidden');
        lastContextKey = 'hidden';
      }
      return;
    }
    btnContext.classList.remove('hidden');
    if (lastContextKey === key) return;
    lastContextKey = key;
    if (ctxIconEl) ctxIconEl.innerHTML = CONTEXT_ICONS[iconKey] || CONTEXT_ICONS.ground;
    if (ctxLabelEl) ctxLabelEl.textContent = label;
    btnContext.classList.toggle('is-accent', !!accent);
  }

  function findBestContextTarget() {
    const px = state.x;
    const pz = state.z;
    const fwdX = Math.sin(state.rotY);
    const fwdZ = Math.cos(state.rotY);

    // 1. Приоритет: сброшенный рюкзак (до 3.2 м)
    let bestPack = null;
    let bestPackD = 3.2;
    if (packStash && packStash.droppedPacks) {
      for (const dp of packStash.droppedPacks) {
        const d = Math.hypot(dp.x - px, dp.z - pz);
        if (d < bestPackD) {
          bestPackD = d;
          bestPack = dp;
        }
      }
    }
    if (bestPack) {
      return { type: 'dropped_pack', obj: bestPack, icon: 'pack', label: 'Рюкзак', accent: true };
    }

    // 2. Лут на земле (до 2.9 м)
    let bestPickup = null;
    let bestPickupD = 2.9;
    for (const p of world.pickups) {
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bestPickupD) {
        bestPickupD = d;
        bestPickup = p;
      }
    }
    if (bestPickup) {
      if (bestPickup.itemType === 'tool' && bestPickup.tool && bestPickup.tool.toolType === 'vessel') {
        const v = bestPickup.tool;
        const pct = v.waterAmount < v.maxWater && (v.rainProgress || 0) > 0.02
          ? ` ${Math.round(v.rainProgress * 100)}%`
          : '';
        const label = `Вода ${v.waterAmount || 0}/${v.maxWater}${pct}`;
        return { type: 'pickup', obj: bestPickup, icon: 'water', label, accent: true };
      }
      const short = bestPickup.name.length > 10 ? `${bestPickup.name.slice(0, 9)}…` : bestPickup.name;
      return { type: 'pickup', obj: bestPickup, icon: 'pickup', label: short, accent: true };
    }

    // 3. Интерактивные объекты мира впереди/рядом (костёр, плот, POI, поваленное дерево, пень, дерево, камень, куст, травы, грибы, шалаш, ловушка)
    let bestObj = null;
    let bestScore = Infinity;

    const consider = (obj, maxDist, priorityBias = 0) => {
      if (!obj || obj.removed || obj.depleted) return;
      const dx = obj.x - px;
      const dz = obj.z - pz;
      const d = Math.hypot(dx, dz);
      if (d > maxDist) return;
      const dot = d > 0.01 ? (dx * fwdX + dz * fwdZ) / d : 1;
      // Предпочитаем объекты в секторе взгляда, но разрешаем и вплотную вокруг персонажа
      if (d > 1.75 && dot < -0.15) return;
      const score = d - dot * 0.65 + priorityBias;
      if (score < bestScore) {
        bestScore = score;
        bestObj = obj;
      }
    };

    for (const f of world.campfires) {
      consider(f, 3.2, -0.5);
    }
    for (const it of world.interactables) {
      if (!it || it.kind === 'dropped_pack') continue;
      if (it.kind === 'poi_loot') consider(it, 3.2, -0.6);
      else if (it.kind === 'raft') consider(it, 4.2, -0.4);
      else if (it.kind === 'living_stump') consider(it, 2.8, -0.35);
      else if (it.kind === 'felled_tree') consider(it, 3.6, -0.25);
      else if (it.kind === 'shelter' || it.kind === 'camp_struct' || it.kind === 'trap') consider(it, 3.1, -0.2);
      else if (it.kind === 'herb' || it.kind === 'mushroom') consider(it, 2.7, -0.25);
      else if (it.kind === 'bush') consider(it, 2.9, 0.0);
      else if (it.kind === 'rock') consider(it, 3.1, 0.15);
      else if (it.kind === 'tree') consider(it, 3.4, 0.25);
    }

    if (bestObj) {
      switch (bestObj.kind) {
        case 'poi_loot':
          return { type: 'poi_loot', obj: bestObj, icon: 'pickup', label: 'Обыскать', accent: true };
        case 'campfire':
          return { type: 'campfire', obj: bestObj, icon: 'fire', label: 'Костёр', accent: true };
        case 'raft':
          return { type: 'raft', obj: bestObj, icon: 'raft', label: 'Плот', accent: true };
        case 'living_stump':
          return {
            type: 'living_stump',
            obj: bestObj,
            icon: 'bush',
            label: bestObj.stump && bestObj.stump.growth === 'mushroom' ? 'Грибы' : 'Трутовик',
            accent: true,
          };
        case 'felled_tree':
          return { type: 'felled_tree', obj: bestObj, icon: 'tree', label: 'Ствол', accent: true };
        case 'tree':
          return { type: 'tree', obj: bestObj, icon: 'tree', label: 'Дерево', accent: false };
        case 'rock':
          return { type: 'rock', obj: bestObj, icon: 'rock', label: 'Камень', accent: false };
        case 'bush':
          return { type: 'bush', obj: bestObj, icon: 'bush', label: 'Куст', accent: false };
        case 'mushroom':
          return { type: 'mushroom', obj: bestObj, icon: 'bush', label: 'Гриб', accent: true };
        case 'herb':
          return { type: 'herb', obj: bestObj, icon: 'bush', label: 'Трава', accent: true };
        case 'shelter':
          return { type: 'shelter', obj: bestObj, icon: 'pack', label: 'Шалаш', accent: false };
        case 'camp_struct':
          return { type: 'camp_struct', obj: bestObj, icon: 'pack', label: 'Лагерь', accent: false };
        case 'trap':
          return { type: 'trap', obj: bestObj, icon: 'pickup', label: 'Ловушка', accent: false };
      }
    }

    // 4. Кромка воды / берег
    if (getPondFactor) {
      const pf = getPondFactor(px, pz);
      if (pf <= 11.2) {
        return { type: 'water', obj: { x: px, z: pz }, icon: 'water', label: 'Вода', accent: true };
      }
    }

    // 5. Действия с землёй по умолчанию (копать / следы / развести костёр)
    return { type: 'ground', obj: { x: px, z: pz }, icon: 'ground', label: 'Земля', accent: false };
  }

  function hasEquippedMeleeWeapon() {
    return state.tools.some(
      (t) => (t.slot === 'handL' || t.slot === 'handR') && MELEE_TOOL_TYPES.has(t.toolType) && t.durability > 0
    );
  }

  function hasEquippedBow() {
    return state.tools.some(
      (t) => (t.slot === 'handL' || t.slot === 'handR') && t.toolType === 'bow' && t.durability > 0
    );
  }

  if (btnContext) {
    btnContext.onclick = (e) => {
      e.stopPropagation();
      if (climbing.isClimbing() || sleepSys.isSleeping() || raft.isSailing() || state.fishing) return;
      const target = activeTarget || findBestContextTarget();
      if (!target) return;
      if (handlers && typeof handlers.onContextAction === 'function') {
        handlers.onContextAction(target);
      }
    };
  }

  function updateVitals() {
    for (const [key, wrap] of Object.entries(vitalEls)) {
      if (!wrap) continue;
      const val = Math.max(0, Math.min(100, Number(state.stats[key] ?? 100)));
      const fill = wrap.querySelector('.vital-fill');
      if (fill) {
        fill.style.height = `${Math.round(val)}%`;
      }
      const isCrit = val < 25;
      const isWarn = !isCrit && val < 55;
      wrap.classList.toggle('is-crit', isCrit);
      wrap.classList.toggle('is-warn', isWarn);
      wrap.setAttribute('aria-label', `${key}: ${Math.round(val)}%`);
    }
  }

  function syncCombatButtons() {
    const blocked = climbing.isClimbing() || sleepSys.isSleeping() || raft.isSailing() || state.fishing;
    const bowEquipped = hasEquippedBow();
    const meleeEquipped = hasEquippedMeleeWeapon();

    // Кнопка атаки отображается строго когда в руках экипировано оружие (и не лук — для лука есть btnShoot)
    if (btnAttack) {
      if (blocked || !meleeEquipped || bowEquipped) {
        btnAttack.classList.add('hidden');
      }
    }
    if (btnShoot) {
      if (blocked || !bowEquipped) {
        btnShoot.classList.add('hidden');
      }
    }
  }

  function update(dt) {
    updateVitals();
    syncCombatButtons();

    const blocked = climbing.isClimbing() || sleepSys.isSleeping() || raft.isSailing() || state.fishing;
    if (blocked) {
      activeTarget = null;
      setContextButton('hidden', 'ground', '', false, false);
      return;
    }

    scanTimer -= dt;
    if (scanTimer <= 0) {
      scanTimer = 0.12;
      activeTarget = findBestContextTarget();
      if (activeTarget) {
        const key = `${activeTarget.type}:${activeTarget.label}:${activeTarget.accent ? 1 : 0}`;
        setContextButton(key, activeTarget.icon, activeTarget.label, activeTarget.accent, true);
      } else {
        setContextButton('hidden', 'ground', '', false, false);
      }
    }
  }

  return {
    update,
    updateVitals,
    getActiveTarget: () => activeTarget,
    hasEquippedMeleeWeapon,
    hasEquippedBow,
  };
}
