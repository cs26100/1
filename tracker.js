/* ========================================
   tracker.js - نظام التتبع
   ======================================== */

function getOrGenerateStaticHexId() {
    let hex = localStorage.getItem('static_hex_id');
    if (!hex) {
        const deviceInfo = [
            Date.now().toString(),
            navigator.userAgent,
            screen.width + 'x' + screen.height,
            window.devicePixelRatio,
            navigator.language,
            Math.random().toString(36).substring(2, 8)
        ].join('|');

        let hash = 5381;
        for (let i = 0; i < deviceInfo.length; i++) {
            hash = ((hash << 5) + hash) + deviceInfo.charCodeAt(i);
        }

        hex = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0');
        localStorage.setItem('static_hex_id', hex);
    }
    return hex;
}

getOrGenerateStaticHexId();

const MAX_ACTIVITIES_SENT = 100;

const UserTracker = {
    activities: [],
    deviceFingerprint: null,
    sessionStart: Date.now(),
    clicksCount: 0,
    scrollDepth: 0,
    filesOpened: [],

    async generateFingerprint() {
        const storedFingerprint = localStorage.getItem('device_fingerprint');
        if (storedFingerprint) {
            this.deviceFingerprint = storedFingerprint;
            return storedFingerprint;
        }

        try {
            const components = {
                screen: `${screen.width}x${screen.height}`,
                colorDepth: screen.colorDepth,
                pixelRatio: window.devicePixelRatio,
                userAgent: navigator.userAgent,
                language: navigator.language,
                languages: (navigator.languages && navigator.languages.join) ? navigator.languages.join(',') : 'N/A',
                platform: navigator.platform,
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                canvas: await this.getCanvasFingerprint(),
                audio: await this.getAudioFingerprint(),
                webgl: this.getWebGLFingerprint(),
                touch: navigator.maxTouchPoints > 0,
                hardwareConcurrency: navigator.hardwareConcurrency || 'N/A',
                deviceMemory: navigator.deviceMemory || 'N/A',
                connection: this.getConnectionInfo()
            };

            const fingerprintString = JSON.stringify(components);
            const hash = await this.hashString(fingerprintString);

            localStorage.setItem('device_fingerprint', hash);
            this.deviceFingerprint = hash;
            return hash;
        } catch (e) {
            this.deviceFingerprint = "fp_error_" + Math.floor(Math.random() * 1000);
            return this.deviceFingerprint;
        }
    },

    async getCanvasFingerprint() {
        try {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            canvas.width = 200; canvas.height = 40;
            ctx.textBaseline = 'top';
            ctx.font = '14px Arial';
            ctx.fillStyle = '#f60';
            ctx.fillRect(125, 1, 62, 20);
            ctx.fillStyle = '#069';
            ctx.fillText('MUE-Tracker-🔒', 2, 15);
            return canvas.toDataURL().substring(0, 100);
        } catch (e) { return 'canvas_blocked'; }
    },

    async getAudioFingerprint() {
        try {
            const AudioContext = window.AudioContext || window.webkitAudioContext;
            if (!AudioContext) return 'no_audio';
            const context = new AudioContext();
            const fingerprint = [context.sampleRate, context.destination.channelCount].join('_');
            context.close();
            return fingerprint;
        } catch (e) { return 'audio_blocked'; }
    },

    getWebGLFingerprint() {
        try {
            const canvas = document.createElement('canvas');
            const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
            if (!gl) return 'no_webgl';
            const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
            return gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL).substring(0, 50);
        } catch (e) { return 'webgl_blocked'; }
    },

    getConnectionInfo() {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
        if (!conn) return 'N/A';
        return {
            type: conn.effectiveType || 'unknown',
            downlink: conn.downlink || 'N/A',
            rtt: conn.rtt || 'N/A',
            saveData: conn.saveData || false
        };
    },

    async hashString(str) {
        const encoder = new TextEncoder();
        const data = encoder.encode(str);
        const hashBuffer = await crypto.subtle.digest('SHA-256', data);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').substring(0, 16);
    },

    getDisplayName() {
        const name = localStorage.getItem('user_real_name');
        return (name && name !== 'زائر') ? name : (localStorage.getItem('static_hex_id') || 'Unknown');
    },

    getDeviceType() {
        const ua = navigator.userAgent;
        if (/(tablet|ipad|playbook|silk)|(android(?!.*mobi))/i.test(ua)) return 'Tablet';
        if (/Mobile|Android|iP(hone|od)|IEMobile|BlackBerry|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/.test(ua)) return 'Mobile';
        return 'Desktop';
    },

    getBrowserInfo() {
        const ua = navigator.userAgent;
        if (ua.indexOf('SamsungBrowser') !== -1) return 'Samsung Internet';
        if (ua.indexOf('Edg') !== -1) return 'Edge';
        if (ua.indexOf('OPR') !== -1 || ua.indexOf('Opera') !== -1) return 'Opera';
        if (ua.indexOf('Firefox') !== -1 || ua.indexOf('FxiOS') !== -1) return 'Firefox';
        if (ua.indexOf('Chrome') !== -1 || ua.indexOf('CriOS') !== -1) return 'Chrome';
        if (ua.indexOf('Safari') !== -1) return 'Safari';
        return 'Unknown';
    },

    getOSInfo() {
        const ua = navigator.userAgent;
        if (ua.indexOf('Android') !== -1) return 'Android';
        if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
        if (ua.indexOf('Win') !== -1) return 'Windows';
        if (ua.indexOf('Mac') !== -1) return 'MacOS';
        if (ua.indexOf('Linux') !== -1) return 'Linux';
        return 'Unknown';
    },

    getSessionDuration() {
        return Math.floor((Date.now() - this.sessionStart) / 1000);
    },

    logActivity(type, details = {}) {
        this.activities.push({
            time: new Date().toLocaleTimeString('ar-EG'),
            type: type,
            details: details
        });
        // حد أقصى للنشاطات في الذاكرة عشان ميكبرش بلا داعي
        if (this.activities.length > 500) {
            this.activities = this.activities.slice(-500);
        }
    },

    getBatteryInfo() {
        return navigator.getBattery ? navigator.getBattery().then(battery => ({
            charging: battery.charging,
            level: Math.floor(battery.level * 100) + '%'
        })).catch(() => ({ charging: 'N/A', level: 'N/A' })) : Promise.resolve({ charging: 'N/A', level: 'N/A' });
    },

    getGameStats() {
        return {
            personalBest: localStorage.getItem('personal_best_score') || '0',
            totalPlayed: localStorage.getItem('total_games_played') || '0',
            lastScore: localStorage.getItem('last_game_score') || '0'
        };
    },

    async send(action, isFinal = false) {
        try {
            if (!this.deviceFingerprint) await this.generateFingerprint();

            const battery = await this.getBatteryInfo();
            const gameStats = this.getGameStats();

            const data = new FormData();

            const staticHex = getOrGenerateStaticHexId();
            const dynamicName = localStorage.getItem('user_real_name') || 'لا يوجد (يستخدم HEX)';

            // ═══════════════════════════════════════════════════
            // Tier 1 — الهوية + المقياس الأساسي + متى
            // ═══════════════════════════════════════════════════
            data.append("01-Device_ID", this.deviceFingerprint);
            data.append("02-User_Name", dynamicName);
            data.append("03-Static_HEX_ID", staticHex);
            data.append("04-Game_Score", gameStats.personalBest);
            data.append("04.1-Game_Score", gameStats.lastScore);
            data.append("05-Group", localStorage.getItem('selectedGroup') || 'N/A');
            data.append("06-Action", action);
            data.append("07-Timestamp", new Date().toLocaleString('ar-EG'));

            // ═══════════════════════════════════════════════════
            // Tier 2 — معلومات الجهاز
            // ═══════════════════════════════════════════════════
            data.append("08-Device_Type", this.getDeviceType());
            data.append("09-Browser", this.getBrowserInfo());
            data.append("10-OS", this.getOSInfo());
            data.append("11-Screen_Size", `${screen.width}x${screen.height}`);
            data.append("12-Pixel_Ratio", window.devicePixelRatio.toString());
            data.append("13-Language", navigator.language);
            data.append("14-Timezone", Intl.DateTimeFormat().resolvedOptions().timeZone);

            // ═══════════════════════════════════════════════════
            // Tier 3 — الجلسة والتفاعل
            // ═══════════════════════════════════════════════════
            data.append("15-Session_Duration", this.getSessionDuration() + 's');
            data.append("16-Total_Clicks", this.clicksCount.toString());
            data.append("17-Scroll_Depth", this.scrollDepth + '%');
            data.append("18-Files_Opened_Count", this.filesOpened.length.toString());
            data.append("19-Game_Total_Played", gameStats.totalPlayed);

            // ═══════════════════════════════════════════════════
            // Tier 4 — الشبكة والبطارية
            // ═══════════════════════════════════════════════════
            data.append("20-Online_Status", navigator.onLine ? 'Online' : 'Offline');
            const connInfo = this.getConnectionInfo();
            data.append("21-Connection_Type", typeof connInfo === 'object' ? connInfo.type : connInfo);
            data.append("22-Network_Speed", typeof connInfo === 'object' ? connInfo.downlink + ' Mbps' : 'N/A');
            data.append("23-Battery_Charging", battery.charging.toString());
            data.append("24-Battery_Level", battery.level.toString());

            // ═══════════════════════════════════════════════════
            // Tier 5 — السياق
            // ═══════════════════════════════════════════════════
            data.append("25-Referrer", document.referrer || 'Direct');
            data.append("26-Page_URL", window.location.href);

            // ═══════════════════════════════════════════════════
            // Tier 6 — النشاطات (final only) — مفصولة عن بعض
            // ═══════════════════════════════════════════════════
            if (isFinal) {
                if (this.activities.length > 0) {
                    const trimmed = this.activities.length > MAX_ACTIVITIES_SENT
                        ? this.activities.slice(-MAX_ACTIVITIES_SENT)
                        : this.activities;
                    data.append("27-Activities", JSON.stringify(trimmed));
                }
                if (this.filesOpened.length > 0) {
                    data.append("28-Last_Files_Opened", JSON.stringify(this.filesOpened.slice(-10)));
                }
            }

            const endpoint = "https://formspree.io/f/xgakpwdj";

            const success = navigator.sendBeacon(endpoint, data);

            if (!success) {
                fetch(endpoint, {
                    method: 'POST',
                    body: data,
                    mode: 'no-cors',
                    keepalive: true
                }).catch(() => {});
            }

            console.log(`📤 Tracked: ${action} | Score: ${gameStats.personalBest} | HEX: ${staticHex} | Files: ${this.filesOpened.length}`);
        } catch (e) {
            console.warn("Tracker: Send failed silently.");
        }
    }
};

