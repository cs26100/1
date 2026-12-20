// =====================================
// wood-interface.js - واجهة عرض الملفات والمجلدات
// =====================================
console.log('%c[wood-interface] v20 — touch hover persists during pan', 'color:#0f0;font-weight:bold');

import { RAW_CONTENT_BASE, NAV_STATE, SUBJECT_FOLDERS, REPO_NAME, HIDDEN_FOLDERS } from '../core/config.js';
import { normalizeArabic, autoTranslate, getDisplayName, resetBrowserZoom, getThumbUrl, setTouchHoverActive } from '../core/utils.js';
import { pushNavigationState, goToWood, getCurrentNavigationState, registerBackLayer, smoothScrollTo } from '../core/navigation.js';
import { smartOpen } from './pdf-viewer.js';
import { globalFileTree, currentGroup, currentFolder, setCurrentFolder } from '../core/state.js';
import { updateDynamicSizes, fetchGlobalTree, refreshGlobalTree } from '../core/group-loader.js';
import { isNativeApp } from '../features/sync-local.js';
import { isOnlineNow, onNetworkChange, setupNetworkMonitor } from '../core/network.js';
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
    return ALLOWED_EXTENSIONS.includes(path.split('.').pop().toLowerCase());
};
const isImageFile = (path) => IMAGE_EXTENSIONS.includes(path.split('.').pop().toLowerCase());

const getFileEmoji = (path) => {
    const ext = path.split('.').pop().toLowerCase();
    if (IMAGE_EXTENSIONS.includes(ext)) return '🖼️';
    if (['mp4', 'webm'].includes(ext)) return '🎬';
    if (['mp3', 'wav', 'm4a', 'aac', 'ogg'].includes(ext)) return '🎧';
    if (['pptx', 'ppt'].includes(ext)) return '📊';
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

let lastTouchAt = 0;
if (typeof document !== 'undefined') {
    document.addEventListener('touchstart', () => { lastTouchAt = Date.now(); }, { passive: true, capture: true });
}

let activeCardHover = null;

function cleanupCardHover() {
    if (!activeCardHover) {
        setTouchHoverActive(false);
        return;
    }
    const h = activeCardHover;
    clearInterval(h.animationId);
    if (h.g) {
        h.g.removeAttribute('transform');
        h.g.style.filter = '';
    }
    if (h.frameRect) {
        h.frameRect.style.stroke = h.baseStroke;
        h.frameRect.style.strokeWidth = h.baseStrokeWidth;
    }
    if (h.nameLabel) h.nameLabel.style.opacity = h.nameLabelOpacity;
    if (h.nameBg) h.nameBg.style.opacity = h.nameBgOpacity;
    if (h.zText) h.zText.remove();
    if (h.zBg) h.zBg.remove();
    activeCardHover = null;
    setTouchHoverActive(false);
}

function startCardHover(g, info) {
    if (!g || !info) return;
    if (activeCardHover && activeCardHover.g === g) return;
    cleanupCardHover();
    if (document.body.classList.contains('disable-hover')) return;

    const mainSvg = document.getElementById('main-svg');
    const dynamicGroup = document.getElementById('dynamic-links-group');
    if (!mainSvg || !dynamicGroup) return;

    const { x, y, width, height, frameRect, nameLabel, nameBg, baseStroke, baseStrokeWidth, fullText } = info;
    const cx = x + width / 2;
    const cy = y + height / 2;

    g.setAttribute('transform', `translate(${cx} ${cy}) scale(1.12) translate(${-cx} ${-cy})`);

    let nameLabelOpacity = null, nameBgOpacity = null;
    if (nameLabel) { nameLabelOpacity = nameLabel.style.opacity || '1'; nameLabel.style.opacity = '0'; }
    if (nameBg) { nameBgOpacity = nameBg.style.opacity || '1'; nameBg.style.opacity = '0'; }

    const glowColor = (baseStroke && baseStroke !== 'none' && baseStroke !== 'rgba(255, 255, 255, 0.25)')
        ? baseStroke
        : '#ffca28';
    if (frameRect) {
        frameRect.style.strokeWidth = ((parseFloat(baseStrokeWidth) || 2) + 2) + 'px';
        frameRect.style.stroke = glowColor;
    }
    let step = 0;
    g.style.filter = `drop-shadow(0 0 14px ${glowColor})`;
    const animationId = setInterval(() => {
        step += 0.2;
        const glowPower = 14 + Math.sin(step) * 6;
        g.style.filter = `drop-shadow(0 0 ${glowPower}px ${glowColor})`;
        if (frameRect) frameRect.style.stroke = glowColor;
    }, 100);

    const zText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    zText.textContent = fullText;
    zText.setAttribute('x', cx);
    zText.setAttribute('text-anchor', 'middle');
    zText.style.dominantBaseline = 'central';
    zText.style.fill = 'white';
    zText.style.fontWeight = 'bold';
    zText.style.pointerEvents = 'none';
    zText.style.fontFamily = "'Segoe UI', Tahoma, sans-serif";
    let fontSize = 28;
    zText.style.fontSize = fontSize + 'px';
    dynamicGroup.appendChild(zText);

    let bbox = zText.getBBox();
    let guard = 0;
    while (bbox.width > 720 && fontSize > 14 && guard++ < 20) {
        fontSize -= 2;
        zText.style.fontSize = fontSize + 'px';
        bbox = zText.getBBox();
    }

    const paddingX = Math.max(bbox.width * 0.20, 60);
    const paddingY = Math.max(bbox.height * 0.35, 30);
    const zBgW = bbox.width + paddingX * 2;
    const zBgH = bbox.height + paddingY * 2;
    const zBgX = cx - zBgW / 2;
    const zBgY = cy - zBgH / 2;

    const zBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    zBg.setAttribute('x', zBgX);
    zBg.setAttribute('y', zBgY);
    zBg.setAttribute('width', zBgW);
    zBg.setAttribute('height', zBgH);
    zBg.setAttribute('rx', '15');
    zBg.style.fill = 'rgba(0,0,0,0.94)';
    zBg.style.pointerEvents = 'none';
    zBg.style.stroke = glowColor;
    zBg.style.strokeWidth = '2';
    dynamicGroup.insertBefore(zBg, zText);
    zText.setAttribute('y', zBgY + zBgH / 2);

    activeCardHover = {
        g, frameRect, nameLabel, nameBg,
        nameLabelOpacity, nameBgOpacity,
        baseStroke, baseStrokeWidth,
        animationId, zText, zBg
    };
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
        const contentCacheName = allCaches.find(n => n === CONTENT_CACHE_NAME || n.endsWith('-content'));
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
        const contentCacheName = allCaches.find(n => n === CONTENT_CACHE_NAME || n.endsWith('-content'));
        if (!contentCacheName) return;
        const cache = await caches.open(contentCacheName);
        const requests = await cache.keys();
        for (const req of requests) {
            try {
                const url = new URL(req.url);
                if (url.hostname === 'raw.githubusercontent.com') {
                    const parts = url.pathname.split('/').filter(Boolean);
                    if (parts.length >= 4) {
                        const filePath = parts.slice(3).map(decodeURIComponent).join('/');
                        const vParam = url.searchParams.get('v');
                        const entry = globalFileTree.find(e => e.type === 'blob' && e.path === filePath);
                        if (entry) {
                            if (vParam && entry.sha && !entry.sha.startsWith(vParam) && !filePath.startsWith('thumbs/')) await cache.delete(req);
                        } else if (!filePath.startsWith('thumbs/')) {
                            await cache.delete(req);
                        }
                    }
                }
            } catch (e) {}
        }
    } catch (e) {}
}

