/**
 * Движок DayZ-сетки инвентаря (v1.9.0 Beta):
 * - Размеры предметов в ячейках (w × h) с поддержкой поворота на 90°.
 * - Контейнеры: Карманы одежды (5×2), Карманы накидки (4×2 при надетой меховой накидке),
 *   Рюкзак (5×3 нагрудный / 6×6 плетёный / 6×8 походный; скрывается при сбросе на землю).
 * - Полная обратная совместимость со старыми сохранениями: при отсутствии gridLayout
 *   автоматически и без потерь раскладывает все предметы и инструменты по свободным ячейкам.
 */

export const TOOL_GRID_SIZES = {
  spear: { w: 1, h: 3 },
  bow: { w: 1, h: 3 },
  axe: { w: 1, h: 3 },
  rod: { w: 1, h: 3 },
  knife: { w: 1, h: 2 },
  filter: { w: 1, h: 2 },
  torch: { w: 1, h: 2 },
  vessel: { w: 2, h: 2 },
};

export const RESOURCE_GRID_SIZES = {
  // 1×1: мелочь, личинки, листья, ягоды, грибы, шишка, уголь, верёвка, стрелы, камни, кора/береста, медицина
  'Личинка': { w: 1, h: 1 },
  'Дождевой червь': { w: 1, h: 1 },
  'Листья': { w: 1, h: 1 },
  'Земляника': { w: 1, h: 1 },
  'Волчья ягода': { w: 1, h: 1 },
  'Дикое яблоко': { w: 1, h: 1 },
  'Белый гриб': { w: 1, h: 1 },
  'Сыроежка': { w: 1, h: 1 },
  'Жареный гриб': { w: 1, h: 1 },
  'Мухомор': { w: 1, h: 1 },
  'Сосновая шишка': { w: 1, h: 1 },
  'Древесный уголь': { w: 1, h: 1 },
  'Верёвка': { w: 1, h: 1 },
  'Стрела': { w: 1, h: 1 },
  'Отравленная стрела': { w: 1, h: 1 },
  'Гранит': { w: 1, h: 1 },
  'Известняк': { w: 1, h: 1 },
  'Кремень': { w: 1, h: 1 },
  'Острый скол камня': { w: 1, h: 1 },
  'Песок': { w: 1, h: 1 },
  'Сырая глина': { w: 1, h: 1 },
  'Кора': { w: 1, h: 1 },
  'Береста': { w: 1, h: 1 },
  'Труха': { w: 1, h: 1 },
  'Трутовик': { w: 1, h: 1 },
  'Плохая кора': { w: 1, h: 1 },
  'Хорошая кора': { w: 1, h: 1 },
  'Идеальная кора': { w: 1, h: 1 },
  'Плохая береста': { w: 1, h: 1 },
  'Хорошая береста': { w: 1, h: 1 },
  'Идеальная береста': { w: 1, h: 1 },
  'Птичье яйцо': { w: 1, h: 1 },
  'Жареное яйцо': { w: 1, h: 1 },
  'Съедобный корень': { w: 1, h: 1 },
  'Жареный корень': { w: 1, h: 1 },
  'Змеиный яд': { w: 1, h: 1 },
  'Подорожник': { w: 1, h: 1 },
  'Тысячелистник': { w: 1, h: 1 },
  'Бинт из коры': { w: 1, h: 1 },
  'Травяная припарка': { w: 1, h: 1 },
  'Медвежий жир': { w: 1, h: 1 },

  // 2×1 (или 1×2 при повороте): палка, кость, мясо, рыба
  'Ветка': { w: 2, h: 1 },
  'Кость': { w: 2, h: 1 },
  'Сырое мясо': { w: 2, h: 1 },
  'Испорченное мясо': { w: 2, h: 1 },
  'Жареное мясо': { w: 2, h: 1 },
  'Вяленое мясо': { w: 2, h: 1 },
  'Копчёное мясо': { w: 2, h: 1 },
  'Змеиное мясо': { w: 2, h: 1 },
  'Сырая рыба': { w: 2, h: 1 },
  'Жареная рыба': { w: 2, h: 1 },
  'Вяленая рыба': { w: 2, h: 1 },
  'Копчёная рыба': { w: 2, h: 1 },
  'Испорченная рыба': { w: 2, h: 1 },

  // 2×2 / 2×3: шкуры, дрова, сложенный шалаш
  'Сырая шкура': { w: 2, h: 2 },
  'Выделанная шкура': { w: 2, h: 2 },
  'Дрова': { w: 2, h: 2 },
  'Сложенный шалаш': { w: 2, h: 3 },
};

