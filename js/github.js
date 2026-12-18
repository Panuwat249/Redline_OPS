/* =========================================================
   github.js  —  เข้าสู่ระบบ + บันทึกไฟล์ขึ้น GitHub (แบบ A)

   • รายชื่อผู้ใช้ / รหัสผ่าน และชื่อ repo อยู่ในไฟล์ admin/users.js
   • การเขียนไฟล์ขึ้น GitHub ใช้ "GitHub token" ที่กรอกไว้ในเครื่องนี้
     (สร้างแบบ Fine-grained ให้สิทธิ์ Contents: Read and write เฉพาะ repo นี้)
   • token เก็บใน localStorage ของเบราว์เซอร์เครื่องนั้นเท่านั้น ไม่ได้ส่งไปที่อื่นนอกจาก api.github.com
   ========================================================= */

(function () {
    "use strict";

    var TOKEN_KEY = "redline-gh-token";
    var SESSION_KEY = "redline-admin-session";
    var SESSION_HOURS = 12;

    function repo() {
        var r = window.ADMIN_REPO || {};
        return {
            owner: r.owner || "Panuwat249",
            repo: r.repo || "Redline_OPS",
            branch: r.branch || "main"
        };
    }

    /* ---------------- ผู้ใช้ ---------------- */

    function users() {
        return Array.isArray(window.ADMIN_USERS) ? window.ADMIN_USERS : [];
    }

    function login(user, pass) {
        var u = users().find(function (x) {
            return String(x.user).trim().toLowerCase() === String(user).trim().toLowerCase() && String(x.pass) === String(pass);
        });
        if (!u) return null;
        var session = { user: u.user, name: u.name || u.user, until: Date.now() + SESSION_HOURS * 3600 * 1000 };
        try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) { /* ignore */ }
        try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) { /* ignore */ }
        return session;
    }

    function session() {
        var raw = null;
        try { raw = localStorage.getItem(SESSION_KEY); } catch (e) { /* ignore */ }
        if (!raw) return null;
        try {
            var s = JSON.parse(raw);
            if (!s || s.until < Date.now()) { logout(); return null; }
            // ผู้ใช้ถูกลบออกจาก users.js แล้ว → หมดสิทธิ์
            if (users().length && !users().some(function (u) { return u.user === s.user; })) { logout(); return null; }
            return s;
        } catch (e) { return null; }
    }

    function logout(forgetToken) {
        try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch (e) { /* ignore */ }
        if (forgetToken) setToken("");
    }

    /* ---------------- token ---------------- */

    function token() {
        try { return localStorage.getItem(TOKEN_KEY) || ""; } catch (e) { return ""; }
    }

    function setToken(t) {
        try {
            if (t) localStorage.setItem(TOKEN_KEY, t.trim());
            else localStorage.removeItem(TOKEN_KEY);
        } catch (e) { /* ignore */ }
    }

    function canSave() {
        return !!(session() && token());
    }

    /* ---------------- GitHub API ---------------- */

    async function api(path, opts) {
        var t = token();
        if (!t) throw new Error("ยังไม่ได้ใส่ GitHub token ในเครื่องนี้");
        var res = await fetch("https://api.github.com" + path, Object.assign({
            headers: {
                "Accept": "application/vnd.github+json",
                "Authorization": "Bearer " + t,
                "X-GitHub-Api-Version": "2022-11-28"
            }
        }, opts || {}, {
            headers: Object.assign({
                "Accept": "application/vnd.github+json",
                "Authorization": "Bearer " + t,
                "X-GitHub-Api-Version": "2022-11-28"
            }, (opts && opts.headers) || {})
        }));
        if (!res.ok) {
            var msg = "";
            try { msg = (await res.json()).message || ""; } catch (e) { /* ignore */ }
            if (res.status === 401) msg = "token ไม่ถูกต้องหรือหมดอายุ";
            if (res.status === 403 || res.status === 404) msg = (msg ? msg + " · " : "") + "token อาจไม่มีสิทธิ์เขียน repo นี้";
            if (res.status === 409) msg = "ไฟล์บน GitHub เพิ่งถูกแก้ไข กรุณาลองบันทึกอีกครั้ง";
            var err = new Error("GitHub " + res.status + (msg ? ": " + msg : ""));
            err.status = res.status;
            throw err;
        }
        return res.status === 204 ? null : res.json();
    }

    /* ตรวจว่า token ใช้ได้กับ repo นี้ */
    async function check() {
        var r = repo();
        var info = await api("/repos/" + r.owner + "/" + r.repo);
        return { ok: !!(info.permissions && (info.permissions.push || info.permissions.admin)), info: info };
    }

    function toBase64(buf) {
        var bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
        var bin = "";
        for (var i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return btoa(bin);
    }

    async function getSha(path) {
        var r = repo();
        try {
            var meta = await api("/repos/" + r.owner + "/" + r.repo + "/contents/" + encodeURI(path) + "?ref=" + encodeURIComponent(r.branch));
            return meta.sha;
        } catch (e) {
            if (e.status === 404) return null;
            throw e;
        }
    }

    /* บันทึกไฟล์ (สร้างใหม่หรือเขียนทับ) เป็น 1 commit */
    async function saveFile(path, content, message) {
        var r = repo();
        var s = session();
        var who = s ? s.name || s.user : "admin";
        var body = {
            message: (message || ("อัปเดต " + path)) + " (โดย " + who + " ผ่านหน้าเว็บ)",
            content: typeof content === "string" ? btoa(unescape(encodeURIComponent(content))) : toBase64(content),
            branch: r.branch
        };

        for (var attempt = 0; attempt < 2; attempt++) {
            var sha = await getSha(path);
            if (sha) body.sha = sha;
            try {
                return await api("/repos/" + r.owner + "/" + r.repo + "/contents/" + encodeURI(path), {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(body)
                });
            } catch (e) {
                if (e.status !== 409 || attempt === 1) throw e;
            }
        }
    }

    /* อ่านไฟล์ล่าสุดจาก GitHub (ไม่ต้องรอ GitHub Pages อัปเดต) */
    async function readFile(path) {
        var r = repo();
        var url = "https://raw.githubusercontent.com/" + r.owner + "/" + r.repo + "/" + r.branch + "/" + path + "?t=" + Date.now();
        var res = await fetch(url);
        if (!res.ok) throw new Error("อ่าน " + path + " จาก GitHub ไม่สำเร็จ (" + res.status + ")");
        return res.arrayBuffer();
    }

    window.RedlineGitHub = {
        repo: repo,
        login: login,
        logout: logout,
        session: session,
        token: token,
        setToken: setToken,
        canSave: canSave,
        check: check,
        saveFile: saveFile,
        readFile: readFile
    };
})();
