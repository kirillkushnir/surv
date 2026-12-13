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

function buildCharacterSvg(state, getToolsInSlot) {
  const hasL = state.tools.some((t) => t.slot === 'handL') || !!state.handItem.L;
  const hasR = state.tools.some((t) => t.slot === 'handR') || !!state.handItem.R;
  const hasBowBack = getToolsInSlot('bow_back').length > 0;
  const hasPack = state.hasBackpack || state.hasBigBackpack;
  const hasRoll = state.hasBigBackpack && (state.inventory['Сложенный шалаш'] || 0) > 0;

  return `
    <svg viewBox="0 0 110 140" class="char-doll-svg" aria-hidden="true">
      ${state.hasFurCloak ? `<path d="M 30 39 Q 55 32 80 39 L 87 86 Q 55 96 23 86 Z" fill="#6b4c34" stroke="#c8ab7e" stroke-width="1.4"/>` : ''}
      ${hasPack ? `<rect x="${state.hasBigBackpack ? 22 : 28}" y="${state.hasBigBackpack ? 34 : 44}" width="${state.hasBigBackpack ? 66 : 54}" height="${state.hasBigBackpack ? 52 : 38}" rx="8" fill="${state.hasBigBackpack ? '#4d5c3b' : '#735238'}" stroke="rgba(255,255,255,0.28)" stroke-width="1.5"/>` : ''}
      ${hasRoll ? `<rect x="24" y="25" width="62" height="11" rx="5" fill="#6b7f48" stroke="#cab287" stroke-width="1.2"/>` : ''}
      ${hasBowBack ? `<path d="M 78 24 Q 96 64 78 106" fill="none" stroke="#c89e6b" stroke-width="3" stroke-linecap="round"/><line x1="78" y1="24" x2="78" y2="106" stroke="#d8c9a8" stroke-width="1"/>` : ''}
      <circle cx="55" cy="24" r="12" fill="#d9b391" stroke="rgba(255,255,255,0.25)" stroke-width="1.4"/>
      <rect x="37" y="40" width="36" height="44" rx="7" fill="#4f5d47" stroke="rgba(255,255,255,0.22)" stroke-width="1.4"/>
      ${state.hasFurCloak ? `<path d="M 33 41 Q 55 51 77 41 L 75 50 Q 55 59 35 50 Z" fill="#7a573c" stroke="#d6bc92" stroke-width="1"/>` : ''}
      ${state.hasSling ? `<line x1="40" y1="42" x2="70" y2="82" stroke="#d6be90" stroke-width="4.5" stroke-linecap="round"/>` : ''}
      ${state.hasFrontPack ? `<rect x="42" y="48" width="26" height="24" rx="5" fill="#826040" stroke="#e2cca2" stroke-width="1.5"/>` : ''}
      ${state.hasBelt ? `<rect x="35" y="75" width="40" height="8" rx="3" fill="#6e482b" stroke="#e2cca2" stroke-width="1.2"/>` : ''}
      <rect x="21" y="42" width="12" height="38" rx="5" fill="#475440"/>
      <rect x="77" y="42" width="12" height="38" rx="5" fill="#475440"/>
      <circle cx="27" cy="84" r="6" fill="${hasL ? '#9cd179' : '#d9b391'}" stroke="rgba(255,255,255,0.4)" stroke-width="1.2"/>
      <circle cx="83" cy="84" r="6" fill="${hasR ? '#9cd179' : '#d9b391'}" stroke="rgba(255,255,255,0.4)" stroke-width="1.2"/>
      <rect x="40" y="86" width="12" height="42" rx="5" fill="#383a36"/>
      <rect x="58" y="86" width="12" height="42" rx="5" fill="#383a36"/>
    </svg>
  `;
}

