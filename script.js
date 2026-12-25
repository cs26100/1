// ============================================
// script.js - نقطة الدخول الرئيسية (ES Module)
// ============================================

import './javascript/core/compat.js';
import { setupBackButton } from './javascript/core/navigation.js';
import { preventInteractionWhenHidden, initWoodUI, updateWelcomeMessages } from './javascript/ui/wood-interface.js';
import { initPDFViewer } from './javascript/ui/pdf-viewer.js';
import { initializeGroup } from './javascript/core/group-loader.js';
import { resetBrowserZoom, setupMouseWheelZoom, getStaticHexId } from './javascript/core/utils.js';
import { isCurrentUserBanned, showBanScreen } from './javascript/core/moderation.js';

window.addEventListener('error', (e) => {
    console.error('🔴 Unhandled error:', e.error || e.message);
    try {
        if (typeof UserTracker !== 'undefined' && UserTracker && UserTracker.logActivity) {
            UserTracker.logActivity('JS Error', { message: String(e.message || '').slice(0, 200) });
        }
    } catch (_) {}
});

window.addEventListener('unhandledrejection', (e) => {
    console.error('🔴 Unhandled rejection:', e.reason);
    try {
        if (typeof UserTracker !== 'undefined' && UserTracker && UserTracker.logActivity) {
            var _reasonMsg = (e.reason && e.reason.message) ? e.reason.message : e.reason;
            UserTracker.logActivity('JS Rejection', { message: String(_reasonMsg || '').slice(0, 200) });
        }
    } catch (_) {}
});

const loadUpdater = () => import('./javascript/core/update-checker.js');
var _updateBtn = document.getElementById('update-btn');
if (_updateBtn) _updateBtn.addEventListener('click', () => {
    loadUpdater().then(({ checkForUpdates }) => checkForUpdates());
});
var _appBtn = document.getElementById('app-btn');
if (_appBtn) _appBtn.addEventListener('click', () => {
    loadUpdater().then(({ onAppButtonClick }) => onAppButtonClick());
});

function showToast(text, ms = 5000) {
    let el = document.getElementById('app-toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'app-toast';
        document.body.appendChild(el);
    }
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(showToast._t);
    if (ms) showToast._t = setTimeout(() => el.classList.remove('show'), ms);
}

function ensureGroupButtonsWired() {
    document.querySelectorAll('.group-btn').forEach(btn => {
        if (btn.dataset.wired === '1') return;
        btn.dataset.wired = '1';
        btn.addEventListener('click', async () => {
            const group = btn.getAttribute('data-group');
            if (!group) return;
            console.log('👆 اختيار مجموعة (fallback):', group);
            try {
                const m = await import('./javascript/core/group-loader.js');
                let fastOk = false;
                if (typeof m.initializeGroupFast === 'function') {
                    fastOk = await m.initializeGroupFast(group);
                }
                if (!fastOk) {
                    await m.initializeGroup(group);
                }
            } catch (err) {
                console.error('❌ initializeGroup:', err);
                showToast('⚠️ فشل تحميل المجموعة — حاول مرة تانية');
            }
        });
    });
}

async function autoLoadLastGroup() {
    const preloadDone = localStorage.getItem('preload_done');
    if (!preloadDone) {
        console.log('⏭️ أول زيارة - تخطي التحميل التلقائي');
        ensureGroupButtonsWired();
        return;
    }

    const savedGroup = localStorage.getItem('selectedGroup');
    if (!savedGroup || !/^[A-F]$/.test(savedGroup)) {
        console.log('📋 لا يوجد جروب محفوظ - عرض شاشة الاختيار');
        ensureGroupButtonsWired();
        return;
    }

    console.log(`🚀 تحميل آخر جروب تلقائياً: ${savedGroup}`);
    const groupSelectionScreen = document.getElementById('group-selection-screen');
    if (groupSelectionScreen) groupSelectionScreen.style.display = 'none';

    try {
        const mod = await import('./javascript/core/group-loader.js');
        let fastOk = false;
        if (typeof mod.initializeGroupFast === 'function') {
            fastOk = await mod.initializeGroupFast(savedGroup);
        }
        if (!fastOk) {
            await mod.initializeGroup(savedGroup);
        }
    } catch (err) {
        console.error('❌ فشل التحميل التلقائي:', err);
        if (groupSelectionScreen) {
            groupSelectionScreen.classList.remove('hidden');
            groupSelectionScreen.style.display = 'flex';
        }
        ensureGroupButtonsWired();
        showToast('⚠️ تعذر تحميل المجموعة المحفوظة — اختر مجموعة يدوياً', 8000);
    }
}