document.addEventListener('click', () => {
    UserTracker.clicksCount++;
});

let maxScroll = 0;
document.addEventListener('scroll', (e) => {
    const el = e.target;
    if (!el || el.id !== 'scroll-container') return;
    const range = el.scrollWidth - el.clientWidth;
    if (range <= 0) return;
    const percent = Math.min(100, Math.round((el.scrollLeft / range) * 100));
    if (percent > maxScroll) {
        maxScroll = percent;
        UserTracker.scrollDepth = maxScroll;
    }
}, true);

function _trackerBoot() {
    UserTracker.generateFingerprint().then(function () {
        UserTracker.send("دخول الموقع");
    }).catch(function () {});
}

window.addEventListener('load', function () {
    if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(_trackerBoot, { timeout: 4000 });
    } else {
        setTimeout(_trackerBoot, 2000);
    }
});

setInterval(() => {
    if (UserTracker.activities.length > 0) {
        UserTracker.send("تحديث دوري", true);
        UserTracker.activities = [];
    }
}, 300000);

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && UserTracker.activities.length > 0) {
        UserTracker.send("تقرير النشاط قبل الخروج", true);
        UserTracker.activities = [];
    }
});

window.addEventListener('pagehide', () => {
    if (UserTracker.activities.length > 0) {
        UserTracker.send("تقرير النشاط قبل الخروج", true);
        UserTracker.activities = [];
    }
});

window.trackSearch = (query) => {
    UserTracker.logActivity("بحث", { query });
};

window.trackSvgOpen = (name) => {
    UserTracker.logActivity("فتح ملف", { file: name });
    UserTracker.filesOpened.push({
        name: name,
        time: new Date().toLocaleTimeString('ar-EG')
    });
};

window.trackGameScore = (score) => {
    UserTracker.logActivity("لعبة منتهية", { score });
    localStorage.setItem('last_game_score', String(score));
    const totalGames = parseInt(localStorage.getItem('total_games_played') || '0') + 1;
    localStorage.setItem('total_games_played', totalGames.toString());

    // 🆕 إرسال فوري عشان الـ Score يظهر في التقرير في نفس اللحظة
    UserTracker.send("لعبة منتهية", true);
};

window.trackGroupChange = (newGroup) => {
    UserTracker.logActivity("تغيير المجموعة", { group: newGroup });
};

console.log('%c🔒 Device Fingerprint & HEX System Active', 'color: #00ff00; font-weight: bold; font-size: 14px;');