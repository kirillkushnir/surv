import {
  isOtaSupported,
  confirmAppReady,
  checkForUpdate,
  installOtaUpdate,
} from './updater.js';

const APP_VERSION = '1.5.1';

function injectUpdaterStyles() {
  if (document.getElementById('wild-ota-styles')) return;
  const style = document.createElement('style');
  style.id = 'wild-ota-styles';
  style.textContent = `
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
      font-size: