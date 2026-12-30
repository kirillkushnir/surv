/**
 * Рассчитывает адаптивную геометрию кругового меню строго под текущую рабочую область,
 * гарантируя точную центровку (50%/50%), зазоры между кружками и отсутствие обрезки
 * как в портретной (390×844), так и в альбомной (915×412) ориентации.
 */
export function computeWheelGeometry(nodeCount, reservedVerticalPx = 156) {
  const vw = window.innerWidth || 390;
  const vh = window.innerHeight || 844;
  const n = Math.max(1, nodeCount);
  const isDense = n > 7;

  const availW = Math.max(196, vw - (isDense ? 36 : 52));
  const availH = Math.max(192, vh - (isDense && vh < 480 ? Math.min(reservedVerticalPx, 158) : reservedVerticalPx));
  const maxStage = isDense ? 326 : 296;
  const stageSize = Math.round(Math.max(192, Math.min(maxStage, availW, availH)));

  const minGap = isDense ? 7 : 6;
  const edgePad = 3;
  const s = n > 1 ? 2 * Math.sin(Math.PI / n) : 2;
  const maxByStage = Math.round(stageSize * (isDense ? 0.22 : 0.255));
  // Совместное решение: radius = (stageSize - nodeSize)/2 - edgePad и chord = radius * s >= nodeSize + minGap
  const maxByChord = Math.floor((s * (stageSize / 2 - edgePad) - minGap) / (1 + s / 2));
  const minNode = isDense ? 38 : 48;
  const nodeSize = Math.round(Math.max(minNode, Math.min(74, maxByStage, maxByChord)));

  const maxRadius = Math.floor((stageSize - nodeSize) / 2) - edgePad;
  const targetRadius = Math.round(stageSize * (isDense ? 0.415 : 0.365));
  const radius = Math.min(maxRadius, Math.max(Math.round(stageSize * 0.34), targetRadius));
  const maxCenter = Math.floor((radius - nodeSize / 2 - 7) * 2);
  const centerSize = Math.round(Math.max(50, Math.min(86, maxCenter)));

  return { stageSize, nodeSize, centerSize, radius, isDense };
}

