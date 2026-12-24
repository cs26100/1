// =====================================
// wood-interface.js - واجهة عرض الملفات والمجلدات (HTML cards)
// =====================================
console.log('%c[wood-interface] v23 — HTML cards + uniform spacing + zoom sync', 'color:#0f0;font-weight:bold');

import { RAW_CONTENT_BASE, NAV_STATE, SUBJECT_FOLDERS, REPO_NAME, HIDDEN_FOLDERS } from '../core/config.js';
import { normalizeArabic, autoTranslate, getDisplayName, resetBrowserZoom, getThumbUrl, escapeHTML, debounce } from '../core/utils.js';
import { pushNavigationState, goToWood, getCurrentNavigationState, registerBackLayer, smoothScrollTo } from '../core/navigation.js';
import { setSvgHref } from '../core/compat.js';
import { smartOpen } from './pdf-viewer.js';
import { globalFileTree, currentGroup, currentFolder, setCurrentFolder } from '../core/state.js';
import { updateDynamicSizes, fetchGlobalTree, refreshGlobalTree } from '../core/group-loader.js';
import { isNativeApp } from '../features/sync-local.js';
import { isOnlineNow, onNetworkChange, setupNetworkMonitor } from '../core/network.js';
import {setupGroupChangeButton, setupGroupSelectionButtons, setupPreloadButton,setupResetButton, setupMoveToggleButton, setupSearchIcon, setupBackButtonInSVG,setupNetCheckButton, setupFixedControlsHover
} from './ui-controls.js';
import {
    setupGroupChangeButton, setupGroupSelectionButtons, setupPreloadButton,
    setupResetButton, setupMoveToggleButton, setupSearchIcon, setupBackButtonInSVG,
    setupNetCheckButton
} from './ui-controls.js';
import { setupSearchInput, setupEyeToggleSystem } from './search-and-eye.js';

const ALLOWED_EXTENSIONS = ['pdf','png','jpg','jpeg','webp','gif','heic','mp3','wav','m4a','aac','ogg','mp4','webm','pptx','ppt'];
const IMAGE_EXTENSIONS = ['png','jpg','jpeg','webp','gif','heic'];
const EXCLUDED_FILES = ['X.pdf'];

