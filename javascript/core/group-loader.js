// ============================================
// group-loader.js
// ============================================
import { TREE_API_URL, NAV_STATE } from './config.js';
import { resetNavigationTo, goToWood } from './navigation.js';
import { setCurrentGroup, setGlobalFileTree, globalFileTree } from './state.js';

import { generateGroupSVG } from './svg-generator.js';
import { GROUP_DATA } from '../groups-data.js';

let imageUrlsToLoad = [];
let loadingProgress = { totalSteps: 0, completedSteps: 0, currentPercentage: 0 };

const TREE_TIMEOUT_MS = 8000;
const TREE_CACHE_KEY = 'cs26_tree_cache';
const TREE_ETAG_KEY = 'cs26_tree_etag';
const TREE_BACKOFF_KEY = 'cs26_api_backoff_until';
const LOCAL_FILES_KEY = 'cs26_local_files';
const TREE_REFRESH_DEBOUNCE_MS = 3000;
const TREE_MAX_AGE_MS = 5 * 60 * 1000;   // 5 دقائق قبل ما نعتبر الكاش "قديم"

let treePromise = null;
let lastRefreshRequest = 0;
let bootMode = 'normal';
let loadSessionId = 0;
let lastUserInteractionAt = Date.now();
let apiBackoffUntil = (() => {
    try { return parseInt(localStorage.getItem(TREE_BACKOFF_KEY) || '0', 10) || 0; }
    catch (e) { return 0; }
})();

if (typeof document !== 'undefined') {
    document.addEventListener('click', () => { lastUserInteractionAt = Date.now(); }, { capture: true, passive: true });
    document.addEventListener('touchstart', () => { lastUserInteractionAt = Date.now(); }, { capture: true, passive: true });
}

// ---------- الكاش ----------
function getCachedTreeWithAge() {
    try {
        const raw = localStorage.getItem(TREE_CACHE_KEY);
        if (!raw) return { data: null, ageMs: Infinity };
        const { data, time } = JSON.parse(raw);
        if (Array.isArray(data) && data.length > 0) {
            return { data, ageMs: Date.now() - (time || 0) };
        }
    } catch (e) { }
    return { data: null, ageMs: Infinity };
}

function getCachedTree() { return getCachedTreeWithAge().data; }

function saveTreeToCache(tree) {
    try { localStorage.setItem(TREE_CACHE_KEY, JSON.stringify({ data: tree, time: Date.now() })); } catch (e) { }
}

function isSameTree(a, b) {
    if (!a || !b) return false;
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
        if (a[i].path !== b[i].path || a[i].sha !== b[i].sha) return false;
    }
    return true;
}

function buildTreeFromLocalFiles() {
    try {
        const raw = localStorage.getItem(LOCAL_FILES_KEY);
        if (!raw) return [];
        const index = JSON.parse(raw);
        if (!index || typeof index !== 'object') return [];
        return Object.entries(index)
            .filter(([path]) => path)
            .map(([path, sha]) => ({ path, type: 'blob', sha: sha || 'unknown' }));
    } catch (e) { return []; }
}

// ---------- الجلب ----------
export function fetchGlobalTree({ force = false } = {}) {
    if (globalFileTree.length > 0 && !force) return Promise.resolve({ ok: true, changed: false });

    if (!force) {
        const { data: cached, ageMs } = getCachedTreeWithAge();
        if (cached) {
            if (globalFileTree.length === 0) {
                setGlobalFileTree(cached);
                console.log("⚡ شجرة الملفات من الكاش المحلي");
            }
            // Background refresh فقط لو الكاش قديم + احترام throttle
            const now = Date.now();
            if (ageMs > TREE_MAX_AGE_MS && now - lastRefreshRequest > TREE_REFRESH_DEBOUNCE_MS) {
                lastRefreshRequest = now;
                loadGlobalTree().catch(() => {});
            }
            return Promise.resolve({ ok: true, changed: false });
        }
    }

    if (!treePromise) {
        treePromise = loadGlobalTree().finally(() => { treePromise = null; });
    }

    return treePromise.then(result => {
        if (globalFileTree.length === 0 && (!result || !result.ok)) {
            const localTree = buildTreeFromLocalFiles();
            if (localTree.length > 0) {
                setGlobalFileTree(localTree);
                console.log(`📁 عرض ${localTree.length} ملف من الجهاز (بدون نت)`);
            }
        }
        return result || { ok: false, changed: false };
    });
}

