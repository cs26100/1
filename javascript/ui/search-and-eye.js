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

    // ✅ دالة جديدة: تضع الحاوية بحيث تكون العين الداخلية في مكان محدد بالظبط
    const positionContainerByEye = (eyeLeft, eyeTop) => {
        // نصفّر مكان الحاوية عشان نقيس المسافة بين حرف الحاوية وحرف العين الداخلية
        toggleContainer.style.left = '0px';
        toggleContainer.style.top = '0px';
        
        // إجبار المتصفح على إعادة الحساب (Reflow)
        void toggleContainer.offsetWidth; 

        const eyeRect = eyeToggle.getBoundingClientRect();
        const offsetX = eyeRect.left;
        const offsetY = eyeRect.top;

        let containerLeft = eyeLeft - offsetX;
        let containerTop = eyeTop - offsetY;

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
    };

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

    const expandContainer = () => {
        // ✅ بناخد مكان العين المستقلة الأول قبل ما نخفيها
        const standRect = eyeToggleStandalone.getBoundingClientRect();
        
        eyeToggleStandalone.style.display = 'none';
        toggleContainer.style.display = 'flex';
        toggleContainer.style.visibility = 'visible';
        
        // ✅ نستخدم الدالة الجديدة عشان نظبط مكان الحاوية بحيث تطلع من نفس مكان العين
        positionContainerByEye(standRect.left, standRect.top);
        
        savePos(standRect.left + 'px', standRect.top + 'px');
        localStorage.setItem('searchVisible', 'true');
    };

    // استرجاع الحالة الأولى عند تحميل الصفحة
    const savedTop = localStorage.getItem('eyeToggleTop');
    const savedLeft = localStorage.getItem('eyeToggleLeft');
    const searchVisible = localStorage.getItem('searchVisible') !== 'false';
    
    if (searchVisible) {
        toggleContainer.style.display = 'flex';
        toggleContainer.style.visibility = 'visible';
        eyeToggleStandalone.style.display = 'none';
        
        if (savedLeft && savedTop) {
            // ✅ إصلاح: لو الحاوية مفتوحة، نظبط مكانها بناءً على مكان العين المحفوظ
            positionContainerByEye(parseFloat(savedLeft), parseFloat(savedTop));
        } else {
            toggleContainer.style.right = '20px';
            toggleContainer.style.top = '20px';
        }
        
        // حركة التنبيه (Pulse) لأول مرة
        if (!localStorage.getItem('eye_intro_done')) {
            setTimeout(() => {
                eyeToggle.classList.add('attention-pulse');
                setTimeout(() => {
                    eyeToggle.classList.remove('attention-pulse');
                    collapseContainer();
                    localStorage.setItem('eye_intro_done', 'true');
                }, 2500);
            }, 1000);
        }
    } else {
        toggleContainer.style.display = 'none';
        toggleContainer.style.visibility = 'hidden';
        eyeToggleStandalone.style.display = 'flex';
        
        if (savedLeft && savedTop) {
            eyeToggleStandalone.style.left = savedLeft;
            eyeToggleStandalone.style.top = savedTop;
            eyeToggleStandalone.style.right = 'auto';
            eyeToggleStandalone.style.bottom = 'auto';
        } else {
            eyeToggleStandalone.style.top = '20px';
            eyeToggleStandalone.style.right = '20px';
        }
    }
