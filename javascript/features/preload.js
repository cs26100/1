import { TREE_API_URL } from '../core/config.js';

const STALL_TIMEOUT_MS = 1500;

export function initPreload(onComplete, options = {}) {
    const { skipPrecache = false } = options;
    const preloadScreen = document.getElementById('preload-screen');
    if (!preloadScreen) return;

    const mainIds = [
        'group-selection-screen',
        'js-toggle-container',
        'scroll-container',
        'loading-overlay',
        'eye-toggle-standalone'
    ];
    const savedDisplay = new Map();
    mainIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            savedDisplay.set(el, el.style.display);
            el.style.display = 'none';
        }
    });

    preloadScreen.classList.remove('hidden');

    const progressBar = document.getElementById('progressBar');
    const fileStatus = document.getElementById('fileStatus');
    const continueBtn = document.getElementById('continueBtn');

    if (skipPrecache) {
        if (progressBar) {
            progressBar.style.width = '100%';
            progressBar.textContent = '100%';
        }
        if (fileStatus) fileStatus.textContent = '🎮 جاهز للعب!';
        if (continueBtn) {
            continueBtn.style.display = 'flex';
            continueBtn.onclick = () => {
                preloadScreen.classList.add('hidden');
                savedDisplay.forEach((display, el) => { el.style.display = display; });
                if (typeof window.__stopMiniGame === 'function') {
                    try { window.__stopMiniGame(); } catch (e) {}
                }
            };
        }
        return;
    }

    let finished = false;
    let stallTimer = null;

    function updateProgress(done, total) {
        const percentage = total ? Math.round((done / total) * 100) : 100;
        if (progressBar) {
            progressBar.style.width = percentage + '%';
            progressBar.textContent = percentage + '%';
        }
    }

    function finish(message) {
        if (finished) return;
        finished = true;
        clearTimeout(stallTimer);
        updateProgress(1, 1);
        if (fileStatus) fileStatus.textContent = message;
        if (continueBtn) continueBtn.style.display = 'flex';
        if (typeof onComplete === 'function') onComplete();
    }

    function armStallTimer() {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(
            () => finish('✔ جاهز (التخزين المسبق بيكمّل في الخلفية)'),
            STALL_TIMEOUT_MS
        );
    }

    function onMessage(event) {
        const msg = event.data;
        if (!msg || finished) return;

        if (msg.type === 'PRECACHE_START') {
            armStallTimer();
            if (fileStatus) fileStatus.textContent = `⏳ جاري تحميل: ${msg.file}`;
        } else if (msg.type === 'PRECACHE_PROGRESS') {
            armStallTimer();
            updateProgress(msg.done, msg.total);
            if (fileStatus) fileStatus.textContent = `✔ ${msg.file}`;
        } else if (msg.type === 'PRECACHE_DONE') {
            finish('🎉 اكتمل التحميل!');
        }
    }

    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', onMessage);
        if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
        armStallTimer();

        navigator.serviceWorker.ready
            .then(registration => {
                if (registration.active) {
                    registration.postMessage({ action: 'precache', warm: [TREE_API_URL] });
                }
            }).catch(() => {});
    } else {
        finish('✔ جاهز');
    }

    if (continueBtn) {
        continueBtn.onclick = () => {
            localStorage.setItem('preload_done', 'true');
            localStorage.setItem('last_visit_timestamp', Date.now());
            preloadScreen.classList.add('hidden');
            savedDisplay.forEach((display, el) => { el.style.display = display; });
            window.location.reload();
        };
    }
}