// ريفريش يدوي — بيتجاوز الـ backoff والكاش
export function refreshGlobalTree() {
    treePromise = null;
    setGlobalFileTree([]);
    apiBackoffUntil = 0;
    try {
        localStorage.removeItem(TREE_CACHE_KEY);
        localStorage.removeItem(TREE_ETAG_KEY);
        localStorage.removeItem(TREE_BACKOFF_KEY);
    } catch (e) { }
    return loadGlobalTree();
}

async function loadGlobalTree() {
    // offline — نستخدم الكاش
    if (typeof navigator !== 'undefined' && !navigator.onLine && globalFileTree.length > 0) {
        return { ok: true, changed: false, offline: true };
    }

    // rate limit backoff (silent)
    if (Date.now() < apiBackoffUntil) {
        return { ok: false, changed: false, backoff: true };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TREE_TIMEOUT_MS);

    try {
        const headers = {};
        let cachedEtag = null;
        try { cachedEtag = localStorage.getItem(TREE_ETAG_KEY); } catch (e) {}
        if (cachedEtag) headers['If-None-Match'] = cachedEtag;

        const response = await fetch(TREE_API_URL, {
            signal: controller.signal,
            cache: 'no-store',
            headers
        });

        // مراقبة rate limit
        try {
            const remaining = parseInt(response.headers.get('X-RateLimit-Remaining') || '100', 10);
            if (remaining < 5) {
                const resetAt = parseInt(response.headers.get('X-RateLimit-Reset') || '0', 10) * 1000;
                apiBackoffUntil = Math.min(resetAt || (Date.now() + 3600000), Date.now() + 3600000);
                try { localStorage.setItem(TREE_BACKOFF_KEY, String(apiBackoffUntil)); } catch (e) {}
                console.warn(`⚠️ GitHub rate limit قريب — backoff حتى ${new Date(apiBackoffUntil).toLocaleTimeString()}`);
            }
        } catch (e) {}

        // 304 = لم يتغير
        if (response.status === 304) {
            console.log('✅ شجرة الملفات لم تتغير (304)');
            return { ok: true, changed: false };
        }

        if (!response.ok) throw new Error(`API status ${response.status}`);

        // حفظ ETag
        try {
            const etag = response.headers.get('ETag');
            if (etag) localStorage.setItem(TREE_ETAG_KEY, etag);
        } catch (e) {}

        const data = await response.json();
        if (data.tree && data.tree.length > 0) {
            const changed = !isSameTree(globalFileTree, data.tree);
            setGlobalFileTree(data.tree);
            saveTreeToCache(data.tree);
            console.log(`✅ شجرة الملفات من GitHub${changed ? ' (تغيّرت)' : ' (نفسها)'}`);
            return { ok: true, changed };
        }
        return { ok: false, changed: false };
    } catch (err) {
        console.warn("⚠️ فشل جلب الشجرة (هيتم الاعتماد على الكاش):", err.message);
        return { ok: false, changed: false };
    } finally {
        clearTimeout(timer);
    }
}

// ---------- اختيار المجموعة ----------
export function saveSelectedGroup(group) { setCurrentGroup(group); }

export function loadSelectedGroup() {
    const saved = localStorage.getItem('selectedGroup');
    if (saved) { setCurrentGroup(saved); return true; }
    return false;
}

// ---------- شاشة التحميل ----------
export function showLoadingScreen(groupLetter) {
    const loadingOverlay = document.getElementById('loading-overlay');
    if (!loadingOverlay) return;

    const splashImage = document.getElementById('splash-image');
    if (splashImage) {
        splashImage.style.display = 'none';
        let textElement = document.getElementById('group-text-display');
        if (!textElement) {
            textElement = document.createElement('div');
            textElement.id = 'group-text-display';
            textElement.style.cssText = `font-size: 120px; font-weight: bold; color: #ffca28; text-shadow: 0 0 30px rgba(255,202,40,0.8), 0 0 60px rgba(255,202,40,0.5); font-family: 'Arial Black', sans-serif; letter-spacing: 15px; animation: pulse 2s ease-in-out infinite; text-align: center; margin: 20px 0;`;
            splashImage.parentNode.insertBefore(textElement, splashImage);
        }
        textElement.textContent = `Group ${groupLetter}`;
        textElement.style.display = 'block';
    }

    loadingProgress = { totalSteps: 0, completedSteps: 0, currentPercentage: 0 };
    document.querySelectorAll('.light-bulb').forEach(bulb => bulb.classList.remove('on'));
    loadingOverlay.classList.add('active');

    import('../ui/wood-interface.js').then(({ updateWelcomeMessages }) => updateWelcomeMessages());
}

export function hideLoadingScreen() {
    const loadingOverlay = document.getElementById('loading-overlay');
    if (!loadingOverlay) return;
    loadingOverlay.classList.remove('active');
    const splashImage = document.getElementById('splash-image');
    if (splashImage) splashImage.style.display = '';
    const textElement = document.getElementById('group-text-display');
    if (textElement) textElement.style.display = 'none';
}

export function updateLoadProgress() {
    if (loadingProgress.totalSteps === 0) return;
    const progress = (loadingProgress.completedSteps / loadingProgress.totalSteps) * 100;
    loadingProgress.currentPercentage = Math.min(100, Math.round(progress));
    const percentage = loadingProgress.currentPercentage;
    if (percentage >= 20) document.getElementById('bulb-4')?.classList.add('on');
    if (percentage >= 40) document.getElementById('bulb-3')?.classList.add('on');
    if (percentage >= 60) document.getElementById('bulb-2')?.classList.add('on');
    if (percentage >= 80) document.getElementById('bulb-1')?.classList.add('on');
}

// ---------- توليد SVG ----------
export async function loadGroupSVG(groupLetter) {
    const groupContainer = document.getElementById('group-specific-content');
    if (!groupContainer) return;
    groupContainer.innerHTML = '';

    const group = GROUP_DATA[groupLetter];
    if (!group || !group.template) {
        groupContainer.innerHTML = `
            <g transform="translate(0,0)">
                <rect x="0" y="0" width="1024" height="2454" fill="#111"/>
                <text x="512" y="800" text-anchor="middle" fill="#ffcc00" font-size="80" font-weight="bold" font-family="Arial">Group ${groupLetter}</text>
                <text x="512" y="950" text-anchor="middle" fill="#888" font-size="50" font-family="Arial">قريباً...</text>
            </g>`;
        loadingProgress.totalSteps = 1; loadingProgress.completedSteps = 1;
        updateLoadProgress();
        return;
    }

    try {
        groupContainer.innerHTML = generateGroupSVG(groupLetter, group);

        const injectedImages = groupContainer.querySelectorAll('image[data-src]');
        imageUrlsToLoad = ['image/wood.webp'];
        injectedImages.forEach(img => {
            const src = img.getAttribute('data-src');
            if (src && !imageUrlsToLoad.includes(src)) imageUrlsToLoad.push(src);
        });

        loadingProgress.totalSteps = 1 + imageUrlsToLoad.length;
        loadingProgress.completedSteps = 1;
        updateLoadProgress();
    } catch (err) {
        console.error(`❌ خطأ في loadGroupSVG:`, err);
        loadingProgress.totalSteps = 1; loadingProgress.completedSteps = 1;
        updateLoadProgress();
    }
}

// ---------- التحميل العادي ----------
export async function initializeGroup(groupLetter) {
    bootMode = 'normal';
    saveSelectedGroup(groupLetter);

    const toggleContainer = document.getElementById('js-toggle-container');
    const scrollContainer = document.getElementById('scroll-container');
    const groupSelectionScreen = document.getElementById('group-selection-screen');

    if (toggleContainer) { toggleContainer.classList.remove('fully-hidden'); toggleContainer.style.display = 'flex'; }
    if (scrollContainer) scrollContainer.style.display = 'block';
    if (groupSelectionScreen) { groupSelectionScreen.classList.add('hidden'); groupSelectionScreen.style.display = 'none'; }

    resetNavigationTo(NAV_STATE.WOOD_VIEW, { group: groupLetter });
    showLoadingScreen(groupLetter);

    await fetchGlobalTree();
    await loadGroupSVG(groupLetter);
    updateDynamicSizes();
    await loadImages();
}