export async function updateWoodInterface() {
    ensureNetworkSetup();
    cleanupCardHover();

    const dynamicGroup = document.getElementById('dynamic-links-group');
    const backBtnText = document.getElementById('back-btn-text');
    const groupBtnText = document.getElementById('group-btn-text');
    const mainSvg = document.getElementById('main-svg');
    const searchInput = document.getElementById('search-input');
    const scrollContainer = document.getElementById('scroll-container');

    if (!dynamicGroup || !backBtnText || !mainSvg) return;

    dynamicGroup.querySelectorAll(
        '.wood-content-group, .wood-folder-group, .wood-file-group, ' +
        '.scroll-container-group, .subject-separator-group, .scroll-bar-group, ' +
        '.window-frame, .api-error-group, .no-results-group'
    ).forEach(el => el.remove());
    dynamicGroup.querySelectorAll('image[href*="wood.webp"], image[data-src*="wood.webp"]').forEach(el => el.remove());

    const prevScrollBehavior = scrollContainer ? scrollContainer.style.scrollBehavior : '';
    if (scrollContainer) scrollContainer.style.scrollBehavior = 'auto';

    await fetchGlobalTree();
    cleanStaleSWCache().catch(() => {});

    const query = normalizeArabic(searchInput ? searchInput.value : '');

    if (globalFileTree.length === 0 && query === '') {
        const errorGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        errorGroup.setAttribute("class", "api-error-group");
        errorGroup.style.cursor = "pointer";
        const errorRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        errorRect.setAttribute("x", "120"); errorRect.setAttribute("y", "250");
        errorRect.setAttribute("width", "780"); errorRect.setAttribute("height", "1000");
        errorRect.setAttribute("rx", "15");
        errorRect.style.fill = "#1a1a1a"; errorRect.style.stroke = "#ff5252"; errorRect.style.strokeWidth = "4";
        const warningIcon = document.createElementNS("http://www.w3.org/2000/svg", "text");
        warningIcon.setAttribute("x", "510"); warningIcon.setAttribute("y", "550");
        warningIcon.setAttribute("text-anchor", "middle"); warningIcon.style.fontSize = "80px"; warningIcon.textContent = "⚠️";
        const errorText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        errorText.setAttribute("x", "510"); errorText.setAttribute("y", "650");
        errorText.setAttribute("text-anchor", "middle"); errorText.setAttribute("fill", "#ff5252");
        errorText.style.fontSize = "36px"; errorText.style.fontWeight = "bold"; errorText.style.fontFamily = "Arial, sans-serif";
        errorText.textContent = "نعتذر، حدث عطل تقني في GitHub";
        const subText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        subText.setAttribute("x", "510"); subText.setAttribute("y", "720");
        subText.setAttribute("text-anchor", "middle"); subText.setAttribute("fill", "#aaa");
        subText.style.fontSize = "24px"; subText.style.fontFamily = "Arial, sans-serif";
        subText.textContent = "تعذر جلب قائمة الملفات. يرجى المحاولة مرة أخرى.";
        const refreshBtnRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        refreshBtnRect.setAttribute("x", "260"); refreshBtnRect.setAttribute("y", "800");
        refreshBtnRect.setAttribute("width", "500"); refreshBtnRect.setAttribute("height", "90"); refreshBtnRect.setAttribute("rx", "15");
        refreshBtnRect.style.fill = "#ffca28"; refreshBtnRect.style.stroke = "#fff"; refreshBtnRect.style.strokeWidth = "3";
        const refreshBtnText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        refreshBtnText.setAttribute("x", "510"); refreshBtnText.setAttribute("y", "860");
        refreshBtnText.setAttribute("text-anchor", "middle"); refreshBtnText.setAttribute("fill", "#000");
        refreshBtnText.style.fontSize = "32px"; refreshBtnText.style.fontWeight = "bold"; refreshBtnText.style.fontFamily = "Arial, sans-serif";
        refreshBtnText.textContent = "🔄 إعادة المحاولة الآن";
        errorGroup.appendChild(errorRect); errorGroup.appendChild(warningIcon);
        errorGroup.appendChild(errorText); errorGroup.appendChild(subText);
        errorGroup.appendChild(refreshBtnRect); errorGroup.appendChild(refreshBtnText);
        errorGroup.addEventListener('click', async (e) => {
            e.stopPropagation();
            errorText.textContent = "⏳ جاري جلب الملفات..."; errorText.setAttribute("fill", "#ffca28");
            subText.textContent = "يرجى الانتظار قليلاً"; refreshBtnText.textContent = "⏳ جاري التحديث...";
            await refreshGlobalTree(); updateWoodInterface();
        });
        dynamicGroup.appendChild(errorGroup);
        _hasRenderedWood = true;
        if (scrollContainer) scrollContainer.style.scrollBehavior = prevScrollBehavior;
        return;
    }

    if (currentFolder === "") {
        backBtnText.textContent = "➡️ إلى الخريطة ➡️";
        if (!getCurrentNavigationState()) pushNavigationState(NAV_STATE.WOOD_VIEW, { folder: "" });
    } else {
        const folderName = currentFolder.split('/').pop();
        const countInCurrent = globalFileTree.filter(f => {
            const isInside = f.path.startsWith(currentFolder + '/');
            const isValidFile = isSupportedFile(f.path);
            if (query === "") return isInside && isValidFile;
            const fileName = f.path.split('/').pop().toLowerCase();
            const arabicName = autoTranslate(fileName);
            return isInside && isValidFile && (normalizeArabic(fileName).includes(query) || normalizeArabic(arabicName).includes(query));
        }).length;
        const pathParts = currentFolder.split('/');
        const breadcrumb = "الرئيسية > " + pathParts.join(' > ');
        const displayLabel = ` (${countInCurrent}) ملف`;
        backBtnText.textContent = breadcrumb.length > 30 ? `🔙 ... > ${folderName} ${displayLabel}` : `🔙 ${breadcrumb} ${displayLabel}`;
    }

    if (groupBtnText && currentGroup) groupBtnText.textContent = `Change Group 🔄 ${currentGroup}`;

    const localIndex = getLocalFilesIndex();
    const native = isNativeApp();
    const browserCached = native ? new Set() : await getBrowserCachedFiles();
    const isOnline = isOnlineNow();

    function isFileDownloaded(repoPath) {
        const clean = normalizeRepoPath(repoPath);
        if (!clean) return false;
        if (native) return clean in localIndex;
        return clean in localIndex || browserCached.has(clean);
    }

    const folderPrefix = currentFolder ? currentFolder + '/' : '';
    const itemsMap = new Map();

    globalFileTree.forEach(item => {
        if (item.path.startsWith(folderPrefix)) {
            const relativePath = item.path.substring(folderPrefix.length);
            const pathParts = relativePath.split('/');
            const name = pathParts[0];
            if (!itemsMap.has(name)) {
                const isDir = pathParts.length > 1 || item.type === 'tree';
                const isValidFile = isSupportedFile(item.path);
                const lowerName = name.toLowerCase();
                let isSubjectItem = false, mainSubject = null;
                for (const subject of SUBJECT_FOLDERS) {
                    if (lowerName.startsWith(subject) || lowerName.includes(`-${subject}`) || lowerName.startsWith(subject + '-')) {
                        isSubjectItem = true; mainSubject = subject; break;
                    }
                }
                const isHiddenFolder = HIDDEN_FOLDERS.some(h => h.toLowerCase() === lowerName) || name.startsWith('.');
                if (isDir && !isHiddenFolder) {
                    itemsMap.set(name, { name, type: 'dir', path: folderPrefix + name, isSubject: isSubjectItem, subject: mainSubject });
                } else if (isValidFile && pathParts.length === 1) {
                    itemsMap.set(name, { name, type: 'file', path: item.path, isSubject: isSubjectItem, subject: mainSubject });
                }
            }
        }
    });

    let filteredData = Array.from(itemsMap.values());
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

    const scrollContent = document.createElementNS("http://www.w3.org/2000/svg", "g");
    scrollContent.setAttribute("class", "wood-content-group");
    mainSvg.querySelectorAll('clipPath[id^="imgclip-"]').forEach(c => c.remove());

    let yPosition = 250, itemsAdded = 0, itemsOnPage = 0, pageIndex = 0;
    let maxItemsForPage = 9;
    const PAGE_WIDTH = 1024;
    const defs = mainSvg.querySelector('defs');

    const addWoodBg = (index) => {
        const bg = document.createElementNS("http://www.w3.org/2000/svg", "image");
        bg.setAttribute("href", "image/wood.webp");
        bg.setAttribute("x", (-index * PAGE_WIDTH).toString());
        bg.setAttribute("y", "0");
        bg.setAttribute("width", PAGE_WIDTH.toString());
        bg.setAttribute("height", "2454");
        scrollContent.appendChild(bg);
    };
    addWoodBg(0);

    const itemsBySubject = {};
    filteredData.forEach(item => {
        const subjectKey = item.isSubject ? item.subject : 'other';
        if (!itemsBySubject[subjectKey]) itemsBySubject[subjectKey] = [];
        itemsBySubject[subjectKey].push(item);
    });

    let subjectIndex = 0;
    const subjectKeys = Object.keys(itemsBySubject);

    const buildCardShell = (x, y, width, height) => {
        const clipId = "imgclip-" + Date.now() + "-" + Math.floor(Math.random() * 99999);
        const clipPath = document.createElementNS("http://www.w3.org/2000/svg", "clipPath");
        clipPath.setAttribute("id", clipId);
        const clipRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        clipRect.setAttribute("x", x); clipRect.setAttribute("y", y);
        clipRect.setAttribute("width", width); clipRect.setAttribute("height", height);
        clipRect.setAttribute("rx", "12");
        clipPath.appendChild(clipRect);
        if (defs) defs.appendChild(clipPath);

        const bgRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        bgRect.setAttribute("x", x); bgRect.setAttribute("y", y);
        bgRect.setAttribute("width", width); bgRect.setAttribute("height", height);
        bgRect.setAttribute("rx", "12");
        bgRect.setAttribute("clip-path", `url(#${clipId})`);
        bgRect.style.fill = "#1a1a1a";

        const frameRect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        frameRect.setAttribute("x", x); frameRect.setAttribute("y", y);
        frameRect.setAttribute("width", width); frameRect.setAttribute("height", height);
        frameRect.setAttribute("rx", "12");
        frameRect.setAttribute("clip-path", `url(#${clipId})`);
        frameRect.style.fill = "none";
        frameRect.style.stroke = "#ffca28";
        frameRect.style.strokeWidth = "3";
        frameRect.style.pointerEvents = "none";

        const nameBg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        nameBg.setAttribute("x", x); nameBg.setAttribute("y", y + height - 32);
        nameBg.setAttribute("width", width); nameBg.setAttribute("height", "32");
        nameBg.setAttribute("clip-path", `url(#${clipId})`);
        nameBg.style.fill = "rgba(0,0,0,0.78)";
        nameBg.style.pointerEvents = "none";

        return { clipId, bgRect, frameRect, nameBg };
    };

    for (const subjectKey of subjectKeys) {
        const subjectItems = itemsBySubject[subjectKey];
        const isSubjectSection = subjectKey !== 'other';

        if (subjectIndex > 0 && itemsAdded > 0) {
            if (itemsOnPage >= maxItemsForPage || yPosition > 2200) {
                pageIndex++; yPosition = 150;
                itemsOnPage = 0; maxItemsForPage = 11;
                addWoodBg(pageIndex);
            }
            yPosition += 20;
            const pageX = -pageIndex * PAGE_WIDTH;
            const separatorLine = document.createElementNS("http://www.w3.org/2000/svg", "line");
            separatorLine.setAttribute("x1", (120 + pageX).toString()); separatorLine.setAttribute("y1", yPosition.toString());
            separatorLine.setAttribute("x2", (900 + pageX).toString()); separatorLine.setAttribute("y2", yPosition.toString());
            separatorLine.setAttribute("stroke", "#ffcc00"); separatorLine.setAttribute("stroke-width", "4");
            separatorLine.setAttribute("stroke-dasharray", "15,8"); separatorLine.setAttribute("opacity", "0.9");
            separatorLine.setAttribute("stroke-linecap", "round");
            scrollContent.appendChild(separatorLine);
            yPosition += 40;
        }

        for (let i = 0; i < subjectItems.length; i++) {
            const item = subjectItems[i];
            const isImage = item.type === 'file' && isImageFile(item.path);

            const baseX = 120, width = 780, height = 200;

            if (itemsOnPage >= maxItemsForPage || (yPosition + height > 2454)) {
                pageIndex++; yPosition = 150;
                itemsOnPage = 0; maxItemsForPage = 11;
                addWoodBg(pageIndex);
            }

            const x = baseX - (pageIndex * PAGE_WIDTH);
            const y = yPosition;

            const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
            g.setAttribute("class", item.type === 'dir' ? "wood-folder-group" : "wood-file-group");
            g.style.cursor = "pointer";

            const cleanName = item.name.replace(/\.[^/.]+$/, "");

            let shouldDisplay = true;
            let filteredCount = 0;
            if (item.type === 'dir') {
                filteredCount = globalFileTree.filter(f => {
                    const isInsideFolder = f.path.startsWith(item.path + '/');
                    const isValidFile = isSupportedFile(f.path);
                    if (query === "") return isInsideFolder && isValidFile;
                    const fileName = f.path.split('/').pop().toLowerCase();
                    const fileArabic = autoTranslate(fileName);
                    return isInsideFolder && isValidFile && (normalizeArabic(fileName).includes(query) || normalizeArabic(fileArabic).includes(query));
                }).length;
                if (filteredCount === 0) shouldDisplay = false;
            } else {
                const arabicName = autoTranslate(cleanName);
                if (query !== "" && !normalizeArabic(cleanName).includes(query) && !normalizeArabic(arabicName).includes(query)) shouldDisplay = false;
            }
            if (!shouldDisplay) continue;

            if (item.type === 'dir') {
                const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
                r.setAttribute("x", x); r.setAttribute("y", y);
                r.setAttribute("width", width); r.setAttribute("height", height);
                r.setAttribute("rx", "12"); r.setAttribute("class", "list-item");
                r.style.fill = isSubjectSection ? "#8d6e63" : "#5d4037";
                r.style.stroke = isSubjectSection ? "#ffcc00" : "#fff";
                r.style.strokeWidth = isSubjectSection ? "3" : "2";

                const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
                t.setAttribute("x", x + width / 2); t.setAttribute("y", y + height / 2 + 10);
                t.setAttribute("text-anchor", "middle"); t.setAttribute("fill", "white");
                t.style.fontWeight = "bold";
                t.style.fontSize = "36px";
                t.style.fontFamily = "Arial, sans-serif";
                t.style.pointerEvents = "none";
                const displayName = cleanName.length > 45 ? cleanName.substring(0, 42) + "..." : cleanName;
                t.textContent = `📁 (${filteredCount}) ${displayName}`;

                g.appendChild(r); g.appendChild(t);

                const hoverInfo = {
                    x, y, width, height,
                    frameRect: r,
                    nameLabel: t,
                    nameBg: null,
                    baseStroke: r.style.stroke,
                    baseStrokeWidth: r.style.strokeWidth,
                    fullText: `📁 (${filteredCount}) ${cleanName}`
                };

                let touchStartTime = 0, touchStartX = 0, touchStartY = 0, touchMoved = false;
                let holdTimer = null, hoverTriggered = false;

                g.addEventListener('mouseover', (e) => {
                    if (e.pointerType && e.pointerType !== 'mouse') return;
                    if (Date.now() - lastTouchAt < 500) return;
                    startCardHover(g, hoverInfo);
                });
                g.addEventListener('mouseout', (e) => {
                    if (e.pointerType && e.pointerType !== 'mouse') return;
                    cleanupCardHover();
                });
                g.addEventListener('touchstart', (e) => {
                    if (e.touches.length > 1) {
                        touchMoved = true;
                        clearTimeout(holdTimer);
                        hoverTriggered = false;
                        cleanupCardHover();
                        return;
                    }
                    const touch = e.touches[0];
                    touchStartTime = Date.now();
                    touchStartX = touch?.clientX || 0;
                    touchStartY = touch?.clientY || 0;
                    touchMoved = false;
                    hoverTriggered = false;
                    clearTimeout(holdTimer);
                    holdTimer = setTimeout(() => {
                        if (!touchMoved && !document.body.classList.contains('disable-hover')) {
                            hoverTriggered = true;
                            startCardHover(g, hoverInfo);
                            setTouchHoverActive(true);
                        }
                    }, 280);
                }, { passive: true });
                g.addEventListener('touchmove', (e) => {
                    if (e.touches.length > 1) {
                        touchMoved = true;
                        clearTimeout(holdTimer);
                        hoverTriggered = false;
                        cleanupCardHover();
                        return;
                    }
                    const touch = e.touches[0];
                    if (touch) {
                        const dx = touch.clientX - touchStartX;
                        const dy = touch.clientY - touchStartY;
                        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                            touchMoved = true;
                            clearTimeout(holdTimer);
                            // لا cleanup لو hoverTriggered
                        }
                    }
                }, { passive: true });
                g.addEventListener('touchend', (e) => {
                    if (e.touches.length > 0) return;
                    clearTimeout(holdTimer);
                    cleanupCardHover();
                    if (!touchMoved && !hoverTriggered && Date.now() - touchStartTime < 500) {
                        e.stopPropagation();
                        if (e.cancelable) e.preventDefault();
                        resetBrowserZoom(); setCurrentFolder(item.path); updateWoodInterface();
                    }
                });
                g.addEventListener('touchcancel', () => {
                    clearTimeout(holdTimer);
                    touchMoved = true;
                    hoverTriggered = false;
                    cleanupCardHover();
                }, { passive: true });
                g.addEventListener('click', (e) => {
                    e.stopPropagation();
                    cleanupCardHover();
                    resetBrowserZoom(); setCurrentFolder(item.path); updateWoodInterface();
                });
            }
            else {
                const displayName = cleanName.length > 40 ? cleanName.substring(0, 37) + '...' : cleanName;
                const thumbUrl = getThumbUrl(item.path);
                const isHeic = item.path.toLowerCase().endsWith('.heic');
                const emoji = getFileEmoji(item.path);

                let fallbackImageUrl = null;
                if (isImage && !isHeic) {
                    const encodedPath = item.path.split('/').map(encodeURIComponent).join('/');
                    fallbackImageUrl = `${RAW_CONTENT_BASE}${encodedPath}`;
                }
                const cardUrl = thumbUrl || fallbackImageUrl;

                const shell = buildCardShell(x, y, width, height);
                const clipAttr = `url(#${shell.clipId})`;

                const downloaded = isFileDownloaded(item.path);
                let statusIcon = null;
                if (downloaded) {
                    shell.frameRect.style.stroke = '#ffca28';
                    shell.frameRect.style.strokeWidth = '3';
                } else if (isOnline) {
                    shell.frameRect.style.stroke = '#ff5555';
                    shell.frameRect.style.strokeWidth = '10';
                    statusIcon = '🌐';
                } else {
                    g.style.opacity = '0.4';
                    shell.frameRect.style.stroke = 'rgba(255,255,255,0.25)';
                    shell.frameRect.style.strokeWidth = '2';
                    statusIcon = '❌️🌐';
                }

                const placeholderIcon = document.createElementNS("http://www.w3.org/2000/svg", "text");
                placeholderIcon.setAttribute("x", x + width / 2);
                placeholderIcon.setAttribute("y", y + height / 2 - 10);
                placeholderIcon.setAttribute("text-anchor", "middle");
                placeholderIcon.setAttribute("fill", "#888");
                placeholderIcon.style.fontSize = "56px";
                placeholderIcon.style.dominantBaseline = "central";
                placeholderIcon.style.pointerEvents = "none";
                placeholderIcon.textContent = cardUrl ? "⏳" : emoji;

                const placeholderText = document.createElementNS("http://www.w3.org/2000/svg", "text");
                placeholderText.setAttribute("x", x + width / 2);
                placeholderText.setAttribute("y", y + height / 2 + 45);
                placeholderText.setAttribute("text-anchor", "middle");
                placeholderText.setAttribute("fill", "#666");
                placeholderText.style.fontSize = "14px";
                placeholderText.style.pointerEvents = "none";
                placeholderText.textContent = cardUrl ? "جاري التحميل..." : (isHeic ? "معاينة غير مدعومة" : "لا توجد معاينة");

                let imgElement = null;
                if (cardUrl) {
                    imgElement = document.createElementNS("http://www.w3.org/2000/svg", "image");
                    imgElement.setAttribute("x", x); imgElement.setAttribute("y", y);
                    imgElement.setAttribute("width", width); imgElement.setAttribute("height", height);
                    imgElement.setAttribute("preserveAspectRatio", "xMidYMid meet");
                    imgElement.setAttribute("clip-path", clipAttr);
                    imgElement.style.pointerEvents = "none";

                    let usingThumb = !!thumbUrl;
                    imgElement.addEventListener('load', () => {
                        placeholderIcon.remove();
                        placeholderText.remove();
                    });
                    imgElement.addEventListener('error', () => {
                        if (usingThumb && fallbackImageUrl) {
                            usingThumb = false;
                            imgElement.setAttribute("href", fallbackImageUrl);
                            return;
                        }
                        imgElement.remove();
                        imgElement = null;
                        placeholderIcon.textContent = emoji;
                        placeholderText.textContent = isHeic ? "معاينة غير مدعومة" : "لا توجد معاينة";
                        placeholderText.setAttribute("fill", isHeic ? "#ffca28" : "#666");
                    });
                    imgElement.setAttribute("href", cardUrl);
                }

                const nameLabel = document.createElementNS("http://www.w3.org/2000/svg", "text");
                nameLabel.setAttribute("x", x + width / 2);
                nameLabel.setAttribute("y", y + height - 10);
                nameLabel.setAttribute("text-anchor", "middle");
                nameLabel.setAttribute("fill", "#fff");
                nameLabel.style.fontSize = "16px";
                nameLabel.style.fontWeight = "bold";
                nameLabel.style.fontFamily = "Arial, sans-serif";
                nameLabel.style.pointerEvents = "none";
                nameLabel.textContent = `${emoji} ${displayName}`;

                let statusBadge = null;
                if (statusIcon) {
                    statusBadge = document.createElementNS("http://www.w3.org/2000/svg", "text");
                    statusBadge.setAttribute("x", x + width - 16);
                    statusBadge.setAttribute("y", y + 32);
                    statusBadge.setAttribute("text-anchor", "end");
                    statusBadge.setAttribute("fill", isOnline ? "#ff9800" : "#666");
                    statusBadge.style.fontSize = "22px";
                    statusBadge.style.pointerEvents = "none";
                    statusBadge.textContent = statusIcon;
                }

                g.appendChild(shell.bgRect);
                g.appendChild(placeholderIcon);
                g.appendChild(placeholderText);
                if (imgElement) g.appendChild(imgElement);
                g.appendChild(shell.nameBg);
                g.appendChild(nameLabel);
                g.appendChild(shell.frameRect);
                if (statusBadge) g.appendChild(statusBadge);

                const hoverInfo = {
                    x, y, width, height,
                    frameRect: shell.frameRect,
                    nameLabel,
                    nameBg: shell.nameBg,
                    baseStroke: shell.frameRect.style.stroke,
                    baseStrokeWidth: shell.frameRect.style.strokeWidth,
                    fullText: `${emoji} ${cleanName}`
                };

                let lpTimer = null, lpTriggered = false;
                let tStart = 0, touchStartX = 0, touchStartY = 0, touchMoved = false;
                let holdTimer = null, hoverTriggered = false;

                g.addEventListener('mouseover', (e) => {
                    if (e.pointerType && e.pointerType !== 'mouse') return;
                    if (Date.now() - lastTouchAt < 500) return;
                    startCardHover(g, hoverInfo);
                });
                g.addEventListener('mouseout', (e) => {
                    if (e.pointerType && e.pointerType !== 'mouse') return;
                    cleanupCardHover();
                });
                g.addEventListener('touchstart', (e) => {
                    if (e.touches.length > 1) {
                        touchMoved = true;
                        clearTimeout(lpTimer);
                        clearTimeout(holdTimer);
                        hoverTriggered = false;
                        cleanupCardHover();
                        return;
                    }
                    const touch = e.touches[0];
                    tStart = Date.now();
                    touchStartX = touch?.clientX || 0;
                    touchStartY = touch?.clientY || 0;
                    lpTriggered = false;
                    touchMoved = false;
                    hoverTriggered = false;

                    clearTimeout(holdTimer);
                    holdTimer = setTimeout(() => {
                        if (!touchMoved && !document.body.classList.contains('disable-hover')) {
                            hoverTriggered = true;
                            startCardHover(g, hoverInfo);
                            setTouchHoverActive(true);
                        }
                    }, 280);

                    clearTimeout(lpTimer);
                    lpTimer = setTimeout(() => {
                        lpTriggered = true;
                        if (navigator.vibrate) navigator.vibrate(50);
                        cleanupCardHover();
                        import('./pdf-viewer.js').then(({ showPDFPreview }) => showPDFPreview(item)).catch(() => {});
                    }, 500);
                }, { passive: true });
                g.addEventListener('touchmove', (e) => {
                    if (e.touches.length > 1) {
                        touchMoved = true;
                        clearTimeout(lpTimer);
                        clearTimeout(holdTimer);
                        hoverTriggered = false;
                        cleanupCardHover();
                        return;
                    }
                    const touch = e.touches[0];
                    if (touch) {
                        const dx = touch.clientX - touchStartX;
                        const dy = touch.clientY - touchStartY;
                        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                            touchMoved = true;
                            clearTimeout(lpTimer);
                            clearTimeout(holdTimer);
                            // لا cleanup لو hoverTriggered
                        }
                    }
                }, { passive: true });
                g.addEventListener('touchend', (e) => {
                    if (e.touches.length > 0) return;
                    clearTimeout(lpTimer);
                    clearTimeout(holdTimer);
                    cleanupCardHover();
                    if (!lpTriggered && !hoverTriggered && !touchMoved && Date.now() - tStart < 500) {
                        e.stopPropagation();
                        if (e.cancelable) e.preventDefault();
                        smartOpen(item);
                    }
                });
                g.addEventListener('touchcancel', () => {
                    clearTimeout(lpTimer);
                    clearTimeout(holdTimer);
                    touchMoved = true;
                    hoverTriggered = false;
                    cleanupCardHover();
                }, { passive: true });
                g.addEventListener('click', (e) => {
                    e.stopPropagation();
                    cleanupCardHover();
                    smartOpen(item);
                });
            }

            scrollContent.appendChild(g);
            itemsAdded++; itemsOnPage++;
            yPosition += height + (pageIndex === 0 ? 20 : 10);
        }

        subjectIndex++;
    }

    if (itemsAdded === 0 && query !== '') {
        const noResultsGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        noResultsGroup.setAttribute("class", "no-results-group");
        const pageX = -pageIndex * PAGE_WIDTH;
        const icon = document.createElementNS("http://www.w3.org/2000/svg", "text");
        icon.setAttribute("x", 510 + pageX); icon.setAttribute("y", "700");
        icon.setAttribute("text-anchor", "middle"); icon.style.fontSize = "100px";
        icon.style.pointerEvents = "none"; icon.textContent = "🔍";
        const mainText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        mainText.setAttribute("x", 510 + pageX); mainText.setAttribute("y", "820");
        mainText.setAttribute("text-anchor", "middle"); mainText.setAttribute("fill", "#ffca28");
        mainText.style.fontSize = "32px"; mainText.style.fontWeight = "bold";
        mainText.style.fontFamily = "Arial, sans-serif"; mainText.style.pointerEvents = "none";
        mainText.textContent = "لا توجد ملفات تطابق البحث";
        const subText = document.createElementNS("http://www.w3.org/2000/svg", "text");
        subText.setAttribute("x", 510 + pageX); subText.setAttribute("y", "880");
        subText.setAttribute("text-anchor", "middle"); subText.setAttribute("fill", "#888");
        subText.style.fontSize = "22px"; subText.style.fontFamily = "Arial, sans-serif";
        subText.style.pointerEvents = "none";
        const q = searchInput ? searchInput.value : '';
        subText.textContent = `"${q.length > 30 ? q.substring(0, 27) + '...' : q}"`;
        noResultsGroup.appendChild(icon);
        noResultsGroup.appendChild(mainText);
        noResultsGroup.appendChild(subText);
        scrollContent.appendChild(noResultsGroup);
    }

    dynamicGroup.appendChild(scrollContent);
    mainSvg.dataset.woodCenterOffset = (pageIndex * PAGE_WIDTH).toString();
    updateDynamicSizes();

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
}

export function updateWelcomeMessages() {
    const displayName = getDisplayName();
    const groupScreenH1 = document.querySelector('#group-selection-screen h1');
    if (groupScreenH1) groupScreenH1.innerHTML = `مرحباً بك يا <span style="color: #ffca28;">${displayName}</span> إختر جروبك`;
    const loadingH1 = document.querySelector('#loading-content h1');
    if (loadingH1 && currentGroup) loadingH1.innerHTML = `أهلاً بك يا <span style="color: #ffca28;">${displayName}</span><br>في ${REPO_NAME.toUpperCase()}`;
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
    setupBackButtonInSVG(() => currentFolder, setCurrentFolder, updateWoodInterface);
    setupSearchInput(updateWoodInterface);
    setupEyeToggleSystem();
    setupNetCheckButton();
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