export function getBaseGridSizeForTool(tool) {
  const tt = typeof tool === 'string' ? tool : tool?.toolType;
  return TOOL_GRID_SIZES[tt] || { w: 1, h: 2 };
}

export function getBaseGridSizeForResource(name) {
  return RESOURCE_GRID_SIZES[name] || { w: 1, h: 1 };
}

export function getGridDims(baseSize, rotated = false) {
  if (!baseSize) return { w: 1, h: 1 };
  return rotated ? { w: baseSize.h, h: baseSize.w } : { w: baseSize.w, h: baseSize.h };
}

export function getActiveContainers(state) {
  const list = [
    {
      id: 'pockets',
      title: 'КАРМАНЫ ОДЕЖДЫ',
      subtitle: 'Куртка и штаны',
      cols: 5,
      rows: 2,
      iconKey: 'pockets',
    },
  ];

  if (state.hasFurCloak) {
    list.push({
      id: 'cloak',
      title: 'КАРМАНЫ НАКИДКИ',
      subtitle: 'Меховая накидка',
      cols: 4,
      rows: 2,
      iconKey: 'cloak',
    });
  }

  if (state.hasBigBackpack) {
    list.push({
      id: 'pack',
      title: 'ПОХОДНЫЙ РЮКЗАК',
      subtitle: '6×8 ячеек',
      cols: 6,
      rows: 8,
      iconKey: 'pack',
    });
  } else if (state.hasBackpack) {
    list.push({
      id: 'pack',
      title: 'ПЛЕТЁНЫЙ РЮКЗАК',
      subtitle: '6×6 ячеек',
      cols: 6,
      rows: 6,
      iconKey: 'pack',
    });
  } else if (state.hasFrontPack) {
    list.push({
      id: 'pack',
      title: 'НАГРУДНАЯ СУМКА',
      subtitle: '5×3 ячеек',
      cols: 5,
      rows: 3,
      iconKey: 'pack',
    });
  }

  return list;
}

function makeOccupancy(cols, rows) {
  return Array.from({ length: rows }, () => new Array(cols).fill(null));
}

function markOccupancy(occ, itemId, x, y, w, h) {
  for (let ry = y; ry < y + h; ry++) {
    for (let rx = x; rx < x + w; rx++) {
      if (occ[ry] && rx >= 0 && rx < occ[ry].length) {
        occ[ry][rx] = itemId;
      }
    }
  }
}

function canFitInOcc(occ, cols, rows, x, y, w, h, ignoreId = null) {
  if (x < 0 || y < 0 || x + w > cols || y + h > rows) return false;
  for (let ry = y; ry < y + h; ry++) {
    for (let rx = x; rx < x + w; rx++) {
      const cell = occ[ry][rx];
      if (cell !== null && cell !== ignoreId) return false;
    }
  }
  return true;
}

function findFirstSpot(occ, cols, rows, baseSize, preferredRotated = false) {
  const orientations =
    baseSize.w === baseSize.h
      ? [false]
      : preferredRotated
        ? [true, false]
        : [false, true];
  for (const rotated of orientations) {
    const { w, h } = getGridDims(baseSize, rotated);
    for (let y = 0; y <= rows - h; y++) {
      for (let x = 0; x <= cols - w; x++) {
        if (canFitInOcc(occ, cols, rows, x, y, w, h)) {
          return { x, y, rotated, w, h };
        }
      }
    }
  }
  return null;
}

/**
 * Собирает список всех предметов игрока, находящихся в контейнерах (карманы / накидка / рюкзак):
 * инструменты со slot === 'pack' и все ресурсы в state.inventory с количеством > 0.
 */
export function collectCarriedGridItems(state) {
  const items = [];
  for (const t of state.tools || []) {
    if (t.slot !== 'pack') continue;
    items.push({
      id: `tool:${t.uid}`,
      kind: 'tool',
      uid: t.uid,
      tool: t,
      baseSize: getBaseGridSizeForTool(t),
    });
  }
  for (const [name, qty] of Object.entries(state.inventory || {})) {
    if (!qty || qty <= 0) continue;
    items.push({
      id: `res:${name}`,
      kind: 'res',
      name,
      qty,
      baseSize: getBaseGridSizeForResource(name),
    });
  }
  return items;
}

/**
 * Синхронизирует state.gridLayout с текущими предметами и активными контейнерами.
 * Старые сохранения без gridLayout автоматически и без потерь раскладываются по сетке.
 * Возвращает { containers, itemsByContainer, itemMap }.
 */
