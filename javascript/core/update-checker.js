// =====================================
// update-checker.js - زرّين التحديث + APK + PWA اختصار
// =====================================
import { RELEASES_API_URL, RELEASES_PAGE_URL, apkDownloadUrl, GITHUB_USER, REPO_NAME } from './config.js';
import { clearAppCaches } from './utils.js';
import { isNativeApp, getPlugin } from '../features/sync-local.js';
import { initPWAInstall, canInstallPWA, promptInstall, isInstalledPWA } from './pwa-install.js';

const API = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}`;
const RELEASE_CACHE_KEY = 'app_release_cache';
const RELEASE_TTL_MS = 5 * 60 * 1000; // 5 دقايق بدل ساعة عشان ميزنقش نسخة قديمة
const BUTTON_TEXT_MAX_WIDTH = 360;
const CACHE_NAME_RE = /^semester-1-cache-v(\d+)$/;

const lsGet = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const lsSet = (key, value) => { try { localStorage.setItem(key, value); } catch (e) {} };
const lsRemove = (key) => { try { localStorage.removeItem(key); } catch (e) {} };

function detectPlatform() {
    if (isNativeApp()) return 'native';
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
    if (/Android/i.test(ua)) return 'android';
    if (/Win/i.test(ua)) return 'windows';
    if (/Mac/i.test(ua)) return 'mac';
    if (/Linux/i.test(ua)) return 'linux';
    return 'other';
}

function isAndroidLike(platform) {
    return platform === 'android' || platform === 'native';
}

function isDesktop(platform) {
    return platform === 'windows' || platform === 'mac' || platform === 'linux';
}

function fitText(el, maxWidth) {
    el.style.fontSize = '';
    try {
        let size = parseFloat(getComputedStyle(el).fontSize) || 24;
        for (let i = 0; i < 8 && size > 12 && el.getComputedTextLength() > maxWidth; i++) {
            size -= 2;
            el.style.fontSize = size + 'px';
        }
    } catch (e) {}
}

function createLabel(textId) {
    let base = null;
    let timer = null;
    const label = {
        set(text, autoClearMs = 0) {
            const el = document.getElementById(textId);
            if (!el) return;
            if (base === null) base = el.textContent;
            clearTimeout(timer);
            el.textContent = text;
            fitText(el, BUTTON_TEXT_MAX_WIDTH);
            if (autoClearMs) timer = setTimeout(() => label.reset(), autoClearMs);
        },
        setBase(text) { base = text; label.set(text); },
        reset() { if (base !== null) label.set(base); }
    };
    return label;
}

const siteLabel = createLabel('update-btn-text');
const appLabel = createLabel('app-btn-text');

async function githubJson(url) {
    let controller = null;
    let timer = null;
    try {
        if (typeof AbortController !== 'undefined') {
            controller = new AbortController();
            timer = setTimeout(() => { try { controller.abort(); } catch (e) {} }, 10000);
        }
    } catch (e) { controller = null; }
    try {
        const opts = { cache: 'no-store', headers: { Accept: 'application/vnd.github.v3+json' } };
        if (controller) opts.signal = controller.signal;
        const res = await fetch(url, opts);
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        return await res.json();
    } finally {
        if (timer) clearTimeout(timer);
    }
}

async function getCurrentCacheVersion() {
    try {
        if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg && reg.active) {
                const v = await new Promise(resolve => {
                    const ch = new MessageChannel();
                    let done = false;
                    const finish = (val) => { if (!done) { done = true; resolve(val); } };
                    ch.port1.onmessage = e => finish(e.data && e.data.version);
                    setTimeout(() => finish(null), 1000);
                    try {
                        reg.active.postMessage({ action: 'getVersion' }, [ch.port2]);
                    } catch (e) { finish(null); }
                });
                if (v !== null && v !== undefined) return v;
            }
        }
    } catch (e) {}
    try {
        if (!('caches' in window)) return null;
        const keys = await caches.keys();
        let max = 0;
        for (const key of keys) {
            const m = key.match(CACHE_NAME_RE);
            if (m) {
                const v = parseInt(m[1], 10);
                if (v > max) max = v;
            }
        }
        return max > 0 ? max : null;
    } catch (e) { return null; }
}

function siteBaseText(version) {
    return version ? `🌐 تحديث الموقع (v${version})` : '🌐 تحديث الموقع';
}

async function refreshSiteButton() {
    const version = await getCurrentCacheVersion();
    siteLabel.setBase(siteBaseText(version));
    return version;
}

const versionParts = (v) => String(v || '').replace(/^[^\d]*/, '').split('.').map(n => parseInt(n, 10) || 0);
const tagLabel = (v) => 'v' + String(v || '').replace(/^[^\d]*/, '');

export function isNewerVersion(latest, current) {
    const a = versionParts(latest);
    const b = versionParts(current);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const diff = (a[i] || 0) - (b[i] || 0);
        if (diff !== 0) return diff > 0;
    }
    return false;
}

let siteBusy = false;

async function checkWebUpdate() {
    const data = await githubJson(`${API}/commits/main`);
    if (!data || !data.sha) throw new Error('مفيش commit في الرد');

    const latest = data.sha.substring(0, 7);
    const last = lsGet('last_commit_sha');
    lsSet('last_update_check', String(Date.now()));

    if (!last) {
        lsSet('last_commit_sha', latest);
        return false;
    }
    if (last === latest) return false;

    siteLabel.set('🆕 جاري التحديث...');
    await clearAppCaches();
    lsSet('last_commit_sha', latest);
    try { localStorage.removeItem('cs26_tree_cache'); } catch (e) {}

    setTimeout(() => window.location.reload(), 150);
    return true;
}

export async function checkForUpdates() {
    if (siteBusy) return;
    siteBusy = true;
    await refreshSiteButton();
    siteLabel.set('⏳ جاري التحقق...');
    try {
        if (await checkWebUpdate()) return;
        const version = await getCurrentCacheVersion();
        siteLabel.set(version ? `✅ محدّث (v${version})` : '✅ الموقع محدّث', 6000);
    } catch (err) {
        console.error('❌ خطأ أثناء التحقق من تحديث الموقع:', err);
        siteLabel.set('⚠️ تعذر التحقق', 6000);
    } finally {
        siteBusy = false;
    }
}

const appState = { native: false, platform: 'other', release: null, installed: null };
let appBusy = false;

function readReleaseCache() {
    try {
        const cached = JSON.parse(lsGet(RELEASE_CACHE_KEY));
        return cached && cached.tag && cached.url ? cached : null;
    } catch (e) { return null; }
}

async function fetchLatestRelease() {
    const release = await githubJson(RELEASES_API_URL);
    if (!release || !release.tag_name) return null;
    const apk = (release.assets || []).find(a => /\.apk$/i.test(a.name));
    return {
        tag: release.tag_name,
        url: apk ? apk.browser_download_url : apkDownloadUrl(release.tag_name),
        notes: release.body || '',
        savedAt: Date.now()
    };
}

async function getLatestRelease(force = false) {
    const cached = readReleaseCache();
    if (!force && cached && Date.now() - cached.savedAt < RELEASE_TTL_MS) return cached;
    try {
        const fresh = await fetchLatestRelease();
        if (fresh) lsSet(RELEASE_CACHE_KEY, JSON.stringify(fresh));
        else lsRemove(RELEASE_CACHE_KEY);
        return fresh;
    } catch (err) {
        console.warn('⚠️ تعذر جلب آخر إصدار للتطبيق:', err);
        return cached;
    }
}

async function getInstalledVersion() {
    const App = getPlugin('App');
    if (!App) return null;
    try {
        const info = await App.getInfo();
        return (info && info.version) || null;
    } catch (e) { return null; }
}

function renderAppButton() {
    const platform = appState.platform;
    const { native, release, installed } = appState;
    let text = '📱 تحميل التطبيق';
    let hasUpdate = false;

    if (native) {
        if (release && installed) {
            hasUpdate = isNewerVersion(release.tag, installed);
            text = hasUpdate
                ? `⬆️ تحديث التطبيق ${tagLabel(release.tag)}`
                : `✅ آخر إصدار ${tagLabel(installed)}`;
        } else if (release) {
            text = `📱 تحميل التطبيق ${tagLabel(release.tag)}`;
        }
    } else if (platform === 'android') {
        // أولوية APK على أندرويد العادي
        text = release ? `📱 تحميل التطبيق ${tagLabel(release.tag)}` : '📱 تحميل التطبيق';
    } else if (canInstallPWA()) {
        text = '📲 تثبيت التطبيق';
    } else if (isInstalledPWA()) {
        text = '✅ التطبيق مثبّت';
    } else if (platform === 'ios') {
        text = '📱 تثبيت على iPhone';
    } else if (isDesktop(platform)) {
        // ✅ بدل «متصفح فقط» — يدعم تثبيت اختصار
        text = '📲 تثبيت كاختصار';
    }

    var _appBtnEl = document.getElementById('app-btn');
    if (_appBtnEl) {
        _appBtnEl.classList.toggle('has-update', hasUpdate);
        _appBtnEl.setAttribute('data-platform', platform);
    }
    appLabel.setBase(text);
    return hasUpdate;
}

function triggerWebDownload(url) {
    const a = document.createElement('a');
    a.href = url;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
}

async function openDownload(url) {
    if (appState.native) {
        const Browser = getPlugin('Browser');
        if (Browser) {
            try { await Browser.open({ url }); return; } catch (e) { console.warn('⚠️ Browser.open فشل:', e); }
        }
    }
    triggerWebDownload(url);
}

export async function initUpdateButtons() {
    appState.native = isNativeApp();
    appState.platform = detectPlatform();
    appState.release = readReleaseCache();

    initPWAInstall();
    window.addEventListener('pwa-install-state-changed', () => renderAppButton());

    renderAppButton();
    refreshSiteButton().catch(() => {});

    let installed = null;
    let release = appState.release;
    if (isAndroidLike(appState.platform)) {
        const results = await Promise.all([
            appState.native ? getInstalledVersion() : null,
            getLatestRelease(false)
        ]);
        installed = results[0];
        release = results[1];
    }
    appState.installed = installed;
    appState.release = release;
    renderAppButton();
}

export async function onAppButtonClick() {
    if (appBusy) return;

    const platform = appState.platform;

    // 1) تطبيق أندرويد الأصلي (APK): تحديث / تحميل
    if (appState.native) {
        appBusy = true;
        try {
            appLabel.set('⏳ جاري التحقق...');
            const release = await getLatestRelease(true);
            appState.release = release;
            if (!appState.installed) appState.installed = await getInstalledVersion();

            if (!release) {
                renderAppButton();
                appLabel.set('⚠️ تعذر التحقق', 4000);
            } else if (renderAppButton()) {
                await openDownload(release.url);
            } else {
                appLabel.set('✅ أنت على آخر نسخة', 4000);
            }
        } catch (err) {
            console.error('❌ خطأ في زر التطبيق:', err);
            appLabel.set('⚠️ تعذر التحقق', 4000);
        } finally {
            appBusy = false;
        }
        return;
    }

    // 2) أندرويد متصفح عادي: تحميل APK مباشرة من أول ضغطة
    if (platform === 'android') {
        appBusy = true;
        try {
            appLabel.set('⏳ جاري تحضير التحميل...');
            // نجيب أحدث Release مباشرة عشان مينزلش نسخة قديمة من الكاش
            let release = await getLatestRelease(true);
            appState.release = release;
            if (!release) release = appState.release;

            if (release && release.url) {
                triggerWebDownload(release.url);
                appLabel.set(`📱 تحميل ${tagLabel(release.tag)}`, 3000);
            } else {
                triggerWebDownload(RELEASES_PAGE_URL);
                appLabel.set('⚠️ تعذر جلب رابط APK', 4000);
            }
            renderAppButton();
        } catch (err) {
            console.error('❌ خطأ تحميل APK:', err);
            triggerWebDownload(RELEASES_PAGE_URL);
            appLabel.set('⚠️ تعذر جلب رابط APK', 4000);
        } finally {
            appBusy = false;
        }
        return;
    }

    // 3) PWA / اختصار على الديسكتوب (وأندرويد Desktop Mode)
    if (canInstallPWA()) {
        appBusy = true;
        try {
            const result = await promptInstall();
            if (!result.ok) appLabel.set('⚠️ تم إلغاء التثبيت', 3000);
        } finally {
            appBusy = false;
        }
        return;
    }

    if (isInstalledPWA()) {
        appLabel.set('✅ التطبيق مثبّت', 3000);
        return;
    }

    // 4) iOS
    if (platform === 'ios') {
        appLabel.set('📱 شارك ⬆️ ثم Add to Home Screen', 8000);
        return;
    }

    // 5) ديسكتوب / وضع Desktop: إرشاد لتثبيت الاختصار بدل «متصفح فقط»
    if (isDesktop(platform)) {
        appLabel.set('📲 من قائمة المتصفح: تثبيت التطبيق / إنشاء اختصار', 8000);
        return;
    }

    appLabel.set('📱 تحميل التطبيق', 4000);
}