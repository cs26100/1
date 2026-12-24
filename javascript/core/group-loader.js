// ============================================
// group-loader.js
// ============================================
import { TREE_API_URL, NAV_STATE } from './config.js';
import { resetNavigationTo, goToWood } from './navigation.js';
import { setCurrentGroup, setGlobalFileTree, globalFileTree } from './state.js';
import { setSvgHref } from './compat.js';
import { getCumulativeTranslate } from './utils.js';

import { generateGroupSVG } from './svg-generator.js';
import { GROUP_DATA } from '../groups-data.js';

let imageUrlsToLoad = [];
let loadingProgress = { totalSteps: 0, completedSteps: 0, currentPercentage: 0 };

const TREE_TIMEOUT_MS = 8000;
const TREE_CACHE_KEY = 'cs26_tree_cache';
const LOCAL_FILES_KEY = 'cs26_local_files';
const TREE_REFRESH_DEBOUNCE_MS = 3000;

const SYNC_LAST_KEY = 'cs26_last_bg_sync';
const SYNC_MIN_INTERVAL_MS = 60 * 60 * 1000;

let treePromise = null;
let lastRefreshRequest = 0;
let bootMode = 'normal';
let loadSessionId = 0;
let lastUserInteractionAt = Date.now();

let _treeFromLocalOnly = false;

// ── lazy loading للخرائط ──────────────────────────
let _mapImages = [];
let _lazyWired = false;
let _nearBuffer = 1200;
let _loadingHidden = false;
let _maybeFinishTimer = null;

if (typeof document !== 'undefined') {
    document.addEventListener('click', () => { lastUserInteractionAt = Date.now(); }, { capture: true, passive: true });
    document.addEventListener('touchstart', () => { lastUserInteractionAt = Date.now(); }, { capture: true, passive: true });
}

function getCachedTree() {
    try {
        const raw = localStorage.getItem(TREE_CACHE_KEY);
        if (!raw) return null;
        const { data } = JSON.parse(raw);
        if (Array.isArray(data) && data.length > 0) return data;
    } catch (e) { }
    return null;
}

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

export function fetchGlobalTree({ force = false } = {}) {
    if (_treeFromLocalOnly) force = true;

    if (globalFileTree.length > 0 && !force) return Promise.resolve({ ok: true, changed: false });

    if (!force) {
        const cached = getCachedTree();
        if (cached) {
            if (globalFileTree.length === 0) {
                setGlobalFileTree(cached);
                console.log("⚡ شجرة الملفات من الكاش المحلي");
            }
            const now = Date.now();
            if (now - lastRefreshRequest > TREE_REFRESH_DEBOUNCE_MS) {
                lastRefreshRequest = now;
                loadGlobalTree().catch(() => {});
            }
            return Promise.resolve({ ok: true, changed: false });
        }
    }

    if (!treePromise) {
        treePromise = loadGlobalTree().then(
            function (r) { treePromise = null; return r; },
            function (err) { treePromise = null; throw err; }
        );
    }

    return treePromise.then(result => {
        if (globalFileTree.length === 0 && (!result || !result.ok)) {
            const localTree = buildTreeFromLocalFiles();
            if (localTree.length > 0) {
                setGlobalFileTree(localTree);
                _treeFromLocalOnly = true;
                console.log(`📁 عرض ${localTree.length} ملف من الجهاز (بدون نت)`);
            }
        }
        return result || { ok: false, changed: false };
    });
}

export function refreshGlobalTree() {
    _treeFromLocalOnly = false;
    treePromise = null;
    setGlobalFileTree([]);
    try { localStorage.removeItem(TREE_CACHE_KEY); } catch (e) { }
    return loadGlobalTree();
}

