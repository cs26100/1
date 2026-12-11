// ============================================
// navigation.js - زر الرجوع وإدارة الشاشات المفتوحة
// ============================================

import { NAV_STATE } from './config.js';
import { currentFolder } from './state.js';
import { isShown } from './utils.js';
import { isNativeApp, getPlugin } from '../features/sync-local.js';

// ---------- مكدّس الحالات ----------
export const navigationHistory = [];

export function pushNavigationState(state, data = {}) {
    navigationHistory.push({ state, data, timestamp: Date.now() });
    console.log(`📍 تم إضافة حالة: ${state}`, data);
}

export function popNavigationState() {
    if (navigationHistory.length > 0) {
        const popped = navigationHistory.pop();
        console.log(`🔙 تم إزالة حالة: ${popped.state}`);
        return popped;
    }
    return null;
}

export function getCurrentNavigationState() {
    return navigationHistory.length > 0 ?
        navigationHistory[navigationHistory.length - 1] :
        null;
}

export function resetNavigationTo(state, data = {}) {
    navigationHistory.length = 0;
    pushNavigationState(state, data);
}

const topState = () => {
    const top = getCurrentNavigationState();
    return top ? top.state : null;
};
const byId = (id) => document.getElementById(id);

// ---------- الطبقات ----------
const layers = [];

export function registerBackLayer(layer) {
    const i = layers.findIndex(l => l.id === layer.id);
    if (i >= 0) layers.splice(i, 1);
    layers.push(layer);
    layers.sort((a, b) => b.priority - a.priority);
}

const isOnMap = () => {
    const sc = byId('scroll-container');
    return !!sc && sc.scrollLeft > 8;
};

function showGroupScreen() {
    const gs = byId('group-selection-screen');
    if (gs) {
        gs.classList.remove('hidden');
        gs.style.display = 'flex';
    }
}

function hideGroupScreen() {
    const gs = byId('group-selection-screen');
    if (gs) {
        gs.classList.add('hidden');
        gs.style.display = 'none';
    }
}

function dropStaleStates() {
    for (let i = 0; i < 20; i++) {
        const top = topState();
        const stale =
            (top === NAV_STATE.PDF_VIEW && !isShown(byId('pdf-preview-popup'))) ||
            (top === NAV_STATE.GROUP_SELECTION && !isShown(byId('group-selection-screen'))) ||
            (top === NAV_STATE.MAP_VIEW && !isOnMap());
        if (!stale) return;
        popNavigationState();
    }
}

registerBackLayer({
    id: 'group-overlay',
    priority: 60,
    isOpen: () => topState() === NAV_STATE.GROUP_SELECTION && isShown(byId('group-selection-screen')),
    close() {
        popNavigationState();
        hideGroupScreen();
    }
});

registerBackLayer({
    id: 'map',
    priority: 50,
    isOpen: () => topState() === NAV_STATE.MAP_VIEW && isOnMap(),
    close() {
        popNavigationState();
        goToWood();
    }
});

registerBackLayer({
    id: 'wood-root',
    priority: 20,
    isOpen: () => topState() === NAV_STATE.WOOD_VIEW && !isShown(byId('group-selection-screen')),
    close() {
        showGroupScreen();
        byId('js-toggle-container')?.classList.add('fully-hidden');
        const sc = byId('scroll-container');
        if (sc) sc.style.display = 'none';
        navigationHistory.length = 0;
    }
});

export function closeTopLayer({ popupsOnly = false } = {}) {
    dropStaleStates();
    for (const layer of layers) {
        if (popupsOnly && !layer.popup) continue;
        let open = false;
        try {
            open = !!layer.isOpen();
        } catch (err) {
            console.warn(`⚠️ فحص الطبقة ${layer.id} فشل:`, err);
        }
        if (!open) continue;
        console.log(`🔙 رجوع: قفل ${layer.id}`);
        try {
            layer.close();
        } catch (err) {
            console.error(`❌ قفل ${layer.id} فشل:`, err);
        }
        return true;
    }
    return false;
}

// ---------- المتصفح ----------
const BASE_STATE = { cs26: 'base' };
const GUARD_STATE = { cs26: 'guard' };
let guardOn = false;
let guardPending = false;

function pushGuard() {
    try {
        history.pushState(GUARD_STATE, '');
        guardOn = true;
    } catch (err) {
        guardOn = false;
    }
}

