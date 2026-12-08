// ============================================
// script.js - نقطة الدخول الرئيسية (ES Module)
// ============================================

import { setupBackButton } from './javascript/core/navigation.js';
import { preventInteractionWhenHidden, initWoodUI, updateWelcomeMessages } from './javascript/ui/wood-interface.js';
import { initPDFViewer } from './javascript/ui/pdf-viewer.js';
import { initializeGroup } from './javascript/core/group-loader.js';
import { resetBrowserZoom, setupMouseWheelZoom } from './javascript/core/utils.js';

// زرّين التحديث أعلى صفحة الخشب: 🌐 الموقع + 📱 التطبيق (APK)
const loadUpdater = () => import('./javascript/core/update-checker.js');
document.getElementById('update-btn')?.addEventListener('click', () => {
    loadUpdater().then(({ checkForUpdates }) => checkForUpdates());
});
document.getElementById('app-btn')?.addEventListener('click', () => {
    loadUpdater().then(({ onAppButtonClick }) => onAppButtonClick());
});

// ---------- توست سريع ----------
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

// ---------- ضمان وصول أزرار المجموعات حتى لو initWoodUI فشلت ----------
function ensureGroupButtonsWired() {
    document.querySelectorAll('.group-btn').forEach(btn => {
        if (btn.dataset.wired === '1') return;
        btn.dataset.wired = '1';
        btn.addEventListener('click', () => {
            const group = btn.getAttribute('data-group');
            if (!group) return;
            console.log('👆 اختيار مجموعة (fallback):', group);
            import('./javascript/core/group-loader.js')
                .then(m => m.initializeGroup(group))
                .catch(err => {
                    console.error('❌ initializeGroup:', err);
                    showToast('⚠️ فشل تحميل المجموعة — حاول مرة تانية');
                });
        });
    });
}

// ---------- استرجاع ذكي: لو التحميل التلقائي فشل، ارجع لشاشة الاختيار ----------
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
        await initializeGroup(savedGroup);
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
            cs.zIndex !== 'auto' &&
            parseInt(cs.zIndex) >= 10 &&
            cs.display !== 'none' &&
            cs.visibility !== 'hidden' &&
            cs.opacity !== '0'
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
                        }, 80);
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
                        }, 80);
                    }
                });
            }
        }
    });

    observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['style', 'class'],
        childList: true,
        subtree: true
    });
    console.log('✅ مراقبة z-index مفعّلة');
}

function schedulePeriodicSwUpdate() {
    if (!('serviceWorker' in navigator)) return;
    const tick = () => {
        navigator.serviceWorker.getRegistration()
            .then(r => r && r.update())
            .catch(() => {});
    };
    setInterval(tick, 60 * 60 * 1000);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) tick();
    });
}

document.addEventListener('DOMContentLoaded', async () => {
    // 🔥 الحل السحري: نرفع الراية فوراً هنا، عشان لو النت فصل أو الموديولات اتأخرت، 
    // البانر الأحمر (Fallback) اللي في الـ HTML م يظهرش طالما الكود بدأ يشتغل.
    window.__appBooted = true;
    console.log('✅ script.js تم تحميله بالكامل');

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
                    .then(({ cleanupHover }) => {
                        if (typeof cleanupHover === 'function') cleanupHover();
                    })
                    .catch(err => console.warn('cleanupHover import failed:', err));
            }
        });
    }

    const preloadDone = localStorage.getItem('preload_done');

    if (!preloadDone) {
        document.getElementById('preload-screen')?.classList.remove('hidden');
        import('./javascript/features/preload-game.js')
            .then(({ initPreloadSystem }) => initPreloadSystem())
            .catch(err => console.error('❌ فشل تحميل شاشة الـ preload:', err));
    } else {
        try { setupBackButton(); } catch (e) { console.error('setupBackButton:', e); }
        try { preventInteractionWhenHidden(); } catch (e) { console.error('preventInteractionWhenHidden:', e); }

        try { initWoodUI(); } catch (e) {
            console.error('initWoodUI:', e);
            ensureGroupButtonsWired();
        }

        try { initPDFViewer(); } catch (e) { console.error('initPDFViewer:', e); }
        try { observeZIndexChanges(); } catch (e) {}
        try { updateWelcomeMessages(); } catch (e) {}

        loadUpdater()
            .then(({ initUpdateButtons }) => initUpdateButtons())
            .catch(err => console.warn('⚠️ تعذر تهيئة أزرار التحديث:', err));

        try { setupMouseWheelZoom(); } catch (e) {}

        await autoLoadLastGroup();

        document.addEventListener('contextmenu', (e) => {
            const target = e.target;
            if (target.tagName === 'image' ||
                target.tagName === 'IMG' ||
                target.tagName === 'svg' ||
                target.tagName === 'rect' ||
                target.closest('svg')) {
                e.preventDefault();
                return false;
            }
        });

        schedulePeriodicSwUpdate();
    }
});