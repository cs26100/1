// ============================================
// utils.js - دوال مساعدة عامة (النسخة النهائية الشاملة)
// ============================================

import { translationMap, RAW_CONTENT_BASE, THUMBS_DIR, SUBJECT_FOLDERS } from './config.js';
import { thumbIndex } from './state.js';

// ------------------------------
// 1. توليد كود HEX فريد بناءً على الجهاز والوقت
// ------------------------------
export function getStaticHexId() {
    let hex = localStorage.getItem('static_hex_id');
    if (!hex) {
        const deviceInfo = [
            Date.now().toString(),                   // التاريخ والوقت
            navigator.userAgent,                     // المتصفح ونظام التشغيل
            screen.width + 'x' + screen.height,      // دقة الشاشة
            window.devicePixelRatio,                 // كثافة البكسل
            navigator.language,                      // اللغة
            Math.random().toString(36).substring(2, 8) // عامل عشوائي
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

// الـ RegExp بتتبني مرة واحدة هنا (كانت بتتبني — مع الـ escape بتاعها — في كل استدعاء، وautoTranslate
// بتتنادى لكل ملف × كل مجلد × كل حرف بحث). replace مع regex عليه g بيصفّر lastIndex لوحده فالمشاركة آمنة.
const translationRules = Object.entries(translationMap).map(([en, ar]) => {
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // المفاتيح القصيرة (IS / bio) لازم تكون كلمة كاملة، وإلا بتتطابق جوّه أي كلمة فيها "is"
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

    if (translateCache.size > 20000) translateCache.clear();   // حد أمان بس — الأسماء محدودة بعدد ملفات الريبو
    translateCache.set(filename, arabic);
    return arabic;
}

// تهريب نص قبل ما يدخل innerHTML (أسماء من مستخدمين / بيانات خارجية)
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

// تفعيل الزوم بعجلة الماوس (بكرة الماوس)
export function setupMouseWheelZoom() {
    const container = document.getElementById('scroll-container');
    const svg = document.getElementById('main-svg');
    if (!container || !svg) return;

    container.addEventListener('wheel', (e) => {
        e.preventDefault(); 
        
        const delta = e.deltaY > 0 ? -0.1 : 0.1;
        currentSvgZoom = Math.max(0.5, Math.min(4, currentSvgZoom + delta));

        const baseHeight = 2454;
        svg.style.height = `${baseHeight * currentSvgZoom}px`;
        svg.style.transition = 'height 0.1s ease-out';
    }, { passive: false });
}

// تصفير الزوم فقط (بدون التأثير على شريط التنقل أو مكان التمرير)
export function resetSvgZoom() {
    currentSvgZoom = 1;
    const svg = document.getElementById('main-svg');
    
    if (svg) {
        svg.style.transition = 'none';
        svg.style.height = ''; 
        // ✅ تم إزالة أمر إرجاع شريط التنقل (scrollLeft = 0) ليبقى المستخدم في مكانه
    }
}

// ---------- تصفير الزوم بالأصابع ----------
// الـ viewport العادي (الزوم شغال لحد 5x) — لازم يطابق الـ meta اللي في index.html
const VIEWPORT_ZOOMABLE = 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=5.0, user-scalable=yes';
// نفس الزوم بحد أقصى مختلف بـ 0.01: بيجبر المتصفح يحدّث حدود الزوم من غير أي قفل (علاج بعد الرجوع للتطبيق)
const VIEWPORT_NUDGE = 'width=device-width, initial-scale=1.0, minimum-scale=1.0, maximum-scale=5.01, user-scalable=yes';
const VIEWPORT_LOCKED = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no';
const LOCK_MIN_MS = 60;            // قفل أحدث من كده بيخلّص بتاعه لوحده، والعلاج التلقائي ما يلمسوش
const ZOOMED_MIN_SCALE = 1.01;     // أكبر من كده = الصفحة مزوّمة بالأصابع فعلًا
const RETURN_DEBOUNCE_MS = 250;    // أكتر من حدث رجوع في نفس اللحظة (visibilitychange + focus + ...) = علاج واحد

let zoomLockedAt = 0;
let zoomUnlockTimer = null;
let zoomNudgeTimer = null;
let lastReturnAt = -Infinity;

const viewportMeta = () => document.querySelector('meta[name=viewport]');

// فك القفل: الزوم بالأصابع شغال تاني
export function unlockBrowserZoom() {
    clearTimeout(zoomUnlockTimer);
    clearTimeout(zoomNudgeTimer);
    zoomUnlockTimer = zoomNudgeTimer = null;
    const viewport = viewportMeta();
    if (viewport && viewport.content !== VIEWPORT_ZOOMABLE) viewport.content = VIEWPORT_ZOOMABLE;
}

// الصفحة مزوّمة بالأصابع دلوقتي؟ (لو المتصفح مش بيدعم visualViewport نعتبرها مزوّمة)
export function isPageZoomed() {
    const vv = window.visualViewport;
    return !vv || typeof vv.scale !== 'number' || vv.scale > ZOOMED_MIN_SCALE;
}

// تصفير زوم المتصفح (للموبايل - Pinch Zoom): قفل لحظي (الزوم بيرجع 1x) ثم فك
export function resetBrowserZoom() {
    const viewport = viewportMeta();
    if (!viewport) return;
    clearTimeout(zoomNudgeTimer);
    viewport.content = VIEWPORT_LOCKED;
    zoomLockedAt = performance.now();

    // الفك بعد فريم واحد. ومعاه مؤقّت احتياطي: requestAnimationFrame بيقف لو الصفحة اتخفت قبل الفريم
    clearTimeout(zoomUnlockTimer);
    requestAnimationFrame(unlockBrowserZoom);
    zoomUnlockTimer = setTimeout(unlockBrowserZoom, 120);
}

// بيستنى عدد فريمات (أو المدة القصوى لو الفريمات واقفة)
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

// تصفير الزوم لحظة فتح ملف في برنامج تاني (التطبيق). الصفحة لسه ظاهرة: بنقفل الـ viewport فريمين (التصفير بيوصل للشاشة
// فعلًا) وبعدين نفكّه وبنستنى لحد ما يستقر، وبعد كده بس الملف يتفتح والصفحة تتخفى. قفل الـ viewport وهي بتتخفى هو اللي
// كان بيسيب الزوم معطّل. لو الصفحة مش مزوّمة أصلًا مفيش قفل ولا تأخير.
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
            if (!isPageZoomed()) break;      // اتصفّرت. لو لأ نحاول مرة كمان
        }
    } finally {
        unlockBrowserZoom();                 // مهما حصل: الزوم يرجع شغال قبل ما نكمّل
    }
    return true;
}

// قفل فضل لأي سبب (الفك ضاع) ← نفكّه. القفل الطازة بنسيبه لحد ما يخلّص بتاعه
function unlockIfStuck() {
    const viewport = viewportMeta();
    if (!viewport || viewport.content !== VIEWPORT_LOCKED) return;
    if (performance.now() - zoomLockedAt < LOCK_MIN_MS) return;
    unlockBrowserZoom();
}

// تحديث حدود الزوم من غير قفل (الحد الأقصى 5.01 لفريم ثم 5.0)
function nudgeZoomLimits() {
    const viewport = viewportMeta();
    if (!viewport || viewport.content === VIEWPORT_LOCKED) return;
    clearTimeout(zoomNudgeTimer);
    viewport.content = VIEWPORT_NUDGE;
    zoomNudgeTimer = setTimeout(unlockBrowserZoom, 100);
}

// المستخدم رجع للتطبيق/الصفحة (من عارض PDF مثلًا): بنتأكد إن الزوم شغال. من غير أي قفل ومن غير ما نصفّر حاجة.
// بيتنادى من أحداث الصفحة (visibilitychange / focus / resume) ومن حدث Capacitor (appStateChange)
export function restoreZoomAfterReturn() {
    const now = performance.now();
    if (now - lastReturnAt < RETURN_DEBOUNCE_MS) return;
    lastReturnAt = now;
    unlockIfStuck();
    nudgeZoomLimits();
    setTimeout(nudgeZoomLimits, 700);        // مرة كمان بعد ما الشاشة تستقر
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') restoreZoomAfterReturn();
});
document.addEventListener('resume', restoreZoomAfterReturn);          // Capacitor
window.addEventListener('focus', restoreZoomAfterReturn);
window.addEventListener('pageshow', (e) => { if (e.persisted) restoreZoomAfterReturn(); });
window.addEventListener('touchstart', unlockIfStuck, { capture: true, passive: true });