function observeZIndexChanges() {
    let zoomTimeout;
    const shouldTriggerReset = (el) => {
        if (!el || !el.style) return false;
        const cs = window.getComputedStyle(el);
        return (
            cs.zIndex !== 'auto' && parseInt(cs.zIndex) >= 10 &&
            cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0'
        );
    };

    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            const target = mutation.target;
            if (mutation.type === 'attributes') {
                if (mutation.attributeName === 'style' || mutation.attributeName === 'class') {
                    if (shouldTriggerReset(target)) {
                        clearTimeout(zoomTimeout);
                        zoomTimeout = setTimeout(() => {
                            console.log('🧠 تغيير z-index / ظهور شاشة → Reset Zoom');
                            resetBrowserZoom();
                        }, 50);
                        break;
                    }
                }
            }
            if (mutation.type === 'childList') {
                mutation.addedNodes.forEach((node) => {
                    if (node.nodeType === 1 && shouldTriggerReset(node)) {
                        clearTimeout(zoomTimeout);
                        zoomTimeout = setTimeout(() => {
                            console.log('🧠 إضافة شاشة جديدة → Reset Zoom');
                            resetBrowserZoom();
                        }, 50);
                    }
                });
            }
        }
    });

    observer.observe(document.body, { attributes: true, attributeFilter: ['style', 'class'], childList: true, subtree: true });
    console.log('✅ مراقبة z-index مفعّلة');
}

function schedulePeriodicSwUpdate() {
    if (!('serviceWorker' in navigator)) return;
    const tick = () => { navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {}); };
    setInterval(tick, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
}

document.addEventListener('DOMContentLoaded', async () => {
    window.__appBooted = true;

    // ✅ ضمان وجود HEX ثم فحص الحظر
    getStaticHexId();
    if (isCurrentUserBanned()) {
        console.log('🚫 المستخدم محظور (فحص فوري)');
        showBanScreen();
        return;
    }

    // ✅ فحص متأخر: بعد ما tracker يولّد fingerprint (لو المستخدم مسح بيانات المتصفح)
    setTimeout(() => {
        if (isCurrentUserBanned()) {
            console.log('🚫 المستخدم محظور (فحص بعد fingerprint)');
            showBanScreen();
        }
    }, 3000);

    console.log('✅ script.js تم تحميله بالكامل');
    try { setupMouseWheelZoom(); } catch (e) {}
    const hoverSwitch = document.getElementById('js-toggle');
    if (hoverSwitch) {
        const savedHoverState = localStorage.getItem('disable_hover');
        if (savedHoverState === 'true') {
            hoverSwitch.checked = false;
            document.body.classList.add('disable-hover');
        }
        hoverSwitch.addEventListener('change', (e) => {
            if (e.target.checked) {
                document.body.classList.remove('disable-hover');
                localStorage.setItem('disable_hover', 'false');
                console.log('✨ تم تفعيل الـ Hover');
            } else {
                document.body.classList.add('disable-hover');
                localStorage.setItem('disable_hover', 'true');
                console.log('🚫 تم إيقاف الـ Hover');
                import('./javascript/features/svg-processor.js')
                    .then(({ cleanupHover }) => { if (typeof cleanupHover === 'function') cleanupHover(); })
                    .catch(err => console.warn('cleanupHover import failed:', err));
            }
        });
    }

    const preloadDone = localStorage.getItem('preload_done');

    if (!preloadDone) {
        var _preloadScreen = document.getElementById('preload-screen');
        if (_preloadScreen) _preloadScreen.classList.remove('hidden');
        import('./javascript/features/preload-game.js')
            .then(({ initPreloadSystem }) => initPreloadSystem())
            .catch(err => console.error('❌ فشل تحميل شاشة الـ preload:', err));
    } else {
        try { setupBackButton(); } catch (e) {}
        try { preventInteractionWhenHidden(); } catch (e) {}
        try { initWoodUI(); } catch (e) { ensureGroupButtonsWired(); }
        try { initPDFViewer(); } catch (e) {}
        try { observeZIndexChanges(); } catch (e) {}
        try { updateWelcomeMessages(); } catch (e) {}

        loadUpdater().then(({ initUpdateButtons }) => initUpdateButtons()).catch(() => {});
        try { setupMouseWheelZoom(); } catch (e) {}

        await autoLoadLastGroup();

        document.addEventListener('contextmenu', (e) => {
            const target = e.target;
            if (target.tagName === 'image' || target.tagName === 'IMG' || target.tagName === 'svg' || target.tagName === 'rect' || target.closest('svg')) {
                e.preventDefault();
                return false;
            }
        });

        schedulePeriodicSwUpdate();

        // 🆕 PWA shortcuts: ?action=search | ?action=update
        try {
            const action = new URLSearchParams(location.search).get('action');
            if (action) {
                try {
                    const u = new URL(location.href);
                    u.searchParams.delete('action');
                    history.replaceState({}, '', u.pathname + (u.search || '') + u.hash);
                } catch (e) {}

                if (action === 'search') {
                    setTimeout(() => {
                        const input = document.getElementById('search-input');
                        const eye = document.getElementById('eye-toggle-standalone');
                        if (eye && !document.body.classList.contains('search-is-open')) {
                            eye.click();
                            setTimeout(() => { if (input) input.focus(); }, 200);
                        } else if (input) {
                            input.focus();
                        }
                    }, 800);
                } else if (action === 'update') {
                    setTimeout(() => {
                        const btn = document.getElementById('update-btn');
                        if (btn) btn.dispatchEvent(new Event('click'));
                    }, 1200);
                }
            }
        } catch (e) {}
    }
});