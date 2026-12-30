import { syncGridLayout } from './inventoryGrid.js';
import { migrateLegacyBarkInventory } from './barkSystem.js';

const SAVE_KEY = 'wild_save_v1';

function uint8ToBase64Url(bytes) {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8(str) {
  let b64 = str.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function gzipString(str) {
  if (typeof CompressionStream === 'undefined') return null;
  const bytes = new TextEncoder().encode(str);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function gunzipToString(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Браузер не поддерживает распаковку gzip');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}

function compactStringify(obj) {
  return JSON.stringify(obj, (key, val) => {
    if (typeof val === 'number' && !Number.isInteger(val)) {
      return Math.round(val * 100) / 100;
    }
    return val;
  });
}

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
    survival = null,
    camp = null,
    raft = null,
    fauna = null,
    wildlife = null,
    forestry = null,
  } = ctx;

  let autoTimer = 25;

  function readRaw() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      return data && (data.v === 1 || data.v === 2) ? data : null;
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
    const shelters = [];
    for (const obj of world.interactables) {
      if (obj.kind === 'shelter') {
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
      meatFreshness: p.meatFreshness || null,
    }));

    const savedTraps = traps.traps.map((t) => ({
      trapType: t.trapType || 'pit',
      x: t.x,
      z: t.z,
      rotY: t.rotY || 0,
      status: t.status,
      bait: t.bait,
      baitGroup: t.baitGroup,
      caught: t.caught,
    }));

    const payload = {
      v: 2,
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
        hasFurCloak: !!state.hasFurCloak,
        handItem: { ...state.handItem },
        stats: { ...state.stats },
        skills: { ...state.skills },
        inventory: { ...state.inventory },
        rawFish: [...state.rawFish],
        rawMeat: Array.isArray(state.rawMeat) ? [...state.rawMeat] : [],
        tools: state.tools.map((t) => ({ ...t })),
        gridLayout: state.gridLayout ? { ...state.gridLayout } : {},
        fishRecords: state.fishRecords ? { ...state.fishRecords } : null,
        survival: survival ? survival.serialize() : null,
      },
      world: {
        chunkMods: world.serializeChunkMods ? world.serializeChunkMods() : null,
        campfires,
        shelters,
        pickups,
        traps: savedTraps,
        droppedPacks: packStash ? packStash.serialize() : [],
        navMap: navigation ? navigation.serialize() : null,
        campStructs: camp ? camp.serialize() : [],
        rafts: raft ? raft.serialize() : null,
        forestry: forestry ? forestry.serialize() : null,
      },
    };

    try {
      localStorage.setItem(SAVE_KEY, compactStringify(payload));
      if (!silent) showToast('Прогресс сохранён');
      return true;
    } catch {
      if (!silent) showToast('Не удалось сохранить игру');
      return false;
    }
  }

  function clearDynamicWorldObjects() {
    for (const f of [...world.campfires]) world.removeInteractable(f);
    for (const sh of world.interactables.filter((o) => o.kind === 'shelter')) {
      world.removeInteractable(sh);
    }
    for (const p of [...world.pickups]) world.removePickup(p);
    for (const tr of [...traps.traps]) world.removeInteractable(tr);
    traps.traps.length = 0;
    if (forestry && forestry.clearAll) forestry.clearAll();
  }

  function load() {
    const data = readRaw();
    if (!data) return false;

    const s = data.state;
    const edgeLimit = world.PLAYABLE_HALF_LIMIT ?? world.WORLD_SIZE / 2 - 24;
    const safeLimit = edgeLimit - 4;
    const rawX = s.x ?? 0;
    const rawZ = s.z ?? 0;
    const wasOutOfBounds = Math.abs(rawX) > edgeLimit - 1 || Math.abs(rawZ) > edgeLimit - 1;
    state.x = wasOutOfBounds ? Math.max(-safeLimit, Math.min(safeLimit, rawX)) : rawX;
    state.z = wasOutOfBounds ? Math.max(-safeLimit, Math.min(safeLimit, rawZ)) : rawZ;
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
    state.hasFurCloak = !!s.hasFurCloak;
    state.handItem = { L: s.handItem?.L || null, R: s.handItem?.R || null };

    Object.assign(state.stats, s.stats || {});
    Object.assign(state.skills, s.skills || {});
    state.inventory = { ...(s.inventory || {}) };
    state.gridLayout = s.gridLayout && typeof s.gridLayout === 'object' ? { ...s.gridLayout } : {};
    // Конвертация старой коры/бересты в «Хорошая кора» / «Хорошая береста» для старых сейвов
    migrateLegacyBarkInventory(state.inventory, state.handItem, state.gridLayout);

    state.rawFish = Array.isArray(s.rawFish) ? [...s.rawFish] : [];
    const savedMeatQty = Math.max(0, state.inventory['Сырое мясо'] || 0);
    state.rawMeat = Array.isArray(s.rawMeat) ? [...s.rawMeat] : Array(savedMeatQty).fill(85);
    while (state.rawMeat.length < savedMeatQty) state.rawMeat.push(85);
    if (state.rawMeat.length > savedMeatQty) state.rawMeat.length = savedMeatQty;

    state.tools = Array.isArray(s.tools) ? s.tools.map((t) => ({ ...t })) : [];
    syncGridLayout(state);
    if (s.fishRecords) state.fishRecords = { ...s.fishRecords };

    const w = data.world || {};

    clearDynamicWorldObjects();

    if (world.restoreChunkMods) {
      const modPayload = w.chunkMods || (data.v === 2 ? w : null);
      world.restoreChunkMods(modPayload, state.x, state.z);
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
      let itemName = pk.itemName;
      if (itemName === 'Береста') itemName = 'Хорошая береста';
      else if (itemName === 'Кора') itemName = 'Хорошая кора';
      const p = world.createPickup(pk.x, pk.z, {
        itemType: pk.itemType,
        itemName,
        qty: pk.qty,
        tool: pk.tool,
      });
      if (pk.fishFreshness) p.fishFreshness = pk.fishFreshness;
      if (pk.meatFreshness) p.meatFreshness = pk.meatFreshness;
    }

    for (const tr of w.traps || []) {
      if (traps.restoreTrap) traps.restoreTrap(tr);
    }
    if (packStash && Array.isArray(w.droppedPacks)) {
      const migratedPacks = w.droppedPacks.map((dp) => {
        if (dp && dp.storedInventory) {
          const copy = { ...dp, storedInventory: { ...dp.storedInventory } };
          migrateLegacyBarkInventory(copy.storedInventory);
          return copy;
        }
        return dp;
      });
      packStash.restore(migratedPacks);
    }
    if (navigation) navigation.restore(w.navMap || null);
    if (survival) survival.restore(s.survival || null);
    if (camp) {
      const migratedStructs = (w.campStructs || []).map((cs) => {
        if (cs && cs.stashItems) {
          const copy = { ...cs, stashItems: { ...cs.stashItems } };
          migrateLegacyBarkInventory(copy.stashItems);
          return copy;
        }
        return cs;
      });
      camp.restore(migratedStructs);
    }
    if (forestry && forestry.restore) {
      forestry.restore(w.forestry || null);
    }

    const py = world.getHeightAt(state.x, state.z);
    if (raft) raft.restore(w.rafts || null);

    if (!raft || !raft.isSailing()) {
      if (wasOutOfBounds && world.getPondFactor && world.getPondFactor(state.x, state.z) < 7.5) {
        let found = false;
        for (let rad = 2; rad <= 44 && !found; rad += 2.5) {
          for (let i = 0; i < 16; i++) {
            const ang = (i / 16) * Math.PI * 2;
            const tx = state.x + Math.cos(ang) * rad;
            const tz = state.z + Math.sin(ang) * rad;
            if (Math.abs(tx) > safeLimit || Math.abs(tz) > safeLimit) continue;
            if (world.getPondFactor(tx, tz) >= 8.0) {
              state.x = tx;
              state.z = tz;
              found = true;
              break;
            }
          }
        }
      }
      const py = world.getHeightAt(state.x, state.z);
      playerMesh.position.set(state.x, py, state.z);
      playerMesh.rotation.set(0, state.rotY, 0);
    }

    if (fauna && fauna.clampAllToBounds) fauna.clampAllToBounds();
    if (wildlife && wildlife.clampAllToBounds) wildlife.clampAllToBounds();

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

  async function exportCode() {
    save(true);
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const gz = await gzipString(raw);
      if (gz) return `W2:${uint8ToBase64Url(gz)}`;
      return `W1:${btoa(unescape(encodeURIComponent(raw)))}`;
    } catch {
      return null;
    }
  }

  async function importCode(code) {
    try {
      const clean = String(code || '').trim();
      if (!clean) return false;

      let json;
      if (clean.startsWith('{')) {
        json = clean;
      } else if (clean.startsWith('W2:')) {
        const bytes = base64UrlToUint8(clean.slice(3).replace(/\s+/g, ''));
        json = await gunzipToString(bytes);
      } else {
        const b64 = clean.startsWith('W1:') ? clean.slice(3) : clean;
        json = decodeURIComponent(escape(atob(b64.replace(/\s+/g, ''))));
      }

      const parsed = JSON.parse(json);
      if (!parsed || (parsed.v !== 1 && parsed.v !== 2) || !parsed.state) {
        showToast('Неверный формат сохранения');
        return false;
      }
      localStorage.setItem(SAVE_KEY, compactStringify(parsed));
      load();
      showToast('Сохранение успешно восстановлено!');
      return true;
    } catch {
      showToast('Не удалось прочитать сохранение');
      return false;
    }
  }

  return { hasSave, getSaveSummary, save, load, clearSave, update, exportCode, importCode };
}