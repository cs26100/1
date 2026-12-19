// ====================================
// utils.js - دوال مساعدة عامة (النسخة النهائية الشاملة)
// ====================================
import { translationMap, RAW_CONTENT_BASE, THUMBS_DIR, SUBJECT_FOLDERS } from './config.js';
import { thumbIndex, globalFileTree } from './state.js';
export function getStaticHexId() {
    try {
        const urlHex = new URLSearchParams(location.search).get('hex');
        if (urlHex && /^[0-9A-Fa-f]{8}$/.test(urlHex)) {
            if (!localStorage.getItem('static_hex_id')) {
                localStorage.setItem('static_hex_id', urlHex.toUpperCase());
            }
            // نشيل الـ param من الـ URL (من غير reload)
            const u = new URL(location.href);
            u.searchParams.delete('hex');
            history.replaceState({}, '', u.pathname + (u.search || '') + u.hash);
        }
    } catch (e) { /* التخزين مقفول أو URLSearchParams مش موجود */ }

    let hex = localStorage.getItem('static_hex_id');
    if (!hex) {
        const deviceInfo = [
            Date.now().toString(),
            navigator.userAgent,
            screen.width + 'x' + screen.height,
            window.devicePixelRatio,
            navigator.language,
            Math.random().toString(36).substring(2, 8)
        ].join('|');

        let hash = 5381;
        for (let i = 0; i < deviceInfo.length; i++) {
            hash = ((hash << 5) + hash) + deviceInfo.charCodeAt(i);
        }

        hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
        localStorage.setItem('static_hex_id', hex);
    }
    return hex;
}

// ------------------------------
// 2. تحويل النصوص والترجمة
// ------------------------------
export function normalizeArabic(text) {
    if (!text) return '';
    text = String(text);
    text = text.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
    return text
        .replace(/[أإآ]/g, 'ا')
        .replace(/[ىي]/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[ًٌٍَُِّْ]/g, '')
        .toLowerCase()
        .trim();
}

const translationRules = Object.entries(translationMap).map(([en, ar]) => {
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = /^[a-z]{1,3}$/i.test(en) ? `(?<![a-z])${escaped}(?![a-z])` : escaped;
    return [new RegExp(pattern, 'gi'), ar];
});

const translateCache = new Map();

export function autoTranslate(filename) {
    if (!filename) return '';
    const cached = translateCache.get(filename);
    if (cached !== undefined) return cached;

    let arabic = filename.toLowerCase();
    for (const [regex, ar] of translationRules) {
        arabic = arabic.replace(regex, ar);
    }
    arabic = arabic
        .replace(/\.pdf$/i, '')
        .replace(/\.webp$/i, '')
        .replace(/-/g, ' ')
        .replace(/_/g, ' ')
        .trim();

    if (translateCache.size > 20000) translateCache.clear();
    translateCache.set(filename, arabic);
    return arabic;
}

export function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[ch]));
}

// ------------------------------
// 3. Debounce
// ------------------------------
export function debounce(func, delay) {
    let timeoutId;
    return function (...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => func.apply(this, args), delay);
    };
}

// ------------------------------
// 4. التعامل مع SVG (الإحداثيات)
// ------------------------------
export function getCumulativeTranslate(element) {
    let x = 0, y = 0, current = element;
    while (current && current.tagName !== 'svg') {
        const trans = current.getAttribute('transform');
        if (trans) {
            const m = trans.match(/translate\s*\(([\d.-]+)[ ,]+([\d.-]+)\s*\)/);
            if (m) {
                x += parseFloat(m[1]);
                y += parseFloat(m[2]);
            }
        }
        current = current.parentNode;
    }
    return { x, y };
}

export function getGroupImage(element) {
    let current = element;
    while (current && current.tagName !== 'svg') {
        if (current.tagName === 'g') {
            const imgs = [...current.children].filter(c => c.tagName === 'image');
            if (imgs.length) return {
                src: imgs[0].getAttribute('data-src') || imgs[0].getAttribute('href'),
                width: parseFloat(imgs[0].getAttribute('width')),
                height: parseFloat(imgs[0].getAttribute('height')),
                x: parseFloat(imgs[0].getAttribute('x')) || 0,
                y: parseFloat(imgs[0].getAttribute('y')) || 0,
                group: current
            };
        }
        current = current.parentNode;
    }
    return null;
}

// ------------------------------
// 5. أسماء المستخدمين والأجهزة
// ------------------------------
export function getDisplayName() {
    const realName = localStorage.getItem('user_real_name');
    if (realName && realName.trim()) {
        return realName.trim();
    }
    return getStaticHexId();
}

export function getPlayerName() {
    if (typeof UserTracker !== 'undefined' && typeof UserTracker.getDisplayName === 'function') {
        return UserTracker.getDisplayName();
    }
    return getDisplayName();
}

export function getDeviceId() {
    if (typeof UserTracker !== 'undefined' && UserTracker.deviceFingerprint) {
        return UserTracker.deviceFingerprint;
    }
    const stored = localStorage.getItem('device_fingerprint');
    if (stored) return stored;
    return getStaticHexId();
}