const isExcludedFile = (path) => {
    const normalizedPath = path.replace(/^\.\//, '').toLowerCase();
    const fileName = path.split('/').pop().toLowerCase();
    return EXCLUDED_FILES.some(excluded => {
        const cleanExcluded = excluded.replace(/^\.\//, '').toLowerCase();
        return normalizedPath === cleanExcluded || fileName === cleanExcluded;
    });
};
const isSupportedFile = (path) => {
    if (isExcludedFile(path)) return false;
    return ALLOWED_EXTENSIONS.indexOf(path.split('.').pop().toLowerCase()) !== -1;
};
const isImageFile = (path) => IMAGE_EXTENSIONS.indexOf(path.split('.').pop().toLowerCase()) !== -1;

const getFileEmoji = (path) => {
    const ext = path.split('.').pop().toLowerCase();
    if (IMAGE_EXTENSIONS.indexOf(ext) !== -1) return '🖼️';
    if (['mp4', 'webm'].indexOf(ext) !== -1) return '🎬';
    if (['mp3', 'wav', 'm4a', 'aac', 'ogg'].indexOf(ext) !== -1) return '🎧';
    if (['pptx', 'ppt'].indexOf(ext) !== -1) return '📊';
    if (ext === 'pdf') return '📄';
    return '📎';
};

const LOCAL_FILES_KEY = 'cs26_local_files';
const CONTENT_CACHE_NAME = 'semester-1-content';
const BROWSER_CACHE_MIN_INTERVAL_MS = 500;

let _hasRenderedWood = false;
let _browserCachedFiles = null;
let _browserCachedAt = 0;
let _networkListenerSetup = false;
let _resizeTimer = null;

// 🆕 zoom sync
let _cardRefs = [];   // [{el, p}]
let _minX = 0;
let _baseScale = 1;
let _zoomRaf = null;

let lastTouchAt = 0;
if (typeof document !== 'undefined') {
    document.addEventListener('touchstart', () => { lastTouchAt = Date.now(); }, { passive: true, capture: true });
}

function ensureNetworkSetup() {
    if (_networkListenerSetup) return;
    _networkListenerSetup = true;
    setupNetworkMonitor();
    onNetworkChange(() => { if (_hasRenderedWood) updateWoodInterface(); });
}

function getLocalFilesIndex() {
    try { return JSON.parse(localStorage.getItem(LOCAL_FILES_KEY) || '{}'); }
    catch (e) { return {}; }
}

async function getBrowserCachedFiles() {
    const now = Date.now();
    if (_browserCachedFiles && now - _browserCachedAt < BROWSER_CACHE_MIN_INTERVAL_MS) return _browserCachedFiles;
    if (!('caches' in window)) { _browserCachedFiles = new Set(); _browserCachedAt = now; return _browserCachedFiles; }
    try {
        const allCaches = await caches.keys();
        const contentCacheName = allCaches.find(n => n === CONTENT_CACHE_NAME || n.slice(-8) === '-content');
        if (!contentCacheName) { _browserCachedFiles = new Set(); _browserCachedAt = now; return _browserCachedFiles; }
        const cache = await caches.open(contentCacheName);
        const requests = await cache.keys();
        const paths = new Set();
        for (const req of requests) {
            try {
                const url = new URL(req.url);
                if (url.hostname === 'raw.githubusercontent.com') {
                    const parts = url.pathname.split('/').filter(Boolean);
                    if (parts.length >= 4) paths.add(parts.slice(3).map(decodeURIComponent).join('/'));
                }
            } catch (e) {}
        }
        _browserCachedFiles = paths;
        _browserCachedAt = now;
        return paths;
    } catch (e) {
        _browserCachedFiles = new Set();
        _browserCachedAt = now;
        return _browserCachedFiles;
    }
}

function normalizeRepoPath(p) { return String(p || '').trim().replace(/^(\.?\/)+/, ''); }

async function cleanStaleSWCache() {
    if (!('caches' in window) || globalFileTree.length === 0) return;
    try {
        const allCaches = await caches.keys();
        const contentCacheName = allCaches.find(n => n === CONTENT_CACHE_NAME || n.slice(-8) === '-content');
        if (!contentCacheName) return;
        const cache = await caches.open(contentCacheName);
        const requests = await cache.keys();

        const treeShaMap = new Map();
        globalFileTree.forEach(e => { if (e.type === 'blob') treeShaMap.set(e.path, e.sha); });

        for (const req of requests) {
            try {
                const url = new URL(req.url);
                if (url.hostname === 'raw.githubusercontent.com') {
                    const parts = url.pathname.split('/').filter(Boolean);
                    if (parts.length >= 4) {
                        const filePath = parts.slice(3).map(decodeURIComponent).join('/');
                        if (filePath === 'image/wood.webp') continue;
                        const vParam = url.searchParams.get('v');
                        const sha = treeShaMap.get(filePath);
                        if (sha !== undefined) {
                            if (vParam && sha && sha.indexOf(vParam) !== 0 && filePath.indexOf('thumbs/') !== 0) await cache.delete(req);
                        } else if (filePath.indexOf('thumbs/') !== 0) {
                            await cache.delete(req);
                        }
                    }
                }
            } catch (e) {}
        }
    } catch (e) {}
}

// ════════════════════════════════════════════════════
// 🏗️ بناء بطاقات HTML
// ════════════════════════════════════════════════════

function _applyCardGeom(el, p, scale, minX) {
    el.style.left   = ((p.x - minX) * scale) + 'px';
    el.style.top    = (p.y * scale) + 'px';
    el.style.width  = (p.w * scale) + 'px';
    el.style.height = (p.h * scale) + 'px';
    el.style.fontSize = (p.h * scale * 0.7) + 'px';
}

function _buildFolderCard(p, scale, minX) {
    const el = document.createElement('div');
    el.className = 'wood-card wood-card-folder';
    el.dataset.path = p.item.path;
    el.dataset.fulltext = `📁 (${p.filteredCount}) ${p.cleanName}`;
    _applyCardGeom(el, p, scale, minX);

    const row = document.createElement('div');
    row.className = 'fc-row';

    const countEl = document.createElement('span');
    countEl.className = 'fc-count';
    countEl.textContent = `(${p.filteredCount})`;

    const nameEl = document.createElement('span');
    nameEl.className = 'fc-name';
    nameEl.textContent = p.cleanName;

    row.appendChild(countEl);
    row.appendChild(nameEl);
    el.appendChild(row);

    el.addEventListener('click', (e) => {
        e.stopPropagation();
        resetBrowserZoom();
        setCurrentFolder(p.item.path);
        updateWoodInterface();
    });

    // long-press → hover (mobile)
    let thTimer = null;
    let touchMoved = false, touchStartX = 0, touchStartY = 0;

    el.addEventListener('touchstart', (e) => {
        if (e.touches.length > 1) { touchMoved = true; clearTimeout(thTimer); return; }
        const t = e.touches[0];
        touchMoved = false;
        touchStartX = t ? t.clientX : 0;
        touchStartY = t ? t.clientY : 0;
        clearTimeout(thTimer);
        thTimer = setTimeout(() => { if (!touchMoved) el.classList.add('touch-hover'); }, 300);
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
        if (e.touches.length > 1) { touchMoved = true; clearTimeout(thTimer); return; }
        const t = e.touches[0];
        if (!t) return;
        if (Math.abs(t.clientX - touchStartX) > 10 || Math.abs(t.clientY - touchStartY) > 10) {
            touchMoved = true; clearTimeout(thTimer);
        }
    }, { passive: true });

    el.addEventListener('touchend', () => { clearTimeout(thTimer); el.classList.remove('touch-hover'); }, { passive: true });
    el.addEventListener('touchcancel', () => { clearTimeout(thTimer); el.classList.remove('touch-hover'); }, { passive: true });

    return el;
}

function _buildFileCard(p, scale, minX, ctx) {
    const { isFileDownloaded, isOnline } = ctx;
    const emoji = getFileEmoji(p.item.path);
    const el = document.createElement('div');
    el.className = 'wood-card';
    el.dataset.path = p.item.path;
    el.dataset.fulltext = `${emoji} ${p.cleanName}`;
    _applyCardGeom(el, p, scale, minX);

    const thumbUrl = getThumbUrl(p.item.path);
    const isImage = isImageFile(p.item.path);
    const isHeic = p.item.path.toLowerCase().slice(-5) === '.heic';
    let fallbackImageUrl = null;
    if (isImage && !isHeic) {
        const encodedPath = p.item.path.split('/').map(encodeURIComponent).join('/');
        fallbackImageUrl = RAW_CONTENT_BASE + encodedPath;
    }
    const cardUrl = thumbUrl || fallbackImageUrl;

    const downloaded = isFileDownloaded(p.item.path);
    if (!downloaded) {
        if (isOnline) el.classList.add('is-not-downloaded');
        else el.classList.add('is-offline');
    }

    const placeholder = document.createElement('div');
    placeholder.className = 'wood-card-placeholder';
    const phIcon = document.createElement('span');
    phIcon.className = 'ph-icon';
    phIcon.textContent = cardUrl ? '⏳' : emoji;
    const phText = document.createElement('span');
    phText.className = 'ph-text';
    phText.textContent = cardUrl ? 'جاري التحميل...' : (isHeic ? 'معاينة غير مدعومة' : 'لا توجد معاينة');
    placeholder.appendChild(phIcon);
    placeholder.appendChild(phText);
    if (isHeic) el.classList.add('is-heic');
    el.appendChild(placeholder);

    if (cardUrl) {
        const img = document.createElement('img');
        img.className = 'wood-card-img';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = '';
        img.addEventListener('load', () => img.classList.add('is-loaded'));
        img.addEventListener('error', () => {
            if (thumbUrl && fallbackImageUrl && img.dataset.fallback !== '1') {
                img.dataset.fallback = '1';
                img.src = fallbackImageUrl;
                return;
            }
            img.remove();
            phIcon.textContent = emoji;
            phText.textContent = isHeic ? 'معاينة غير مدعومة' : 'لا توجد معاينة';
        });
        img.src = cardUrl;
        el.appendChild(img);
    }

    const nameEl = document.createElement('div');
    nameEl.className = 'wood-card-name';
    const displayName = p.cleanName.length > 40 ? p.cleanName.substring(0, 37) + '…' : p.cleanName;
    nameEl.textContent = emoji + ' ' + displayName;
    el.appendChild(nameEl);

    if (!downloaded) {
        const badge = document.createElement('div');
        badge.className = 'wood-card-status';
        badge.textContent = isOnline ? '🌐' : '❌️🌐';
        el.appendChild(badge);
    }

    el.addEventListener('click', (e) => {
        e.stopPropagation();
        smartOpen(p.item);
    });

    // long-press 300ms → hover، 500ms → preview
    let thTimer = null, lpTimer = null;
    let touchMoved = false, touchStartX = 0, touchStartY = 0;
    let hoverActive = false, lpTriggered = false;

    el.addEventListener('touchstart', (e) => {
        if (e.touches.length > 1) { touchMoved = true; clearTimeout(thTimer); clearTimeout(lpTimer); return; }
        const t = e.touches[0];
        touchMoved = false; hoverActive = false; lpTriggered = false;
        touchStartX = t ? t.clientX : 0;
        touchStartY = t ? t.clientY : 0;

        clearTimeout(thTimer);
        thTimer = setTimeout(() => {
            if (!touchMoved) { el.classList.add('touch-hover'); hoverActive = true; }
        }, 300);

        clearTimeout(lpTimer);
        lpTimer = setTimeout(() => {
            if (!touchMoved) {
                lpTriggered = true;
                if (navigator.vibrate) navigator.vibrate(50);
                import('./pdf-viewer.js').then(({ showPDFPreview }) => showPDFPreview(p.item)).catch(() => {});
            }
        }, 500);
    }, { passive: true });

    el.addEventListener('touchmove', (e) => {
        if (e.touches.length > 1) { touchMoved = true; clearTimeout(thTimer); clearTimeout(lpTimer); return; }
        const t = e.touches[0];
        if (!t) return;
        if (Math.abs(t.clientX - touchStartX) > 10 || Math.abs(t.clientY - touchStartY) > 10) {
            touchMoved = true; clearTimeout(thTimer); clearTimeout(lpTimer);
        }
    }, { passive: true });

    el.addEventListener('touchend', (e) => {
        clearTimeout(thTimer);
        clearTimeout(lpTimer);
        const wasHovered = hoverActive;
        const wasLp = lpTriggered;
        if (hoverActive) { el.classList.remove('touch-hover'); hoverActive = false; }
        if (wasHovered || wasLp) e.preventDefault();
        lpTriggered = false;
    }, { passive: false });

    el.addEventListener('touchcancel', () => {
        clearTimeout(thTimer);
        clearTimeout(lpTimer);
        if (hoverActive) { el.classList.remove('touch-hover'); hoverActive = false; }
        lpTriggered = false;
    }, { passive: true });

    return el;
}

function _renderNoResults(woodLayer, query) {
    const msg = document.createElement('div');
    msg.className = 'wood-msg-layer';
    const q = query && query.length > 30 ? query.substring(0, 27) + '…' : (query || '');
    msg.innerHTML = `
      <span class="msg-icon">🔍</span>
      <div class="msg-title">لا توجد ملفات تطابق البحث</div>
      <div class="msg-sub">"${escapeHTML(q)}"</div>
    `;
    woodLayer.appendChild(msg);
}

function _renderApiError(woodLayer) {
    const msg = document.createElement('div');
    msg.className = 'wood-msg-layer';
    msg.innerHTML = `
      <span class="msg-icon">⚠️</span>
      <div class="msg-title">نعتذر، حدث عطل تقني في GitHub</div>
      <div class="msg-sub">تعذر جلب قائمة الملفات. يرجى المحاولة مرة أخرى.</div>
      <div class="msg-action" role="button" tabindex="0">🔄 إعادة المحاولة الآن</div>
    `;
    const btn = msg.querySelector('.msg-action');
    btn.addEventListener('click', async () => {
        btn.textContent = '⏳ جاري التحديث...';
        try { await refreshGlobalTree(); } catch (e) {}
        updateWoodInterface();
    });
    woodLayer.appendChild(msg);
}

// ════════════════════════════════════════════════════
// 🆕 Zoom sync — reposition cards on SVG zoom
// ════════════════════════════════════════════════════
function _repositionAllCards(zoom) {
    const scale = _baseScale * zoom;
    for (let i = 0; i < _cardRefs.length; i++) {
        const r = _cardRefs[i];
        const el = r.el;
        const p = r.p;
        el.style.left   = ((p.x - _minX) * scale) + 'px';
        el.style.top    = (p.y * scale) + 'px';
        el.style.width  = (p.w * scale) + 'px';
        el.style.height = (p.h * scale) + 'px';
        el.style.fontSize = (p.h * scale) + 'px';
    }
}

window.addEventListener('svgzoom', (e) => {
    const zoom = (e && e.detail && e.detail.zoom) || 1;
    if (_zoomRaf) return;
    _zoomRaf = requestAnimationFrame(() => {
        _zoomRaf = null;
        _repositionAllCards(zoom);
    });
});

// ════════════════════════════════════════════════════
// 🌳 الدالة الرئيسية
// ════════════════════════════════════════════════════
export async function updateWoodInterface() {
    ensureNetworkSetup();

    const dynamicGroup = document.getElementById('dynamic-links-group');
    const woodLayer = document.getElementById('wood-html-layer');
    const backBtnText = document.getElementById('back-btn-text');
    const groupBtnText = document.getElementById('group-btn-text');
    const mainSvg = document.getElementById('main-svg');
    const searchInput = document.getElementById('search-input');
    const scrollContainer = document.getElementById('scroll-container');

    if (!dynamicGroup || !backBtnText || !mainSvg || !woodLayer) return;

    dynamicGroup.querySelectorAll('image').forEach(el => el.remove());
    woodLayer.innerHTML = '';
    _cardRefs = [];

    const prevScrollBehavior = scrollContainer ? scrollContainer.style.scrollBehavior : '';
    if (scrollContainer) scrollContainer.style.scrollBehavior = 'auto';

    await fetchGlobalTree();
    cleanStaleSWCache().catch(() => {});

    const query = normalizeArabic(searchInput ? searchInput.value : '');

    if (globalFileTree.length === 0 && query === '') {
        _renderApiError(woodLayer);
        _hasRenderedWood = true;
        if (scrollContainer) scrollContainer.style.scrollBehavior = prevScrollBehavior;
        return;
    }

    const countAllByFolder = new Map();
    const countMatchByFolder = new Map();
    globalFileTree.forEach(item => {
        if (item.type !== 'blob') return;
        if (!isSupportedFile(item.path)) return;
        let matches = true;
        if (query !== '') {
            const fileName = item.path.split('/').pop().toLowerCase();
            const arabicName = autoTranslate(fileName);
            matches = normalizeArabic(fileName).indexOf(query) !== -1 || normalizeArabic(arabicName).indexOf(query) !== -1;
        }
        let p = item.path;
        let guard = 0;
        while (guard++ < 32) {
            const idx = p.lastIndexOf('/');
            if (idx < 0) break;
            p = p.substring(0, idx);
            countAllByFolder.set(p, (countAllByFolder.get(p) || 0) + 1);
            if (matches) countMatchByFolder.set(p, (countMatchByFolder.get(p) || 0) + 1);
        }
    });

    if (currentFolder === "") {
        backBtnText.textContent = "➡️ إلى الخريطة ➡️";
        if (!getCurrentNavigationState()) pushNavigationState(NAV_STATE.WOOD_VIEW, { folder: "" });
    } else {
        const folderName = currentFolder.split('/').pop();
        const countInCurrent = query === ''
            ? (countAllByFolder.get(currentFolder) || 0)
            : (countMatchByFolder.get(currentFolder) || 0);
        const pathParts = currentFolder.split('/');
        const breadcrumb = "الرئيسية > " + pathParts.join(' > ');
        const displayLabel = ` (${countInCurrent} ملف)`;
        backBtnText.textContent = breadcrumb.length > 30
            ? `🔙 ... > ${folderName} ${displayLabel}`
            : `🔙 ${breadcrumb} ${displayLabel}`;
    }

    if (groupBtnText && currentGroup) groupBtnText.textContent = `Change Group 🔄 ${currentGroup}`;

    const localIndex = getLocalFilesIndex();
    const native = isNativeApp();
    const browserCached = native ? new Set() : await getBrowserCachedFiles();
    const isOnline = isOnlineNow();

    const isFileDownloaded = (repoPath) => {
        const clean = normalizeRepoPath(repoPath);
        if (!clean) return false;
        if (native) return clean in localIndex;
        return clean in localIndex || browserCached.has(clean);
    };

    const folderPrefix = currentFolder ? currentFolder + '/' : '';
    const itemsMap = new Map();

    globalFileTree.forEach(item => {
        if (item.path.indexOf(folderPrefix) !== 0) return;
        const relativePath = item.path.substring(folderPrefix.length);
        const pathParts = relativePath.split('/');
        const name = pathParts[0];
        if (itemsMap.has(name)) return;

        const isDir = pathParts.length > 1 || item.type === 'tree';
        const isValidFile = isSupportedFile(item.path);
        const lowerName = name.toLowerCase();

        let isSubjectItem = false, mainSubject = null;
        for (const subject of SUBJECT_FOLDERS) {
            if (lowerName.indexOf(subject.toLowerCase()) === 0 ||
                lowerName.indexOf('-' + subject.toLowerCase()) !== -1 ||
                lowerName.indexOf(subject.toLowerCase() + '-') === 0) {
                isSubjectItem = true; mainSubject = subject; break;
            }
        }
        const isHiddenFolder = HIDDEN_FOLDERS.some(h => h.toLowerCase() === lowerName) || name.charAt(0) === '.';
        if (isDir && !isHiddenFolder) {
            itemsMap.set(name, { name, type: 'dir', path: folderPrefix + name, isSubject: isSubjectItem, subject: mainSubject });
        } else if (isValidFile && pathParts.length === 1) {
            itemsMap.set(name, { name, type: 'file', path: item.path, isSubject: isSubjectItem, subject: mainSubject });
        }
    });

    const filteredData = Array.from(itemsMap.values());
    filteredData.sort((a, b) => {
        if (a.isSubject && !b.isSubject) return -1;
        if (!a.isSubject && b.isSubject) return 1;
        if (a.isSubject && b.isSubject) {
            const ai = SUBJECT_FOLDERS.indexOf(a.subject);
            const bi = SUBJECT_FOLDERS.indexOf(b.subject);
            if (ai !== bi) return ai - bi;
        }
        if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
        return a.name.localeCompare(b.name);
    });

    const itemsBySubject = {};
    filteredData.forEach(item => {
        const subjectKey = item.isSubject ? item.subject : 'other';
        if (!itemsBySubject[subjectKey]) itemsBySubject[subjectKey] = [];
        itemsBySubject[subjectKey].push(item);
    });

    // ── Layout constants (uniform) ─────────────────────
    const PAGE_WIDTH = 1024;
    const CARD_X = 120, CARD_W = 780, CARD_H = 200;
    const CARD_GAP = 20;         // 🆕 موحد لكل الكروت
    const MAX_Y = 2454;
    const TOP_START = 250;       // 🆕 موحد لكل الصفحات

    const planned = [];
    let pageIndex = 0;
    let yPosition = TOP_START;
    let itemsAdded = 0;
    const subjectKeys = Object.keys(itemsBySubject);

    const addPageBg = (idx) => {
        const bg = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        setSvgHref(bg, 'image/wood.webp');
        bg.setAttribute('x', (-idx * PAGE_WIDTH).toString());
        bg.setAttribute('y', '0');
        bg.setAttribute('width', PAGE_WIDTH.toString());
        bg.setAttribute('height', '2454');
        bg.style.pointerEvents = 'none';
        dynamicGroup.appendChild(bg);
    };

    addPageBg(0);

    for (const subjectKey of subjectKeys) {
        const subjectItems = itemsBySubject[subjectKey];
        const isSubjectSection = subjectKey !== 'other';

        for (const item of subjectItems) {
            const isDir = item.type === 'dir';
            const cleanName = item.name.replace(/\.[^/.]+$/, '');

            let shouldDisplay = true;
            let filteredCount = 0;

            if (isDir) {
                filteredCount = query === ''
                    ? (countAllByFolder.get(item.path) || 0)
                    : (countMatchByFolder.get(item.path) || 0);
                if (filteredCount === 0) shouldDisplay = false;
            } else {
                const arabicName = autoTranslate(cleanName);
                if (query !== '' &&
                    normalizeArabic(cleanName).indexOf(query) === -1 &&
                    normalizeArabic(arabicName).indexOf(query) === -1) {
                    shouldDisplay = false;
                }
            }
            if (!shouldDisplay) continue;

            // 🆕 page break uniform (MAX_Y only)
            if (yPosition + CARD_H > MAX_Y) {
                pageIndex++;
                yPosition = TOP_START;
                addPageBg(pageIndex);
            }

            const x = CARD_X - (pageIndex * PAGE_WIDTH);
            const y = yPosition;

            planned.push({
                kind: isDir ? 'folder' : 'file',
                item: item, x: x, y: y, w: CARD_W, h: CARD_H,
                cleanName: cleanName, filteredCount: filteredCount,
                isSubjectSection: isSubjectSection
            });

            itemsAdded++;
            yPosition += CARD_H + CARD_GAP;
        }
    }

    if (itemsAdded === 0 && query !== '') {
        _renderNoResults(woodLayer, searchInput ? searchInput.value : '');
        _hasRenderedWood = true;
        updateDynamicSizes();
        mainSvg.dataset.woodCenterOffset = (pageIndex * PAGE_WIDTH).toString();
        if (scrollContainer) scrollContainer.style.scrollBehavior = prevScrollBehavior;
        return;
    }

    updateDynamicSizes();
    const viewBox = mainSvg.viewBox.baseVal;
    const minX = viewBox.x || 0;
    const scale = (scrollContainer ? scrollContainer.clientHeight : 800) / (viewBox.height || MAX_Y);

    _minX = minX;
    _baseScale = scale;

    for (const p of planned) {
        const el = p.kind === 'folder'
            ? _buildFolderCard(p, scale, minX)
            : _buildFileCard(p, scale, minX, { isFileDownloaded, isOnline });
        woodLayer.appendChild(el);
        _cardRefs.push({ el, p });
    }

    mainSvg.dataset.woodCenterOffset = (pageIndex * PAGE_WIDTH).toString();

    if (scrollContainer) {
        const prevPage = parseInt(scrollContainer.dataset.cs26Page || '-1', 10);
        const pagesChanged = prevPage >= 0 && prevPage !== pageIndex;
        scrollContainer.dataset.cs26Page = String(pageIndex);

        if (pagesChanged) {
            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    scrollContainer.style.scrollBehavior = prevScrollBehavior || '';
                    smoothScrollTo(scrollContainer, 0, 900);
                });
            });
        } else {
            scrollContainer.style.scrollBehavior = prevScrollBehavior;
        }
    }

    _hasRenderedWood = true;
}

