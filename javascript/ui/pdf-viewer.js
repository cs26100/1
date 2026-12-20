// ============================================
// pdf-viewer.js - معاينة PDF وفتحه بطرق متعددة
// ============================================
console.log('%c[pdf-viewer] v2.1 — image fallback + pdfjs fallback', 'color:#0f0;font-weight:bold');

import { NAV_STATE } from '../core/config.js';
import { pushNavigationState, popNavigationState, getCurrentNavigationState, registerBackLayer } from '../core/navigation.js';
import { resetBrowserZoom, resetBrowserZoomForOpen, restoreZoomAfterReturn, getThumbUrl, resetSvgZoom, rawFileUrl, isShown } from '../core/utils.js';
import { isNativeApp, syncAndOpenFile } from '../features/sync-local.js';

export let currentPreviewItem = null;

const PDFJS_VERSION = '3.11.174';
const PDFJS_BASES = [
    `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/`,
    `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/`
];
const PDFJS_CMAPS = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/cmaps/`;
const PDFJS_LOAD_TIMEOUT_MS = 8000;
let pdfJsPromise = null;
let currentLoadingTask = null;

const isBrowserImage = (path) => /\.(png|jpe?g|webp|gif)$/i.test(path);

function loadScriptWithTimeout(src, timeoutMs) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.crossOrigin = 'anonymous';
        let done = false;
        const finish = (ok, err) => {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (ok) resolve();
            else { script.remove(); reject(err || new Error('PDF.js غير محمل')); }
        };
        const timer = setTimeout(() => finish(false, new Error('PDF.js timeout')), timeoutMs);
        script.onload = () => finish(true);
        script.onerror = () => finish(false, new Error('PDF.js غير محمل'));
        document.head.appendChild(script);
    });
}

export function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    if (!pdfJsPromise) {
        pdfJsPromise = (async () => {
            let lastErr = null;
            for (const base of PDFJS_BASES) {
                try {
                    await loadScriptWithTimeout(base + 'pdf.min.js', PDFJS_LOAD_TIMEOUT_MS);
                    if (window.pdfjsLib) {
                        window.pdfjsLib.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.js';
                        return window.pdfjsLib;
                    }
                } catch (e) {
                    lastErr = e;
                    console.warn('⚠️ محاولة تحميل PDF.js فشلت من:', base, e.message);
                }
            }
            throw lastErr || new Error('PDF.js غير محمل');
        })().catch(err => {
            pdfJsPromise = null;
            throw err;
        });
    }
    return pdfJsPromise;
}

function abortCurrentLoading() {
    if (!currentLoadingTask) return;
    try { currentLoadingTask.destroy(); } catch (e) {}
    currentLoadingTask = null;
}

async function loadPdfDocument(url) {
    const pdfjs = await ensurePdfJs();
    const loadingTask = pdfjs.getDocument({
        url, cMapUrl: PDFJS_CMAPS, cMapPacked: true,
        disableRange: true, disableStream: true, disableAutoFetch: true
    });
    currentLoadingTask = loadingTask;
    try { return await loadingTask.promise; }
    finally { if (currentLoadingTask === loadingTask) currentLoadingTask = null; }
}

function loadImage(url) {
    return new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

const previewErrorMessage = (error) =>
    error && error.name === 'MissingPDFException' ? '❌ الملف غير موجود' : '❌ فشل التحميل';

// ✅ يتحمل ?v=... و #... في الآخر
const isPdfPath = (path) => /\.pdf(?:[?#].*)?$/i.test(String(path || '').trim());
const NO_PREVIEW_TEXT = '📎 لا توجد معاينة لهذا النوع من الملفات';

let previewToken = 0;
let methodToken = 0;

export async function showPDFPreview(item) {
    if (!item || !item.path) return;
    if (isNativeApp()) { openOnDevice(item); return; }

    resetBrowserZoom();
    resetSvgZoom();

    const popup = document.getElementById('pdf-preview-popup');
    const canvas = document.getElementById('preview-canvas');
    const loading = document.getElementById('preview-loading');
    const filenameEl = document.getElementById('preview-filename');
    if (!popup || !canvas) return;

    currentPreviewItem = item;
    const fileName = item.path.split('/').pop();
    const url = rawFileUrl(item.path);

    popup.classList.remove('hidden');
    popup.style.display = 'flex';

    if (filenameEl) filenameEl.textContent = fileName.length > 30 ? fileName.substring(0, 27) + '...' : fileName;
    // ✅ reset النص في كل مرة
    if (loading) {
        loading.classList.remove('hidden');
        loading.style.display = 'block';
        loading.textContent = 'جاري تحضير المعاينة...';
    }
    canvas.style.display = 'none';
    const oldImg = popup.querySelector('img[alt^="معاينة"]');
    if (oldImg) oldImg.remove();

    const topNav = getCurrentNavigationState();
    if (!topNav || topNav.state !== NAV_STATE.PDF_VIEW) {
        pushNavigationState(NAV_STATE.PDF_VIEW, { path: item.path, isPreview: true });
    }

    const token = ++previewToken;
    let pdf = null;

    try {
        let imgData = null;

        if (isBrowserImage(item.path)) {
            const rawImg = await loadImage(url);
            if (rawImg) imgData = url;
        }

        if (!imgData) {
            const thumbUrl = getThumbUrl(item.path);
            const thumbImg = thumbUrl ? await loadImage(thumbUrl) : null;
            if (thumbImg) imgData = thumbImg.src;
        }

        if (!imgData) {
            if (!isPdfPath(item.path)) {
                if (loading) loading.textContent = NO_PREVIEW_TEXT;
                return;
            }
            pdf = await loadPdfDocument(url);
            if (!pdf) return;
            const page = await pdf.getPage(1);
            const viewport = page.getViewport({ scale: 2.0 });
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
            context.fillStyle = 'white';
            context.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: context, viewport, enableWebGL: false, renderInteractiveForms: false }).promise;
            imgData = canvas.toDataURL('image/png', 1.0);
        }

        if (token !== previewToken) return;

        const previewImg = document.createElement('img');
        previewImg.crossOrigin = 'anonymous';
        previewImg.src = imgData;
        previewImg.style.cssText =
            'width:100%;height:100%;display:block;object-fit:contain;' +
            'object-position:center;box-shadow:0 4px 8px rgba(0,0,0,0.2);' +
            'border-radius:4px;background:#000;';
        previewImg.alt = `معاينة ${fileName}`;
        canvas.parentNode.appendChild(previewImg);

        if (loading) { loading.classList.add('hidden'); loading.style.display = 'none'; }

    } catch (error) {
        if (token !== previewToken) return;
        if (error && /destroyed|cancell?ed/i.test(String(error.message || error.name))) return;
        console.error('❌ خطأ في المعاينة:', error);
        if (loading) loading.textContent = previewErrorMessage(error);
        const errorMsg = document.createElement('div');
        errorMsg.className = 'preview-error-msg';
        errorMsg.style.cssText = 'color:#ff4d4d;padding:20px;text-align:center;';
        errorMsg.textContent = 'تعذر تحميل المعاينة.';
        canvas.parentNode.appendChild(errorMsg);
        if (loading) loading.classList.add('hidden');
    } finally {
        if (pdf && typeof pdf.destroy === 'function') try { pdf.destroy(); } catch (e) {}
    }
}

export function closePDFPreview() {
    previewToken++;
    abortCurrentLoading();
    const popup = document.getElementById('pdf-preview-popup');
    const canvas = document.getElementById('preview-canvas');
    if (popup) { popup.classList.add('hidden'); popup.style.display = 'none'; }
    if (canvas) {
        const context = canvas.getContext('2d');
        context.clearRect(0, 0, canvas.width, canvas.height);
        const parent = canvas.parentNode;
        parent.querySelector('img[alt^="معاينة"]')?.remove();
        parent.querySelector('.preview-error-msg')?.remove();
    }
    currentPreviewItem = null;
    const topAfter = getCurrentNavigationState();
    if (topAfter && topAfter.state === NAV_STATE.PDF_VIEW) popNavigationState();
}

export function showOpenOptions(item) {
    resetBrowserZoom();
    resetSvgZoom();

    const popup = document.getElementById('open-method-popup');
    const canvas = document.getElementById('method-preview-canvas');
    const loading = document.getElementById('method-loading');
    const filenameEl = document.getElementById('method-filename');

    currentPreviewItem = item;
    const fileName = item.path.split('/').pop();
    const url = rawFileUrl(item.path);

    popup.classList.remove('hidden');
    popup.style.display = 'flex';

    if (filenameEl) filenameEl.textContent = fileName.length > 40 ? fileName.substring(0, 37) + '...' : fileName;
    // ✅ reset نص التحميل في كل مرة (ده كان سبب ظهور "لا توجد معاينة" القديمة)
    if (loading) {
        loading.classList.remove('hidden');
        loading.style.display = 'block';
        loading.textContent = '⏳ جاري التحميل...';
    }
    if (canvas) canvas.style.display = 'none';

    if (canvas) {
        const token = ++methodToken;
        (async () => {
            let pdf = null;
            try {
                const thumbUrl = getThumbUrl(item.path);
                const thumbImg = thumbUrl ? await loadImage(thumbUrl) : null;

                if (thumbImg) {
                    if (token !== methodToken) return;
                    canvas.width = thumbImg.naturalWidth;
                    canvas.height = thumbImg.naturalHeight;
                    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
                    ctx.fillStyle = 'white';
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(thumbImg, 0, 0);
                } else if (isBrowserImage(item.path)) {
                    const rawImg = await loadImage(url);
                    if (!rawImg) { if (loading) loading.textContent = NO_PREVIEW_TEXT; return; }
                    if (token !== methodToken) return;
                    const maxDim = 1600;
                    let w = rawImg.naturalWidth, h = rawImg.naturalHeight;
                    if (w > maxDim || h > maxDim) {
                        const scale = maxDim / Math.max(w, h);
                        w = Math.round(w * scale);
                        h = Math.round(h * scale);
                    }
                    canvas.width = w;
                    canvas.height = h;
                    const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
                    ctx.fillStyle = 'white';
                    ctx.fillRect(0, 0, w, h);
                    ctx.drawImage(rawImg, 0, 0, w, h);
                } else {
                    if (!isPdfPath(item.path)) {
                        if (loading) loading.textContent = NO_PREVIEW_TEXT;
                        return;
                    }
                    pdf = await loadPdfDocument(url);
                    if (!pdf) return;
                    const page = await pdf.getPage(1);
                    if (token !== methodToken) return;
                    const viewport = page.getViewport({ scale: 1.5 });
                    canvas.width = viewport.width;
                    canvas.height = viewport.height;
                    const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
                    context.fillStyle = 'white';
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    await page.render({ canvasContext: context, viewport }).promise;
                }

                if (token !== methodToken) return;
                if (loading) { loading.classList.add('hidden'); loading.style.display = 'none'; }
                canvas.style.display = 'block';
            } catch (error) {
                if (token !== methodToken) return;
                if (error && /destroyed|cancell?ed/i.test(String(error.message || error.name))) return;
                console.error('❌ خطأ في المعاينة المصغرة:', error);
                if (loading) loading.textContent = previewErrorMessage(error);
            } finally {
                if (pdf && typeof pdf.destroy === 'function') try { pdf.destroy(); } catch (e) {}
            }
        })();
    }
}

export function closeOpenOptions() {
    methodToken++;
    abortCurrentLoading();
    const popup = document.getElementById('open-method-popup');
    if (popup) { popup.classList.add('hidden'); popup.style.display = 'none'; }
}

export function openWithDrive(item) {
    if (!item) return;
    resetBrowserZoom(); resetSvgZoom();
    const url = rawFileUrl(item.path);
    const driveUrl = `https://drive.google.com/viewerng/viewer?embedded=true&url=${encodeURIComponent(url)}`;
    window.open(driveUrl, '_blank', 'noopener,noreferrer');
    if (typeof trackSvgOpen === 'function') trackSvgOpen(item.path);
    closeOpenOptions();
}

export function openWithBrowser(item) {
    if (!item) return;
    resetBrowserZoom(); resetSvgZoom();
    const url = rawFileUrl(item.path);
    const a = document.createElement('a');
    a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    if (typeof trackSvgOpen === 'function') trackSvgOpen(item.path);
    closeOpenOptions();
}

let toastEl = null, toastTimer = null;
function hideToast() { clearTimeout(toastTimer); if (toastEl) toastEl.classList.remove('show'); }
function showToast(text, ms = 3000) {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.id = 'app-toast'; document.body.appendChild(toastEl); }
    clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.classList.add('show');
    if (ms) toastTimer = setTimeout(hideToast, ms);
}

let deviceOpenBusy = false;
export async function openOnDevice(item) {
    if (!item || !item.path || deviceOpenBusy) return;
    deviceOpenBusy = true;
    resetSvgZoom();
    showToast('⏳ جاري فتح الملف...', 0);
    try {
        const result = await syncAndOpenFile(item.path);
        if (result.ok) {
            hideToast();
            restoreZoomAfterReturn();
            if (typeof trackSvgOpen === 'function') trackSvgOpen(item.path);
        } else {
            showToast(result.message || 'تعذر فتح الملف', 6000);
        }
    } catch (err) {
        console.error('❌ openOnDevice:', err);
        showToast('تعذر فتح الملف على الجهاز', 6000);
    } finally {
        deviceOpenBusy = false;
    }
}