export function createRadialInventoryUI(ctx) {
  const {
    panelEl,
    state,
    BELT_TOOLS,
    PACK_TOOLS,
    EDIBLE_ITEMS,
    HEAL_ITEMS = {},
    getTotalResources,
    getResourceCapacity,
    getToolsInSlot,
    equipToolToHand,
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
    getSharpenInfo = null,
    getUpgradeInfo = null,
    sharpenTool = null,
    upgradeTool = null,
    syncPlayerVisuals,
    showToast,
  } = ctx;

  let activeSlot = 'bag'; // 'handL' | 'handR' | 'belt' | 'sling' | 'back' | 'bag'
  let bagFilter = 'all';  // 'all' | 'food' | 'combat' | 'res'

  panelEl.addEventListener('click', (e) => {
    if (e.target === panelEl) close();
  });

  function close() {
    panelEl.classList.add('hidden');
  }

  function open(initialSlot = 'bag') {
    activeSlot = initialSlot;
    panelEl.classList.remove('hidden');
    render();
  }

  function refresh() {
    if (!panelEl.classList.contains('hidden')) render();
  }

  function shortToolName(tool) {
    if (!tool) return 'пусто';
    const lvl = tool.upgradeLvl ? `+${tool.upgradeLvl}` : '';
    const isBone = tool.materialTag === 'bone' || (tool.name && tool.name.includes('Кост'));
    const short = {
      axe: `Топор${lvl}`,
      knife: `${isBone ? 'К.нож' : 'Нож'}${lvl}`,
      bow: `Лук${lvl}`,
      rod: 'Удочка',
      spear: tool.poisonCharges > 0 ? `Копьё ☠${tool.poisonCharges}` : `${isBone ? 'К.копьё' : 'Копьё'}${lvl}`,
      filter: 'Фильтр',
      vessel: tool.waterAmount > 0 ? `Сосуд 💧${tool.waterAmount}` : 'Сосуд',
      torch: tool.lit ? 'Факел 🔥' : 'Факел',
    };
    return short[tool.toolType] || tool.name;
  }

  function renderToolRow(tool, container) {
    const slotNames = {
      handL: 'Лев. рука',
      handR: 'Пр. рука',
      belt: 'Пояс',
      shoulder: 'Лямка',
      bow_back: 'За спиной',
      pack: 'В рюкзаке',
    };

    let meta = `${slotNames[tool.slot]} · Кач. ${tool.quality}% · Прочн. ${tool.durability}/${tool.maxDurability}`;
    if (tool.toolType === 'vessel') {
      meta +=
        tool.waterAmount > 0
          ? ` · ${tool.waterType === 'clean' ? 'Чистая' : 'Сырая'} ${tool.waterAmount}/${tool.maxWater}`
          : ' · Пустой';
    }
    if (tool.toolType === 'spear' && (tool.poisonCharges || 0) > 0) {
      meta += ` · Яд ☠${tool.poisonCharges}`;
    }

    const row = document.createElement('div');
    row.className = 'inv-item';
    row.innerHTML = `<div><div>${tool.name}</div><div class="inv-meta">${meta}</div></div>`;

    const btns = document.createElement('div');
    btns.className = 'btn-group';
    btns.style.flexWrap = 'wrap';
    btns.style.justifyContent = 'flex-end';

    const addBtn = (text, fn, drop = false) => {
      const b = document.createElement('button');
      b.className = drop ? 'inv-drop-btn' : 'inv-use-btn';
      b.textContent = text;
      b.onclick = () => {
        const keepClosed = fn();
        if (!keepClosed) render();
      };
      btns.appendChild(b);
    };

    if (tool.toolType === 'vessel' && tool.waterAmount > 0) {
      addBtn('Попить', () => drinkFromVessel(tool));
    }
    if (tool.toolType === 'torch' && (tool.slot === 'handL' || tool.slot === 'handR')) {
      addBtn(tool.lit ? 'Потушить' : 'Зажечь', () => toggleTorch(tool));
    }
    if (tool.toolType === 'spear') {
      const bestPoison = ['Змеиный яд', 'Мухомор', 'Волчья ягода'].find((p) => (state.inventory[p] || 0) > 0);
      if (bestPoison) addBtn('Яд ☠', () => coatSpearWithPoison(tool, bestPoison));
    }
    if (tool.toolType === 'bow') {
      const arrows = (state.inventory['Отравленная стрела'] || 0) + (state.inventory['Стрела'] || 0);
      addBtn(`Выстрел (${arrows})`, () => {
        close();
        launchArrow(tool);
        return true;
      });
      if (tool.slot !== 'bow_back') {
        addBtn('За спину', () => {
          if (getToolsInSlot('bow_back').length >= 1) return showToast('За спиной уже есть лук');
          tool.slot = 'bow_back';
          syncPlayerVisuals();
        });
      }
    }

    // Заточка и апгрейд орудий
    if (getSharpenInfo && sharpenTool) {
      const sh = getSharpenInfo(tool);
      if (sh && sh.supported && sh.needed) {
        addBtn('Точить', () => {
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
        addBtn(`Апгрейд +${up.nextLvl}`, () => {
          if (upgradeTool(tool)) {
            close();
            return true;
          }
        });
      }
    }

    if (tool.slot !== 'handR') addBtn('В пр. руку', () => equipToolToHand(tool, 'R'));
    if (tool.slot !== 'handL') addBtn('В лев. руку', () => equipToolToHand(tool, 'L'));

    if (BELT_TOOLS.has(tool.toolType) && state.hasBelt && tool.slot !== 'belt') {
      addBtn('На пояс', () => {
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
      addBtn('На лямку', () => {
        if (getToolsInSlot('shoulder').length >= 2) return showToast('На лямке уже 2 инструмента');
        tool.slot = 'shoulder';
        syncPlayerVisuals();
      });
    }
    if (
      PACK_TOOLS.has(tool.toolType) &&
      (state.hasBackpack || state.hasBigBackpack || state.hasFrontPack) &&
      tool.slot !== 'pack'
    ) {
      addBtn('В рюкзак', () => {
        if (tool.toolType === 'torch' && tool.lit) extinguishTorch(tool, true);
        tool.slot = 'pack';
        syncPlayerVisuals();
      });
    }

    addBtn('Бросить', () => dropTool(tool), true);

    row.appendChild(btns);
    container.appendChild(row);
  }

  function render() {
    const totalRes = getTotalResources();
    const cap = getResourceCapacity();
    const beltTools = getToolsInSlot('belt');
    const slingTools = getToolsInSlot('shoulder');
    const backBows = getToolsInSlot('bow_back');
    const toolL = state.tools.find((t) => t.slot === 'handL');
    const toolR = state.tools.find((t) => t.slot === 'handR');

    const backPackLabel = state.hasBigBackpack
      ? 'Походный (44)'
      : state.hasBackpack
        ? 'Плетёный (24)'
        : 'Нет рюкзака';
    const frontLabel = state.hasFrontPack ? ' + Нагрудный (16)' : '';
    const cloakLabel = state.hasFurCloak ? ' · Накидка' : '';

    panelEl.innerHTML = `
      <div class="radial-card inv-radial-card">
        <div class="radial-top">
          <div>
            <div class="panel-title">Снаряжение</div>
            <div class="panel-sub">${backPackLabel}${frontLabel}${cloakLabel} · Вещи: ${totalRes}/${cap}</div>
          </div>
          <button id="ri-close" class="icon-btn">✕</button>
        </div>
        <div id="ri-stage" class="wheel-stage inv-wheel-stage">
          <div class="char-hub">${buildCharacterSvg(state, getToolsInSlot)}</div>
        </div>
        <div id="ri-detail" class="ri-detail"></div>
      </div>
    `;

    panelEl.querySelector('#ri-close').onclick = close;
    const stage = panelEl.querySelector('#ri-stage');
    const detailEl = panelEl.querySelector('#ri-detail');

    const slotNodes = [
      {
        id: 'sling',
        angle: -128,
        title: 'Лямка',
        sub: state.hasSling ? `${slingTools.length}/2` : 'нет',
        active: state.hasSling && slingTools.length > 0,
      },
      {
        id: 'back',
        angle: -52,
        title: 'Спина',
        sub: backBows[0] ? 'Лук' : state.hasFurCloak ? 'Накидка' : state.hasBigBackpack ? 'Походн.' : state.hasBackpack ? 'Рюкзак' : 'пусто',
        active: !!backBows[0] || state.hasBackpack || state.hasBigBackpack || !!state.hasFurCloak,
      },
      {
        id: 'handR',
        angle: 0,
        title: 'Пр. рука',
        sub: toolR ? shortToolName(toolR) : state.handItem.R ? state.handItem.R.slice(0, 7) : 'пусто',
        active: !!toolR || !!state.handItem.R,
      },
      {
        id: 'bag',
        angle: 55,
        title: state.hasFrontPack ? 'Рюкзаки' : 'Рюкзак',
        sub: `${totalRes}/${cap}`,
        active: totalRes > 0 || state.hasFrontPack,
      },
      {
        id: 'belt',
        angle: 125,
        title: 'Пояс',
        sub: state.hasBelt ? `${beltTools.length}/2` : 'нет',
        active: state.hasBelt && beltTools.length > 0,
      },
      {
        id: 'handL',
        angle: 180,
        title: 'Лев. рука',
        sub: toolL ? shortToolName(toolL) : state.handItem.L ? state.handItem.L.slice(0, 7) : 'пусто',
        active: !!toolL || !!state.handItem.L,
      },
    ];

    const r = 108;
    for (const node of slotNodes) {
      const rad = (node.angle * Math.PI) / 180;
      const x = Math.cos(rad) * r;
      const y = Math.sin(rad) * r;

      const btn = document.createElement('button');
      btn.className = `wheel-node inv-slot-node ${node.active ? 'can-craft' : ''} ${activeSlot === node.id ? 'selected' : ''}`;
      btn.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      btn.innerHTML = `<span class="wheel-lbl">${node.title}</span><span class="wheel-sub">${node.sub}</span>`;
      btn.onclick = () => {
        activeSlot = node.id;
        render();
      };
      stage.appendChild(btn);
    }

    renderSlotDetail(detailEl);
  }

  function renderSlotDetail(detailEl) {
    detailEl.innerHTML = '';

    if (activeSlot === 'bag') {
      const filterRow = document.createElement('div');
      filterRow.className = 'tab-row';
      filterRow.style.marginBottom = '8px';
      for (const [fid, flbl] of [['all', 'Все'], ['food', 'Еда'], ['combat', 'Бой/Мед'], ['res', 'Ресурсы']]) {
        const b = document.createElement('button');
        b.className = `tab-btn ${bagFilter === fid ? 'active' : ''}`;
        b.textContent = flbl;
        b.onclick = () => {
          bagFilter = fid;
          render();
        };
        filterRow.appendChild(b);
      }
      detailEl.appendChild(filterRow);

      const list = document.createElement('div');
      list.className = 'inv-list';
      list.style.maxHeight = '29vh';

      const packTools = getToolsInSlot('pack');
      if (bagFilter === 'all' && packTools.length > 0) {
        for (const t of packTools) renderToolRow(t, list);
      }

      let entries = Object.entries(state.inventory).filter(([, c]) => c > 0);
      if (bagFilter === 'food') entries = entries.filter(([k]) => FOOD_KEYS.has(k));
      else if (bagFilter === 'combat') entries = entries.filter(([k]) => COMBAT_MED_KEYS.has(k));
      else if (bagFilter === 'res') entries = entries.filter(([k]) => !FOOD_KEYS.has(k) && !COMBAT_MED_KEYS.has(k));

      if (!entries.length && (!packTools.length || bagFilter !== 'all')) {
        list.innerHTML = '<div class="inv-item">В этом разделе пусто</div>';
      }

      for (const [name, count] of entries) {
        const row = document.createElement('div');
        row.className = 'inv-item';

        let extraMeta = '';
        if (name === 'Сырая рыба' && state.rawFish.length > 0) {
          const minF = Math.ceil(Math.min(...state.rawFish));
          const warn = minF < 35;
          extraMeta = `<div id="raw-fish-freshness" class="inv-meta" style="${warn ? 'color:#f2957c' : ''}">Свежесть: ${minF}% ${warn ? '— скоро испортится!' : ''}</div>`;
        } else if (name === 'Испорченная рыба') {
          extraMeta = `<div class="inv-meta" style="color:#f2957c">Опасно есть · годится на наживку</div>`;
        } else if (HEAL_ITEMS[name]) {
          const h = HEAL_ITEMS[name];
          const p = [];
          if (h.bleed) p.push(`кровь −${h.bleed}`);
          if (h.injury) p.push(`ушиб −${h.injury}`);
          if (h.health) p.push(`+${h.health} HP`);
          extraMeta = `<div class="inv-meta" style="color:#a9de87">Лечение: ${p.join(' · ')}</div>`;
        } else if (name === 'Сырая шкура') {
          extraMeta = `<div class="inv-meta">Выделай на сушилке для меховой накидки и апгрейдов</div>`;
        }

        row.innerHTML = `<div><div>${name} × ${count}</div>${extraMeta}</div>`;
        const btns = document.createElement('div');
        btns.className = 'btn-group';

        if (HEAL_ITEMS[name] && applyTreatment) {
          const btnHeal = document.createElement('button');
          btnHeal.className = 'inv-use-btn';
          btnHeal.textContent = 'Применить';
          btnHeal.onclick = () => {
            applyTreatment(name);
            render();
          };
          btns.appendChild(btnHeal);
        }
        if (EDIBLE_ITEMS[name]) {
          const btn = document.createElement('button');
          btn.className = 'inv-use-btn';
          btn.textContent = 'Съесть';
          btn.onclick = () => {
            eatItem(name);
            render();
          };
          btns.appendChild(btn);
        }
        if (name === 'Сложенный шалаш') {
          const btnDep = document.createElement('button');
          btnDep.className = 'inv-use-btn';
          btnDep.textContent = 'Разложить';
          btnDep.onclick = () => {
            close();
            deployPackedShelter();
          };
          btns.appendChild(btnDep);
        }

        const dropBtn = document.createElement('button');
        dropBtn.className = 'inv-drop-btn';
        dropBtn.textContent = 'На землю';
        dropBtn.onclick = () => {
          dropResource(name);
          render();
        };
        btns.appendChild(dropBtn);

        row.appendChild(btns);
        list.appendChild(row);
      }

      detailEl.appendChild(list);
      return;
    }

    const list = document.createElement('div');
    list.className = 'inv-list';
    list.style.maxHeight = '31vh';

    const headers = {
      handL: 'Левая рука',
      handR: 'Правая рука',
      belt: state.hasBelt ? 'Пояс (до 2 предметов)' : 'Пояс не скрафчен — сделай в «Крафте»',
      sling: state.hasSling ? 'Лямка на плече (до 2 орудий)' : 'Лямка не скрафчена — сделай в «Крафте»',
      back: 'Спина (лук, рюкзак и накидка)',
    };

    const lbl = document.createElement('div');
    lbl.className = 'section-label';
    lbl.textContent = headers[activeSlot];
    list.appendChild(lbl);

    const slotKeyMap = {
      handL: 'handL',
      handR: 'handR',
      belt: 'belt',
      sling: 'shoulder',
      back: 'bow_back',
    };
    const slotKey = slotKeyMap[activeSlot];
    const inSlot = getToolsInSlot(slotKey);

    if (inSlot.length > 0) {
      for (const t of inSlot) renderToolRow(t, list);
    } else if (activeSlot === 'handL' || activeSlot === 'handR') {
      const side = activeSlot === 'handL' ? 'L' : 'R';
      const item = state.handItem[side];
      if (item && (state.inventory[item] || 0) > 0) {
        const r = document.createElement('div');
        r.className = 'inv-item';
        r.innerHTML = `<div><div>${item}</div><div class="inv-meta">Держишь в руке</div></div>`;
        const b = document.createElement('button');
        b.className = 'inv-drop-btn';
        b.textContent = 'Убрать';
        b.onclick = () => {
          state.handItem[side] = null;
          syncPlayerVisuals();
          render();
        };
        r.appendChild(b);
        list.appendChild(r);
      } else {
        const empty = document.createElement('div');
        empty.className = 'inv-item';
        empty.textContent = 'Рука свободна — можно сразу взять любой инструмент ниже';
        list.appendChild(empty);
      }
    } else if (activeSlot === 'back') {
      const cloakTxt = state.hasFurCloak
        ? 'На плечах: Меховая накидка (защита от холода и дождя)'
        : 'Накидки нет — выделай шкуры на сушилке и сшей в «Крафте»';
      const info = document.createElement('div');
      info.className = 'inv-item';
      info.innerHTML = `<div><div>${
        state.hasBigBackpack
          ? 'Большой походный рюкзак (44 места)'
          : state.hasBackpack
            ? 'Плетёный рюкзак (24 места)'
            : 'Рюкзака на спине нет'
      }</div><div class="inv-meta">${cloakTxt}</div></div>`;
      list.appendChild(info);
    } else {
      const empty = document.createElement('div');
      empty.className = 'inv-item';
      empty.textContent = 'Слот пуст';
      list.appendChild(empty);
    }

    const others = state.tools.filter((t) => t.slot !== slotKey);
    if (others.length > 0) {
      const lbl2 = document.createElement('div');
      lbl2.className = 'section-label';
      lbl2.textContent = 'Другие инструменты (переместить в 1 тап)';
      list.appendChild(lbl2);
      for (const t of others) renderToolRow(t, list);
    }

    detailEl.appendChild(list);
  }

  return { open, refresh, close };
}