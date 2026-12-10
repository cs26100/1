// ============================================
// search-and-eye.js - نظام البحث وزر العين
// ============================================

import { normalizeArabic, autoTranslate, debounce, resetBrowserZoom } from '../core/utils.js';
import { goToWood } from '../core/navigation.js';

export function setupSearchInput(updateWoodInterface) {
    const searchInput = document.getElementById('search-input');
    if (!searchInput) return;

    searchInput.onkeydown = (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            if (typeof trackSearch === 'function') trackSearch(searchInput.value);
            goToWood();
        }
    };

    searchInput.addEventListener('input', debounce(function (e) {
        const mainSvg = document.getElementById('main-svg');
        if (!mainSvg) return;

        const query = normalizeArabic(e.target.value);
        const isEmptySearch = query.length === 0;

        mainSvg.querySelectorAll('rect.m:not(.list-item)').forEach(rect => {
            const href = rect.getAttribute('data-href') || '';
            const fullText = rect.getAttribute('data-full-text') || '';
            const fileName = href !== '#' ? href.split('/').pop() : '';
            const autoArabic = autoTranslate(fileName);

            const label = rect.parentNode.querySelector(`.rect-label[data-original-for='${rect.dataset.href}']`);
            const bg = rect.parentNode.querySelector(`.label-bg[data-original-for='${rect.dataset.href}']`);

            if (href === '#') {
                rect.style.display = 'none';
                if (label) label.style.display = 'none';
                if (bg) bg.style.display = 'none';
                return;
            }

            if (!isEmptySearch) {
                const combinedText = normalizeArabic(fullText + " " + fileName + " " + autoArabic);
                const isMatch = combinedText.includes(query);
                rect.style.display = isMatch ? '' : 'none';
                if (label) label.style.display = rect.style.display;
                if (bg) bg.style.display = rect.style.display;
            } else {
                rect.style.display = '';
                if (label) label.style.display = '';
                if (bg) bg.style.display = '';
            }
        });

        updateWoodInterface();
    }, 150));
}