// ---------- التحميل السريع ----------
export async function initializeGroupFast(groupLetter) {
    const cachedTree = getCachedTree();
    const localFiles = buildTreeFromLocalFiles();

    if (!cachedTree && localFiles.length === 0) {
        console.log('🐢 مفيش كاش — التحميل العادي');
        return false;
    }

    console.log('⚡ فتح سريع للمجموعة:', groupLetter);
    bootMode = 'fast';
    saveSelectedGroup(groupLetter);

    const toggleContainer = document.getElementById('js-toggle-container');
    const scrollContainer = document.getElementById('scroll-container');
    const groupSelectionScreen = document.getElementById('group-selection-screen');
    const mainSvg = document.getElementById('main-svg');

    if (toggleContainer) { toggleContainer.classList.remove('fully-hidden'); toggleContainer.style.display = 'flex'; }
    if (scrollContainer) scrollContainer.style.display = 'block';
    if (groupSelectionScreen) { groupSelectionScreen.classList.add('hidden'); groupSelectionScreen.style.display = 'none'; }

    resetNavigationTo(NAV_STATE.WOOD_VIEW, { group: groupLetter });

    if (cachedTree) {
        setGlobalFileTree(cachedTree);
    } else if (localFiles.length > 0) {
        setGlobalFileTree(localFiles);
        console.log(`📁 الشجرة من الملفات المحلية (${localFiles.length} ملف)`);
    }

    await loadGroupSVG(groupLetter);
    updateDynamicSizes();

    try {
        const { scan } = await import('../features/svg-processor.js');
        scan();
    } catch (e) {
        console.warn('⚠️ scan فشل:', e.message);
    }

    if (mainSvg) {
        mainSvg.style.opacity = '1';
        mainSvg.style.visibility = 'visible';
        mainSvg.classList.add('loaded');
    }
    goToWood();

    try {
        const { updateWoodInterface } = await import('../ui/wood-interface.js');
        updateWoodInterface().catch(() => {});
    } catch (e) {}

    loadImages().catch(() => {});
    scheduleBackgroundSync(groupLetter);

    return true;
}

// ---------- المزامنة الصامتة ----------
function scheduleBackgroundSync(groupLetter) {
    const run = async () => {
        try {
            const result = await fetchGlobalTree({ force: true });

            if (result && result.ok) {
                // ✅ مسح الملفات القديمة من الجهاز (لو التطبيق APK)
                import('../features/sync-local.js').then(({ isNativeApp, pruneUnusedFiles }) => {
                    if (isNativeApp()) {
                        pruneUnusedFiles().catch(() => {});
                    }
                });
            }

            if (result && result.changed) {
                const idleMs = Date.now() - lastUserInteractionAt;
                if (idleMs > 3000) {
                    try {
                        const { updateWoodInterface } = await import('../ui/wood-interface.js');
                        updateWoodInterface().catch(() => {});
                    } catch (e) {}
                } else {
                    console.log('⏸️ الشجرة اتغيرت بس المستخدم بيتفاعل — إعادة الرسم في التشغيلة الجاية');
                }
            }

            try {
                const reg = await navigator.serviceWorker?.getRegistration();
                reg?.update();
            } catch (e) {}

            try {
                const mod = await import('./update-checker.js');
                if (mod && typeof mod.initUpdateButtons === 'function') {
                    mod.initUpdateButtons().catch(() => {});
                }
            } catch (e) {}
        } catch (e) {
            console.warn('⚠️ المزامنة الخلفية فشلت (silent):', e.message);
        }
    };

    setTimeout(async () => {
        if (document.hidden) {
            const onVisible = () => {
                if (!document.hidden) {
                    document.removeEventListener('visibilitychange', onVisible);
                    run().catch(() => {});
                }
            };
            document.addEventListener('visibilitychange', onVisible);
            return;
        }
        await run();
    }, 1000);
}
// ---------- تحميل الصور ----------
function showMissingImageNotice(imageEl, triedPaths) {
    const parent = imageEl.parentNode;
    if (!parent || parent.querySelector('.map-image-missing')) return;

    const NS = 'http://www.w3.org/2000/svg';
    const w = parseFloat(imageEl.getAttribute('width')) || 1024;
    const h = parseFloat(imageEl.getAttribute('height')) || 2454;

    const t = document.createElementNS(NS, 'text');
    t.setAttribute('class', 'map-image-missing');
    t.setAttribute('x', w / 2); t.setAttribute('y', h / 2 - 40); t.setAttribute('text-anchor', 'middle');
    t.setAttribute('fill', '#ff5252'); t.style.fontSize = '46px'; t.style.fontWeight = 'bold'; t.style.pointerEvents = 'none';

    const head = document.createElementNS(NS, 'tspan');
    head.setAttribute('x', w / 2); head.textContent = '⚠️ تعذر تحميل صورة الخريطة';
    t.appendChild(head);

    triedPaths.forEach(p => {
        const line = document.createElementNS(NS, 'tspan');
        line.setAttribute('x', w / 2); line.setAttribute('dy', '58'); line.setAttribute('direction', 'ltr'); line.textContent = p;
        t.appendChild(line);
    });
    imageEl.insertAdjacentElement('afterend', t);
}