export function syncGridLayout(state) {
  if (!state.gridLayout || typeof state.gridLayout !== 'object') {
    state.gridLayout = {};
  }

  const containers = getActiveContainers(state).map((c) => ({
    ...c,
    occ: makeOccupancy(c.cols, c.rows),
    items: [],
  }));
  const containerMap = new Map(containers.map((c) => [c.id, c]));

  const carried = collectCarriedGridItems(state);
  const validIds = new Set(carried.map((it) => it.id));

  // Чистим устаревшие записи (выброшенные/съеденные/экипированные предметы)
  for (const key of Object.keys(state.gridLayout)) {
    if (!validIds.has(key)) {
      delete state.gridLayout[key];
    }
  }

  const unplaced = [];
  const itemMap = new Map();

  // 1. Восстанавливаем валидные сохранённые позиции
  for (const item of carried) {
    const saved = state.gridLayout[item.id];
    const cont = saved && containerMap.get(saved.container);
    if (cont && Number.isInteger(saved.x) && Number.isInteger(saved.y)) {
      const rot = !!saved.rotated;
      const { w, h } = getGridDims(item.baseSize, rot);
      if (canFitInOcc(cont.occ, cont.cols, cont.rows, saved.x, saved.y, w, h)) {
        markOccupancy(cont.occ, item.id, saved.x, saved.y, w, h);
        const placed = { ...item, container: cont.id, x: saved.x, y: saved.y, w, h, rotated: rot };
        cont.items.push(placed);
        itemMap.set(item.id, placed);
        continue;
      }
    }
    unplaced.push(item);
  }

  // 2. Авто-раскладка новых предметов и старых сохранений (крупные — первыми)
  unplaced.sort((a, b) => b.baseSize.w * b.baseSize.h - a.baseSize.w * a.baseSize.h);

  for (const item of unplaced) {
    const area = item.baseSize.w * item.baseSize.h;
    // Крупные вещи (1×3, 2×2, 2×3) предпочитают рюкзак, если он надет; мелочь — карманы → накидка → рюкзак
    const orderIds =
      area >= 3 && containerMap.has('pack')
        ? ['pack', 'pockets', 'cloak']
        : ['pockets', 'cloak', 'pack'];

    let placedSpot = null;
    let targetCont = null;
    for (const cid of orderIds) {
      const cont = containerMap.get(cid);
      if (!cont) continue;
      const spot = findFirstSpot(cont.occ, cont.cols, cont.rows, item.baseSize, false);
      if (spot) {
        placedSpot = spot;
        targetCont = cont;
        break;
      }
    }

    // Страховка совместимости старых сейвов: если вещей больше, чем базовых ячеек,
    // мягко добавляем строку в последний доступный контейнер (ни один предмет не пропадает!)
    if (!placedSpot) {
      const fallbackCont = containerMap.get('pack') || containers[containers.length - 1];
      while (!placedSpot) {
        fallbackCont.rows += 1;
        fallbackCont.occ.push(new Array(fallbackCont.cols).fill(null));
        placedSpot = findFirstSpot(fallbackCont.occ, fallbackCont.cols, fallbackCont.rows, item.baseSize, false);
      }
      targetCont = fallbackCont;
    }

    markOccupancy(targetCont.occ, item.id, placedSpot.x, placedSpot.y, placedSpot.w, placedSpot.h);
    state.gridLayout[item.id] = {
      container: targetCont.id,
      x: placedSpot.x,
      y: placedSpot.y,
      rotated: placedSpot.rotated,
    };
    const placed = {
      ...item,
      container: targetCont.id,
      x: placedSpot.x,
      y: placedSpot.y,
      w: placedSpot.w,
      h: placedSpot.h,
      rotated: placedSpot.rotated,
    };
    targetCont.items.push(placed);
    itemMap.set(item.id, placed);
  }

  return { containers, containerMap, itemMap };
}

/**
 * Проверяет, поместится ли предмет baseSize в конкретной ячейке (tx, ty) контейнера targetCont,
 * с опциональным игнорированием самого себя (ignoreId).
 */
export function checkPlacementInContainer(targetCont, baseSize, tx, ty, preferredRotated = false, ignoreId = null) {
  if (!targetCont) return null;
  const orientations =
    baseSize.w === baseSize.h
      ? [false]
      : preferredRotated
        ? [true, false]
        : [false, true];
  for (const rotated of orientations) {
    const { w, h } = getGridDims(baseSize, rotated);
    if (canFitInOcc(targetCont.occ, targetCont.cols, targetCont.rows, tx, ty, w, h, ignoreId)) {
      return { x: tx, y: ty, w, h, rotated };
    }
  }
  return null;
}