async function loadGlobalTree() {
    if (typeof navigator !== 'undefined' && !navigator.onLine && globalFileTree.length > 0) {
        return { ok: true, changed: false, offline: true };
    }

    let controller = null;
    let timer = null;
    try {
        if (typeof AbortController !== 'undefined') {
            controller = new AbortController();
            timer = setTimeout(() => { try { controller.abort(); } catch (e) {} }, TREE_TIMEOUT_MS);
        }
    } catch (e) { controller = null; }

    try {
        const opts = { cache: 'no-store' };
        if (controller) opts.signal = controller.signal;
        const response = await fetch(TREE_API_URL, opts);
        if (!response.ok) throw new Error(`API status ${response.status}`);

        const data = await response.json();
        if (data.tree && data.tree.length > 0) {
            const changed = !isSameTree(globalFileTree, data.tree);
            setGlobalFileTree(data.tree);
            saveTreeToCache(data.tree);
            _treeFromLocalOnly = false;
            console.log(`✅ شجرة الملفات من GitHub${changed ? ' (تغيّرت)' : ' (نفسها)'}`);
            return { ok: true, changed };
        }
        return { ok: false, changed: false };
    } catch (err) {
        console.warn("⚠️ فشل جلب الشجرة (هيتم الاعتماد على الكاش):", err.message);
        return { ok: false, changed: false };
    } finally {
        if (timer) clearTimeout(timer);
    }
}

export function saveSelectedGroup(group) { setCurrentGroup(group); }

export function loadSelectedGroup() {
    const saved = localStorage.getItem('selectedGroup');
    if (saved) { setCurrentGroup(saved); return true; }
    return false;
}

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

function _bulbOn(id) {
    const b = document.getElementById(id);
    if (b) b.classList.add('on');
}

export function updateLoadProgress() {
    if (loadingProgress.totalSteps === 0) return;
    const progress = (loadingProgress.completedSteps / loadingProgress.totalSteps) * 100;
    loadingProgress.currentPercentage = Math.min(100, Math.round(progress));
    const percentage = loadingProgress.currentPercentage;
    if (percentage >= 20) _bulbOn('bulb-4');
    if (percentage >= 40) _bulbOn('bulb-3');
    if (percentage >= 60) _bulbOn('bulb-2');
    if (percentage >= 80) _bulbOn('bulb-1');
}

