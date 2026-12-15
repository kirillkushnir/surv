const SETTINGS_KEY = 'wild_settings_v1';

const DEFAULT_SETTINGS = {
  music: true,
  sfx: true,
  vibration: true,
  musicVol: 0.45,
  sfxVol: 0.75,
};

function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function createAudioSystem() {
  const settings = loadSettings();

  let ctx = null;
  let noiseBuf = null;
  let musicGain = null;
  let sfxGain = null;
  let windGain = null;
  let windFilter = null;
  let unlocked = false;

  let musicTimer = 0;
  let musicStep = 0;
  let crackleTimer = 0;
  let cricketTimer = 0;

  function saveSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Игнорируем ошибку в приватном режиме Safari
    }
  }

  function ensureContext() {
    if (ctx) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    ctx = new AudioCtx();

    musicGain = ctx.createGain();
    sfxGain = ctx.createGain();
    musicGain.connect(ctx.destination);
    sfxGain.connect(ctx.destination);

    // Общий 2-секундный буфер шума (дождь, ветер, гром, костёр, шаги)
    const len = ctx.sampleRate * 2;
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.06 * white) / 1.06;
      data[i] = last * 2.4;
    }

    // Постоянный канал ветра и дождя
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;

    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;

    windGain = ctx.createGain();
    windGain.gain.value = 0;

    windSrc.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(sfxGain);
    windSrc.start();

    applyVolumes();
    return ctx;
  }

  function applyVolumes() {
    if (!ctx) return;
    const now = ctx.currentTime;
    musicGain.gain.setTargetAtTime(settings.music ? settings.musicVol * 0.42 : 0, now, 0.08);
    sfxGain.gain.setTargetAtTime(settings.sfx ? settings.sfxVol : 0, now, 0.05);
  }

  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') {
      c.resume().catch(() => {});
    }
    unlocked = true;
    applyVolumes();
  }

  // Авторазблокировка звука под iOS Safari и браузеры ПК при первом жесте
  const onFirstGesture = () => {
    unlock();
    if (unlocked && ctx && ctx.state === 'running') {
      window.removeEventListener('pointerdown', onFirstGesture);
      window.removeEventListener('keydown', onFirstGesture);
    }
  };
  window.addEventListener('pointerdown', onFirstGesture, { passive: true });
  window.addEventListener('keydown', onFirstGesture, { passive: true });

  function updateSetting(key, value) {
    settings[key] = value;
    saveSettings();
    applyVolumes();
  }

  function vibrate(pattern) {
    if (!settings.vibration) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch {
      // iOS Safari не поддерживает Vibration API
    }
  }

  // Базовые примитивы синтеза
  function playTone({ freq = 440, endFreq = null, dur = 0.14, type = 'sine', vol = 0.2, delay = 0, target = 'sfx', filterFreq = 0 }) {
    if (!ctx || ctx.state !== 'running') return;
    if (target === 'sfx' && !settings.sfx) return;
    if (target === 'music' && !settings.music) return;

    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + dur);
    }

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    const dest = target === 'music' ? musicGain : sfxGain;
    if (filterFreq > 0) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(filterFreq, t0);
      osc.connect(f);
      f.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(dest);

    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function playNoise({
    dur = 0.12,
    vol = 0.2,
    filterType = 'bandpass',
    freq = 900,
    endFreq = null,
    q = 1.2,
    delay = 0,
    attack = 0.012,
  }) {
    if (!ctx || ctx.state !== 'running' || !settings.sfx || !noiseBuf) return;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;

    const f = ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freq, t0);
    if (endFreq !== null) {
      f.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), t0 + dur);
    }
    f.Q.value = q;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + Math.min(attack, dur * 0.45));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(f);
    f.connect(g);
    g.connect(sfxGain);

    src.start(t0, Math.random() * 1.5);
    src.stop(t0 + dur + 0.05);
  }

  // Звуковые эффекты игры
  function playSfx(type, opts = {}) {
    if (!settings.sfx) return;
    if (!ctx || ctx.state !== 'running') return;

    if (type === 'click') {
      playTone({ freq: 520, endFreq: 340, dur: 0.045, type: 'triangle', vol: 0.1 });
    } else if (type === 'step') {
      const soil = opts.soil || 'loam';
      const freq = soil === 'rocky' ? 780 : soil === 'sand' ? 1150 : 480;
      const vol = opts.sprint ? 0.14 : 0.085;
      playNoise({ dur: 0.075, vol, filterType: 'bandpass', freq: freq + (Math.random() - 0.5) * 120, q: 1.4 });
    } else if (type === 'chop') {
      playTone({ freq: 175, endFreq: 68, dur: 0.12, type: 'triangle', vol: 0.34 });
      playNoise({ dur: 0.11, vol: 0.28, filterType: 'bandpass', freq: 1100, q: 0.9 });
      vibrate(24);
    } else if (type === 'gather') {
      playNoise({ dur: 0.16, vol: 0.2, filterType: 'highpass', freq: 1500, q: 0.8 });
      playNoise({ dur: 0.12, vol: 0.15, filterType: 'bandpass', freq: 2400, q: 1.5, delay: 0.06 });
      vibrate(14);
    } else if (type === 'dig') {
      playNoise({ dur: 0.22, vol: 0.32, filterType: 'lowpass', freq: 520, q: 1.0 });
      playTone({ freq: 110, endFreq: 55, dur: 0.16, type: 'sine', vol: 0.22 });
      vibrate(28);
    } else if (type === 'drink') {
      playTone({ freq: 320, endFreq: 540, dur: 0.11, type: 'sine', vol: 0.18 });
      playTone({ freq: 360, endFreq: 620, dur: 0.11, type: 'sine', vol: 0.16, delay: 0.14 });
      vibrate(12);
    } else if (type === 'eat') {
      playNoise({ dur: 0.08, vol: 0.22, filterType: 'bandpass', freq: 1400, q: 1.8 });
      playNoise({ dur: 0.09, vol: 0.2, filterType: 'bandpass', freq: 1200, q: 1.6, delay: 0.14 });
      vibrate(12);
    } else if (type === 'shoot') {
      playTone({ freq: 220, endFreq: 95, dur: 0.16, type: 'triangle', vol: 0.28 });
      playNoise({ dur: 0.18, vol: 0.24, filterType: 'bandpass', freq: 2200, q: 0.8, delay: 0.03 });
      vibrate(22);
    } else if (type === 'build') {
      playTone({ freq: 240, endFreq: 160, dur: 0.09, type: 'triangle', vol: 0.22 });
      playTone({ freq: 310, endFreq: 210, dur: 0.09, type: 'triangle', vol: 0.18, delay: 0.11 });
      vibrate([18, 25, 18]);
    } else if (type === 'craft') {
      playTone({ freq: 392, dur: 0.24, type: 'triangle', vol: 0.22, filterFreq: 1600 });
      playTone({ freq: 493.88, dur: 0.26, type: 'triangle', vol: 0.2, delay: 0.09, filterFreq: 1800 });
      playTone({ freq: 587.33, dur: 0.38, type: 'sine', vol: 0.24, delay: 0.18 });
      vibrate([25, 30, 45]);
    } else if (type === 'hurt') {
      playTone({ freq: 155, endFreq: 52, dur: 0.28, type: 'sawtooth', vol: 0.28, filterFreq: 480 });
      playNoise({ dur: 0.16, vol: 0.26, filterType: 'lowpass', freq: 600 });
      vibrate([70, 40, 110]);
    } else if (type === 'relief') {
      playNoise({ dur: 0.35, vol: 0.14, filterType: 'bandpass', freq: 1600, q: 2.2 });
    } else if (type === 'thunder') {
      const intensity = Math.max(0.3, Math.min(1.2, opts.intensity ?? 0.9));
      const dist = Math.max(0, Math.min(1, opts.distance ?? 0.4));
      // Резкий разряд при близкой молнии
      if (dist < 0.5) {
        playNoise({
          dur: 0.32,
          vol: 0.34 * intensity * (1 - dist * 0.8),
          filterType: 'bandpass',
          freq: 720,
          endFreq: 220,
          q: 0.8,
          attack: 0.01,
        });
      }
      // Основной глубокий удар грома
      playTone({
        freq: 76 - dist * 16,
        endFreq: 30,
        dur: 1.05,
        type: 'sine',
        vol: 0.34 * intensity,
      });
      playNoise({
        dur: 1.9 + dist * 0.9,
        vol: 0.46 * intensity,
        filterType: 'lowpass',
        freq: 210 - dist * 70,
        endFreq: 75,
        q: 0.7,
        attack: 0.04,
      });
      // Вторичные перекаты вдали
      playNoise({
        dur: 1.5,
        vol: 0.26 * intensity,
        filterType: 'lowpass',
        freq: 150,
        endFreq: 65,
        q: 0.9,
        delay: 0.55 + dist * 0.25,
        attack: 0.15,
      });
      if (dist < 0.55) {
        vibrate([45, 35, 95]);
      }
    } else if (type === 'gust') {
      const intensity = Math.max(0.25, Math.min(1.0, opts.intensity ?? 0.7));
      playNoise({
        dur: 1.85,
        vol: 0.18 * intensity,
        filterType: 'bandpass',
        freq: 260,
        endFreq: 640,
        q: 2.4,
        attack: 0.45,
      });
      playNoise({
        dur: 1.5,
        vol: 0.14 * intensity,
        filterType: 'bandpass',
        freq: 620,
        endFreq: 210,
        q: 2.0,
        delay: 0.95,
        attack: 0.25,
      });
    }
  }

  // Спокойная атмосферная музыка леса (ре-минорная пентатоника)
  const SCALE = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33, 659.25];
  const BASS = [146.83, 130.81, 116.54, 130.81]; // D3, C3, Bb2, C3

  function updateMusic(dt, paused) {
    if (!settings.music || !ctx || ctx.state !== 'running' || paused) return;

    musicTimer -= dt;
    if (musicTimer > 0) return;

    const bar = Math.floor(musicStep / 4) % BASS.length;
    const beat = musicStep % 4;

    if (beat === 0) {
      playTone({
        freq: BASS[bar],
        dur: 3.4,
        type: 'sine',
        vol: 0.26,
        target: 'music',
        filterFreq: 420,
      });
    }

    if (Math.random() < 0.78) {
      const note = SCALE[(musicStep * 2 + bar + Math.floor(Math.random() * 2)) % SCALE.length];
      playTone({
        freq: note,
        dur: 1.5 + Math.random() * 0.7,
        type: 'triangle',
        vol: 0.14 + Math.random() * 0.05,
        target: 'music',
        filterFreq: 1100,
      });
    }

    musicStep++;
    musicTimer = 1.05 + (beat === 3 ? 0.65 : 0.15);
  }

  // Живая природа: ветер, порывы, дождь, костёр и ночные сверчки
  function updateAmbient(
    dt,
    { rainIntensity = 0, windStrength = 0, nearFire = false, isNight = false, paused = false } = {}
  ) {
    updateMusic(dt, paused);

    if (!ctx || ctx.state !== 'running' || !windGain || !windFilter) return;

    const now = ctx.currentTime;
    if (paused || !settings.sfx) {
      windGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }

    const stormFactor = Math.max(rainIntensity, windStrength * 0.88);
    const targetWind = 0.04 + rainIntensity * 0.22 + windStrength * 0.14;
    const targetFreq = 280 + rainIntensity * 1350 + windStrength * 520;
    windGain.gain.setTargetAtTime(Math.min(0.42, targetWind), now, 0.22);
    windFilter.frequency.setTargetAtTime(targetFreq, now, 0.22);

    if (nearFire) {
      crackleTimer -= dt;
      if (crackleTimer <= 0) {
        crackleTimer = 0.18 + Math.random() * 0.45;
        playNoise({
          dur: 0.04 + Math.random() * 0.04,
          vol: 0.14 + Math.random() * 0.1,
          filterType: 'bandpass',
          freq: 2100 + Math.random() * 1800,
          q: 3.5,
        });
      }
    }

    if (isNight && stormFactor < 0.25) {
      cricketTimer -= dt;
      if (cricketTimer <= 0) {
        cricketTimer = 1.6 + Math.random() * 2.4;
        for (let i = 0; i < 3; i++) {
          playTone({
            freq: 4100 + (Math.random() - 0.5) * 180,
            dur: 0.045,
            type: 'sine',
            vol: 0.035,
            delay: i * 0.075,
          });
        }
      }
    }
  }

  return {
    settings,
    unlock,
    updateSetting,
    vibrate,
    playSfx,
    updateAmbient,
  };
}