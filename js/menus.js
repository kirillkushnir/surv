import {
  isOtaSupported,
  confirmAppReady,
  checkForUpdate,
  installOtaUpdate,
} from './updater.js';

export const APP_VERSION = '1.9.1';

const SURVIVAL_TIPS = [
  {
    title: 'ПОГОДА И ТЕПЛО',
    text: 'Дождь и сырость резко опускают температуру тела — укрывайся под навесом у горящего костра.',
  },
  {
    title: 'СБРОС РЮКЗАКА',
    text: 'При сильном голоде сбрось тяжёлый рюкзак на землю — еду и воду из него можно достать в левой колонке инвентаря.',
  },
  {
    title: 'ОХОТА И ВЫСЛЕЖИВАНИЕ',
    text: 'Ищи следы животных на земле, затачивай копьё и стреляй из лука с прицелом от 1-го лица.',
  },
  {
    title: 'ЛАГЕРЬ И РЕЗЕРВ',
    text: 'Водосбор копит дождевую воду сам, а факельная стойка и колья отпугивают ночных хищников.',
  },
];

export function createMenuSystem({
  overlayEl,
  audio,
  gfx = null,
  hasSave,
  getSaveSummary,
  onContinue,
  onNewGame,
  onResume,
  onSaveNow,
  onExportSave,
  onImportSave,
  onRestart,
}) {
  let mode = 'menu'; // 'menu' | 'playing' | 'paused'
  let subView = null; // null | 'settings' | 'updating'
  let settingsTab = 'video'; // 'game' | 'video' | 'sound' | 'controls'
  let tipIndex = 0;
  let cachedUpdate = null;
  let updateCheckStarted = false;

  setTimeout(() => {
    confirmAppReady();
  }, 800);

  function syncBodyClass() {
    document.body.classList.toggle('in-main-menu', mode === 'menu');
    document.body.classList.toggle('in-pause-menu', mode === 'paused');
  }

  async function runSilentUpdateCheck() {
    if (updateCheckStarted) return;
    updateCheckStarted = true;
    try {
      const info = await checkForUpdate(APP_VERSION);
      cachedUpdate = info;
      if (info.hasUpdate && mode === 'menu' && subView === null) {
        renderMainMenu();
      }
    } catch {
      // Нет сети — тихо пропускаем
    }
  }

  async function exportSaveAsFile(code) {
    const sum = getSaveSummary();
    const dayTag = sum ? `day${sum.day}` : 'backup';
    const fileName = `WILD-save-${dayTag}.wild`;
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const isMobile = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);

    if (isMobile && typeof File !== 'undefined' && navigator.share && navigator.canShare) {
      try {
        const file = new File([blob], fileName, { type: 'text/plain' });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'WILD // Сохранение',
            files: [file],
          });
          return 'shared';
        }
      } catch (err) {
        if (err && err.name === 'AbortError') return 'cancelled';
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return 'downloaded';
  }

  function renderUpdateProgress(info, backTarget) {
    subView = 'updating';
    const sizeTxt = info.bundleSizeMb ? ` (${info.bundleSizeMb} МБ)` : '';

    overlayEl.innerHTML = `
      <div class="ac-modal-card">
        <div class="ac-modal-head">
          <div>
            <div class="ac-modal-title">ОБНОВЛЕНИЕ ${info.latestTag}</div>
            <div class="ac-modal-sub">Текущая версия: ${APP_VERSION}${sizeTxt}</div>
          </div>
        </div>

        <div class="ota-progress-wrap">
          <div id="ota-fill" class="ota-progress-fill"></div>
        </div>

        <div class="ota-pct-row">
          <span id="ota-status">Подключение к серверу…</span>
          <b id="ota-pct">0%</b>
        </div>

        <div class="ota-note">Не сворачивай игру до завершения — после 100% она сама перезапустится. Сохранения останутся на месте.</div>
        <div id="ota-err" class="ota-err" style="display:none;"></div>
        <div id="ota-actions" class="ac-stack-actions" style="display:none;"></div>
      </div>
    `;

    const fillEl = overlayEl.querySelector('#ota-fill');
    const pctEl = overlayEl.querySelector('#ota-pct');
    const statusEl = overlayEl.querySelector('#ota-status');
    const errEl = overlayEl.querySelector('#ota-err');
    const actionsEl = overlayEl.querySelector('#ota-actions');

    if (onSaveNow) onSaveNow(true);

    installOtaUpdate({
      url: info.bundleUrl,
      version: info.latestVersion,
      tag: info.latestTag,
      checksum: info.bundleChecksum,
      checksumUrl: info.bundleChecksumUrl,
      onProgress: (pct) => {
        if (fillEl) fillEl.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
      },
      onStatus: (text) => {
        if (statusEl) statusEl.textContent = text;
      },
    }).catch((err) => {
      if (statusEl) statusEl.textContent = 'Ошибка обновления';
      if (errEl) {
        errEl.style.display = 'block';
        errEl.textContent = `Не удалось скачать файлы (${err?.message || 'проверь интернет'}). Можно повторить или скачать APK вручную.`;
      }
      if (actionsEl) {
        actionsEl.style.display = 'flex';
        actionsEl.innerHTML = `
          <button id="ota-retry" class="ac-btn primary">ПОВТОРИТЬ</button>
          ${info.apkUrl ? `<button id="ota-apk" class="ac-btn">СКАЧАТЬ APK ВРУЧНУЮ</button>` : ''}
          <button id="ota-back" class="ac-btn">НАЗАД</button>
        `;
        actionsEl.querySelector('#ota-retry').onclick = () => renderUpdateProgress(info, backTarget);
        const apkBtn = actionsEl.querySelector('#ota-apk');
        if (apkBtn && info.apkUrl) {
          apkBtn.onclick = () => window.open(info.apkUrl, '_blank');
        }
        actionsEl.querySelector('#ota-back').onclick = () => {
          subView = null;
          if (backTarget === 'menu') renderMainMenu();
          else renderPauseMenu();
        };
      }
    });
  }

  function startUpdateFlow(info, backTarget) {
    if (!info || !info.hasUpdate) return;
    if (isOtaSupported() && info.bundleUrl) {
      renderUpdateProgress(info, backTarget);
      return;
    }
    if (!window.Capacitor) {
      if (confirm(`Доступна новая версия ${info.latestTag}! Перезагрузить страницу для обновления?`)) {
        if (onSaveNow) onSaveNow(true);
        const url = new URL(window.location.href);
        url.searchParams.set('v', info.latestVersion || String(Date.now()));
        window.location.replace(url.toString());
      }
      return;
    }
    if (info.apkUrl) window.open(info.apkUrl, '_blank');
  }

  function renderSettings(backTarget, initialTab = null) {
    if (initialTab) settingsTab = initialTab;
    const s = audio.settings;
    const curGfx = gfx ? gfx.getPreset() : null;
    const hasCachedUpd = !!(cachedUpdate && cachedUpdate.hasUpdate);
    const updBtnLabel = hasCachedUpd ? `ОБНОВИТЬ (${cachedUpdate.latestTag})` : 'ПРОВЕРИТЬ ОБНОВЛЕНИЕ';
    const updSizeTxt = isOtaSupported() && cachedUpdate?.bundleSizeMb ? ` (${cachedUpdate.bundleSizeMb} МБ)` : '';
    const updSubText = hasCachedUpd
      ? `Доступна новая ${cachedUpdate.latestTag}${updSizeTxt}`
      : isOtaSupported()
        ? 'OTA-обновления скачиваются прямо внутри приложения с проверкой SHA-256'
        : 'Резервные копии сохранений в формате .wild или сжатым кодом';

    let tabBodyHtml = '';
    if (settingsTab === 'video') {
      tabBodyHtml = gfx
        ? `
          <div class="ac-opt-grid">
            <div class="ac-opt-col">
              <div class="ac-opt-group">
                <div class="ac-opt-group-head">КАЧЕСТВО ГРАФИКИ</div>
                <div class="ac-preset-strip">
                  ${Object.values(gfx.presets)
                    .map(
                      (p) =>
                        `<button type="button" class="ac-chip-btn ${p.id === curGfx.id ? 'active' : ''}" data-preset="${p.id}">${p.label}</button>`
                    )
                    .join('')}
                </div>
              </div>
              <div class="ac-opt-group">
                <div class="ac-opt-group-head">ОТОБРАЖЕНИЕ</div>
                <label class="ac-opt-row">
                  <span>Счётчик FPS под миникартой</span>
                  <input id="set-fps" type="checkbox" class="ac-toggle" ${gfx.settings.showFps ? 'checked' : ''} />
                </label>
              </div>
            </div>
            <div class="ac-opt-info">
              <div class="ac-opt-info-title">Профиль графики</div>
              <div id="gfx-desc" class="ac-opt-info-text">${curGfx.desc}</div>
            </div>
          </div>
        `
        : `<div class="ac-opt-info-text">Настройки видео недоступны.</div>`;
    } else if (settingsTab === 'sound') {
      tabBodyHtml = `
        <div class="ac-opt-grid">
          <div class="ac-opt-col">
            <div class="ac-opt-group">
              <div class="ac-opt-group-head">АУДИО</div>
              <label class="ac-opt-row">
                <span>Музыка (лесной фон)</span>
                <input id="set-music" type="checkbox" class="ac-toggle" ${s.music ? 'checked' : ''} />
              </label>
              <div class="ac-opt-slider">
                <span>Громкость музыки</span>
                <input id="set-music-vol" type="range" min="0" max="100" value="${Math.round(s.musicVol * 100)}" />
              </div>
              <label class="ac-opt-row">
                <span>Звуки природы, шагов и боя</span>
                <input id="set-sfx" type="checkbox" class="ac-toggle" ${s.sfx ? 'checked' : ''} />
              </label>
              <div class="ac-opt-slider">
                <span>Громкость звуков</span>
                <input id="set-sfx-vol" type="range" min="0" max="100" value="${Math.round(s.sfxVol * 100)}" />
              </div>
              <label class="ac-opt-row">
                <span>Вибрация при ударах и уроне</span>
                <input id="set-vib" type="checkbox" class="ac-toggle" ${s.vibration ? 'checked' : ''} />
              </label>
            </div>
          </div>
          <div class="ac-opt-info">
            <div class="ac-opt-info-title">Атмосфера леса</div>
            <div class="ac-opt-info-text">Направленные звуки ветра, дождя, треска костра и шагов хищников помогают ориентироваться в тумане и ночью.</div>
          </div>
        </div>
      `;
    } else if (settingsTab === 'game') {
      tabBodyHtml = `
        <div class="ac-opt-grid">
          <div class="ac-opt-col">
            <div class="ac-opt-group">
              <div class="ac-opt-group-head">СОХРАНЕНИЯ И ОБНОВЛЕНИЯ (${APP_VERSION})</div>
              <div id="upd-status" class="ac-opt-sub">${updSubText}</div>
              <div class="ac-transfer-grid">
                <button type="button" id="btn-export-file" class="ac-chip-btn">Экспорт (.wild)</button>
                <button type="button" id="btn-import-file" class="ac-chip-btn">Импорт (.wild)</button>
                <button type="button" id="btn-export-save" class="ac-chip-btn">Копировать код</button>
                <button type="button" id="btn-import-save" class="ac-chip-btn">Вставить код</button>
                <button type="button" id="btn-check-upd" class="ac-chip-btn active">${updBtnLabel}</button>
              </div>
              <input id="input-import-file" type="file" accept=".wild,.txt,.json" style="display:none;" />
            </div>
          </div>
          <div class="ac-opt-info">
            <div class="ac-opt-info-title">Совместимость сохранений</div>
            <div class="ac-opt-info-text">Автосохранение работает каждые 25 сек. Старые сохранения версий 1.8.x полностью совместимы с ${APP_VERSION}.</div>
          </div>
        </div>
      `;
    } else {
      tabBodyHtml = `
        <div class="ac-opt-grid">
          <div class="ac-opt-col">
            <div class="ac-opt-group">
              <div class="ac-opt-group-head">МОБИЛЬНОЕ УПРАВЛЕНИЕ И ПК</div>
              <div class="ac-guide-list">
                <div class="ac-guide-item"><b>Движение и бег:</b> левый джойстик + кнопка БЕГ рядом (ПК: WASD + Shift, присед — C).</div>
                <div class="ac-guide-item"><b>Камера:</b> свайп по любой пустой области экрана (ПК: Q / E, смена вида — V).</div>
                <div class="ac-guide-item"><b>Действия:</b> правая дуга — контекстная кнопка (дерево, камень, вода, лут, костёр, рюкзак), Рюкзак и Крафт.</div>
                <div class="ac-guide-item"><b>Оружие и лук:</b> кнопка атаки появляется при оружии в руках; удержание выстрела включает прицел от 1-го лица с траекторией.</div>
                <div class="ac-guide-item"><b>Инвентарь:</b> слева — окрестности и сброшенный рюкзак (еда/вода доступны даже при истощении), в центре — руки и статусы, справа — сетка груза.</div>
              </div>
            </div>
          </div>
          <div class="ac-opt-info">
            <div class="ac-opt-info-title">Советы выживания</div>
            <div class="ac-opt-info-text">Сначала собери ветки, кору и кремень, скрафти верёвку, нож, топор и рюкзак. Следи за температурой, кровотечением и свежестью еды.</div>
          </div>
        </div>
      `;
    }

    overlayEl.innerHTML = `
      <div class="ac-settings-screen">
        <div class="ac-settings-top">
          <div class="ac-screen-heading">НАСТРОЙКИ</div>
          <div class="ac-tabs" role="tablist">
            <button type="button" class="ac-tab ${settingsTab === 'game' ? 'active' : ''}" data-tab="game">ИГРА</button>
            <button type="button" class="ac-tab ${settingsTab === 'video' ? 'active' : ''}" data-tab="video">ВИДЕО</button>
            <button type="button" class="ac-tab ${settingsTab === 'sound' ? 'active' : ''}" data-tab="sound">ЗВУК</button>
            <button type="button" class="ac-tab ${settingsTab === 'controls' ? 'active' : ''}" data-tab="controls">УПРАВЛЕНИЕ</button>
          </div>
        </div>

        <div class="ac-settings-body">${tabBodyHtml}</div>

        <div class="ac-settings-foot">
          <div class="ac-ver-foot">WILD // Выживание · ${APP_VERSION}</div>
          <div class="ac-foot-right">
            <div class="ac-crimson-line"></div>
            <button id="m-done" class="ac-btn primary">НАЗАД</button>
          </div>
        </div>
      </div>
    `;

    const goBack = () => {
      subView = null;
      if (backTarget === 'menu') renderMainMenu();
      else renderPauseMenu();
    };
    overlayEl.querySelector('#m-done').onclick = goBack;

    overlayEl.querySelectorAll('.ac-tab').forEach((btn) => {
      btn.onclick = () => {
        settingsTab = btn.dataset.tab;
        renderSettings(backTarget);
      };
    });

    // Видео
    if (gfx && settingsTab === 'video') {
      const descEl = overlayEl.querySelector('#gfx-desc');
      const btns = overlayEl.querySelectorAll('.ac-preset-strip .ac-chip-btn');
      btns.forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.preset;
          gfx.setPreset(id);
          btns.forEach((b) => b.classList.toggle('active', b.dataset.preset === id));
          if (descEl) descEl.textContent = gfx.getPreset().desc;
        };
      });
      const fpsCb = overlayEl.querySelector('#set-fps');
      if (fpsCb) fpsCb.onchange = (e) => gfx.setShowFps(e.target.checked);
    }

    // Звук
    if (settingsTab === 'sound') {
      overlayEl.querySelector('#set-music').onchange = (e) => {
        audio.unlock();
        audio.updateSetting('music', e.target.checked);
      };
      overlayEl.querySelector('#set-music-vol').oninput = (e) => {
        audio.unlock();
        audio.updateSetting('musicVol', Number(e.target.value) / 100);
      };
      overlayEl.querySelector('#set-sfx').onchange = (e) => {
        audio.unlock();
        audio.updateSetting('sfx', e.target.checked);
        if (e.target.checked) audio.playSfx('click');
      };
      overlayEl.querySelector('#set-sfx-vol').oninput = (e) => {
        audio.unlock();
        audio.updateSetting('sfxVol', Number(e.target.value) / 100);
      };
      overlayEl.querySelector('#set-vib').onchange = (e) => {
        audio.updateSetting('vibration', e.target.checked);
        if (e.target.checked) audio.vibrate(30);
      };
    }

    // Игра: сохранения и OTA
    if (settingsTab === 'game') {
      const updStatus = overlayEl.querySelector('#upd-status');
      const expFileBtn = overlayEl.querySelector('#btn-export-file');
      if (expFileBtn && onExportSave) {
        expFileBtn.onclick = async () => {
          const code = await onExportSave();
          if (!code) return alert('Сначала начни игру, чтобы создать сохранение.');
          const res = await exportSaveAsFile(code);
          if (res === 'downloaded' && updStatus) {
            updStatus.textContent = 'Файл .wild скачан — его можно отправить в «Избранное» Telegram';
          } else if (res === 'shared' && updStatus) {
            updStatus.textContent = 'Файл сохранения .wild отправлен';
          }
        };
      }

      const impFileBtn = overlayEl.querySelector('#btn-import-file');
      const impFileInput = overlayEl.querySelector('#input-import-file');
      if (impFileBtn && impFileInput && onImportSave) {
        impFileBtn.onclick = () => {
          impFileInput.value = '';
          impFileInput.click();
        };
        impFileInput.onchange = async () => {
          const file = impFileInput.files && impFileInput.files[0];
          if (!file) return;
          const text = await file.text();
          if (await onImportSave(text)) enterGame();
        };
      }

      const expBtn = overlayEl.querySelector('#btn-export-save');
      if (expBtn && onExportSave) {
        expBtn.onclick = async () => {
          const code = await onExportSave();
          if (!code) return alert('Сначала начни игру, чтобы создать сохранение.');
          const len = code.length;
          try {
            await navigator.clipboard.writeText(code);
            alert(
              len <= 4096
                ? `Сжатый код скопирован (${len} симв.) — свободно влезет в Telegram!`
                : `Код скопирован (${len} симв.). Для большого сохранения удобнее кнопка «Экспорт (.wild)».`
            );
          } catch {
            prompt('Скопируй код сохранения вручную:', code);
          }
        };
      }

      const impBtn = overlayEl.querySelector('#btn-import-save');
      if (impBtn && onImportSave) {
        impBtn.onclick = async () => {
          const code = prompt('Вставь ранее сохранённый код прогресса:');
          if (code && (await onImportSave(code))) enterGame();
        };
      }

      const updBtn = overlayEl.querySelector('#btn-check-upd');
      if (updBtn && updStatus) {
        updBtn.onclick = async () => {
          if (cachedUpdate && cachedUpdate.hasUpdate) {
            startUpdateFlow(cachedUpdate, backTarget);
            return;
          }
          updBtn.disabled = true;
          updStatus.textContent = 'Проверяю обновления…';
          try {
            const info = await checkForUpdate(APP_VERSION);
            cachedUpdate = info;
            if (info.hasUpdate) {
              if (isOtaSupported() && info.bundleUrl) {
                updStatus.textContent = `Найдена ${info.latestTag}${info.bundleSizeMb ? ` (${info.bundleSizeMb} МБ)` : ''} — нажми для установки`;
                updBtn.textContent = `УСТАНОВИТЬ ${info.latestTag}`;
              } else if (!window.Capacitor) {
                updStatus.textContent = `Вышла новая ${info.latestTag} — нажми, чтобы обновить страницу`;
                updBtn.textContent = 'ОБНОВИТЬ';
              } else {
                updStatus.innerHTML = `Доступна новая <b>${info.latestTag}</b>! <a href="${info.apkUrl}" target="_blank" style="color:#e6a39e;text-decoration:underline;">Скачать APK</a>`;
                updBtn.textContent = 'СКАЧАТЬ APK';
              }
            } else {
              updStatus.textContent = `Установлена актуальная версия ${APP_VERSION}`;
            }
          } catch {
            updStatus.textContent = 'Нет сети или релизы на GitHub ещё не опубликованы';
          } finally {
            updBtn.disabled = false;
          }
        };
      }
    }
  }

  function enterGame() {
    mode = 'playing';
    subView = null;
    syncBodyClass();
    overlayEl.classList.add('hidden');
    if (onResume) onResume();
  }

  function renderMainMenu() {
    mode = 'menu';
    subView = null;
    syncBodyClass();
    overlayEl.classList.remove('hidden', 'pause-mode');

    const saved = hasSave();
    const sum = saved ? getSaveSummary() : null;

    const showOtaBanner = !!(cachedUpdate && cachedUpdate.hasUpdate);
    const bannerSize = isOtaSupported() && cachedUpdate?.bundleSizeMb ? ` · ${cachedUpdate.bundleSizeMb} МБ` : '';
    const bannerHtml = showOtaBanner
      ? `<button id="m-update" class="ota-banner-btn">
           <span>ДОСТУПНА ${cachedUpdate.latestTag}${bannerSize}</span>
           <span class="ota-banner-pill">ОБНОВИТЬ</span>
         </button>`
      : '';

    const statsHtml = sum
      ? `
        <div class="ac-stats-box">
          <div class="ac-stats-head">СОХРАНЕНИЕ</div>
          <div class="ac-stat-line"><span>Пережито дней</span><b>День ${sum.day}</b></div>
          <div class="ac-stat-line"><span>Время суток</span><b>${sum.timeText}</b></div>
          <div class="ac-stat-line"><span>Режим</span><b>Выживание</b></div>
        </div>
      `
      : `
        <div class="ac-stats-box">
          <div class="ac-stats-head">СЕКТОР</div>
          <div class="ac-stat-line"><span>Локация</span><b>Дикий лес</b></div>
          <div class="ac-stat-line"><span>Сборка</span><b>${APP_VERSION}</b></div>
        </div>
      `;

    overlayEl.innerHTML = `
      <div class="ac-main-layout">
        <div class="ac-main-left">
          <div class="ac-hero-brand">
            <div class="ac-logo">WILD</div>
            <div class="ac-logo-sub">ВЫЖИВАНИЕ</div>
          </div>
          <div class="ac-bottom-meta">
            <div class="ac-server-tag">РЕГИОН: СЕВЕРНЫЙ ЛЕС · ОФЛАЙН-ВЫЖИВАНИЕ</div>
            <div class="ac-ver-foot">Версия: ${APP_VERSION}</div>
          </div>
        </div>

        <div class="ac-main-right">
          ${statsHtml}
          ${bannerHtml}
          <div class="ac-stack-actions">
            ${saved ? `<button id="m-new" class="ac-btn">НОВАЯ ИГРА</button>` : ''}
            <button id="m-settings" class="ac-btn">НАСТРОЙКИ</button>
            <button id="m-help" class="ac-btn">УПРАВЛЕНИЕ И СОВЕТЫ</button>
          </div>
          <div class="ac-primary-block">
            <div class="ac-crimson-line"></div>
            ${
              saved
                ? `<button id="m-continue" class="ac-btn primary hero-play">ПРОДОЛЖИТЬ</button>`
                : `<button id="m-new" class="ac-btn primary hero-play">ИГРАТЬ</button>`
            }
          </div>
        </div>
      </div>
    `;

    const updBannerBtn = overlayEl.querySelector('#m-update');
    if (updBannerBtn && cachedUpdate) {
      updBannerBtn.onclick = () => {
        audio.unlock();
        startUpdateFlow(cachedUpdate, 'menu');
      };
    }

    const contBtn = overlayEl.querySelector('#m-continue');
    if (contBtn) {
      contBtn.onclick = () => {
        audio.unlock();
        audio.playSfx('craft');
        if (onContinue) onContinue();
        enterGame();
      };
    }

    const newBtn = overlayEl.querySelector('#m-new');
    if (newBtn) {
      newBtn.onclick = () => {
        if (saved && !confirm('Начать новую игру? Предыдущее сохранение будет перезаписано.')) return;
        audio.unlock();
        audio.playSfx('craft');
        if (onNewGame) onNewGame();
        enterGame();
      };
    }

    overlayEl.querySelector('#m-settings').onclick = () => {
      audio.unlock();
      subView = 'settings';
      renderSettings('menu', 'video');
    };
    overlayEl.querySelector('#m-help').onclick = () => {
      subView = 'settings';
      renderSettings('menu', 'controls');
    };

    runSilentUpdateCheck();
  }

  function renderPauseMenu() {
    mode = 'paused';
    subView = null;
    syncBodyClass();
    overlayEl.classList.remove('hidden');
    overlayEl.classList.add('pause-mode');

    const tip = SURVIVAL_TIPS[tipIndex % SURVIVAL_TIPS.length];

    overlayEl.innerHTML = `
      <div class="ac-pause-layout">
        <div class="ac-pause-tl">
          <div class="ac-logo small">WILD</div>
          <div class="ac-pause-sub">ПАУЗА · ВРЕМЯ ОСТАНОВЛЕНО</div>
        </div>

        <div class="ac-pause-tr">
          <div class="ac-tip-card">
            <div class="ac-tip-head">
              <button type="button" id="tip-prev" class="ac-tip-nav" aria-label="Предыдущий совет">‹</button>
              <span>${tip.title}</span>
              <button type="button" id="tip-next" class="ac-tip-nav" aria-label="Следующий совет">›</button>
            </div>
            <div class="ac-tip-body">${tip.text}</div>
            <div class="ac-tip-idx">${(tipIndex % SURVIVAL_TIPS.length) + 1} / ${SURVIVAL_TIPS.length}</div>
          </div>
        </div>

        <div class="ac-pause-bl">
          <div class="ac-ver-foot">Версия: ${APP_VERSION}</div>
        </div>

        <div class="ac-pause-br">
          <div class="ac-stack-actions">
            <button id="m-restart" class="ac-btn danger-text">НАЧАТЬ ЗАНОВО</button>
            <button id="m-save" class="ac-btn">СОХРАНИТЬ</button>
            <button id="m-settings" class="ac-btn">НАСТРОЙКИ</button>
            <button id="m-help" class="ac-btn">УПРАВЛЕНИЕ</button>
          </div>
          <div class="ac-primary-block">
            <div class="ac-crimson-line"></div>
            <button id="m-resume" class="ac-btn primary hero-play">ПРОДОЛЖИТЬ</button>
          </div>
        </div>
      </div>
    `;

    overlayEl.querySelector('#m-resume').onclick = () => resume();
    overlayEl.querySelector('#m-save').onclick = () => {
      if (onSaveNow) onSaveNow();
    };
    overlayEl.querySelector('#m-settings').onclick = () => {
      subView = 'settings';
      renderSettings('paused', 'video');
    };
    overlayEl.querySelector('#m-help').onclick = () => {
      subView = 'settings';
      renderSettings('paused', 'controls');
    };
    overlayEl.querySelector('#m-restart').onclick = () => {
      if (confirm('Начать выживание сначала? Сохранённый прогресс удалится.')) {
        if (onRestart) onRestart();
        else window.location.reload();
      }
    };
    overlayEl.querySelector('#tip-prev').onclick = () => {
      tipIndex = (tipIndex + SURVIVAL_TIPS.length - 1) % SURVIVAL_TIPS.length;
      renderPauseMenu();
    };
    overlayEl.querySelector('#tip-next').onclick = () => {
      tipIndex = (tipIndex + 1) % SURVIVAL_TIPS.length;
      renderPauseMenu();
    };
  }

  function pause() {
    if (mode !== 'playing' || subView === 'updating') return;
    if (onSaveNow) onSaveNow(true);
    renderPauseMenu();
  }

  function resume() {
    if (mode !== 'paused' || subView === 'updating') return;
    enterGame();
  }

  function togglePause() {
    if (subView === 'updating') return;
    if (mode === 'playing') pause();
    else if (mode === 'paused') {
      if (subView) renderPauseMenu();
      else resume();
    }
  }

  renderMainMenu();

  return {
    isMainMenu: () => mode === 'menu',
    isPaused: () => mode === 'paused',
    isOpen: () => mode !== 'playing',
    pause,
    resume,
    togglePause,
  };
}