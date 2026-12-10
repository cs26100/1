// ============================================
// scroll-system.js - نظام التمرير الرأسي
// ============================================

let teardownPrevious = null;

export function addScrollSystem(scrollContainerGroup, scrollContent, separatorGroup, maxScroll, totalContentHeight, totalPages = 1) {
    if (teardownPrevious) {
        teardownPrevious();
        teardownPrevious = null;
    }

    let scrollOffset = 0;

    if (maxScroll <= 0) return;

    const listeners = new AbortController();
    teardownPrevious = () => listeners.abort();
    const onDocument = (type, handler, options) =>
        document.addEventListener(type, handler, { ...options, signal: listeners.signal });

    const viewHeight = 2000;
    const handleHeight = Math.max(80, (viewHeight / totalContentHeight) * viewHeight);
    const handles = [];

    const scrollBarGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
    scrollBarGroup.setAttribute("class", "scroll-bar-group");

    for (let p = 0; p < totalPages; p++) {
        const pageX = p * 1024;

        const scrollBarBg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        scrollBarBg.setAttribute("x", 910 + pageX);
        scrollBarBg.setAttribute("y", "250");
        scrollBarBg.setAttribute("width", "12");
        scrollBarBg.setAttribute("height", viewHeight.toString());
        scrollBarBg.setAttribute("rx", "6");
        scrollBarBg.style.fill = "rgba(255,255,255,0.1)";

        const scrollBarHandle = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        scrollBarHandle.setAttribute("x", 908 + pageX);
        scrollBarHandle.setAttribute("y", "250");
        scrollBarHandle.setAttribute("width", "16");
        scrollBarHandle.setAttribute("height", handleHeight);
        scrollBarHandle.setAttribute("rx", "8");
        scrollBarHandle.style.fill = "#ffca28";
        scrollBarHandle.style.cursor = "grab";
        scrollBarHandle.setAttribute("class", "scroll-handle");
        
        handles.push(scrollBarHandle);

        scrollBarHandle.addEventListener('mousedown', (e) => {
            dragState.active = true;
            dragState.startY = e.clientY;
            dragState.startOffset = scrollOffset;
            dragState.moved = false;
            dragState.isHandleDrag = true;
            scrollBarHandle.style.cursor = 'grabbing';
            e.preventDefault();
            e.stopPropagation();
        });

        scrollBarHandle.addEventListener('touchstart', (e) => {
            if (cancelDragIfMultiTouch(e)) return;
            dragState.active = true;
            dragState.startY = e.touches[0].clientY;
            dragState.startOffset = scrollOffset;
            dragState.moved = false;
            dragState.isHandleDrag = true;
            e.stopPropagation();
        }, { passive: true });

        scrollBarGroup.appendChild(scrollBarBg);
        scrollBarGroup.appendChild(scrollBarHandle);
    }

    function updateScroll(newOffset) {
        scrollOffset = Math.max(0, Math.min(maxScroll, newOffset));
        scrollContent.setAttribute("transform", `translate(0, ${-scrollOffset})`);
        separatorGroup.setAttribute("transform", `translate(0, ${-scrollOffset})`);
        
        const scrollRatio = scrollOffset / maxScroll;
        const handleY = 250 + scrollRatio * (viewHeight - handleHeight);
        
        // تحديث كل المؤشرات في كل الصفحات
        handles.forEach(h => h.setAttribute("y", handleY));
    }

    const dragOverlay = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    dragOverlay.setAttribute("x", "120");
    dragOverlay.setAttribute("y", "250");
    dragOverlay.setAttribute("width", "800");
    dragOverlay.setAttribute("height", viewHeight.toString());
    dragOverlay.setAttribute("fill", "transparent");
    dragOverlay.style.cursor = "grab";
    dragOverlay.setAttribute("class", "drag-overlay");

    let dragState = {
        active: false,
        startY: 0,
        startOffset: 0,
        moved: false,
        threshold: 8
    };

    function getSvgScaleY() {
        const mainSvg = document.getElementById('main-svg');
        if (!mainSvg) return 1;
        const bbox = mainSvg.getBoundingClientRect();
        const viewBox = mainSvg.viewBox.baseVal;
        if (!viewBox || viewBox.height === 0) return 1;
        return bbox.height / viewBox.height;
    }

    // ==================== MOUSE ====================
    dragOverlay.addEventListener('mousedown', (e) => {
        dragState.active = true;
        dragState.startY = e.clientY;
        dragState.startOffset = scrollOffset;
        dragState.moved = false;
        dragOverlay.style.cursor = 'grabbing';
        e.preventDefault();
    });

    onDocument('mousemove', (e) => {
        if (!dragState.active) return;
        const deltaY = e.clientY - dragState.startY;

        if (Math.abs(deltaY) >= dragState.threshold) {
            dragState.moved = true;
        }

        if (dragState.moved) {
            if (dragState.isHandleDrag) {
                const ratio = deltaY / (viewHeight - handleHeight);
                updateScroll(dragState.startOffset + ratio * maxScroll);
            } else {
                const scaleY = getSvgScaleY();
                const svgDeltaY = deltaY / scaleY;
                updateScroll(dragState.startOffset - svgDeltaY);
            }
        }
    });

    onDocument('mouseup', (e) => {
        if (!dragState.active) return;

        if (!dragState.moved) {
            dragOverlay.style.pointerEvents = 'none';
            const target = document.elementFromPoint(e.clientX, e.clientY);
            if (target && target !== dragOverlay) {
                target.dispatchEvent(new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    clientX: e.clientX,
                    clientY: e.clientY
                }));
            }
            setTimeout(() => { dragOverlay.style.pointerEvents = ''; }, 50);
        }

        dragState.active = false;
        dragState.moved = false;
        dragState.isHandleDrag = false;
        dragOverlay.style.cursor = 'grab';
    });

    // ==================== TOUCH ====================
    const cancelDragIfMultiTouch = (e) => {
        if (e.touches.length < 2) return false;
        dragState.active = false;
        dragState.moved = false;
        dragState.isHandleDrag = false;
        return true;
    };

    dragOverlay.addEventListener('touchstart', (e) => {
        if (cancelDragIfMultiTouch(e)) return;
        dragState.active = true;
        dragState.startY = e.touches[0].clientY;
        dragState.startOffset = scrollOffset;
        dragState.moved = false;
        dragState.isHandleDrag = false;
    }, { passive: true });

    onDocument('touchmove', (e) => {
        if (!dragState.active) return;
        if (cancelDragIfMultiTouch(e)) return;
        const deltaY = e.touches[0].clientY - dragState.startY;

        if (Math.abs(deltaY) >= dragState.threshold) {
            dragState.moved = true;
        }

        if (dragState.moved) {
            if (dragState.isHandleDrag) {
                const ratio = deltaY / (viewHeight - handleHeight);
                updateScroll(dragState.startOffset + ratio * maxScroll);
            } else {
                const scaleY = getSvgScaleY();
                const svgDeltaY = deltaY / scaleY;
                updateScroll(dragState.startOffset - svgDeltaY);
            }
            e.preventDefault();
        }
    }, { passive: false });

    onDocument('touchend', (e) => {
        if (!dragState.active) return;

        if (!dragState.moved) {
            dragOverlay.style.pointerEvents = 'none';
            const touch = e.changedTouches[0];
            const target = document.elementFromPoint(touch.clientX, touch.clientY);
            if (target && target !== dragOverlay) {
                target.dispatchEvent(new MouseEvent('click', {
                    bubbles: true,
                    cancelable: true,
                    clientX: touch.clientX,
                    clientY: touch.clientY
                }));
            }
            setTimeout(() => { dragOverlay.style.pointerEvents = ''; }, 100);
        }

        dragState.active = false;
        dragState.moved = false;
        dragState.isHandleDrag = false;
    }, { passive: true });

    // ==================== عجلة الماوس ====================
    scrollContainerGroup.addEventListener('wheel', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const deltaPx = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        updateScroll(scrollOffset + deltaPx);
    }, { passive: false });

    scrollContainerGroup.appendChild(dragOverlay);
    scrollContainerGroup.appendChild(scrollBarGroup);
}