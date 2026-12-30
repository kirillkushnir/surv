const PALM_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 11V6a2 2 0 0 0-4 0v4"/><path d="M14 10V4a2 2 0 0 0-4 0v6"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>`;

const FIST_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 11V8a1.5 1.5 0 0 1 3 0v3"/><path d="M10 11V7.5a1.5 1.5 0 0 1 3 0V11"/><path d="M13 11V8a1.5 1.5 0 0 1 3 0v3"/><path d="M16 11V9a1.5 1.5 0 0 1 3 0v5a6 6 0 0 1-6 6h-2a5 5 0 0 1-5-5v-2.5A1.5 1.5 0 0 1 7.5 11H16"/><path d="M6 13.5h5.5a1.5 1.5 0 0 1 0 3H8.5"/></svg>`;

const SHORT_NAMES = {
  'Каменный топор': 'Топор',
  'Каменный нож': 'Нож',
  'Костяной нож': 'Кост.нож',
  'Охотничий лук': 'Лук',
  'Самодельная удочка': 'Удочка',
  'Каменное копьё': 'Копьё',
  'Костяное копьё': 'Кост.копьё',
  'Фильтр для воды': 'Фильтр',
  'Берестяной сосуд': 'Сосуд',
  'Глиняный котелок': 'Котелок',
  'Факел': 'Факел',
  'Дикое яблоко': 'Яблоко',
  'Дождевой червь': 'Червь',
  'Съедобный корень': 'Корень',
  'Жареный корень': 'Печ.корень',
  'Сырая рыба': 'Сыр.рыба',
  'Жареная рыба': 'Жар.рыба',
  'Вяленая рыба': 'Вял.рыба',
  'Копчёная рыба': 'Копч.рыба',
  'Испорченная рыба': 'Тух.рыба',
  'Испорченное мясо': 'Тух.мясо',
  'Древесный уголь': 'Уголь',
  'Труха': 'Труха',
  'Трутовик': 'Трутовик',
  'Плохая кора': 'Пл.кора',
  'Хорошая кора': 'Хор.кора',
  'Идеальная кора': 'Ид.кора',
  'Плохая береста': 'Пл.береста',
  'Хорошая береста': 'Хор.береста',
  'Идеальная береста': 'Ид.береста',
  'Сосновая шишка': 'Шишка',
  'Острый скол камня': 'Скол',
  'Сырая глина': 'Глина',
  'Сложенный шалаш': 'Шалаш',
  'Птичье яйцо': 'Яйцо',
  'Жареное яйцо': 'Жар.яйцо',
  'Змеиное мясо': 'Сыр.мясо',
  'Жареное мясо': 'Жар.мясо',
  'Вяленое мясо': 'Вял.мясо',
  'Копчёное мясо': 'Копч.мясо',
  'Змеиный яд': 'Яд змеи',
  'Отравленная стрела': 'Яд.стрела',
  'Сырое мясо': 'Сыр.мясо',
  'Сырая шкура': 'Шкура',
  'Выделанная шкура': 'Выд.шкура',
  'Кость': 'Кость',
  'Подорожник': 'Подорожн.',
  'Тысячелистник': 'Тысячел.',
  'Бинт из коры': 'Бинт',
  'Травяная припарка': 'Припарка',
  'Листья': 'Листья',
};

function shortLabel(name) {
  if (!name) return 'Пусто';
  const m = name.match(/(\s\+\d+)$/);
  const suffix = m ? m[1] : '';
  const base = suffix ? name.slice(0, -suffix.length) : name;
  const short = SHORT_NAMES[base] || (base.length > 9 ? base.slice(0, 8) + '…' : base);
  return `${short}${suffix}`;
}

function hasAnyPack(state) {
  return !!(state.hasBackpack || state.hasBigBackpack || state.hasFrontPack);
}

