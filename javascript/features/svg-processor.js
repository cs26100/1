// ============================================
// svg-processor.js
// ============================================

import { RAW_CONTENT_BASE, TAP_THRESHOLD_MS } from '../core/config.js';
import { getCumulativeTranslate, getGroupImage, wrapText } from '../core/utils.js';
import { setSvgHref } from '../core/compat.js';
import { smartOpen } from '../ui/pdf-viewer.js';

let lastOpenAt = 0;
const OPEN_DEBOUNCE_MS = 700;

let lastTouchAt = 0;
if (typeof document !== 'undefined') {
    document.addEventListener('touchstart', () => { lastTouchAt = Date.now(); }, { passive: true, capture: true });
}

export let activeState = {
    rect: null, zoomPart: null, zoomText: null, zoomBg: null,
    baseText: null, baseBg: null, animationId: null, clipPathId: null,
    touchStartTime: 0, initialScrollLeft: 0
};

export function cleanupHover() {
    if (!activeState.rect) return;
    if (activeState.animationId) clearInterval(activeState.animationId);
    activeState.rect.style.filter = 'none';
    activeState.rect.style.transform = 'scale(1)';
    activeState.rect.style.strokeWidth = '2px';
    if (activeState.zoomPart) activeState.zoomPart.remove();
    if (activeState.zoomText) activeState.zoomText.remove();
    if (activeState.zoomBg) activeState.zoomBg.remove();
    if (activeState.baseText) activeState.baseText.style.opacity = '1';
    if (activeState.baseBg) activeState.baseBg.style.opacity = '1';
    const clip = document.getElementById(activeState.clipPathId);
    if (clip) clip.remove();
    Object.assign(activeState, {
        rect: null, zoomPart: null, zoomText: null, zoomBg: null,
        baseText: null, baseBg: null, animationId: null, clipPathId: null
    });
}

export function startHover() {
    if (this.classList.contains('list-item')) return;
    if (document.body.classList.contains('disable-hover')) return;

    const mainSvg = document.getElementById('main-svg');
    const clipDefs = mainSvg ? mainSvg.querySelector('defs') : null;
    if (!mainSvg || !clipDefs) return;

    const rect = this;
    if (activeState.rect === rect) return;
    cleanupHover();
    activeState.rect = rect;

    const rW = parseFloat(rect.getAttribute('width')) || rect.getBBox().width;
    const rH = parseFloat(rect.getAttribute('height')) || rect.getBBox().height;
    const cum = getCumulativeTranslate(rect);

    const absX = (parseFloat(rect.getAttribute('x')) || 0) + cum.x;
    const absY = (parseFloat(rect.getAttribute('y')) || 0) + cum.y;
    const centerX = absX + rW / 2;

    const scaleFactor = 1.45;
    const scaledW = rW * scaleFactor;
    const scaledH = rH * scaleFactor;
    const yOffset = (rH * (scaleFactor - 1)) / 2;
    const hoveredY = absY - yOffset;

    const rectX = parseFloat(rect.getAttribute('x')) || 0;
    const rectY = parseFloat(rect.getAttribute('y')) || 0;

    rect.style.transformOrigin = `${rectX + rW / 2}px ${rectY + rH / 2}px`;
    rect.style.transform = `scale(${scaleFactor})`;
    rect.style.strokeWidth = '5px';

    const imgData = getGroupImage(rect);
    if (imgData && imgData.src) {
        const clipId = `clip-${Date.now()}`;
        activeState.clipPathId = clipId;
        const clip = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');
        clip.setAttribute('id', clipId);
        const cRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        cRect.setAttribute('x', absX);
        cRect.setAttribute('y', absY);
        cRect.setAttribute('width', rW);
        cRect.setAttribute('height', rH);
        clipDefs.appendChild(clip).appendChild(cRect);

        const zPart = document.createElementNS('http://www.w3.org/2000/svg', 'image');
        setSvgHref(zPart, imgData.src);
        zPart.setAttribute('width', imgData.width);
        zPart.setAttribute('height', imgData.height);
        zPart.setAttribute('clip-path', `url(#${clipId})`);

        const imgCum = getCumulativeTranslate(imgData.group);
        const imgX = parseFloat(imgData.x) || 0;
        const imgY = parseFloat(imgData.y) || 0;
        zPart.setAttribute('x', imgCum.x + imgX);
        zPart.setAttribute('y', imgCum.y + imgY);

        zPart.style.pointerEvents = 'none';
        zPart.style.transformOrigin = `${centerX}px ${absY + rH / 2}px`;
        zPart.style.transform = `scale(${scaleFactor})`;

        mainSvg.appendChild(zPart);
        activeState.zoomPart = zPart;
    }

    let bText = rect.parentNode.querySelector(`.rect-label[data-original-for='${rect.dataset.href}']`);
    if (bText) {
        bText.style.opacity = '0';
        let bBg = rect.parentNode.querySelector(`.label-bg[data-original-for='${rect.dataset.href}']`);
        if (bBg) bBg.style.opacity = '0';
        activeState.baseText = bText;
        activeState.baseBg = bBg;

        const zText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        zText.textContent = rect.getAttribute('data-full-text') || bText.getAttribute('data-original-text') || '';
        zText.setAttribute('x', centerX);
        zText.setAttribute('text-anchor', 'middle');
        zText.style.dominantBaseline = 'central';
        zText.style.fill = 'white';
        zText.style.fontWeight = 'bold';
        zText.style.pointerEvents = 'none';
        zText.style.fontFamily = "'Segoe UI', Tahoma, sans-serif";
        zText.style.fontSize = (parseFloat(bText.style.fontSize || 10) * 8) + 'px';

        mainSvg.appendChild(zText);
        const bbox = zText.getBBox();

        const paddingX = Math.max(bbox.width * 0.20, 60);
        const paddingY = Math.max(bbox.height * 0.35, 30);

        const zBgW = Math.max(bbox.width + paddingX * 2, scaledW + 40);
        const zBgH = bbox.height + paddingY * 2;
        const zBgX = centerX - zBgW / 2;
        const zBgY = hoveredY - zBgH - 20;

        const zBg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        zBg.setAttribute('x', zBgX);
        zBg.setAttribute('y', zBgY);
        zBg.setAttribute('width', zBgW);
        zBg.setAttribute('height', zBgH);
        zBg.setAttribute('rx', '15');
        zBg.style.fill = 'rgba(0,0,0,0.94)';
        zBg.style.pointerEvents = 'none';

        mainSvg.insertBefore(zBg, zText);

        zText.setAttribute('x', centerX);
        zText.setAttribute('y', zBgY + zBgH / 2);

        activeState.zoomText = zText;
        activeState.zoomBg = zBg;
    }

    let h = 0;
    let step = 0;
    activeState.animationId = setInterval(() => {
        h = (h + 25) % 360;
        step += 0.5;
        const glowPower = 14 + Math.sin(step) * 6;
        const color = `hsl(${h},100%,60%)`;
        rect.style.filter = `drop-shadow(0 0 ${glowPower}px ${color})`;
        if (activeState.zoomPart) activeState.zoomPart.style.filter = `drop-shadow(0 0 ${glowPower}px ${color})`;
        if (activeState.zoomBg) activeState.zoomBg.style.stroke = color;
    }, 250);
}

