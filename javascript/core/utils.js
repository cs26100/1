// ====================================
// utils.js - دوال مساعدة عامة
// ====================================
import { translationMap, RAW_CONTENT_BASE, THUMBS_DIR } from './config.js';
import { thumbIndex, globalFileTree } from './state.js';

// ------------------------------
// 1. HEX ID
// ------------------------------
export function getStaticHexId() {
    try {
        const urlHex = new URLSearchParams(location.search).get('hex');
        if (urlHex && /^[0-9A-Fa-f]{8}$/.test(urlHex)) {
            if (!localStorage.getItem('static_hex_id')) {
                localStorage.setItem('static_hex_id', urlHex.toUpperCase());
            }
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
    var _v = (value === undefined || value === null) ? '' : value;
    return String(_v).replace(/[&<>"']/g, ch => ({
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
// 4. التعامل مع SVG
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
    if (realName && realName.trim()) return realName.trim();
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
// 6. لف النص — canvas measureText (بدل getComputedTextLength/getBBox)
// ------------------------------
let _measureCtx = null;
const _measureCache = new Map();

function getMeasureCtx() {
    if (!_measureCtx) {
        const c = document.createElement('canvas');
        _measureCtx = c.getContext('2d');
    }
    return _measureCtx;
}

function measureTextWidth(text, font) {
    const key = font + '|' + text;
    const cached = _measureCache.get(key);
    if (cached !== undefined) return cached;
    const ctx = getMeasureCtx();
    ctx.font = font;
    const w = ctx.measureText(text).width;
    if (_measureCache.size > 5000) _measureCache.clear();
    _measureCache.set(key, w);
    return w;
}

export function wrapText(el, maxW) {
    const txt = el.getAttribute('data-original-text');
    if (!txt) return { lines: 0, height: 0 };

    const words = txt.split(/\s+/);
    el.textContent = '';

    const fs = parseFloat(el.style.fontSize) || 10;
    const font = `${el.style.fontWeight || 'normal'} ${fs}px ${el.style.fontFamily || 'Arial'}`;
    const lh = fs * 1.1;
    const xAttr = el.getAttribute('x') || '0';

    let ts = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
    ts.setAttribute('x', xAttr);
    ts.setAttribute('dy', '0');
    el.appendChild(ts);

    let line = '';
    let lines = 1;

    words.forEach(word => {
        const test = line + (line ? ' ' : '') + word;
        if (measureTextWidth(test, font) > maxW - 5 && line) {
            ts.textContent = line;
            ts = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
            ts.setAttribute('x', xAttr);
            ts.setAttribute('dy', lh + 'px');
            ts.textContent = word;
            el.appendChild(ts);
            line = word;
            lines++;
        } else {
            line = test;
        }
    });
    if (line) ts.textContent = line;

    return { lines, height: lines * lh };
}

// ------------------------------
// 7. زوم الخريطة + Pan + Pinch
// ------------------------------
let currentSvgZoom = 1;
const MIN_SVG_ZOOM = 1;
const MAX_SVG_ZOOM = 4;

let touchHoverActive = false;
export function setTouchHoverActive(v) { touchHoverActive = !!v; }
export function isTouchHoverActive() { return touchHoverActive; }

export function setupMouseWheelZoom() {
    const container = document.getElementById('scroll-container');
    const svg = document.getElementById('main-svg');
    if (!container || !svg) return;
    if (container.dataset.zoomWired === '1') return;
    container.dataset.zoomWired = '1';

    container.style.scrollBehavior = 'auto';

    const updateTouchAction = () => {
        const zoomed = currentSvgZoom > MIN_SVG_ZOOM + 0.001;
        container.style.touchAction = zoomed ? 'pan-x pan-y' : 'pan-x';
    };
    updateTouchAction();

    const scrollInstant = (left, top) => {
        if (typeof left === 'number') container.scrollLeft = left;
        if (typeof top === 'number') container.scrollTop = top;
    };

    const setZoomRaw = (newZoom, immediate = true) => {
        currentSvgZoom = Math.max(MIN_SVG_ZOOM, Math.min(MAX_SVG_ZOOM, newZoom));
        const baseHeight = container.clientHeight || 2454;
        svg.style.transition = immediate ? 'none' : 'height 0.1s ease-out';
        svg.style.height = `${baseHeight * currentSvgZoom}px`;

        const zoomed = currentSvgZoom > MIN_SVG_ZOOM + 0.001;
        container.style.overflowY = zoomed ? 'auto' : 'hidden';
        if (!zoomed) container.scrollTop = 0;
        updateTouchAction();
    };

    // ✅ rAF coalescing للزوم
    let _pendingZoom = null;
    let _zoomRaf = null;

    const applyPendingZoom = () => {
        _zoomRaf = null;
        if (!_pendingZoom) return;
        const z = _pendingZoom;
        _pendingZoom = null;

        const oldZoom = currentSvgZoom;
        const clamped = Math.max(MIN_SVG_ZOOM, Math.min(MAX_SVG_ZOOM, z.zoom));
        if (Math.abs(clamped - oldZoom) < 1e-4) return;

        const rect = container.getBoundingClientRect();
        const fx = z.clientX - rect.left;
        const fy = z.clientY - rect.top;
        const cx = container.scrollLeft + fx;
        const cy = container.scrollTop + fy;
        const k = clamped / oldZoom;

        const prevBehavior = container.style.scrollBehavior;
        container.style.scrollBehavior = 'auto';
        setZoomRaw(clamped, true);
        container.scrollLeft = cx * k - fx;
        if (currentSvgZoom > MIN_SVG_ZOOM + 0.001) {
            container.scrollTop = Math.max(0, cy * k - fy);
        }
        container.style.scrollBehavior = prevBehavior;
    };

    const zoomAtClientPoint = (newZoom, clientX, clientY) => {
        _pendingZoom = { zoom: newZoom, clientX, clientY };
        if (!_zoomRaf) _zoomRaf = requestAnimationFrame(applyPendingZoom);
    };

    // ==================== عجلة الماوس / التاتش باد ====================
    container.addEventListener('wheel', (e) => {
        let dy = e.deltaY, dx = e.deltaX;
        if (e.deltaMode === 1) { dy *= 16; dx *= 16; }
        else if (e.deltaMode === 2) { dy *= 100; dx *= 100; }

        if (e.ctrlKey) {
            e.preventDefault();
            zoomAtClientPoint(currentSvgZoom - dy * 0.0012, e.clientX, e.clientY);
            return;
        }

        const zoomed = currentSvgZoom > MIN_SVG_ZOOM + 0.001;
        if (zoomed) {
            if (Math.abs(dy) > Math.abs(dx)) {
                e.preventDefault();
                scrollInstant(container.scrollLeft, container.scrollTop + dy);
            }
        } else {
            if (Math.abs(dy) > Math.abs(dx)) {
                e.preventDefault();
                container.scrollLeft += dy;
            }
        }
    }, { passive: false });

    // ==================== اللمس: Pinch بإصبعين فقط — السكرول native ====================
    let pinch = null;

    const getTouchDist = (touches) => {
        const dx = touches[0].clientX - touches[1].clientX;
        const dy = touches[0].clientY - touches[1].clientY;
        return Math.hypot(dx, dy);
    };
    const getMid = (touches) => ({
        x: (touches[0].clientX + touches[1].clientX) / 2,
        y: (touches[0].clientY + touches[1].clientY) / 2
    });

    const onPinchMove = (e) => {
        if (e.touches.length !== 2) return;
        if (!pinch) pinch = { startDist: getTouchDist(e.touches), startZoom: currentSvgZoom };
        e.preventDefault();
        if (pinch.startDist <= 0) return;
        const dist = getTouchDist(e.touches);
        const scale = dist / pinch.startDist;
        const newZoom = Math.max(MIN_SVG_ZOOM, Math.min(MAX_SVG_ZOOM, pinch.startZoom * scale));
        const mid = getMid(e.touches);
        zoomAtClientPoint(newZoom, mid.x, mid.y);
    };

    const onTouchStart = (e) => {
        if (e.touches.length === 2) {
            pinch = { startDist: getTouchDist(e.touches), startZoom: currentSvgZoom };
            container.addEventListener('touchmove', onPinchMove, { passive: false });
        }
    };
    const onTouchEnd = (e) => {
        if (!e.touches || e.touches.length < 2) {
            pinch = null;
            container.removeEventListener('touchmove', onPinchMove);
        }
    };

    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchEnd, { passive: true });

    // ============ DRAG-TO-PAN (ماوس) + EDGE AUTO-SCROLL ============
    const INTERACTIVE_SEL = '.m, .list-item, .wood-folder-group, .wood-file-group, ' +
        '#fixed-controls-layer, #js-toggle-container, .scroll-handle, ' +
        '.drag-overlay, .api-error-group, .no-results-group, #wood-html-layer .wood-card';

    let dragging = false;
    let lastX = 0, lastY = 0;
    let edgeRaf = null;
    const EDGE = 55;
    const EDGE_MAX_STEP = 18;

    const edgeLoop = () => {
        if (!dragging) { edgeRaf = null; return; }
        const rect = container.getBoundingClientRect();
        let sx = 0, sy = 0;

        if (lastX < rect.left + EDGE) sx = ((rect.left + EDGE - lastX) / EDGE) * EDGE_MAX_STEP;
        else if (lastX > rect.right - EDGE) sx = -(((lastX - (rect.right - EDGE)) / EDGE) * EDGE_MAX_STEP);

        const canScrollY = container.style.overflowY !== 'hidden' && container.scrollHeight > container.clientHeight;
        if (canScrollY) {
            if (lastY < rect.top + EDGE) sy = ((rect.top + EDGE - lastY) / EDGE) * EDGE_MAX_STEP;
            else if (lastY > rect.bottom - EDGE) sy = -(((lastY - (rect.bottom - EDGE)) / EDGE) * EDGE_MAX_STEP);
        }

        if (sx !== 0 || sy !== 0) {
            scrollInstant(container.scrollLeft + sx, canScrollY ? container.scrollTop + sy : container.scrollTop);
        }
        edgeRaf = requestAnimationFrame(edgeLoop);
    };

    container.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        if (e.target.closest && e.target.closest(INTERACTIVE_SEL)) return;

        const rect = container.getBoundingClientRect();
        const inScrollbarX = (e.clientX - rect.left) >= container.clientWidth;
        const inScrollbarY = (e.clientY - rect.top) >= container.clientHeight;
        if (inScrollbarX || inScrollbarY) return;

        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        try { container.setPointerCapture(e.pointerId); } catch (err) {}
        container.style.cursor = 'grabbing';
        container.style.userSelect = 'none';
        e.preventDefault();

        if (!edgeRaf) edgeRaf = requestAnimationFrame(edgeLoop);
    });

    container.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        scrollInstant(container.scrollLeft - dx, container.scrollTop - dy);
    });

    const endDrag = (e) => {
        if (!dragging) return;
        dragging = false;
        try { container.releasePointerCapture(e.pointerId); } catch (err) {}
        container.style.cursor = '';
        container.style.userSelect = '';
        if (edgeRaf) { cancelAnimationFrame(edgeRaf); edgeRaf = null; }
    };
    container.addEventListener('pointerup', endDrag);
    container.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', () => {
        if (currentSvgZoom > MIN_SVG_ZOOM + 0.001) {
            const baseHeight = container.clientHeight || 2454;
            svg.style.transition = 'none';
            svg.style.height = `${baseHeight * currentSvgZoom}px`;
        }
    });
}