// ------------------------------
// 6. التحقق من مجلد المادة
// ------------------------------
export function isSubjectFolder(folderName) {
    const lowerName = folderName.toLowerCase();
    return SUBJECT_FOLDERS.some(subject => lowerName.includes(subject));
}

// ------------------------------
// 7. لف النص داخل SVG
// ------------------------------
export function wrapText(el, maxW) {
    const txt = el.getAttribute('data-original-text');
    if (!txt) return;
    const words = txt.split(/\s+/);
    el.textContent = '';

    let ts = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
    ts.setAttribute('x', el.getAttribute('x') || '0');
    ts.setAttribute('dy', '0');
    el.appendChild(ts);

    let line = '';
    const lh = parseFloat(el.style.fontSize) * 1.1;

    words.forEach(word => {
        let test = line + (line ? ' ' : '') + word;
        ts.textContent = test;
        if (ts.getComputedTextLength() > maxW - 5 && line) {
            ts.textContent = line;
            ts = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
            ts.setAttribute('x', el.getAttribute('x') || '0');
            ts.setAttribute('dy', lh + 'px');
            ts.textContent = word;
            el.appendChild(ts);
            line = word;
        } else {
            line = test;
        }
    });
}

// ------------------------------
// 8. إدارة أخطاء الملفات (shownErrors)
// ------------------------------
const _shownErrors = new Set();
export const addShownError = (url) => _shownErrors.add(url);
export const hasShownError = (url) => _shownErrors.has(url);

// ------------------------------
// 9. التحكم في الزوم (Zoom)
// ------------------------------
let currentSvgZoom = 1;

export function setupMouseWheelZoom() {
    const container = document.getElementById('scroll-container');
    const svg = document.getElementById('main-svg');
    if (!container || !svg) return;
    if (container.dataset.zoomWired === '1') return;
    container.dataset.zoomWired = '1';

    const applyZoom = (newZoom) => {
        currentSvgZoom = Math.max(0.5, Math.min(4, newZoom));
        const baseHeight = container.clientHeight || 2454;
        svg.style.height = `${baseHeight * currentSvgZoom}px`;
        svg.style.transition = 'height 0.1s ease-out';
    };

    container.addEventListener('wheel', (e) => {
        let dy = e.deltaY;
        let dx = e.deltaX;
        if (e.deltaMode === 1) { dy *= 16; dx *= 16; }    
        else if (e.deltaMode === 2) { dy *= 100; dx *= 100; } 
        if (e.ctrlKey) {
            e.preventDefault();
                applyZoom(currentSvgZoom - dy * 0.001);
            return;
        }
        if (Math.abs(dy) > Math.abs(dx)) {
            e.preventDefault();
            container.scrollLeft += dy;
        }
    }, { passive: false });
}
export function resetSvgZoom() {
    currentSvgZoom = 1;
    const svg = document.getElementById('main-svg');
    if (svg) {
        svg.style.transition = 'none';
        svg.style.height = '';
    }
}

const VIEWPORT_ZOOMABLE = 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=5.0, user-scalable=yes';
const VIEWPORT_NUDGE = 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=5.01, user-scalable=yes';
const VIEWPORT_LOCKED = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
const LOCK_MIN_MS = 60;
const ZOOMED_MIN_SCALE = 1.01;
const RETURN_DEBOUNCE_MS = 250;

let zoomLockedAt = 0;
let zoomUnlockTimer = null;
let zoomNudgeTimer = null;
let lastReturnAt = -Infinity;

const viewportMeta = () => document.querySelector('meta[name=viewport]');

export function unlockBrowserZoom() {
    clearTimeout(zoomUnlockTimer);
    clearTimeout(zoomNudgeTimer);
    zoomUnlockTimer = zoomNudgeTimer = null;
    const viewport = viewportMeta();
    if (viewport && viewport.content !== VIEWPORT_ZOOMABLE) viewport.content = VIEWPORT_ZOOMABLE;
}

export function isPageZoomed() {
    const vv = window.visualViewport;
    return !vv || typeof vv.scale !== 'number' || vv.scale > ZOOMED_MIN_SCALE;
}

export function resetBrowserZoom() {
    const viewport = viewportMeta();
    if (!viewport) return;
    clearTimeout(zoomNudgeTimer);
    viewport.content = VIEWPORT_LOCKED;
    zoomLockedAt = performance.now();

    clearTimeout(zoomUnlockTimer);
    requestAnimationFrame(unlockBrowserZoom);
    zoomUnlockTimer = setTimeout(unlockBrowserZoom, 120);
}

function waitFrames(frames, maxMs) {
    return new Promise((resolve) => {
        let left = frames;
        let timer = null;
        const finish = () => { clearTimeout(timer); resolve(); };
        timer = setTimeout(finish, maxMs);
        const step = () => { if (--left <= 0) finish(); else requestAnimationFrame(step); };
        requestAnimationFrame(step);
    });
}

