// ============================================
// moderation.js - فلترة الأسماء المحظورة وحظر المستخدمين
// ============================================
import { normalizeArabic } from './utils.js';

export const ALLOWLIST = [
    'ahmed', 'mohamed', 'mahmoud', 'omar', 'ali', 'george', 'sara', 'nour',
    'احمد', 'محمد', 'محمود', 'عمر', 'علي', 'جورج', 'ساره', 'نور',
];

export const PROFANITY_LIST = [
    'لفظ خارج', 'badword',
    'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'dick', 'pussy',
    'cock', 'whore', 'slut', 'fag', 'faggot', 'retard', 'nigger', 'nigga',
    'cunt', 'wanker', 'twat', 'bollocks',
    'شرموط', 'متناك', 'خول', 'عرص', 'معرص', 'منيوك', 'كسختك',
    'كسمك', 'ابن الكلب', 'ابن الوسخه', 'وسخ', 'زباله', 'قحبه',
    'كلب', 'حمار', 'غبي', 'تافه', 'يلعن', 'لعنه','احا'
];

export const BANNED_HEX_IDS = [
    // '707AECFC',
];
export const BANNED_DEVICE_IDS = [
    // 'a1b2c3d4e5f6g7h8',
];

function squash(text) {
    return normalizeArabic(text).replace(/[\s\-_.,!?*0-9]/g, '');
}

const _normAllow = new Set(ALLOWLIST.map(w => squash(w)).filter(Boolean));
const _normBad = PROFANITY_LIST.map(w => squash(w)).filter(Boolean);
const _profanityCache = new Map();

export function hasProfanity(name) {
    if (!name) return false;
    const s = squash(name);
    if (!s) return false;
    if (_normAllow.has(s)) return false;

    if (_profanityCache.has(s)) {
        return _profanityCache.get(s);
    }

    const tokens = normalizeArabic(name)
        .toLowerCase()
        .split(/[\s\-_.,!?*0-9]+/)
        .filter(Boolean);

    let flagged = false;
    for (let i = 0; i < _normBad.length; i++) {
        const bad = _normBad[i];
        if (bad.length < 4) {
            if (tokens.includes(bad)) {
                flagged = true;
                break;
            }
        } else if (s.indexOf(bad) !== -1) {
            flagged = true;
            break;
        }
    }

    _profanityCache.set(s, flagged);
    return flagged;
}

export function isBannedHex(hex) {
    if (!hex) return false;
    return BANNED_HEX_IDS.indexOf(String(hex).toUpperCase()) !== -1;
}

export function isBannedDevice(deviceId) {
    if (!deviceId) return false;
    return BANNED_DEVICE_IDS.indexOf(String(deviceId)) !== -1;
}

export function getCurrentHex() {
    try { return (localStorage.getItem('static_hex_id') || '').toUpperCase(); }
    catch (e) { return ''; }
}

export function getCurrentDeviceId() {
    try { return localStorage.getItem('device_fingerprint') || ''; }
    catch (e) { return ''; }
}

export function isCurrentUserBanned() {
    return isBannedHex(getCurrentHex()) || isBannedDevice(getCurrentDeviceId());
}

export function filterLeaderboard(entries) {
    if (!Array.isArray(entries)) return entries;
    return entries.filter(e => {
        if (!e) return false;
        if (isBannedDevice(e.device_id)) return false;
        if (e.name && hasProfanity(e.name)) return false;
        return true;
    });
}

export function showBanScreen() {
    if (document.getElementById('ban-screen')) return;
    const div = document.createElement('div');
    div.id = 'ban-screen';
    div.style.cssText = [
        'position: fixed', 'top: 0', 'left: 0', 'right: 0', 'bottom: 0',
        'z-index: 999999', 'background: #000', 'color: #fff',
        'display: flex', 'align-items: center', 'justify-content: center',
        'text-align: center', 'padding: 30px',
        "font-family: 'Segoe UI', Tahoma, sans-serif", 'direction: rtl'
    ].join(';');
    div.innerHTML =
        '<div>' +
        '<div style="font-size:70px;margin-bottom:20px;">🚫</div>' +
        '<h1 style="color:#ff4d4d;margin:0 0 15px;">تم حظر الوصول</h1>' +
        '<p style="color:#aaa;max-width:420px;margin:0 auto;line-height:1.7;">' +
        'تم حظر جهازك من استخدام الموقع بسبب مخالفة قواعد الاستخدام.<br>' +
        'إذا كنت تعتقد أن هذا خطأ، تواصل مع المسؤول.' +
        '</p>' +
        '<p style="margin-top:25px;color:#666;font-size:13px;">' +
        'HEX: <span style="color:#ffcc00;">' + (getCurrentHex() || 'N/A') + '</span>' +
        '</p>' +
        '</div>';
    document.body.appendChild(div);
    document.body.style.overflow = 'hidden';
}