export async function loadGroupSVG(groupLetter) {
    const groupContainer = document.getElementById('group-specific-content');
    if (!groupContainer) return;
    groupContainer.innerHTML = '';

    const group = GROUP_DATA[groupLetter];
    if (!group || !Array.isArray(group.maps) || group.maps.length === 0) {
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
            if (src && imageUrlsToLoad.indexOf(src) === -1) imageUrlsToLoad.push(src);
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

    await loadGroupSVG(groupLetter);
    updateDynamicSizes();

    fetchGlobalTree().catch(function () {});

    await loadImages();
}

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
        _treeFromLocalOnly = false;
    } else if (localFiles.length > 0) {
        setGlobalFileTree(localFiles);
        _treeFromLocalOnly = true;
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

function scheduleBackgroundSync(groupLetter) {
    const run = async () => {
        try {
            const last = parseInt(localStorage.getItem(SYNC_LAST_KEY) || '0', 10);
            if (!_treeFromLocalOnly && Date.now() - last < SYNC_MIN_INTERVAL_MS) return;
            localStorage.setItem(SYNC_LAST_KEY, String(Date.now()));

            const result = await fetchGlobalTree({ force: true });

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
                if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
                    var _reg = await navigator.serviceWorker.getRegistration();
                    if (_reg && _reg.update) _reg.update();
                }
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

function layoutMapImages() {
    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;
    _mapImages = [];
    const imgs = mainSvg.querySelectorAll('#group-specific-content image[data-src]');
    imgs.forEach(function (si) {
        const url = si.getAttribute('data-src');
        if (!url) return;
        const x = parseFloat(si.getAttribute('x')) || 0;
        const cum = getCumulativeTranslate(si);
        const w = parseFloat(si.getAttribute('width')) || 1024;
        _mapImages.push({ el: si, url: url, absX: cum.x + x, w: w, loaded: false, loading: false });
    });
}

function loadOneMapImage(entry) {
    if (!entry || entry.loaded || entry.loading) return;
    entry.loading = true;
    const img = new Image();
    img.onload = function () {
        entry.loading = false;
        entry.loaded = true;
        setSvgHref(entry.el, img.src);
        entry.el.removeAttribute('data-src');
        loadingProgress.completedSteps++;
        updateLoadProgress();
    };
    img.onerror = function () {
        entry.loading = false;
        entry.loaded = true;
        entry.el.style.display = 'none';
        entry.el.removeAttribute('data-src');
    };
    img.src = entry.url;
}

function unloadMapImage(entry) {
    if (!entry || !entry.loaded) return;
    const si = entry.el;
    if (si.getAttribute('data-src') !== entry.url) {
        si.setAttribute('data-src', entry.url);
        si.removeAttribute('href');
        if (si.removeAttributeNS) {
            try { si.removeAttributeNS('http://www.w3.org/1999/xlink', 'href'); } catch (e) {}
        }
    }
    entry.loaded = false;
}

function updateVisibleMapImages() {
    if (!_mapImages.length) return;
    const sc = document.getElementById('scroll-container');
    if (!sc) return;
    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

    const vb = mainSvg.viewBox && mainSvg.viewBox.baseVal;
    const svgW = (vb && vb.width) || mainSvg.getBoundingClientRect().width || 1024;
    const visibleW = sc.clientWidth || 1024;
    const rect = mainSvg.getBoundingClientRect();
    const scale = rect.width > 0 ? svgW / rect.width : 1;
    const left = sc.scrollLeft * scale;
    const right = left + visibleW * scale;

    const visible = [];
    const hidden = [];
    _mapImages.forEach(function (entry) {
        const entryLeft = entry.absX;
        const entryRight = entry.absX + entry.w;
        if (entryRight >= left - _nearBuffer && entryLeft <= right + _nearBuffer) {
            visible.push(entry);
        } else {
            hidden.push(entry);
        }
    });

    visible.forEach(loadOneMapImage);
    hidden.forEach(unloadMapImage);

    if (!_loadingHidden && visible.length > 0) {
        const first = visible[0];
        if (first.loaded) maybeFinishLoading();
    }
}

function maybeFinishLoading() {
    if (_loadingHidden) return;
    if (bootMode === 'fast') return;
    _loadingHidden = true;
    clearTimeout(_maybeFinishTimer);
    finishLoading();
}

function wireLazyMapImages() {
    if (_lazyWired) return;
    _lazyWired = true;
    const sc = document.getElementById('scroll-container');
    if (!sc) return;
    let raf = null;
    sc.addEventListener('scroll', function () {
        if (raf) return;
        raf = requestAnimationFrame(function () {
            raf = null;
            updateVisibleMapImages();
        });
    }, { passive: true });
    window.addEventListener('resize', function () {
        updateVisibleMapImages();
    }, { passive: true });
}

export async function loadImages() {
    const sessionId = ++loadSessionId;
    const localBootMode = bootMode;

    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

    layoutMapImages();
    wireLazyMapImages();

    const nonMapImages = [...mainSvg.querySelectorAll('#files-list-container image[data-src]')];
    nonMapImages.forEach(function (si) {
        const url = si.getAttribute('data-src');
        if (!url) return;
        const img = new Image();
        img.onload = function () {
            if (sessionId !== loadSessionId) return;
            setSvgHref(si, img.src);
            si.removeAttribute('data-src');
        };
        img.src = url;
    });

    _loadingHidden = false;

    if (_mapImages.length === 0) {
        if (localBootMode !== 'fast' && sessionId === loadSessionId) maybeFinishLoading();
        return;
    }

    updateVisibleMapImages();

    clearTimeout(_maybeFinishTimer);
    _maybeFinishTimer = setTimeout(function () {
        if (sessionId === loadSessionId) maybeFinishLoading();
    }, 2500);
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

    try {
        const { scan } = await import('../features/svg-processor.js');
        scan();
    } catch (e) {}
    try {
        const { updateWoodInterface } = await import('../ui/wood-interface.js');
        updateWoodInterface().catch(function () {});
    } catch (e) {}

    goToWood();

    const mainSvg = document.getElementById('main-svg');
    if (mainSvg) {
        mainSvg.style.opacity = '1';
        mainSvg.style.visibility = 'visible';
        mainSvg.classList.add('loaded');
    }
    hideLoadingScreen();
}

export function updateDynamicSizes() {
    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

const allImages = mainSvg.querySelectorAll('image[width][height]');
  if (allImages.length === 0) return;

    let maxX = 0, maxY = 0, minX = 0;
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
        const left = tx + x;
        const bottom = ty + y + h;
        if (right > maxX) maxX = right;
        if (left < minX) minX = left;
        if (bottom > maxY) maxY = bottom;
    });
    mainSvg.setAttribute('viewBox', `${minX} 0 ${maxX - minX} ${maxY}`);
}