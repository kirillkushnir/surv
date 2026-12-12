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
  const id = recipe.id;
  if (id === 'bow') return 'bow';
  if (id === 'campfire') return 'fire';
  if (id === 'shelter') return 'shelter';
  if (id === 'rope') return 'twist';
  if (id === 'clay_pot') return 'clay';
  if (id === 'water_filter' || id === 'bark_vessel') return 'layers';
  if (id === 'poison_arrow') return 'poison';
  if (['belt', 'sling', 'backpack', 'front_pack', 'big_backpack'].includes(id)) return 'weave';
  return 'lash'; // axe, knife, spear, arrow, rod, torch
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
        spear: { headLabel: 'Наконечник', headColor: '#464b52', kind: 'tip' },
        arrow: { headLabel: 'Остриё', headColor: '#4a5057', kind: 'tip' },
        rod: { headLabel: 'Катушка', headColor: '#c9b285', kind: 'reel' },
        torch: { headLabel: 'Трут и кора', headColor: '#9c7c5a', kind: 'rag' },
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
      const parts = [
        { label: 'Левая опора', x: 112, y: 158, rot: 0.56, len: 138, w: 12, col: '#6d4c32', placed: false },
        { label: 'Правая опора', x: 208, y: 158, rot: -0.56, len: 138, w: 12, col: '#6d4c32', placed: false },
        { label: 'Конёк', x: 160, y: 112, rot: 0, len: 140, w: 10, col: '#7d593b', placed: false },
        { label: 'Крыша из хвои', x: 160, y: 158, rot: 0, len: 124, w: 96, col: '#4a6b35', isRoof: true, placed: false },
      ];
      return {
        mode,
        step: 0,
        totalSteps: 2,
        parts,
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

    if (mode === 'weave') {
      const pts = [
        { x: 104, y: 92 },
        { x: 216, y: 108 },
        { x: 104, y: 146 },
        { x: 216, y: 168 },
        { x: 104, y: 206 },
        { x: 216, y: 224 },
      ];
      return {
        mode,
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
    } else if (g.mode === 'weave') {
      const target = g.pts[g.nextIdx];
      if (target && dist(x, y, target.x, target.y) < 34) {
        g.nextIdx++;
        spawnParticles(s, target.x, target.y, '#e3cb98', 6, 55);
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
        if (part && dist(x, y, part.x, part.y) < 42) {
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
        if (dist(x, y, 160, 108) < 62) {
          g.tieProg = clamp(g.tieProg + moveLen * 0.45, 0, 100);
          if (Math.random() < 0.25) spawnParticles(s, 160, 108, '#d8c08d', 2, 40);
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
    } else if (g.mode === 'weave') {
      const target = g.pts[g.nextIdx];
      if (target && dist(x, y, target.x, target.y) < 34) {
        g.nextIdx++;
        spawnParticles(s, target.x, target.y, '#e3cb98', 7, 55);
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
      if (g.step === 0) setStepText(s, `Перетащи «${g.cfg.headLabel}» на палку`);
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
        setStepText(s, `Уложи деталь: ${part ? part.label : ''} (перетащи на контур)`);
      } else {
        setStepText(s, 'Свяжи вершину шалаша верёвкой (води по верхушке)');
      }
    } else if (g.mode === 'twist') {
      setStepText(s, 'Крути по кругу, чтобы свить волокна в крепкую верёвку');
    } else if (g.mode === 'weave') {
      setStepText(s, `Шнуровка и плетение: проведи по петлям (${g.nextIdx}/${g.pts.length})`);
    } else if (g.mode === 'clay') {
      setStepText(s, 'Води пальцем по глине, вытягивая ровные стенки котелка');
    } else if (g.mode === 'layers') {
      const it = g.items[g.curIdx];
      setStepText(s, `Уложи слой: ${it ? it.label : ''} (перетащи в центр)`);
    } else if (g.mode === 'poison') {
      const doneCnt = g.arrows.filter((a) => a.coated).length;
      setStepText(s, `Смажь наконечники стрел ядом (${doneCnt}/3): тяни в зелёную каплю`);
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

    // Фон верстака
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
    else if (g.mode === 'weave') drawWeave(c, g, s.time);
    else if (g.mode === 'clay') drawClay(c, g, s.time);
    else if (g.mode === 'layers') drawLayers(c, g, s.time);
    else if (g.mode === 'poison') drawPoison(c, g, s.time);

    // Частицы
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

  function drawBow(c, g, t) {
    const shX = g.shake > 0 ? Math.sin(t * 70) * 6 : 0;
    const topY = 58 + g.bend * 20;
    const botY = 262 - g.bend * 56;
    const curveX = 160 - g.bend * 78 + shX;

    // Зелёная зона сгиба на шаге 2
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

    // Деревянная дуга лука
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

    // Верхняя обмотка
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

    // Тетива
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

    // Нижний узел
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
    // Древко
    c.save();
    c.fillStyle = '#755236';
    roundRectPath(c, g.cx - 10, 68, 20, 215, 8);
    c.fill();
    c.restore();

    // Подсветка паза на шаге 0
    const tx = g.cfg.kind === 'axe' ? g.cx + 22 : g.cx;
    const ty = g.cfg.kind === 'axe' ? g.cy : g.cy - 20;
    if (g.step === 0) {
      drawPulseRing(c, tx, ty, 24, t, '#9ce072');
    }

    // Деталь (камень / остриё / катушка / обмотка)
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

    // Намотанные X-витки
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
      // Хвостик для затяжки вправо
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
    // Камни кострища
    c.fillStyle = '#6c7270';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      c.beginPath();
      c.arc(160 + Math.cos(a) * 68, 195 + Math.sin(a) * 34, 14, 0, Math.PI * 2);
      c.fill();
    }
    // Ветки и береста в центре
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

    // Тление / пламя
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
      // Рисуем факел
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
      // Кремень
      c.fillStyle = '#43484f';
      c.beginPath();
      c.arc(g.flintX, g.flintY, 18, 0, Math.PI * 2);
      c.fill();
      drawPulseRing(c, 160, 175, 42, t, '#ffae42');

      // Шкала жара
      c.fillStyle = 'rgba(255,255,255,0.14)';
      roundRectPath(c, 50, 265, 220, 14, 7);
      c.fill();
      c.fillStyle = '#f28b29';
      roundRectPath(c, 50, 265, (g.heat / 100) * 220, 14, 7);
      c.fill();
    } else {
      // Шкала раздувания с зелёной зоной
      c.fillStyle = 'rgba(255,255,255,0.14)';
      roundRectPath(c, 40, 252, 240, 18, 9);
      c.fill();
      c.fillStyle = 'rgba(128, 206, 92, 0.35)';
      c.fillRect(40 + 240 * 0.42, 252, 240 * 0.36, 18);

      const mx = 40 + g.air * 240;
      c.fillStyle = '#ffffff';
      roundRectPath(c, mx - 5, 248, 10, 26, 4);
      c.fill();

      // Прогресс розжига
      c.fillStyle = 'rgba(255,255,255,0.12)';
      roundRectPath(c, 70, 282, 180, 10, 5);
      c.fill();
      c.fillStyle = '#9ce072';
      roundRectPath(c, 70, 282, clamp(g.blowHold / 2.1, 0, 1) * 180, 10, 5);
      c.fill();
    }
  }

  function drawShelter(c, g, t) {
    // Земля
    c.fillStyle = '#2d3b27';
    c.fillRect(24, 214, 272, 14);

    // Контуры и уложенные части
    for (let i = 0; i < g.parts.length; i++) {
      const p = g.parts[i];
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      if (p.placed) {
        c.fillStyle = p.col;
        if (p.isRoof) {
          c.beginPath();
          c.moveTo(0, -54);
          c.lineTo(64, 54);
          c.lineTo(-64, 54);
          c.closePath();
          c.fill();
        } else {
          roundRectPath(c, -p.w / 2, -p.len / 2, p.w, p.len, 5);
          c.fill();
        }
      } else if (g.step === 0 && i === g.curPart) {
        c.strokeStyle = '#9ce072';
        c.lineWidth = 2.5;
        c.setLineDash([6, 5]);
        if (p.isRoof) {
          c.beginPath();
          c.moveTo(0, -54);
          c.lineTo(64, 54);
          c.lineTo(-64, 54);
          c.closePath();
          c.stroke();
        } else {
          roundRectPath(c, -p.w / 2, -p.len / 2, p.w, p.len, 5);
          c.stroke();
        }
        c.setLineDash([]);
      }
      c.restore();
    }

    if (g.step === 0) {
      const p = g.parts[g.curPart];
      if (p) {
        drawPulseRing(c, p.x, p.y, 24, t, '#9ce072');
        c.fillStyle = p.col;
        roundRectPath(c, g.dragX - 38, g.dragY - 14, 76, 28, 10);
        c.fill();
        c.fillStyle = '#f4f6f0';
        c.font = 'bold 11px sans-serif';
        c.textAlign = 'center';
        c.fillText(p.label, g.dragX, g.dragY + 4);
        if (!g.dragging) drawPulseRing(c, g.dragX, g.dragY, 26, t, '#f2da8d');
      }
    } else {
      // Перевязка конька
      drawPulseRing(c, 160, 106, 28, t, '#f2da8d');
      c.strokeStyle = '#e0c994';
      c.lineWidth = 4;
      c.beginPath();
      c.arc(160, 106, 18, -Math.PI / 2, -Math.PI / 2 + (g.tieProg / 100) * Math.PI * 2);
      c.stroke();
    }
  }

  function drawTwist(c, g, t) {
    // Кольцо-подсказка
    drawPulseRing(c, 160, 160, 88, t, 'rgba(156, 224, 114, 0.55)');

    // Две скручивающиеся пряди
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

    // Прогресс
    c.fillStyle = 'rgba(255,255,255,0.14)';
    roundRectPath(c, 60, 276, 200, 12, 6);
    c.fill();
    c.fillStyle = '#9ce072';
    roundRectPath(c, 60, 276, (g.prog / 100) * 200, 12, 6);
    c.fill();
  }

  function drawWeave(c, g, t) {
    // Каркас изделия
    c.fillStyle = '#5c432d';
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.lineWidth = 2;
    roundRectPath(c, 74, 62, 172, 196, 22);
    c.fill();
    c.stroke();

    // Проложенная шнуровка
    if (g.nextIdx > 1) {
      c.strokeStyle = '#e0ca96';
      c.lineWidth = 6;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(g.pts[0].x, g.pts[0].y);
      for (let i = 1; i < g.nextIdx; i++) c.lineTo(g.pts[i].x, g.pts[i].y);
      c.stroke();
    }

    // Люверсы-петли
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
    // Целевой контур котелка
    c.strokeStyle = 'rgba(156, 224, 114, 0.55)';
    c.lineWidth = 2;
    c.setLineDash([6, 6]);
    roundRectPath(c, 96, 86, 128, 152, 28);
    c.stroke();
    c.setLineDash([]);

    // Глина, принимающая форму
    const w = 152 - k * 24;
    const h = 76 + k * 76;
    const y = 238 - h;
    c.fillStyle = '#a66a44';
    roundRectPath(c, 160 - w / 2, y, w, h, 36 - k * 10);
    c.fill();

    // Горлышко котелка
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
    // Корпус сосуда / воронки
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

    // Уложенные слои снизу вверх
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
    // Лужица яда справа
    c.fillStyle = 'rgba(84, 198, 54, 0.3)';
    c.beginPath();
    c.arc(240, 160, 42, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#5ad43d';
    c.beginPath();
    c.arc(240, 160, 26, 0, Math.PI * 2);
    c.fill();
    drawPulseRing(c, 240, 160, 34, t, '#7ef25a');

    // Три стрелы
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