export function resetSvgZoom() {
    currentSvgZoom = 1;
    touchHoverActive = false;
    const svg = document.getElementById('main-svg');
    const container = document.getElementById('scroll-container');
    if (svg) {
        svg.style.transition = 'none';
        svg.style.height = '';
    }
    if (container) {
        container.style.overflowY = 'hidden';
        container.style.overflowX = 'auto';
        container.scrollTop = 0;
        container.style.scrollBehavior = 'auto';
        container.style.touchAction = 'pan-x';
    }
}

// ------------------------------
// 8. قفل زوم المتصفح
// ------------------------------
const VIEWPORT_LOCKED = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
const viewportMeta = () => document.querySelector('meta[name=viewport]');

function lockBrowserViewport() {
    const vp = viewportMeta();
    if (vp && vp.content !== VIEWPORT_LOCKED) vp.content = VIEWPORT_LOCKED;
}

export function unlockBrowserZoom() { lockBrowserViewport(); }

export function resetBrowserZoom() {
    lockBrowserViewport();
    if (window.scrollX !== 0 || window.scrollY !== 0) {
        try { window.scrollTo(0, 0); } catch (e) {}
    }
}

export function resetBrowserZoomForOpen() {
    resetBrowserZoom();
    return false;
}

export function restoreZoomAfterReturn() {
    lockBrowserViewport();
    if (window.scrollX !== 0 || window.scrollY !== 0) {
        try { window.scrollTo(0, 0); } catch (e) {}
    }
}

