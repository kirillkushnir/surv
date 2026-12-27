/**
 * Поддержка безопасных отступов для Android Capacitor (ColorOS / Edge-to-Edge):
 * 1. Если установлен @capacitor/status-bar — безопасно скрывает системный статус-бар.
 * 2. Для старых APK (без нативного фикса MainActivity.java, т.е. dataset.nativeInsets !== "1"),
 *    где env(safe-area-inset-top) == 0 в нативном Android Capacitor, выставляет временные
 *    страховочные --native-safe-* отступы (работает сразу после OTA-обновления).
 * 3. На iPhone Safari, десктопе и новых APK с nativeInsets="1" страховка не срабатывает.
 */

function measureEnvSafeTop() {
  if (typeof document === 'undefined' || !document.body || typeof window === 'undefined') return 0;
  try {
    const probe = document.createElement('div');
    probe.style.cssText =
      'position:fixed;top:0;left:0;width:0;height:0;padding-top:env(safe-area-inset-top,0px);visibility:hidden;pointer-events:none;';
    document.body.appendChild(probe);
    const val = parseFloat(window.getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
    return val;
  } catch {
    return 0;
  }
}

export function tryHideCapacitorStatusBar() {
  try {
    const cap = typeof window !== 'undefined' ? window.Capacitor : null;
    const statusBar = cap?.Plugins?.StatusBar;
    if (statusBar && typeof statusBar.hide === 'function') {
      Promise.resolve(statusBar.hide()).catch(() => {});
    }
  } catch {
    // В браузере или без плагина — тихо пропускаем
  }
}

export function applyLegacyAndroidSafeAreaFallback() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  const root = document.documentElement;
  if (!root) return false;

  // На новых APK MainActivity.java выставляет dataset.nativeInsets = "1"
  if (root.dataset.nativeInsets === '1') return false;

  const cap = window.Capacitor;
  const isNativeCap = Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isAndroid = /Android/i.test(ua);

  // Строго только нативный Android Capacitor (не трогаем iOS Safari, iOS WebView и десктоп)
  if (!isNativeCap || !isAndroid) return false;

  const envTop = measureEnvSafeTop();
  if (envTop > 0.5) return false;

  const isLandscape = window.innerWidth > window.innerHeight;
  root.style.setProperty('--native-safe-top', '28px');
  root.style.setProperty('--native-safe-bottom', '16px');
  root.style.setProperty('--native-safe-left', isLandscape ? '24px' : '0px');
  root.style.setProperty('--native-safe-right', isLandscape ? '16px' : '0px');
  window.dispatchEvent(new Event('wild-safe-insets-changed'));
  return true;
}

export function initSafeAreaSupport() {
  tryHideCapacitorStatusBar();

  const runCheck = () => {
    applyLegacyAndroidSafeAreaFallback();
  };

  if (typeof window !== 'undefined') {
    // Даём нативному WebView шанс сначала прокинуть nativeInsets="1", но быстро страхуем старые APK
    runCheck();
    setTimeout(runCheck, 160);
    window.addEventListener('resize', runCheck);
    window.addEventListener('orientationchange', () => setTimeout(runCheck, 120));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        tryHideCapacitorStatusBar();
        setTimeout(runCheck, 120);
      }
    });
  }
}