if (typeof window !== 'undefined') {
    window.addEventListener('cs26:localFilesChanged', () => {
        _browserCachedFiles = null;
        if (_hasRenderedWood) updateWoodInterface();
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) _browserCachedFiles = null; });

    window.addEventListener('resize', () => {
        if (!_hasRenderedWood) return;
        clearTimeout(_resizeTimer);
        _resizeTimer = setTimeout(() => {
            updateWoodInterface();
        }, 300);
    });
}

export function updateWelcomeMessages() {
    const displayName = getDisplayName();
    const groupScreenH1 = document.querySelector('#group-selection-screen h1');
    if (groupScreenH1) groupScreenH1.innerHTML = `مرحباً بك يا <span style="color: #ffca28;">${escapeHTML(displayName)}</span> إختر جروبك`;
    const loadingH1 = document.querySelector('#loading-content h1');
    if (loadingH1 && currentGroup) loadingH1.innerHTML = `أهلاً بك يا <span style="color: #ffca28;">${escapeHTML(displayName)}</span><br>في ${REPO_NAME.toUpperCase()}`;
}

export function preventInteractionWhenHidden() {
    const toggleContainer = document.getElementById('js-toggle-container');
    const searchContainer = document.getElementById('search-container');
    if (!toggleContainer || !searchContainer) { setTimeout(preventInteractionWhenHidden, 500); return; }
    const blockAllEvents = (e) => { e.stopPropagation(); e.preventDefault(); return false; };
    const eventsToBlock = ['click','touchstart','touchend','mousedown','mouseup','pointerdown','pointerup','mouseover','mouseout','touchmove','contextmenu'];
    const toggleObserver = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.attributeName === 'class' || mutation.attributeName === 'style') {
                const isHidden = toggleContainer.classList.contains('hidden') || toggleContainer.classList.contains('fully-hidden') || toggleContainer.style.display === 'none';
                if (isHidden) {
                    toggleContainer.style.pointerEvents = 'none'; toggleContainer.style.visibility = 'hidden';
                    eventsToBlock.forEach(t => toggleContainer.addEventListener(t, blockAllEvents, true));
                } else {
                    toggleContainer.style.pointerEvents = ''; toggleContainer.style.visibility = '';
                    eventsToBlock.forEach(t => toggleContainer.removeEventListener(t, blockAllEvents, true));
                }
            }
        });
    });
    const searchObserver = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.attributeName === 'class' || mutation.attributeName === 'style') {
                const isHidden = searchContainer.classList.contains('hidden') || searchContainer.style.display === 'none';
                if (isHidden) {
                    searchContainer.style.pointerEvents = 'none'; searchContainer.style.visibility = 'hidden';
                    eventsToBlock.forEach(t => searchContainer.addEventListener(t, blockAllEvents, true));
                } else {
                    searchContainer.style.pointerEvents = ''; searchContainer.style.visibility = '';
                    eventsToBlock.forEach(t => searchContainer.removeEventListener(t, blockAllEvents, true));
                }
            }
        });
    });
    toggleObserver.observe(toggleContainer, { attributes: true, attributeFilter: ['class', 'style'] });
    searchObserver.observe(searchContainer, { attributes: true, attributeFilter: ['class', 'style'] });
    if (toggleContainer.classList.contains('hidden') || toggleContainer.classList.contains('fully-hidden') || toggleContainer.style.display === 'none') {
        toggleContainer.style.pointerEvents = 'none'; toggleContainer.style.visibility = 'hidden';
    }
    if (searchContainer.classList.contains('hidden') || searchContainer.style.display === 'none') {
        searchContainer.style.pointerEvents = 'none'; searchContainer.style.visibility = 'hidden';
    }
}

export function initWoodUI() {
    ensureNetworkSetup();
    setupGroupChangeButton();
    setupGroupSelectionButtons();
    setupPreloadButton();
    setupResetButton();
    setupMoveToggleButton();
    setupSearchIcon();
    setupBackButtonForSVG(() => currentFolder, setCurrentFolder, updateWoodInterface);
    setupSearchInput(updateWoodInterface);
    setupEyeToggleSystem();
    setupNetCheckButton();
    setupFixedControlsHover();   // ⬅️ NEW
}

export function goUpOneFolder() {
    if (!currentFolder) return false;
    const parts = currentFolder.split('/');
    parts.pop();
    setCurrentFolder(parts.join('/'));
    updateWoodInterface();
    return true;
}

registerBackLayer({
    id: 'folder', priority: 40,
    isOpen: () => currentFolder !== '',
    close: () => goUpOneFolder()
});