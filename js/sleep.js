export function createSleepSystem(ctx) {
  const {
    state,
    playerMesh,
    camera,
    world,
    clamp,
    showToast,
    syncPlayerVisuals,
    updateDayNight,
    updateBars,
  } = ctx;

  const overlay = document.getElementById('sleep-overlay');
  const veil = document.getElementById('sleep-veil');
  const lidTop = document.getElementById('eyelid-top');
  const lidBot = document.getElementById('eyelid-bot');
  const hud = document.getElementById('sleep-hud');
  const placeEl = document.getElementById('sleep-place');
  const dayEl = document.getElementById('sleep-day');
  const clockEl = document.getElementById('sleep-clock');
  const progressEl = document.getElementById('sleep-progress');
  const wakeBtn = document.getElementById('btn-wake-up');

  const sBars = {
    health: document.getElementById('sleep-bar-health'),
    hunger: document.getElementById('sleep-bar-hunger'),
    thirst: document.getElementById('sleep-bar-thirst'),
    sleep: document.getElementById('sleep-bar-sleep'),
    stamina: document.getElementById('sleep-bar-stamina'),
    toilet: document.getElementById('sleep-bar-toilet'),
  };

  let session = null;

  function lerpAngle(a, b, t) {
    const tau = Math.PI * 2;
    const diff = ((((b - a + Math.PI) % tau) + tau) % tau) - Math.PI;
    return a + diff * t;
  }

  wakeBtn.onclick = () => {
    if (session && session.phase === 'sleeping') {
      beginWakeUp('Ты проснулся раньше будильника');
    }
  };

  function isSleeping() {
    return session !== null;
  }

  function setEyelids(amount, veilAlpha) {
    const pct = Math.max(0, Math.min(1, amount)) * 52;
    lidTop.style.height = `${pct}%`;
    lidBot.style.height = `${pct}%`;
    veil.style.opacity = String(Math.max(0, Math.min(1, veilAlpha)));
  }

  function updateSleepHud() {
    if (!session) return;
    const hour = (state.timeMinutes / 60) % 24;
    const hh = String(Math.floor(hour)).padStart(2, '0');
    const mm = String(Math.floor(state.timeMinutes % 60)).padStart(2, '0');

    placeEl.textContent = session.placeName;
    dayEl.textContent = `День ${state.day}`;
    clockEl.textContent = `${hh}:${mm}`;

    const sleptH = (session.sleptMinutes / 60).toFixed(1);
    const targetH = (session.targetMinutes / 60).toFixed(1);
    progressEl.textContent = `Сон: ${sleptH} / ${targetH} ч`;

    for (const [key, el] of Object.entries(sBars)) {
      if (!el) continue;
      const val = state.stats[key];
      el.style.width = `${val}%`;
      if (key === 'sleep') {
        el.style.background = '#78c28a';
      } else {
        el.style.background = val < 25 ? '#cf5b4a' : val < 55 ? '#d4a64a' : '#84b067';
      }
    }
  }

  // quality: 'ground' | 'campfire' | 'shelter'
  function startSleep({ hours = 4, quality = 'ground', placeName = 'Сон на земле', shelter = null }) {
    if (session) return;

    // Тушим факел перед сном, если горит
    for (const t of state.tools) {
      if (t.toolType === 'torch' && t.lit) t.lit = false;
    }
    syncPlayerVisuals();

    const rates = {
      ground: { sleepPerHr: 12, stamPerHr: 14, drainMult: 1.0 },
      campfire: { sleepPerHr: 16, stamPerHr: 19, drainMult: 0.85 },
      shelter: { sleepPerHr: 22, stamPerHr: 25, drainMult: 0.65 },
    }[quality] || { sleepPerHr: 12, stamPerHr: 14, drainMult: 1.0 };

    let sleepX = state.x;
    let sleepZ = state.z;
    let sleepRotY = state.rotY;
    let sleepYOffset = 0.22;

    if (shelter) {
      const sRot = shelter.rotY ?? shelter.mesh.rotation.y;
      sleepX = shelter.x + Math.sin(sRot) * 0.78;
      sleepZ = shelter.z + Math.cos(sRot) * 0.78;
      sleepRotY = sRot;
      sleepYOffset = 0.26;
    }

    session = {
      phase: 'lying', // 'lying' -> 'blink1' -> 'blink2' -> 'sleeping' -> 'waking'
      timer: 0,
      targetMinutes: hours * 60,
      sleptMinutes: 0,
      placeName,
      rates,
      wakeMsg: '',
      startX: state.x,
      startZ: state.z,
      startRotY: state.rotY,
      sleepX,
      sleepZ,
      sleepRotY,
      sleepYOffset,
    };

    document.body.classList.add('is-sleeping');
    overlay.classList.remove('hidden');
    hud.classList.remove('visible');
    setEyelids(0, 0);
    updateSleepHud();
  }

  function beginWakeUp(msg) {
    if (!session || session.phase === 'waking') return;
    session.phase = 'waking';
    session.timer = 0;
    session.wakeMsg = msg || '';
    hud.classList.remove('visible');
  }

  function update(dt) {
    if (!session) return false;
    session.timer += dt;

    const py = world.getHeightAt(state.x, state.z);

    if (session.phase === 'lying') {
      const dur = 0.95;
      const p = Math.min(1, session.timer / dur);
      const ease = p * p * (3 - 2 * p);

      const px = session.startX + (session.sleepX - session.startX) * ease;
      const pz = session.startZ + (session.sleepZ - session.startZ) * ease;
      const curY = world.getHeightAt(px, pz);

      playerMesh.rotation.y = lerpAngle(session.startRotY, session.sleepRotY, ease);
      playerMesh.rotation.x = -ease * (Math.PI / 2);
      playerMesh.position.set(px, curY + ease * session.sleepYOffset, pz);
      playerMesh.userData.legL.rotation.x = 0;
      playerMesh.userData.legR.rotation.x = 0;
      playerMesh.userData.armL.rotation.x = -ease * 0.2;
      playerMesh.userData.armR.rotation.x = -ease * 0.2;

      camera.zoom = 1 + ease * 0.14;
      camera.updateProjectionMatrix();

      if (p >= 1) {
        session.phase = 'blink1';
        session.timer = 0;
      }
    } else if (session.phase === 'blink1') {
      const dur = 1.15;
      const p = Math.min(1, session.timer / dur);
      let amt;
      if (p < 0.55) {
        const k = p / 0.55;
        amt = Math.sin(k * (Math.PI / 2)) * 0.72;
      } else {
        const k = (p - 0.55) / 0.45;
        amt = 0.72 - k * 0.48;
      }
      setEyelids(amt, amt * 0.78);

      if (p >= 1) {
        session.phase = 'blink2';
        session.timer = 0;
      }
    } else if (session.phase === 'blink2') {
      const dur = 0.95;
      const p = Math.min(1, session.timer / dur);
      const ease = p * p * (3 - 2 * p);
      const amt = 0.24 + ease * 0.76;
      setEyelids(amt, 0.2 + ease * 0.78);

      if (p >= 1) {
        session.phase = 'sleeping';
        session.timer = 0;
        setEyelids(1, 0.97);
        hud.classList.add('visible');
        updateSleepHud();
      }
    } else if (session.phase === 'sleeping') {
      const gameMins = dt * 24;
      const stepMins = Math.min(gameMins, session.targetMinutes - session.sleptMinutes);
      const stepHours = stepMins / 60;

      session.sleptMinutes += stepMins;
      state.timeMinutes += stepMins;
      if (state.timeMinutes >= 24 * 60) {
        state.timeMinutes -= 24 * 60;
        state.day++;
      }

      const r = session.rates;
      state.stats.sleep = clamp(state.stats.sleep + stepHours * r.sleepPerHr);
      state.stats.stamina = clamp(state.stats.stamina + stepHours * r.stamPerHr);
      const healPerHr = r.sleepPerHr * 0.45;
      if (state.stats.hunger > 15 && state.stats.thirst > 15) {
        state.stats.health = clamp(state.stats.health + stepHours * healPerHr);
      }
      state.stats.hunger = clamp(state.stats.hunger - stepHours * 0.55 * r.drainMult);
      state.stats.thirst = clamp(state.stats.thirst - stepHours * 1.25 * r.drainMult);
      state.stats.toilet = clamp(state.stats.toilet - stepHours * 1.8 * r.drainMult);

      updateDayNight();
      updateBars();
      updateSleepHud();

      if (state.stats.hunger <= 5) {
        beginWakeUp('Ты проснулся от сильного голода!');
      } else if (state.stats.thirst <= 5) {
        beginWakeUp('Ты проснулся от жажды — нужна вода!');
      } else if (state.stats.toilet <= 5) {
        beginWakeUp('Ты проснулся — пора справить нужду!');
      } else if (state.stats.sleep >= 99.8 && session.sleptMinutes >= 45) {
        beginWakeUp('Ты полностью выспался!');
      } else if (session.sleptMinutes >= session.targetMinutes) {
        const hrs = (session.sleptMinutes / 60).toFixed(1);
        beginWakeUp(`Сон окончен (+${hrs} ч)`);
      }
    } else if (session.phase === 'waking') {
      const dur = 1.05;
      const p = Math.min(1, session.timer / dur);
      const ease = p * p * (3 - 2 * p);

      const px = session.sleepX + (session.startX - session.sleepX) * ease;
      const pz = session.sleepZ + (session.startZ - session.sleepZ) * ease;
      const curY = world.getHeightAt(px, pz);

      setEyelids(1 - ease, (1 - ease) * 0.97);
      playerMesh.rotation.y = lerpAngle(session.sleepRotY, session.startRotY, ease);
      playerMesh.rotation.x = -(1 - ease) * (Math.PI / 2);
      playerMesh.position.set(px, curY + (1 - ease) * session.sleepYOffset, pz);
      camera.zoom = 1 + (1 - ease) * 0.14;
      camera.updateProjectionMatrix();

      if (p >= 1) {
        const msg = session.wakeMsg;
        playerMesh.rotation.x = 0;
        playerMesh.rotation.y = state.rotY;
        playerMesh.position.set(state.x, py, state.z);
        camera.zoom = 1;
        camera.updateProjectionMatrix();
        overlay.classList.add('hidden');
        document.body.classList.remove('is-sleeping');
        session = null;
        if (msg) showToast(msg);
      }
    }

    return true;
  }

  return { isSleeping, startSleep, update };
}