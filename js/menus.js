import {
  isOtaSupported,
  confirmAppReady,
  checkForUpdate,
  installOtaUpdate,
} from './updater.js';

const APP_VERSION = '1.8.7';

function injectUpdaterStyles() {
  if (document.getElementById('wild-ota-styles')) return;
  const style = document.createElement('style');
  style.id = 'wild-ota-styles';
  style.textContent = `
    .menu-card {
      max-height: 90vh;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
    }
    .save-transfer-row {
      flex-wrap: wrap;
      gap: 6px;
    }
    .ota-banner-btn {
      width: 100%;
      margin-top: 4px;
      padding: 10px 14px;
      border-radius: 12px;
      border: 1px solid rgba(156, 224, 114, 0.55);
      background: linear-gradient(135deg, rgba(84, 134, 62, 0.42), rgba(46, 78, 42, 0.55));
      color: #e9f8de;
      font: 600 13px/1.2 system-ui, -apple-system, sans-serif;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      transition: transform 0.14s, background 0.2s;
    }
    .ota-banner-btn:active { transform: scale(0.98); }
    .ota-banner-pill {
      padding: 3px 8px;
      border-radius: 999px;
      background: #84b067;
      color: #131c14;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .ota-progress-wrap {
      margin: 16px 0 10px;
      background: rgba(255, 255, 255, 0.1);
      border-radius: 999px;
      height: 14px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .ota-progress-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, #6fa354, #a5e07d);
      border-radius: 999px;
      transition: width 0.18s ease-out;
    }
    .ota-pct-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      color: #d7e2d5;
      margin-bottom: 12px;
    }
    .ota-note {
      font-size: 12px;
      color: rgba(235, 242, 234, 0.65);
      line-height: 1.4;
      margin-bottom: 14px;
    }
    .ota-err {
      font-size: 12px;
      color: #f39a87;
      margin: 8px 0 12px;
      line-height: 1.4;
    }
  `;
  document.head.appendChild(style);
}