export function setupEyeToggleSystem() {
    const eyeToggle = document.getElementById('eye-toggle');
    const eyeToggleStandalone = document.getElementById('eye-toggle-standalone');
    const searchContainer = document.getElementById('search-container');
    const toggleContainer = document.getElementById('js-toggle-container');
    const moveToggle = document.getElementById('move-toggle');

    if (!eyeToggle || !searchContainer || !toggleContainer || !eyeToggleStandalone) return;

    if (moveToggle) moveToggle.style.display = 'none';

    // تصفير إعدادات الـ CSS الافتراضية لمنع التعارض
    toggleContainer.style.right = 'auto';
    toggleContainer.style.bottom = 'auto';
    eyeToggleStandalone.style.right = 'auto';
    eyeToggleStandalone.style.bottom = 'auto';

    const savePos = (left, top) => {
        localStorage.setItem('eyeToggleLeft', left);
        localStorage.setItem('eyeToggleTop', top);
    };

    const positionContainerByEye = (eyeLeft, eyeTop) => {
        toggleContainer.style.left = '0px';
        toggleContainer.style.top = '0px';
        
        void toggleContainer.offsetWidth; 

        const eyeRect = eyeToggle.getBoundingClientRect();
        const offsetX = eyeRect.left;
        const offsetY = eyeRect.top;

        let containerLeft = eyeLeft - offsetX;
        let containerTop = eyeTop - offsetY;

        const padding = 10;
        const w = toggleContainer.offsetWidth;
        const h = toggleContainer.offsetHeight;
        containerLeft = Math.max(padding, Math.min(containerLeft, window.innerWidth - w - padding));
        containerTop = Math.max(padding, Math.min(containerTop, window.innerHeight - h - padding));

        toggleContainer.style.left = containerLeft + 'px';
        toggleContainer.style.top = containerTop + 'px';
    };

    const collapseContainer = () => {
        const eyeRect = eyeToggle.getBoundingClientRect();
        toggleContainer.style.display = 'none';
        toggleContainer.style.visibility = 'hidden';
        
        eyeToggleStandalone.style.display = 'flex';
        eyeToggleStandalone.style.visibility = 'visible';
        eyeToggleStandalone.style.left = eyeRect.left + 'px';
        eyeToggleStandalone.style.top = eyeRect.top + 'px';
        
        savePos(eyeRect.left + 'px', eyeRect.top + 'px');
        localStorage.setItem('searchVisible', 'false');
    };

    const expandContainer = () => {
        const standRect = eyeToggleStandalone.getBoundingClientRect();
        
        eyeToggleStandalone.style.display = 'none';
        toggleContainer.style.display = 'flex';
        toggleContainer.style.visibility = 'visible';
        
        positionContainerByEye(standRect.left, standRect.top);
        
        savePos(standRect.left + 'px', standRect.top + 'px');
        localStorage.setItem('searchVisible', 'true');
    };

    // ============================================
    // ✅ الحل السحري: إخفاء - حساب - إظهار
    // ============================================
    const savedTop = localStorage.getItem('eyeToggleTop');
    const savedLeft = localStorage.getItem('eyeToggleLeft');
    const searchVisible = localStorage.getItem('searchVisible') !== 'false';
    
    // 1. إخفاء العناصر مؤقتاً باستخدام visibility (عشان المتصفح يقدر يقيس مساحتهم)
    toggleContainer.style.display = 'flex';
    toggleContainer.style.visibility = 'hidden';
    eyeToggleStandalone.style.display = 'flex';
    eyeToggleStandalone.style.visibility = 'hidden';
    
    // 2. نستنى فريم واحد (60 جزء من الثانية) لحد ما المتصفح يجهز الـ DOM
    requestAnimationFrame(() => {
        if (searchVisible) {
            // إظهار الحاوية وإخفاء العين المستقلة
            toggleContainer.style.visibility = 'visible';
            eyeToggleStandalone.style.display = 'none';
            
            if (savedLeft && savedTop) {
                positionContainerByEye(parseFloat(savedLeft), parseFloat(savedTop));
            } else {
                toggleContainer.style.left = '20px';
                toggleContainer.style.top = '20px';
            }

            // حركة التنبيه (Pulse) لأول مرة فقط
            if (!localStorage.getItem('eye_intro_done')) {
                setTimeout(() => {
                    eyeToggle.classList.add('attention-pulse');
                    setTimeout(() => {
                        eyeToggle.classList.remove('attention-pulse');
                        collapseContainer();
                        localStorage.setItem('eye_intro_done', 'true');
                    }, 2500);
                }, 1000);
            }
        } else {
            // إظهار العين المستقلة وإخفاء الحاوية
            toggleContainer.style.display = 'none';
            eyeToggleStandalone.style.visibility = 'visible';
            
            if (savedLeft && savedTop) {
                eyeToggleStandalone.style.left = savedLeft;
                eyeToggleStandalone.style.top = savedTop;
            } else {
                eyeToggleStandalone.style.left = '20px';
                eyeToggleStandalone.style.top = '20px';
            }
        }
    });

    // --- نظام السحب (Pointer Events) ---
    let isDragging = false;
    let startX, startY, startLeft, startTop;
    let dragTarget = null;
    let pointerTarget = null;

    const onPointerDown = (e) => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        
        pointerTarget = e.currentTarget;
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
        }
    };

    const onPointerUp = (e) => {
        if (!pointerTarget) return;
        pointerTarget.releasePointerCapture(e.pointerId);
        document.body.style.userSelect = '';
        
        if (isDragging) {
            if (dragTarget === eyeToggleStandalone) {
                const rect = dragTarget.getBoundingClientRect();
                savePos(rect.left + 'px', rect.top + 'px');
            } else if (dragTarget === toggleContainer) {
                const eyeRect = eyeToggle.getBoundingClientRect();
                savePos(eyeRect.left + 'px', eyeRect.top + 'px');
            }
        } else {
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