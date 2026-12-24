// ============================================
// compat.js - Polyfills للمتصفحات القديمة (iOS 12-13, Chrome 60-79)
// ============================================

if (typeof Promise !== 'undefined' && !Promise.prototype.finally) {
    Promise.prototype.finally = function (callback) {
        var P = this.constructor;
        return this.then(
            function (value) { return P.resolve(callback()).then(function () { return value; }); },
            function (reason) { return P.resolve(callback()).then(function () { throw reason; }); }
        );
    };
}

if (typeof window.AbortController === 'undefined') {
    window.AbortController = function AbortController() {
        this.signal = { aborted: false };
    };
    window.AbortController.prototype.abort = function () {
        this.signal.aborted = true;
    };
}

if (typeof Element !== 'undefined' && !Element.prototype.remove) {
    var _removeFn = function () { if (this.parentNode) this.parentNode.removeChild(this); };
    Element.prototype.remove = _removeFn;
    if (typeof CharacterData !== 'undefined' && !CharacterData.prototype.remove) {
        CharacterData.prototype.remove = _removeFn;
    }
}

export function setSvgHref(el, url) {
    if (!el || !url) return;
    if (el.setAttributeNS) {
        try {
            el.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url);
        } catch (e) {}
    }
    el.setAttribute('href', url);
}