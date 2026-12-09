// ============================================
// ui-controls.js - أزرار التحكم والتفاعل
// ============================================

import { NAV_STATE } from '../core/config.js';
import { clearAppCaches, getStaticHexId } from '../core/utils.js';
import { goToWood, pushNavigationState, goToMapEnd } from '../core/navigation.js';
import { GROUP_ACCESS } from '../groups-data.js';

export function applyGroupLocks() {
    const currentHex = getStaticHexId();

    document.querySelectorAll('.group-btn').forEach(btn => {
        const group = btn.getAttribute('data-group');
        const allowedList = GROUP_ACCESS[group];
        const isLocked = Array.isArray(allowedList) && !allowedList.includes(currentHex);

        btn.querySelector('.group-lock')?.remove();
        btn.classList.toggle('locked', isLocked);

        if (isLocked) {
            const lock = document.createElement('div');
            lock.className = 'group-lock';
            lock.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>';
            btn.appendChild(lock);
        }
    });
}

export function setupGroupChangeButton() {
    const changeGroupBtn = document.getElementById('change-group-btn');
    if (changeGroupBtn) {
        changeGroupBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            const groupSelectionScreen = document.getElementById('group-selection-screen');
            if (groupSelectionScreen) {
                groupSelectionScreen.classList.remove('hidden');
                groupSelectionScreen.style.display = 'flex';
            }
            applyGroupLocks();
            goToWood();
            pushNavigationState(NAV_STATE.GROUP_SELECTION);
        });
    }
}

export function setupGroupSelectionButtons() {
    applyGroupLocks();

    document.querySelectorAll('.group-btn').forEach(btn => {
        // ✅ منع تكرار المستمعين لو الدالة اتنادت أكتر من مرة
        if (btn.dataset.wired === '1') return;
        btn.dataset.wired = '1';

        btn.addEventListener('click', async function () {
            const group = this.getAttribute('data-group');
            const currentHex = getStaticHexId();
            const allowedList = GROUP_ACCESS[group];

            if (Array.isArray(allowedList) && !allowedList.includes(currentHex)) {
                alert(`🔒 هذه المجموعة مقفلة.\n\nرقمك (HEX ID): ${currentHex}\n\nتواصل مع المسؤول لتفعيل رقمك والدخول لهذه المجموعة.`);
                return;
            }

            console.log('👆 تم اختيار المجموعة:', group);

            // ✅ محاولة الفتح السريع أولاً (لو فيه كاش)، وإلا المسار العادي
            try {
                const mod = await import('../core/group-loader.js');
                let fastOk = false;
                if (typeof mod.initializeGroupFast === 'function') {
                    fastOk = await mod.initializeGroupFast(group);
                }
                if (!fastOk) {
                    await mod.initializeGroup(group);
                }
            } catch (err) {
                console.error('❌ فشل تحميل المجموعة:', err);
                alert('⚠️ تعذر تحميل المجموعة — حاول مرة تانية');
            }
        });
    });
}

export function setupPreloadButton() {
    const preloadBtn = document.getElementById('preload-btn');
    if (preloadBtn) {
        preloadBtn.addEventListener('click', function (e) {
            e.stopPropagation();
            console.log('🔄 العودة لشاشة التحميل المسبق');
            localStorage.removeItem('preload_done');
            localStorage.removeItem('last_visit_timestamp');
            window.location.reload();
        });
    }
}

export function setupResetButton() {
    const resetBtn = document.getElementById('reset-btn');
    if (resetBtn) {
        resetBtn.addEventListener('click', async function (e) {
            e.stopPropagation();
            const confirmReset = confirm('⚠️ سيتم حذف جميع الملفات المحمية (Cache) وإعادة ضبط الموقع. هل تريد الاستمرار؟');
            if (!confirmReset) return;

            console.log('🧹 بدء التنظيف الشامل...');
            const staticHexId = getStaticHexId();
            localStorage.clear();
            sessionStorage.clear();

            if (staticHexId) {
                localStorage.setItem('static_hex_id', staticHexId);
            }

            await clearAppCaches();
            console.log('📡 الـ SW مسح كاش التطبيق');

            alert('تم مسح الملفات بنجاح. سيتم إعادة تشغيل الموقع الآن.');
            window.location.href = window.location.origin + window.location.pathname + '?v=' + Date.now();
        });
    }
}

export function setupMoveToggleButton() {
    const moveToggle = document.getElementById('move-toggle');
    if (moveToggle) {
        moveToggle.onclick = (e) => {
            e.preventDefault();
            const toggleContainer = document.getElementById('js-toggle-container');
            if (toggleContainer && toggleContainer.classList.contains('top')) {
                toggleContainer.classList.replace('top', 'bottom');
            } else if (toggleContainer) {
                toggleContainer.classList.replace('bottom', 'top');
            }
        };
    }
}

export function setupSearchIcon() {
    const searchIcon = document.getElementById('search-icon');
    if (searchIcon) {
        searchIcon.onclick = (e) => {
            e.preventDefault();
            goToWood();
        };
    }
}

export function setupBackButtonInSVG(getCurrentFolder, setCurrentFolder, updateWoodInterface) {
    const backButtonGroup = document.getElementById('back-button-group');
    if (backButtonGroup) {
        backButtonGroup.onclick = (e) => {
            e.stopPropagation();
            const folder = getCurrentFolder();

            if (folder !== "") {
                console.log('📂 زر SVG: العودة للمجلد الأب');
                const parts = folder.split('/');
                parts.pop();
                setCurrentFolder(parts.join(''));
                updateWoodInterface();
            } else {
                console.log('🗺️ زر SVG: الذهاب لنهاية الخريطة');
                goToMapEnd();
            }
        };
    }
}