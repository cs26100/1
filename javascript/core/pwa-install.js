// ====================================
// pwa-install.js - PWA install prompt handling
// ====================================
let _installPrompt = null;
let _installed = false;

export function initPWAInstall() {
    _installed =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        window.navigator.standalone === true;

    if (_installed) {
        console.log('📲 PWA مثبّت بالفعل');
        _notify();
        return;
    }

    window.addEventListener('beforeinstallprompt', (e) => {
        e.preventDefault();
        _installPrompt = e;
        console.log('💡 PWA install prompt جاهز');
        _notify();
    });

    window.addEventListener('appinstalled', () => {
        _installPrompt = null;
        _installed = true;
        console.log('✅ تم تثبيت PWA');
        _notify();
    });
}

export function canInstallPWA() {
    return !!_installPrompt && !_installed;
}

export function isInstalledPWA() {
    return _installed;
}

export async function promptInstall() {
    if (!_installPrompt) return { ok: false, reason: 'no_prompt' };
    try {
        await _installPrompt.prompt();
        const result = await _installPrompt.userChoice;
        const accepted = !!(result && result.outcome === 'accepted');
        _installPrompt = null;
        _notify();
        return { ok: accepted, outcome: result && result.outcome };
    } catch (e) {
        return { ok: false, reason: 'error' };
    }
}

function _notify() {
    try {
        window.dispatchEvent(new CustomEvent('pwa-install-state-changed'));
    } catch (e) {}
}