export function setupEyeToggleSystem() {
    const eyeToggle = document.getElementById('eye-toggle');
    const eyeToggleStandalone = document.getElementById('eye-toggle-standalone');
    const searchContainer = document.getElementById('search-container');
    const toggleContainer = document.getElementById('js-toggle-container');
    const moveToggle = document.getElementById('move-toggle');

    if (!eyeToggle || !searchContainer || !toggleContainer || !eyeToggleStandalone) return;

    // إخفاء زر (فوق/تحت) القديم لأننا هنعمل سحب حر
    if (moveToggle) moveToggle.style.display = 'none';

    // دوال حفظ واسترجاع المكان
    const savePos = (left, top) => {
        localStorage.setItem('eyeToggleLeft', left);
        localStorage.setItem('eyeToggleTop', top);
    };

    const applyPos = (el, left, top) => {
        if (left && top) {
            el.style.left = left;
            el.style.top = top;
            el.style.right = 'auto';
            el.style.bottom = 'auto';
        } else {
            el.style.top = '20px';
            el.style.right = '20px';
            el.style.left = 'auto';
            el.style.bottom = 'auto';
        }
    };

    // إخفاء الحاوية الكبيرة وظهور العين
    const collapseContainer = () => {
        const eyeRect = eyeToggle.getBoundingClientRect();
        toggleContainer.style.display = 'none';
        toggleContainer.style.visibility = 'hidden';
        
        eyeToggleStandalone.style.display = 'flex';
        eyeToggleStandalone.style.left = eyeRect.left + 'px';
        eyeToggleStandalone.style.top = eyeRect.top + 'px';
        eyeToggleStandalone.style.right = 'auto';
        eyeToggleStandalone.style.bottom = 'auto';
        
        savePos(eyeRect.left + 'px', eyeRect.top + 'px');
        localStorage.setItem('searchVisible', 'false');
    };

    // إخفاء العين وظهور الحاوية الكبيرة (تنبثق من نفس مكان العين)
    const expandContainer = () => {
        eyeToggleStandalone.style.display = 'none';
        toggleContainer.style.display = 'flex';
        toggleContainer.style.visibility = 'visible';
        
        toggleContainer.style.left = '0px';
        toggleContainer.style.top = '0px';
        
        const eyeRect = eyeToggle.getBoundingClientRect();
        const offsetX = eyeRect.left;
        const offsetY = eyeRect.top;
        
        const standRect = eyeToggleStandalone.getBoundingClientRect();
        let containerLeft = standRect.left - offsetX;
        let containerTop = standRect.top - offsetY;
        
        // منع الحاوية من الخروج عن حدود الشاشة
        const padding = 10;
        const w = toggleContainer.offsetWidth;
        const h = toggleContainer.offsetHeight;
        containerLeft = Math.max(padding, Math.min(containerLeft, window.innerWidth - w - padding));
        containerTop = Math.max(padding, Math.min(containerTop, window.innerHeight - h - padding));
        
        toggleContainer.style.left = containerLeft + 'px';
        toggleContainer.style.top = containerTop + 'px';
        toggleContainer.style.right = 'auto';
        toggleContainer.style.bottom = 'auto';
        
        const newEyeRect = eyeToggle.getBoundingClientRect();
        savePos(newEyeRect.left + 'px', newEyeRect.top + 'px');
        
        localStorage.setItem('searchVisible', 'true');
    };

    // استرجاع الحالة الأولى
    const savedTop = localStorage.getItem('eyeToggleTop');
    const savedLeft = localStorage.getItem('eyeToggleLeft');
    const searchVisible = localStorage.getItem('searchVisible') !== 'false';
    
    if (searchVisible) {
        applyPos(toggleContainer, savedLeft, savedTop);
        toggleContainer.style.display = 'flex';
        toggleContainer.style.visibility = 'visible';
        eyeToggleStandalone.style.display = 'none';
        
        // ✨ حركة التنبيه (Pulse) وإخفاء تلقائي لأول مرة فقط
        if (!localStorage.getItem('eye_intro_done')) {
            setTimeout(() => {
                eyeToggle.classList.add('attention-pulse');
                setTimeout(() => {
                    eyeToggle.classList.remove('attention-pulse');
                    collapseContainer();
                    localStorage.setItem('eye_intro_done', 'true');
                }, 2500); // تنبيه لمدة 2.5 ثانية
            }, 1000); // يبدأ بعد ثانية من فتح الصفحة
        }
    } else {
        applyPos(eyeToggleStandalone, savedLeft, savedTop);
        toggleContainer.style.display = 'none';
        toggleContainer.style.visibility = 'hidden';
        eyeToggleStandalone.style.display = 'flex';
    }

    // --- نظام السحب (Pointer Events) ---
    let isDragging = false;
    let startX, startY, startLeft, startTop;
    let dragTarget = null;
    let pointerTarget = null;

    const onPointerDown = (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        
        pointerTarget = e.currentTarget;
        // لو سحبنا من العين اللي جوه الحاوية، يبقى بنسحب الحاوية كلها
        dragTarget = (pointerTarget === eyeToggle) ? toggleContainer : eyeToggleStandalone;
        
        const rect = dragTarget.getBoundingClientRect();
        startX = e.clientX;
        startY = e.clientY;
        startLeft = rect.left;
        startTop = rect.top;
        
        isDragging = false;
        pointerTarget.setPointerCapture(e.pointerId);
        document.body.style.userSelect = 'none';
    };

    const onPointerMove = (e) => {
        if (!pointerTarget) return;
        
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        
        if (!isDragging && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
            isDragging = true;
        }
        
        if (isDragging) {
            e.preventDefault();
            let newLeft = startLeft + dx;
            let newTop = startTop + dy;
            
            const padding = 10;
            const w = dragTarget.offsetWidth;
            const h = dragTarget.offsetHeight;
            const maxW = window.innerWidth - w - padding;
            const maxH = window.innerHeight - h - padding;
            
            newLeft = Math.max(padding, Math.min(newLeft, maxW));
            newTop = Math.max(padding, Math.min(newTop, maxH));
            
            dragTarget.style.left = newLeft + 'px';
            dragTarget.style.top = newTop + 'px';
            dragTarget.style.right = 'auto';
            dragTarget.style.bottom = 'auto';
        }
    };

    const onPointerUp = (e) => {
        if (!pointerTarget) return;
        pointerTarget.releasePointerCapture(e.pointerId);
        document.body.style.userSelect = '';
        
        if (isDragging) {
            const rect = dragTarget.getBoundingClientRect();
            savePos(rect.left + 'px', rect.top + 'px');
        } else {
            // لو مفيش سحب يبقى ده مجرد كليك
            if (pointerTarget === eyeToggleStandalone) {
                expandContainer();
            } else if (pointerTarget === eyeToggle) {
                collapseContainer();
            }
        }
        
        pointerTarget = null;
        dragTarget = null;
        isDragging = false;
    };

    eyeToggle.addEventListener('pointerdown', onPointerDown);
    eyeToggle.addEventListener('pointermove', onPointerMove);
    eyeToggle.addEventListener('pointerup', onPointerUp);
    
    eyeToggleStandalone.addEventListener('pointerdown', onPointerDown);
    eyeToggleStandalone.addEventListener('pointermove', onPointerMove);
    eyeToggleStandalone.addEventListener('pointerup', onPointerUp);
}