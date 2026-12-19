// ============================================
// config.js - الثوابت والإعدادات العامة
// ============================================

export const REPO_NAME = "1";
export const APP_TITLE = "CS26";
export const GITHUB_USER = "cs26100";

export const NEW_API_BASE = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}/contents`;
export const TREE_API_URL = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}/git/trees/main?recursive=1`;
export const RAW_CONTENT_BASE = `https://raw.githubusercontent.com/${GITHUB_USER}/${REPO_NAME}/main/`;

export const RELEASES_API_URL  = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_USER}/${REPO_NAME}/releases/latest`;
export const apkDownloadUrl = (tag) => {
    const v = 'v' + String(tag).replace(/^[^\d]*/, '');
    return `https://github.com/${GITHUB_USER}/${REPO_NAME}/releases/download/${tag}/${encodeURIComponent(APP_TITLE + '-' + v + '.apk')}`;
};

export const GROUP_IMAGE_NAMES = ['01.webp'];
const mapImageKey = (groupLetter) => `map_img:${groupLetter}`;

export const groupImagePaths = (groupLetter) => {
    const all = GROUP_IMAGE_NAMES.map(name => `image/${groupLetter}/${name}`);
    let last = null;
    try { last = localStorage.getItem(mapImageKey(groupLetter)); } catch (e) { }
    return last && all.includes(last) ? [last, ...all.filter(path => path !== last)] : all;
};

// ═══════════════ helpers ═══════════════

// مدى أرقام: range(2, 13) → [2,3,...,13]
export const range = (from, to) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i);

// ═══════════════ getMapForWeek — الدالة الأساسية الجديدة ═══════════════
/**
 * بترجع الـ map object المخصص للأسبوع ده.
 * الهيكل المتوقع:
 *   group.maps = [
 *     { number: 1, image: 'image/F/01.webp', weeks: [1], template: {...} },
 *     { number: 2, image: 'image/F/02.webp', weeks: [2..13], template: {...} }
 *   ]
 *
 * استراتيجية الاختيار:
 *   1. بحث عن map بأسابيع تحتوي على الأسبوع ده (exact match)
 *   2. لو مفيش: أقرب map رقمه ≤ الأسبوع (fallback)
 *   3. لو مفيش: آخر map في القائمة (safety)
 */
export function getMapForWeek(group, week) {
    if (!group || !Array.isArray(group.maps) || group.maps.length === 0) return null;

    // الهيكل الجديد (objects)
    if (typeof group.maps[0] === 'object' && group.maps[0] !== null) {
        const exact = group.maps.find(m => Array.isArray(m.weeks) && m.weeks.includes(week));
        if (exact) return exact;

        const lower = group.maps
            .filter(m => Number.isFinite(m.number) && m.number <= week)
            .sort((a, b) => b.number - a.number)[0];
        if (lower) {
            console.warn(`⚠️ الأسبوع ${week} مش موجود في weeks أي map — استُخدم map ${lower.number}`);
            return lower;
        }
        return group.maps[group.maps.length - 1];
    }
    return null;
}

// ═══════════════ legacy (deprecated — للتوافق مع الكود القديم) ═══════════════
const pad2 = (n) => String(n).padStart(2, '0');

function mapVersions(maps) {
    if (!maps) return [];
    const entries = Array.isArray(maps) ? maps.map(week => [week, null]) : Object.entries(maps);
    return entries
        .map(([week, file]) => ({ from: Number(week), file }))
        .filter(v => Number.isInteger(v.from) && v.from > 0)
        .sort((a, b) => b.from - a.from);
}

export const weekImagePaths = (groupLetter, week, maps) => {
    const dir = `image/${groupLetter}/`;
    const chain = [];
    for (const v of mapVersions(maps)) {
        if (v.from > week) continue;
        chain.push(`${dir}${pad2(v.from)}.webp`);
    }
    return chain.length > 0 ? chain : [`${dir}${pad2(week)}.webp`];
};

export const rememberGroupImage = (groupLetter, path) => {
    try { localStorage.setItem(mapImageKey(groupLetter), path); } catch (e) { }
};

// ═══════════════ باقي الإعدادات ═══════════════
export const THUMBS_DIR = 'thumbs';
export const HIDDEN_FOLDERS = ['image', 'groups', 'javascript', THUMBS_DIR, 'android', 'ios', 'www', 'node_modules', 'scripts'];

export const SUBJECT_FOLDERS = [
    'Lecture', 'Section', 'Book', 'Question', 'Video', 'Photo','Assignment', 'Answer', 'Whiteboard', 'Media'
];

export const translationMap = {
    'Precalculus': 'بريكالكيولاس', 'IS': 'Introduction to information System', 'Introduction to Computing': 'كومبيوتينج',
    'section': 'سكشن', 'lecture': 'محاضرة', 'question': 'أسئلة', 'answer': 'إجابات', 'discussion': 'مناقشة',
    'book': 'كتاب', 'bio': 'بيوكيميستري', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
};

export const NAV_STATE = {
    GROUP_SELECTION: 'group_selection',
    WOOD_VIEW: 'wood_view',
    MAP_VIEW: 'map_view',
    PDF_VIEW: 'pdf_view'
};

export const FORMSPREE_URL = "https://formspree.io/f/xgakpwdj";
export const lanes = [20, 50, 80];
export const TAP_THRESHOLD_MS = 300;
export const isTouchDevice = !window.matchMedia('(any-hover: hover)').matches;