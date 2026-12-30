import { getToolIconSvg, getResourceIconSvg, GEAR_ICONS } from './itemIcons.js';
import {
  getBaseGridSizeForTool,
  getBaseGridSizeForResource,
  syncGridLayout,
  checkPlacementInContainer,
  tryMoveItemToGridCell,
  tryRotateGridItem,
  buildExternalContainerGrid,
} from './inventoryGrid.js';
import { getCrumbleResult, crumbleBarkItem, getSpoiledScentInfo } from './barkSystem.js';

/**
 * Полноценный DayZ-инвентарь (v1.9.0 Beta, стиль Alder County Winter):
 * - Разные габариты предметов (1×1, 2×1, 1×2, 2×2, 1×3, 2×3) с поворотом на 90°.
 * - Прокручиваемые контейнеры справа: Карманы одежды (5×2), Карманы накидки (4×2), Рюкзак (5×3 / 6×6 / 6×8).
 * - Интерактивные кликабельные слоты экипировки в центре: Л/П руки, Пояс (2), Лямка (2), Спина (лук), Накидка.
 * - Левая колонка: Окрестности, сетка сброшенного рюкзака (с доступом к еде/воде при истощении) и сетка ближайшего Схрона.
 * - Тач-управление: тап выделяет предмет, подсвечивает свободные клетки/слоты; тап по клетке или слоту переносит предмет туда.
 */

const FOOD_KEYS = new Set([
  'Дикое яблоко', 'Личинка', 'Съедобный корень', 'Жареный корень',
  'Сырая рыба', 'Жареная рыба', 'Вяленая рыба', 'Копчёная рыба',
  'Испорченная рыба', 'Испорченное мясо', 'Земляника', 'Волчья ягода', 'Белый гриб',
  'Сыроежка', 'Жареный гриб', 'Мухомор', 'Птичье яйцо', 'Жареное яйцо',
  'Змеиное мясо', 'Сырое мясо', 'Жареное мясо', 'Вяленое мясо', 'Копчёное мясо',
  'Медвежий жир',
]);

const COMBAT_MED_KEYS = new Set([
  'Стрела', 'Отравленная стрела', 'Змеиный яд', 'Мухомор', 'Волчья ягода',
  'Сложенный шалаш', 'Подорожник', 'Тысячелистник', 'Бинт из коры', 'Травяная припарка',
]);

const STASH_MAX_ITEMS = 60;
const STASH_MAX_TOOLS = 8;

function shortItemName(name) {
  if (!name) return '—';
  const map = {
    'Каменный топор': 'Топор',
    'Каменный нож': 'Нож',
    'Костяной нож': 'Кост.нож',
    'Охотничий лук': 'Лук',
    'Самодельная удочка': 'Удочка',
    'Каменное копьё': 'Копьё',
    'Костяное копьё': 'К.копьё',
    'Фильтр для воды': 'Фильтр',
    'Берестяной сосуд': 'Сосуд',
    'Глиняный котелок': 'Котелок',
    'Дикое яблоко': 'Яблоко',
    'Съедобный корень': 'Корень',
    'Жареный корень': 'Печ.кор.',
    'Сырая рыба': 'Сыр.рыба',
    'Жареная рыба': 'Жар.рыба',
    'Вяленая рыба': 'Вял.рыба',
    'Копчёная рыба': 'Копч.рыб',
    'Испорченная рыба': 'Тух.рыба',
    'Испорченное мясо': 'Тух.мясо',
    'Труха': 'Труха',
    'Трутовик': 'Трутовик',
    'Плохая кора': 'Пл.кора',
    'Хорошая кора': 'Хор.кора',
    'Идеальная кора': 'Ид.кора',
    'Плохая береста': 'Пл.береста',
    'Хорошая береста': 'Хор.береста',
    'Идеальная береста': 'Ид.береста',
    'Острый скол камня': 'Скол',
    'Сосновая шишка': 'Шишка',
    'Сложенный шалаш': 'Шалаш',
    'Отравленная стрела': 'Яд.стрела',
    'Травяная припарка': 'Припарка',
    'Бинт из коры': 'Бинт',
    'Выделанная шкура': 'Выд.шкура',
    'Сырая шкура': 'Шкура',
    'Древесный уголь': 'Уголь',
    'Птичье яйцо': 'Яйцо',
    'Жареное яйцо': 'Жар.яйцо',
    'Жареный гриб': 'Жар.гриб',
    'Белый гриб': 'Бел.гриб',
    'Волчья ягода': 'Волч.яг.',
    'Дождевой червь': 'Червь',
    'Медвежий жир': 'Медв.жир',
    'Змеиный яд': 'Яд',
    'Змеиное мясо': 'Зм.мясо',
    'Сырое мясо': 'Сыр.мясо',
    'Жареное мясо': 'Жар.мясо',
    'Вяленое мясо': 'Вял.мясо',
    'Копчёное мясо': 'Копч.мясо',
    'Сырая глина': 'Глина',
  };
  const m = name.match(/(\s\+\d+)$/);
  const suffix = m ? m[1] : '';
  const base = suffix ? name.slice(0, -suffix.length) : name;
  const s = map[base] || (base.length > 10 ? `${base.slice(0, 9)}…` : base);
  return `${s}${suffix}`;
}

function getStashItemTotal(s) {
  return Object.values(s.stashItems || {}).reduce((a, b) => a + Math.max(0, b), 0);
}

