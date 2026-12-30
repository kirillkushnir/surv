// === ТЕМПЕРАТУРА ТЕЛА, ТРАВМЫ, КРОВОТЕЧЕНИЕ, ЛЕЧЕБНЫЕ ТРАВЫ И HUD-СТАТУСЫ (v1.5) ===

const BIOME_TEMP_OFFSET = {
  birch_grove: 1.5,
  river_lake: -0.5,
  swamp: -2.0,
  rocky_hills: -3.2,
  taiga: -4.2,
};

import { getSpoiledScentInfo } from './barkSystem.js';

export const HEAL_ITEMS = {
  'Подорожник': {
    bleed: 28,
    injury: 22,
    health: 8,
    msg: 'Лист подорожника приложен к ране (кровотечение слабеет, +здоровье)',
  },
  'Тысячелистник': {
    bleed: 45,
    injury: 14,
    health: 6,
    msg: 'Тысячелистник помог остановить кровь (+здоровье)',
  },
  'Бинт из коры': {
    bleed: 85,
    injury: 20,
    health: 4,
    msg: 'Рана туго перевязана — кровотечение остановлено',
  },
  'Травяная припарка': {
    bleed: 100,
    injury: 90,
    health: 22,
    warmth: 0.45,
    msg: 'Тёплая травяная припарка заживила раны и сняла боль (++здоровье)',
  },
};

