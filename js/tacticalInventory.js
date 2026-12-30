/**
 * Тактический 3-колоночный инвентарь в стиле DayZ / Alder County Winter,
 * адаптированный под мобильный горизонтальный тач-экран (85% x 85%, управление тапами):
 *
 * - Левая колонка: Окрестности + Сброшенный на землю рюкзак (еда и вода из него доступны
 *   даже при полном истощении без необходимости поднимать тяжёлый рюкзак).
 * - Центральная колонка: Руки (Л/П), экипировка (рюкзак, пояс, лямка, лук за спиной) и статусы персонажа.
 * - Правая колонка: Крупная сенсорная сетка рюкзака (4–5 ячеек в ряд) с фильтрами.
 * - Нижняя панель: Быстрые контекстные действия по выбранному предмету.
 */

const FOOD_KEYS = new Set([
  'Дикое яблоко', 'Личинка', 'Съедобный корень', 'Жареный корень',
  'Сырая рыба', 'Жареная рыба', 'Вяленая рыба', 'Копчёная рыба',
  'Испорченная рыба', 'Земляника', 'Волчья ягода', 'Белый гриб',
  'Сыроежка', 'Жареный гриб', 'Мухомор', 'Птичье яйцо', 'Жареное яйцо',
  'Змеиное мясо', 'Сырое мясо', 'Жареное мясо', 'Вяленое мясо', 'Копчёное мясо',
]);

const COMBAT_MED_KEYS = new Set([
  'Стрела', 'Отравленная стрела', 'Змеиный яд', 'Мухомор', 'Волчья ягода',
  'Сложенный шалаш', 'Подорожник', 'Тысячелистник', 'Бинт из коры', 'Травяная припарка',
]);

const TOOL_ICONS = {
  axe: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 4l6 6-4 4-6-6z"/><path d="M12 10L4 18l2 2 8-8"/></svg>`,
  knife: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M19 4L9 14l-2 6 6-2 6-14z"/></svg>`,
  spear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20L18 6"/><path d="M15 4l5 1-1 5-4-6z"/></svg>`,
  bow: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M7 4c9 3 9 13 0 16"/><line x1="7" y1="4" x2="7" y2="20"/><line x1="4" y1="12" x2="18" y2="12"/></svg>`,
  rod: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 20L16 5"/><path d="M16 5c2 3 2 7 0 11"/></svg>`,
  torch: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3c2 2.5 3.5 4.2 3.5 6.5a3.5 3.5 0 1 1-7 0C8.5 7.2 10 5.5 12 3z"/><path d="M10 13h4l-1 8h-2z"/></svg>`,
  vessel: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 3h6v3l2 3v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9l2-3z"/></svg>`,
  filter: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="4,5 20,5 14,13 14,20 10,18 10,13"/></svg>`,
};

const CAT_ICONS = {
  food: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 6c3.5 0 6 2.8 6 6.5S15.5 20 12 20s-6-3.8-6-7.5S8.5 6 12 6z"/><path d="M12 6c0-2 1.5-3 3-3"/></svg>`,
  med: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M12 8v8M8 12h8"/></svg>`,
  res: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12,3 20,8 20,16 12,21 4,16 4,8"/></svg>`,
  pack: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 7V5a4 4 0 0 1 8 0v2"/><rect x="5" y="7" width="14" height="14" rx="2"/><path d="M9 12h6"/></svg>`,
};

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
  };
  const m = name.match(/(\s\+\d+)$/);
  const suffix = m ? m[1] : '';
  const base = suffix ? name.slice(0, -suffix.length) : name;
  const s = map[base] || (base.length > 10 ? `${base.slice(0, 9)}…` : base);
  return `${s}${suffix}`;
}