export function getHandVisualState(side, state, getTotalResources) {
  const slot = side === 'L' ? 'handL' : 'handR';
  const tool = state.tools.find((t) => t.slot === slot);
  if (tool) {
    let lbl = shortLabel(tool.name);
    if (tool.toolType === 'torch' && tool.lit) lbl = 'Факел 🔥';
    else if (tool.toolType === 'vessel' && (tool.waterAmount || 0) > 0) {
      lbl = `${lbl} 💧${tool.waterAmount}`;
    } else if (tool.toolType === 'spear' && (tool.poisonCharges || 0) > 0) {
      lbl = `${lbl} ☠${tool.poisonCharges}`;
    }
    return { occupied: true, kind: 'tool', tool, label: lbl };
  }

  const pinned = state.handItem[side];
  if (pinned && (state.inventory[pinned] || 0) > 0) {
    return { occupied: true, kind: 'item', itemName: pinned, label: shortLabel(pinned) };
  }

  if (!hasAnyPack(state)) {
    const resCount = getTotalResources();
    const otherSide = side === 'L' ? 'R' : 'L';
    const otherSlot = otherSide === 'L' ? 'handL' : 'handR';
    const otherHasTool = state.tools.some((t) => t.slot === otherSlot);
    const otherPinned = state.handItem[otherSide];

    const entries = Object.entries(state.inventory).filter(([, c]) => c > 0);
    if (!entries.length) return { occupied: false, kind: 'empty', label: 'Пусто' };

    const carriedHere =
      side === 'R'
        ? resCount >= 1 && (!otherPinned || resCount > Math.min(2, state.inventory[otherPinned] || 0))
        : otherHasTool
          ? resCount >= 1
          : otherPinned
            ? resCount > Math.min(2, state.inventory[otherPinned] || 0)
            : resCount >= 3;

    if (carriedHere) {
      const alt = entries.find(([k]) => k !== otherPinned);
      const chosen = alt ? alt[0] : entries[0][0];
      return { occupied: true, kind: 'carry', itemName: chosen, label: shortLabel(chosen) };
    }
  }

  return { occupied: false, kind: 'empty', label: 'Пусто' };
}

export function updateHandsUI({ state, btnL, btnR, btnShoot, btnTorch, btnDrink, getTotalResources }) {
  for (const [side, btn] of [['L', btnL], ['R', btnR]]) {
    const info = getHandVisualState(side, state, getTotalResources);
    btn.classList.toggle('occupied', info.occupied);
    const iconSpan = btn.querySelector('.hand-icon');
    const lblSpan = btn.querySelector('.hand-label');
    iconSpan.innerHTML = info.occupied ? FIST_SVG : PALM_SVG;
    lblSpan.textContent = info.label;
  }

  const bowInHand = state.tools.find(
    (t) => t.toolType === 'bow' && (t.slot === 'handL' || t.slot === 'handR')
  );
  if (bowInHand) {
    const pArrows = state.inventory['Отравленная стрела'] || 0;
    const rArrows = state.inventory['Стрела'] || 0;
    btnShoot.textContent = pArrows > 0 ? `Выстрел ☠ (${pArrows})` : `Выстрел (${rArrows})`;
    btnShoot.classList.toggle('poisoned', pArrows > 0);
    btnShoot.classList.remove('hidden');
  } else {
    btnShoot.classList.add('hidden');
  }

  if (btnTorch) {
    const torchInHand = state.tools.find(
      (t) => t.toolType === 'torch' && (t.slot === 'handL' || t.slot === 'handR')
    );
    if (torchInHand) {
      const pct = Math.round((torchInHand.fuel / torchInHand.maxFuel) * 100);
      btnTorch.textContent = torchInHand.lit ? `Потушить (${pct}%)` : `Зажечь факел`;
      btnTorch.classList.toggle('lit', !!torchInHand.lit);
      btnTorch.classList.remove('hidden');
    } else {
      btnTorch.classList.add('hidden');
    }
  }

  if (btnDrink) {
    const filled = state.tools.filter((t) => t.toolType === 'vessel' && (t.waterAmount || 0) > 0);
    filled.sort((a, b) => {
      const aClean = a.waterType === 'clean' ? 1 : 0;
      const bClean = b.waterType === 'clean' ? 1 : 0;
      if (bClean !== aClean) return bClean - aClean;
      const aHand = a.slot === 'handL' || a.slot === 'handR' ? 1 : 0;
      const bHand = b.slot === 'handL' || b.slot === 'handR' ? 1 : 0;
      return bHand - aHand;
    });
    const best = filled[0];
    if (best) {
      const isClean = best.waterType === 'clean';
      btnDrink.textContent = isClean
        ? `Попить 💧 ${best.waterAmount}/${best.maxWater || 2}`
        : `Сырая 💧 ${best.waterAmount}/${best.maxWater || 2}`;
      btnDrink.classList.toggle('raw', !isClean);
      btnDrink.classList.remove('hidden');
    } else {
      btnDrink.classList.add('hidden');
    }
  }
}

