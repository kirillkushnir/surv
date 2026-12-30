/**
 * Рассчитывает адаптивную геометрию кругового меню строго под текущую рабочую область,
 * гарантируя точную центровку (50%/50%), зазоры между кружками и отсутствие обрезки
 * как в портретной (390×844), так и в альбомной (915×412) ориентации.
 */
export function computeWheelGeometry(nodeCount, reservedVerticalPx = 156) {
  const vw = window.innerWidth || 390;
  const vh = window.innerHeight || 844;
  const availW = Math.max(196, vw - 52);
  const availH = Math.max(192, vh - reservedVerticalPx);
  const stageSize = Math.round(Math.max(192, Math.min(296, availW, availH)));

  const n = Math.max(1, nodeCount);
  const maxByStage = Math.round(stageSize * 0.255);
  const approxR = stageSize * 0.365;
  const chord = n > 1 ? 2 * approxR * Math.sin(Math.PI / n) : stageSize * 0.32;
  const nodeSize = Math.round(Math.max(48, Math.min(74, maxByStage, chord - 6)));
  const maxRadius = Math.floor((stageSize - nodeSize) / 2) - 3;
  const centerSize = Math.round(Math.max(56, Math.min(86, stageSize - nodeSize * 2 - 22)));
  const minRadius = Math.ceil((centerSize + nodeSize) / 2) + 5;
  const radius = Math.max(minRadius, Math.min(maxRadius, Math.round(stageSize * 0.365)));

  return { stageSize, nodeSize, centerSize, radius };
}

export function createRadialActionUI({ overlayEl, state, effectiveStaminaCost, clamp, showToast }) {
  let current = null; // { title, subtitle, actions, page }

  overlayEl.addEventListener('click', (e) => {
    if (e.target === overlayEl) close();
  });

  function close() {
    current = null;
    overlayEl.classList.add('hidden');
  }

  function open(title, subtitle, actions) {
    current = { title, subtitle, actions: actions || [], page: 0 };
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

  function render() {
    if (!current) return;
    const { title, subtitle, actions, page } = current;
    const perPage = actions.length > 7 ? 6 : 7;
    const totalPages = Math.max(1, Math.ceil(actions.length / perPage));
    const safePage = page % totalPages;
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
    center.innerHTML = `<span>Закрыть</span><small>${actions.length} действ.</small>`;
    center.onclick = close;
    stage.appendChild(center);

    nodes.forEach((node, idx) => {
      const angle = count === 1 ? -Math.PI / 2 : (idx / count) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(angle) * radius;
      const y = Math.sin(angle) * radius;

      const btn = document.createElement('button');
      btn.className = `wheel-node action-wheel-node ${node.isMore ? 'more-node' : ''}`;
      btn.style.width = `${nodeSize}px`;
      btn.style.height = `${nodeSize}px`;
      btn.style.transform = `translate(calc(-50% + ${x.toFixed(1)}px), calc(-50% + ${y.toFixed(1)}px))`;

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
        btn.onclick = () => {
          if (cost && state.stats.stamina < cost) {
            showToast('Слишком устал — нужно передохнуть');
            return;
          }
          if (cost) state.stats.stamina = clamp(state.stats.stamina - cost);
          close();
          act.run();
        };
      }
      stage.appendChild(btn);
    });
  }

  window.addEventListener('resize', () => {
    if (current && !overlayEl.classList.contains('hidden')) render();
  });

  return { open, close };
}