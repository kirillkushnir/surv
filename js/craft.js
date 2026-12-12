export const CRAFT_CATEGORIES = [
  { id: 'tools', name: 'Орудия', subtitle: 'Инструменты и оружие (топор и нож также для боя)' },
  { id: 'gear', name: 'Снаряжение', subtitle: 'Верёвки, пояс, лямки и рюкзак' },
  { id: 'water', name: 'Вода и быт', subtitle: 'Сосуды, котелок и фильтр для воды' },
  { id: 'fire', name: 'Лагерь', subtitle: 'Костёр, факел и шалаш для сна' },
];

export const RECIPES = [
  // === СНАРЯЖЕНИЕ ===
  {
    id: 'rope',
    group: 'gear',
    short: 'Верёвка ×2',
    name: 'Верёвка из лыка ×2',
    category: 'item',
    outputItem: 'Верёвка',
    outputQty: 2,
    skill: 'crafting',
    staminaCost: 4,
    desc: 'Связка для инструментов, пояса, лямок, лука, факела и рюкзака.',
    ingredients: [
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 1 },
    ],
  },
  {
    id: 'belt',
    group: 'gear',
    short: 'Пояс',
    name: 'Пояс с петлями',
    category: 'wearable',
    wearableKey: 'hasBelt',
    skill: 'crafting',
    staminaCost: 6,
    desc: 'Вмещает до 2 предметов на поясе: фильтр, сосуд, факел, нож или топор.',
    ingredients: [
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'sling',
    group: 'gear',
    short: 'Лямка',
    name: 'Лямка на плечо',
    category: 'wearable',
    wearableKey: 'hasSling',
    skill: 'crafting',
    staminaCost: 6,
    desc: 'Позволяет носить до 2 инструментов (топор, удочка, копьё) на плече.',
    ingredients: [
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'backpack',
    group: 'gear',
    short: 'Рюкзак',
    name: 'Плетёный рюкзак',
    category: 'wearable',
    wearableKey: 'hasBackpack',
    skill: 'crafting',
    staminaCost: 12,
    desc: 'Появляется на спине: +24 места под ресурсы, хранит фильтр, сосуд и нож.',
    ingredients: [
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },

  {
    id: 'front_pack',
    group: 'gear',
    short: 'Нагрудн.',
    name: 'Нагрудный рюкзак',
    category: 'wearable',
    wearableKey: 'hasFrontPack',
    skill: 'crafting',
    staminaCost: 12,
    desc: 'Вешается спереди на грудь: +16 мест дополнительно к основному рюкзаку.',
    ingredients: [
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'big_backpack',
    group: 'gear',
    short: 'Походный',
    name: 'Большой походный рюкзак',
    category: 'wearable',
    wearableKey: 'hasBigBackpack',
    skill: 'crafting',
    staminaCost: 18,
    desc: 'Каркасный рюкзак на спину: 44 места и ремни под свёрнутый шалаш.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 3 },
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 4 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 4 },
    ],
  },

  // === ОРУДИЯ И ОРУЖИЕ ===
  {
    id: 'knife',
    group: 'tools',
    short: 'Нож',
    name: 'Каменный нож',
    category: 'tool',
    toolType: 'knife',
    baseDurability: 12,
    skill: 'crafting',
    staminaCost: 10,
    desc: 'Снятие коры, разделка и ближний бой со зверями. Носится на поясе или в рюкзаке.',
    ingredients: [
      { items: ['Кремень', 'Острый скол камня'], label: 'Кремень или Скол', qty: 1 },
      { items: ['Ветка'], label: 'Ветка', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'axe',
    group: 'tools',
    short: 'Топор',
    name: 'Каменный топор',
    category: 'tool',
    toolType: 'axe',
    baseDurability: 14,
    skill: 'crafting',
    staminaCost: 14,
    desc: 'Рубит дрова, валит деревья и годится для защиты в ближнем бою.',
    ingredients: [
      { items: ['Гранит', 'Кремень'], label: 'Гранит или Кремень', qty: 1 },
      { items: ['Ветка'], label: 'Ветка', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'rod',
    group: 'tools',
    short: 'Удочка',
    name: 'Самодельная удочка',
    category: 'tool',
    toolType: 'rod',
    baseDurability: 10,
    skill: 'crafting',
    staminaCost: 10,
    desc: 'Ловля рыбы в водоёме на червей, личинок или испорченную рыбу.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'bow',
    group: 'tools',
    short: 'Лук',
    name: 'Охотничий лук',
    category: 'tool',
    toolType: 'bow',
    baseDurability: 14,
    skill: 'crafting',
    staminaCost: 12,
    desc: 'Стреляет стрелами. Надевается за спину за тетиву без лямки.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'arrow',
    group: 'tools',
    short: 'Стрелы ×3',
    name: 'Стрелы ×3',
    category: 'item',
    outputItem: 'Стрела',
    outputQty: 3,
    skill: 'crafting',
    staminaCost: 9,
    desc: 'Боеприпасы для охотничьего лука.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 1 },
      { items: ['Кремень', 'Острый скол камня'], label: 'Кремень или Скол', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'poison_arrow',
    group: 'tools',
    short: 'Яд.стрелы',
    name: 'Отравленные стрелы ×3',
    category: 'item',
    outputItem: 'Отравленная стрела',
    outputQty: 3,
    skill: 'crafting',
    staminaCost: 7,
    desc: 'Стрелы с ядом на наконечнике — отравляют и ослабляют дичь после попадания.',
    ingredients: [
      { items: ['Стрела'], label: 'Стрела', qty: 3 },
      { items: ['Змеиный яд', 'Мухомор', 'Волчья ягода'], label: 'Яд / Мухомор / Ягода', qty: 1 },
    ],
  },
  {
    id: 'spear',
    group: 'tools',
    short: 'Копьё',
    name: 'Каменное копьё',
    category: 'tool',
    toolType: 'spear',
    baseDurability: 12,
    skill: 'crafting',
    staminaCost: 12,
    desc: 'Длинное оружие для охоты и защиты от диких животных.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 2 },
      { items: ['Кремень', 'Острый скол камня'], label: 'Кремень или Скол', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },

  // === ВОДА И БЫТ ===
  {
    id: 'bark_vessel',
    group: 'water',
    short: 'Сосуд',
    name: 'Берестяной сосуд',
    category: 'tool',
    toolType: 'vessel',
    maxWater: 2,
    baseDurability: 10,
    skill: 'crafting',
    staminaCost: 8,
    desc: 'Вмещает 2 порции воды. Для сбора росы, набора и кипячения на костре.',
    ingredients: [
      { items: ['Береста'], label: 'Береста', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'clay_pot',
    group: 'water',
    short: 'Котелок',
    name: 'Глиняный котелок',
    category: 'tool',
    toolType: 'vessel',
    maxWater: 4,
    baseDurability: 18,
    skill: 'crafting',
    staminaCost: 11,
    desc: 'Вмещает 4 порции воды. Прочный сосуд для кипячения воды на костре.',
    ingredients: [
      { items: ['Сырая глина'], label: 'Сырая глина', qty: 2 },
    ],
  },
  {
    id: 'water_filter',
    group: 'water',
    short: 'Фильтр',
    name: 'Фильтр для воды',
    category: 'tool',
    toolType: 'filter',
    baseDurability: 8,
    skill: 'crafting',
    staminaCost: 10,
    desc: 'Очищает воду без риска. Хранится на поясе или в рюкзаке.',
    ingredients: [
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 1 },
      { items: ['Песок'], label: 'Песок', qty: 1 },
      { items: ['Древесный уголь'], label: 'Древесный уголь', qty: 1 },
    ],
  },

  // === ЛАГЕРЬ (ОГОНЬ И УКРЫТИЕ) ===
  {
    id: 'campfire',
    group: 'fire',
    short: 'Костёр',
    name: 'Развести костёр',
    category: 'place_campfire',
    skill: 'firemaking',
    staminaCost: 12,
    desc: 'Свет, тепло, жарка еды, кипячение и уголь. С горящим факелом разжигается со 100% шансом.',
    ingredients: [
      { items: ['Дрова', 'Ветка'], label: 'Дрова или Ветка', qty: 3, fireDiscount: true },
      { items: ['Береста', 'Сосновая шишка'], label: 'Береста или Шишка', qty: 1 },
    ],
  },
  {
    id: 'torch',
    group: 'fire',
    short: 'Факел',
    name: 'Факел',
    category: 'tool',
    toolType: 'torch',
    baseDurability: 100,
    skill: 'firemaking',
    staminaCost: 6,
    desc: 'Освещает лес ночью и гарантированно разжигает костёр. Зажигается от костра или кремнем с трутом.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 1 },
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'shelter',
    group: 'fire',
    short: 'Шалаш',
    name: 'Шалаш из веток',
    category: 'place_shelter',
    skill: 'crafting',
    staminaCost: 16,
    desc: 'Укрытие для полноценного сна: бодрость растёт почти вдвое быстрее, голод и жажда тратятся меньше.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 5 },
      { items: ['Береста', 'Кора'], label: 'Береста или Кора', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
];

export function getSkillLevel(xp) {
  return Math.floor(xp) + 1;
}

export function getRecipeIngredients(recipe, skills) {
  const fireLvl = getSkillLevel(skills.firemaking || 0);
  return recipe.ingredients.map((req) => {
    let qty = req.qty;
    if (req.fireDiscount) {
      if (fireLvl >= 5) qty = Math.max(1, qty - 2);
      else if (fireLvl >= 3) qty = Math.max(1, qty - 1);
    }
    return { ...req, qty };
  });
}

export function countAvailable(inventory, items, nearbyPickups = []) {
  let total = items.reduce((sum, name) => sum + (inventory[name] || 0), 0);
  for (const p of nearbyPickups) {
    if (p.itemType === 'resource' && items.includes(p.itemName)) {
      total += p.qty;
    }
  }
  return total;
}

export function canCraft(recipe, inventory, skills, nearbyPickups = []) {
  const reqs = getRecipeIngredients(recipe, skills);
  return reqs.every((req) => countAvailable(inventory, req.items, nearbyPickups) >= req.qty);
}

export function consumeIngredients(recipe, inventory, skills, nearbyPickups = [], onPickupEmpty = () => {}) {
  const reqs = getRecipeIngredients(recipe, skills);
  for (const req of reqs) {
    let need = req.qty;
    for (const itemName of req.items) {
      if (need <= 0) break;
      const have = inventory[itemName] || 0;
      const take = Math.min(have, need);
      if (take > 0) {
        inventory[itemName] -= take;
        need -= take;
      }
    }
    if (need > 0) {
      for (const p of nearbyPickups) {
        if (need <= 0) break;
        if (p.itemType === 'resource' && req.items.includes(p.itemName) && p.qty > 0) {
          const take = Math.min(p.qty, need);
          p.qty -= take;
          need -= take;
          if (p.qty <= 0) onPickupEmpty(p);
        }
      }
    }
  }
}

export function buildTool(recipe, craftingXp, bonusQuality = 0) {
  const lvl = getSkillLevel(craftingXp);
  const quality = Math.min(220, 95 + lvl * 8 + Math.floor(Math.random() * 6) + bonusQuality);  const maxDurability = Math.max(
    recipe.baseDurability,
    Math.round(recipe.baseDurability * (quality / 100))
  );
  const tool = {
    uid: `tool_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    toolType: recipe.toolType,
    name: recipe.name,
    quality,
    durability: maxDurability,
    maxDurability,
    slot: 'handR',
  };
  if (recipe.toolType === 'vessel') {
    tool.maxWater = recipe.maxWater || 2;
    tool.waterAmount = 0;
    tool.waterType = 'empty';
  }
  if (recipe.toolType === 'torch') {
    tool.lit = false;
    tool.maxFuel = maxDurability;
    tool.fuel = maxDurability;
  }
  if (recipe.toolType === 'spear') {
    tool.poisonCharges = 0;
    tool.poisonPower = 0;
  }
  return tool;
}