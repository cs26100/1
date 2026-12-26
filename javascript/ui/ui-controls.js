// ============================================
// ui-controls.js - أزرار التحكم والتفاعل
// ============================================

import { NAV_STATE } from '../core/config.js';
import { clearAppCaches, getStaticHexId, escapeHTML, getDeviceId } from '../core/utils.js';
import { goToWood, pushNavigationState, goToMapEnd } from '../core/navigation.js';
import { GROUP_ACCESS } from '../groups-data.js';
import { verifyOnline, isOnlineNow, onNetworkChange } from '../core/network.js';
import { PersonalRecord, LeaderboardCache, queueScoreUpload } from '../features/leaderboard-core.js';
import { loadLiveLeaderboard } from '../features/leaderboard-ui.js';
import { hasProfanity, isCurrentUserBanned } from '../core/moderation.js';

export function applyGroupLocks() {
    const currentHex = getStaticHexId();

    document.querySelectorAll('.group-btn').forEach(btn => {
        const group = btn.getAttribute('data-group');
        const allowedList = GROUP_ACCESS[group];
        const isLocked = Array.isArray(allowedList) && allowedList.indexOf(currentHex) === -1;

        var _oldLock = btn.querySelector('.group-lock');
        if (_oldLock) _oldLock.remove();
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
        if (btn.dataset.wired === '1') return;
        btn.dataset.wired = '1';

        btn.addEventListener('click', async function () {
            const group = this.getAttribute('data-group');
            const currentHex = getStaticHexId();
            const allowedList = GROUP_ACCESS[group];

            if (Array.isArray(allowedList) && allowedList.indexOf(currentHex) === -1) {
                alert(`🔒 هذه المجموعة مقفلة.\n\nرقمك (HEX ID): ${currentHex}\n\nتواصل مع المسؤول لتفعيل رقمك والدخول لهذه المجموعة.`);
                return;
            }

            console.log('👆 تم اختيار المجموعة:', group);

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
        preloadBtn.addEventListener('click', async function (e) {
            e.stopPropagation();
            console.log('🎮 فتح اللعبة فقط بدون إعادة تحميل');
            try {
                const mod = await import('../features/preload-game.js');
                await mod.initPreloadSystem({ gameOnly: true });
            } catch (err) {
                console.error('❌ فشل فتح شاشة اللعبة:', err);
            }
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

export function setupNameButton() {
    const handler = async () => {
        if (isCurrentUserBanned()) {
            alert('🚫 لا يمكنك تعديل الاسم.');
            return;
        }

        const current = localStorage.getItem('user_real_name') || '';
        const input = prompt('اكتب اسمك اللي هيظهر في لوحة الصدارة (حتى 30 حرف):', current);
        if (input === null) return;

        const clean = String(input).trim().slice(0, 30);
        if (!clean || clean === 'زائر') {
            alert('اكتب اسم صحيح.');
            return;
        }

        if (hasProfanity(clean)) {
            alert('⚠️ الاسم يحتوي على كلمات غير لائقة. اختر اسمًا آخر.');
            return;
        }

        localStorage.setItem('user_real_name', clean);

        const groupH1 = document.querySelector('#group-selection-screen h1');
        if (groupH1) {
            groupH1.innerHTML = `مرحباً بك يا <span style="color:#ffca28;">${escapeHTML(clean)}</span> إختر جروبك`;
        }
        const loadingH1 = document.querySelector('#loading-content h1');
        if (loadingH1) {
            loadingH1.innerHTML = `أهلاً بك يا <span style="color:#ffca28;">${escapeHTML(clean)}</span>`;
        }

        const score = PersonalRecord.get();
        const deviceId = getDeviceId();
        try {
            if (score > 0) {
                // ✅ تحديث الكاش المحلي بالاسم الجديد
                LeaderboardCache.updateLocalScore(clean, score, deviceId);
                // ✅ حفظ pending (واللي هيحاول يرفعه لوحده)
                queueScoreUpload(clean, score, deviceId);
            }
        } catch (e) {
            console.warn('⚠️ فشل تحديث الاسم في الكاش:', e);
        }

        // ✅ عرض لوحة الصدارة من الكاش المحلي (بدون طلب سحابة)
        const liveList = document.getElementById('liveLeaderboardList');
        const liveStatus = document.getElementById('liveLeaderboardStatus');
        if (liveList) {
            loadLiveLeaderboard(liveList, deviceId, liveStatus);
        }

        alert(`✅ تم حفظ الاسم: ${clean}`);
        window.dispatchEvent(new CustomEvent('cs26:nameChanged', { detail: { name: clean } }));
    };

    const btn1 = document.getElementById('edit-name-btn');
    const btn2 = document.getElementById('edit-name-btn-2');
    if (btn1) btn1.addEventListener('click', handler);
    if (btn2) btn2.addEventListener('click', handler);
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

// ============================================
// ✅ زر فحص النت
// ============================================
let netButtonWired = false;

const NET_STATES = {
    online:   { icon: '🌐',    label: 'ON'  },
    offline:  { icon: '❌️🌐',  label: 'OFF' },
    checking: { icon: '⏳',    label: '...' }
};

export function setupNetCheckButton() {
    const btn = document.getElementById('net-check-btn');
    const rect = document.getElementById('net-check-rect');
    const icon = document.getElementById('net-check-icon');
    const label = document.getElementById('net-check-label');
    if (!btn || !rect || !label) return;

    const applyState = (state) => {
        const cfg = NET_STATES[state] || NET_STATES.offline;

        if (icon) icon.textContent = cfg.icon;
        label.textContent = cfg.label;
        label.style.fill = '#ffffff';

        if (state === 'checking') {
            rect.style.fill = '#ff9800';
            rect.style.stroke = '#ffffff';
            rect.style.strokeWidth = '2';
        } else if (state === 'online') {
            rect.style.fill = '#1b5e20';
            rect.style.stroke = '#a5d6a7';
            rect.style.strokeWidth = '2';
        } else {
            rect.style.fill = '#b71c1c';
            rect.style.stroke = '#ff8a80';
            rect.style.strokeWidth = '2';
        }
    };

    applyState(isOnlineNow() ? 'online' : 'offline');
    onNetworkChange((online) => applyState(online ? 'online' : 'offline'));

    if (netButtonWired) return;
    netButtonWired = true;

    btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        applyState('checking');
        const ok = await verifyOnline({ force: true });
        applyState(ok ? 'online' : 'offline');
    });
}

// ============================================
// 🆕 Fixed controls hover
// ============================================
let fixedControlsHoverWired = false;

export function setupFixedControlsHover() {
    const layer = document.getElementById('fixed-controls-layer');
    if (!layer || fixedControlsHoverWired) return;
    fixedControlsHoverWired = true;

    const TARGET_CX = 512;
    const TARGET_CY = 122;
    const MAX_W = 800;
    const MAX_H = 200;
    const SCALE_THRESHOLD = 1.02;

    const buttons = Array.from(layer.children).filter(
        el => el.tagName === 'g' && el.classList.contains('fc-btn')
    );

    let active = null;

    const applyTransform = (btn) => {
        const visual = btn.querySelector('.fc-visual');
        if (!visual) return;
        let bbox;
        try { bbox = visual.getBBox(); } catch (e) { return; }
        if (!bbox || !bbox.width || !bbox.height) return;

        const cx = bbox.x + bbox.width / 2;
        const cy = bbox.y + bbox.height / 2;
        const scale = Math.min(MAX_W / bbox.width, MAX_H / bbox.height);

        if (scale <= SCALE_THRESHOLD) return;

        const dx = TARGET_CX - cx;
        const dy = TARGET_CY - cy;

        visual.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
    };

    const cleanup = () => {
        if (!active) return;
        const visual = active.querySelector('.fc-visual');
        if (visual) visual.style.transform = '';
        active.classList.remove('fc-active');
        active = null;
        layer.classList.remove('fc-hovering');
    };

    buttons.forEach(btn => {
        btn.addEventListener('mouseenter', () => {
            if (active === btn) return;
            if (active) cleanup();
            active = btn;
            layer.classList.add('fc-hovering');
            btn.classList.add('fc-active');
            applyTransform(btn);
        });
        btn.addEventListener('mouseleave', () => {
            if (active === btn) cleanup();
        });
        btn.addEventListener('click', () => {
            if (active === btn) cleanup();
        });
    });

    layer.addEventListener('mouseleave', () => {
        if (active) cleanup();
    });
}