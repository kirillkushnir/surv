import {
  RECIPES,
  CRAFT_CATEGORIES,
  getSkillLevel,
  getRecipeIngredients,
  countAvailable,
  canCraft,
} from './craft.js';
import { computeWheelGeometry } from './radialAction.js';

const CAT_ICONS = {
  tools: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4l6 6-2 2-6-6 2-2z"/><path d="M13 7L4 16l4 4 9-9"/></svg>`,
  gear: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0v9a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V9z"/><path d="M9 9V6a3 3 0 0 1 6 0v3"/><path d="M9 14h6"/></svg>`,
  water: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3s6 6.4 6 11a6 6 0 1 1-12 0c0-4.6 6-11 6-11z"/></svg>`,
  fire: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c2 3 5 5.2 5 9.5a5 5 0 0 1-10 0c0-2.5 1.2-4.6 2.5-6.2.2 1.7 1.2 2.4 2 2.4.7 0 1.2-.8.5-5.7z"/></svg>`,
  skills: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.3L20 9.1l-4 3.9.9 5.5L12 15.8 7.1 18.5 8 13l-4-3.9 5.4-.8L12 3z"/></svg>`,
};

function isRecipeOwned(recipe, state) {
  if (recipe.category === 'wearable') return !!state[recipe.wearableKey];
  if (recipe.category === 'tool') {
    return state.tools.some((t) => t.name === recipe.name && t.durability > 0);
  }
  return false;
}

