const SIZE = 320;

function dist(x1, y1, x2, y2) {
  return Math.hypot(x2 - x1, y2 - y1);
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function roundRectPath(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

function getModeForRecipe(recipe) {
  if (recipe.mode) return recipe.mode;
  const id = recipe.id;
  if (id === 'bow') return 'bow';
  if (id === 'campfire') return 'fire';
  if (
    recipe.category === 'place_camp' ||
    recipe.category === 'place_shelter' ||
    recipe.category === 'place_raft' ||
    recipe.category === 'place_trap' ||
    ['shelter', 'canopy', 'smoker', 'stash', 'palisade', 'rain_catcher', 'torch_stand', 'spikes', 'raft', 'snare', 'jaw_trap'].includes(id)
  ) {
    return 'shelter';
  }
  if (id === 'rope') return 'twist';
  if (id === 'bark_bandage') return 'roll';
  if (id === 'herbal_poultice') return 'grind';
  if (id === 'clay_pot') return 'clay';
  if (id === 'water_filter' || id === 'bark_vessel' || recipe.toolType === 'vessel') return 'layers';
  if (id === 'poison_arrow') return 'poison';
  if (
    recipe.category === 'wearable' ||
    ['belt', 'sling', 'backpack', 'front_pack', 'big_backpack', 'fur_cloak'].includes(id)
  ) {
    return 'weave';
  }
  return 'lash'; // axe, knife, bone_knife, spear, bone_spear, arrow, rod, torch
}

function getBuildPreset(id) {
  if (id === 'canopy') {
    return {
      tieX: 160,
      tieY: 94,
      tieHint: 'Закрепи балку навеса верёвкой (води по верхушке)',
      parts: [
        { label: 'Левый столб', x: 92, y: 158, rot: 0, len: 124, w: 14, col: '#694a30', placed: false },
        { label: 'Правый столб', x: 228, y: 158, rot: 0, len: 124, w: 14, col: '#694a30', placed: false },
        { label: 'Перекладина', x: 160, y: 98, rot: Math.PI / 2, len: 162, w: 12, col: '#7d593b', placed: false },
        { label: 'Кровля', x: 160, y: 84, rot: 0, len: 24, w: 174, col: '#4c6b36', isFlatRoof: true, placed: false },
      ],
    };
  }
  if (id === 'smoker') {
    return {
      tieX: 160,
      tieY: 112,
      tieHint: 'Подвяжи перекладину и петли сушилки (води по центру)',
      parts: [
        { label: 'Левая стойка', x: 102, y: 158, rot: 0.2, len: 122, w: 11, col: '#6b4b30', placed: false },
        { label: 'Правая стойка', x: 218, y: 158, rot: -0.2, len: 122, w: 11, col: '#6b4b30', placed: false },
        { label: 'Перекладина', x: 160, y: 112, rot: Math.PI / 2, len: 148, w: 10, col: '#7d593b', placed: false },
        { label: 'Крючья и верёвки', x: 160, y: 144, rot: 0, len: 52, w: 104, col: '#cbb283', isHooks: true, placed: false },
      ],
    };
  }
  if (id === 'stash') {
    return {
      tieX: 160,
      tieY: 170,
      tieHint: 'Замаскируй крышку схрона мхом и землёй (води по крышке)',
      parts: [
        { label: 'Стенки ямы', x: 160, y: 186, rot: 0, len: 48, w: 132, col: '#4a3827', isFlatRoof: true, placed: false },
        { label: 'Деревянная крышка', x: 160, y: 164, rot: 0, len: 18, w: 142, col: '#735336', isFlatRoof: true, placed: false },
        { label: 'Камни по краю', x: 102, y: 152, rot: 0.25, len: 26, w: 34, col: '#757a74', isFlatRoof: true, placed: false },
        { label: 'Слой листьев', x: 160, y: 152, rot: 0, len: 14, w: 128, col: '#4a6b35', isFlatRoof: true, placed: false },
      ],
    };
  }
  if (id === 'palisade') {
    return {
      tieX: 160,
      tieY: 136,
      tieHint: 'Стяни брёвна частокола верёвкой (води по перевязке)',
      parts: [
        { label: 'Левое бревно', x: 116, y: 150, rot: 0, len: 136, w: 22, col: '#5c412b', placed: false },
        { label: 'Центр. бревно', x: 160, y: 144, rot: 0, len: 146, w: 22, col: '#694a31', placed: false },
        { label: 'Правое бревно', x: 204, y: 150, rot: 0, len: 136, w: 22, col: '#5c412b', placed: false },
        { label: 'Поперечина', x: 160, y: 136, rot: Math.PI / 2, len: 132, w: 14, col: '#7d5a3b', placed: false },
      ],
    };
  }
  if (id === 'rain_catcher') {
    return {
      tieX: 160,
      tieY: 128,
      tieHint: 'Обвяжи воронку из коры по краям каркаса (води по центру)',
      parts: [
        { label: 'Левые опоры', x: 106, y: 158, rot: 0, len: 116, w: 12, col: '#694a30', placed: false },
        { label: 'Правые опоры', x: 214, y: 158, rot: 0, len: 116, w: 12, col: '#694a30', placed: false },
        { label: 'Бадья для воды', x: 160, y: 186, rot: 0, len: 54, w: 78, col: '#594230', isBasin: true, placed: false },
        { label: 'Воронка из коры', x: 160, y: 122, rot: 0, len: 54, w: 136, col: '#876242', isFunnel: true, placed: false },
      ],
    };
  }
  if (id === 'torch_stand') {
    return {
      tieX: 160,
      tieY: 96,
      tieHint: 'Обмотай жаровню промасленной корой и верёвкой (води по верхушке)',
      parts: [
        { label: 'Несущий столб', x: 160, y: 150, rot: 0, len: 134, w: 18, col: '#593e28', placed: false },
        { label: 'Левая подпорка', x: 132, y: 192, rot: 0.45, len: 58, w: 10, col: '#6e4e34', placed: false },
        { label: 'Правая подпорка', x: 188, y: 192, rot: -0.45, len: 58, w: 10, col: '#6e4e34', placed: false },
        { label: 'Жаровня и трут', x: 160, y: 88, rot: 0, len: 36, w: 54, col: '#8f6944', isBrazier: true, placed: false },
      ],
    };
  }
  if (id === 'spikes') {
    return {
      tieX: 160,
      tieY: 174,
      tieHint: 'Туго стяни заострённые колья на бревне (води по центру)',
      parts: [
        { label: 'Опорное бревно', x: 160, y: 190, rot: Math.PI / 2, len: 176, w: 22, col: '#4e3724', placed: false },
        { label: 'Левый кол', x: 116, y: 150, rot: 0.34, len: 112, w: 14, col: '#7d5b3c', isSpike: true, placed: false },
        { label: 'Центр. кол', x: 160, y: 142, rot: 0.24, len: 122, w: 15, col: '#8a6544', isSpike: true, placed: false },
        { label: 'Правый кол', x: 204, y: 150, rot: 0.34, len: 112, w: 14, col: '#7d5b3c', isSpike: true, placed: false },
      ],
    };
  }
if (id === 'raft') {
    return {
      tieX: 160,
      tieY: 152,
      tieHint: 'Стяни брёвна плота поперечной верёвкой (води по центру)',
      parts: [
        { label: 'Левые брёвна', x: 112, y: 152, rot: 0, len: 148, w: 30, col: '#5c4029', placed: false },
        { label: 'Центр. бревно', x: 160, y: 148, rot: 0, len: 156, w: 32, col: '#694a30', placed: false },
        { label: 'Правые брёвна', x: 208, y: 152, rot: 0, len: 148, w: 30, col: '#5c4029', placed: false },
        { label: 'Бортовой ящик', x: 160, y: 184, rot: 0, len: 42, w: 72, col: '#7d5a3b', placed: false },
      ],
    };
  }
  if (id === 'snare') {
    return {
      tieX: 160,
      tieY: 168,
      tieHint: 'Завяжи скользящую петлю силка (води по центру)',
      parts: [
        { label: 'Колышек', x: 118, y: 178, rot: -0.15, len: 68, w: 12, col: '#5c412b', placed: false },
        { label: 'Упругий прут', x: 146, y: 132, rot: 0.48, len: 124, w: 10, col: '#785638', placed: false },
        { label: 'Петля верёвки', x: 192, y: 174, rot: 0, len: 44, w: 58, col: '#d4be8e', placed: false },
      ],
    };
  }
  if (id === 'jaw_trap') {
    return {
      tieX: 160,
      tieY: 162,
      tieHint: 'Натяни пружинную связку капкана (води по центру)',
      parts: [
        { label: 'Рама капкана', x: 160, y: 176, rot: Math.PI / 2, len: 144, w: 22, col: '#4a3625', placed: false },
        { label: 'Левая челюсть', x: 112, y: 148, rot: 0.25, len: 92, w: 18, col: '#634832', placed: false },
        { label: 'Правая челюсть', x: 208, y: 148, rot: -0.25, len: 92, w: 18, col: '#634832', placed: false },
        { label: 'Костяные зубья', x: 160, y: 138, rot: 0, len: 28, w: 104, col: '#e3dbc4', placed: false },
      ],
    };
  }
  return {
    tieX: 160,
    tieY: 106,
    tieHint: 'Свяжи вершину шалаша верёвкой (води по верхушке)',
    parts: [
      { label: 'Левая опора', x: 112, y: 158, rot: 0.56, len: 138, w: 12, col: '#6d4c32', placed: false },
      { label: 'Правая опора', x: 208, y: 158, rot: -0.56, len: 138, w: 12, col: '#6d4c32', placed: false },
      { label: 'Конёк', x: 160, y: 112, rot: 0, len: 140, w: 10, col: '#7d593b', placed: false },
      { label: 'Крыша из хвои', x: 160, y: 158, rot: 0, len: 124, w: 96, col: '#4a6b35', isRoof: true, placed: false },
    ],
  };
}

export function createCraftMinigame({ overlayEl }) {
  let session = null;
  let rafId = null;
  let lastTs = 0;

  function isActive() {
    return session !== null;
  }

  function close(cancelled = true) {
    if (!session) return;
    const onCancel = session.onCancel;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = null;
    session = null;
    overlayEl.classList.add('hidden');
    overlayEl.innerHTML = '';
    if (cancelled && onCancel) onCancel();
  }

  function spawnParticles(s, x, y, color, count = 8, speed = 70) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      s.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 20,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        r: 2 + Math.random() * 2.5,
        color,
      });
    }
  }

  function setStepText(s, text) {
    if (s.hintEl && s.hintEl.textContent !== text) {
      s.hintEl.textContent = text;
    }
    if (s.stepsEl) {
      s.stepsEl.textContent = `Шаг ${Math.min(s.step + 1, s.totalSteps)} / ${s.totalSteps}`;
    }
  }

  function finishSuccess(s) {
    if (s.done) return;
    s.done = true;
    const score = clamp(1 - s.mistakes * 0.14, 0.35, 1);
    spawnParticles(s, SIZE / 2, SIZE / 2, '#9ce072', 24, 130);
    setStepText(s, score >= 0.9 ? 'Идеальная работа! (+бонус качества)' : 'Готово!');

    const onSuccess = s.onSuccess;
    setTimeout(() => {
      if (session !== s) return;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = null;
      session = null;
      overlayEl.classList.add('hidden');
      overlayEl.innerHTML = '';
      if (onSuccess) onSuccess(score);
    }, 420);
  }

  function initGameData(recipe, opts) {
    const mode = getModeForRecipe(recipe);

    if (mode === 'chop') {
      const hitsNeeded = opts && opts.hitsNeeded ? opts.hitsNeeded : 5;
      return {
        mode,
        step: 0,
        totalSteps: hitsNeeded,
        hits: 0,
        hitsNeeded,
        targetSide: 1,
        targetY: 168,
        shake: 0,
        lean: 0,
        treeType: (opts && opts.treeType) || 'pine',
        axeFlash: 0,
      };
    }

    if (mode === 'bow') {
      return {
        mode,
        step: 0,
        totalSteps: 4,
        wrapProg: 0,
        bend: 0,
        draggingBend: false,
        draggingString: false,
        strX: 160,
        strY: 66,
        knotProg: 0,
        shake: 0,
      };
    }

    if (mode === 'lash') {
      const presets = {
        axe: { headLabel: 'Камень', headColor: '#8d9291', kind: 'axe' },
        knife: { headLabel: 'Кремень', headColor: '#484d54', kind: 'blade' },
        bone_knife: { headLabel: 'Костяное лезвие', headColor: '#e6dfc8', kind: 'blade' },
        spear: { headLabel: 'Наконечник', headColor: '#464b52', kind: 'tip' },
        bone_spear: { headLabel: 'Костяное остриё', headColor: '#e6dfc8', kind: 'tip' },
        arrow: { headLabel: 'Остриё', headColor: '#4a5057', kind: 'tip' },
        rod: { headLabel: 'Катушка', headColor: '#c9b285', kind: 'reel' },
        torch: { headLabel: 'Трут и кора', headColor: '#9c7c5a', kind: 'rag' },
        fat_torch: { headLabel: 'Жировой трут', headColor: '#d4b46a', kind: 'rag' },
      };
      const cfg = presets[recipe.id] || presets.axe;
      const cx = 160;
      const cy = 132;
      return {
        mode,
        cfg,
        step: 0,
        totalSteps: 3,
        cx,
        cy,
        partX: 256,
        partY: 224,
        draggingPart: false,
        lashTargets: [
          { x: cx - 34, y: cy - 30 },
          { x: cx + 34, y: cy + 30 },
          { x: cx + 34, y: cy - 30 },
          { x: cx - 34, y: cy + 30 },
          { x: cx - 34, y: cy - 30 },
          { x: cx + 34, y: cy + 30 },
        ],
        lashIdx: 0,
        lashLines: [],
        tieX: cx + 18,
        tieY: cy + 36,
        draggingTie: false,
      };
    }

    if (mode === 'fire') {
      const lit = !!opts.hasLitTorch;
      return {
        mode,
        hasLitTorch: lit,
        step: 0,
        totalSteps: lit ? 1 : 2,
        torchX: 255,
        torchY: 95,
        draggingTorch: false,
        torchHold: 0,
        heat: 0,
        air: 0.25,
        blowHold: 0,
        flintX: 160,
        flintY: 145,
      };
    }

    if (mode === 'shelter') {
      const preset = getBuildPreset(recipe.id);
      return {
        mode,
        step: 0,
        totalSteps: 2,
        parts: preset.parts,
        tieX: preset.tieX,
        tieY: preset.tieY,
        tieHint: preset.tieHint,
        curPart: 0,
        dragX: 160,
        dragY: 274,
        dragging: false,
        tieProg: 0,
      };
    }

    if (mode === 'twist') {
      return {
        mode,
        step: 0,
        totalSteps: 1,
        prog: 0,
        angleSum: 0,
        lastAng: null,
      };
    }

    if (mode === 'roll') {
      return {
        mode,
        step: 0,
        totalSteps: 1,
        rollX: 64,
        draggingRoll: false,
        wobble: 0,
      };
    }

    if (mode === 'grind') {
      return {
        mode,
        step: 0,
        totalSteps: 1,
        prog: 0,
        pestleX: 160,
        pestleY: 156,
      };
    }

    if (mode === 'sharpen') {
      const toolType = recipe.toolType || 'knife';
      const isBone = recipe.materialTag === 'bone' || (recipe.name && recipe.name.includes('Кост'));
      return {
        mode,
        toolType,
        isBone,
        isUpgrade: !!recipe.isUpgrade,
        step: 0,
        totalSteps: 1,
        prog: 0,
        bladeX: 160,
        bladeY: 148,
        gleam: 0,
      };
    }

    if (mode === 'weave') {
      const isFur = recipe.id === 'fur_cloak';
      const pts = isFur
        ? [
            { x: 108, y: 84 },
            { x: 160, y: 104 },
            { x: 212, y: 84 },
            { x: 112, y: 152 },
            { x: 208, y: 152 },
            { x: 160, y: 208 },
          ]
        : [
            { x: 104, y: 92 },
            { x: 216, y: 108 },
            { x: 104, y: 146 },
            { x: 216, y: 168 },
            { x: 104, y: 206 },
            { x: 216, y: 224 },
          ];
      return {
        mode,
        isFur,
        step: 0,
        totalSteps: 1,
        pts,
        nextIdx: 0,
      };
    }

    if (mode === 'clay') {
      return {
        mode,
        step: 0,
        totalSteps: 1,
        prog: 0,
      };
    }

    if (mode === 'layers') {
      const isFilter = recipe.id === 'water_filter';
      const items = isFilter
        ? [
            { label: 'Кора', col: '#6e4d33', h: 30, placed: false },
            { label: 'Уголь', col: '#2b2e30', h: 34, placed: false },
            { label: 'Песок', col: '#c9b27c', h: 34, placed: false },
          ]
        : [
            { label: 'Береста', col: '#e8e4d5', h: 46, placed: false },
            { label: 'Дно', col: '#d4ceb8', h: 28, placed: false },
            { label: 'Верёвка', col: '#c9b184', h: 22, placed: false },
          ];
      return {
        mode,
        isFilter,
        step: 0,
        totalSteps: 1,
        items,
        curIdx: 0,
        dragX: 160,
        dragY: 276,
        dragging: false,
      };
    }

    // poison_arrow
    return {
      mode: 'poison',
      step: 0,
      totalSteps: 1,
      arrows: [
        { x: 86, y: 100, coated: false },
        { x: 86, y: 160, coated: false },
        { x: 86, y: 220, coated: false },
      ],
      dragIdx: -1,
    };
  }

  function start(recipe, opts = {}) {
    if (session) close(false);

    const game = initGameData(recipe, opts);
    overlayEl.innerHTML = `
      <div class="radial-card cmg-card">
        <div class="radial-top">
          <div>
            <div class="panel-title">${recipe.name}</div>
            <div id="cmg-steps" class="panel-sub">Шаг 1 / ${game.totalSteps}</div>
          </div>
          <button id="cmg-close" class="icon-btn" title="Отмена">✕</button>
        </div>
        <div id="cmg-hint" class="cmg-hint">Подготовка...</div>
        <div class="cmg-canvas-wrap">
          <canvas id="cmg-canvas" width="${SIZE}" height="${SIZE}"></canvas>
        </div>
      </div>
    `;
    overlayEl.classList.remove('hidden');

    const canvas = overlayEl.querySelector('#cmg-canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    const s = {
      recipe,
      opts,
      game,
      canvas,
      ctx,
      hintEl: overlayEl.querySelector('#cmg-hint'),
      stepsEl: overlayEl.querySelector('#cmg-steps'),
      onSuccess: opts.onSuccess,
      onCancel: opts.onCancel,
      pointerDown: false,
      px: SIZE / 2,
      py: SIZE / 2,
      prevX: SIZE / 2,
      prevY: SIZE / 2,
      mistakes: 0,
      done: false,
      particles: [],
      time: 0,
      get step() { return game.step; },
      get totalSteps() { return game.totalSteps; },
    };
    session = s;

    overlayEl.querySelector('#cmg-close').onclick = () => close(true);

    const toLocal = (e) => {
      const r = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - r.left) / r.width) * SIZE,
        y: ((e.clientY - r.top) / r.height) * SIZE,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      const p = toLocal(e);
      s.pointerDown = true;
      s.px = p.x;
      s.py = p.y;
      s.prevX = p.x;
      s.prevY = p.y;
      onPointerDown(s, p.x, p.y);
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!s.pointerDown) return;
      e.preventDefault();
      const p = toLocal(e);
      s.prevX = s.px;
      s.prevY = s.py;
      s.px = p.x;
      s.py = p.y;
      onPointerMove(s, p.x, p.y);
    });

    const endPtr = (e) => {
      if (!s.pointerDown) return;
      e.preventDefault();
      s.pointerDown = false;
      onPointerUp(s, s.px, s.py);
    };
    canvas.addEventListener('pointerup', endPtr);
    canvas.addEventListener('pointercancel', endPtr);

    lastTs = performance.now();
    const tick = (now) => {
      if (session !== s) return;
      const dt = Math.min((now - lastTs) / 1000, 0.05);
      lastTs = now;
      s.time += dt;
      updateSession(s, dt);
      renderSession(s);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  // === ВВОД ===
  function onPointerDown(s, x, y) {
    if (s.done) return;
    const g = s.game;

    if (g.mode === 'chop') {
      const tx = 160 + g.targetSide * 32;
      const ty = g.targetY;
      if (dist(x, y, tx, ty) < 58) {
        g.hits++;
        g.step = Math.min(g.hits, g.hitsNeeded);
        g.shake = 0.24;
        g.axeFlash = 0.18;
        g.lean = (g.hits / g.hitsNeeded) * 0.26 * g.targetSide;
        spawnParticles(s, tx, ty, '#e3c794', 12, 95);
        spawnParticles(s, tx, ty, g.treeType === 'birch' ? '#edeae0' : '#6e4c30', 6, 75);
        if (s.opts && typeof s.opts.onHit === 'function') s.opts.onHit(g.hits, g.hitsNeeded);
        if (g.hits >= g.hitsNeeded) {
          finishSuccess(s);
        } else {
          g.targetSide = -g.targetSide;
          g.targetY = 152 + Math.round((Math.random() - 0.5) * 34);
        }
      } else {
        g.shake = 0.12;
        s.mistakes++;
        spawnParticles(s, x, y, '#d9705b', 6, 55);
      }
      return;
    }

    if (g.mode === 'bow') {
      if (g.step === 1 && dist(x, y, 160, 260) < 62) {
        g.draggingBend = true;
      } else if (g.step === 2 && dist(x, y, g.strX, g.strY) < 46) {
        g.draggingString = true;
      }
    } else if (g.mode === 'lash') {
      if (g.step === 0 && dist(x, y, g.partX, g.partY) < 44) {
        g.draggingPart = true;
      } else if (g.step === 2 && dist(x, y, g.tieX, g.tieY) < 40) {
        g.draggingTie = true;
      }
    } else if (g.mode === 'fire') {
      if (g.hasLitTorch && dist(x, y, g.torchX, g.torchY) < 46) {
        g.draggingTorch = true;
      }
    } else if (g.mode === 'shelter') {
      if (g.step === 0 && dist(x, y, g.dragX, g.dragY) < 52) {
        g.dragging = true;
      }
    } else if (g.mode === 'roll') {
      if (dist(x, y, g.rollX, 160) < 48) {
        g.draggingRoll = true;
      }
    } else if (g.mode === 'weave') {
      const target = g.pts[g.nextIdx];
      if (target && dist(x, y, target.x, target.y) < 34) {
        g.nextIdx++;
        spawnParticles(s, target.x, target.y, g.isFur ? '#efe6cf' : '#e3cb98', 6, 55);
        if (g.nextIdx >= g.pts.length) finishSuccess(s);
      }
    } else if (g.mode === 'layers') {
      if (dist(x, y, g.dragX, g.dragY) < 48) g.dragging = true;
    } else if (g.mode === 'poison') {
      for (let i = 0; i < g.arrows.length; i++) {
        const a = g.arrows[i];
        if (!a.coated && dist(x, y, a.x + 30, a.y) < 42) {
          g.dragIdx = i;
          break;
        }
      }
    }
  }

  function onPointerMove(s, x, y) {
    if (s.done) return;
    const g = s.game;
    const moveLen = dist(s.prevX, s.prevY, x, y);

    if (g.mode === 'bow') {
      if (g.step === 0) {
        if (dist(x, y, 160, 62) < 68) {
          g.wrapProg = clamp(g.wrapProg + moveLen * 0.42, 0, 100);
          if (Math.random() < 0.25) spawnParticles(s, 160, 62, '#d8c08d', 2, 35);
          if (g.wrapProg >= 100) {
            g.step = 1;
            spawnParticles(s, 160, 62, '#9ce072', 12, 75);
          }
        }
      } else if (g.step === 1 && g.draggingBend) {
        g.bend = clamp((264 - y) / 92, 0, 1.05);
        if (g.bend > 0.96) {
          g.draggingBend = false;
          g.bend = 0;
          g.shake = 0.35;
          s.mistakes++;
          spawnParticles(s, 120, 160, '#e3725b', 10, 80);
          setStepText(s, 'Слишком резко — ветка спружинила! Гни в зелёную зону');
        }
      } else if (g.step === 2 && g.draggingString) {
        g.strX = x;
        g.strY = y;
        const botY = 260 - g.bend * 56;
        if (dist(x, y, 160, botY) < 34) {
          g.draggingString = false;
          g.strX = 160;
          g.strY = botY;
          g.step = 3;
          spawnParticles(s, 160, botY, '#9ce072', 12, 75);
        }
      } else if (g.step === 3) {
        const botY = 260 - g.bend * 56;
        if (dist(x, y, 160, botY) < 68) {
          g.knotProg = clamp(g.knotProg + moveLen * 0.52, 0, 100);
          if (g.knotProg >= 100) finishSuccess(s);
        }
      }
    } else if (g.mode === 'lash') {
      if (g.step === 0 && g.draggingPart) {
        g.partX = x;
        g.partY = y;
        const tx = g.cfg.kind === 'axe' ? g.cx + 22 : g.cx;
        const ty = g.cfg.kind === 'axe' ? g.cy : g.cy - 20;
        if (dist(x, y, tx, ty) < 34) {
          g.draggingPart = false;
          g.partX = tx;
          g.partY = ty;
          g.step = 1;
          spawnParticles(s, tx, ty, '#9ce072', 12, 75);
        }
      } else if (g.step === 1) {
        const tgt = g.lashTargets[g.lashIdx];
        if (tgt && dist(x, y, tgt.x, tgt.y) < 34) {
          if (g.lashIdx > 0) {
            const prev = g.lashTargets[g.lashIdx - 1];
            g.lashLines.push([prev.x, prev.y, tgt.x, tgt.y]);
          }
          spawnParticles(s, tgt.x, tgt.y, '#d8c08d', 5, 50);
          g.lashIdx++;
          if (g.lashIdx >= g.lashTargets.length) {
            g.step = 2;
            spawnParticles(s, g.cx, g.cy, '#9ce072', 12, 75);
          }
        }
      } else if (g.step === 2 && g.draggingTie) {
        g.tieX = clamp(x, g.cx + 10, 285);
        if (g.tieX >= 256) {
          g.draggingTie = false;
          finishSuccess(s);
        }
      }
    } else if (g.mode === 'fire') {
      if (g.hasLitTorch && g.draggingTorch) {
        g.torchX = x;
        g.torchY = y;
      } else if (!g.hasLitTorch && g.step === 0) {
        g.flintX = clamp(x, 80, 240);
        g.flintY = clamp(y, 90, 215);
        if (moveLen > 5 && dist(x, y, 160, 175) < 95) {
          g.heat = clamp(g.heat + moveLen * 0.24, 0, 100);
          if (Math.random() < 0.55) {
            spawnParticles(s, 160 + (Math.random() - 0.5) * 30, 175, '#ffae38', 3, 95);
          }
          if (g.heat >= 100) {
            g.step = 1;
            spawnParticles(s, 160, 175, '#ff7824', 18, 110);
          }
        }
      }
    } else if (g.mode === 'shelter') {
      if (g.step === 0 && g.dragging) {
        g.dragX = x;
        g.dragY = y;
        const part = g.parts[g.curPart];
        if (part && dist(x, y, part.x, part.y) < 44) {
          part.placed = true;
          g.dragging = false;
          g.dragX = 160;
          g.dragY = 274;
          spawnParticles(s, part.x, part.y, '#9ce072', 10, 70);
          g.curPart++;
          if (g.curPart >= g.parts.length) {
            g.step = 1;
          }
        }
      } else if (g.step === 1) {
        if (dist(x, y, g.tieX, g.tieY) < 68) {
          g.tieProg = clamp(g.tieProg + moveLen * 0.45, 0, 100);
          if (Math.random() < 0.25) spawnParticles(s, g.tieX, g.tieY, '#d8c08d', 2, 40);
          if (g.tieProg >= 100) finishSuccess(s);
        }
      }
    } else if (g.mode === 'twist') {
      const ang = Math.atan2(y - 160, x - 160);
      if (g.lastAng !== null) {
        let da = ang - g.lastAng;
        if (da > Math.PI) da -= Math.PI * 2;
        if (da < -Math.PI) da += Math.PI * 2;
        g.prog = clamp(g.prog + Math.abs(da) * 9.5 + moveLen * 0.08, 0, 100);
        if (Math.random() < 0.22) spawnParticles(s, 160, 160, '#d8c08d', 2, 45);
        if (g.prog >= 100) finishSuccess(s);
      }
      g.lastAng = ang;
    } else if (g.mode === 'roll') {
      if (g.draggingRoll) {
        const dx = x - g.rollX;
        const offY = Math.abs(y - 160);
        if (dx > 0) {
          const factor = offY < 46 ? 1 : 0.45;
          g.rollX = clamp(g.rollX + dx * factor, 64, 256);
          if (Math.random() < 0.3) spawnParticles(s, g.rollX, 160, '#e3d6b8', 2, 40);
          if (g.rollX >= 252) {
            g.draggingRoll = false;
            finishSuccess(s);
          }
        }
      }
    } else if (g.mode === 'grind') {
      g.pestleX = clamp(x, 86, 234);
      g.pestleY = clamp(y, 86, 234);
      if (dist(x, y, 160, 160) < 80 && moveLen > 2) {
        g.prog = clamp(g.prog + moveLen * 0.16, 0, 100);
        if (Math.random() < 0.35) {
          spawnParticles(s, x, y, Math.random() < 0.7 ? '#63a845' : '#f2eed8', 2, 45);
        }
        if (g.prog >= 100) finishSuccess(s);
      }
    } else if (g.mode === 'sharpen') {
      g.bladeX = clamp(x, 62, 258);
      g.bladeY = clamp(y, 106, 212);
      const onStone = x >= 68 && x <= 252 && y >= 120 && y <= 202;
      const horiz = Math.abs(x - s.prevX);
      if (onStone && horiz > 2.5) {
        const mult = g.isUpgrade ? 0.13 : 0.17;
        g.prog = clamp(g.prog + horiz * mult, 0, 100);
        g.gleam = Math.min(1, g.gleam + 0.18);
        if (Math.random() < 0.55) {
          spawnParticles(s, x, 160 + (Math.random() - 0.5) * 18, Math.random() < 0.5 ? '#ffe38a' : '#fff8dc', 3, 105);
        }
        if (g.prog >= 100) finishSuccess(s);
      }
    } else if (g.mode === 'weave') {
      const target = g.pts[g.nextIdx];
      if (target && dist(x, y, target.x, target.y) < 34) {
        g.nextIdx++;
        spawnParticles(s, target.x, target.y, g.isFur ? '#efe6cf' : '#e3cb98', 7, 55);
        if (g.nextIdx >= g.pts.length) finishSuccess(s);
      }
    } else if (g.mode === 'clay') {
      if (dist(x, y, 160, 165) < 92) {
        g.prog = clamp(g.prog + moveLen * 0.2, 0, 100);
        if (Math.random() < 0.2) spawnParticles(s, x, y, '#b8764d', 2, 40);
        if (g.prog >= 100) finishSuccess(s);
      }
    } else if (g.mode === 'layers') {
      if (g.dragging) {
        g.dragX = x;
        g.dragY = y;
        if (dist(x, y, 160, 150) < 52) {
          g.items[g.curIdx].placed = true;
          g.dragging = false;
          g.dragX = 160;
          g.dragY = 276;
          spawnParticles(s, 160, 150, '#9ce072', 10, 65);
          g.curIdx++;
          if (g.curIdx >= g.items.length) finishSuccess(s);
        }
      }
    } else if (g.mode === 'poison') {
      if (g.dragIdx >= 0) {
        const a = g.arrows[g.dragIdx];
        a.x = x - 26;
        a.y = y;
        if (dist(x, y, 240, 160) < 42) {
          a.coated = true;
          a.x = 86;
          a.y = 100 + g.dragIdx * 60;
          g.dragIdx = -1;
          spawnParticles(s, 240, 160, '#62e046', 12, 75);
          if (g.arrows.every((ar) => ar.coated)) finishSuccess(s);
        }
      }
    }
  }

  function onPointerUp(s) {
    if (s.done) return;
    const g = s.game;

    if (g.mode === 'bow') {
      if (g.step === 1 && g.draggingBend) {
        g.draggingBend = false;
        if (g.bend >= 0.62 && g.bend <= 0.94) {
          g.step = 2;
          g.strX = 160;
          g.strY = 62 + g.bend * 22;
          spawnParticles(s, 160, 160, '#9ce072', 14, 80);
        } else {
          g.bend = 0;
          s.mistakes++;
          setStepText(s, 'Недогнул! Потяни нижний конец вверх в зелёную зону');
        }
      }
      g.draggingString = false;
    } else if (g.mode === 'lash') {
      g.draggingPart = false;
      g.draggingTie = false;
    } else if (g.mode === 'fire') {
      g.draggingTorch = false;
    } else if (g.mode === 'shelter') {
      g.dragging = false;
      g.dragX = 160;
      g.dragY = 274;
    } else if (g.mode === 'twist') {
      g.lastAng = null;
    } else if (g.mode === 'roll') {
      g.draggingRoll = false;
    } else if (g.mode === 'layers') {
      g.dragging = false;
      g.dragX = 160;
      g.dragY = 276;
    } else if (g.mode === 'poison') {
      if (g.dragIdx >= 0) {
        g.arrows[g.dragIdx].x = 86;
        g.arrows[g.dragIdx].y = 100 + g.dragIdx * 60;
        g.dragIdx = -1;
      }
    }
  }

  // === ОБНОВЛЕНИЕ ===
  function updateSession(s, dt) {
    for (let i = s.particles.length - 1; i >= 0; i--) {
      const p = s.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        s.particles.splice(i, 1);
        continue;
      }
      p.vy += 120 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    if (s.done) return;
    const g = s.game;

    if (g.mode === 'bow') {
      if (g.shake > 0) g.shake = Math.max(0, g.shake - dt);
      if (g.step === 0) setStepText(s, 'Намотай тетиву на верхний конец (води пальцем по метке)');
      else if (g.step === 1 && g.shake <= 0) setStepText(s, 'Согни ветку: тяни нижний конец вверх в зелёную зону');
      else if (g.step === 2) setStepText(s, 'Натяни тетиву: перетащи узел сверху на нижний конец');
      else if (g.step === 3) setStepText(s, 'Подвяжи узел на нижнем конце (поводи по метке)');
    } else if (g.mode === 'lash') {
      if (g.step === 0) setStepText(s, `Перетащи «${g.cfg.headLabel}» на древко`);
      else if (g.step === 1) setStepText(s, 'Обмотай верёвкой крест-накрест по мигающим точкам');
      else setStepText(s, 'Потяни хвостик верёвки вправо — затяни узел!');
    } else if (g.mode === 'fire') {
      if (g.hasLitTorch) {
        setStepText(s, 'Поднеси горящий факел к труту и подержи');
        if (dist(g.torchX, g.torchY, 160, 195) < 52) {
          g.torchHold += dt;
          if (Math.random() < 0.45) spawnParticles(s, 160, 190, '#ffae38', 2, 70);
          if (g.torchHold >= 1.1) finishSuccess(s);
        }
      } else if (g.step === 0) {
        g.heat = Math.max(0, g.heat - dt * 7);
        setStepText(s, 'Быстро чиркай кремнем по труту, высекая искры!');
      } else {
        setStepText(s, 'Раздувай угли: удерживай/отпускай экран в зелёной зоне');
        g.air = clamp(g.air + (s.pointerDown ? 0.58 : -0.44) * dt, 0.05, 1);
        if (g.air >= 0.42 && g.air <= 0.78) {
          g.blowHold += dt;
          if (Math.random() < 0.35) spawnParticles(s, 160, 175, '#ff9830', 2, 80);
          if (g.blowHold >= 2.1) finishSuccess(s);
        } else if (g.air > 0.92) {
          g.blowHold = Math.max(0, g.blowHold - dt * 0.6);
        }
      }
    } else if (g.mode === 'shelter') {
      if (g.step === 0) {
        const part = g.parts[g.curPart];
        setStepText(s, `Установи деталь: ${part ? part.label : ''} (перетащи на контур)`);
      } else {
        setStepText(s, g.tieHint);
      }
    } else if (g.mode === 'twist') {
      setStepText(s, 'Крути по кругу, чтобы свить волокна в крепкую верёвку');
    } else if (g.mode === 'roll') {
      setStepText(s, 'Тяни рулон слева направо — плотно сверни полоску лыка в бинт');
    } else if (g.mode === 'grind') {
      setStepText(s, 'Растирай травы по камню кругами, чтобы выделился целебный сок');
    } else if (g.mode === 'sharpen') {
      g.gleam = Math.max(0, g.gleam - dt * 2.2);
      setStepText(
        s,
        g.isUpgrade
          ? 'Доводи и усиливай орудие: води вдоль камня влево-вправо до искр!'
          : 'Заточка кромки: води лезвием влево-вправо по точильному камню!'
      );
    } else if (g.mode === 'weave') {
      setStepText(
        s,
        g.isFur
          ? `Сшей меховую накидку костяной иглой по стежкам (${g.nextIdx}/${g.pts.length})`
          : `Шнуровка и плетение: проведи по петлям (${g.nextIdx}/${g.pts.length})`
      );
    } else if (g.mode === 'clay') {
      setStepText(s, 'Води пальцем по глине, вытягивая ровные стенки котелка');
    } else if (g.mode === 'layers') {
      const it = g.items[g.curIdx];
      setStepText(s, `Уложи слой: ${it ? it.label : ''} (перетащи в центр)`);
    } else if (g.mode === 'poison') {
      const doneCnt = g.arrows.filter((a) => a.coated).length;
      setStepText(s, `Смажь наконечники стрел ядом (${doneCnt}/3): тяни в зелёную каплю`);
    } else if (g.mode === 'chop') {
      g.shake = Math.max(0, g.shake - dt);
      g.axeFlash = Math.max(0, g.axeFlash - dt);
      setStepText(s, `Бей топором по светящейся зарубке на стволе (${g.hits}/${g.hitsNeeded})`);
    }
  }

  // === ОТРИСОВКА ===
  function drawPulseRing(c, x, y, r, t, col = '#9ce072') {
    const pulse = 1 + Math.sin(t * 7) * 0.14;
    c.save();
    c.strokeStyle = col;
    c.lineWidth = 2.5;
    c.globalAlpha = 0.85;
    c.beginPath();
    c.arc(x, y, r * pulse, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function renderSession(s) {
    const c = s.ctx;
    const g = s.game;

    c.fillStyle = '#18201b';
    c.fillRect(0, 0, SIZE, SIZE);

    const grad = c.createRadialGradient(160, 155, 20, 160, 160, 175);
    grad.addColorStop(0, 'rgba(132, 176, 103, 0.11)');
    grad.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    c.fillStyle = grad;
    c.fillRect(0, 0, SIZE, SIZE);

    if (g.mode === 'bow') drawBow(c, g, s.time);
    else if (g.mode === 'lash') drawLash(c, g, s.time);
    else if (g.mode === 'fire') drawFire(c, g, s.time);
    else if (g.mode === 'shelter') drawShelter(c, g, s.time);
    else if (g.mode === 'twist') drawTwist(c, g, s.time);
    else if (g.mode === 'roll') drawRoll(c, g, s.time);
    else if (g.mode === 'grind') drawGrind(c, g, s.time);
    else if (g.mode === 'sharpen') drawSharpen(c, g, s.time);
    else if (g.mode === 'weave') drawWeave(c, g, s.time);
    else if (g.mode === 'clay') drawClay(c, g, s.time);
    else if (g.mode === 'layers') drawLayers(c, g, s.time);
    else if (g.mode === 'poison') drawPoison(c, g, s.time);
    else if (g.mode === 'chop') drawChop(c, g, s.time);

    for (const p of s.particles) {
      c.save();
      c.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  function drawChop(c, g, t) {
    const shX = g.shake > 0 ? Math.sin(t * 95) * 6 : 0;
    const isBirch = g.treeType === 'birch';
    const progress = g.hits / Math.max(1, g.hitsNeeded);

    // Земля и основание пня
    c.fillStyle = '#2c3825';
    c.beginPath();
    c.ellipse(160, 272, 92, 20, 0, 0, Math.PI * 2);
    c.fill();

    // Нижняя часть ствола (пень)
    c.save();
    c.translate(160 + shX * 0.4, 272);
    c.fillStyle = isBirch ? '#e5e0d4' : '#5e4129';
    roundRectPath(c, -34, -96, 68, 96, 8);
    c.fill();
    if (isBirch) {
      c.strokeStyle = '#292723';
      c.lineWidth = 3;
      for (const yy of [-75, -52, -30, -14]) {
        c.beginPath();
        c.moveTo(-24, yy);
        c.lineTo(14, yy + 2);
        c.stroke();
      }
    }
    c.restore();

    // Верхняя часть ствола (наклоняется по мере рубки)
    c.save();
    c.translate(160 + shX, 178);
    c.rotate(g.lean);
    c.fillStyle = isBirch ? '#ece8dc' : '#6b4a2f';
    roundRectPath(c, -32, -142, 64, 146, 8);
    c.fill();
    if (isBirch) {
      c.strokeStyle = '#292723';
      c.lineWidth = 3;
      for (const yy of [-120, -94, -66, -40, -18]) {
        c.beginPath();
        c.moveTo(-22, yy);
        c.lineTo(18, yy - 1);
        c.stroke();
      }
    } else {
      c.strokeStyle = '#472f1d';
      c.lineWidth = 2.5;
      for (const xx of [-16, 0, 16]) {
        c.beginPath();
        c.moveTo(xx, -135);
        c.lineTo(xx + 2, -6);
        c.stroke();
      }
    }
    c.restore();

    // Клиновидный заруб в древесине (растёт с каждым ударом)
    const cutDepth = 10 + progress * 34;
    c.fillStyle = '#dec08c';
    c.beginPath();
    c.moveTo(160 + shX + 34, 162);
    c.lineTo(160 + shX + 34 - cutDepth, 176);
    c.lineTo(160 + shX + 34, 190);
    c.closePath();
    c.fill();

    c.beginPath();
    c.moveTo(160 + shX - 34, 164);
    c.lineTo(160 + shX - 34 + cutDepth * 0.82, 176);
    c.lineTo(160 + shX - 34, 188);
    c.closePath();
    c.fill();

    // Светящаяся точка удара топором
    const tx = 160 + g.targetSide * 32;
    const ty = g.targetY;
    c.fillStyle = 'rgba(242, 200, 110, 0.25)';
    c.beginPath();
    c.arc(tx, ty, 24, 0, Math.PI * 2);
    c.fill();
    drawPulseRing(c, tx, ty, 26, t, '#f2da8d');

    // Вспышка удара
    if (g.axeFlash > 0) {
      c.strokeStyle = 'rgba(255, 240, 195, 0.9)';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(tx + g.targetSide * 34, ty - 28);
      c.lineTo(tx - g.targetSide * 10, ty + 10);
      c.stroke();
    }

    // Полоса прогресса валки
    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 58, 294, 204, 11, 6);
    c.fill();
    c.fillStyle = '#9ce072';
    roundRectPath(c, 58, 294, progress * 204, 11, 6);
    c.fill();
  }

  function drawBow(c, g, t) {
    const shX = g.shake > 0 ? Math.sin(t * 70) * 6 : 0;
    const topY = 58 + g.bend * 20;
    const botY = 262 - g.bend * 56;
    const curveX = 160 - g.bend * 78 + shX;

    if (g.step === 1) {
      const zTop = 262 - 0.92 * 56;
      const zBot = 262 - 0.62 * 56;
      c.fillStyle = 'rgba(132, 200, 96, 0.22)';
      c.strokeStyle = 'rgba(156, 224, 114, 0.7)';
      c.lineWidth = 1.5;
      roundRectPath(c, 122, zTop, 76, zBot - zTop, 10);
      c.fill();
      c.stroke();
    }

    c.save();
    c.strokeStyle = '#7b5638';
    c.lineWidth = 13;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(160 + shX, topY);
    c.quadraticCurveTo(curveX, (topY + botY) / 2, 160 + shX, botY);
    c.stroke();
    c.strokeStyle = '#9c714c';
    c.lineWidth = 5;
    c.stroke();
    c.restore();

    if (g.wrapProg > 0) {
      const wraps = Math.ceil((g.wrapProg / 100) * 5);
      c.strokeStyle = '#d9c394';
      c.lineWidth = 3;
      for (let i = 0; i < wraps; i++) {
        c.beginPath();
        c.moveTo(150 + shX, topY + 2 + i * 4);
        c.lineTo(170 + shX, topY + 2 + i * 4);
        c.stroke();
      }
    }

    if (g.step >= 2) {
      const sx = g.step === 2 ? g.strX : 160 + shX;
      const sy = g.step === 2 ? g.strY : botY;
      c.strokeStyle = '#e5d4a8';
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(160 + shX, topY + 4);
      c.lineTo(sx, sy);
      c.stroke();

      c.fillStyle = '#f2e0a2';
      c.beginPath();
      c.arc(sx, sy, 8, 0, Math.PI * 2);
      c.fill();
    }

    if (g.step === 3 && g.knotProg > 0) {
      const wraps = Math.ceil((g.knotProg / 100) * 5);
      c.strokeStyle = '#d9c394';
      c.lineWidth = 3;
      for (let i = 0; i < wraps; i++) {
        c.beginPath();
        c.moveTo(150 + shX, botY - 2 - i * 4);
        c.lineTo(170 + shX, botY - 2 - i * 4);
        c.stroke();
      }
    }

    if (g.step === 0) drawPulseRing(c, 160, topY, 24, t);
    else if (g.step === 1) drawPulseRing(c, 160, botY, 22, t, '#f2da8d');
    else if (g.step === 2) {
      drawPulseRing(c, g.strX, g.strY, 16, t, '#f2da8d');
      drawPulseRing(c, 160, botY, 22, t, '#9ce072');
    } else if (g.step === 3) drawPulseRing(c, 160, botY, 24, t);
  }

  function drawLash(c, g, t) {
    c.save();
    c.fillStyle = '#755236';
    roundRectPath(c, g.cx - 10, 68, 20, 215, 8);
    c.fill();
    c.restore();

    const tx = g.cfg.kind === 'axe' ? g.cx + 22 : g.cx;
    const ty = g.cfg.kind === 'axe' ? g.cy : g.cy - 20;
    if (g.step === 0) {
      drawPulseRing(c, tx, ty, 24, t, '#9ce072');
    }

    c.save();
    c.fillStyle = g.cfg.headColor;
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.lineWidth = 2;
    if (g.cfg.kind === 'axe') {
      roundRectPath(c, g.partX - 28, g.partY - 18, 56, 36, 10);
      c.fill();
      c.stroke();
    } else if (g.cfg.kind === 'tip' || g.cfg.kind === 'blade') {
      c.beginPath();
      c.moveTo(g.partX, g.partY - 38);
      c.lineTo(g.partX + 18, g.partY + 14);
      c.lineTo(g.partX - 18, g.partY + 14);
      c.closePath();
      c.fill();
      c.stroke();
    } else {
      roundRectPath(c, g.partX - 20, g.partY - 22, 40, 44, 12);
      c.fill();
      c.stroke();
    }
    c.restore();

    if (g.step === 0) drawPulseRing(c, g.partX, g.partY, 26, t, '#f2da8d');

    c.strokeStyle = '#d9c292';
    c.lineWidth = 5;
    c.lineCap = 'round';
    for (const [x1, y1, x2, y2] of g.lashLines) {
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    }

    if (g.step === 1) {
      const tgt = g.lashTargets[g.lashIdx];
      if (tgt) drawPulseRing(c, tgt.x, tgt.y, 18, t, '#9ce072');
    } else if (g.step === 2) {
      c.strokeStyle = '#e6d2a2';
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(g.cx, g.cy + 16);
      c.lineTo(g.tieX, g.tieY);
      c.stroke();

      c.strokeStyle = 'rgba(156, 224, 114, 0.55)';
      c.setLineDash([6, 6]);
      c.beginPath();
      c.moveTo(g.tieX + 12, g.tieY);
      c.lineTo(268, g.tieY);
      c.stroke();
      c.setLineDash([]);

      drawPulseRing(c, g.tieX, g.tieY, 16, t, '#f2da8d');
      drawPulseRing(c, 266, g.tieY, 14, t, '#9ce072');
    }
  }

  function drawFire(c, g, t) {
    c.fillStyle = '#6c7270';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.beginPath();
      c.arc(160 + Math.cos(a) * 68, 195 + Math.sin(a) * 34, 14, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = '#6a4a31';
    c.lineWidth = 9;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(112, 206);
    c.lineTo(208, 184);
    c.moveTo(118, 180);
    c.lineTo(202, 208);
    c.stroke();

    c.fillStyle = '#ded8c5';
    c.beginPath();
    c.ellipse(160, 195, 24, 13, 0, 0, Math.PI * 2);
    c.fill();

    const glow = g.hasLitTorch ? g.torchHold / 1.1 : g.step === 0 ? g.heat / 100 : 0.4 + g.blowHold / 2.6;
    if (glow > 0.08) {
      const flH = 18 + glow * 58 + Math.sin(t * 18) * 5;
      c.fillStyle = 'rgba(242, 108, 33, 0.88)';
      c.beginPath();
      c.moveTo(136, 195);
      c.quadraticCurveTo(160, 195 - flH * 1.4, 184, 195);
      c.fill();

      c.fillStyle = '#ffdf6b';
      c.beginPath();
      c.moveTo(148, 195);
      c.quadraticCurveTo(160, 195 - flH * 0.9, 172, 195);
      c.fill();
    }

    if (g.hasLitTorch) {
      c.strokeStyle = '#735034';
      c.lineWidth = 9;
      c.beginPath();
      c.moveTo(g.torchX, g.torchY + 34);
      c.lineTo(g.torchX, g.torchY);
      c.stroke();
      c.fillStyle = '#ff8c2b';
      c.beginPath();
      c.arc(g.torchX, g.torchY - 6, 12 + Math.sin(t * 16) * 2, 0, Math.PI * 2);
      c.fill();
      drawPulseRing(c, 160, 195, 32, t, '#ffae42');
    } else if (g.step === 0) {
      c.fillStyle = '#43484f';
      c.beginPath();
      c.arc(g.flintX, g.flintY, 18, 0, Math.PI * 2);
      c.fill();
      drawPulseRing(c, 160, 175, 42, t, '#ffae42');

      c.fillStyle = 'rgba(255,255,255,0.14)';
      roundRectPath(c, 50, 265, 220, 14, 7);
      c.fill();
      c.fillStyle = '#f28b29';
      roundRectPath(c, 50, 265, (g.heat / 100) * 220, 14, 7);
      c.fill();
    } else {
      c.fillStyle = 'rgba(255,255,255,0.14)';
      roundRectPath(c, 40, 252, 240, 18, 9);
      c.fill();
      c.fillStyle = 'rgba(128, 206, 92, 0.35)';
      c.fillRect(40 + 240 * 0.42, 252, 240 * 0.36, 18);

      const mx = 40 + g.air * 240;
      c.fillStyle = '#ffffff';
      roundRectPath(c, mx - 5, 248, 10, 26, 4);
      c.fill();

      c.fillStyle = 'rgba(255,255,255,0.12)';
      roundRectPath(c, 70, 282, 180, 10, 5);
      c.fill();
      c.fillStyle = '#9ce072';
      roundRectPath(c, 70, 282, clamp(g.blowHold / 2.1, 0, 1) * 180, 10, 5);
      c.fill();
    }
  }

  function traceShelterPartPath(c, p) {
    if (p.isRoof) {
      c.beginPath();
      c.moveTo(0, -54);
      c.lineTo(64, 54);
      c.lineTo(-64, 54);
      c.closePath();
    } else if (p.isFunnel) {
      c.beginPath();
      c.moveTo(-p.w / 2, -p.len / 2);
      c.lineTo(p.w / 2, -p.len / 2);
      c.lineTo(p.w * 0.2, p.len / 2);
      c.lineTo(-p.w * 0.2, p.len / 2);
      c.closePath();
    } else if (p.isBrazier) {
      c.beginPath();
      c.moveTo(-p.w / 2, -p.len / 2);
      c.lineTo(p.w / 2, -p.len / 2);
      c.lineTo(p.w * 0.32, p.len / 2);
      c.lineTo(-p.w * 0.32, p.len / 2);
      c.closePath();
    } else if (p.isSpike) {
      c.beginPath();
      c.moveTo(0, -p.len / 2 - 14);
      c.lineTo(p.w / 2, -p.len / 2 + 12);
      c.lineTo(p.w / 2, p.len / 2);
      c.lineTo(-p.w / 2, p.len / 2);
      c.lineTo(-p.w / 2, -p.len / 2 + 12);
      c.closePath();
    } else {
      roundRectPath(c, -p.w / 2, -p.len / 2, p.w, p.len, 5);
    }
  }

  function drawShelter(c, g, t) {
    c.fillStyle = '#2d3b27';
    c.fillRect(24, 214, 272, 14);

    for (let i = 0; i < g.parts.length; i++) {
      const p = g.parts[i];
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      if (p.placed) {
        c.fillStyle = p.col;
        if (p.isHooks) {
          c.strokeStyle = p.col;
          c.lineWidth = 4;
          for (let h = -36; h <= 36; h += 24) {
            c.beginPath();
            c.moveTo(h, -24);
            c.lineTo(h, 14);
            c.arc(h + 6, 14, 6, Math.PI, 0, true);
            c.stroke();
          }
        } else {
          traceShelterPartPath(c, p);
          c.fill();
          if (p.isBasin) {
            c.fillStyle = '#5bb7cc';
            roundRectPath(c, -p.w * 0.38, -p.len * 0.3, p.w * 0.76, p.len * 0.38, 4);
            c.fill();
          } else if (p.isBrazier) {
            c.fillStyle = '#2c2520';
            roundRectPath(c, -p.w * 0.38, -p.len * 0.56, p.w * 0.76, 12, 4);
            c.fill();
          } else if (p.isSpike) {
            c.fillStyle = '#b59466';
            c.beginPath();
            c.moveTo(0, -p.len / 2 - 14);
            c.lineTo(p.w / 2, -p.len / 2 + 12);
            c.lineTo(-p.w / 2, -p.len / 2 + 12);
            c.closePath();
            c.fill();
          }
        }
      } else if (g.step === 0 && i === g.curPart) {
        c.strokeStyle = '#9ce072';
        c.lineWidth = 2.5;
        c.setLineDash([6, 5]);
        traceShelterPartPath(c, p);
        c.stroke();
        c.setLineDash([]);
      }
      c.restore();
    }

    if (g.step === 0) {
      const p = g.parts[g.curPart];
      if (p) {
        drawPulseRing(c, p.x, p.y, 24, t, '#9ce072');
        c.fillStyle = p.col;
        roundRectPath(c, g.dragX - 58, g.dragY - 15, 116, 30, 10);
        c.fill();
        c.fillStyle = '#f4f6f0';
        c.font = 'bold 11px sans-serif';
        c.textAlign = 'center';
        c.fillText(p.label, g.dragX, g.dragY + 4);
        if (!g.dragging) drawPulseRing(c, g.dragX, g.dragY, 26, t, '#f2da8d');
      }
    } else {
      drawPulseRing(c, g.tieX, g.tieY, 28, t, '#f2da8d');
      c.strokeStyle = '#e0c994';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(g.tieX, g.tieY, 18, -Math.PI / 2, -Math.PI / 2 + (g.tieProg / 100) * Math.PI * 2);
      c.stroke();
    }
  }

  function drawTwist(c, g, t) {
    drawPulseRing(c, 160, 160, 88, t, 'rgba(156, 224, 114, 0.55)');

    const turns = 1.5 + (g.prog / 100) * 6.5;
    for (let strand = 0; strand < 2; strand++) {
      c.strokeStyle = strand === 0 ? '#d8c08d' : '#a88c5d';
      c.lineWidth = 9;
      c.lineCap = 'round';
      c.beginPath();
      for (let i = 0; i <= 40; i++) {
        const k = i / 40;
        const y = 66 + k * 188;
        const amp = 26 * (1 - (g.prog / 100) * 0.58);
        const x = 160 + Math.sin(k * Math.PI * turns + strand * Math.PI) * amp;
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.stroke();
    }

    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 60, 276, 200, 12, 6);
    c.fill();
    c.fillStyle = '#9ce072';
    roundRectPath(c, 60, 276, (g.prog / 100) * 200, 12, 6);
    c.fill();
  }

  function drawRoll(c, g, t) {
    const pct = clamp((g.rollX - 64) / (252 - 64), 0, 1);

    c.strokeStyle = 'rgba(156, 224, 114, 0.35)';
    c.lineWidth = 2;
    c.setLineDash([7, 6]);
    c.beginPath();
    c.moveTo(64, 160);
    c.lineTo(256, 160);
    c.stroke();
    c.setLineDash([]);

    if (g.rollX < 254) {
      c.fillStyle = '#d9ccb0';
      roundRectPath(c, g.rollX, 134, 260 - g.rollX, 52, 8);
      c.fill();
      c.strokeStyle = 'rgba(110, 88, 56, 0.35)';
      c.lineWidth = 1.5;
      for (let lx = g.rollX + 18; lx < 252; lx += 22) {
        c.beginPath();
        c.moveTo(lx, 138);
        c.lineTo(lx, 182);
        c.stroke();
      }
    }

    const rad = 14 + pct * 22;
    c.fillStyle = '#e5dac2';
    c.strokeStyle = '#9e8b67';
    c.lineWidth = 3;
    c.beginPath();
    c.arc(g.rollX, 160, rad, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.strokeStyle = '#8b7754';
    c.lineWidth = 2;
    c.beginPath();
    const turns = 1.2 + pct * 3.5;
    for (let i = 0; i <= 36; i++) {
      const k = i / 36;
      const a = k * Math.PI * 2 * turns;
      const r = k * (rad - 4);
      const sx = g.rollX + Math.cos(a) * r;
      const sy = 160 + Math.sin(a) * r;
      if (i === 0) c.moveTo(sx, sy);
      else c.lineTo(sx, sy);
    }
    c.stroke();

    drawPulseRing(c, g.rollX, 160, rad + 8, t, '#f2da8d');
    drawPulseRing(c, 254, 160, 16, t, '#9ce072');

    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 60, 276, 200, 12, 6);
    c.fill();
    c.fillStyle = '#9ce072';
    roundRectPath(c, 60, 276, pct * 200, 12, 6);
    c.fill();
  }

  function drawGrind(c, g, t) {
    const k = g.prog / 100;

    c.fillStyle = '#5e6360';
    c.strokeStyle = 'rgba(255,255,255,0.16)';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(160, 162, 92, 82, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    c.fillStyle = '#474c49';
    c.beginPath();
    c.ellipse(160, 162, 72, 62, 0, 0, Math.PI * 2);
    c.fill();

    if (k > 0.05) {
      c.fillStyle = 'rgba(88, 152, 64, 0.85)';
      c.beginPath();
      c.ellipse(160, 162, 22 + k * 42, 18 + k * 34, 0.2, 0, Math.PI * 2);
      c.fill();
    }

    const leafScale = Math.max(0.25, 1 - k * 0.78);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      c.save();
      c.translate(160 + Math.cos(a) * 30 * leafScale, 162 + Math.sin(a) * 24 * leafScale);
      c.rotate(a);
      c.fillStyle = '#4b8f39';
      c.beginPath();
      c.ellipse(0, 0, 22 * leafScale, 11 * leafScale, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.8;
      c.fillStyle = '#f2eed8';
      c.beginPath();
      c.arc(160 + Math.cos(a) * 34 * leafScale, 162 + Math.sin(a) * 26 * leafScale, 6 * leafScale, 0, Math.PI * 2);
      c.fill();
    }

    c.fillStyle = '#8b918c';
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(g.pestleX, g.pestleY, 18, 0, Math.PI * 2);
    c.fill();
    c.stroke();

    drawPulseRing(c, 160, 162, 54, t, '#9ce072');

    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 60, 276, 200, 12, 6);
    c.fill();
    c.fillStyle = '#9ce072';
    roundRectPath(c, 60, 276, k * 200, 12, 6);
    c.fill();
  }

  function drawSharpen(c, g, t) {
    const k = g.prog / 100;

    c.fillStyle = '#6f7470';
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.lineWidth = 2.5;
    roundRectPath(c, 64, 134, 192, 56, 12);
    c.fill();
    c.stroke();

    c.fillStyle = '#5a5f5b';
    roundRectPath(c, 74, 144, 172, 36, 8);
    c.fill();

    c.strokeStyle = 'rgba(242, 218, 141, 0.45)';
    c.lineWidth = 2;
    c.setLineDash([6, 6]);
    c.beginPath();
    c.moveTo(86, 162);
    c.lineTo(234, 162);
    c.stroke();
    c.setLineDash([]);

    c.save();
    c.translate(g.bladeX, g.bladeY);
    c.rotate(-0.28);

    const headCol = g.isBone ? '#ebe3cc' : g.toolType === 'axe' ? '#8c9296' : '#4a5058';
    const edgeCol = g.gleam > 0.1 ? '#fff7c2' : '#cfd9d4';

    c.fillStyle = '#755338';
    roundRectPath(c, -62, -7, 46, 14, 5);
    c.fill();

    if (g.toolType === 'axe') {
      c.fillStyle = headCol;
      roundRectPath(c, -20, -24, 48, 38, 8);
      c.fill();
      c.strokeStyle = edgeCol;
      c.lineWidth = 3 + k * 2;
      c.beginPath();
      c.moveTo(28, -20);
      c.lineTo(28, 10);
      c.stroke();
    } else {
      c.fillStyle = headCol;
      c.beginPath();
      c.moveTo(-18, -11);
      c.lineTo(44, 0);
      c.lineTo(-18, 11);
      c.closePath();
      c.fill();
      c.strokeStyle = edgeCol;
      c.lineWidth = 2.5 + k * 1.8;
      c.beginPath();
      c.moveTo(-14, 9);
      c.lineTo(44, 0);
      c.stroke();
    }
    c.restore();

    drawPulseRing(c, g.bladeX, g.bladeY, 24, t, '#f2da8d');

    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 60, 266, 200, 14, 7);
    c.fill();
    c.fillStyle = g.isUpgrade ? '#f0c451' : '#9ce072';
    roundRectPath(c, 60, 266, k * 200, 14, 7);
    c.fill();
  }

  function drawWeave(c, g, t) {
    if (g.isFur) {
      c.fillStyle = '#6d4d34';
      c.strokeStyle = '#c4a678';
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(118, 66);
      c.quadraticCurveTo(160, 82, 202, 66);
      c.lineTo(242, 114);
      c.lineTo(224, 244);
      c.quadraticCurveTo(160, 264, 96, 244);
      c.lineTo(78, 114);
      c.closePath();
      c.fill();
      c.stroke();
    } else {
      c.fillStyle = '#5c432d';
      c.strokeStyle = 'rgba(255,255,255,0.18)';
      c.lineWidth = 2;
      roundRectPath(c, 74, 62, 172, 196, 22);
      c.fill();
      c.stroke();
    }

    if (g.nextIdx > 1) {
      c.strokeStyle = g.isFur ? '#efe5cc' : '#e0ca96';
      c.lineWidth = 5;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(g.pts[0].x, g.pts[0].y);
      for (let i = 1; i < g.nextIdx; i++) c.lineTo(g.pts[i].x, g.pts[i].y);
      c.stroke();
    }

    for (let i = 0; i < g.pts.length; i++) {
      const p = g.pts[i];
      const done = i < g.nextIdx;
      const isCur = i === g.nextIdx;
      c.fillStyle = done ? '#9ce072' : isCur ? '#f2da8d' : '#2a241d';
      c.strokeStyle = '#d9c292';
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(p.x, p.y, 12, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      if (isCur) drawPulseRing(c, p.x, p.y, 20, t, '#9ce072');
    }
  }

  function drawClay(c, g, t) {
    const k = g.prog / 100;
    c.strokeStyle = 'rgba(156, 224, 114, 0.55)';
    c.lineWidth = 2;
    c.setLineDash([6, 6]);
    roundRectPath(c, 96, 86, 128, 152, 28);
    c.stroke();
    c.setLineDash([]);

    const w = 152 - k * 24;
    const h = 76 + k * 76;
    const y = 238 - h;
    c.fillStyle = '#a66a44';
    roundRectPath(c, 160 - w / 2, y, w, h, 36 - k * 10);
    c.fill();

    if (k > 0.25) {
      c.fillStyle = '#472a19';
      c.beginPath();
      c.ellipse(160, y + 10, w * 0.38, 11, 0, 0, Math.PI * 2);
      c.fill();
    }

    drawPulseRing(c, 160, y + h / 2, 54, t, '#f2da8d');

    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 60, 276, 200, 12, 6);
    c.fill();
    c.fillStyle = '#9ce072';
    roundRectPath(c, 60, 276, k * 200, 12, 6);
    c.fill();
  }

  function drawLayers(c, g, t) {
    c.strokeStyle = 'rgba(255,255,255,0.28)';
    c.lineWidth = 3;
    c.beginPath();
    if (g.isFilter) {
      c.moveTo(92, 74);
      c.lineTo(228, 74);
      c.lineTo(176, 224);
      c.lineTo(144, 224);
    } else {
      c.moveTo(100, 74);
      c.lineTo(220, 74);
      c.lineTo(206, 224);
      c.lineTo(114, 224);
    }
    c.closePath();
    c.fillStyle = 'rgba(255,255,255,0.05)';
    c.fill();
    c.stroke();

    let curY = 220;
    for (const it of g.items) {
      if (!it.placed) continue;
      c.fillStyle = it.col;
      roundRectPath(c, 118, curY - it.h, 84, it.h - 3, 8);
      c.fill();
      c.fillStyle = '#fff';
      c.font = 'bold 11px sans-serif';
      c.textAlign = 'center';
      c.fillText(it.label, 160, curY - it.h / 2 + 4);
      curY -= it.h;
    }

    drawPulseRing(c, 160, 150, 32, t, '#9ce072');

    const cur = g.items[g.curIdx];
    if (cur) {
      c.fillStyle = cur.col;
      roundRectPath(c, g.dragX - 44, g.dragY - 16, 88, 32, 12);
      c.fill();
      c.fillStyle = cur.label === 'Береста' || cur.label === 'Дно' ? '#1c211d' : '#fff';
      c.font = 'bold 12px sans-serif';
      c.textAlign = 'center';
      c.fillText(cur.label, g.dragX, g.dragY + 4);
      if (!g.dragging) drawPulseRing(c, g.dragX, g.dragY, 26, t, '#f2da8d');
    }
  }

  function drawPoison(c, g, t) {
    c.fillStyle = 'rgba(84, 198, 54, 0.3)';
    c.beginPath();
    c.arc(240, 160, 42, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#5ad43d';
    c.beginPath();
    c.arc(240, 160, 26, 0, Math.PI * 2);
    c.fill();
    drawPulseRing(c, 240, 160, 34, t, '#7ef25a');

    for (let i = 0; i < g.arrows.length; i++) {
      const a = g.arrows[i];
      c.strokeStyle = '#7d5a3b';
      c.lineWidth = 6;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(a.x - 42, a.y);
      c.lineTo(a.x + 28, a.y);
      c.stroke();

      c.fillStyle = a.coated ? '#62e046' : '#535861';
      c.beginPath();
      c.moveTo(a.x + 44, a.y);
      c.lineTo(a.x + 22, a.y - 10);
      c.lineTo(a.x + 22, a.y + 10);
      c.closePath();
      c.fill();

      if (!a.coated && g.dragIdx === -1) {
        drawPulseRing(c, a.x + 28, a.y, 16, t, '#f2da8d');
      }
    }
  }

  return { start, close, isActive };
}