export async function resetBrowserZoomForOpen() {
    const viewport = viewportMeta();
    if (!viewport || !isPageZoomed()) return false;
    try {
        for (let attempt = 0; attempt < 2; attempt++) {
            clearTimeout(zoomUnlockTimer);
            clearTimeout(zoomNudgeTimer);
            viewport.content = VIEWPORT_LOCKED;
            zoomLockedAt = performance.now();
            await waitFrames(2, 100);
            unlockBrowserZoom();
            await waitFrames(2, 100);
            if (!isPageZoomed()) break;
        }
    } finally {
        unlockBrowserZoom();
    }
    return true;
}

function unlockIfStuck() {
    const viewport = viewportMeta();
    if (!viewport || viewport.content !== VIEWPORT_LOCKED) return;
    if (performance.now() - zoomLockedAt < LOCK_MIN_MS) return;
    unlockBrowserZoom();
}

function nudgeZoomLimits() {
    const viewport = viewportMeta();
    if (!viewport || viewport.content === VIEWPORT_LOCKED) return;
    clearTimeout(zoomNudgeTimer);
    viewport.content = VIEWPORT_NUDGE;
    zoomNudgeTimer = setTimeout(unlockBrowserZoom, 100);
}

export function restoreZoomAfterReturn() {
    const now = performance.now();
    if (now - lastReturnAt < RETURN_DEBOUNCE_MS) return;
    lastReturnAt = now;
    unlockIfStuck();
    nudgeZoomLimits();
    setTimeout(nudgeZoomLimits, 700);
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') restoreZoomAfterReturn();
});
document.addEventListener('resume', restoreZoomAfterReturn);
window.addEventListener('focus', restoreZoomAfterReturn);
window.addEventListener('pageshow', (e) => { if (e.persisted) restoreZoomAfterReturn(); });
window.addEventListener('touchstart', unlockIfStuck, { capture: true, passive: true });

export function isShown(el) {
    if (!el) return false;
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
}

// ------------------------------
// 10. صور مصغّرة (thumbnails)
// ------------------------------
export function getThumbUrl(path) {
    if (!path) return null;
    const clean = String(path).replace(/^\.?\//, '');
    const sha = thumbIndex.get(clean);
    if (!sha) return null;
    const encoded = `${THUMBS_DIR}/${clean}.webp`.split('/').map(encodeURIComponent).join('/');
    return `${RAW_CONTENT_BASE}${encoded}?v=${sha.slice(0, 8)}`;
}

export function rawFileUrl(path) {
    const clean = String(path || '').trim();
    if (/^https?:\/\//i.test(clean)) return clean;
    
    const url = RAW_CONTENT_BASE + clean.replace(/^(\.?\/)+/, '').split('/').map(encodeURIComponent).join('/');
    const entry = globalFileTree.find(e => e.type === 'blob' && e.path === clean);
    const sha = entry ? entry.sha : null;
    return sha ? `${url}?v=${sha.slice(0, 8)}` : url;
}
// ------------------------------
// 11. مسح الكاش — مع fallback قوي
// ------------------------------
async function hardClearCaches() {
    try {
        if (!('caches' in window)) return;
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k).catch(() => {})));
    } catch (e) { /* قفل */ }
}

export async function clearAppCaches(timeoutMs = 4000) {
    if (!('serviceWorker' in navigator)) {
        await hardClearCaches();
        return true;
    }

    const registration = await navigator.serviceWorker.getRegistration();
    const worker = registration && (registration.active || registration.waiting || registration.installing);

    // لا يوجد worker → امسح مباشرة + ألغِ أي registration ميت
    if (!worker) {
        await hardClearCaches();
        if (registration) {
            try { await registration.unregister(); } catch (e) {}
        }
        return true;
    }

    // جرّب SW، وإذا ما ردّش → hard fallback
    const swOk = await new Promise(resolve => {
        const finish = ok => {
            clearTimeout(timer);
            navigator.serviceWorker.removeEventListener('message', onMessage);
            resolve(ok);
        };
        const onMessage = e => {
            if (e.data && e.data.type === 'CACHE_CLEARED') finish(true);
        };
        const timer = setTimeout(() => finish(false), timeoutMs);
        navigator.serviceWorker.addEventListener('message', onMessage);
        try {
            worker.postMessage({ action: 'clearCache' });
        } catch (e) {
            finish(false);
        }
    });

    if (!swOk) {
        console.warn('⚠️ SW لم يستجب — مسح مباشر + unregister');
        await hardClearCaches();
        if (registration) {
            try { await registration.unregister(); } catch (e) {}
        }
    }
    return swOk;
}

// إعادة تعيين قوية (آخر حل): بتحفظ HEX قبل المسح
export async function hardResetApp() {
    const savedHex = (() => {
        try { return localStorage.getItem('static_hex_id'); } catch (e) { return null; }
    })();

    try {
        if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map(r => r.unregister().catch(() => {})));
        }
    } catch (e) {}

    await hardClearCaches();

    try {
        localStorage.clear();
        sessionStorage.clear();
        if (savedHex) localStorage.setItem('static_hex_id', savedHex);
    } catch (e) {}

    location.href = location.origin + location.pathname + '?hr=' + Date.now();
}