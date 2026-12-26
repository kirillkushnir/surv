import {
  getPondFactor,
  getBiomeAt,
  isFordAt,
  POIS,
} from './world.js';

const CELL_SIZE = 8;      // размер одной клетки памяти в метрах (80×80 на 640×640)
const REVEAL_RADIUS = 22; // радиус обзора вокруг персонажа

function hash2(x, z) {
  let n = (Math.imul(x, 374761393) + Math.imul(z, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const CARDINALS = [
  { deg: 0, lbl: 'С', major: true },
  { deg: 45, lbl: 'СВ', major: false },
  { deg: 90, lbl: 'В', major: true },
  { deg: 135, lbl: 'ЮВ', major: false },
  { deg: 180, lbl: 'Ю', major: true },
  { deg: 225, lbl: 'ЮЗ', major: false },
  { deg: 270, lbl: 'З', major: true },
  { deg: 315, lbl: 'СЗ', major: false },
];

const TERRAIN_FRESH_COLORS = {
  water: [42, 114, 138],
  ford: [110, 146, 148],
  sand: [186, 166, 118],
  birch_grove: [92, 132, 68],
  taiga: [48, 84, 52],
  rocky_hills: [120, 122, 112],
  swamp: [76, 90, 52],
  river_lake: [140, 138, 92],
};

const TERRAIN_FADED_COLORS = {
  water: [52, 82, 92],
  ford: [82, 96, 98],
  sand: [120, 112, 92],
  birch_grove: [66, 82, 58],
  taiga: [42, 60, 46],
  rocky_hills: [86, 88, 84],
  swamp: [56, 64, 48],
  river_lake: [94, 92, 76],
};

const POI_COLORS = {
  old_camp: '#f2b866',
  ruins: '#d8cfc0',
  grotto: '#a9b8c7',
  fallen_log: '#b68f5c',
  ford: '#6fd3e0',
};

export function createNavigationSystem({ state, world, packStash, raft = null, getCameraYaw }) {
  const half = world.WORLD_SIZE / 2;
  const gridDim = Math.ceil(world.WORLD_SIZE / CELL_SIZE);

  // visited: Map<cellIndex, { gx, gz, wx, wz, terrain, seenAt, jitterX, jitterZ }>
  const visited = new Map();

  const compassCanvas = document.getElementById('compass-canvas');
  const compassCtx = compassCanvas ? compassCanvas.getContext('2d') : null;

  const miniWrap = document.getElementById('minimap-wrap');
  const miniCanvas = document.getElementById('minimap-canvas');
  const miniCtx = miniCanvas ? miniCanvas.getContext('2d') : null;

  const fullOverlay = document.getElementById('fullmap-overlay');
  let fullCanvas = null;
  let fullCtx = null;
  let fullOpen = false;

  let drawTimer = 0;

  function getTotalDays() {
    return (state.day - 1) + state.timeMinutes / 1440;
  }

  function cellKey(gx, gz) {
    return gz * gridDim + gx;
  }

  function worldToGrid(wx, wz) {
    return {
      gx: Math.max(0, Math.min(gridDim - 1, Math.floor((wx + half) / CELL_SIZE))),
      gz: Math.max(0, Math.min(gridDim - 1, Math.floor((wz + half) / CELL_SIZE))),
    };
  }

  function sampleCellTerrain(gx, gz) {
    const wx = -half + (gx + 0.5) * CELL_SIZE;
    const wz = -half + (gz + 0.5) * CELL_SIZE;
    const wf = getPondFactor(wx, wz);

    let terrain = 'birch_grove';
    if (isFordAt(wx, wz)) {
      terrain = 'ford';
    } else if (wf < 8.4) {
      terrain = 'water';
    } else if (wf < 10.6) {
      terrain = 'sand';
    } else {
      terrain = getBiomeAt(wx, wz).id;
    }

    const jx = (hash2(gx, gz) - 0.5) * 10.5;
    const jz = (hash2(gx + 97, gz - 53) - 0.5) * 10.5;
    return { gx, gz, wx, wz, terrain, jitterX: jx, jitterZ: jz };
  }

  function revealAround(px, pz) {
    const nowDays = getTotalDays();
    const rCells = Math.ceil(REVEAL_RADIUS / CELL_SIZE);
    const center = worldToGrid(px, pz);

    for (let dz = -rCells; dz <= rCells; dz++) {
      const gz = center.gz + dz;
      if (gz < 0 || gz >= gridDim) continue;
      for (let dx = -rCells; dx <= rCells; dx++) {
        const gx = center.gx + dx;
        if (gx < 0 || gx >= gridDim) continue;

        const wx = -half + (gx + 0.5) * CELL_SIZE;
        const wz = -half + (gz + 0.5) * CELL_SIZE;
        if (Math.hypot(wx - px, wz - pz) > REVEAL_RADIUS) continue;

        const k = cellKey(gx, gz);
        let entry = visited.get(k);
        if (!entry) {
          entry = { ...sampleCellTerrain(gx, gz), seenAt: nowDays };
          visited.set(k, entry);
        } else {
          entry.seenAt = nowDays;
        }
      }
    }
  }

  function getCellClarity(cell, nowDays, slowDecay = false) {
    const age = Math.max(0, nowDays - cell.seenAt);
    const grace = slowDecay ? 3.5 : 1.25;
    const fadeSpan = slowDecay ? 7.0 : 3.5;
    if (age <= grace) return 1.0;
    return Math.max(0.16, 1.0 - (age - grace) / fadeSpan);
  }

  function getCameraBearing() {
    const yaw = getCameraYaw();
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    return Math.atan2(fwdX, -fwdZ); // 0 = Север (-Z), +PI/2 = Восток (+X)
  }

  // === ОТРИСОВКА КОМПАСА ===
  function drawCompass() {
    if (!compassCtx || !compassCanvas) return;
    const w = compassCanvas.width;
    const h = compassCanvas.height;
    const c = compassCtx;
    c.clearRect(0, 0, w, h);

    const bearing = getCameraBearing();
    const halfSpanRad = (78 * Math.PI) / 180;

    c.strokeStyle = 'rgba(242, 244, 240, 0.28)';
    c.lineWidth = 1;
    for (let deg = 0; deg < 360; deg += 15) {
      const diff = wrapAngle((deg * Math.PI) / 180 - bearing);
      if (Math.abs(diff) > halfSpanRad) continue;
      const x = w * 0.5 + (diff / halfSpanRad) * (w * 0.46);
      const tickH = deg % 45 === 0 ? 7 : 4;
      c.beginPath();
      c.moveTo(x, h - tickH);
      c.lineTo(x, h);
      c.stroke();
    }

    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const pt of CARDINALS) {
      const diff = wrapAngle((pt.deg * Math.PI) / 180 - bearing);
      if (Math.abs(diff) > halfSpanRad) continue;
      const x = w * 0.5 + (diff / halfSpanRad) * (w * 0.46);
      c.font = pt.major ? '700 12px sans-serif' : '600 10px sans-serif';
      c.fillStyle = pt.deg === 0 ? '#f0866c' : pt.major ? '#f2f4f0' : 'rgba(242, 244, 240, 0.65)';
      c.fillText(pt.lbl, x, h * 0.44);
    }

    const markers = [];
    for (const f of world.campfires) {
      markers.push({ x: f.x, z: f.z, color: f.fuel > 0 ? '#ff9d3b' : '#b89f82', r: 3.4 });
    }
    for (const obj of world.interactables) {
      if (obj.kind === 'shelter') markers.push({ x: obj.x, z: obj.z, color: '#9de072', r: 3.4 });
      else if (obj.kind === 'tree' && obj.hasNotch) {
        markers.push({ x: obj.x, z: obj.z, color: '#ebd27f', r: 2.4 });
      }
      else if (obj.kind === 'camp_struct' && obj.structType !== 'palisade') {
  const col = obj.structType === 'stash' ? '#c49bff' : obj.structType === 'smoker' ? '#f0b65b' : '#7ec8e3';
  markers.push({ x: obj.x, z: obj.z, color: col, r: 3.0 });
}
    }
    if (packStash && packStash.droppedPacks) {
      for (const p of packStash.droppedPacks) {
        markers.push({ x: p.x, z: p.z, color: '#f56e5b', r: 4.0 });
      }
    }
    // Открытые точки интереса и броды в пределах 170 м
    for (const poi of POIS) {
      const dist = Math.hypot(poi.x - state.x, poi.z - state.z);
      if (dist < 4 || dist > 170) continue;
      const { gx, gz } = worldToGrid(poi.x, poi.z);
      if (!visited.has(cellKey(gx, gz))) continue;
      markers.push({ x: poi.x, z: poi.z, color: POI_COLORS[poi.type] || '#e3c87a', r: 2.8 });
    }

    for (const m of markers) {
      const dist = Math.hypot(m.x - state.x, m.z - state.z);
      if (dist < 2.2) continue;
      const targetBearing = Math.atan2(m.x - state.x, -(m.z - state.z));
      const diff = wrapAngle(targetBearing - bearing);
      if (Math.abs(diff) > halfSpanRad) continue;
      const x = w * 0.5 + (diff / halfSpanRad) * (w * 0.46);
      c.fillStyle = m.color;
      c.beginPath();
      c.arc(x, 6, m.r, 0, Math.PI * 2);
      c.fill();
    }

    c.fillStyle = '#d4f0be';
    c.beginPath();
    c.moveTo(w * 0.5, h - 1);
    c.lineTo(w * 0.5 - 4, h - 7);
    c.lineTo(w * 0.5 + 4, h - 7);
    c.closePath();
    c.fill();
  }

  // === ОТРИСОВКА КАРТЫ (МИНИ И ПОЛНОЭКРАННАЯ) С БИОМАМИ, POI И ЭФФЕКТОМ ЗАБЫВАНИЯ ===
  function drawMap(ctx, size, viewRadius, isFull = false) {
    const nowDays = getTotalDays();
    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = '#141b17';
    ctx.fillRect(0, 0, size, size);

    const cx = isFull ? 0 : state.x;
    const cz = isFull ? 0 : state.z;
    const scale = isFull ? size / world.WORLD_SIZE : size / (viewRadius * 2);

    const toScreenX = (wx) => size * 0.5 + (wx - cx) * scale;
    const toScreenY = (wz) => size * 0.5 + (wz - cz) * scale;

    const cellPx = Math.ceil(CELL_SIZE * scale) + 0.8;

    // 1. Исследованные клетки с биомными цветами
    for (const cell of visited.values()) {
      const sx = toScreenX(cell.wx);
      const sy = toScreenY(cell.wz);
      if (sx < -cellPx || sx > size + cellPx || sy < -cellPx || sy > size + cellPx) continue;

      const clarity = getCellClarity(cell, nowDays, false);
      const fresh = TERRAIN_FRESH_COLORS[cell.terrain] || TERRAIN_FRESH_COLORS.birch_grove;
      const faded = TERRAIN_FADED_COLORS[cell.terrain] || TERRAIN_FADED_COLORS.birch_grove;

      const r = Math.round(faded[0] + (fresh[0] - faded[0]) * clarity);
      const g = Math.round(faded[1] + (fresh[1] - faded[1]) * clarity);
      const b = Math.round(faded[2] + (fresh[2] - faded[2]) * clarity);

      const blurShift = (1 - clarity) * 0.45;
      const ox = cell.jitterX * blurShift * scale;
      const oy = cell.jitterZ * blurShift * scale;
      const expand = (1 - clarity) * 2.0;

      ctx.fillStyle = `rgba(${r},${g},${b},${(0.34 + clarity * 0.66).toFixed(2)})`;
      ctx.fillRect(
        sx - cellPx * 0.5 + ox - expand * 0.5,
        sy - cellPx * 0.5 + oy - expand * 0.5,
        cellPx + expand,
        cellPx + expand
      );
    }

    // 2. Ориентиры и точки интереса на открытых клетках
    const drawLandmark = (wx, wz, color, rPx, slowDecay, labelIfFoggy = false, shape = 'circle') => {
      const { gx, gz } = worldToGrid(wx, wz);
      const cell = visited.get(cellKey(gx, gz));
      if (!cell) return;

      const clarity = getCellClarity(cell, nowDays, slowDecay);
      const drift = 1 - clarity;
      const jx = (hash2(Math.round(wx * 3), Math.round(wz * 3)) - 0.5) * 14 * drift;
      const jz = (hash2(Math.round(wx * 3) + 41, Math.round(wz * 3) - 19) - 0.5) * 14 * drift;

      const sx = toScreenX(wx + jx);
      const sy = toScreenY(wz + jz);
      if (sx < -12 || sx > size + 12 || sy < -12 || sy > size + 12) return;

      if (clarity > 0.52) {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.55 + clarity * 0.45;
        if (shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(sx, sy - rPx);
          ctx.lineTo(sx + rPx, sy);
          ctx.lineTo(sx, sy + rPx);
          ctx.lineTo(sx - rPx, sy);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(sx, sy, rPx, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.22 + clarity * 0.25;
        ctx.beginPath();
        ctx.arc(sx, sy, rPx * 2.0, 0, Math.PI * 2);
        ctx.fill();
        if (labelIfFoggy || isFull) {
          ctx.globalAlpha = 0.6;
          ctx.fillStyle = '#e7e4d3';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('?', sx, sy);
        }
        ctx.globalAlpha = 1;
      }
    };

    // Открытые точки интереса (руины, гроты, поваленные стволы, старые лагеря, броды)
    for (const poi of POIS) {
      drawLandmark(
        poi.x,
        poi.z,
        POI_COLORS[poi.type] || '#f2b866',
        isFull ? 4.2 : 3.8,
        true,
        true,
        'diamond'
      );
    }

    for (let i = 0; i < world.interactables.length; i++) {
      const it = world.interactables[i];
      if (it.kind === 'rock' && !isFull) {
        drawLandmark(it.x, it.z, '#bfc4bf', 1.8, false, false);
      } else if (it.kind === 'bush' && it.berriesLeft > 0 && !isFull) {
        drawLandmark(it.x, it.z, it.bushType === 'strawberry' ? '#e3645b' : '#8d68b8', 1.7, false, false);
      } else if (it.kind === 'tree' && it.hasNotch) {
        drawLandmark(it.x, it.z, '#f0d678', isFull ? 2.8 : 2.6, true, true);
      } else if (it.kind === 'shelter') {
        drawLandmark(it.x, it.z, '#8ee667', isFull ? 4.0 : 3.8, true, true);
      } else if (it.kind === 'camp_struct') {
  const col =
    it.structType === 'stash'
      ? '#c49bff'
      : it.structType === 'smoker'
        ? '#f0b65b'
        : it.structType === 'canopy'
          ? '#7ec8e3'
          : '#9e886b';
  drawLandmark(it.x, it.z, col, isFull ? 3.5 : 3.2, true, it.structType !== 'palisade');
}
    }

    for (const f of world.campfires) {
      drawLandmark(f.x, f.z, f.fuel > 0 ? '#ff9933' : '#b89b78', isFull ? 4.0 : 3.8, true, true);
    }

    if (packStash && packStash.droppedPacks) {
      for (const p of packStash.droppedPacks) {
        drawLandmark(p.x, p.z, '#ff6454', isFull ? 4.6 : 4.2, true, true);
      }
    }

    // Отметки плотов на миникарте и большой обзорной карте
    if (raft && Array.isArray(raft.rafts)) {
      for (const r of raft.rafts) {
        const sx = toScreenX(r.x);
        const sy = toScreenY(r.z);
        if (sx < -10 || sx > size + 10 || sy < -10 || sy > size + 10) continue;
        ctx.save();
        ctx.fillStyle = '#58c9d4';
        ctx.strokeStyle = '#112228';
        ctx.lineWidth = 1.2;
        const rad = isFull ? 4.2 : 3.8;
        ctx.beginPath();
        ctx.rect(sx - rad, sy - rad * 0.72, rad * 2, rad * 1.44);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // На обзорной карте показываем аккуратную пунктирную рамку доступной зоны
    if (isFull) {
      const lim = world.PLAYABLE_HALF_LIMIT ?? world.WORLD_SIZE / 2 - 24;
      const x0 = toScreenX(-lim);
      const y0 = toScreenY(-lim);
      const wBox = toScreenX(lim) - x0;
      const hBox = toScreenY(lim) - y0;
      ctx.save();
      ctx.strokeStyle = 'rgba(206, 224, 210, 0.28)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.strokeRect(x0, y0, wBox, hBox);
      ctx.restore();
    }

    // 3. Позиция и направление взгляда игрока
    const px = toScreenX(state.x);
    const py = toScreenY(state.z);
    const bear = getCameraBearing();

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(bear);
    ctx.fillStyle = 'rgba(218, 245, 198, 0.24)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, isFull ? 14 : 16, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#182419';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.2, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-4.2, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(240, 134, 108, 0.9)';
    ctx.font = '700 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('С', size * 0.5, 11);
  }

  // === БОЛЬШАЯ ОБЗОРНАЯ КАРТА ПО ТАПУ ===
  function openFullMap() {
    if (!fullOverlay) return;
    fullOpen = true;
    const biome = getBiomeAt(state.x, state.z);
    const wSize = world.WORLD_SIZE || 1280;
    fullOverlay.innerHTML = `
      <div class="radial-card map-modal-card">
        <div class="radial-top">
          <div>
            <div class="panel-title">Обзорная карта · ${wSize}×${wSize} м</div>
            <div class="panel-sub">Сейчас: ${biome.name} · Координаты: ${Math.round(state.x)}, ${Math.round(state.z)}</div>
          </div>
          <button id="map-close" class="icon-btn">✕</button>
        </div>
        <div class="fullmap-wrap">
          <canvas id="fullmap-canvas" width="320" height="320"></canvas>
        </div>
        <div class="map-legend">
          <span><i style="background:#ff9933"></i>Костёр</span>
          <span><i style="background:#58c9d4"></i>Плот</span>
          <span><i style="background:#8ee667"></i>Шалаш</span>
          <span><i style="background:#ff6454"></i>Рюкзак</span>
          <span><i style="background:#f2b866"></i>Находки</span>
          <span><i style="background:#6fd3e0"></i>Брод</span>
        </div>
      </div>
    `;
    fullOverlay.classList.remove('hidden');
    fullCanvas = fullOverlay.querySelector('#fullmap-canvas');
    fullCtx = fullCanvas ? fullCanvas.getContext('2d') : null;
    fullOverlay.querySelector('#map-close').onclick = closeFullMap;
    fullOverlay.onclick = (e) => {
      if (e.target === fullOverlay) closeFullMap();
    };
    if (fullCtx) drawMap(fullCtx, fullCanvas.width, world.WORLD_SIZE * 0.5, true);
  }

  function closeFullMap() {
    fullOpen = false;
    if (fullOverlay) {
      fullOverlay.classList.add('hidden');
      fullOverlay.innerHTML = '';
    }
    fullCanvas = null;
    fullCtx = null;
  }

  if (miniWrap) {
    miniWrap.onclick = (e) => {
      e.stopPropagation();
      if (fullOpen) closeFullMap();
      else openFullMap();
    };
  }

  function update(dt) {
    revealAround(state.x, state.z);
    drawCompass();

    drawTimer -= dt;
    if (drawTimer <= 0) {
      drawTimer = 0.25;
      if (miniCtx && miniCanvas) {
        drawMap(miniCtx, miniCanvas.width, 64, false);
      }
      if (fullOpen && fullCtx && fullCanvas) {
        drawMap(fullCtx, fullCanvas.width, world.WORLD_SIZE * 0.5, true);
      }
    }
  }

  function serialize() {
    const cells = [];
    for (const [k, c] of visited.entries()) {
      cells.push([k, Math.round(c.seenAt * 100) / 100]);
    }
    return { gridDim, cellSize: CELL_SIZE, cells };
  }

  function restore(data) {
    visited.clear();
    if (!data || !Array.isArray(data.cells)) {
      revealAround(state.x, state.z);
      return;
    }
    const oldDim = Number(data.gridDim) || gridDim;
    const oldCellSize = Number(data.cellSize) || CELL_SIZE;
    if (oldDim === gridDim && oldCellSize === CELL_SIZE) {
      for (const [k, seenAt] of data.cells) {
        const gz = Math.floor(k / gridDim);
        const gx = k - gz * gridDim;
        if (gx < 0 || gx >= gridDim || gz < 0 || gz >= gridDim) continue;
        visited.set(k, { ...sampleCellTerrain(gx, gz), seenAt });
      }
    } else {
      // Бесшовная миграция открытой карты со старого мира 640×640 в новый 1280×1280
      const oldHalf = (oldDim * oldCellSize) * 0.5;
      for (const [k, seenAt] of data.cells) {
        const oldGz = Math.floor(k / oldDim);
        const oldGx = k - oldGz * oldDim;
        if (oldGx < 0 || oldGx >= oldDim || oldGz < 0 || oldGz >= oldDim) continue;
        const wx = -oldHalf + (oldGx + 0.5) * oldCellSize;
        const wz = -oldHalf + (oldGz + 0.5) * oldCellSize;
        const { gx, gz } = worldToGrid(wx, wz);
        const newKey = cellKey(gx, gz);
        visited.set(newKey, { ...sampleCellTerrain(gx, gz), seenAt });
      }
    }
    revealAround(state.x, state.z);
  }

  revealAround(state.x, state.z);

  return {
    update,
    openFullMap,
    closeFullMap,
    isOpen: () => fullOpen,
    serialize,
    restore,
  };
}