export function createRadialCraftUI(ctx) {
  const { panelEl, state, SKILL_META, getNearbyPickups, executeCraft } = ctx;

  let view = 'root'; // 'root' | 'category' | 'skills'
  let activeCatId = null;
  let selectedRecipeId = null;
  let onlyNew = false;

  // Закрытие по клику на затемнённый фон
  panelEl.addEventListener('click', (e) => {
    if (e.target === panelEl) close();
  });

  function close() {
    panelEl.classList.add('hidden');
  }

  function open() {
    view = 'root';
    activeCatId = null;
    selectedRecipeId = null;
    panelEl.classList.remove('hidden');
    render();
  }

  function refresh() {
    if (!panelEl.classList.contains('hidden')) render();
  }

  function render() {
    const nearby = getNearbyPickups(3.2);
    const activeCat = CRAFT_CATEGORIES.find((c) => c.id === activeCatId);

    const headerTitle =
      view === 'skills'
        ? 'Навыки'
        : view === 'category' && activeCat
          ? activeCat.name
          : 'Круг крафта';

    panelEl.innerHTML = `
      <div class="radial-card">
        <div class="radial-top">
          <div class="panel-title">${headerTitle}</div>
          <div class="radial-top-actions">
            ${
              view !== 'skills'
                ? `<button id="rc-filter" class="filter-pill ${onlyNew ? 'active' : ''}">Только новое</button>`
                : ''
            }
            <button id="rc-close" class="icon-btn">✕</button>
          </div>
        </div>
        <div id="rc-body"></div>
        <div id="rc-detail"></div>
      </div>
    `;

    panelEl.querySelector('#rc-close').onclick = close;
    const filterBtn = panelEl.querySelector('#rc-filter');
    if (filterBtn) {
      filterBtn.onclick = () => {
        onlyNew = !onlyNew;
        selectedRecipeId = null;
        render();
      };
    }

    const bodyEl = panelEl.querySelector('#rc-body');
    const detailEl = panelEl.querySelector('#rc-detail');

    if (view === 'skills') {
      renderSkills(bodyEl, detailEl);
    } else if (view === 'root') {
      renderRootWheel(bodyEl, detailEl, nearby);
    } else {
      renderCategoryWheel(bodyEl, detailEl, activeCat, nearby);
    }
  }

  function renderSkills(bodyEl, detailEl) {
    const list = document.createElement('div');
    list.className = 'inv-list';
    list.style.maxHeight = '42vh';
    for (const [key, meta] of Object.entries(SKILL_META)) {
      const xp = state.skills[key];
      const lvl = getSkillLevel(xp);
      const progress = Math.round((xp - Math.floor(xp)) * 100);
      const card = document.createElement('div');
      card.className = 'skill-card';
      card.innerHTML = `
        <div class="skill-head"><span>${meta.name}</span><span>Уровень ${lvl}</span></div>
        <div class="track"><div class="fill" style="width:${progress}%"></div></div>
        <div class="craft-desc">${meta.hint}</div>
      `;
      list.appendChild(card);
    }
    bodyEl.appendChild(list);

    detailEl.innerHTML = `<button class="action-btn" id="rc-back-skills"><span>← Вернуться к кругу крафта</span></button>`;
    detailEl.querySelector('#rc-back-skills').onclick = () => {
      view = 'root';
      render();
    };
  }

  function renderRootWheel(bodyEl, detailEl, nearby) {
    const stage = document.createElement('div');
    stage.className = 'wheel-stage';

    const nodes = [
      ...CRAFT_CATEGORIES.map((c) => ({ ...c, isSkills: false })),
      { id: 'skills', name: 'Навыки', subtitle: 'Прогресс от повторений', isSkills: true },
    ];

    const { stageSize, nodeSize, centerSize, radius } = computeWheelGeometry(nodes.length, 152);
    stage.style.width = `${stageSize}px`;
    stage.style.height = `${stageSize}px`;

    const center = document.createElement('button');
    center.className = 'wheel-center';
    center.style.width = `${centerSize}px`;
    center.style.height = `${centerSize}px`;
    center.innerHTML = `<span>Разделы</span><small>${onlyNew ? 'новое' : 'все'}</small>`;
    stage.appendChild(center);

    nodes.forEach((node, idx) => {
      const angle = (idx / nodes.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      let readyCount = 0;
      let missingCount = 0;
      if (!node.isSkills) {
        const catRecipes = RECIPES.filter((r) => r.group === node.id);
        for (const r of catRecipes) {
          const owned = isRecipeOwned(r, state);
          if (!owned) missingCount++;
          if (!(onlyNew && owned) && !(r.category === 'wearable' && owned)) {
            if (canCraft(r, state.inventory, state.skills, nearby)) readyCount++;
          }
        }
      }

      const btn = document.createElement('button');
      btn.className = `wheel-node ${readyCount > 0 ? 'can-craft' : ''}`;
      btn.style.width = `${nodeSize}px`;
      btn.style.height = `${nodeSize}px`;
      btn.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`;
      btn.innerHTML = `
        <span class="wheel-ico">${CAT_ICONS[node.id] || ''}</span>
        <span class="wheel-lbl">${node.name}</span>
        ${readyCount > 0 ? `<span class="wheel-badge ready">${readyCount}</span>` : ''}
        ${!node.isSkills && readyCount === 0 && missingCount > 0 ? `<span class="wheel-badge">${missingCount}</span>` : ''}
      `;
      btn.onclick = () => {
        if (node.isSkills) {
          view = 'skills';
        } else {
          view = 'category';
          activeCatId = node.id;
          selectedRecipeId = null;
        }
        render();
      };
      stage.appendChild(btn);
    });

    bodyEl.appendChild(stage);
    detailEl.innerHTML = `<div class="radial-hint">Выбери раздел. Зелёный контур — можно сделать прямо сейчас (учитываются вещи у ног).</div>`;
  }

  function renderCategoryWheel(bodyEl, detailEl, activeCat, nearby) {
    let recipes = RECIPES.filter((r) => r.group === activeCat.id);
    if (onlyNew) {
      recipes = recipes.filter((r) => !isRecipeOwned(r, state));
    }

    const stage = document.createElement('div');
    stage.className = 'wheel-stage';

    const { stageSize, nodeSize, centerSize, radius, isDense } = computeWheelGeometry(Math.max(1, recipes.length), 206);
    if (isDense) stage.classList.add('dense-wheel');
    stage.style.width = `${stageSize}px`;
    stage.style.height = `${stageSize}px`;

    const center = document.createElement('button');
    center.className = 'wheel-center back-hub';
    center.style.width = `${centerSize}px`;
    center.style.height = `${centerSize}px`;
    center.innerHTML = `<span>← Назад</span><small>к разделам</small>`;
    center.onclick = () => {
      view = 'root';
      activeCatId = null;
      selectedRecipeId = null;
      render();
    };
    stage.appendChild(center);

    if (recipes.length === 0) {
      bodyEl.appendChild(stage);
      detailEl.innerHTML = `<div class="radial-hint">В разделе «${activeCat.name}» у тебя уже всё есть! Отключи фильтр «Только новое», чтобы сделать запасной предмет.</div>`;
      return;
    }

    if (!selectedRecipeId || !recipes.some((r) => r.id === selectedRecipeId)) {
      const firstMissingOrReady =
        recipes.find((r) => !isRecipeOwned(r, state) && canCraft(r, state.inventory, state.skills, nearby)) ||
        recipes.find((r) => !isRecipeOwned(r, state)) ||
        recipes[0];
      selectedRecipeId = firstMissingOrReady.id;
    }

    recipes.forEach((recipe, idx) => {
      const angle = recipes.length === 1 ? -Math.PI / 2 : (idx / recipes.length) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      const owned = isRecipeOwned(recipe, state);
      const lockedWearable = recipe.category === 'wearable' && owned;
      const ready = !lockedWearable && canCraft(recipe, state.inventory, state.skills, nearby);
      const selected = recipe.id === selectedRecipeId;

      const btn = document.createElement('button');
      btn.className = `wheel-node ${ready ? 'can-craft' : ''} ${owned ? 'is-owned' : ''} ${selected ? 'selected' : ''}`;
      btn.style.width = `${nodeSize}px`;
      btn.style.height = `${nodeSize}px`;
      btn.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`;
      btn.innerHTML = `
        <span class="wheel-lbl">${recipe.short || recipe.name}</span>
        ${owned ? `<span class="wheel-badge owned">✓</span>` : ''}
      `;
      btn.onclick = () => {
        selectedRecipeId = recipe.id;
        render();
      };
      stage.appendChild(btn);
    });

    bodyEl.appendChild(stage);

    // Карточка выбранного рецепта под кругом
    const rec = recipes.find((r) => r.id === selectedRecipeId);
    if (!rec) return;

    const owned = isRecipeOwned(rec, state);
    const lockedWearable = rec.category === 'wearable' && owned;
    const reqs = getRecipeIngredients(rec, state.skills);
    const ready = !lockedWearable && canCraft(rec, state.inventory, state.skills, nearby);

    const chipsHtml = reqs
      .map((req) => {
        const have = countAvailable(state.inventory, req.items, nearby);
        const ok = have >= req.qty;
        return `<span class="req-chip ${ok ? 'ok' : ''}">${req.label}: ${have}/${req.qty}</span>`;
      })
      .join('');

    detailEl.innerHTML = `
      <div class="craft-card">
        <div class="craft-top">
          <div class="craft-name">${rec.name} ${owned ? '<span class="owned-tag">уже есть</span>' : ''}</div>
          <button id="rc-do-craft" class="craft-btn" ${ready ? '' : 'disabled'}>${lockedWearable ? 'Готово' : 'Сделать'}</button>
        </div>
        <div class="craft-desc">${rec.desc}</div>
        <div class="craft-reqs">${chipsHtml}</div>
      </div>
    `;

    detailEl.querySelector('#rc-do-craft').onclick = () => {
      executeCraft(rec);
    };
  }

  window.addEventListener('resize', () => {
    if (!panelEl.classList.contains('hidden')) render();
  });

  return { open, refresh, close };
}