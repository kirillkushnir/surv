const SAVE_KEY = 'wild_save_v1';

export function createSaveSystem(ctx) {
  const {
    state,
    world,
    traps,
    packStash = null,
    navigation = null,
    playerMesh,
    showToast,
    syncPlayerVisuals,
    updateInventoryBadge,
    updateDayNight,
    updateBars,
  } = ctx;

  // Запоминаем исходные статичные объекты сразу после генерации мира
  const initialTreeIds = new Set(
    world.interactables.filter((o) => o.kind === 'tree').map((o) => o.id)
  );
  const initialStaticIds = new Set(
    world.interactables
      .filter((o) => o.kind === 'rock' || o.kind === 'mushroom')
      .map((o) => o.id)
  );

  let autoTimer = 25;

  function readRaw() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && data.v === 1 ? data : null;
    } catch {
      return null;
    }
  }

  function hasSave() {
    return readRaw() !== null;
  }

  function getSaveSummary() {
    const data = readRaw();
    if (!data || !data.state) return null;
    const mins = data.state.timeMinutes || 480;
    const hour = Math.floor((mins / 60) % 24);
    const min = Math.floor(mins % 60);
    return {
      day: data.state.day || 1,
      timeText: `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
    };
  }

  function clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // Игнорируем ошибку хранилища
    }
  }

  function save(silent = true) {
    const existingIds = new Set(world.interactables.map((o) => o.id));

    const felledTrees = [...initialTreeIds].filter((id) => !existingIds.has(id));
    const removedStatics = [...initialStaticIds].filter((id) => !existingIds.has(id));

    const treeMods = [];
    const bushMods = [];
    const shelters = [];

    for (const obj of world.interactables) {
      if (obj.kind === 'tree') {
        const defaultFruits = obj.treeType === 'apple' ? 3 : obj.treeType === 'pine' ? 2 : 0;
        const leavesLeft = obj.leavesLeft === undefined ? 3 : obj.leavesLeft;
        const modified =
          obj.hasNotch ||
          obj.checkedUnderBark ||
          obj.branchesLeft !== 3 ||
          obj.woodLeft !== 3 ||
          obj.barkLeft !== 2 ||
          leavesLeft !== 3 ||
          obj.fruitsLeft !== defaultFruits;
        if (modified) {
          treeMods.push({
            id: obj.id,
            hasNotch: !!obj.hasNotch,
            checkedUnderBark: !!obj.checkedUnderBark,
            branchesLeft: obj.branchesLeft,
            woodLeft: obj.woodLeft,
            barkLeft: obj.barkLeft,
            fruitsLeft: obj.fruitsLeft,
            leavesLeft,
          });
        }
      } else if (obj.kind === 'bush') {
        const leavesLeft = obj.leavesLeft === undefined ? 2 : obj.leavesLeft;
        if (obj.berriesLeft !== 3 || leavesLeft !== 2) {
          bushMods.push({ id: obj.id, berriesLeft: obj.berriesLeft, leavesLeft });
        }
      } else if (obj.kind === 'shelter') {
        shelters.push({ x: obj.x, z: obj.z, rotY: obj.rotY || 0 });
      }
    }

    const campfires = world.campfires.map((f) => ({
      x: f.x,
      z: f.z,
      fuel: f.fuel,
      coalReady: f.coalReady,
    }));

    const pickups = world.pickups.map((p) => ({
      x: p.x,
      z: p.z,
      itemType: p.itemType,
      itemName: p.itemName,
      qty: p.qty,
      tool: p.tool || null,
      fishFreshness: p.fishFreshness || null,
    }));

    const savedTraps = traps.traps.map((t) => ({
      x: t.x,
      z: t.z,
      status: t.status,
      bait: t.bait,
      baitGroup: t.baitGroup,
      caught: t.caught,
    }));

    const payload = {
      v: 1,
      savedAt: Date.now(),
      state: {
        x: state.x,
        z: state.z,
        rotY: state.rotY,
        day: state.day,
        timeMinutes: state.timeMinutes,
        dewDay: state.dewDay,
        dewCountToday: state.dewCountToday,
        wetness: state.wetness,
        venomTimer: state.venomTimer,
        hasBelt: state.hasBelt,
        hasSling: state.hasSling,
        hasBackpack: state.hasBackpack,
        hasFrontPack: state.hasFrontPack,
        hasBigBackpack: state.hasBigBackpack,
        handItem: { ...state.handItem },
        stats: { ...state.stats },
        skills: { ...state.skills },
        inventory: { ...state.inventory },
        rawFish: [...state.rawFish],
        tools: state.tools.map((t) => ({ ...t })),
        fishRecords: state.fishRecords ? { ...state.fishRecords } : null,
      },
      world: {
        felledTrees,
        removedStatics,
        treeMods,
        bushMods,
        campfires,
        shelters,
        pickups,
        traps: savedTraps,
        droppedPacks: packStash ? packStash.serialize() : [],
        navMap: navigation ? navigation.serialize() : null,
      },
    };

    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      if (!silent) showToast('Прогресс сохранён');
      return true;
    } catch {
      if (!silent) showToast('Не удалось сохранить игру');
      return false;
    }
  }

  function load() {
    const data = readRaw();
    if (!data) return false;

    const s = data.state;
    state.x = s.x ?? 0;
    state.z = s.z ?? 0;
    state.rotY = s.rotY ?? 0;
    state.day = s.day ?? 1;
    state.timeMinutes = s.timeMinutes ?? 8 * 60;
    state.dewDay = s.dewDay ?? state.day;
    state.dewCountToday = s.dewCountToday ?? 0;
    state.wetness = s.wetness ?? 0;
    state.venomTimer = s.venomTimer ?? 0;
    state.sprinting = false;
    state.fishing = null;

    state.hasBelt = !!s.hasBelt;
    state.hasSling = !!s.hasSling;
    state.hasBackpack = !!s.hasBackpack;
    state.hasFrontPack = !!s.hasFrontPack;
    state.hasBigBackpack = !!s.hasBigBackpack;
    state.handItem = { L: s.handItem?.L || null, R: s.handItem?.R || null };

    Object.assign(state.stats, s.stats || {});
    Object.assign(state.skills, s.skills || {});
    state.inventory = { ...(s.inventory || {}) };
    state.rawFish = Array.isArray(s.rawFish) ? [...s.rawFish] : [];
    state.tools = Array.isArray(s.tools) ? s.tools.map((t) => ({ ...t })) : [];
    if (s.fishRecords) state.fishRecords = { ...s.fishRecords };

    const w = data.world || {};
    const byId = new Map(world.interactables.map((o) => [o.id, o]));

    for (const id of w.felledTrees || []) {
      const tree = byId.get(id);
      if (tree) world.fellTree(tree, true);
    }

    for (const id of w.removedStatics || []) {
      const obj = byId.get(id);
      if (obj) world.removeInteractable(obj);
    }

    for (const mod of w.treeMods || []) {
      const tree = byId.get(mod.id);
      if (!tree) continue;
      tree.branchesLeft = mod.branchesLeft;
      tree.woodLeft = mod.woodLeft;
      tree.barkLeft = mod.barkLeft;
      tree.fruitsLeft = mod.fruitsLeft;
      tree.leavesLeft = mod.leavesLeft;
      tree.checkedUnderBark = mod.checkedUnderBark;
      if (mod.hasNotch && !tree.hasNotch) world.addNotchToTree(tree);
      if (mod.barkLeft < 2) world.stripTreeBark(tree);
    }

    for (const mod of w.bushMods || []) {
      const bush = byId.get(mod.id);
      if (!bush) continue;
      bush.berriesLeft = mod.berriesLeft;
      bush.leavesLeft = mod.leavesLeft;
      if (bush.berriesLeft <= 0 && bush.berryMeshes) {
        for (const b of bush.berryMeshes) b.visible = false;
      }
    }

    for (const cf of w.campfires || []) {
      const fire = world.createCampfire(cf.x, cf.z);
      fire.fuel = cf.fuel;
      fire.coalReady = cf.coalReady;
    }

    for (const sh of w.shelters || []) {
      world.createShelter(sh.x, sh.z, sh.rotY || 0);
    }

    for (const pk of w.pickups || []) {
      const p = world.createPickup(pk.x, pk.z, {
        itemType: pk.itemType,
        itemName: pk.itemName,
        qty: pk.qty,
        tool: pk.tool,
      });
      if (pk.fishFreshness) p.fishFreshness = pk.fishFreshness;
    }

    for (const tr of w.traps || []) {
      if (traps.restoreTrap) traps.restoreTrap(tr);
    }
    if (packStash && Array.isArray(w.droppedPacks)) {
      packStash.restore(w.droppedPacks);
    }
    if (navigation && w.navMap) {
      navigation.restore(w.navMap);
    }

    const py = world.getHeightAt(state.x, state.z);
    playerMesh.position.set(state.x, py, state.z);
    playerMesh.rotation.y = state.rotY;

    updateInventoryBadge();
    syncPlayerVisuals();
    updateDayNight();
    updateBars();
    return true;
  }

  function update(dt) {
    autoTimer -= dt;
    if (autoTimer <= 0) {
      autoTimer = 25;
      save(true);
    }
  }

  function exportCode() {
    save(true);
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return btoa(unescape(encodeURIComponent(raw)));
    } catch {
      return null;
    }
  }

  function importCode(code) {
    try {
      const clean = String(code || '').trim();
      const json = decodeURIComponent(escape(atob(clean)));
      const parsed = JSON.parse(json);
      if (!parsed || parsed.v !== 1 || !parsed.state) {
        showToast('Неверный код сохранения');
        return false;
      }
      localStorage.setItem(SAVE_KEY, json);
      load();
      showToast('Сохранение восстановлено из кода!');
      return true;
    } catch {
      showToast('Не удалось прочитать код сохранения');
      return false;
    }
  }

  return { hasSave, getSaveSummary, save, load, clearSave, update, exportCode, importCode };
}