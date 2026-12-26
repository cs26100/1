// ============================================
// config.js - الثوابت والإعدادات العامة
// ============================================

export const REPO_NAME = "1";
export const APP_TITLE = "CS26";
export const GITHUB_USER = "c26100";
export const firebaseConfig = {
  databaseURL: "https://console.firebase.google.com/u/2/project/c26100-facdf/database/c26100-facdf-default-rtdb/data/~2F?hl=en"
};

export const LEADERBOARD_DB_URL = firebaseConfig.databaseURL;
if (typeof firebase !== 'undefined' && firebase.initializeApp) {
  try {
    if (!firebase.apps || !firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
  } catch (e) {
    console.warn('⚠️ Firebase init skipped:', e && e.message);
  }
}
export const TREE_API_URL = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}/git/trees/main?recursive=1`;
export const RAW_CONTENT_BASE = `https://raw.githubusercontent.com/${GITHUB_USER}/${REPO_NAME}/main/`;

export const RELEASES_API_URL  = `https://api.github.com/repos/${GITHUB_USER}/${REPO_NAME}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${GITHUB_USER}/${REPO_NAME}/releases/latest`;
export const apkDownloadUrl = (tag) => {
    const v = 'v' + String(tag).replace(/^[^\d]*/, '');
    return `https://github.com/${GITHUB_USER}/${REPO_NAME}/releases/download/${tag}/${encodeURIComponent(APP_TITLE + '-' + v + '.apk')}`;
};

export function getMapForWeek(group, week) {
    if (!group || !Array.isArray(group.maps) || group.maps.length === 0) return null;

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

export const THUMBS_DIR = 'thumbs';

// ✅ أضفنا workflows / .github / github
export const HIDDEN_FOLDERS = [
    'image', 'groups', 'javascript', THUMBS_DIR,
    'android', 'ios', 'www', 'node_modules', 'scripts',
    'workflows', '.github', 'github', 'icons', 'splash'
];

export const SUBJECT_FOLDERS = [
    'Lecture', 'Section', 'Book', 'Question', 'Video', 'Photo', 'Assignment', 'Answer', 'Whiteboard', 'Media'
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
export const TAP_THRESHOLD_MS = 300;

export const isTouchDevice = !window.matchMedia('(any-hover: hover)').matches;