export function smartOpen(item) {
    if (!item || !item.path) return;
    if (isNativeApp()) { openOnDevice(item); return; }
    if (isBrowserImage(item.path)) { openWithBrowser(item); return; }
    showOpenOptions(item);
}

export function initPDFViewer() {
    const closePreviewBtn = document.getElementById('preview-close-btn');
    const openFromPreviewBtn = document.getElementById('preview-open-btn');
    const previewPopup = document.getElementById('pdf-preview-popup');
    if (closePreviewBtn) closePreviewBtn.addEventListener('click', (e) => { e.stopPropagation(); closePDFPreview(); });
    if (openFromPreviewBtn) openFromPreviewBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (currentPreviewItem) {
            const item = currentPreviewItem;
            closePDFPreview();
            if (isNativeApp()) {
                openOnDevice(item);
            } else if (isBrowserImage(item.path)) {
                openWithBrowser(item);
            } else {
                setTimeout(() => showOpenOptions(item), 50);
            }
        }
    });
    if (previewPopup) previewPopup.addEventListener('click', (e) => { if (e.target === previewPopup) closePDFPreview(); });

    const methodPopup = document.getElementById('open-method-popup');
    const methodCloseBtn = document.getElementById('method-close-btn');
    const browserBtn = document.getElementById('open-browser-btn');
    const driveBtn = document.getElementById('open-drive-btn');
    if (methodCloseBtn) methodCloseBtn.addEventListener('click', (e) => { e.stopPropagation(); closeOpenOptions(); currentPreviewItem = null; });
    if (methodPopup) methodPopup.addEventListener('click', (e) => { if (e.target === methodPopup) { closeOpenOptions(); currentPreviewItem = null; } });
    if (browserBtn) browserBtn.addEventListener('click', (e) => { e.stopPropagation(); if (currentPreviewItem) openWithBrowser(currentPreviewItem); });
    if (driveBtn) driveBtn.addEventListener('click', (e) => { e.stopPropagation(); if (currentPreviewItem) openWithDrive(currentPreviewItem); });
}

registerBackLayer({
    id: 'open-method-popup', priority: 90, popup: true,
    isOpen: () => isShown(document.getElementById('open-method-popup')),
    close() { closeOpenOptions(); currentPreviewItem = null; }
});

registerBackLayer({
    id: 'pdf-preview-popup', priority: 80, popup: true,
    isOpen: () => isShown(document.getElementById('pdf-preview-popup')),
    close: () => closePDFPreview()
});