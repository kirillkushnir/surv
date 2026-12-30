/**
 * Система качества коры и бересты (4 уровня: Труха -> Плохая -> Хорошая -> Идеальная),
 * разламывания в инвентаре, миграции старых сохранений и расчёта запаха тухлятины.
 */

export const TINDER_ITEM = 'Труха';
export const FUNGUS_TINDER_ITEM = 'Трутовик';

export const BARK_TIERS = {
  birch: {
    poor: 'Плохая береста',
    good: 'Хорошая береста',
    ideal: 'Идеальная береста',
  },
  bark: {
    poor: 'Плохая кора',
    good: 'Хорошая кора',
    ideal: 'Идеальная кора',
  },
};

export const WHOLE_BIRCH_ANY = [
  BARK_TIERS.birch.poor,
  BARK_TIERS.birch.good,
  BARK_TIERS.birch.ideal,
];

export const WHOLE_BARK_ONLY_ANY = [
  BARK_TIERS.bark.poor,
  BARK_TIERS.bark.good,
  BARK_TIERS.bark.ideal,
];

export const WHOLE_BARK_ANY = [
  BARK_TIERS.bark.poor,
  BARK_TIERS.birch.poor,
  BARK_TIERS.bark.good,
  BARK_TIERS.birch.good,
  BARK_TIERS.bark.ideal,
  BARK_TIERS.birch.ideal,
];

export const WHOLE_BARK_GOOD_PLUS = [
  BARK_TIERS.bark.good,
  BARK_TIERS.birch.good,
  BARK_TIERS.bark.ideal,
  BARK_TIERS.birch.ideal,
];

export const WHOLE_BARK_IDEAL_ONLY = [
  BARK_TIERS.bark.ideal,
  BARK_TIERS.birch.ideal,
];

// Приоритет расхода растопки при розжиге (сначала дешёвая труха и трутовик, идеальную бересту — в последнюю очередь)
export const TINDER_ITEMS = [
  TINDER_ITEM,
  FUNGUS_TINDER_ITEM,
  'Сосновая шишка',
  BARK_TIERS.birch.poor,
  BARK_TIERS.birch.good,
  BARK_TIERS.birch.ideal,
];

export const CRUMBLE_MAP = {
  [BARK_TIERS.birch.ideal]: { downgraded: BARK_TIERS.birch.good, tinderQty: 2 },
  [BARK_TIERS.birch.good]: { downgraded: BARK_TIERS.birch.poor, tinderQty: 2 },
  [BARK_TIERS.birch.poor]: { downgraded: null, tinderQty: 2 },
  [BARK_TIERS.bark.ideal]: { downgraded: BARK_TIERS.bark.good, tinderQty: 2 },
  [BARK_TIERS.bark.good]: { downgraded: BARK_TIERS.bark.poor, tinderQty: 2 },
  [BARK_TIERS.bark.poor]: { downgraded: null, tinderQty: 2 },
};

export const SPOILED_ITEMS = ['Испорченная рыба', 'Испорченное мясо'];

export function isWholeBarkItem(name) {
  return Object.prototype.hasOwnProperty.call(CRUMBLE_MAP, name);
}

export function getCrumbleResult(name) {
  return CRUMBLE_MAP[name] || null;
}

/**
 * Рассчитывает добычу при сдирании коры/бересты:
 * - Голыми руками: в основном Труха (50%) или Плохая (38%), редко Хорошая (12%), Идеальная недоступна.
 * - Ножом: повышенный шанс Хорошей и доступ к Идеальной (до 42% на качественном ноже).
 */