/**
 * Перемещает предмет (из контейнера или экипировки) в ячейку (tx, ty) контейнера targetContainerId.
 */
export function tryMoveItemToGridCell(state, itemId, baseSize, targetContainerId, tx, ty, preferredRotated = false) {
  const layout = syncGridLayout(state);
  const targetCont = layout.containerMap.get(targetContainerId);
  if (!targetCont) return { ok: false, reason: 'Контейнер недоступен' };

  const fit = checkPlacementInContainer(targetCont, baseSize, tx, ty, preferredRotated, itemId);
  if (!fit) {
    return { ok: false, reason: 'Предмет не помещается в эту ячейку' };
  }

  state.gridLayout[itemId] = {
    container: targetContainerId,
    x: fit.x,
    y: fit.y,
    rotated: fit.rotated,
  };
  return { ok: true, placement: fit };
}

/**
 * Поворачивает предмет в сетке на 90° (на месте или с минимальным сдвигом внутри того же контейнера).
 */
export function tryRotateGridItem(state, itemId) {
  const layout = syncGridLayout(state);
  const placed = layout.itemMap.get(itemId);
  if (!placed) return { ok: false, reason: 'Предмет не находится в сетке' };
  if (placed.baseSize.w === placed.baseSize.h) {
    return { ok: false, reason: 'Квадратный предмет не требует поворота' };
  }
  const cont = layout.containerMap.get(placed.container);
  if (!cont) return { ok: false, reason: 'Контейнер недоступен' };

  const nextRot = !placed.rotated;
  const { w, h } = getGridDims(placed.baseSize, nextRot);

  // Сначала пробуем повернуть ровно на текущей клетке, затем с небольшим сдвигом от краёв
  const candidates = [
    [placed.x, placed.y],
    [Math.max(0, Math.min(placed.x, cont.cols - w)), Math.max(0, Math.min(placed.y, cont.rows - h))],
  ];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      candidates.push([placed.x + dx, placed.y + dy]);
    }
  }
  for (const [cx, cy] of candidates) {
    if (canFitInOcc(cont.occ, cont.cols, cont.rows, cx, cy, w, h, itemId)) {
      state.gridLayout[itemId] = {
        container: cont.id,
        x: cx,
        y: cy,
        rotated: nextRot,
      };
      return { ok: true, rotated: nextRot };
    }
  }
  // Если вплотную мешают соседи — ищем ближайшую свободную позицию в том же контейнере
  let best = null;
  let bestDist = Infinity;
  for (let cy = 0; cy <= cont.rows - h; cy++) {
    for (let cx = 0; cx <= cont.cols - w; cx++) {
      if (!canFitInOcc(cont.occ, cont.cols, cont.rows, cx, cy, w, h, itemId)) continue;
      const dist = Math.hypot(cx - placed.x, cy - placed.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = { x: cx, y: cy };
      }
    }
  }
  if (best) {
    state.gridLayout[itemId] = {
      container: cont.id,
      x: best.x,
      y: best.y,
      rotated: nextRot,
    };
    return { ok: true, rotated: nextRot };
  }
  return { ok: false, reason: 'Недостаточно места для поворота — переложи предмет в свободную зону' };
}

/**
 * Строит компактную DayZ-сетку для внешнего контейнера (сброшенный рюкзак или подземный схрон в «Окрестностях»).
 */
export function buildExternalContainerGrid(cols, baseRows, items) {
  let rows = baseRows;
  let occ = makeOccupancy(cols, rows);
  const sorted = [...items].sort((a, b) => b.baseSize.w * b.baseSize.h - a.baseSize.w * a.baseSize.h);
  const placed = [];

  for (const item of sorted) {
    let spot = findFirstSpot(occ, cols, rows, item.baseSize, false);
    while (!spot) {
      rows += 1;
      occ.push(new Array(cols).fill(null));
      spot = findFirstSpot(occ, cols, rows, item.baseSize, false);
    }
    markOccupancy(occ, item.id, spot.x, spot.y, spot.w, spot.h);
    placed.push({ ...item, x: spot.x, y: spot.y, w: spot.w, h: spot.h, rotated: spot.rotated });
  }

  return { cols, rows, occ, items: placed };
}