// العنصر معروض فعلًا؟ (بيقرا الـ CSS الفعلي مش الـ style المباشر بس)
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

// رابط الملف على raw.githubusercontent: بيشيل "./" ويرمّز كل جزء من المسار
// (مسافة / # / % / ? في اسم الملف كانت بتكسر الرابط في المعاينة وفتح Drive)
export function rawFileUrl(path) {
    const clean = String(path || '').trim();
    if (/^https?:\/\//i.test(clean)) return clean;
    return RAW_CONTENT_BASE + clean.replace(/^(\.?\/)+/, '').split('/').map(encodeURIComponent).join('/');
}

// ------------------------------
// 11. مسح الكاش — من خلال الـ Service Worker فقط
// ------------------------------
export async function clearAppCaches(timeoutMs = 3000) {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.getRegistration();
    const worker = registration && (registration.active || registration.waiting || registration.installing);
    if (!worker) return false; 

    return new Promise(resolve => {
        const finish = (ok) => {
            clearTimeout(timer);
            navigator.serviceWorker.removeEventListener('message', onMessage);
            resolve(ok);
        };
        const onMessage = (event) => {
            if (event.data && event.data.type === 'CACHE_CLEARED') finish(true);
        };
        const timer = setTimeout(() => finish(false), timeoutMs);
        navigator.serviceWorker.addEventListener('message', onMessage);
        worker.postMessage({ action: 'clearCache' });
    });
}