import * as THREE from 'three';
import { mergeGroupByMaterial } from './meshMerge.js';

export const HUNGER_WEAK_THRESHOLD = 78; // ~1.5–2 игровых дня без еды (из 7 дней)
export const THIRST_NO_SPRINT_THRESHOLD = 55; // ~1.3–1.5 игровых дня без воды (из 3 дней)

const MAT_PACK = new THREE.MeshStandardMaterial({ color: 0x6b4c32, roughness: 0.9 });
const MAT_BIG = new THREE.MeshStandardMaterial({ color: 0x4b5c3a, roughness: 0.88 });
const MAT_STRAP = new THREE.MeshStandardMaterial({ color: 0xc9b285, roughness: 0.85 });
const MAT_RING = new THREE.MeshBasicMaterial({ color: 0xf0c975, side: THREE.DoubleSide });
const MAT_HIT = new THREE.MeshBasicMaterial({ visible: false });

export function createPackStashSystem(ctx) {
  const {
    scene,
    world,
    state,
    EDIBLE_ITEMS,
    hasAnyPack,
    getTotalResources,
    getResourceCapacity,
    addItem,
    eatItem,
    drinkFromVessel,
    placeToolIntoBestSlot,
    updateInventoryBadge,
    syncPlayerVisuals,
    openActionMenu,
    showToast,
    playerAnim,
  } = ctx;

  const droppedPacks = [];

  function recalcCount(pack) {
    const resCnt = Object.values(pack.storedInventory || {}).reduce(
      (sum, qty) => sum + Math.max(0, qty),
      0
    );
    const toolCnt = pack.storedTools ? pack.storedTools.length : 0;
    pack.countItems = resCnt + toolCnt;
    return pack.countItems;
  }

  function buildPackMesh(isBig) {
    const g = new THREE.Group();

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(isBig ? 0.56 : 0.46, isBig ? 0.34 : 0.28, isBig ? 0.72 : 0.56),
      isBig ? MAT_BIG : MAT_PACK
    );
    body.position.y = isBig ? 0.18 : 0.15;
    body.castShadow = false;
    body.receiveShadow = true;
    g.add(body);

    const strap = new THREE.Mesh(new THREE.BoxGeometry(isBig ? 0.58 : 0.48, 0.06, 0.14), MAT_STRAP);
    strap.position.set(0, isBig ? 0.36 : 0.3, 0);
    g.add(strap);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 16), MAT_RING);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    g.add(ring);

    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.75, 6, 5), MAT_HIT);
    hit.position.y = 0.3;
    g.add(hit);

    mergeGroupByMaterial(g, { skipSet: new Set([hit]), forceCastShadow: false });
    return g;
  }

  function spawnPackObject(x, z, payload) {
    const y = world.getHeightAt(x, z);
    const mesh = buildPackMesh(!!payload.hasBigBackpack);
    mesh.position.set(x, y, z);

    const data = {
      id: `dpack_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      kind: 'dropped_pack',
      name: payload.hasBigBackpack ? 'Оставленный походный рюкзак' : 'Оставленный рюкзак',
      mesh,
      x,
      z,
      radius: 0.55,
      hasBackpack: !!payload.hasBackpack,
      hasFrontPack: !!payload.hasFrontPack,
      hasBigBackpack: !!payload.hasBigBackpack,
      storedInventory: { ...(payload.storedInventory || {}) },
      storedRawFish: Array.isArray(payload.storedRawFish) ? [...payload.storedRawFish] : [],
      storedTools: Array.isArray(payload.storedTools) ? payload.storedTools.map((t) => ({ ...t })) : [],
      countItems: 0,
    };
    recalcCount(data);

    mesh.userData.interactable = data;
    scene.add(mesh);
    world.interactables.push(data);
    droppedPacks.push(data);
    return data;
  }

  function dropBackpack() {
    if (!hasAnyPack()) {
      showToast('На тебе сейчас нет рюкзака');
      return false;
    }

    const packFlags = {
      hasBackpack: state.hasBackpack,
      hasFrontPack: state.hasFrontPack,
      hasBigBackpack: state.hasBigBackpack,
    };

    state.hasBackpack = false;
    state.hasFrontPack = false;
    state.hasBigBackpack = false;

    const storedTools = state.tools.filter((t) => t.slot === 'pack');
    state.tools = state.tools.filter((t) => t.slot !== 'pack');

    const cap = getResourceCapacity();
    let overflow = Math.max(0, getTotalResources() - cap);
    const storedInventory = {};
    const storedRawFish = [];

    if (overflow > 0) {
      for (const [name, qty] of Object.entries(state.inventory)) {
        if (overflow <= 0 || qty <= 0) continue;
        const take = Math.min(qty, overflow);
        if (name === 'Сырая рыба') {
          for (let i = 0; i < take; i++) {
            const f = state.rawFish.length ? state.rawFish.pop() : 100;
            storedRawFish.push(f);
          }
          state.inventory['Сырая рыба'] = state.rawFish.length;
        } else {
          state.inventory[name] -= take;
        }
        storedInventory[name] = (storedInventory[name] || 0) + take;
        overflow -= take;
      }
    }

    const px = state.x + Math.sin(state.rotY) * 0.9;
    const pz = state.z + Math.cos(state.rotY) * 0.9;
    spawnPackObject(px, pz, {
      ...packFlags,
      storedInventory,
      storedRawFish,
      storedTools,
    });

    playerAnim.play('gather');
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast('Рюкзак оставлен на земле — тапни по нему, чтобы достать еду/воду или надеть обратно');
    return true;
  }

  function eatFromPack(pack, itemName) {
    const qty = pack.storedInventory[itemName] || 0;
    if (qty <= 0) return;

    pack.storedInventory[itemName]--;
    if (pack.storedInventory[itemName] <= 0) delete pack.storedInventory[itemName];

    // Временно передаём 1 порцию в eatItem, чтобы сохранить все эффекты еды, ядов и анимацию
    if (itemName === 'Сырая рыба') {
      const fr = pack.storedRawFish.length ? pack.storedRawFish.shift() : 80;
      state.rawFish.push(fr);
      state.inventory['Сырая рыба'] = state.rawFish.length;
    } else {
      state.inventory[itemName] = (state.inventory[itemName] || 0) + 1;
    }

    recalcCount(pack);
    eatItem(itemName);
  }

  function takeResourceFromPack(pack, itemName, reopenMenu = false) {
    const qty = pack.storedInventory[itemName] || 0;
    if (qty <= 0) return;

    const free = getResourceCapacity() - getTotalResources();
    if (free <= 0) {
      showToast('Руки заняты — освободи место, чтобы достать вещь из рюкзака');
      return;
    }

    pack.storedInventory[itemName]--;
    if (pack.storedInventory[itemName] <= 0) delete pack.storedInventory[itemName];

    if (itemName === 'Сырая рыба') {
      const fr = pack.storedRawFish.length ? pack.storedRawFish.shift() : 80;
      addItem('Сырая рыба', 1, [fr]);
    } else {
      addItem(itemName, 1);
    }

    recalcCount(pack);
    playerAnim.play('gather');
    showToast(`Достато из рюкзака: ${itemName}`);
    if (reopenMenu && recalcCount(pack) > 0) openPackContentsMenu(pack);
  }

  function takeAllResourceFromPack(pack, itemName, reopenMenu = false) {
    const avail = pack.storedInventory[itemName] || 0;
    if (avail <= 0) return;

    const free = Math.max(0, getResourceCapacity() - getTotalResources());
    if (free <= 0) {
      showToast('Руки заняты — освободи место, чтобы достать вещи из рюкзака');
      return;
    }

    const qty = Math.min(avail, free);
    pack.storedInventory[itemName] = avail - qty;
    if (pack.storedInventory[itemName] <= 0) delete pack.storedInventory[itemName];

    if (itemName === 'Сырая рыба') {
      const freshList = [];
      for (let i = 0; i < qty; i++) {
        freshList.push(pack.storedRawFish.length ? pack.storedRawFish.shift() : 80);
      }
      addItem('Сырая рыба', qty, freshList);
    } else {
      addItem(itemName, qty);
    }

    recalcCount(pack);
    playerAnim.play('gather');
    showToast(`Достато из рюкзака: ${itemName} ×${qty}`);
    if (reopenMenu && recalcCount(pack) > 0) openPackContentsMenu(pack);
  }

  function takeToolFromPack(pack, tool, reopenMenu = false) {
    const ok = placeToolIntoBestSlot(tool, false);
    if (!ok) return;
    pack.storedTools = pack.storedTools.filter((t) => t.uid !== tool.uid);
    recalcCount(pack);
    playerAnim.play('gather');
    showToast(`Достато из рюкзака: ${tool.name}`);
    if (reopenMenu && recalcCount(pack) > 0) openPackContentsMenu(pack);
  }

  function openPackContentsMenu(pack) {
    const actions = [];

    for (const t of pack.storedTools || []) {
      const extra =
        t.toolType === 'vessel'
          ? t.waterAmount > 0
            ? `${t.waterType === 'clean' ? 'чист.' : 'сыр.'} ${t.waterAmount}/${t.maxWater}`
            : 'пустой'
          : `кач. ${t.quality}%`;

      if (t.toolType === 'vessel' && (t.waterAmount || 0) > 0) {
        actions.push({
          label: `Попить: ${t.name}`,
          hint: extra,
          accent: true,
          run: () => drinkFromVessel(t),
        });
      }
      actions.push({
        label: `Взять: ${t.name}`,
        hint: extra,
        run: () => takeToolFromPack(pack, t, true),
      });
    }

    for (const [name, qty] of Object.entries(pack.storedInventory || {})) {
      if (qty <= 0) continue;
      if (EDIBLE_ITEMS && EDIBLE_ITEMS[name]) {
        actions.push({
          label: `Съесть: ${name}`,
          hint: `в рюкзаке ×${qty}`,
          accent: true,
          run: () => eatFromPack(pack, name),
        });
      }
      const act = {
        label: `Достать: ${name}`,
        hint: `ост. ×${qty}`,
        run: () => takeResourceFromPack(pack, name, true),
      };
      if (qty > 1) {
        act.allLabel = 'Всё';
        act.runAll = () => takeAllResourceFromPack(pack, name, true);
      }
      actions.push(act);
    }

    if (!actions.length) {
      showToast('Внутри рюкзака пусто — можно забрать его налегке');
      return;
    }

    openActionMenu('Содержимое рюкзака', `Вещей внутри: ${recalcCount(pack)}`, actions);
  }

  function pickupDroppedPack(pack) {
    const count = recalcCount(pack);
    if (count > 0 && state.stats.hunger <= HUNGER_WEAK_THRESHOLD) {
      showToast('Рюкзак слишком тяжёлый от голода — достань еду из него или разгрузи');
      return false;
    }

    state.hasBackpack = state.hasBackpack || pack.hasBackpack;
    state.hasFrontPack = state.hasFrontPack || pack.hasFrontPack;
    state.hasBigBackpack = state.hasBigBackpack || pack.hasBigBackpack;

    for (const [name, qty] of Object.entries(pack.storedInventory || {})) {
      if (qty <= 0) continue;
      if (name === 'Сырая рыба') {
        const fr = pack.storedRawFish.length ? [...pack.storedRawFish] : Array(qty).fill(80);
        addItem('Сырая рыба', qty, fr);
      } else {
        addItem(name, qty);
      }
    }

    for (const t of pack.storedTools || []) {
      t.slot = 'pack';
      state.tools.push(t);
    }

    const idx = droppedPacks.indexOf(pack);
    if (idx !== -1) droppedPacks.splice(idx, 1);
    world.removeInteractable(pack);

    playerAnim.play('gather');
    updateInventoryBadge();
    syncPlayerVisuals();
    showToast('Ты снова надел рюкзак — все вещи на месте!');
    return true;
  }

  function interactWithDroppedPack(pack) {
    const count = recalcCount(pack);
    const canLift = count === 0 || state.stats.hunger > HUNGER_WEAK_THRESHOLD;
    const actions = [];

    // 1. Быстро попить, если внутри есть сосуд с водой
    const waterVessel = (pack.storedTools || []).find(
      (t) => t.toolType === 'vessel' && (t.waterAmount || 0) > 0
    );
    if (waterVessel) {
      actions.push({
        label: `Попить (${waterVessel.name})`,
        hint: `${waterVessel.waterType === 'clean' ? 'чист.' : 'сыр.'} ${waterVessel.waterAmount}/${waterVessel.maxWater}`,
        accent: true,
        run: () => drinkFromVessel(waterVessel),
      });
    }

    // 2. Быстро поесть первую съедобную вещь (приоритет безопасной готовой еде)
    const edibles = Object.entries(pack.storedInventory || {}).filter(
      ([name, qty]) => qty > 0 && EDIBLE_ITEMS && EDIBLE_ITEMS[name]
    );
    if (edibles.length) {
      edibles.sort(([a], [b]) => {
        const ea = EDIBLE_ITEMS[a];
        const eb = EDIBLE_ITEMS[b];
        const scoreA = (ea.toxic ? -100 : ea.risk ? -20 : 0) + (ea.hunger || 0);
        const scoreB = (eb.toxic ? -100 : eb.risk ? -20 : 0) + (eb.hunger || 0);
        return scoreB - scoreA;
      });
      const [bestFood, bestQty] = edibles[0];
      actions.push({
        label: `Съесть: ${bestFood}`,
        hint: `в рюкзаке ×${bestQty}`,
        accent: true,
        run: () => eatFromPack(pack, bestFood),
      });
    }

    // 3. Полный просмотр и извлечение вещей
    if (count > 0) {
      actions.push({
        label: 'Открыть содержимое',
        hint: `вещей: ${count}`,
        accent: !canLift,
        run: () => openPackContentsMenu(pack),
      });
    }

    // 4. Надеть обратно
    actions.push({
      label: 'Надеть рюкзак обратно',
      hint: canLift ? 'забрать всё' : 'тяжело — сначала поешь',
      accent: canLift,
      run: () => pickupDroppedPack(pack),
    });

    openActionMenu(
      pack.name,
      `Вещей внутри: ${count}${canLift ? '' : ' · Можно поесть и попить прямо из него'}`,
      actions
    );
  }

  function serialize() {
    return droppedPacks.map((p) => ({
      x: p.x,
      z: p.z,
      hasBackpack: p.hasBackpack,
      hasFrontPack: p.hasFrontPack,
      hasBigBackpack: p.hasBigBackpack,
      storedInventory: p.storedInventory,
      storedRawFish: p.storedRawFish,
      storedTools: p.storedTools,
    }));
  }

  function restore(list = []) {
    for (const item of list) {
      spawnPackObject(item.x, item.z, item);
    }
  }

  return {
    droppedPacks,
    dropBackpack,
    pickupDroppedPack,
    interactWithDroppedPack,
    eatFromPack,
    takeResourceFromPack,
    takeAllResourceFromPack,
    takeToolFromPack,
    serialize,
    restore,
  };
}