export function openHandPicker(side, ctx) {
  const {
    state,
    BELT_TOOLS,
    PACK_TOOLS,
    EDIBLE_ITEMS,
    HEAL_ITEMS = {},
    getTotalResources,
    getToolsInSlot,
    openActionMenu,
    equipToolToHand,
    eatItem,
    applyTreatment = null,
    drinkFromVessel,
    launchArrow,
    toggleTorch,
    extinguishTorch,
    dropTool,
    dropResource,
    syncPlayerVisuals,
    showToast,
    deployPackedShelter,
    coatSpearWithPoison,
    getSharpenInfo = null,
    getUpgradeInfo = null,
    sharpenTool = null,
    upgradeTool = null,
    openInventory,
  } = ctx;

  const slot = side === 'L' ? 'handL' : 'handR';
  const sideName = side === 'L' ? 'Левая рука' : 'Правая рука';
  const hasPack = hasAnyPack(state);
  const current = getHandVisualState(side, state, getTotalResources);
  const actions = [];

  if (current.kind === 'tool') {
    const t = current.tool;

    if (t.toolType === 'torch') {
      const pct = Math.round((t.fuel / t.maxFuel) * 100);
      actions.push({
        label: t.lit ? 'Потушить факел' : 'Зажечь факел',
        hint: t.lit ? `горит · ${pct}%` : 'огонь',
        accent: !t.lit,
        run: () => toggleTorch(t),
      });
    }

    if (t.toolType === 'bow') {
      const pArrows = state.inventory['Отравленная стрела'] || 0;
      const rArrows = state.inventory['Стрела'] || 0;
      if (pArrows > 0) {
        actions.push({
          label: 'Выстрел ☠',
          hint: `яд.стрел: ${pArrows}`,
          accent: true,
          run: () => launchArrow(t, 'poison'),
        });
      } else if (rArrows > 0) {
        actions.push({
          label: 'Выстрелить',
          hint: `стрел: ${rArrows}`,
          accent: true,
          run: () => launchArrow(t, 'normal'),
        });
      }
      actions.push({
        label: 'Убрать за спину',
        hint: 'без лямки',
        run: () => {
          if (getToolsInSlot('bow_back').length >= 1) return showToast('За спиной уже есть лук');
          t.slot = 'bow_back';
          syncPlayerVisuals();
        },
      });
    }

    if (t.toolType === 'spear' && coatSpearWithPoison) {
      const bestPoison = [
        ['Змеиный яд', 'Яд змеи ☠', '5 ударов'],
        ['Мухомор', 'Мухомор ☠', '3 удара'],
        ['Волчья ягода', 'Волчья ягода ☠', '2 удара'],
      ].find(([src]) => (state.inventory[src] || 0) > 0);
      if (bestPoison) {
        actions.push({
          label: `Намазать: ${bestPoison[1]}`,
          hint: bestPoison[2],
          accent: true,
          run: () => coatSpearWithPoison(t, bestPoison[0]),
        });
      }
    }

    // Быстрая заточка и апгрейд прямо из руки
    if (getSharpenInfo && sharpenTool) {
      const sh = getSharpenInfo(t);
      if (sh && sh.supported && sh.needed) {
        actions.push({
          label: 'Заточить кромку',
          hint: sh.hasMats ? sh.hint : 'нужен камень',
          accent: sh.hasMats && t.durability <= Math.ceil(t.maxDurability * 0.45),
          run: () => sharpenTool(t),
        });
      }
    }
    if (getUpgradeInfo && upgradeTool) {
      const up = getUpgradeInfo(t);
      if (up && !up.maxed && up.hasMats) {
        actions.push({
          label: `Улучшить до +${up.nextLvl}`,
          hint: up.hint,
          accent: true,
          run: () => upgradeTool(t),
        });
      }
    }

    if (t.toolType === 'vessel' && t.waterAmount > 0) {
      actions.push({
        label: t.waterType === 'clean' ? 'Попить воды' : 'Попить сырой',
        hint: `${t.waterAmount}/${t.maxWater}`,
        accent: t.waterType === 'clean',
        run: () => drinkFromVessel(t),
      });
      actions.push({
        label: 'Вылить воду',
        hint: 'освободить',
        run: () => {
          t.waterAmount = 0;
          t.waterType = 'empty';
          showToast('Вода вылита');
          syncPlayerVisuals();
        },
      });
    }

    if (BELT_TOOLS.has(t.toolType) && state.hasBelt) {
      actions.push({
        label: 'На пояс',
        hint: `${getToolsInSlot('belt').length}/2`,
        run: () => {
          if (getToolsInSlot('belt').length >= 2) return showToast('На поясе нет места');
          if (t.toolType === 'torch' && t.lit) extinguishTorch(t, true);
          t.slot = 'belt';
          syncPlayerVisuals();
        },
      });
    }

    if (
      state.hasSling &&
      t.toolType !== 'filter' &&
      t.toolType !== 'bow' &&
      t.toolType !== 'vessel' &&
      t.toolType !== 'torch'
    ) {
      actions.push({
        label: 'На лямку',
        hint: `${getToolsInSlot('shoulder').length}/2`,
        run: () => {
          if (getToolsInSlot('shoulder').length >= 2) return showToast('На плече уже 2 орудия');
          t.slot = 'shoulder';
          syncPlayerVisuals();
        },
      });
    }

    if (PACK_TOOLS.has(t.toolType) && hasPack) {
      actions.push({
        label: 'Убрать в рюкзак',
        hint: 'освободить руку',
        run: () => {
          if (t.toolType === 'torch' && t.lit) extinguishTorch(t, true);
          t.slot = 'pack';
          syncPlayerVisuals();
        },
      });
    }

    actions.push({
      label: 'На землю',
      hint: shortLabel(t.name),
      run: () => dropTool(t),
    });
  } else if (current.kind === 'item' || current.kind === 'carry') {
    const name = current.itemName;
    if (HEAL_ITEMS[name] && applyTreatment) {
      actions.push({
        label: `Применить: ${shortLabel(name)}`,
        hint: 'лечение',
        accent: true,
        run: () => applyTreatment(name),
      });
    }
    if (EDIBLE_ITEMS[name]) {
      actions.push({
        label: `Съесть: ${shortLabel(name)}`,
        hint: 'из руки',
        accent: true,
        run: () => eatItem(name),
      });
    }
    if (name === 'Сложенный шалаш' && deployPackedShelter) {
      actions.push({
        label: 'Разложить шалаш',
        hint: 'укрытие',
        accent: true,
        run: () => deployPackedShelter(),
      });
    }
    if (hasPack) {
      actions.push({
        label: 'Убрать в рюкзак',
        hint: 'освободить руку',
        accent: true,
        run: () => {
          state.handItem[side] = null;
          syncPlayerVisuals();
          showToast(`«${name}» убрано в рюкзак`);
        },
      });
    }
    actions.push({
      label: 'На землю',
      hint: `${shortLabel(name)} −1`,
      run: () => dropResource(name),
    });
  }

  const otherTools = state.tools.filter((t) => t.slot !== slot);
  for (const t of otherTools) {
    let extra = `кач. ${t.quality}%`;
    if (t.toolType === 'vessel') {
      extra =
        t.waterAmount > 0
          ? `${t.waterType === 'clean' ? 'чист.' : 'сыр.'} ${t.waterAmount}/${t.maxWater}`
          : 'пустой';
    } else if (t.toolType === 'torch') {
      extra = `${t.lit ? 'горит' : 'потушен'} · ${Math.round((t.fuel / t.maxFuel) * 100)}%`;
    } else if (t.toolType === 'spear' && (t.poisonCharges || 0) > 0) {
      extra = `яд ☠${t.poisonCharges}`;
    }
    actions.push({
      label: `Взять: ${shortLabel(t.name)}`,
      hint: extra,
      run: () => equipToolToHand(t, side),
    });
  }

  if (openInventory) {
    actions.push({
      label: 'Рюкзак и еда',
      hint: 'все вещи',
      run: () => openInventory(),
    });
  }

  const sub =
    current.kind === 'tool'
      ? `В руке: ${current.tool.name}`
      : current.occupied
        ? `В руке: ${current.itemName}`
        : 'Ладонь свободна — выбери орудие или открой рюкзак';

  openActionMenu(sideName, sub, actions);
}