export function createSurvivalSystem(ctx) {
  const {
    state,
    world,
    clamp,
    showToast,
    openActionMenu,
    updateInventoryBadge,
    syncPlayerVisuals,
    playerAnim,
    getRainIntensity,
    getHandTorch,
    isUnderCanopy,
    isSleeping,
    damagePlayer,
  } = ctx;

  // Инициализация новых полей состояния (безопасно для старых сейвов)
  if (typeof state.bodyTemp !== 'number') state.bodyTemp = 36.6;
  if (typeof state.bleeding !== 'number') state.bleeding = 0;
  if (typeof state.injury !== 'number') state.injury = 0;
  if (typeof state.hasFurCloak !== 'boolean') state.hasFurCloak = false;

  let ambientTemp = 16;
  let warnColdCd = 0;
  let warnBleedCd = 0;
  let uiTick = 0;

  // === ВСТРОЕННЫЙ КОМПАКТНЫЙ HUD-ИНДИКАТОР И ВИЗУАЛЬНЫЕ ОВЕРЛЕИ ===
  function injectStyles() {
    if (document.getElementById('wild-survival-styles')) return;
    const style = document.createElement('style');
    style.id = 'wild-survival-styles';
    style.textContent = `
      #surv-hud-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
        pointer-events: auto;
      }
      .surv-chip {
        border: 1px solid rgba(255,255,255,0.14);
        background: rgba(15, 20, 18, 0.62);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        color: #e2e8e5;
        font: 600 10px/1 system-ui, -apple-system, sans-serif;
        letter-spacing: 0.04em;
        padding: 4px 7px;
        border-radius: 3px;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 4px;
        transition: background 0.18s, border-color 0.18s, transform 0.12s;
      }
      .surv-chip:active { transform: scale(0.95); }
      .surv-chip.cold { border-color: rgba(120, 190, 240, 0.55); color: #bfe6ff; background: rgba(14, 30, 44, 0.78); }
      .surv-chip.warm { border-color: rgba(235, 168, 86, 0.55); color: #ffe0b5; }
      .surv-chip.danger { border-color: rgba(196, 48, 42, 0.85); color: #ffd4d0; background: rgba(68, 16, 16, 0.84); animation: survPulse 1.3s infinite; }
      .surv-chip.injury { border-color: rgba(226, 170, 74, 0.72); color: #ffebbd; background: rgba(54, 38, 14, 0.82); }
      .surv-chip.hidden { display: none; }
      @keyframes survPulse {
        0%, 100% { box-shadow: 0 0 0 0 rgba(196, 48, 42, 0.45); }
        50% { box-shadow: 0 0 0 4px rgba(196, 48, 42, 0); }
      }
      #cold-vignette {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 6;
        opacity: 0;
        transition: opacity 0.4s;
        background: radial-gradient(circle at center, rgba(110,185,245,0) 56%, rgba(92,168,235,0.42) 100%);
      }
      #bleed-vignette {
        position: fixed;
        inset: 0;
        pointer-events: none;
        z-index: 7;
        opacity: 0;
        transition: opacity 0.3s;
        background: radial-gradient(circle at center, rgba(180,20,20,0) 60%, rgba(185,28,28,0.46) 100%);
      }
    `;
    document.head.appendChild(style);
  }

  injectStyles();

  const coldVig = document.createElement('div');
  coldVig.id = 'cold-vignette';
  document.body.appendChild(coldVig);

  const bleedVig = document.createElement('div');
  bleedVig.id = 'bleed-vignette';
  document.body.appendChild(bleedVig);

  const hudBar = document.createElement('div');
  hudBar.id = 'surv-hud-bar';
  hudBar.innerHTML = `
    <button id="chip-temp" class="surv-chip" title="Температура тела и погода">36.6°</button>
    <button id="chip-bleed" class="surv-chip danger hidden" title="Кровотечение">Кровь</button>
    <button id="chip-injury" class="surv-chip injury hidden" title="Ушиб / растяжение">Травма</button>
    <button id="chip-scent" class="surv-chip injury hidden" title="Запах тухлятины привлекает хищников">Запах</button>
  `;
  const hudTlSlot = document.getElementById('hud-tl-status');
  if (hudTlSlot) {
    hudTlSlot.appendChild(hudBar);
  } else {
    document.body.appendChild(hudBar);
  }

  const chipTemp = hudBar.querySelector('#chip-temp');
  const chipBleed = hudBar.querySelector('#chip-bleed');
  const chipInjury = hudBar.querySelector('#chip-injury');
  const chipScent = hudBar.querySelector('#chip-scent');

  chipTemp.onclick = (e) => {
    e.stopPropagation();
    openStatusMenu();
  };
  chipBleed.onclick = (e) => {
    e.stopPropagation();
    openStatusMenu();
  };
  chipInjury.onclick = (e) => {
    e.stopPropagation();
    openStatusMenu();
  };
  chipScent.onclick = (e) => {
    e.stopPropagation();
    openStatusMenu();
  };

  function hasBurningFireNear(radius = 5.6) {
    let best = null;
    let bestD = radius;
    for (let i = 0; i < world.campfires.length; i++) {
      const f = world.campfires[i];
      if (f.fuel <= 0) continue;
      const d = Math.hypot(f.x - state.x, f.z - state.z);
      if (d < bestD) {
        bestD = d;
        best = { fire: f, dist: d };
      }
    }
    return best;
  }

  function hasShelterNear(radius = 2.6) {
    for (let i = 0; i < world.interactables.length; i++) {
      const o = world.interactables[i];
      if (o.kind === 'shelter' && Math.hypot(o.x - state.x, o.z - state.z) <= radius) {
        return true;
      }
    }
    return false;
  }

  function applyTrauma({ bleed = 0, injury = 0, reason = '' } = {}) {
    let changed = false;
    if (bleed > 0) {
      const prev = state.bleeding;
      state.bleeding = clamp(state.bleeding + bleed, 0, 100);
      if (prev <= 0 && state.bleeding > 0) changed = true;
    }
    if (injury > 0) {
      const prev = state.injury;
      state.injury = clamp(state.injury + injury, 0, 100);
      if (prev <= 0 && state.injury > 0) changed = true;
    }
    if (changed && reason) {
      showToast(reason);
    }
    syncHud();
  }

  function applyTreatment(itemName) {
    const eff = HEAL_ITEMS[itemName];
    if (!eff) return false;
    if ((state.inventory[itemName] || 0) <= 0) {
      showToast(`Нет предмета: ${itemName}`);
      return false;
    }
    if (state.bleeding <= 0 && state.injury <= 0 && state.stats.health >= 98) {
      showToast('Ты сейчас здоров — прибереги лекарство');
      return false;
    }

    state.inventory[itemName]--;
    if (eff.bleed) state.bleeding = clamp(state.bleeding - eff.bleed, 0, 100);
    if (eff.injury) state.injury = clamp(state.injury - eff.injury, 0, 100);
    if (eff.health) state.stats.health = clamp(state.stats.health + eff.health);
    if (eff.warmth) state.bodyTemp = Math.min(36.8, state.bodyTemp + eff.warmth);

    if (playerAnim) playerAnim.play('gather');
    updateInventoryBadge();
    syncPlayerVisuals();
    syncHud();
    showToast(eff.msg);
    return true;
  }

  function openStatusMenu() {
    if (isSleeping && isSleeping()) return;
    const actions = [];
    const scent = getSpoiledScentInfo(state);

    for (const [itemName, eff] of Object.entries(HEAL_ITEMS)) {
      const cnt = state.inventory[itemName] || 0;
      if (cnt <= 0) continue;
      const hintParts = [];
      if (eff.bleed) hintParts.push(`кровь −${eff.bleed}`);
      if (eff.injury) hintParts.push(`травма −${eff.injury}`);
      if (eff.health) hintParts.push(`+${eff.health} HP`);
      actions.push({
        label: `Применить: ${itemName} (${cnt})`,
        hint: hintParts.join(' · '),
        accent: state.bleeding > 0 || state.injury > 0,
        run: () => applyTreatment(itemName),
      });
    }

    if (state.bleeding > 0 && actions.length === 0) {
      actions.push({
        label: 'Прижать рану рукой',
        hint: 'ослабить кровотечение · 10 мин',
        staminaCost: 6,
        run: () => {
          state.bleeding = clamp(state.bleeding - 18, 0, 100);
          state.timeMinutes += 10;
          syncHud();
          showToast('Кровотечение чуть ослабло — найди подорожник, тысячелистник или скрафти бинт');
        },
      });
    }

    const lines = [
      `Тело: ${state.bodyTemp.toFixed(1)}°C`,
      `Воздух: ${Math.round(ambientTemp)}°C`,
      `Сырость: ${Math.round(state.wetness)}%`,
    ];
    if (state.hasFurCloak) lines.push('Меховая накидка');
    if (state.bleeding > 0) lines.push(`Кровотечение ${Math.ceil(state.bleeding)}%`);
    if (state.injury > 0) lines.push(`Ушиб ${Math.ceil(state.injury)}%`);
    if (scent.hasScent) lines.push('Запах (+45% чутья хищников)');

    if (actions.length === 0) {
      actions.push({
        label: scent.hasScent
          ? 'Запах тухлятины привлекает зверей'
          : state.bodyTemp < 35.6
            ? 'Подсказка: как согреться'
            : 'Самочувствие в норме',
        hint: scent.hasScent
          ? 'выложи тухлятину в ловушку или схрон'
          : state.bodyTemp < 35.6
            ? 'костёр / навес / накидка'
            : 'продолжить путь',
        run: () => {
          if (scent.hasScent) {
            showToast('Волки и медведи чуют тебя на 45% дальше — переложи тухлятину в ловушку или схрон');
          } else if (state.bodyTemp < 35.6) {
            showToast('Разожги костёр, укройся под навесом или скрафти меховую накидку из шкур');
          } else {
            showToast('Состояние организма стабильное');
          }
        },
      });
    }

    openActionMenu('Состояние организма', lines.join(' · '), actions);
  }

  function onSleep(hours, quality) {
    // Во сне в тепле тело согревается, а ушибы и мелкие раны заживают
    if (quality === 'shelter' || quality === 'campfire') {
      state.bodyTemp = Math.min(36.7, state.bodyTemp + hours * 0.45);
      state.wetness = clamp(state.wetness - hours * 22);
      state.injury = clamp(state.injury - hours * 14, 0, 100);
      if (state.bleeding > 0 && state.bleeding < 35) {
        state.bleeding = clamp(state.bleeding - hours * 8, 0, 100);
      }
    } else {
      state.injury = clamp(state.injury - hours * 6, 0, 100);
    }
    syncHud();
  }

  function syncHud() {
    const t = state.bodyTemp;
    const wetTxt = state.wetness > 25 ? ` · ${Math.round(state.wetness)}%` : '';
    const cloakTxt = state.hasFurCloak ? ' 🧥' : '';
    chipTemp.textContent = `${t.toFixed(1)}°${wetTxt}${cloakTxt}`;
    chipTemp.classList.toggle('cold', t < 35.6);
    chipTemp.classList.toggle('warm', t > 37.2);

    if (state.bleeding > 0.5) {
      chipBleed.textContent = `Кровь ${Math.ceil(state.bleeding)}%`;
      chipBleed.classList.remove('hidden');
    } else {
      chipBleed.classList.add('hidden');
    }

    if (state.injury > 0.5) {
      chipInjury.textContent = `Ушиб ${Math.ceil(state.injury)}%`;
      chipInjury.classList.remove('hidden');
    } else {
      chipInjury.classList.add('hidden');
    }

    const scent = getSpoiledScentInfo(state);
    if (scent.hasScent) {
      chipScent.textContent = 'Запах';
      chipScent.classList.remove('hidden');
    } else {
      chipScent.classList.add('hidden');
    }

    // Визуальные виньеты холода и кровопотери
    const coldAlpha = t < 35.6 ? Math.min(1, (35.6 - t) / 1.8) : 0;
    coldVig.style.opacity = coldAlpha.toFixed(2);

    const bleedAlpha = state.bleeding > 0 ? Math.min(0.95, 0.25 + (state.bleeding / 100) * 0.7) : 0;
    bleedVig.style.opacity = bleedAlpha.toFixed(2);
  }

  function update(dt) {
    if (warnColdCd > 0) warnColdCd -= dt;
    if (warnBleedCd > 0) warnBleedCd -= dt;

    const hour = (state.timeMinutes / 60) % 24;
    const rain = getRainIntensity ? getRainIntensity() : 0;
    const biome = world.getBiomeAt ? world.getBiomeAt(state.x, state.z) : { id: 'birch_grove' };
    const soil = world.getSoilAt(state.x, state.z);
    const fireNear = hasBurningFireNear(5.8);
    const sheltered =
      (isUnderCanopy && isUnderCanopy(state.x, state.z)) || hasShelterNear(2.6);
    const torchLit = getHandTorch ? !!getHandTorch(true) : false;

    // 1. Сырость: дождь (если не под навесом/шалашом), болото и переход вброд
    if (rain > 0.1 && !sheltered) {
      const cloakRes = state.hasFurCloak ? 0.45 : 1.0;
      state.wetness = clamp(state.wetness + dt * rain * 2.2 * cloakRes);
    } else {
      const dryRate = fireNear ? 6.5 : sheltered ? 1.8 : 0.75;
      state.wetness = clamp(state.wetness - dt * dryRate);
    }

    if (soil.subId === 'ford' || soil.subId === 'bog') {
      const maxFootWet = soil.subId === 'ford' ? 55 : 42;
      if (state.wetness < maxFootWet) {
        state.wetness = Math.min(maxFootWet, state.wetness + dt * 4.5);
      }
    }

    // 2. Температура воздуха и целевая температура тела
    const dayWave = Math.sin(((hour - 8) / 24) * Math.PI * 2); // пик в 14:00, минимум в 02:00
    const baseAir = 11.5 + dayWave * 7.5;
    const biomeOff = BIOME_TEMP_OFFSET[biome.id] ?? 0;
    const rainCool = rain * 5.5;
    ambientTemp = baseAir + biomeOff - rainCool;

    let comfort = ambientTemp;
    if (state.hasFurCloak) comfort += 6.5;
    if (sheltered) comfort += 3.5;
    if (torchLit) comfort += 2.2;
    if (state.sprinting) comfort += 2.0;
    if (fireNear) {
      const factor = 1 - fireNear.dist / 5.8;
      comfort += 12 + factor * 12;
    }
    comfort -= (state.wetness / 100) * 8.5;

    // Комфорт >= 15°C держит 36.6°C; ниже — тело постепенно остывает
    let targetBody = 36.6;
    if (comfort < 15) {
      targetBody = Math.max(33.2, 36.6 - (15 - comfort) * 0.14);
    } else if (comfort > 32) {
      targetBody = Math.min(37.6, 36.6 + (comfort - 32) * 0.06);
    }

    const rate = targetBody > state.bodyTemp ? 0.085 : 0.028;
    state.bodyTemp += (targetBody - state.bodyTemp) * Math.min(1, dt * rate);

    // 3. Последствия переохлаждения
    if (state.bodyTemp < 35.5 && warnColdCd <= 0) {
      warnColdCd = 28;
      showToast(
        state.bodyTemp < 34.5
          ? 'Сильное переохлаждение! Срочно разожги костёр или укройся'
          : 'Ты замёрз — согрейся у костра, под навесом или скрафти накидку'
      );
    }
    if (state.bodyTemp < 34.6) {
      const coldDmg = (34.6 - state.bodyTemp) * 0.42;
      state.stats.health = clamp(state.stats.health - dt * coldDmg);
      if (state.stats.health <= 0 && damagePlayer) {
        damagePlayer(1, 'Ты потерял сознание от переохлаждения...');
        state.bodyTemp = 36.0;
      }
    }

    // 4. Кровотечение и ушибы
    if (state.bleeding > 0) {
      const bleedDps = 0.22 + (state.bleeding / 100) * 0.85;
      state.stats.health = clamp(state.stats.health - dt * bleedDps);
      // Очень медленное естественное сворачивание при лёгких царапинах
      state.bleeding = Math.max(0, state.bleeding - dt * 0.12);

      if (warnBleedCd <= 0) {
        warnBleedCd = 22;
        showToast('Кровотечение! Нажми на «Кровь» сверху — приложи подорожник или бинт');
      }
      if (state.stats.health <= 0 && damagePlayer) {
        damagePlayer(1, 'Сильная кровопотеря...');
        state.bleeding = 0;
      }
    }

    if (state.injury > 0) {
      // Ушиб потихоньку сходит, когда персонаж не бежит
      const healRate = state.sprinting ? 0.0 : 0.14;
      state.injury = Math.max(0, state.injury - dt * healRate);
    }

    uiTick -= dt;
    if (uiTick <= 0) {
      uiTick = 0.35;
      syncHud();
    }
  }

  function getMoveSpeedMult() {
    let m = 1.0;
    if (state.injury > 15) m *= Math.max(0.68, 1 - (state.injury / 100) * 0.32);
    if (state.bodyTemp < 35.0) m *= 0.86;
    return m;
  }

  function getStaminaDrainMult() {
    let m = 1.0;
    if (state.bodyTemp < 35.5) m *= 1.3;
    if (state.injury > 15) m *= 1.25;
    if (state.bleeding > 10) m *= 1.2;
    return m;
  }

  function getHungerDrainMult() {
    return state.bodyTemp < 35.5 ? 1.45 : 1.0;
  }

  function serialize() {
    return {
      bodyTemp: Math.round(state.bodyTemp * 100) / 100,
      bleeding: Math.round(state.bleeding * 10) / 10,
      injury: Math.round(state.injury * 10) / 10,
      hasFurCloak: !!state.hasFurCloak,
    };
  }

  function restore(data) {
    state.bodyTemp = data && typeof data.bodyTemp === 'number' ? data.bodyTemp : 36.6;
    state.bleeding = data && typeof data.bleeding === 'number' ? data.bleeding : 0;
    state.injury = data && typeof data.injury === 'number' ? data.injury : 0;
    state.hasFurCloak = !!(data && data.hasFurCloak);
    syncHud();
  }

  syncHud();

  return {
    update,
    applyTrauma,
    applyTreatment,
    openStatusMenu,
    onSleep,
    getMoveSpeedMult,
    getStaminaDrainMult,
    getHungerDrainMult,
    isCold: () => state.bodyTemp < 35.6,
    serialize,
    restore,
  };
}