export function createTacticalInventoryUI(ctx) {
  const {
    panelEl,
    state,
    world,
    packStash: directPackStash = null,
    getPackStash = null,
    survival: directSurvival = null,
    getSurvival = null,
    getCamp = null,
    BELT_TOOLS,
    PACK_TOOLS,
    EDIBLE_ITEMS,
    HEAL_ITEMS = {},
    getTotalResources,
    getResourceCapacity,
    getToolsInSlot,
    equipToolToHand,
    stowToolFromHand,
    addItem = null,
    consumeOldestRawFish = null,
    updateInventoryBadge = null,
    placeToolIntoBestSlot = null,
    eatItem,
    applyTreatment = null,
    drinkFromVessel,
    toggleTorch,
    extinguishTorch,
    dropTool,
    dropResource,
    deployPackedShelter,
    coatSpearWithPoison,
    interactWithPickup = null,
    interactWithPoiLoot = null,
    getSharpenInfo = null,
    getUpgradeInfo = null,
    sharpenTool = null,
    upgradeTool = null,
    syncPlayerVisuals,
    showToast,
  } = ctx;

  let bagFilter = 'all'; // 'all' | 'food' | 'combat' | 'res'
  let selected = null; // { source: 'tool'|'res'|'pack_res'|'pack_tool'|'stash_res'|'stash_tool'|'pickup'|'poi'|'cloak', ... }
  let pendingRotated = false;

  panelEl.addEventListener('click', (e) => {
    if (e.target === panelEl) close();
  });

  function clearSelection() {
    selected = null;
    pendingRotated = false;
  }

  function close() {
    clearSelection();
    panelEl.classList.add('hidden');
  }

  function open() {
    clearSelection();
    panelEl.classList.remove('hidden');
    syncGridLayout(state);
    render();
  }

  function refresh() {
    if (!panelEl.classList.contains('hidden')) render();
  }

  const getPackSys = () => (getPackStash ? getPackStash() : directPackStash);
  const getSurvSys = () => (getSurvival ? getSurvival() : directSurvival);
  const getCampSys = () => (getCamp ? getCamp() : null);

  function getNearbyDroppedPacks() {
    const ps = getPackSys();
    if (!ps || !Array.isArray(ps.droppedPacks)) return [];
    return ps.droppedPacks.filter((dp) => Math.hypot(dp.x - state.x, dp.z - state.z) <= 4.0);
  }

  function getNearbyStashes() {
    const campSys = getCampSys();
    if (!campSys || !Array.isArray(campSys.structures)) return [];
    return campSys.structures.filter(
      (s) => s && s.structType === 'stash' && Math.hypot(s.x - state.x, s.z - state.z) <= 4.0
    );
  }

  function getNearbyWorldPickups() {
    if (!world || !Array.isArray(world.pickups)) return [];
    return world.pickups.filter((p) => Math.hypot(p.x - state.x, p.z - state.z) <= 3.8);
  }

  function getNearbyPoiLoot() {
    if (!world || !Array.isArray(world.interactables)) return [];
    return world.interactables.filter(
      (it) => it && it.kind === 'poi_loot' && !it.looted && Math.hypot(it.x - state.x, it.z - state.z) <= 3.8
    );
  }

  function getActiveStatuses() {
    const list = [];
    const temp = typeof state.bodyTemp === 'number' ? state.bodyTemp : 36.6;
    if (temp < 35.6) list.push({ label: `Переохлаждение ${temp.toFixed(1)}°`, cls: 'cold' });
    else if (temp > 37.3) list.push({ label: `Тепло ${temp.toFixed(1)}°`, cls: 'warm' });
    else list.push({ label: `${temp.toFixed(1)}°C`, cls: 'ok' });
    if ((state.bleeding || 0) > 0) list.push({ label: `Кровотечение ${Math.round(state.bleeding)}%`, cls: 'danger' });
    if ((state.injury || 0) > 0) list.push({ label: `Травма ${Math.round(state.injury)}%`, cls: 'warn' });
    if ((state.venomTimer || 0) > 0) list.push({ label: 'Отравление ядом', cls: 'danger' });
    if (getSpoiledScentInfo(state).hasScent) list.push({ label: 'Запах (+45% хищники)', cls: 'warn' });
    if ((state.stats.hunger ?? 100) < 22) list.push({ label: 'Истощение', cls: 'danger' });
    if ((state.stats.thirst ?? 100) < 25) list.push({ label: 'Обезвоживание', cls: 'danger' });
    if ((state.stats.stamina ?? 100) < 20) list.push({ label: 'Усталость', cls: 'warn' });
    if ((state.wetness || 0) > 45) list.push({ label: `Промок ${Math.round(state.wetness)}%`, cls: 'cold' });
    return list;
  }

  function validateSelection(nearbyPacks, nearbyStashes, nearbyPickups, nearbyPois) {
    if (!selected) return;
    if (selected.source === 'tool') {
      const live = state.tools.find((t) => t.uid === selected.uid);
      if (!live) selected = null;
      else selected.tool = live;
    } else if (selected.source === 'res') {
      if ((state.inventory[selected.name] || 0) <= 0) selected = null;
    } else if (selected.source === 'pack_res') {
      const pk = nearbyPacks.find((p) => p.id === selected.packId);
      if (!pk || (pk.storedInventory?.[selected.name] || 0) <= 0) selected = null;
      else selected.pack = pk;
    } else if (selected.source === 'pack_tool') {
      const pk = nearbyPacks.find((p) => p.id === selected.packId);
      const t = pk && pk.storedTools ? pk.storedTools.find((x) => x.uid === selected.uid) : null;
      if (!pk || !t) selected = null;
      else {
        selected.pack = pk;
        selected.tool = t;
      }
    } else if (selected.source === 'stash_res') {
      const st = nearbyStashes.find((s) => s.id === selected.stashId);
      if (!st || (st.stashItems?.[selected.name] || 0) <= 0) selected = null;
      else selected.stash = st;
    } else if (selected.source === 'stash_tool') {
      const st = nearbyStashes.find((s) => s.id === selected.stashId);
      const t = st && st.stashTools ? st.stashTools.find((x) => x.uid === selected.uid) : null;
      if (!st || !t) selected = null;
      else {
        selected.stash = st;
        selected.tool = t;
      }
    } else if (selected.source === 'pickup') {
      if (!nearbyPickups.includes(selected.pickup)) selected = null;
    } else if (selected.source === 'poi') {
      if (!nearbyPois.includes(selected.poi)) selected = null;
    } else if (selected.source === 'cloak') {
      if (!state.hasFurCloak) selected = null;
    }
  }

  function getSelectionId(sel) {
    if (!sel) return '';
    if (sel.source === 'tool') return `tool:${sel.uid}`;
    if (sel.source === 'res') return `res:${sel.name}`;
    if (sel.source === 'pack_res') return `pack_res:${sel.packId}:${sel.name}`;
    if (sel.source === 'pack_tool') return `pack_tool:${sel.packId}:${sel.uid}`;
    if (sel.source === 'stash_res') return `stash_res:${sel.stashId}:${sel.name}`;
    if (sel.source === 'stash_tool') return `stash_tool:${sel.stashId}:${sel.uid}`;
    if (sel.source === 'pickup') return `pickup:${sel.pickup.name}:${sel.pickup.x.toFixed(1)}`;
    if (sel.source === 'poi') return `poi:${sel.poi.name}:${sel.poi.x.toFixed(1)}`;
    if (sel.source === 'cloak') return 'gear:cloak';
    return '';
  }

  function getSelectedGridMeta(layout) {
    if (!selected) return null;
    if (selected.source === 'tool') {
      const id = `tool:${selected.uid}`;
      const placed = layout.itemMap.get(id);
      return {
        id,
        baseSize: getBaseGridSizeForTool(selected.tool),
        rotated: placed ? placed.rotated : pendingRotated,
        inGrid: !!placed,
        movableToGrid: true,
        canEquipTool: selected.tool,
      };
    }
    if (selected.source === 'res') {
      const id = `res:${selected.name}`;
      const placed = layout.itemMap.get(id);
      return {
        id,
        baseSize: getBaseGridSizeForResource(selected.name),
        rotated: placed ? placed.rotated : pendingRotated,
        inGrid: !!placed,
        movableToGrid: true,
        canEquipRes: selected.name,
      };
    }
    if (selected.source === 'stash_res' || selected.source === 'pack_res') {
      return {
        id: `res:${selected.name}`,
        baseSize: getBaseGridSizeForResource(selected.name),
        rotated: pendingRotated,
        inGrid: false,
        movableToGrid: true,
        fromExternal: selected.source,
      };
    }
    if (selected.source === 'stash_tool' || selected.source === 'pack_tool') {
      return {
        id: `tool:${selected.uid}`,
        baseSize: getBaseGridSizeForTool(selected.tool),
        rotated: pendingRotated,
        inGrid: false,
        movableToGrid: true,
        fromExternal: selected.source,
      };
    }
    return null;
  }

  function isToolCompatibleWithEquipSlot(tool, slotKind) {
    if (!tool) return false;
    if (slotKind === 'handL' || slotKind === 'handR') return true;
    if (slotKind === 'belt') return state.hasBelt && BELT_TOOLS.has(tool.toolType);
    if (slotKind === 'shoulder') {
      return (
        state.hasSling &&
        tool.toolType !== 'filter' &&
        tool.toolType !== 'vessel' &&
        tool.toolType !== 'torch' &&
        tool.toolType !== 'bow'
      );
    }
    if (slotKind === 'bow_back') return tool.toolType === 'bow';
    return false;
  }

  function moveToolToEquipSlot(tool, slotKind) {
    if (!tool) return false;
    if (slotKind === 'handR') {
      equipToolToHand(tool, 'R');
      clearSelection();
      return true;
    }
    if (slotKind === 'handL') {
      equipToolToHand(tool, 'L');
      clearSelection();
      return true;
    }
    if (slotKind === 'belt') {
      if (!state.hasBelt) {
        showToast('Сначала скрафти пояс с петлями');
        return false;
      }
      if (!BELT_TOOLS.has(tool.toolType)) {
        showToast('Этот предмет нельзя повесить на пояс');
        return false;
      }
      if (tool.slot !== 'belt' && getToolsInSlot('belt').length >= 2) {
        showToast('На поясе уже 2 предмета');
        return false;
      }
      if (tool.toolType === 'torch' && tool.lit && extinguishTorch) extinguishTorch(tool, true);
      tool.slot = 'belt';
      delete state.gridLayout?.[`tool:${tool.uid}`];
      syncPlayerVisuals();
      clearSelection();
      return true;
    }
    if (slotKind === 'shoulder') {
      if (!state.hasSling) {
        showToast('Сначала скрафти лямку на плечо');
        return false;
      }
      if (!isToolCompatibleWithEquipSlot(tool, 'shoulder')) {
        showToast('Этот предмет не подходит для лямки');
        return false;
      }
      if (tool.slot !== 'shoulder' && getToolsInSlot('shoulder').length >= 2) {
        showToast('На лямке уже 2 инструмента');
        return false;
      }
      tool.slot = 'shoulder';
      delete state.gridLayout?.[`tool:${tool.uid}`];
      syncPlayerVisuals();
      clearSelection();
      return true;
    }
    if (slotKind === 'bow_back') {
      if (tool.toolType !== 'bow') {
        showToast('На спину в этот слот крепится только лук');
        return false;
      }
      if (tool.slot !== 'bow_back' && getToolsInSlot('bow_back').length >= 1) {
        showToast('За спиной уже есть лук');
        return false;
      }
      tool.slot = 'bow_back';
      delete state.gridLayout?.[`tool:${tool.uid}`];
      syncPlayerVisuals();
      clearSelection();
      return true;
    }
    return false;
  }

  function depositSelectedToStash(stash, moveAll = false) {
    if (!stash || !selected) return false;
    if (selected.source === 'res') {
      const name = selected.name;
      const avail = state.inventory[name] || 0;
      const free = Math.max(0, STASH_MAX_ITEMS - getStashItemTotal(stash));
      if (free <= 0) {
        showToast('Схрон заполнен');
        return false;
      }
      const qty = moveAll ? Math.min(avail, free) : Math.min(1, avail, free);
      if (qty <= 0) return false;
      if (name === 'Сырая рыба' && consumeOldestRawFish) {
        for (let i = 0; i < qty; i++) consumeOldestRawFish();
      } else {
        state.inventory[name] = Math.max(0, avail - qty);
      }
      stash.stashItems[name] = (stash.stashItems[name] || 0) + qty;
      clearSelection();
      if (updateInventoryBadge) updateInventoryBadge();
      syncPlayerVisuals();
      showToast(`В схрон: ${name}${qty > 1 ? ` ×${qty}` : ''}`);
      return true;
    }
    if (selected.source === 'tool') {
      const tool = selected.tool;
      if (tool.toolType === 'torch' && tool.lit) {
        showToast('Сначала потуши факел');
        return false;
      }
      if ((stash.stashTools || []).length >= STASH_MAX_TOOLS) {
        showToast('В схроне нет места для инструментов');
        return false;
      }
      state.tools = state.tools.filter((t) => t.uid !== tool.uid);
      delete state.gridLayout?.[`tool:${tool.uid}`];
      stash.stashTools.push({ ...tool, slot: 'stash' });
      clearSelection();
      if (updateInventoryBadge) updateInventoryBadge();
      syncPlayerVisuals();
      showToast(`Убрано в схрон: ${tool.name}`);
      return true;
    }
    return false;
  }

  function withdrawStashItemToCell(stash, targetContId = null, tx = 0, ty = 0, moveAll = false) {
    if (!stash || !selected) return false;
    if (selected.source === 'stash_res') {
      const name = selected.name;
      const avail = stash.stashItems?.[name] || 0;
      const freeCap = Math.max(0, getResourceCapacity() - getTotalResources());
      if (freeCap <= 0) {
        showToast('В карманах и рюкзаке нет места');
        return false;
      }
      const qty = moveAll ? Math.min(avail, freeCap) : Math.min(1, avail, freeCap);
      if (qty <= 0) return false;
      const hadAlready = (state.inventory[name] || 0) > 0;
      if (targetContId && !hadAlready) {
        const res = tryMoveItemToGridCell(
          state,
          `res:${name}`,
          getBaseGridSizeForResource(name),
          targetContId,
          tx,
          ty,
          pendingRotated
        );
        if (!res.ok) {
          showToast(res.reason);
          return false;
        }
      }
      stash.stashItems[name] = avail - qty;
      if (stash.stashItems[name] <= 0) delete stash.stashItems[name];
      if (addItem) addItem(name, qty);
      else {
        state.inventory[name] = (state.inventory[name] || 0) + qty;
        if (updateInventoryBadge) updateInventoryBadge();
        syncPlayerVisuals();
      }
      clearSelection();
      showToast(`Забрано из схрона: ${name}${qty > 1 ? ` ×${qty}` : ''}`);
      return true;
    }
    if (selected.source === 'stash_tool') {
      const tool = selected.tool;
      const idx = (stash.stashTools || []).findIndex((t) => t.uid === tool.uid);
      if (idx === -1) return false;
      if (targetContId) {
        const fit = tryMoveItemToGridCell(
          state,
          `tool:${tool.uid}`,
          getBaseGridSizeForTool(tool),
          targetContId,
          tx,
          ty,
          pendingRotated
        );
        if (!fit.ok) {
          showToast(fit.reason);
          return false;
        }
        stash.stashTools.splice(idx, 1);
        const restored = { ...tool, slot: 'pack' };
        state.tools.push(restored);
        clearSelection();
        if (updateInventoryBadge) updateInventoryBadge();
        syncPlayerVisuals();
        showToast(`Забрано из схрона: ${restored.name}`);
        return true;
      }
      if (placeToolIntoBestSlot) {
        const ok = placeToolIntoBestSlot({ ...tool }, false);
        if (ok) {
          stash.stashTools.splice(idx, 1);
          clearSelection();
          return true;
        }
      } else {
        stash.stashTools.splice(idx, 1);
        state.tools.push({ ...tool, slot: 'pack' });
        clearSelection();
        if (updateInventoryBadge) updateInventoryBadge();
        syncPlayerVisuals();
        return true;
      }
    }
    return false;
  }

  function handleCellTap(containerId, tx, ty) {
    if (!selected) return;
    const layout = syncGridLayout(state);

    // Если клетка занята ДРУГИМ предметом — просто переключаем выделение на него
    const targetCont = layout.containers.find((c) => c.id === containerId);
    const selId = getSelectionId(selected);
    if (targetCont && targetCont.occ[ty] && targetCont.occ[ty][tx]) {
      const occId = targetCont.occ[ty][tx];
      if (occId !== selId) {
        const occItem = layout.itemMap.get(occId);
        if (occItem) {
          pendingRotated = occItem.rotated;
          selected =
            occItem.kind === 'tool'
              ? { source: 'tool', uid: occItem.uid, tool: occItem.tool }
              : { source: 'res', name: occItem.name };
          render();
          return;
        }
      }
    }

    if (selected.source === 'res') {
      const id = `res:${selected.name}`;
      const placed = layout.itemMap.get(id);
      const res = tryMoveItemToGridCell(
        state,
        id,
        getBaseGridSizeForResource(selected.name),
        containerId,
        tx,
        ty,
        placed ? placed.rotated : pendingRotated
      );
      if (!res.ok) showToast(res.reason);
      else clearSelection();
      render();
      return;
    }

    if (selected.source === 'tool') {
      const tool = selected.tool;
      const id = `tool:${tool.uid}`;
      const placed = layout.itemMap.get(id);
      const res = tryMoveItemToGridCell(
        state,
        id,
        getBaseGridSizeForTool(tool),
        containerId,
        tx,
        ty,
        placed ? placed.rotated : pendingRotated
      );
      if (!res.ok) {
        showToast(res.reason);
        return;
      }
      if (tool.slot !== 'pack') {
        if (tool.toolType === 'torch' && tool.lit && extinguishTorch) extinguishTorch(tool, true);
        tool.slot = 'pack';
        syncPlayerVisuals();
      }
      clearSelection();
      render();
      return;
    }

    if (selected.source === 'stash_res' || selected.source === 'stash_tool') {
      withdrawStashItemToCell(selected.stash, containerId, tx, ty, false);
      render();
      return;
    }

    if (selected.source === 'pack_res') {
      const packStash = getPackSys();
      if (packStash && typeof packStash.takeResourceFromPack === 'function') {
        const hadAlready = (state.inventory[selected.name] || 0) > 0;
        if (!hadAlready) {
          const fit = tryMoveItemToGridCell(
            state,
            `res:${selected.name}`,
            getBaseGridSizeForResource(selected.name),
            containerId,
            tx,
            ty,
            pendingRotated
          );
          if (!fit.ok) {
            showToast(fit.reason);
            return;
          }
        }
        packStash.takeResourceFromPack(selected.pack, selected.name);
        clearSelection();
        render();
      }
      return;
    }

    if (selected.source === 'pack_tool') {
      const tool = selected.tool;
      const pack = selected.pack;
      const fit = tryMoveItemToGridCell(
        state,
        `tool:${tool.uid}`,
        getBaseGridSizeForTool(tool),
        containerId,
        tx,
        ty,
        pendingRotated
      );
      if (!fit.ok) {
        showToast(fit.reason);
        return;
      }
      pack.storedTools = (pack.storedTools || []).filter((t) => t.uid !== tool.uid);
      tool.slot = 'pack';
      state.tools.push(tool);
      clearSelection();
      if (updateInventoryBadge) updateInventoryBadge();
      syncPlayerVisuals();
      showToast(`Достато из рюкзака: ${tool.name}`);
      render();
    }
  }

  function buildActionsForSelection(layout, nearbyStashes) {
    const packStash = getPackSys();
    const nearStash = nearbyStashes[0] || null;
    if (!selected) {
      return {
        title: 'Выбери предмет',
        meta: 'Тапни по предмету, затем тапни по свободной клетке или слоту (Пояс / Лямка / Спина)',
        actions: [],
      };
    }

    const acts = [];
    const add = (label, fn, style = 'default') => acts.push({ label, fn, style });

    if (selected.source === 'cloak') {
      return {
        title: 'Меховая накидка',
        meta: 'Надета · Защита от холода и дождя · +4×2 кармана в правой колонке',
        actions: [],
      };
    }

    if (selected.source === 'tool') {
      const tool = selected.tool;
      const baseSize = getBaseGridSizeForTool(tool);
      const placed = layout.itemMap.get(`tool:${tool.uid}`);
      const slotNames = {
        handL: 'Лев. рука',
        handR: 'Пр. рука',
        belt: 'Пояс',
        shoulder: 'Лямка',
        bow_back: 'За спиной',
        pack: placed ? (placed.container === 'pockets' ? 'Карманы' : placed.container === 'cloak' ? 'Накидка' : 'Рюкзак') : 'Рюкзак',
      };
      const curW = placed ? placed.w : baseSize.w;
      const curH = placed ? placed.h : baseSize.h;
      let meta = `${slotNames[tool.slot] || tool.slot} · ${curW}×${curH} · Кач. ${tool.quality}% · Прочн. ${tool.durability}/${tool.maxDurability}`;
      if (tool.toolType === 'vessel') {
        meta +=
          tool.waterAmount > 0
            ? ` · ${tool.waterType === 'clean' ? 'Чистая' : 'Сырая'} ${tool.waterAmount}/${tool.maxWater}`
            : ' · Пустой';
      }
      if (tool.toolType === 'spear' && (tool.poisonCharges || 0) > 0) {
        meta += ` · Яд ☠${tool.poisonCharges}`;
      }

      if (baseSize.w !== baseSize.h) {
        add('Повернуть 90°', () => {
          if (placed) {
            const r = tryRotateGridItem(state, `tool:${tool.uid}`);
            if (!r.ok) showToast(r.reason);
          } else {
            pendingRotated = !pendingRotated;
            showToast(`Ориентация при укладке: ${pendingRotated ? `${baseSize.h}×${baseSize.w}` : `${baseSize.w}×${baseSize.h}`}`);
          }
        });
      }

      if (tool.toolType === 'vessel' && tool.waterAmount > 0) {
        add('Выпить', () => drinkFromVessel(tool), 'primary');
      }
      if (tool.toolType === 'torch' && (tool.slot === 'handL' || tool.slot === 'handR')) {
        add(tool.lit ? 'Потушить' : 'Зажечь', () => toggleTorch(tool), 'primary');
      }
      if (tool.slot !== 'handR') {
        add('В пр. руку', () => {
          equipToolToHand(tool, 'R');
          clearSelection();
        }, 'primary');
      }
      if (tool.slot !== 'handL') {
        add('В лев. руку', () => {
          equipToolToHand(tool, 'L');
          clearSelection();
        });
      }
      if (tool.slot !== 'pack') {
        add('В сетку', () => {
          if (tool.toolType === 'torch' && tool.lit && extinguishTorch) extinguishTorch(tool, true);
          tool.slot = 'pack';
          syncGridLayout(state);
          syncPlayerVisuals();
          clearSelection();
        });
      }
      if (tool.toolType === 'bow' && tool.slot !== 'bow_back') {
        add('На спину', () => moveToolToEquipSlot(tool, 'bow_back'));
      }
      if (BELT_TOOLS.has(tool.toolType) && state.hasBelt && tool.slot !== 'belt') {
        add('На пояс', () => moveToolToEquipSlot(tool, 'belt'));
      }
      if (isToolCompatibleWithEquipSlot(tool, 'shoulder') && tool.slot !== 'shoulder') {
        add('На лямку', () => moveToolToEquipSlot(tool, 'shoulder'));
      }
      if (tool.toolType === 'spear') {
        const bestPoison = ['Змеиный яд', 'Мухомор', 'Волчья ягода'].find((p) => (state.inventory[p] || 0) > 0);
        if (bestPoison) add('Нанести яд', () => coatSpearWithPoison(tool, bestPoison));
      }
      if (getSharpenInfo && sharpenTool) {
        const sh = getSharpenInfo(tool);
        if (sh && sh.supported && sh.needed) {
          add('Точить', () => {
            if (sharpenTool(tool)) {
              close();
              return true;
            }
          });
        }
      }
      if (getUpgradeInfo && upgradeTool) {
        const up = getUpgradeInfo(tool);
        if (up && !up.maxed) {
          add(`Апгрейд +${up.nextLvl}`, () => {
            if (upgradeTool(tool)) {
              close();
              return true;
            }
          });
        }
      }
      if (nearStash) {
        add('В схрон', () => depositSelectedToStash(nearStash, false));
      }
      add(tool.toolType === 'vessel' ? 'Поставить на землю' : 'На землю', () => {
        dropTool(tool);
        clearSelection();
      }, 'danger');
      return { title: tool.name, meta, actions: acts };
    }

    if (selected.source === 'res') {
      const name = selected.name;
      const qty = state.inventory[name] || 0;
      const baseSize = getBaseGridSizeForResource(name);
      const placed = layout.itemMap.get(`res:${name}`);
      const eff = EDIBLE_ITEMS[name];
      const heal = HEAL_ITEMS[name];
      const crumbleRule = getCrumbleResult(name);
      const contLabel = placed
        ? placed.container === 'pockets'
          ? 'Карманы'
          : placed.container === 'cloak'
            ? 'Накидка'
            : 'Рюкзак'
        : 'Сетка';
      let meta = `${contLabel} · ${placed ? `${placed.w}×${placed.h}` : `${baseSize.w}×${baseSize.h}`} · ×${qty}`;
      if (eff) meta += ` · Еда ${eff.hunger > 0 ? '+' : ''}${eff.hunger}${eff.thirst ? ` · Вода ${eff.thirst > 0 ? '+' : ''}${eff.thirst}` : ''}`;
      if (heal) meta += ` · Лечение +${heal.health || 0} HP`;
      if (name === 'Сырая рыба' && state.rawFish.length > 0) {
        meta += ` · Свеж. ${Math.round(Math.min(...state.rawFish))}%`;
      }
      if (name === 'Сырое мясо' && Array.isArray(state.rawMeat) && state.rawMeat.length > 0) {
        meta += ` · Свеж. ${Math.round(Math.min(...state.rawMeat))}%`;
      }
      if (name === 'Испорченная рыба' || name === 'Испорченное мясо') {
        meta += ' · Запах (+45% хищники · ★ приманка)';
      }

      if (baseSize.w !== baseSize.h) {
        add('Повернуть 90°', () => {
          const r = tryRotateGridItem(state, `res:${name}`);
          if (!r.ok) showToast(r.reason);
        });
      }
      if (crumbleRule) {
        add('Разломать на труху', () => {
          const res = crumbleBarkItem(state.inventory, name);
          if (!res) return;
          if (updateInventoryBadge) updateInventoryBadge();
          syncPlayerVisuals();
          showToast(
            res.downgraded
              ? `Разломано: ${res.downgraded} ×1 + Труха ×${res.tinderQty}`
              : `Разломано на растопку: Труха ×${res.tinderQty}`
          );
          if ((state.inventory[name] || 0) <= 0) clearSelection();
        });
      }
      if (heal && applyTreatment) add('Применить', () => applyTreatment(name), 'primary');
      if (eff) add('Съесть', () => eatItem(name), 'primary');
      if (name === 'Сложенный шалаш') {
        add('Развернуть', () => {
          close();
          deployPackedShelter();
          return true;
        }, 'primary');
      }
      const inR = state.handItem.R === name;
      const inL = state.handItem.L === name;
      if (!inR) {
        add('В пр. руку', () => {
          if (state.tools.some((t) => t.slot === 'handR')) return showToast('Правая рука занята инструментом');
          if (state.handItem.L === name && qty <= 1) state.handItem.L = null;
          state.handItem.R = name;
          syncPlayerVisuals();
          clearSelection();
        });
      } else {
        add('Убрать из пр.', () => {
          state.handItem.R = null;
          syncPlayerVisuals();
          clearSelection();
        });
      }
      if (!inL) {
        add('В лев. руку', () => {
          if (state.tools.some((t) => t.slot === 'handL')) return showToast('Левая рука занята инструментом');
          if (state.handItem.R === name && qty <= 1) state.handItem.R = null;
          state.handItem.L = name;
          syncPlayerVisuals();
          clearSelection();
        });
      } else {
        add('Убрать из лев.', () => {
          state.handItem.L = null;
          syncPlayerVisuals();
          clearSelection();
        });
      }
      if (nearStash) {
        add('В схрон (1)', () => depositSelectedToStash(nearStash, false));
        if (qty > 1) add('В схрон (Всё)', () => depositSelectedToStash(nearStash, true), 'primary');
      }
      add('На землю', () => {
        dropResource(name);
        clearSelection();
      }, 'danger');
      return { title: name, meta, actions: acts };
    }

    if (selected.source === 'pack_res') {
      const { pack, name } = selected;
      const qty = pack.storedInventory?.[name] || 0;
      const eff = EDIBLE_ITEMS[name];
      let meta = `Сброшенный рюкзак · ×${qty}${eff ? ' · Можно съесть даже при истощении' : ''}`;
      if (eff && packStash && typeof packStash.eatFromPack === 'function') {
        add('Съесть', () => packStash.eatFromPack(pack, name), 'primary');
      }
      if (packStash && typeof packStash.takeResourceFromPack === 'function') {
        add('Взять 1 шт', () => {
          packStash.takeResourceFromPack(pack, name);
          clearSelection();
        });
      }
      if (qty > 1 && packStash && typeof packStash.takeAllResourceFromPack === 'function') {
        add('Взять всё', () => {
          packStash.takeAllResourceFromPack(pack, name);
          clearSelection();
        }, 'primary');
      }
      return { title: name, meta, actions: acts };
    }

    if (selected.source === 'pack_tool') {
      const { pack, tool } = selected;
      let meta = `Сброшенный рюкзак · Кач. ${tool.quality}%`;
      if (tool.toolType === 'vessel' && (tool.waterAmount || 0) > 0) {
        meta += ` · Вода ${tool.waterAmount}/${tool.maxWater}`;
        add('Выпить', () => drinkFromVessel(tool), 'primary');
      }
      if (packStash && typeof packStash.takeToolFromPack === 'function') {
        add('Забрать себе', () => {
          packStash.takeToolFromPack(pack, tool);
          clearSelection();
        });
      }
      return { title: tool.name, meta, actions: acts };
    }

    if (selected.source === 'stash_res') {
      const { stash, name } = selected;
      const qty = stash.stashItems?.[name] || 0;
      add('Взять 1 шт', () => withdrawStashItemToCell(stash, null, 0, 0, false));
      if (qty > 1) {
        add('Взять всё', () => withdrawStashItemToCell(stash, null, 0, 0, true), 'primary');
      }
      return { title: name, meta: `Подземный схрон · ×${qty} · Тапни свободную клетку справа, чтобы перенести`, actions: acts };
    }

    if (selected.source === 'stash_tool') {
      const { stash, tool } = selected;
      add('Забрать себе', () => withdrawStashItemToCell(stash, null, 0, 0, false), 'primary');
      return { title: tool.name, meta: `Подземный схрон · Кач. ${tool.quality}% · Тапни клетку справа`, actions: acts };
    }

    if (selected.source === 'pickup') {
      const p = selected.pickup;
      add('Подобрать', () => {
        if (interactWithPickup) interactWithPickup(p);
        clearSelection();
      }, 'primary');
      return { title: p.name, meta: `На земле рядом${p.qty > 1 ? ` · ×${p.qty}` : ''}`, actions: acts };
    }

    if (selected.source === 'poi') {
      const poi = selected.poi;
      add('Обыскать', () => {
        close();
        if (interactWithPoiLoot) interactWithPoiLoot(poi);
        return true;
      }, 'primary');
      return { title: poi.name || 'Тайник', meta: 'Объект поблизости', actions: acts };
    }

    return { title: 'Выбери предмет', meta: '', actions: [] };
  }

  function passesFilter(item) {
    if (bagFilter === 'all') return true;
    if (item.kind === 'tool') {
      const t = item.tool;
      const isCombat = ['axe', 'knife', 'spear', 'bow', 'torch'].includes(t.toolType);
      const isFood = t.toolType === 'vessel' || t.toolType === 'filter';
      if (bagFilter === 'food') return isFood;
      if (bagFilter === 'combat') return isCombat;
      return false;
    }
    const name = item.name;
    if (bagFilter === 'food') return FOOD_KEYS.has(name);
    if (bagFilter === 'combat') return COMBAT_MED_KEYS.has(name);
    if (bagFilter === 'res') return !FOOD_KEYS.has(name) && !COMBAT_MED_KEYS.has(name);
    return true;
  }

  function buildItemTileEl(item, selId, isDimmed, onSelect) {
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `dayz-item ${item.id === selId ? 'selected' : ''} ${isDimmed ? 'dimmed' : ''}`;
    tile.dataset.w = String(item.w);
    tile.dataset.h = String(item.h);
    tile.style.gridColumn = `${item.x + 1} / span ${item.w}`;
    tile.style.gridRow = `${item.y + 1} / span ${item.h}`;

    const isTool = item.kind === 'tool';
    const iconSvg = isTool ? getToolIconSvg(item.tool) : getResourceIconSvg(item.name);
    const label = shortItemName(isTool ? item.tool.name : item.name);
    let badge = '';
    let durHtml = '';
    if (isTool) {
      const t = item.tool;
      if (t.toolType === 'vessel') badge = `${t.waterAmount || 0}/${t.maxWater}`;
      else if (t.toolType === 'spear' && (t.poisonCharges || 0) > 0) badge = `☠${t.poisonCharges}`;
      const durPct = Math.round(((t.durability || 0) / Math.max(1, t.maxDurability || 1)) * 100);
      durHtml = `<span class="dayz-dur"><i style="width:${durPct}%"></i></span>`;
    } else if (item.qty > 1) {
      badge = `×${item.qty}`;
    }

    const sizeTag = item.w > 1 || item.h > 1 ? `<span class="dayz-dim-tag">${item.w}×${item.h}</span>` : '';
    const rotClass = item.rotated ? 'is-rot' : '';

    tile.innerHTML = `
      ${sizeTag}
      ${badge ? `<span class="dayz-badge">${badge}</span>` : ''}
      <span class="dayz-ico ${rotClass}">${iconSvg}</span>
      <span class="dayz-name">${label}</span>
      ${durHtml}
    `;
    tile.onclick = (e) => {
      e.stopPropagation();
      onSelect();
    };
    return tile;
  }

  function render() {
    const prevScrolls = Array.from(panelEl.querySelectorAll('.tac-col-body')).map((el) => el.scrollTop);
    const packStash = getPackSys();
    const survival = getSurvSys();
    const nearbyPacks = getNearbyDroppedPacks();
    const nearbyStashes = getNearbyStashes();
    const nearbyPickups = getNearbyWorldPickups();
    const nearbyPois = getNearbyPoiLoot();

    const layout = syncGridLayout(state);
    validateSelection(nearbyPacks, nearbyStashes, nearbyPickups, nearbyPois);

    const totalRes = getTotalResources();
    const cap = getResourceCapacity();
    const toolL = state.tools.find((t) => t.slot === 'handL');
    const toolR = state.tools.find((t) => t.slot === 'handR');
    const beltTools = getToolsInSlot('belt');
    const slingTools = getToolsInSlot('shoulder');
    const backBows = getToolsInSlot('bow_back');
    const hasAnyPack = !!(state.hasBackpack || state.hasBigBackpack || state.hasFrontPack);
    const selId = getSelectionId(selected);
    const selGridMeta = getSelectedGridMeta(layout);

    const packTitle = state.hasBigBackpack
      ? 'Походный рюкзак'
      : state.hasBackpack
        ? 'Плетёный рюкзак'
        : state.hasFrontPack
          ? 'Нагрудная сумка'
          : 'Только карманы';

    const actionBar = buildActionsForSelection(layout, nearbyStashes);
    const statuses = getActiveStatuses();

    const selectedTool = selected && selected.source === 'tool' ? selected.tool : null;
    const canDropBelt = selectedTool && isToolCompatibleWithEquipSlot(selectedTool, 'belt') && selectedTool.slot !== 'belt';
    const canDropSling = selectedTool && isToolCompatibleWithEquipSlot(selectedTool, 'shoulder') && selectedTool.slot !== 'shoulder';
    const canDropBack = selectedTool && isToolCompatibleWithEquipSlot(selectedTool, 'bow_back') && selectedTool.slot !== 'bow_back';
    const canDropHand =
      (selectedTool && selectedTool.slot !== 'handL' && selectedTool.slot !== 'handR') ||
      (selected && selected.source === 'res');

    const renderEquipSlotHtml = (slotKind, idx, tool, unlocked, lockedText, emptyLabel, canDrop) => {
      if (!unlocked) {
        return `<div class="tac-eq-slot locked"><span class="tac-eq-tag">${emptyLabel}</span><span class="tac-eq-empty">${lockedText}</span></div>`;
      }
      if (tool) {
        const isSel = selId === `tool:${tool.uid}`;
        const durPct = Math.round(((tool.durability || 0) / Math.max(1, tool.maxDurability || 1)) * 100);
        return `
          <button type="button" class="tac-eq-slot filled ${isSel ? 'selected' : ''}" data-eq-slot="${slotKind}" data-eq-idx="${idx}" data-tool-uid="${tool.uid}">
            <span class="tac-eq-tag">${emptyLabel}</span>
            <span class="tac-eq-ico">${getToolIconSvg(tool)}</span>
            <span class="tac-eq-name">${shortItemName(tool.name)}</span>
            <span class="dayz-dur"><i style="width:${durPct}%"></i></span>
          </button>
        `;
      }
      return `
        <button type="button" class="tac-eq-slot empty ${canDrop ? 'drop-ready' : ''}" data-eq-slot="${slotKind}" data-eq-idx="${idx}">
          <span class="tac-eq-tag">${emptyLabel}</span>
          <span class="tac-eq-empty">${canDrop ? '+ Положить' : 'Пусто'}</span>
        </button>
      `;
    };

    panelEl.innerHTML = `
      <div class="tac-inv-shell">
        <div class="tac-inv-header">
          <div class="tac-inv-brand">
            <span class="tac-title">ИНВЕНТАРЬ</span>
            <span class="tac-sub">${packTitle} · Вещи: ${totalRes}/${cap} · Снаряжение: ${state.tools.length}</span>
          </div>
          <div class="tac-header-actions">
            ${hasAnyPack && packStash ? `<button type="button" id="tac-drop-pack" class="tac-mini-btn">СНЯТЬ РЮКЗАК</button>` : ''}
            <button type="button" id="tac-inv-close" class="tac-close-btn" title="Закрыть">✕</button>
          </div>
        </div>

        <div class="tac-inv-cols">
          <!-- ЛЕВАЯ КОЛОНКА: ОКРЕСТНОСТИ, СБРОШЕННЫЙ РЮКЗАК, СХРОН -->
          <section class="tac-col tac-col-vicinity">
            <div class="tac-col-head">
              <span>ОКРЕСТНОСТИ</span>
              <span class="tac-col-count">${nearbyPacks.length + nearbyStashes.length + nearbyPickups.length + nearbyPois.length}</span>
            </div>
            <div class="tac-col-body" id="tac-vicinity-body"></div>
          </section>

          <!-- ЦЕНТРАЛЬНАЯ КОЛОНКА: РУКИ, КЛИКАБЕЛЬНЫЕ СЛОТЫ ЭКИПИРОВКИ И СТАТУСЫ -->
          <section class="tac-col tac-col-center">
            <div class="tac-col-head">
              <span>ЭКИПИРОВКА И РУКИ</span>
              <span class="tac-col-count">HP ${Math.round(state.stats.health ?? 100)}%</span>
            </div>
            <div class="tac-col-body">
              <div class="tac-hands-grid">
                <button type="button" class="tac-hand-card ${selId === (toolL ? `tool:${toolL.uid}` : state.handItem.L ? `res:${state.handItem.L}` : '__none') ? 'selected' : ''} ${!toolL && !state.handItem.L && canDropHand ? 'drop-ready' : ''}" data-hand="L">
                  <span class="tac-slot-tag">ЛЕВАЯ РУКА</span>
                  <span class="tac-hand-ico">${toolL ? getToolIconSvg(toolL) : state.handItem.L ? getResourceIconSvg(state.handItem.L) : '—'}</span>
                  <span class="tac-hand-name">${toolL ? shortItemName(toolL.name) : state.handItem.L ? shortItemName(state.handItem.L) : 'Пусто'}</span>
                </button>
                <button type="button" class="tac-hand-card ${selId === (toolR ? `tool:${toolR.uid}` : state.handItem.R ? `res:${state.handItem.R}` : '__none') ? 'selected' : ''} ${!toolR && !state.handItem.R && canDropHand ? 'drop-ready' : ''}" data-hand="R">
                  <span class="tac-slot-tag">ПРАВАЯ РУКА</span>
                  <span class="tac-hand-ico">${toolR ? getToolIconSvg(toolR) : state.handItem.R ? getResourceIconSvg(state.handItem.R) : '—'}</span>
                  <span class="tac-hand-name">${toolR ? shortItemName(toolR.name) : state.handItem.R ? shortItemName(state.handItem.R) : 'Пусто'}</span>
                </button>
              </div>

              <div class="tac-equip-grid">
                ${renderEquipSlotHtml('belt', 0, beltTools[0], !!state.hasBelt, 'Нужен пояс', 'ПОЯС 1', canDropBelt)}
                ${renderEquipSlotHtml('belt', 1, beltTools[1], !!state.hasBelt, 'Нужен пояс', 'ПОЯС 2', canDropBelt)}
                ${renderEquipSlotHtml('shoulder', 0, slingTools[0], !!state.hasSling, 'Нужна лямка', 'ЛЯМКА 1', canDropSling)}
                ${renderEquipSlotHtml('shoulder', 1, slingTools[1], !!state.hasSling, 'Нужна лямка', 'ЛЯМКА 2', canDropSling)}
                ${renderEquipSlotHtml('bow_back', 0, backBows[0], true, '', 'СПИНА (ЛУК)', canDropBack)}
                <button type="button" class="tac-eq-slot ${state.hasFurCloak ? 'filled' : 'locked'} ${selId === 'gear:cloak' ? 'selected' : ''}" id="tac-cloak-slot">
                  <span class="tac-eq-tag">НАКИДКА</span>
                  ${state.hasFurCloak ? `<span class="tac-eq-ico">${GEAR_ICONS.cloak}</span><span class="tac-eq-name">Мех (+4×2)</span>` : `<span class="tac-eq-empty">Не надета</span>`}
                </button>
              </div>

              <div class="tac-status-section">
                <div class="tac-mini-label">СТАТУСЫ ВЫЖИВШЕГО</div>
                <div class="tac-status-chips">
                  ${statuses.map((st) => `<span class="tac-status-chip ${st.cls}">${st.label}</span>`).join('')}
                </div>
                ${(state.bleeding > 0 || state.injury > 0) && survival ? `<button type="button" id="tac-open-med" class="tac-mini-btn danger-outline">ОСМОТРЕТЬ РАНЫ</button>` : ''}
              </div>
            </div>
          </section>

          <!-- ПРАВАЯ КОЛОНКА: КОНТЕЙНЕРЫ DAYZ (КАРМАНЫ / НАКИДКА / РЮКЗАК) -->
          <section class="tac-col tac-col-bag">
            <div class="tac-col-head">
              <span>КОНТЕЙНЕРЫ</span>
              <span class="tac-col-count">${totalRes}/${cap}</span>
            </div>
            <div class="tac-filter-bar">
              <button type="button" class="tac-tab ${bagFilter === 'all' ? 'active' : ''}" data-filter="all">Всё</button>
              <button type="button" class="tac-tab ${bagFilter === 'food' ? 'active' : ''}" data-filter="food">Еда</button>
              <button type="button" class="tac-tab ${bagFilter === 'combat' ? 'active' : ''}" data-filter="combat">Снаряж.</button>
              <button type="button" class="tac-tab ${bagFilter === 'res' ? 'active' : ''}" data-filter="res">Сырьё</button>
            </div>
            <div class="tac-col-body" id="tac-containers-body"></div>
          </section>
        </div>

        <!-- НИЖНЯЯ ПАНЕЛЬ БЫСТРЫХ ДЕЙСТВИЙ -->
        <div class="tac-action-bar">
          <div class="tac-action-info">
            <div class="tac-action-title">${actionBar.title}</div>
            <div class="tac-action-meta">${actionBar.meta}</div>
          </div>
          <div class="tac-action-btns" id="tac-action-btns"></div>
        </div>
      </div>
    `;

    // === 1. ЛЕВАЯ КОЛОНКА: СБРОШЕННЫЙ РЮКЗАК, СХРОН, ЛУТ НА ЗЕМЛЕ ===
    const vicBody = panelEl.querySelector('#tac-vicinity-body');
    let hasVicinity = false;

    for (const dp of nearbyPacks) {
      hasVicinity = true;
      const box = document.createElement('div');
      box.className = 'tac-dpack-block';
      const extItems = [];
      for (const t of dp.storedTools || []) {
        extItems.push({
          id: `pack_tool:${dp.id}:${t.uid}`,
          kind: 'tool',
          uid: t.uid,
          tool: t,
          baseSize: getBaseGridSizeForTool(t),
        });
      }
      for (const [name, qty] of Object.entries(dp.storedInventory || {})) {
        if (!qty || qty <= 0) continue;
        extItems.push({
          id: `pack_res:${dp.id}:${name}`,
          kind: 'res',
          name,
          qty,
          baseSize: getBaseGridSizeForResource(name),
        });
      }
      const dpCols = dp.hasBigBackpack || dp.hasBackpack ? 6 : 5;
      const dpBaseRows = dp.hasBigBackpack ? 4 : 3;
      const dpGrid = buildExternalContainerGrid(dpCols, dpBaseRows, extItems);

      box.innerHTML = `
        <div class="tac-dpack-head">
          <span>${GEAR_ICONS.pack} СБРОШЕННЫЙ РЮКЗАК (${dp.itemCount || extItems.length})</span>
          <button type="button" class="tac-mini-btn accent" data-pickup-pack="${dp.id}">НАДЕТЬ</button>
        </div>
        <div class="tac-dpack-hint">Еда и вода доступны даже при истощении</div>
      `;

      const gridEl = document.createElement('div');
      gridEl.className = 'dayz-grid compact-grid';
      gridEl.style.setProperty('--grid-cols', String(dpGrid.cols));
      gridEl.style.setProperty('--grid-rows', String(dpGrid.rows));
      for (let y = 0; y < dpGrid.rows; y++) {
        for (let x = 0; x < dpGrid.cols; x++) {
          const cell = document.createElement('div');
          cell.className = 'dayz-cell';
          cell.style.gridColumn = String(x + 1);
          cell.style.gridRow = String(y + 1);
          gridEl.appendChild(cell);
        }
      }
      for (const it of dpGrid.items) {
        const tile = buildItemTileEl(it, selId, false, () => {
          if (selId === it.id) {
            clearSelection();
          } else {
            pendingRotated = false;
            selected =
              it.kind === 'tool'
                ? { source: 'pack_tool', packId: dp.id, pack: dp, uid: it.uid, tool: it.tool }
                : { source: 'pack_res', packId: dp.id, pack: dp, name: it.name };
          }
          render();
        });
        gridEl.appendChild(tile);
      }
      box.appendChild(gridEl);
      box.querySelector(`[data-pickup-pack="${dp.id}"]`).onclick = () => {
        if (packStash && packStash.pickupDroppedPack(dp)) {
          clearSelection();
          render();
        }
      };
      vicBody.appendChild(box);
    }

    // Ближайший Схрон (интерактивная DayZ-сетка с прямым переносом тапом!)
    for (const st of nearbyStashes) {
      hasVicinity = true;
      const box = document.createElement('div');
      box.className = 'tac-stash-block';
      const used = getStashItemTotal(st);
      const tCnt = (st.stashTools || []).length;
      const canDepositSelected = selected && (selected.source === 'res' || selected.source === 'tool');

      const stItems = [];
      for (const t of st.stashTools || []) {
        stItems.push({
          id: `stash_tool:${st.id}:${t.uid}`,
          kind: 'tool',
          uid: t.uid,
          tool: t,
          baseSize: getBaseGridSizeForTool(t),
        });
      }
      for (const [name, qty] of Object.entries(st.stashItems || {})) {
        if (!qty || qty <= 0) continue;
        stItems.push({
          id: `stash_res:${st.id}:${name}`,
          kind: 'res',
          name,
          qty,
          baseSize: getBaseGridSizeForResource(name),
        });
      }
      const stGrid = buildExternalContainerGrid(5, 3, stItems);

      box.innerHTML = `
        <div class="tac-dpack-head">
          <span>ПОДЗЕМНЫЙ СХРОН</span>
          <span class="tac-col-count">${used}/${STASH_MAX_ITEMS} · ор. ${tCnt}/${STASH_MAX_TOOLS}</span>
        </div>
        ${canDepositSelected ? `<div class="tac-dpack-hint">Тапни по свободной клетке схрона, чтобы положить выбранное</div>` : ''}
      `;

      const gridEl = document.createElement('div');
      gridEl.className = 'dayz-grid compact-grid';
      gridEl.style.setProperty('--grid-cols', String(stGrid.cols));
      gridEl.style.setProperty('--grid-rows', String(stGrid.rows));
      for (let y = 0; y < stGrid.rows; y++) {
        for (let x = 0; x < stGrid.cols; x++) {
          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = `dayz-cell ${canDepositSelected && !stGrid.occ[y][x] ? 'can-drop' : ''}`;
          cell.style.gridColumn = String(x + 1);
          cell.style.gridRow = String(y + 1);
          if (canDepositSelected && !stGrid.occ[y][x]) {
            cell.onclick = () => {
              depositSelectedToStash(st, false);
              render();
            };
          }
          gridEl.appendChild(cell);
        }
      }
      for (const it of stGrid.items) {
        const tile = buildItemTileEl(it, selId, false, () => {
          if (selId === it.id) {
            clearSelection();
          } else {
            pendingRotated = false;
            selected =
              it.kind === 'tool'
                ? { source: 'stash_tool', stashId: st.id, stash: st, uid: it.uid, tool: it.tool }
                : { source: 'stash_res', stashId: st.id, stash: st, name: it.name };
          }
          render();
        });
        gridEl.appendChild(tile);
      }
      box.appendChild(gridEl);
      vicBody.appendChild(box);
    }

    if (nearbyPickups.length || nearbyPois.length) {
      hasVicinity = true;
      const list = document.createElement('div');
      list.className = 'tac-vic-grid';
      for (const p of nearbyPickups) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const pid = `pickup:${p.name}:${p.x.toFixed(1)}`;
        btn.className = `tac-cell ${selId === pid ? 'selected' : ''}`;
        const ico = p.itemType === 'tool' && p.tool ? getToolIconSvg(p.tool) : getResourceIconSvg(p.name);
        btn.innerHTML = `
          <span class="tac-cell-ico">${ico}</span>
          <span class="tac-cell-name">${shortItemName(p.name)}</span>
          ${p.qty > 1 ? `<span class="tac-cell-badge">×${p.qty}</span>` : ''}
        `;
        btn.onclick = () => {
          if (selId === pid) clearSelection();
          else {
            pendingRotated = false;
            selected = { source: 'pickup', pickup: p };
          }
          render();
        };
        list.appendChild(btn);
      }
      for (const poi of nearbyPois) {
        const btn = document.createElement('button');
        btn.type = 'button';
        const pid = `poi:${poi.name}:${poi.x.toFixed(1)}`;
        btn.className = `tac-cell ${selId === pid ? 'selected' : ''}`;
        btn.innerHTML = `
          <span class="tac-cell-ico">${GEAR_ICONS.pack}</span>
          <span class="tac-cell-name">${shortItemName(poi.name || 'Тайник')}</span>
        `;
        btn.onclick = () => {
          if (selId === pid) clearSelection();
          else {
            pendingRotated = false;
            selected = { source: 'poi', poi };
          }
          render();
        };
        list.appendChild(btn);
      }
      vicBody.appendChild(list);
    }

    if (!hasVicinity) {
      vicBody.innerHTML = `<div class="tac-empty-note">Поблизости нет предметов, схрона или сброшенного рюкзака</div>`;
    }

    // === 2. ПРАВАЯ КОЛОНКА: СЕКЦИИ КОНТЕЙНЕРОВ DAYZ ===
    const containersBody = panelEl.querySelector('#tac-containers-body');
    for (const cont of layout.containers) {
      const section = document.createElement('div');
      section.className = 'dayz-container';
      section.dataset.containerId = cont.id;

      const usedCells = cont.items.reduce((acc, it) => acc + it.w * it.h, 0);
      const totalCells = cont.cols * cont.rows;

      const head = document.createElement('div');
      head.className = 'dayz-cont-head';
      head.innerHTML = `
        <span class="dayz-cont-title">${GEAR_ICONS[cont.iconKey] || ''} ${cont.title}</span>
        <span class="dayz-cont-cap">${usedCells}/${totalCells} (${cont.cols}×${cont.rows})</span>
      `;
      section.appendChild(head);

      const gridEl = document.createElement('div');
      gridEl.className = 'dayz-grid';
      gridEl.style.setProperty('--grid-cols', String(cont.cols));
      gridEl.style.setProperty('--grid-rows', String(cont.rows));

      for (let y = 0; y < cont.rows; y++) {
        for (let x = 0; x < cont.cols; x++) {
          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = 'dayz-cell';
          cell.dataset.container = cont.id;
          cell.dataset.x = String(x);
          cell.dataset.y = String(y);
          cell.style.gridColumn = String(x + 1);
          cell.style.gridRow = String(y + 1);

          if (selGridMeta && selGridMeta.movableToGrid) {
            const ignoreId = selGridMeta.inGrid ? selGridMeta.id : null;
            const fits = checkPlacementInContainer(
              cont,
              selGridMeta.baseSize,
              x,
              y,
              selGridMeta.rotated,
              ignoreId
            );
            if (fits) cell.classList.add('can-drop');
            cell.onclick = () => handleCellTap(cont.id, x, y);
          }
          gridEl.appendChild(cell);
        }
      }

      for (const item of cont.items) {
        const dimmed = !passesFilter(item);
        const tile = buildItemTileEl(item, selId, dimmed, () => {
          if (selId === item.id) {
            clearSelection();
          } else {
            pendingRotated = item.rotated;
            selected =
              item.kind === 'tool'
                ? { source: 'tool', uid: item.uid, tool: item.tool }
                : { source: 'res', name: item.name };
          }
          render();
        });
        gridEl.appendChild(tile);
      }

      section.appendChild(gridEl);
      containersBody.appendChild(section);
    }

    if (!hasAnyPack) {
      const note = document.createElement('div');
      note.className = 'tac-pack-absent-note';
      note.textContent = nearbyPacks.length
        ? 'Рюкзак сброшен — его сетка доступна в колонке «Окрестности» слева'
        : 'Рюкзак не надет — доступны только карманы одежды' + (state.hasFurCloak ? ' и накидки' : '');
      containersBody.appendChild(note);
    }

    // === 3. НИЖНЯЯ ПАНЕЛЬ ДЕЙСТВИЙ ===
    const btnsBox = panelEl.querySelector('#tac-action-btns');
    for (const act of actionBar.actions) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `tac-act-btn ${act.style}`;
      b.textContent = act.label;
      b.onclick = () => {
        const shouldStop = act.fn();
        if (!shouldStop) render();
      };
      btnsBox.appendChild(b);
    }

    // === 4. КЛИКИ ПО РУКАМ И СЛОТАМ ЭКИПИРОВКИ В ЦЕНТРЕ ===
    panelEl.querySelectorAll('.tac-hand-card').forEach((card) => {
      card.onclick = () => {
        const side = card.dataset.hand;
        const t = side === 'L' ? toolL : toolR;
        const resName = side === 'L' ? state.handItem.L : state.handItem.R;

        // Если рука ЗАНЯТА предметом — переключаем выделение на этот предмет (или снимаем выделение при повторном тапе)
        if (t) {
          if (selId === `tool:${t.uid}`) clearSelection();
          else {
            pendingRotated = false;
            selected = { source: 'tool', uid: t.uid, tool: t };
          }
          render();
          return;
        }
        if (resName) {
          if (selId === `res:${resName}`) clearSelection();
          else {
            pendingRotated = false;
            selected = { source: 'res', name: resName };
          }
          render();
          return;
        }

        // Если рука ПУСТА и выбран предмет — перемещаем его сюда и сбрасываем выделение
        if (selected && selected.source === 'tool') {
          equipToolToHand(selected.tool, side);
          clearSelection();
          render();
          return;
        }
        if (selected && selected.source === 'res') {
          const qty = state.inventory[selected.name] || 0;
          const other = side === 'L' ? 'R' : 'L';
          if (state.handItem[other] === selected.name && qty <= 1) state.handItem[other] = null;
          state.handItem[side] = selected.name;
          syncPlayerVisuals();
          clearSelection();
          render();
          return;
        }

        showToast(side === 'L' ? 'Левая рука пуста' : 'Правая рука пуста');
      };
    });

    panelEl.querySelectorAll('[data-eq-slot]').forEach((slotEl) => {
      slotEl.onclick = () => {
        const slotKind = slotEl.dataset.eqSlot;
        const uid = slotEl.dataset.toolUid;
        if (uid) {
          if (selId === `tool:${uid}`) {
            clearSelection();
            render();
            return;
          }
          const live = state.tools.find((x) => String(x.uid) === String(uid));
          if (live) {
            pendingRotated = false;
            selected = { source: 'tool', uid: live.uid, tool: live };
            render();
          }
          return;
        }
        if (selected && selected.source === 'tool') {
          if (moveToolToEquipSlot(selected.tool, slotKind)) render();
          return;
        }
        showToast('Сначала выбери подходящий инструмент, чтобы поместить его сюда');
      };
    });

    const cloakBtn = panelEl.querySelector('#tac-cloak-slot');
    if (cloakBtn) {
      cloakBtn.onclick = () => {
        if (!state.hasFurCloak) {
          showToast('Меховая накидка не скрафчена (раздел «Снаряжение»)');
          return;
        }
        if (selId === 'gear:cloak') {
          clearSelection();
          render();
          return;
        }
        pendingRotated = false;
        selected = { source: 'cloak' };
        render();
        const cloakCont = panelEl.querySelector('[data-container-id="cloak"]');
        if (cloakCont && typeof cloakCont.scrollIntoView === 'function') {
          cloakCont.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      };
    }

    // Фильтры сетки
    panelEl.querySelectorAll('.tac-tab').forEach((tab) => {
      tab.onclick = () => {
        bagFilter = tab.dataset.filter;
        render();
      };
    });

    const dropPackBtn = panelEl.querySelector('#tac-drop-pack');
    if (dropPackBtn && packStash) {
      dropPackBtn.onclick = () => {
        packStash.dropBackpack();
        clearSelection();
        render();
      };
    }

    const medBtn = panelEl.querySelector('#tac-open-med');
    if (medBtn && survival) {
      medBtn.onclick = () => {
        close();
        survival.openStatusMenu();
      };
    }

    const closeBtn = panelEl.querySelector('#tac-inv-close');
    if (closeBtn) closeBtn.onclick = close;

    if (prevScrolls.length) {
      const cols = panelEl.querySelectorAll('.tac-col-body');
      cols.forEach((el, idx) => {
        if (typeof prevScrolls[idx] === 'number') el.scrollTop = prevScrolls[idx];
      });
    }
  }

  return {
    open,
    close,
    refresh,
    isOpen: () => !panelEl.classList.contains('hidden'),
  };
}