lockBrowserViewport();
if (typeof document !== 'undefined') {
    const preventGesture = (e) => { e.preventDefault(); };
    document.addEventListener('gesturestart', preventGesture, { passive: false });
    document.addEventListener('gesturechange', preventGesture, { passive: false });
    document.addEventListener('gestureend', preventGesture, { passive: false });

    document.addEventListener('wheel', (e) => {
        if (e.ctrlKey) e.preventDefault();
    }, { passive: false });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'hidden') lockBrowserViewport();
    });
    window.addEventListener('resize', lockBrowserViewport);
    window.addEventListener('pageshow', (e) => { if (e.persisted) lockBrowserViewport(); });
}

// ------------------------------
// 9. isShown
// ------------------------------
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

    const lookup = clean.replace(/^(\.?\/)+/, '');
    const url = RAW_CONTENT_BASE + lookup.split('/').map(encodeURIComponent).join('/');
    const entry = globalFileTree.find(e => e.type === 'blob' && e.path === lookup);
    const sha = entry ? entry.sha : null;
    return sha ? `${url}?v=${sha.slice(0, 8)}` : url;
}

// ------------------------------
// 11. مسح الكاش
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

    if (!worker) {
        await hardClearCaches();
        if (registration) {
            try { await registration.unregister(); } catch (e) {}
        }
        return true;
    }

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