export function rollBarkHarvest(treeType, knife = null, fromFelledLog = false) {
  const group = treeType === 'birch' ? BARK_TIERS.birch : BARK_TIERS.bark;
  const r = Math.random();

  if (!knife) {
    if (r < 0.50) {
      return { item: TINDER_ITEM, qty: fromFelledLog ? 2 : 1, tier: 'tinder' };
    }
    if (r < 0.88) {
      return { item: group.poor, qty: 1, tier: 'poor' };
    }
    return { item: group.good, qty: 1, tier: 'good' };
  }

  const qualBonus = Math.max(0, Math.min(0.14, ((knife.quality || 100) - 100) * 0.0012));
  const idealChance = 0.28 + qualBonus + (fromFelledLog ? 0.06 : 0);
  const goodChance = 0.54;

  if (r < idealChance) {
    return { item: group.ideal, qty: 1, tier: 'ideal' };
  }
  if (r < idealChance + goodChance) {
    return { item: group.good, qty: fromFelledLog && (knife.quality || 100) >= 120 ? 2 : 1, tier: 'good' };
  }
  return { item: group.poor, qty: fromFelledLog ? 2 : 1, tier: 'poor' };
}

/**
 * Разламывает 1 кусок цельной коры/бересты на более низкое качество + 2 Трухи.
 */
export function crumbleBarkItem(inventory, itemName) {
  const rule = CRUMBLE_MAP[itemName];
  if (!rule || (inventory[itemName] || 0) <= 0) return null;
  inventory[itemName] = Math.max(0, (inventory[itemName] || 0) - 1);
  if (rule.downgraded) {
    inventory[rule.downgraded] = (inventory[rule.downgraded] || 0) + 1;
  }
  inventory[TINDER_ITEM] = (inventory[TINDER_ITEM] || 0) + rule.tinderQty;
  return rule;
}

/**
 * Проверяет наличие растопки в инвентаре и при необходимости тратит 1 единицу (по приоритету).
 */
export function hasTinderInInventory(inventory) {
  if (!inventory) return false;
  return TINDER_ITEMS.some((name) => (inventory[name] || 0) > 0);
}

export function consumeOneTinder(inventory) {
  if (!inventory) return null;
  for (const name of TINDER_ITEMS) {
    if ((inventory[name] || 0) > 0) {
      inventory[name]--;
      return name;
    }
  }
  return null;
}

/**
 * Автоматически переносит устаревшие названия «Кора» и «Береста» в «Хорошая кора» / «Хорошая береста»
 * для полной совместимости со старыми сохранениями.
 */
export function migrateLegacyBarkInventory(inventory, handItem = null, gridLayout = null) {
  if (!inventory || typeof inventory !== 'object') return false;
  let changed = false;
  const pairs = [
    ['Береста', BARK_TIERS.birch.good],
    ['Кора', BARK_TIERS.bark.good],
  ];

  for (const [oldName, newName] of pairs) {
    const qty = inventory[oldName] || 0;
    if (qty > 0) {
      inventory[newName] = (inventory[newName] || 0) + qty;
      delete inventory[oldName];
      changed = true;
    } else if (oldName in inventory) {
      delete inventory[oldName];
    }

    if (handItem) {
      if (handItem.L === oldName) handItem.L = newName;
      if (handItem.R === oldName) handItem.R = newName;
    }
    if (gridLayout && gridLayout[`res:${oldName}`]) {
      if (!gridLayout[`res:${newName}`]) {
        gridLayout[`res:${newName}`] = gridLayout[`res:${oldName}`];
      }
      delete gridLayout[`res:${oldName}`];
    }
  }
  return changed;
}

/**
 * Оценивает запах тухлятины у игрока (тухлая рыба и испорченное мясо в карманах/рюкзаке).
 * Увеличивает радиус обнаружения хищниками (волки, медведи) на +45%.
 */
export function getSpoiledScentInfo(state) {
  const inv = state && state.inventory ? state.inventory : {};
  const fish = Math.max(0, inv['Испорченная рыба'] || 0);
  const meat = Math.max(0, inv['Испорченное мясо'] || 0);
  const count = fish + meat;
  return {
    count,
    fish,
    meat,
    hasScent: count > 0,
    detectMult: count > 0 ? 1.45 : 1.0,
  };
}
