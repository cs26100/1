// =====================================
// update-checker.js - زرّين التحديث أعلى صفحة الخشب
// =====================================
import { RELEASES_API_URL, RELEASES_PAGE_URL, apkDownloadUrl, GITHUB_USER, REPO_NAME } from './config.js';
import { clearAppCaches } from './utils.js';
import { isNativeApp, getPlugin } from '../features/sync-local.js';

const API = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}`;
const RELEASE_CACHE_KEY = 'app_release_cache';
const RELEASE_TTL_MS = 30 * 60 * 1000;
const BUTTON_TEXT_MAX_WIDTH = 360;
const CACHE_NAME_RE = /^semester-1-cache-v(\d+)$/;

const lsGet = (key) => { try { return localStorage.getItem(key); } catch (e) { return null; } };
const lsSet = (key, value) => { try { localStorage.setItem(key, value); } catch (e) {} };
const lsRemove = (key) => { try { localStorage.removeItem(key); } catch (e) {} };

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
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
        const res = await fetch(url, {
            cache: 'no-store',
            headers: { Accept: 'application/vnd.github.v3+json' },
            signal: ctrl.signal
        });
        if (res.status === 404) return null;
        if (!res.ok) throw new Error(`GitHub API ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

// ============================================
// 🗂️ قراءة رقم الكاش: من SW أولاً، ثم CacheStorage
// ============================================
async function getCurrentCacheVersion() {
    // 1) اسأل الـ SW (أدق لو أكتر من cache أو cache API مش متاح)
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
                    } catch (e) {
                        finish(null);
                    }
                });
                if (v !== null && v !== undefined) return v;
            }
        }
    } catch (e) {}

    // 2) fallback: اقرا من CacheStorage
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
    } catch (e) {
        return null;
    }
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

// ============================================
// 🌐 تحديث الموقع
// ============================================
let siteBusy = false;

async function checkWebUpdate() {
    const data = await githubJson(`${API}/commits/main`);
    if (!data || !data.sha) throw new Error('مفيش commit في الرد');

    const latest = data.sha.substring(0, 7);
    const last = lsGet('last_commit_sha');
    lsSet('last_update_check', String(Date.now()));

    // ✨ أول مرة على الـ origin ده — نسجّل الـ SHA بدون reload
    if (!last) {
        lsSet('last_commit_sha', latest);
        return false;
    }
    if (last === latest) {
        return false;
    }

    // فيه تحديث → امسح الكاش + reload
    siteLabel.set('🆕 جاري التحديث...');
    await clearAppCaches();
    lsSet('last_commit_sha', latest);
    lsRemove('preload_done');
    // استنى شوية قبل reload (عشان الـ DOM يستقر)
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

// ============================================
// 📱 التطبيق (APK)
// ============================================
const appState = { native: false, release: null, installed: null };
let appBusy = false;

function readReleaseCache() {
    try {
        const cached = JSON.parse(lsGet(RELEASE_CACHE_KEY));
        return cached && cached.tag && cached.url ? cached : null;
    } catch (e) {
        return null;
    }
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
    } catch (e) {
        return null;
    }
}

function renderAppButton() {
    const { native, release, installed } = appState;
    let text = '📱 تحميل التطبيق';
    let hasUpdate = false;

    if (release) {
        if (native && installed) {
            hasUpdate = isNewerVersion(release.tag, installed);
            text = hasUpdate ? `⬆️ تحديث التطبيق ${tagLabel(release.tag)}` : `✅ آخر إصدار ${tagLabel(installed)}`;
        } else {
            text = `📱 تحميل التطبيق ${tagLabel(release.tag)}`;
        }
    }
    document.getElementById('app-btn')?.classList.toggle('has-update', hasUpdate);
    appLabel.setBase(text);
    return hasUpdate;
}

async function openDownload(url) {
    if (appState.native) {
        const Browser = getPlugin('Browser');
        if (Browser) {
            try { await Browser.open({ url }); return; } catch (e) { console.warn('⚠️ Browser.open فشل:', e); }
        }
    }
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
}

export async function initUpdateButtons() {
    appState.native = isNativeApp();
    appState.release = readReleaseCache();
    renderAppButton();

    refreshSiteButton().catch(() => {});

    const [installed, release] = await Promise.all([
        appState.native ? getInstalledVersion() : null,
        getLatestRelease(false)
    ]);
    appState.installed = installed;
    appState.release = release;
    renderAppButton();
}

export async function onAppButtonClick() {
    if (appBusy) return;
    appBusy = true;
    try {
        if (!appState.native) {
            if (appState.release) {
                await openDownload(appState.release.url);
                getLatestRelease(true).then(release => { appState.release = release; renderAppButton(); });
            } else {
                await openDownload(RELEASES_PAGE_URL);
            }
            return;
        }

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
}