export function processRect(r) {
    if (r.hasAttribute('data-processed')) return;

    if (r.classList.contains('w')) r.setAttribute('width', '113.5');
    if (r.classList.contains('hw')) r.setAttribute('width', '56.75');

    let href = (r.getAttribute('data-href') || '').trim();
    if (href && href !== '#' && !href.startsWith('http')) {
        href = href.replace(/^(\.?\/)+/, '');
        href = `${RAW_CONTENT_BASE}${href}`;
        r.setAttribute('data-href', href);
    }

    const dataFull = r.getAttribute('data-full-text');
    const fileName = href !== '#' ? href.split('/').pop().split('#')[0].split('.').slice(0, -1).join('.') : '';
    const name = dataFull || fileName || '';

    const w = parseFloat(r.getAttribute('width')) || r.getBBox().width;
    const x = parseFloat(r.getAttribute('x')) || 0;
    const y = parseFloat(r.getAttribute('y')) || 0;

    if (name && name.trim() !== '') {
        const fs = Math.max(8, Math.min(12, w * 0.11));
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('x', x + w / 2);
        txt.setAttribute('y', y + 2);
        txt.setAttribute('text-anchor', 'middle');
        txt.setAttribute('class', 'rect-label');
        txt.setAttribute('data-original-text', name);
        txt.setAttribute('data-original-for', href);
        txt.style.fontSize = fs + 'px';
        txt.style.fill = 'white';
        txt.style.pointerEvents = 'none';
        txt.style.dominantBaseline = 'hanging';
        r.parentNode.appendChild(txt);
        const wrapInfo = wrapText(txt, w);

        const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        bg.setAttribute('x', x);
        bg.setAttribute('y', y);
        bg.setAttribute('width', w);
        bg.setAttribute('height', (wrapInfo.height || 11) + 8);
        bg.setAttribute('class', 'label-bg');
        bg.setAttribute('data-original-for', href);
        bg.style.fill = 'black';
        bg.style.pointerEvents = 'none';
        r.parentNode.insertBefore(bg, txt);

        r.__label = txt;
        r.__bg = bg;
    }

    r.addEventListener('mouseover', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        if (Date.now() - lastTouchAt < 500) return;
        startHover.call(r);
    });
    r.addEventListener('mouseout', (e) => {
        if (e.pointerType && e.pointerType !== 'mouse') return;
        cleanupHover();
    });

    const openFile = () => {
        if (!href || href === '#') return;
        const now = Date.now();
        if (now - lastOpenAt < OPEN_DEBOUNCE_MS) return;
        lastOpenAt = now;
        smartOpen({ path: href.replace(RAW_CONTENT_BASE, '') });
    };

    r.onclick = openFile;

    const scrollContainer = document.getElementById('scroll-container');
    if (scrollContainer) {
        let rectTouchStartX = 0, rectTouchStartY = 0, rectTouchMoved = false;
        let rectTouchStartTime = 0, rectInitialScrollLeft = 0;
        let holdTimer = null;

        r.addEventListener('touchstart', function (e) {
            if (e.touches.length > 1) {
                rectTouchMoved = true;
                rectTouchStartTime = 0;
                clearTimeout(holdTimer);
                return;
            }
            const t = e.touches[0];
            rectTouchStartTime = Date.now();
            rectInitialScrollLeft = scrollContainer.scrollLeft;
            rectTouchStartX = t ? t.clientX : 0;
            rectTouchStartY = t ? t.clientY : 0;
            rectTouchMoved = false;

            clearTimeout(holdTimer);
            holdTimer = setTimeout(() => {
                if (!rectTouchMoved && !document.body.classList.contains('disable-hover')) {
                    startHover.call(r);
                }
            }, 300);
        }, { passive: true });

        r.addEventListener('touchmove', function (e) {
            if (e.touches.length > 1) { rectTouchMoved = true; clearTimeout(holdTimer); return; }
            const t = e.touches[0];
            if (!t) return;
            if (Math.abs(t.clientX - rectTouchStartX) > 8 || Math.abs(t.clientY - rectTouchStartY) > 8) {
                rectTouchMoved = true;
                clearTimeout(holdTimer);
            }
        }, { passive: true });

        r.addEventListener('touchend', function (e) {
            if (e.touches.length > 0) return;
            clearTimeout(holdTimer);
            if (!rectTouchMoved &&
                Math.abs(scrollContainer.scrollLeft - rectInitialScrollLeft) < 10 &&
                rectTouchStartTime && (Date.now() - rectTouchStartTime) < TAP_THRESHOLD_MS) {
                openFile();
            }
            cleanupHover();
            rectTouchStartTime = 0;
        }, { passive: true });

        r.addEventListener('touchcancel', function () {
            clearTimeout(holdTimer);
            rectTouchMoved = true;
            cleanupHover();
            rectTouchStartTime = 0;
        }, { passive: true });
    }

    r.setAttribute('data-processed', 'true');
}