function getResourceIcon(name, HEAL_ITEMS) {
  if (HEAL_ITEMS && HEAL_ITEMS[name]) return CAT_ICONS.med;
  if (FOOD_KEYS.has(name)) return CAT_ICONS.food;
  return CAT_ICONS.res;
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
    BELT_TOOLS,
    PACK_TOOLS,
    EDIBLE_ITEMS,
    HEAL_ITEMS = {},
    getTotalResources,
    getResourceCapacity,
    getToolsInSlot,
    equipToolToHand,
    stowToolFromHand,
    eatItem,
    applyTreatment = null,
    drinkFromVessel,
    launchArrow,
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
  let selected = null; // { source: 'tool'|'res'|'pack_res'|'pack_tool'|'pickup'|'poi', ... }

  panelEl.addEventListener('click', (e) => {
    if (e.target === panelEl) close();
  });

  function close() {
    panelEl.classList.add('hidden');
  }

  function open() {
    panelEl.classList.remove('hidden');
    render();
  }

  function refresh() {
    if (!panelEl.classList.contains('hidden')) render();
  }

  const getPackSys = () => (getPackStash ? getPackStash() : directPackStash);
  const getSurvSys = () => (getSurvival ? getSurvival() : directSurvival);

  function getNearbyDroppedPacks() {
    const ps = getPackSys();
    if (!ps || !Array.isArray(ps.droppedPacks)) return [];
    return ps.droppedPacks.filter((dp) => Math.hypot(dp.x - state.x, dp.z - state.z) <= 4.0);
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
    if (temp < 35.6) {
      list.push({ label: `Переохлаждение ${temp.toFixed(1)}°`, cls: 'cold' });
    } else if (temp > 37.3) {
      list.push({ label: `Тепло ${temp.toFixed(1)}°`, cls: 'warm' });
    } else {
      list.push({ label: `${temp.toFixed(1)}°C`, cls: 'ok' });
    }
    if ((state.bleeding || 0) > 0) list.push({ label: `Кровотечение ${Math.round(state.bleeding)}%`, cls: 'danger' });
    if ((state.injury || 0) > 0) list.push({ label: `Травма ${Math.round(state.injury)}%`, cls: 'warn' });
    if ((state.venomTimer || 0) > 0) list.push({ label: `Отравление ядом`, cls: 'danger' });
    if ((state.stats.hunger ?? 100) < 22) list.push({ label: 'Истощение', cls: 'danger' });
    if ((state.stats.thirst ?? 100) < 25) list.push({ label: 'Обезвоживание', cls: 'danger' });
    if ((state.stats.stamina ?? 100) < 20) list.push({ label: 'Усталость', cls: 'warn' });
    if ((state.wetness || 0) > 45) list.push({ label: `Промок ${Math.round(state.wetness)}%`, cls: 'cold' });
    return list;
  }

  function validateSelection(nearbyPacks, nearbyPickups, nearbyPois) {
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
    } else if (selected.source === 'pickup') {
      const p = nearbyPickups.find((x) => x === selected.pickup);
      if (!p) selected = null;
    } else if (selected.source === 'poi') {
      const poi = nearbyPois.find((x) => x === selected.poi);
      if (!poi) selected = null;
    }
  }

  function getSelectionId(sel) {
    if (!sel) return '';
    if (sel.source === 'tool') return `tool:${sel.uid}`;
    if (sel.source === 'res') return `res:${sel.name}`;
    if (sel.source === 'pack_res') return `pack_res:${sel.packId}:${sel.name}`;
    if (sel.source === 'pack_tool') return `pack_tool:${sel.packId}:${sel.uid}`;
    if (sel.source === 'pickup') return `pickup:${sel.pickup.name}:${sel.pickup.x.toFixed(1)}`;
    if (sel.source === 'poi') return `poi:${sel.poi.name}:${sel.poi.x.toFixed(1)}`;
    return '';
  }

  function buildActionsForSelection() {
    const packStash = getPackSys();
    if (!selected) return { title: 'Выбери предмет', meta: 'Тапни по ячейке рюкзака, рук или окрестностей', actions: [] };

    const acts = [];
    const add = (label, fn, style = 'default') => acts.push({ label, fn, style });

    if (selected.source === 'tool') {
      const tool = selected.tool;
      const slotNames = {
        handL: 'Лев. рука',
        handR: 'Пр. рука',
        belt: 'Пояс',
        shoulder: 'Лямка',
        bow_back: 'За спиной',
        pack: 'В рюкзаке',
      };
      let meta = `${slotNames[tool.slot] || tool.slot} · Кач. ${tool.quality}% · Прочн. ${tool.durability}/${tool.maxDurability}`;
      if (tool.toolType === 'vessel') {
        meta +=
          tool.waterAmount > 0
            ? ` · ${tool.waterType === 'clean' ? 'Чистая' : 'Сырая'} ${tool.waterAmount}/${tool.maxWater}`
            : ' · Пустой';
      }
      if (tool.toolType === 'spear' && (tool.poisonCharges || 0) > 0) {
        meta += ` · Яд ☠${tool.poisonCharges}`;
      }

      if (tool.toolType === 'vessel' && tool.waterAmount > 0) {
        add('Выпить', () => drinkFromVessel(tool), 'primary');
      }
      if (tool.toolType === 'torch' && (tool.slot === 'handL' || tool.slot === 'handR')) {
        add(tool.lit ? 'Потушить' : 'Зажечь', () => toggleTorch(tool), 'primary');
      }
      if (tool.slot !== 'handR') add('В пр. руку', () => equipToolToHand(tool, 'R'), 'primary');
      if (tool.slot !== 'handL') add('В лев. руку', () => equipToolToHand(tool, 'L'));
      if (tool.slot === 'handR' || tool.slot === 'handL') {
        if (
          PACK_TOOLS.has(tool.toolType) &&
          (state.hasBackpack || state.hasBigBackpack || state.hasFrontPack)
        ) {
          add('В рюкзак', () => {
            if (tool.toolType === 'torch' && tool.lit) extinguishTorch(tool, true);
            tool.slot = 'pack';
            syncPlayerVisuals();
          });
        } else if (stowToolFromHand) {
          add('Убрать', () => stowToolFromHand(tool.slot === 'handL' ? 'L' : 'R'));
        }
      }
      if (tool.toolType === 'bow' && tool.slot !== 'bow_back') {
        add('За спину', () => {
          if (getToolsInSlot('bow_back').length >= 1) return showToast('За спиной уже есть лук');
          tool.slot = 'bow_back';
          syncPlayerVisuals();
        });
      }
      if (BELT_TOOLS.has(tool.toolType) && state.hasBelt && tool.slot !== 'belt') {
        add('На пояс', () => {
          if (getToolsInSlot('belt').length >= 2) return showToast('На поясе уже 2 предмета');
          if (tool.toolType === 'torch' && tool.lit) extinguishTorch(tool, true);
          tool.slot = 'belt';
          syncPlayerVisuals();
        });
      }
      if (
        state.hasSling &&
        tool.toolType !== 'filter' &&
        tool.toolType !== 'vessel' &&
        tool.toolType !== 'torch' &&
        tool.toolType !== 'bow' &&
        tool.slot !== 'shoulder'
      ) {
        add('На лямку', () => {
          if (getToolsInSlot('shoulder').length >= 2) return showToast('На лямке уже 2 инструмента');
          tool.slot = 'shoulder';
          syncPlayerVisuals();
        });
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
      add('На землю', () => dropTool(tool), 'danger');
      return { title: tool.name, meta, actions: acts };
    }

    if (selected.source === 'res') {
      const name = selected.name;
      const qty = state.inventory[name] || 0;
      const eff = EDIBLE_ITEMS[name];
      const heal = HEAL_ITEMS[name];
      let meta = `Количество: ×${qty}`;
      if (eff) meta += ` · Еда ${eff.hunger > 0 ? '+' : ''}${eff.hunger}${eff.thirst ? ` · Вода ${eff.thirst > 0 ? '+' : ''}${eff.thirst}` : ''}`;
      if (heal) meta += ` · Лечение +${heal.health || 0} HP`;
      if (name === 'Сырая рыба' && state.rawFish.length > 0) {
        meta += ` · Свеж. ${Math.round(Math.min(...state.rawFish))}%`;
      }

      if (heal && applyTreatment) {
        add('Применить', () => applyTreatment(name), 'primary');
      }
      if (eff) {
        add('Съесть', () => eatItem(name), 'primary');
      }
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
        });
      } else {
        add('Убрать из пр.', () => {
          state.handItem.R = null;
          syncPlayerVisuals();
        });
      }
      if (!inL) {
        add('В лев. руку', () => {
          if (state.tools.some((t) => t.slot === 'handL')) return showToast('Левая рука занята инструментом');
          if (state.handItem.R === name && qty <= 1) state.handItem.R = null;
          state.handItem.L = name;
          syncPlayerVisuals();
        });
      } else {
        add('Убрать из лев.', () => {
          state.handItem.L = null;
          syncPlayerVisuals();
        });
      }
      add('На землю', () => dropResource(name), 'danger');
      return { title: name, meta, actions: acts };
    }

    if (selected.source === 'pack_res') {
      const { pack, name } = selected;
      const qty = pack.storedInventory?.[name] || 0;
      const eff = EDIBLE_ITEMS[name];
      let meta = `В сброшенном рюкзаке · ×${qty}`;
      if (eff) meta += ' · Можно съесть прямо отсюда даже при истощении';

      if (eff && packStash && typeof packStash.eatFromPack === 'function') {
        add('Съесть из рюкзака', () => packStash.eatFromPack(pack, name), 'primary');
      }
      if (packStash && typeof packStash.takeResourceFromPack === 'function') {
        add('Взять 1 шт', () => packStash.takeResourceFromPack(pack, name));
      }
      if (qty > 1 && packStash && typeof packStash.takeAllResourceFromPack === 'function') {
        add('Взять всё', () => packStash.takeAllResourceFromPack(pack, name), 'primary');
      }
      return { title: name, meta, actions: acts };
    }

    if (selected.source === 'pack_tool') {
      const { pack, tool } = selected;
      let meta = `В сброшенном рюкзаке · Кач. ${tool.quality}%`;
      if (tool.toolType === 'vessel') {
        meta +=
          tool.waterAmount > 0
            ? ` · Вода ${tool.waterAmount}/${tool.maxWater} (можно попить при истощении)`
            : ' · Пустой сосуд';
      }
      if (tool.toolType === 'vessel' && (tool.waterAmount || 0) > 0) {
        add('Выпить из рюкзака', () => drinkFromVessel(tool), 'primary');
      }
      if (packStash && typeof packStash.takeToolFromPack === 'function') {
        add('Взять себе', () => packStash.takeToolFromPack(pack, tool));
      }
      return { title: tool.name, meta, actions: acts };
    }

    if (selected.source === 'pickup') {
      const p = selected.pickup;
      add('Подобрать', () => {
        if (interactWithPickup) interactWithPickup(p);
      }, 'primary');
      return {
        title: p.name,
        meta: `На земле рядом${p.qty > 1 ? ` · ×${p.qty}` : ''}`,
        actions: acts,
      };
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

  function render() {
    const prevScrolls = Array.from(panelEl.querySelectorAll('.tac-col-body')).map((el) => el.scrollTop);
    const packStash = getPackSys();
    const survival = getSurvSys();
    const nearbyPacks = getNearbyDroppedPacks();
    const nearbyPickups = getNearbyWorldPickups();
    const nearbyPois = getNearbyPoiLoot();
    validateSelection(nearbyPacks, nearbyPickups, nearbyPois);

    const totalRes = getTotalResources();
    const cap = getResourceCapacity();
    const toolL = state.tools.find((t) => t.slot === 'handL');
    const toolR = state.tools.find((t) => t.slot === 'handR');
    const beltTools = getToolsInSlot('belt');
    const slingTools = getToolsInSlot('shoulder');
    const backBows = getToolsInSlot('bow_back');
    const packTools = getToolsInSlot('pack');
    const hasAnyPack = !!(state.hasBackpack || state.hasBigBackpack || state.hasFrontPack);
    const selId = getSelectionId(selected);

    const packTitle = state.hasBigBackpack
      ? 'Походный рюкзак'
      : state.hasBackpack
        ? 'Плетёный рюкзак'
        : state.hasFrontPack
          ? 'Нагрудная сумка'
          : 'Без рюкзака';

    // Собираем ячейки правой сетки (инструменты в рюкзаке/поясе/лямке + ресурсы)
    const gridEntries = [];
    for (const t of [...packTools, ...beltTools, ...slingTools, ...backBows]) {
      const isCombat = ['axe', 'knife', 'spear', 'bow', 'torch'].includes(t.toolType);
      const isFood = t.toolType === 'vessel' || t.toolType === 'filter';
      if (bagFilter === 'food' && !isFood) continue;
      if (bagFilter === 'combat' && !isCombat) continue;
      if (bagFilter === 'res') continue;
      gridEntries.push({
        kind: 'tool',
        id: `tool:${t.uid}`,
        uid: t.uid,
        tool: t,
        name: shortItemName(t.name),
        icon: TOOL_ICONS[t.toolType] || CAT_ICONS.res,
        badge:
          t.toolType === 'vessel'
            ? `${t.waterAmount || 0}/${t.maxWater}`
            : t.toolType === 'spear' && t.poisonCharges > 0
              ? `☠${t.poisonCharges}`
              : t.slot === 'belt'
                ? 'П'
                : t.slot === 'bow_back'
                  ? 'С'
                  : t.slot === 'shoulder'
                    ? 'Л'
                    : '',
        durPct: Math.round(((t.durability || 0) / Math.max(1, t.maxDurability || 1)) * 100),
      });
    }

    const resEntries = Object.entries(state.inventory).filter(([, c]) => c > 0);
    for (const [name, qty] of resEntries) {
      if (bagFilter === 'food' && !FOOD_KEYS.has(name)) continue;
      if (bagFilter === 'combat' && !COMBAT_MED_KEYS.has(name)) continue;
      if (bagFilter === 'res' && (FOOD_KEYS.has(name) || COMBAT_MED_KEYS.has(name))) continue;
      gridEntries.push({
        kind: 'res',
        id: `res:${name}`,
        name: shortItemName(name),
        fullName: name,
        qty,
        icon: getResourceIcon(name, HEAL_ITEMS),
        badge: `×${qty}`,
        edible: !!EDIBLE_ITEMS[name],
        heal: !!HEAL_ITEMS[name],
      });
    }

    const statuses = getActiveStatuses();
    const actionBar = buildActionsForSelection();

    panelEl.innerHTML = `
      <div class="tac-inv-shell">
        <div class="tac-inv-header">
          <div class="tac-inv-brand">
            <span class="tac-title">ИНВЕНТАРЬ И СНАРЯЖЕНИЕ</span>
            <span class="tac-sub">${packTitle} · ГРУЗ ${totalRes}/${cap}${state.hasFrontPack && (state.hasBackpack || state.hasBigBackpack) ? ' · +НАГР.' : ''}${state.hasFurCloak ? ' · НАКИДКА' : ''}</span>
          </div>
          <div class="tac-header-actions">
            ${hasAnyPack ? `<button type="button" id="tac-drop-pack" class="tac-mini-btn">СНЯТЬ РЮКЗАК</button>` : ''}
            <button type="button" id="tac-inv-close" class="tac-close-btn" aria-label="Закрыть">✕</button>
          </div>
        </div>

        <div class="tac-inv-cols">
          <!-- ЛЕВАЯ КОЛОНКА: ОКРЕСТНОСТИ И СБРОШЕННЫЙ РЮКЗАК -->
          <section class="tac-col tac-col-vicinity">
            <div class="tac-col-head">
              <span>ОКРЕСТНОСТИ</span>
              <span class="tac-col-count">${nearbyPacks.length + nearbyPickups.length + nearbyPois.length}</span>
            </div>
            <div class="tac-col-body" id="tac-vicinity-body"></div>
          </section>

          <!-- ЦЕНТРАЛЬНАЯ КОЛОНКА: РУКИ, ЭКИПИРОВКА, СТАТУСЫ -->
          <section class="tac-col tac-col-center">
            <div class="tac-col-head">
              <span>РУКИ И СОСТОЯНИЕ</span>
              <span class="tac-col-count">HP ${Math.round(state.stats.health ?? 100)}%</span>
            </div>
            <div class="tac-col-body">
              <div class="tac-hands-grid">
                <button type="button" class="tac-hand-card ${selId === (toolL ? `tool:${toolL.uid}` : state.handItem.L ? `res:${state.handItem.L}` : '__none') ? 'selected' : ''}" data-hand="L">
                  <span class="tac-slot-tag">ЛЕВАЯ РУКА</span>
                  <span class="tac-hand-ico">${toolL ? (TOOL_ICONS[toolL.toolType] || CAT_ICONS.res) : state.handItem.L ? getResourceIcon(state.handItem.L, HEAL_ITEMS) : '—'}</span>
                  <span class="tac-hand-name">${toolL ? shortItemName(toolL.name) : state.handItem.L ? shortItemName(state.handItem.L) : 'Пусто'}</span>
                </button>
                <button type="button" class="tac-hand-card ${selId === (toolR ? `tool:${toolR.uid}` : state.handItem.R ? `res:${state.handItem.R}` : '__none') ? 'selected' : ''}" data-hand="R">
                  <span class="tac-slot-tag">ПРАВАЯ РУКА</span>
                  <span class="tac-hand-ico">${toolR ? (TOOL_ICONS[toolR.toolType] || CAT_ICONS.res) : state.handItem.R ? getResourceIcon(state.handItem.R, HEAL_ITEMS) : '—'}</span>
                  <span class="tac-hand-name">${toolR ? shortItemName(toolR.name) : state.handItem.R ? shortItemName(state.handItem.R) : 'Пусто'}</span>
                </button>
              </div>

              <div class="tac-equip-strip">
                <div class="tac-equip-pill"><span>ПОЯС</span><b>${state.hasBelt ? `${beltTools.length}/2` : '—'}</b></div>
                <div class="tac-equip-pill"><span>ЛЯМКА</span><b>${state.hasSling ? `${slingTools.length}/2` : '—'}</b></div>
                <div class="tac-equip-pill"><span>СПИНА</span><b>${backBows.length ? 'Лук' : '—'}</b></div>
                <div class="tac-equip-pill"><span>НАКИДКА</span><b>${state.hasFurCloak ? 'Есть' : '—'}</b></div>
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

          <!-- ПРАВАЯ КОЛОНКА: СЕТКА РЮКЗАКА 4–5 В РЯД -->
          <section class="tac-col tac-col-bag">
            <div class="tac-col-head">
              <span>РЮКЗАК</span>
              <span class="tac-col-count">${totalRes}/${cap}</span>
            </div>
            <div class="tac-filter-bar">
              <button type="button" class="tac-tab ${bagFilter === 'all' ? 'active' : ''}" data-filter="all">Всё</button>
              <button type="button" class="tac-tab ${bagFilter === 'food' ? 'active' : ''}" data-filter="food">Еда</button>
              <button type="button" class="tac-tab ${bagFilter === 'combat' ? 'active' : ''}" data-filter="combat">Снаряж.</button>
              <button type="button" class="tac-tab ${bagFilter === 'res' ? 'active' : ''}" data-filter="res">Сырьё</button>
            </div>
            <div class="tac-col-body">
              <div class="tac-grid" id="tac-bag-grid"></div>
            </div>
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

    // Заполняем левую колонку (сброшенные рюкзаки + лут на земле + POI)
    const vicBody = panelEl.querySelector('#tac-vicinity-body');
    if (vicBody) {
      if (nearbyPacks.length === 0 && nearbyPickups.length === 0 && nearbyPois.length === 0) {
        vicBody.innerHTML = `<div class="tac-empty">Рядом на земле нет предметов и сброшенного рюкзака</div>`;
      } else {
        for (const pack of nearbyPacks) {
          const block = document.createElement('div');
          block.className = 'tac-dpack-block';
          block.innerHTML = `
            <div class="tac-dpack-head">
              <span class="tac-dpack-name">${CAT_ICONS.pack} ${pack.name} (${pack.countItems || 0})</span>
              <button type="button" class="tac-mini-btn accent" data-wear-pack="${pack.id}">НАДЕТЬ</button>
            </div>
            <div class="tac-vic-list"></div>
          `;
          const wearBtn = block.querySelector('[data-wear-pack]');
          if (wearBtn && packStash && typeof packStash.pickupDroppedPack === 'function') {
            wearBtn.onclick = (e) => {
              e.stopPropagation();
              packStash.pickupDroppedPack(pack);
              render();
            };
          }
          const listEl = block.querySelector('.tac-vic-list');
          let hasAnyInside = false;

          for (const t of pack.storedTools || []) {
            hasAnyInside = true;
            const id = `pack_tool:${pack.id}:${t.uid}`;
            const itemBtn = document.createElement('button');
            itemBtn.type = 'button';
            itemBtn.className = `tac-vic-row ${selId === id ? 'selected' : ''}`;
            const sub =
              t.toolType === 'vessel' && t.waterAmount > 0
                ? `💧${t.waterAmount}/${t.maxWater}`
                : `${t.quality}%`;
            itemBtn.innerHTML = `
              <span class="tac-vic-ico">${TOOL_ICONS[t.toolType] || CAT_ICONS.res}</span>
              <span class="tac-vic-name">${shortItemName(t.name)}</span>
              <span class="tac-vic-tag">${sub}</span>
            `;
            itemBtn.onclick = () => {
              selected = { source: 'pack_tool', packId: pack.id, pack, uid: t.uid, tool: t };
              render();
            };
            listEl.appendChild(itemBtn);
          }

          for (const [name, qty] of Object.entries(pack.storedInventory || {})) {
            if (qty <= 0) continue;
            hasAnyInside = true;
            const id = `pack_res:${pack.id}:${name}`;
            const itemBtn = document.createElement('button');
            itemBtn.type = 'button';
            itemBtn.className = `tac-vic-row ${selId === id ? 'selected' : ''}`;
            itemBtn.innerHTML = `
              <span class="tac-vic-ico">${getResourceIcon(name, HEAL_ITEMS)}</span>
              <span class="tac-vic-name">${shortItemName(name)}</span>
              <span class="tac-vic-tag">×${qty}${EDIBLE_ITEMS[name] ? ' · Еда' : ''}</span>
            `;
            itemBtn.onclick = () => {
              selected = { source: 'pack_res', packId: pack.id, pack, name };
              render();
            };
            listEl.appendChild(itemBtn);
          }

          if (!hasAnyInside) {
            listEl.innerHTML = `<div class="tac-empty-sm">Рюкзак пуст</div>`;
          }
          vicBody.appendChild(block);
        }

        if (nearbyPickups.length > 0 || nearbyPois.length > 0) {
          const groundList = document.createElement('div');
          groundList.className = 'tac-vic-list';
          for (const p of nearbyPickups) {
            const id = `pickup:${p.name}:${p.x.toFixed(1)}`;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `tac-vic-row ${selId === id ? 'selected' : ''}`;
            btn.innerHTML = `
              <span class="tac-vic-ico">${getResourceIcon(p.name, HEAL_ITEMS)}</span>
              <span class="tac-vic-name">${shortItemName(p.name)}</span>
              <span class="tac-vic-tag">${p.qty > 1 ? `×${p.qty}` : 'земля'}</span>
            `;
            btn.onclick = () => {
              selected = { source: 'pickup', pickup: p };
              render();
            };
            groundList.appendChild(btn);
          }
          for (const poi of nearbyPois) {
            const id = `poi:${poi.name}:${poi.x.toFixed(1)}`;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `tac-vic-row ${selId === id ? 'selected' : ''}`;
            btn.innerHTML = `
              <span class="tac-vic-ico">${CAT_ICONS.pack}</span>
              <span class="tac-vic-name">${poi.name || 'Тайник'}</span>
              <span class="tac-vic-tag">обыск</span>
            `;
            btn.onclick = () => {
              selected = { source: 'poi', poi };
              render();
            };
            groundList.appendChild(btn);
          }
          vicBody.appendChild(groundList);
        }
      }
    }

    // Заполняем правую сетку (4–5 ячеек в ряд)
    const bagGrid = panelEl.querySelector('#tac-bag-grid');
    if (bagGrid) {
      if (gridEntries.length === 0) {
        bagGrid.innerHTML = `<div class="tac-empty">В этой категории пусто</div>`;
      } else {
        for (const entry of gridEntries) {
          const cell = document.createElement('button');
          cell.type = 'button';
          cell.className = `tac-cell ${selId === entry.id ? 'selected' : ''}${entry.edible ? ' is-food' : ''}${entry.heal ? ' is-med' : ''}`;
          cell.innerHTML = `
            ${entry.badge ? `<span class="tac-cell-badge">${entry.badge}</span>` : ''}
            <span class="tac-cell-ico">${entry.icon}</span>
            <span class="tac-cell-name">${entry.name}</span>
            ${typeof entry.durPct === 'number' ? `<span class="tac-cell-dur"><i style="width:${entry.durPct}%"></i></span>` : ''}
          `;
          cell.onclick = () => {
            if (entry.kind === 'tool') {
              selected = { source: 'tool', uid: entry.uid, tool: entry.tool };
            } else {
              selected = { source: 'res', name: entry.fullName };
            }
            render();
          };
          bagGrid.appendChild(cell);
        }
      }
    }

    // Заполняем нижнюю панель быстрых действий
    const actBtnsEl = panelEl.querySelector('#tac-action-btns');
    if (actBtnsEl) {
      for (const act of actionBar.actions) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `tac-act-btn ${act.style === 'primary' ? 'primary' : act.style === 'danger' ? 'danger' : ''}`;
        b.textContent = act.label;
        b.onclick = () => {
          const keepClosed = act.fn();
          if (!keepClosed) render();
        };
        actBtnsEl.appendChild(b);
      }
    }

    // События рук в центре
    panelEl.querySelectorAll('.tac-hand-card').forEach((card) => {
      card.onclick = () => {
        const side = card.dataset.hand;
        const tool = side === 'L' ? toolL : toolR;
        const resName = state.handItem[side];
        if (tool) {
          selected = { source: 'tool', uid: tool.uid, tool };
          render();
        } else if (resName && (state.inventory[resName] || 0) > 0) {
          selected = { source: 'res', name: resName };
          render();
        } else {
          showToast(side === 'L' ? 'Левая рука пуста' : 'Правая рука пуста');
        }
      };
    });

    // Фильтры сетки
    panelEl.querySelectorAll('.tac-tab').forEach((tab) => {
      tab.onclick = () => {
        bagFilter = tab.dataset.filter;
        render();
      };
    });

    // Кнопка «Снять рюкзак»
    const dropPackBtn = panelEl.querySelector('#tac-drop-pack');
    if (dropPackBtn && packStash) {
      dropPackBtn.onclick = () => {
        packStash.dropBackpack();
        render();
      };
    }

    // Кнопка «Осмотреть раны»
    const medBtn = panelEl.querySelector('#tac-open-med');
    if (medBtn && survival) {
      medBtn.onclick = () => {
        close();
        survival.openStatusMenu();
      };
    }

    // Закрытие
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