export function createRadialActionUI({ overlayEl, state, effectiveStaminaCost, clamp, showToast }) {
  let current = null; // { title, subtitle, actions, page }
  let activeRunContext = null; // { title, page } — сохраняет страницу при перерисовке того же меню

  overlayEl.addEventListener('click', (e) => {
    if (e.target === overlayEl) close();
  });

  function close() {
    current = null;
    overlayEl.classList.add('hidden');
  }

  function open(title, subtitle, actions, opts = {}) {
    const list = actions || [];
    const perPage = list.length > 7 ? 6 : 7;
    const totalPages = Math.max(1, Math.ceil(list.length / perPage));

    let nextPage = 0;
    const keepSameMenu =
      opts.preservePage === true ||
      (activeRunContext && activeRunContext.title === title) ||
      (current && current.title === title);

    if (keepSameMenu) {
      const prevPage =
        typeof opts.page === 'number'
          ? opts.page
          : activeRunContext && activeRunContext.title === title
            ? activeRunContext.page
            : current
              ? current.page
              : 0;
      // Остаёмся на текущей странице; уменьшаем индекс на 1 только если текущая страница полностью опустела
      nextPage = Math.max(0, Math.min(prevPage, totalPages - 1));
    }

    current = { title, subtitle, actions: list, page: nextPage };
    overlayEl.classList.remove('hidden');
    render();
  }

  function shortNodeText(label) {
    return label
      .replace(' (забрать)', '')
      .replace(' (топор)', '')
      .replace(' (видно гнездо!)', ' 🥚')
      .replace(' из веток', '')
      .replace(' у дерева', '');
  }

  function executeAction(act, fn) {
    if (!current || typeof fn !== 'function') return;
    const cost = act.staminaCost ? effectiveStaminaCost(act.staminaCost) : 0;
    if (cost && state.stats.stamina < cost) {
      showToast('Слишком устал — нужно передохнуть');
      return;
    }
    if (cost) state.stats.stamina = clamp(state.stats.stamina - cost);

    const prevCtx = { title: current.title, page: current.page };
    activeRunContext = prevCtx;
    close();
    try {
      fn();
    } finally {
      activeRunContext = null;
    }
  }

  function render() {
    if (!current) return;
    const { title, subtitle, actions, page } = current;
    const perPage = actions.length > 7 ? 6 : 7;
    const totalPages = Math.max(1, Math.ceil(actions.length / perPage));
    const safePage = Math.max(0, Math.min(page, totalPages - 1));
    current.page = safePage;
    const slice = actions.slice(safePage * perPage, (safePage + 1) * perPage);

    const nodes = slice.map((act) => ({ isMore: false, act }));
    if (totalPages > 1) {
      nodes.push({
        isMore: true,
        label: `Ещё (${safePage + 1}/${totalPages})`,
        hint: 'далее →',
      });
    }

    overlayEl.innerHTML = `
      <div class="radial-card action-radial-card">
        <div class="radial-top">
          <div>
            <div class="panel-title">${title}</div>
            <div class="panel-sub">${subtitle || ''}</div>
          </div>
          <button id="ra-close" class="icon-btn">✕</button>
        </div>
        <div class="wheel-body">
          <div id="ra-stage" class="wheel-stage action-wheel-stage"></div>
        </div>
      </div>
    `;

    overlayEl.querySelector('#ra-close').onclick = close;
    const stage = overlayEl.querySelector('#ra-stage');

    const count = nodes.length;
    const { stageSize, nodeSize, centerSize, radius } = computeWheelGeometry(count, 132);
    stage.style.width = `${stageSize}px`;
    stage.style.height = `${stageSize}px`;

    const center = document.createElement('button');
    center.className = 'wheel-center';
    center.style.width = `${centerSize}px`;
    center.style.height = `${centerSize}px`;
    center.innerHTML = `<span>Закрыть</span><small>${totalPages > 1 ? `стр. ${safePage + 1}/${totalPages}` : `${actions.length} действ.`}</small>`;
    center.onclick = close;
    stage.appendChild(center);

    nodes.forEach((node, idx) => {
      const angle = count === 1 ? -Math.PI / 2 : (idx / count) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      const hasRunAll = !node.isMore && typeof node.act.runAll === 'function';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `wheel-node action-wheel-node ${node.isMore ? 'more-node' : ''}`;

      if (node.isMore) {
        btn.innerHTML = `
          <span class="wheel-lbl">${node.label}</span>
          <span class="wheel-sub">${node.hint}</span>
        `;
        btn.onclick = () => {
          current.page = (safePage + 1) % totalPages;
          render();
        };
      } else {
        const act = node.act;
        const cost = act.staminaCost ? effectiveStaminaCost(act.staminaCost) : 0;
        const noStam = cost > 0 && state.stats.stamina < cost;
        if (noStam) btn.classList.add('tired-node');
        if (act.accent) btn.classList.add('can-craft');

        btn.innerHTML = `
          <span class="wheel-lbl">${shortNodeText(act.label)}</span>
          ${act.hint ? `<span class="wheel-sub">${act.hint}</span>` : ''}
        `;
        btn.onclick = () => executeAction(act, act.run);
      }

      if (hasRunAll) {
        const slot = document.createElement('div');
        slot.className = 'wheel-slot';
        slot.style.width = `${nodeSize}px`;
        slot.style.height = `${nodeSize}px`;
        slot.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`;
        slot.appendChild(btn);

        const allBtn = document.createElement('button');
        allBtn.type = 'button';
        allBtn.className = 'wheel-all-btn';
        allBtn.textContent = node.act.allLabel || 'Всё';
        allBtn.onclick = (e) => {
          e.stopPropagation();
          executeAction(node.act, node.act.runAll);
        };
        slot.appendChild(allBtn);
        stage.appendChild(slot);
      } else {
        btn.style.width = `${nodeSize}px`;
        btn.style.height = `${nodeSize}px`;
        btn.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`;
        stage.appendChild(btn);
      }
    });
  }

  window.addEventListener('resize', () => {
    if (current && !overlayEl.classList.contains('hidden')) render();
  });

  return { open, close };
}