function armGuardOnFirstGesture() {
    if (guardOn || guardPending) return;
    guardPending = true;
    const events = ['pointerup', 'touchend', 'mouseup', 'click', 'keydown'];
    const arm = () => {
        events.forEach(type => window.removeEventListener(type, arm, true));
        guardPending = false;
        if (!guardOn) pushGuard();
    };
    events.forEach(type => window.addEventListener(type, arm, { capture: true, passive: true }));
}

function onPopState(e) {
    if (!e.state || e.state.cs26 !== 'base') return;
    guardOn = false;
    
    if (closeTopLayer()) {
        pushGuard();
        return;
    }
    
    console.log('📱 لا توجد شاشة مفتوحة - رجوع عادي');
    history.back();
    setTimeout(() => armGuardOnFirstGesture(), 400);
}

// ---------- التطبيق ----------
function hookNativeBackButton() {
    if (!isNativeApp()) return;
    const App = getPlugin('App');
    if (!App || typeof App.addListener !== 'function') return;
    try {
        const registration = App.addListener('backButton', () => {
            let handled = false;
            try {
                handled = closeTopLayer();
            } catch (err) {
                console.error('❌ خطأ في زر الرجوع:', err);
            }
            if (handled) return;
            if (typeof App.exitApp === 'function') App.exitApp();
            else history.back();
        });
        if (registration && typeof registration.catch === 'function') {
            registration.catch(err => console.warn('⚠️ تعذر تسجيل زر الرجوع:', err));
        }
    } catch (err) {
        console.warn('⚠️ تعذر تسجيل زر الرجوع:', err);
    }
}

let setupDone = false;

export function setupBackButton() {
    if (setupDone) return;
    setupDone = true;
    console.log('🔧 إعداد نظام التنقل الخلفي');
    
    try {
        const st = history.state;
        if (st && st.cs26 === 'guard') guardOn = true;
        else if (!st || st.cs26 !== 'base') history.replaceState(BASE_STATE, '');
    } catch (err) { /* history مقفول */ }
    
    window.addEventListener('popstate', onPopState);
    
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeTopLayer({ popupsOnly: true });
    });
    
    hookNativeBackButton();
    armGuardOnFirstGesture();
    
    console.log('✅ نظام التنقل الخلفي جاهز');
}

// ---------- ✅ التمرير الناعم المخصص (مدة أطول + easing) ----------
function smoothScrollTo(container, targetLeft, duration = 900) {
    if (!container) return;
    const startLeft = container.scrollLeft;
    const distance = targetLeft - startLeft;
    if (Math.abs(distance) < 1) return;
    
    // نعطّل smooth behavior لو مفعّل عشان ما يتعارضش مع الـ animation اليدوي
    const prevBehavior = container.style.scrollBehavior;
    container.style.scrollBehavior = 'auto';
    
    const easeInOutCubic = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const startTime = performance.now();
    
    const step = (now) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const eased = easeInOutCubic(progress);
        container.scrollLeft = startLeft + distance * eased;
        if (progress < 1) {
            requestAnimationFrame(step);
        } else {
            container.style.scrollBehavior = prevBehavior;
        }
    };
    requestAnimationFrame(step);
}

// ---------- التنقل بين صفحة الخشب والخريطة ----------
export function goToWood() {
    const scrollContainer = byId('scroll-container');
    if (scrollContainer) {
        const mainSvg = byId('main-svg');
        if (mainSvg) {
            const offset = parseFloat(mainSvg.dataset.woodCenterOffset || '0');
            const viewBox = mainSvg.viewBox.baseVal;
            if (viewBox && viewBox.width > 0) {
                const scale = scrollContainer.scrollWidth / viewBox.width;
                const targetScroll = offset * scale;
                smoothScrollTo(scrollContainer, targetScroll, 900);
            } else {
                smoothScrollTo(scrollContainer, 0, 900);
            }
        } else {
            smoothScrollTo(scrollContainer, 0, 900);
        }
    }
    if (topState() !== NAV_STATE.WOOD_VIEW) {
        pushNavigationState(NAV_STATE.WOOD_VIEW, { folder: currentFolder });
    }
}

export function goToMapEnd() {
    const scrollContainer = byId('scroll-container');
    if (!scrollContainer) return;
    const maxScrollRight = scrollContainer.scrollWidth - scrollContainer.clientWidth;
    smoothScrollTo(scrollContainer, maxScrollRight, 900);
    if (topState() !== NAV_STATE.MAP_VIEW) {
        pushNavigationState(NAV_STATE.MAP_VIEW);
    }
}