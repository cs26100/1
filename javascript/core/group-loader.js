// ============================================
// group-loader.js
// ============================================
import { RAW_CONTENT_BASE, REPO_NAME, GITHUB_USER, TREE_API_URL, NAV_STATE, rememberGroupImage } from './config.js';
import { getDisplayName, debounce } from './utils.js';
import { resetNavigationTo, goToWood } from './navigation.js';
import { setCurrentGroup, setCurrentFolder, setGlobalFileTree, globalFileTree, currentGroup } from './state.js';

import { generateGroupSVG } from './svg-generator.js';
import { GROUP_DATA } from '../groups-data.js';

let imageUrlsToLoad = [];
let loadingProgress = { totalSteps: 0, completedSteps: 0, currentPercentage: 0 };

const TREE_TIMEOUT_MS = 8000;
const TREE_CACHE_KEY = 'cs26_tree_cache';
const LOCAL_FILES_KEY = 'cs26_local_files';
const TREE_REFRESH_DEBOUNCE_MS = 3000;

let treePromise = null;
let lastRefreshRequest = 0;
let bootMode = 'normal';   // 'normal' = شاشة تحميل + انتظار الشبكة | 'fast' = عرض فوري
let lastUserInteractionAt = Date.now();

// تتبع آخر تفاعل من المستخدم (عشان مانعملش إعادة رسم وهو بيتصفح)
if (typeof document !== 'undefined') {
    document.addEventListener('click', () => { lastUserInteractionAt = Date.now(); }, { capture: true, passive: true });
    document.addEventListener('touchstart', () => { lastUserInteractionAt = Date.now(); }, { capture: true, passive: true });
}

// ---------- الكاش ----------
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

// الشجرة مبنية من الملفات اللي على الجهاز (لو الكاش فاضي والنت مقطوع)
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
        const cached = getCachedTree();
        if (cached) {
            if (globalFileTree.length === 0) {
                setGlobalFileTree(cached);
                console.log("⚡ شجرة الملفات من الكاش المحلي");
            }
            // refresh صامت في الخلفية (مرة واحدة كل 3 ثواني)
            const now = Date.now();
            if (now - lastRefreshRequest > TREE_REFRESH_DEBOUNCE_MS) {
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
        // لو فشل وما فيش شجرة → نستخدم الملفات اللي على الجهاز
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

export function refreshGlobalTree() {
    treePromise = null;
    setGlobalFileTree([]);
    try { localStorage.removeItem(TREE_CACHE_KEY); } catch (e) { }
    return loadGlobalTree();
}

async function loadGlobalTree() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TREE_TIMEOUT_MS);

    try {
        const response = await fetch(TREE_API_URL, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) throw new Error(`API status ${response.status}`);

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

// ---------- التحميل العادي (شاشة تحميل + انتظار) ----------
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

// ---------- التحميل السريع (بدون شاشة تحميل) ----------
// بترجع true لو نجح العرض الفوري، false لو محتاج المسار العادي
export async function initializeGroupFast(groupLetter) {
    const cachedTree = getCachedTree();
    const localFiles = buildTreeFromLocalFiles();

    // مفيش كاش ولا ملفات على الجهاز = مفيش حاجة نعرضها → المسار العادي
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

    // 1. تجهيز الواجهة
    if (toggleContainer) { toggleContainer.classList.remove('fully-hidden'); toggleContainer.style.display = 'flex'; }
    if (scrollContainer) scrollContainer.style.display = 'block';
    if (groupSelectionScreen) { groupSelectionScreen.classList.add('hidden'); groupSelectionScreen.style.display = 'none'; }

    resetNavigationTo(NAV_STATE.WOOD_VIEW, { group: groupLetter });

    // 2. الشجرة من الكاش فوراً (بدون انتظار شبكة)
    if (cachedTree) {
        setGlobalFileTree(cachedTree);
    } else if (localFiles.length > 0) {
        setGlobalFileTree(localFiles);
        console.log(`📁 الشجرة من الملفات المحلية (${localFiles.length} ملف)`);
    }

    // 3. توليد SVG من groups-data (بدون شبكة)
    await loadGroupSVG(groupLetter);
    updateDynamicSizes();

    // 4. تفعيل معالجات الملفات
    try {
        const { scan } = await import('../features/svg-processor.js');
        scan();
    } catch (e) {
        console.warn('⚠️ scan فشل:', e.message);
    }

    // 5. عرض الخريطة فوراً
    if (mainSvg) {
        mainSvg.style.opacity = '1';
        mainSvg.style.visibility = 'visible';
        mainSvg.classList.add('loaded');
    }
    goToWood();

    // 6. بناء واجهة الخشب (الشجرة موجودة → سريع)
    try {
        const { updateWoodInterface } = await import('../ui/wood-interface.js');
        updateWoodInterface().catch(() => {});
    } catch (e) {}

    // 7. تحميل الصور في الخلفية (بدون await)
    loadImages().catch(() => {});

    // 8. بدء المزامنة الصامتة بعد ما المستخدم يشوف الخريطة
    scheduleBackgroundSync(groupLetter);

    return true;
}

// ---------- المزامنة الصامتة بعد العرض ----------
function scheduleBackgroundSync(groupLetter) {
    const run = async () => {
        try {
            // 1. جلب شجرة جديدة (forced)
            const result = await fetchGlobalTree({ force: true });

            // 2. لو الشجرة اتغيرت والمستخدم مش بيتفاعل دلوقتي → نعيد رسم واجهة الخشب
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

            // 3. تحديث الـ SW (silent)
            try {
                const reg = await navigator.serviceWorker?.getRegistration();
                reg?.update();
            } catch (e) {}

            // 4. تحديث نص زر التطبيق (silent — بدون reload)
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
            // الصفحة مخفية → استنى لحد ما ترجع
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
    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

    if (imageUrlsToLoad.length === 0) {
        if (bootMode !== 'fast') finishLoading();
        return;
    }

    const svgImages = [...mainSvg.querySelectorAll('image[data-src]')];

    if (svgImages.length === 0) {
        if (bootMode !== 'fast') finishLoading();
        return;
    }

    let loadedCount = 0;
    const total = svgImages.length;

    svgImages.forEach(si => {
        const url = si.getAttribute('data-src');
        const img = new Image();

        img.onload = () => {
            si.setAttribute('href', img.src);
            si.removeAttribute('data-src');
            loadedCount++;
            loadingProgress.completedSteps++;
            updateLoadProgress();
            if (loadedCount === total && bootMode !== 'fast') finishLoading();
        };

        img.onerror = () => {
            si.style.display = 'none';
            si.removeAttribute('data-src');
            if (si.closest('#group-specific-content')) showMissingImageNotice(si, [url]);
            loadedCount++;
            loadingProgress.completedSteps++;
            updateLoadProgress();
            if (loadedCount === total && bootMode !== 'fast') finishLoading();
        };

        img.src = url;
    });
}

async function finishLoading() {
    if (bootMode === 'fast') {
        // الخريطة اتعرضت خلاص — مفيش داعي نكرر الشغل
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

// ---------- ضبط أبعاد الـ SVG ----------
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