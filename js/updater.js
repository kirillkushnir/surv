// === OTA-ОБНОВЛЕНИЯ ВНУТРИ ПРИЛОЖЕНИЯ (Capacitor 6 + GitHub Releases) ===

const REPO = 'kirillkushnir/surv';
const RELEASE_API = `https://api.github.com/repos/${REPO}/releases/latest`;

function getNativeUpdater() {
  return window.Capacitor?.Plugins?.CapacitorUpdater || null;
}

export function isOtaSupported() {
  return Boolean(getNativeUpdater());
}

function normalizeVer(v) {
  return String(v || '0.0.0').trim().replace(/^v/i, '');
}

function parseSemver(v) {
  const clean = normalizeVer(v);
  const m = clean.match(/^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[\s\-_.]*(.+))?$/);
  if (!m) return { nums: [0, 0, 0], pre: '' };
  return {
    nums: [parseInt(m[1], 10) || 0, parseInt(m[2], 10) || 0, parseInt(m[3], 10) || 0],
    pre: (m[4] || '').trim().toLowerCase(),
  };
}

export function isNewerVersion(remote, current) {
  const r = parseSemver(remote);
  const c = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (r.nums[i] > c.nums[i]) return true;
    if (r.nums[i] < c.nums[i]) return false;
  }
  // Релиз без суффикса (1.9.0) новее беты (1.9.0 Beta)
  if (!r.pre && c.pre) return true;
  if (r.pre && !c.pre) return false;
  return r.pre > c.pre;
}

/**
 * Подтверждает, что текущий бандл загрузился без ошибок
 * (иначе плагин откатит игру на прошлую рабочую версию).
 */
export async function confirmAppReady() {
  const updater = getNativeUpdater();
  if (!updater) return;
  try {
    await updater.notifyAppReady();
  } catch (err) {
    console.warn('[WILD OTA] notifyAppReady warning:', err);
  }
}

function extractSha256Hex(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const match = raw.match(/(?:sha256\s*[:=]\s*)?([0-9a-fA-F]{64})\b/);
  return match ? match[1].toLowerCase() : '';
}

/**
 * Проверяет последний релиз на GitHub и находит ссылки на OTA-бандл (.zip), SHA-256 и APK.
 */
export async function checkForUpdate(currentVersion) {
  const res = await fetch(RELEASE_API, {
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status}`);
  }
  const rel = await res.json();
  const latestTag = rel.tag_name || '';
  const latestVersion = normalizeVer(latestTag);
  const assets = Array.isArray(rel.assets) ? rel.assets : [];

  const zipAsset = assets.find((a) => /\.zip$/i.test(a.name));
  const shaAsset = assets.find((a) => /\.zip\.sha256$/i.test(a.name));
  const apkAsset = assets.find((a) => /\.apk$/i.test(a.name));

  // @capgo/capacitor-updater >= 6.54 требует SHA-256 checksum для ZIP-бандлов.
  // 1) GitHub Releases API отдаёт digest: "sha256:<64hex>" прямо на ассете.
  // 2) Резервно ищем хэш в описании релиза (rel.body).
  const bundleChecksum =
    extractSha256Hex(zipAsset?.digest) ||
    extractSha256Hex(typeof rel.body === 'string' ? rel.body : '') ||
    '';

  return {
    hasUpdate: isNewerVersion(latestVersion, currentVersion),
    latestTag: latestTag || `v${latestVersion}`,
    latestVersion,
    bundleUrl: zipAsset ? zipAsset.browser_download_url : null,
    bundleChecksum,
    bundleChecksumUrl: shaAsset ? shaAsset.browser_download_url : null,
    bundleSizeMb: zipAsset ? (zipAsset.size / (1024 * 1024)).toFixed(1) : null,
    apkUrl: apkAsset ? apkAsset.browser_download_url : rel.html_url || null,
    releaseUrl: rel.html_url || `https://github.com/${REPO}/releases/latest`,
  };
}

async function resolveBundleChecksum(checksum, checksumUrl) {
  const direct = extractSha256Hex(checksum);
  if (direct) return direct;
  if (!checksumUrl) return '';
  try {
    const res = await fetch(checksumUrl, { cache: 'no-store' });
    if (!res.ok) return '';
    return extractSha256Hex(await res.text());
  } catch {
    return '';
  }
}

/**
 * Скачивает ZIP-бандл с прогрессом 0..100% (1 автоповтор при сбое),
 * применяет его и перезапускает игру в новой версии.
 */
export async function installOtaUpdate({ url, version, checksum, checksumUrl, onProgress, onStatus }) {
  const updater = getNativeUpdater();
  if (!updater) {
    throw new Error('OTA-плагин недоступен в этой сборке');
  }
  if (!url) {
    throw new Error('В релизе нет ZIP-архива обновления');
  }

  let progressHandle = null;
  let failHandle = null;
  let nativeFailDetail = '';
  const cleanVer = normalizeVer(version);

  try {
    if (onStatus) onStatus('Подключение к серверу…');
    if (onProgress) onProgress(0);

    const resolvedChecksum = await resolveBundleChecksum(checksum, checksumUrl);

    if (typeof updater.addListener === 'function') {
      progressHandle = await updater.addListener('download', (info) => {
        const pct = Math.max(0, Math.min(100, Math.round(info?.percent ?? 0)));
        if (onProgress) onProgress(pct);
        if (onStatus) {
          onStatus(pct < 100 ? `Загрузка файлов: ${pct}%` : 'Распаковка обновления…');
        }
      });
      failHandle = await updater.addListener('downloadFailed', (info) => {
        const detail = info?.error || info?.message || '';
        if (detail) nativeFailDetail = String(detail);
      });
    }

    const downloadOpts = {
      url,
      version: cleanVer,
      ...(resolvedChecksum ? { checksum: resolvedChecksum } : {}),
    };

    let bundle = null;
    let lastErr = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (attempt === 2 && onStatus) {
          onStatus('Повторное подключение…');
        }
        bundle = await updater.download(downloadOpts);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }

    if (!bundle) {
      const msg = lastErr?.errorMessage || lastErr?.message || 'ошибка загрузки';
      throw new Error(nativeFailDetail ? `${msg} [${nativeFailDetail}]` : msg);
    }

    if (onProgress) onProgress(100);
    if (onStatus) onStatus('Установка и перезапуск…');

    await updater.set({ id: bundle.id });
    return true;
  } finally {
    for (const h of [progressHandle, failHandle]) {
      if (h && typeof h.remove === 'function') {
        try {
          await h.remove();
        } catch {
          // Игнорируем ошибку отписки
        }
      }
    }
  }
}