export function createMenuSystem({
  overlayEl,
  audio,
  gfx = null,
  hasSave = () => false,
  getSaveSummary = () => null,
  onExportSave = null,
  onImportSave = null,
  onContinue,
  onNewGame,
  onSaveNow,
  onResume,
  onRestart,
}) {
  injectUpdaterStyles();

  let mode = 'menu'; // 'menu' | 'playing' | 'paused'
  let subView = null; // null | 'settings' | 'help' | 'updating'
  let cachedUpdate = null;
  let updateCheckStarted = false;

  setTimeout(() => {
    confirmAppReady();
  }, 800);

  function syncBodyClass() {
    document.body.classList.toggle('in-main-menu', mode === 'menu');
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
      <div class="menu-card">
        <div class="radial-top">
          <div>
            <div class="panel-title">Обновление ${info.latestTag}</div>
            <div class="panel-sub">Текущая версия: v${APP_VERSION}${sizeTxt}</div>
          </div>
        </div>

        <div class="ota-progress-wrap">
          <div id="ota-fill" class="ota-progress-fill"></div>
        </div>

        <div class="ota-pct-row">
          <span id="ota-status">Подготовка к загрузке…</span>
          <b id="ota-pct">0%</b>
        </div>

        <div class="ota-note">Не сворачивай игру до завершения — после 100% она сама перезапустится в новой версии. Сохранения останутся на месте.</div>
        <div id="ota-err" class="ota-err" style="display:none;"></div>
        <div id="ota-actions" class="menu-actions" style="display:none;"></div>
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
        errEl.textContent = `Не удалось скачать файлы (${err?.message || 'проверь интернет'}). Можно повторить попытку или скачать APK вручную.`;
      }
      if (actionsEl) {
        actionsEl.style.display = 'flex';
        actionsEl.innerHTML = `
          <button id="ota-retry" class="menu-btn primary">Повторить</button>
          ${info.apkUrl ? `<button id="ota-apk" class="menu-btn">Скачать APK вручную</button>` : ''}
          <button id="ota-back" class="menu-btn">Назад</button>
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

  function renderSettings(backTarget) {
    const s = audio.settings;
    const curGfx = gfx ? gfx.getPreset() : null;
    const gfxHtml = gfx
      ? `
          <div class="setting-block">
            <div class="setting-name">Качество графики</div>
            <div id="gfx-desc" class="setting-sub">${curGfx.desc}</div>
            <div class="gfx-preset-row">
              ${Object.values(gfx.presets)
                .map(
                  (p) =>
                    `<button type="button" class="gfx-btn ${p.id === curGfx.id ? 'active' : ''}" data-preset="${p.id}">${p.label}</button>`
                )
                .join('')}
            </div>
          </div>

          <label class="setting-row">
            <div>
              <div class="setting-name">Счётчик FPS</div>
              <div class="setting-sub">Показывать частоту кадров в углу</div>
            </div>
            <input id="set-fps" type="checkbox" class="toggle-input" ${gfx.settings.showFps ? 'checked' : ''} />
          </label>
        `
      : '';

    const hasCachedUpd = !!(cachedUpdate && cachedUpdate.hasUpdate);
    const updBtnLabel = hasCachedUpd ? `Обновить ${cachedUpdate.latestTag}` : 'Обновление';
    const updSizeTxt = isOtaSupported() && cachedUpdate?.bundleSizeMb ? ` (${cachedUpdate.bundleSizeMb} МБ)` : '';
    const updSubText = hasCachedUpd
      ? `Доступна новая ${cachedUpdate.latestTag}${updSizeTxt}`
      : isOtaSupported()
        ? 'Обновления скачиваются прямо внутри игры'
        : 'Сохраняй прогресс файлом .wild или сжатым кодом';

    overlayEl.innerHTML = `
      <div class="menu-card">
        <div class="radial-top">
          <div class="panel-title">Настройки</div>
          <button id="m-back" class="icon-btn">✕</button>
        </div>

        <div class="settings-list">
          ${gfxHtml}
          <label class="setting-row">
            <div>
              <div class="setting-name">Музыка</div>
              <div class="setting-sub">Спокойный лесной фон</div>
            </div>
            <input id="set-music" type="checkbox" class="toggle-input" ${s.music ? 'checked' : ''} />
          </label>

          <div class="setting-slider-row">
            <span>Громкость музыки</span>
            <input id="set-music-vol" type="range" min="0" max="100" value="${Math.round(s.musicVol * 100)}" />
          </div>

          <label class="setting-row">
            <div>
              <div class="setting-name">Звуки и природа</div>
              <div class="setting-sub">Шаги, дождь, костёр, крафт, звери</div>
            </div>
            <input id="set-sfx" type="checkbox" class="toggle-input" ${s.sfx ? 'checked' : ''} />
          </label>

          <div class="setting-slider-row">
            <span>Громкость звуков</span>
            <input id="set-sfx-vol" type="range" min="0" max="100" value="${Math.round(s.sfxVol * 100)}" />
          </div>

          <label class="setting-row">
            <div>
              <div class="setting-name">Вибрация</div>
              <div class="setting-sub">Отклик при рубке, крафте и уроне</div>
            </div>
            <input id="set-vib" type="checkbox" class="toggle-input" ${s.vibration ? 'checked' : ''} />
          </label>

          <div class="setting-block">
            <div class="setting-name">Сохранения и обновления (v${APP_VERSION})</div>
            <div id="upd-status" class="setting-sub">${updSubText}</div>
            <div class="save-transfer-row">
              <button type="button" id="btn-export-file" class="gfx-btn">Файл (.wild)</button>
              <button type="button" id="btn-import-file" class="gfx-btn">Загрузить файл</button>
              <button type="button" id="btn-export-save" class="gfx-btn">Копировать код</button>
              <button type="button" id="btn-import-save" class="gfx-btn">Вставить код</button>
              <button type="button" id="btn-check-upd" class="gfx-btn active">${updBtnLabel}</button>
            </div>
            <input id="input-import-file" type="file" accept=".wild,.txt,.json" style="display:none;" />
          </div>
        </div>

        <button id="m-done" class="menu-btn primary">Готово</button>
      </div>
    `;

    const goBack = () => {
      subView = null;
      if (backTarget === 'menu') renderMainMenu();
      else renderPauseMenu();
    };
    overlayEl.querySelector('#m-back').onclick = goBack;
    overlayEl.querySelector('#m-done').onclick = goBack;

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

    if (gfx) {
      const descEl = overlayEl.querySelector('#gfx-desc');
      const btns = overlayEl.querySelectorAll('.gfx-preset-row .gfx-btn');
      btns.forEach((btn) => {
        btn.onclick = () => {
          const id = btn.dataset.preset;
          gfx.setPreset(id);
          btns.forEach((b) => b.classList.toggle('active', b.dataset.preset === id));
          if (descEl) descEl.textContent = gfx.getPreset().desc;
        };
      });
      const fpsCb = overlayEl.querySelector('#set-fps');
      if (fpsCb) {
        fpsCb.onchange = (e) => gfx.setShowFps(e.target.checked);
      }
    }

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
        if (await onImportSave(text)) {
          enterGame();
        }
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
              : `Код скопирован (${len} симв.). Для очень большого сохранения удобнее кнопка «Файл (.wild)».`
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
        if (code && (await onImportSave(code))) {
          enterGame();
        }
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
              updBtn.textContent = `Установить ${info.latestTag}`;
            } else if (!window.Capacitor) {
              updStatus.textContent = `Вышла новая ${info.latestTag} — нажми, чтобы обновить страницу`;
              updBtn.textContent = 'Обновить';
            } else {
              updStatus.innerHTML = `Доступна новая <b>${info.latestTag}</b>! <a href="${info.apkUrl}" target="_blank" style="color:#b7eb94;text-decoration:underline;">Скачать APK</a>`;
              updBtn.textContent = 'Скачать APK';
            }
          } else {
            updStatus.textContent = `Установлена актуальная версия v${APP_VERSION}`;
          }
        } catch {
          updStatus.textContent = 'Нет сети или релизы на GitHub ещё не опубликованы';
        } finally {
          updBtn.disabled = false;
        }
      };
    }
  }

  function renderHelp(backTarget) {
    overlayEl.innerHTML = `
      <div class="menu-card">
        <div class="radial-top">
          <div class="panel-title">Как выживать</div>
          <button id="m-back" class="icon-btn">✕</button>
        </div>

        <div class="help-list">
          <div class="help-item"><b>Управление:</b> джойстик или WASD, бег — край джойстика / Shift, поворот камеры — свайп или Q/E.</div>
          <div class="help-item"><b>Первые шаги:</b> собери ветки, кору и кремень, скрафти верёвку, нож, топор и рюкзак.</div>
          <div class="help-item"><b>Климат и стихия:</b> в грозу и ветер костёр защищает Навес; водосбор сам копит дождевую воду, а факельная стойка и колья берегут лагерь ночью.</div>
          <div class="help-item"><b>Крафт и охота:</b> ищи следы зверей на земле, точи и улучшай орудия до +3, вяль мясо и выделывай шкуры на сушилке.</div>
          <div class="help-item"><b>Сохранение:</b> автосохранение каждые 25 сек; резервную копию можно скачать файлом .wild или сжатым кодом в настройках.</div>
        </div>

        <button id="m-done" class="menu-btn primary">Понятно</button>
      </div>
    `;

    const goBack = () => {
      subView = null;
      if (backTarget === 'menu') renderMainMenu();
      else renderPauseMenu();
    };
    overlayEl.querySelector('#m-back').onclick = goBack;
    overlayEl.querySelector('#m-done').onclick = goBack;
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
    const contLabel = sum ? `Продолжить (День ${sum.day} · ${sum.timeText})` : 'Продолжить';

    const showOtaBanner = !!(cachedUpdate && cachedUpdate.hasUpdate);
    const bannerSize = isOtaSupported() && cachedUpdate?.bundleSizeMb ? ` · ${cachedUpdate.bundleSizeMb} МБ` : '';
    const bannerHtml = showOtaBanner
      ? `<button id="m-update" class="ota-banner-btn">
           <span>Доступна новая ${cachedUpdate.latestTag}${bannerSize}</span>
           <span class="ota-banner-pill">Обновить</span>
         </button>`
      : '';

    overlayEl.innerHTML = `
      <div class="menu-card main-menu-card">
        <div class="menu-badge">v${APP_VERSION}</div>
        <div class="menu-logo">WILD</div>
        <div class="menu-subtitle">ВЫЖИВАНИЕ В ДИКОМ ЛЕСУ</div>

        <div class="menu-actions">
          ${bannerHtml}
          ${saved ? `<button id="m-continue" class="menu-btn primary">${contLabel}</button>` : ''}
          <button id="m-new" class="menu-btn ${saved ? '' : 'primary'}">${saved ? 'Новая игра' : 'Начать выживание'}</button>
          <button id="m-settings" class="menu-btn">Настройки графики и звука</button>
          <button id="m-help" class="menu-btn">Как играть</button>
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

    overlayEl.querySelector('#m-new').onclick = () => {
      if (saved && !confirm('Начать новую игру? Предыдущее сохранение будет перезаписано.')) return;
      audio.unlock();
      audio.playSfx('craft');
      if (onNewGame) onNewGame();
      enterGame();
    };
    overlayEl.querySelector('#m-settings').onclick = () => {
      audio.unlock();
      subView = 'settings';
      renderSettings('menu');
    };
    overlayEl.querySelector('#m-help').onclick = () => {
      subView = 'help';
      renderHelp('menu');
    };

    runSilentUpdateCheck();
  }

  function renderPauseMenu() {
    mode = 'paused';
    subView = null;
    syncBodyClass();
    overlayEl.classList.remove('hidden');
    overlayEl.classList.add('pause-mode');

    overlayEl.innerHTML = `
      <div class="menu-card">
        <div class="radial-top">
          <div>
            <div class="panel-title">Пауза</div>
            <div class="panel-sub">Время в лесу остановлено</div>
          </div>
          <button id="m-resume-x" class="icon-btn">✕</button>
        </div>

        <div class="menu-actions">
          <button id="m-resume" class="menu-btn primary">Продолжить</button>
          <button id="m-save" class="menu-btn">Сохранить сейчас</button>
          <button id="m-settings" class="menu-btn">Настройки</button>
          <button id="m-help" class="menu-btn">Как играть</button>
          <button id="m-restart" class="menu-btn danger">Начать заново</button>
        </div>
      </div>
    `;

    const doResume = () => resume();
    overlayEl.querySelector('#m-resume').onclick = doResume;
    overlayEl.querySelector('#m-resume-x').onclick = doResume;
    overlayEl.querySelector('#m-save').onclick = () => {
      if (onSaveNow) onSaveNow();
    };
    overlayEl.querySelector('#m-settings').onclick = () => {
      subView = 'settings';
      renderSettings('paused');
    };
    overlayEl.querySelector('#m-help').onclick = () => {
      subView = 'help';
      renderHelp('paused');
    };
    overlayEl.querySelector('#m-restart').onclick = () => {
      if (confirm('Начать выживание сначала? Сохранённый прогресс удалится.')) {
        if (onRestart) onRestart();
        else window.location.reload();
      }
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