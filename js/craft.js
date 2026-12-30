import {
  WHOLE_BARK_ANY,
  WHOLE_BARK_GOOD_PLUS,
  WHOLE_BARK_IDEAL_ONLY,
  WHOLE_BIRCH_ANY,
  TINDER_ITEMS,
} from './barkSystem.js';

export const CRAFT_CATEGORIES = [
  { id: 'tools', name: 'Орудия', subtitle: 'Каменные и костяные инструменты и оружие' },
  { id: 'gear', name: 'Снаряжение', subtitle: 'Верёвки, пояс, рюкзаки и тёплая одежда' },
  { id: 'water', name: 'Быт и мед.', subtitle: 'Сосуды, фильтр для воды, бинты и припарки' },
  { id: 'fire', name: 'Лагерь', subtitle: 'Костёр, факел, шалаш и постройки лагеря' },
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
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 1 },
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
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 1 },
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
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 3 },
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
      { items: WHOLE_BARK_GOOD_PLUS, label: 'Хорошая/Идеал. кора', qty: 2 },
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
      { items: ['Ветка'], label: 'Ветка', qty: 5 },
      { items: WHOLE_BARK_IDEAL_ONLY, label: 'Идеальная кора/береста', qty: 3 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 4 },
    ],
  },
  {
    id: 'fur_cloak',
    group: 'gear',
    short: 'Накидка',
    name: 'Меховая накидка',
    category: 'wearable',
    wearableKey: 'hasFurCloak',
    skill: 'crafting',
    staminaCost: 16,
    desc: 'Тёплая шкура на плечи: защищает от ночного холода тайги и вдвое замедляет промокание.',
    ingredients: [
      { items: ['Выделанная шкура'], label: 'Выделанная шкура', qty: 2 },
      { items: ['Кость'], label: 'Кость (застёжка)', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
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
    desc: 'Снятие качественной коры/бересты, разделка и ближний бой со зверями.',
    ingredients: [
      { items: ['Кремень', 'Острый скол камня'], label: 'Кремень или Скол', qty: 1 },
      { items: ['Ветка'], label: 'Ветка', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'bone_knife',
    group: 'tools',
    short: 'Кост. нож',
    name: 'Костяной нож',
    category: 'tool',
    toolType: 'knife',
    materialTag: 'bone',
    baseDurability: 20,
    qualityBonus: 22,
    skill: 'crafting',
    staminaCost: 11,
    desc: 'Прочнее и острее каменного ножа — повышенный шанс снять идеальную кору.',
    ingredients: [
      { items: ['Кость'], label: 'Кость', qty: 2 },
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
    desc: 'Валит деревья, рубит поваленные стволы на дрова и годится для защиты.',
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
    desc: 'Боеприпасы для охотничьего лука (наконечник из кремня, скола или кости).',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 2 },
      { items: ['Кремень', 'Острый скол камня', 'Кость'], label: 'Кремень / Скол / Кость', qty: 1 },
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
  {
    id: 'bone_spear',
    group: 'tools',
    short: 'Кост. копьё',
    name: 'Костяное копьё',
    category: 'tool',
    toolType: 'spear',
    materialTag: 'bone',
    baseDurability: 20,
    qualityBonus: 24,
    skill: 'crafting',
    staminaCost: 13,
    desc: 'Лёгкое и долговечное охотничье копьё с острым костяным наконечником.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 2 },
      { items: ['Кость'], label: 'Кость', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },

  {
    id: 'snare',
    group: 'tools',
    short: 'Силок',
    name: 'Силок на зайцев',
    category: 'place_trap',
    trapType: 'snare',
    skill: 'crafting',
    staminaCost: 8,
    desc: 'Лёгкая петля с упругим прутом: ставится готовой и ловит пробегающих зайцев.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 3 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },

  {
    id: 'jaw_trap',
    group: 'tools',
    short: 'Капкан',
    name: 'Усиленный капкан',
    category: 'place_trap',
    trapType: 'jaw_trap',
    skill: 'crafting',
    staminaCost: 14,
    desc: 'Мощная костяная западня: ловит хищников, а бурого медведя и Альфа-волка ранит и держит на месте 6 сек.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 2 },
      { items: ['Кость'], label: 'Кость', qty: 3 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },


  // === БЫТ, ВОДА И МЕДИЦИНА ===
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
    desc: 'Вмещает 2 порции воды. Поставь на землю в дождь — сам наполнится чистой водой.',
    ingredients: [
      { items: WHOLE_BIRCH_ANY, label: 'Цельная береста', qty: 2 },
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
    desc: 'Вмещает 4 порции воды. Прочный сосуд для кипячения и сбора дождевой воды.',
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
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 1 },
      { items: ['Песок'], label: 'Песок', qty: 1 },
      { items: ['Древесный уголь'], label: 'Древесный уголь', qty: 1 },
    ],
  },
  {
    id: 'bark_bandage',
    group: 'water',
    short: 'Бинт ×2',
    name: 'Бинт из коры ×2',
    category: 'item',
    outputItem: 'Бинт из коры',
    outputQty: 2,
    skill: 'crafting',
    staminaCost: 5,
    desc: 'Мягкая перевязка из внутреннего лыка — быстро останавливает кровотечение.',
    ingredients: [
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'herbal_poultice',
    group: 'water',
    short: 'Припарка',
    name: 'Травяная припарка',
    category: 'item',
    outputItem: 'Травяная припарка',
    outputQty: 1,
    skill: 'crafting',
    staminaCost: 7,
    desc: 'Лечит кровотечение и ушибы, восстанавливает здоровье и слегка согревает.',
    ingredients: [
      { items: ['Подорожник'], label: 'Подорожник', qty: 1 },
      { items: ['Тысячелистник'], label: 'Тысячелистник', qty: 1 },
      { items: ['Бинт из коры', ...WHOLE_BIRCH_ANY], label: 'Бинт или Береста', qty: 1 },
    ],
  },

  {
    id: 'rain_catcher',
    group: 'water',
    short: 'Водосбор',
    name: 'Сборщик дождевой воды',
    category: 'place_camp',
    structType: 'rain_catcher',
    skill: 'crafting',
    staminaCost: 14,
    desc: 'Ставится под открытым небом: сам собирает до 6 порций чистой питьевой воды во время дождя.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 5 },
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 3 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },

  // === ЛАГЕРЬ (ОГОНЬ, УКРЫТИЕ И ПОСТРОЙКИ) ===
  {
    id: 'campfire',
    group: 'fire',
    short: 'Костёр',
    name: 'Развести костёр',
    category: 'place_campfire',
    skill: 'firemaking',
    staminaCost: 12,
    desc: 'Свет, тепло, высокий столб дыма-ориентира, жарка еды, кипячение и уголь.',
    ingredients: [
      { items: ['Дрова', 'Ветка'], label: 'Дрова или Ветка', qty: 4, fireDiscount: true },
      { items: TINDER_ITEMS, label: 'Труха / Трутовик / Береста / Шишка', qty: 1 },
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
    desc: 'Освещает лес ночью, согревает руки и отпугивает хищников.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 1 },
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 1 },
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
    desc: 'Укрытие для полноценного сна: бодрость растёт почти вдвое быстрее, согревает и залечивает ушибы.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 10 },
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'canopy',
    group: 'fire',
    short: 'Навес',
    name: 'Навес от дождя',
    category: 'place_camp',
    structType: 'canopy',
    skill: 'crafting',
    staminaCost: 16,
    desc: 'Крыша на столбах: укрывает игрока, костёр и сушилку от ливня.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 3 },
      { items: ['Ветка'], label: 'Ветка', qty: 8 },
      { items: [...WHOLE_BARK_ANY, 'Сырая шкура', 'Выделанная шкура'], label: 'Цельная кора или Шкура', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'smoker',
    group: 'fire',
    short: 'Сушилка',
    name: 'Сушилка / коптильня',
    category: 'place_camp',
    structType: 'smoker',
    skill: 'crafting',
    staminaCost: 14,
    desc: 'Вялит и коптит мясо/рыбу (не портятся!) и выделывает сырые шкуры. Рядом с костром работает вдвое быстрее.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 7 },
      { items: ['Дрова'], label: 'Дрова', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },
  {
    id: 'stash',
    group: 'fire',
    short: 'Схрон',
    name: 'Подземный схрон',
    category: 'place_camp',
    structType: 'stash',
    skill: 'crafting',
    staminaCost: 14,
    desc: 'Замаскированный тайник в земле: хранит до 36 ресурсов и 4 инструментов.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 2 },
      { items: ['Гранит', 'Известняк', 'Кремень'], label: 'Камень', qty: 2 },
      { items: ['Листья'], label: 'Листья', qty: 2 },
    ],
  },
  {
    id: 'palisade',
    group: 'fire',
    short: 'Частокол',
    name: 'Секция частокола',
    category: 'place_camp',
    structType: 'palisade',
    skill: 'crafting',
    staminaCost: 16,
    desc: 'Высокая стена из заострённых брёвен для ограждения лагеря от волков и кабанов.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 4 },
      { items: ['Ветка'], label: 'Ветка', qty: 6 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },

  {
    id: 'torch_stand',
    group: 'fire',
    short: 'Стойка',
    name: 'Факельная стойка',
    category: 'place_camp',
    structType: 'torch_stand',
    skill: 'firemaking',
    staminaCost: 12,
    desc: 'Высокий стационарный факел для периметра лагеря — горит намного дольше ручного и отпугивает хищников.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 1 },
      { items: ['Ветка'], label: 'Ветка', qty: 3 },
      { items: WHOLE_BARK_ANY, label: 'Цельная кора/береста', qty: 2 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'spikes',
    group: 'fire',
    short: 'Колья',
    name: 'Оборонительные колья',
    category: 'place_camp',
    structType: 'spikes',
    skill: 'crafting',
    staminaCost: 14,
    desc: 'Заострённая рогатка перед лагерем: ранит, пускает кровь и отбрасывает атакующих волков и кабанов.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 2 },
      { items: ['Ветка'], label: 'Ветка', qty: 7 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 2 },
    ],
  },

  {
    id: 'fat_torch',
    group: 'fire',
    short: 'Жир.факел',
    name: 'Жировой факел',
    category: 'tool',
    toolType: 'torch',
    baseDurability: 220,
    qualityBonus: 30,
    skill: 'firemaking',
    staminaCost: 7,
    desc: 'Факел, пропитанный медвежьим жиром: горит более чем вдвое дольше обычного.',
    ingredients: [
      { items: ['Ветка'], label: 'Ветка', qty: 1 },
      { items: ['Медвежий жир'], label: 'Медвежий жир', qty: 1 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 1 },
    ],
  },
  {
    id: 'raft',
    group: 'fire',
    short: 'Плот',
    name: 'Деревянный плот',
    category: 'place_raft',
    skill: 'crafting',
    staminaCost: 20,
    desc: 'Спускается на воду у реки или озера: перевозка груза в ящике (20 мест), рыбалка с глубины и спасение от хищников.',
    ingredients: [
      { items: ['Дрова'], label: 'Дрова', qty: 6 },
      { items: ['Ветка'], label: 'Ветка', qty: 8 },
      { items: ['Верёвка'], label: 'Верёвка', qty: 4 },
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
  const matBonus = recipe.qualityBonus || 0;
  const quality = Math.min(240, 95 + lvl * 8 + Math.floor(Math.random() * 6) + bonusQuality + matBonus);
  const maxDurability = Math.max(
    recipe.baseDurability,
    Math.round(recipe.baseDurability * (quality / 100))
  );
  const tool = {
    uid: `tool_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    toolType: recipe.toolType,
    materialTag: recipe.materialTag || null,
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