export async function loadImages() {
    const sessionId = ++loadSessionId;
    const localBootMode = bootMode;

    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

    if (imageUrlsToLoad.length === 0) {
        if (localBootMode !== 'fast' && sessionId === loadSessionId) finishLoading();
        return;
    }

    const svgImages = [...mainSvg.querySelectorAll('image[data-src]')];
    if (svgImages.length === 0) {
        if (localBootMode !== 'fast' && sessionId === loadSessionId) finishLoading();
        return;
    }

    let loadedCount = 0;
    const total = svgImages.length;

    svgImages.forEach(si => {
        const url = si.getAttribute('data-src');
        const img = new Image();

        img.onload = () => {
            if (sessionId !== loadSessionId) return;
            si.setAttribute('href', img.src);
            si.removeAttribute('data-src');
            loadedCount++;
            loadingProgress.completedSteps++;
            updateLoadProgress();
            if (loadedCount === total && localBootMode !== 'fast') finishLoading();
        };

        img.onerror = () => {
            if (sessionId !== loadSessionId) return;
            si.style.display = 'none';
            si.removeAttribute('data-src');
            if (si.closest('#group-specific-content')) showMissingImageNotice(si, [url]);
            loadedCount++;
            loadingProgress.completedSteps++;
            updateLoadProgress();
            if (loadedCount === total && localBootMode !== 'fast') finishLoading();
        };

        img.src = url;
    });
}

async function finishLoading() {
    if (bootMode === 'fast') {
        loadingProgress.completedSteps = loadingProgress.totalSteps;
        loadingProgress.currentPercentage = 100;
        updateLoadProgress();
        return;
    }

    loadingProgress.completedSteps = loadingProgress.totalSteps;
    loadingProgress.currentPercentage = 100;
    updateLoadProgress();

    const { scan } = await import('../features/svg-processor.js');
    const { updateWoodInterface } = await import('../ui/wood-interface.js');

    await fetchGlobalTree();
    updateDynamicSizes();
    scan();
    updateWoodInterface();
    goToWood();

    const mainSvg = document.getElementById('main-svg');
    if (mainSvg) {
        mainSvg.style.opacity = '1';
        mainSvg.style.visibility = 'visible';
        mainSvg.classList.add('loaded');
    }
    hideLoadingScreen();
}

// ---------- ضبط أبعاد SVG ----------
export function updateDynamicSizes() {
    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

    const allImages = mainSvg.querySelectorAll('image[width][height]');
    if (allImages.length === 0) return;

    let maxX = 0, maxY = 0;
    allImages.forEach(img => {
        let tx = 0, ty = 0;
        let el = img.parentElement;
        while (el && el !== mainSvg) {
            const t = el.getAttribute && el.getAttribute('transform');
            if (t) {
                const m = t.match(/translate\s*\(\s*([\d.eE+-]+)(?:[ ,]+([\d.eE+-]+))?\s*\)/);
                if (m) { tx += parseFloat(m[1]) || 0; ty += parseFloat(m[2]) || 0; }
            }
            el = el.parentElement;
        }
        const w = parseFloat(img.getAttribute('width')) || 0;
        const h = parseFloat(img.getAttribute('height')) || 0;
        const x = parseFloat(img.getAttribute('x')) || 0;
        const y = parseFloat(img.getAttribute('y')) || 0;
        const right = tx + x + w;
        const bottom = ty + y + h;
        if (right > maxX) maxX = right;
        if (bottom > maxY) maxY = bottom;
    });
    mainSvg.setAttribute('viewBox', `0 0 ${maxX} ${maxY}`);
}