export function scan() {
    const mainSvg = document.getElementById('main-svg');
    if (!mainSvg) return;

    console.log('🔍 تشغيل scan()...');
    const rects = mainSvg.querySelectorAll('rect.image-mapper-shape, rect.m');
    console.log(`✅ تم اكتشاف ${rects.length} مستطيل`);

    rects.forEach(r => {
        processRect(r);
        const href = r.getAttribute('data-href') || '';
        if (href === '#' || href === '') {
            r.style.display = 'none';
            const label = r.__label || r.parentNode.querySelector(`.rect-label[data-original-for='${r.dataset.href}']`);
            const bg = r.__bg || r.parentNode.querySelector(`.label-bg[data-original-for='${r.dataset.href}']`);
            if (label) label.style.display = 'none';
            if (bg) bg.style.display = 'none';
        }
    });

    if (!window.svgObserver) {
        const observer = new MutationObserver((mutations) => {
            let hasNewElements = false;
            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeType === 1) {
                        if (node.tagName === 'rect' && (node.classList.contains('m') || node.classList.contains('image-mapper-shape'))) {
                            processRect(node);
                        }
                        if (node.querySelectorAll) {
                            const newRects = node.querySelectorAll('rect.m, rect.image-mapper-shape');
                            newRects.forEach(rect => processRect(rect));
                        }
                        if (node.tagName === 'image' && node.closest && node.closest('#group-specific-content')) {
                            hasNewElements = true;
                        }
                        if (node.querySelector && node.querySelector('#group-specific-content image')) {
                            hasNewElements = true;
                        }
                    }
                });
            });
            if (hasNewElements) {
                if (!window._dynSizeRaf) {
                    window._dynSizeRaf = requestAnimationFrame(function () {
                        window._dynSizeRaf = null;
                        import('../core/group-loader.js').then(({ updateDynamicSizes }) => {
                            updateDynamicSizes();
                        });
                    });
                }
            }
        });

        observer.observe(mainSvg, { childList: true, subtree: true });
        window.svgObserver = observer;
        console.log('👁️ تم تفعيل مراقب العناصر الجديدة');
    }
}