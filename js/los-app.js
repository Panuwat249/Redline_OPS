/* =========================================================
   los-app.js  —  หน้า "รายงาน LOS ตรวจการจ้าง (10 นาที)"

   • ตัวเลข KPI / เที่ยววิ่ง / ระยะทาง / ยกเลิก  ← window.statistics (data/ops-data.xlsx)
   • แผนเดินรถ / เหตุการณ์ / Line Load / Load Factor ← data/los-data.xlsx (LOSData)
   • แก้ตารางบนหน้าเว็บได้ → เก็บเป็นฉบับร่างในเครื่อง → บันทึกขึ้น GitHub หรือดาวน์โหลด Excel
   ========================================================= */

(function () {
    "use strict";

    var D = window.LOSData;
    var M = D.Month;

    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

    var SETTINGS_KEY = "redline-los-settings";
    var DRAFT_KEY = "redline-los-draft";
    var CONTRACT = 95;

    /* ---------------- สี & ขนาด ---------------- */

    var COLOR_DEFS = {
        data: [
            ["--c-north", "สายเหนือ", "#c8102e"],
            ["--c-west", "สายตะวันตก", "#f07272"],
            ["--c-total", "ทั้งสองสาย / รวม", "#5c0814"],
            ["--c-contract", "เส้นสัญญาจ้าง 95%", "#1b1416"]
        ],
        table: [
            ["--c-th", "หัวตาราง / กล่องเด่น", "#a70d0d"],
            ["--c-row", "แถวรวม / แถวเด่น", "#fdf6f6"],
            ["--c-hot", "ตัวเลขเด่น (ยกเลิก / ล่าช้า)", "#c8102e"],
            ["--c-page", "พื้นหลังหน้า", "#f3eaec"]
        ]
    };

    var PRESETS = [
        ["แดง Red Line", ["#c8102e", "#f07272", "#5c0814"]],
        ["แดง – เทา", ["#c8102e", "#9aa0a6", "#3c0a12"]],
        ["แดงเข้ม – ส้ม", ["#a70d0d", "#f4a259", "#4a0510"]],
        ["น้ำเงิน – ฟ้า", ["#1f4e9c", "#6fa8dc", "#0b2447"]],
        ["เขียว – มิ้นต์", ["#0f7a52", "#6cc5a0", "#073b29"]],
        ["ม่วง – ชมพู", ["#6a2c91", "#e58fb4", "#2e0f40"]]
    ];

    var DEFAULT_SETTINGS = { colors: {}, sizes: {}, width: 1240, chartH: 300, barW: 0 };

    function loadJSON(key, def) {
        try {
            var v = JSON.parse(localStorage.getItem(key) || "null");
            return v == null ? def : v;
        } catch (e) { return def; }
    }

    function saveJSON(key, v) {
        try {
            if (v == null) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(v));
        } catch (e) { /* ignore */ }
    }

    var settings = Object.assign({}, DEFAULT_SETTINGS, loadJSON(SETTINGS_KEY, {}));
    settings.colors = settings.colors || {};
    settings.sizes = settings.sizes || {};

    function saveSettings() { saveJSON(SETTINGS_KEY, settings); }

    function colorDefault(v) {
        var all = COLOR_DEFS.data.concat(COLOR_DEFS.table);
        for (var i = 0; i < all.length; i++) if (all[i][0] === v) return all[i][2];
        return "#000000";
    }

    function color(v) { return settings.colors[v] || colorDefault(v); }

    function applySettings() {
        var root = document.documentElement;
        COLOR_DEFS.data.concat(COLOR_DEFS.table).forEach(function (c) {
            if (settings.colors[c[0]]) root.style.setProperty(c[0], settings.colors[c[0]]);
            else root.style.removeProperty(c[0]);
        });
        root.style.setProperty("--content-w", settings.width + "px");
        root.style.setProperty("--chart-h", settings.chartH + "px");
        applyCardSettings();
    }

    /* ---------------- ปรับแต่งรายการ์ด (ปุ่ม ⚙ บนแต่ละการ์ด) ---------------- */

    // [ตัวแปร CSS, ชื่อที่แสดง] · ranges: [ตัวแปร CSS, ชื่อ, min, max, ค่าเริ่มต้น] · opts: ค่าที่ใช้ใน JS
    var TBL_COLORS = [["--c-th", "หัวตาราง / กล่องเด่น"], ["--c-row", "แถวรวม / แถวเด่น"], ["--c-hot", "ตัวเลขเด่น"]];
    var CARD_OPTS = {
        kpiCard: { colors: [["--c-north", "สายเหนือ"], ["--c-west", "สายตะวันตก"], ["--c-total", "ทั้งสองสาย"]],
                   ranges: [["--tile-fs", "ขนาดตัวเลข", 18, 44, 30]] },
        planNorth: { colors: TBL_COLORS, ranges: [["--tbl-fs", "ขนาดตัวอักษรตาราง", 11, 19, 14]] },
        planWest: { colors: TBL_COLORS, ranges: [["--tbl-fs", "ขนาดตัวอักษรตาราง", 11, 19, 14]] },
        trendCard: { colors: [["--c-north", "สายเหนือ / ตรงต่อเวลา"], ["--c-west", "สายตะวันตก / น่าเชื่อถือ"], ["--c-total", "ความพร้อม (กราฟรวม)"], ["--c-contract", "เส้นสัญญาจ้าง 95%"]],
                     ranges: [["--chart-h", "ความสูงกราฟ", 200, 560, 300]], bar: true, labels: true },
        chgCard: { colors: TBL_COLORS, ranges: [["--tbl-fs", "ขนาดตัวอักษรตาราง", 11, 19, 13]] },
        incCard: { colors: TBL_COLORS, ranges: [["--tbl-fs", "ขนาดตัวอักษรตาราง", 11, 19, 13]] },
        llCard: { colors: [["--c-total", "Down (เข้าเมือง)"], ["--c-north", "Up (ออกเมือง)"], ["--c-th", "กล่องความจุ"]],
                  ranges: [["--chart-h", "ความสูงกราฟ", 200, 560, 300]], bar: true, labels: true },
        lfCard: { colors: [["--c-north", "Up (ออกเมือง)"], ["--c-total", "Down (เข้าเมือง)"]],
                  ranges: [["--chart-h", "ความสูงกราฟ", 200, 560, 300]] }
    };

    function cardCfg(id) {
        settings.cards = settings.cards || {};
        return settings.cards[id] || {};
    }

    function cardOpt(id, key, def) {
        var c = cardCfg(id);
        return c[key] == null ? def : c[key];
    }

    // สีที่ผู้ใช้ปรับเอง (ของการ์ด หรือทั้งหน้า) · ค่าเริ่มต้นคืน undefined
    function customColor(name, cardId) {
        var v = (cardCfg(cardId).vars || {})[name] || settings.colors[name];
        return v && v.toLowerCase() !== colorDefault(name).toLowerCase() ? v : undefined;
    }

    function applyCardSettings() {
        Object.keys(CARD_OPTS).forEach(function (id) {
            var el = document.getElementById(id);
            if (!el) return;
            var o = CARD_OPTS[id];
            var vars = cardCfg(id).vars || {};
            o.colors.concat(o.ranges || []).forEach(function (d) {
                var unit = d.length > 2 ? "px" : "";
                if (vars[d[0]] != null) el.style.setProperty(d[0], vars[d[0]] + unit);
                else el.style.removeProperty(d[0]);
            });
            el.classList.toggle("is-tuned", Object.keys(cardCfg(id)).length > 0);
        });
    }

    function cardVarValue(id, name, def) {
        var v = (cardCfg(id).vars || {})[name];
        if (v != null) return v;
        if (def != null) return def;
        var c = cssVar(name);
        return /^#[0-9a-f]{6}$/i.test(c) ? c : colorDefault(name);
    }

    function setCardValue(id, key, val, isVar) {
        settings.cards = settings.cards || {};
        var c = settings.cards[id] = settings.cards[id] || {};
        if (isVar) {
            c.vars = c.vars || {};
            if (val == null) delete c.vars[key]; else c.vars[key] = val;
            if (!Object.keys(c.vars).length) delete c.vars;
        } else if (val == null) delete c[key];
        else c[key] = val;
        if (!Object.keys(c).length) delete settings.cards[id];
        saveSettings();
        applyCardSettings();
    }

    function injectCardButtons() {
        Object.keys(CARD_OPTS).forEach(function (id) {
            var tools = document.querySelector("#" + id + " .head-tools");
            if (!tools || tools.querySelector(".gear")) return;
            var b = document.createElement("button");
            b.type = "button";
            b.className = "pill gear";
            b.dataset.gear = id;
            b.title = "ปรับแต่งสีและขนาดของการ์ดนี้";
            b.setAttribute("aria-haspopup", "dialog");
            b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>ปรับแต่ง';
            tools.insertBefore(b, tools.firstChild);
        });
    }

    function closeCardPop() {
        var pop = document.getElementById("cardPop");
        if (pop) pop.remove();
        $$(".gear.is-on").forEach(function (b) { b.classList.remove("is-on"); });
    }

    function openCardPop(id, btn) {
        var wasOpen = btn.classList.contains("is-on");
        closeCardPop();
        if (wasOpen) return;
        var o = CARD_OPTS[id];
        var title = (document.querySelector("#" + id + " .card-head h2") || {}).textContent || "";
        var h = '<div class="cp-head"><b>ปรับแต่ง · ' + esc(title) + '</b><button type="button" class="cp-x" data-pop-close aria-label="ปิด">✕</button></div>';
        h += '<div class="cp-sec">สี</div><div class="cp-colors">' + o.colors.map(function (c) {
            return '<label class="cp"><input type="color" data-cvar="' + c[0] + '" value="' + cardVarValue(id, c[0]) + '"><span>' + c[1] + "</span></label>";
        }).join("") + "</div>";
        (o.ranges || []).forEach(function (r) {
            var v = cardVarValue(id, r[0], r[4]);
            h += '<label class="cp-range"><span>' + r[1] + ' <em>' + v + ' px</em></span><input type="range" min="' + r[2] + '" max="' + r[3] + '" step="1" value="' + v + '" data-rvar="' + r[0] + '"></label>';
        });
        if (o.bar) {
            var bw = cardOpt(id, "barW", settings.barW) || 0;
            h += '<label class="cp-range"><span>ความกว้างแท่ง <em>' + (bw ? bw + " px" : "อัตโนมัติ") + '</em></span><input type="range" min="0" max="60" step="2" value="' + bw + '" data-opt="barW"></label>';
        }
        if (o.labels) {
            h += '<label class="cp-check"><input type="checkbox" data-opt="labels"' + (cardOpt(id, "labels", true) ? " checked" : "") + "> แสดงตัวเลขบนแท่ง</label>";
        }
        h += '<div class="cp-foot"><button type="button" class="pill" data-pop-reset>คืนค่าเริ่มต้นการ์ดนี้</button></div>';

        var pop = document.createElement("div");
        pop.id = "cardPop";
        pop.className = "card-pop";
        pop.setAttribute("role", "dialog");
        pop.dataset.card = id;
        pop.innerHTML = h;
        document.body.appendChild(pop);
        btn.classList.add("is-on");
        var r = btn.getBoundingClientRect();
        var w = pop.offsetWidth;
        pop.style.top = (window.scrollY + r.bottom + 8) + "px";
        pop.style.left = Math.max(10, Math.min(window.scrollX + r.right - w, window.scrollX + document.documentElement.clientWidth - w - 10)) + "px";

        var redraw = function () { if (/^(trendCard|llCard|lfCard)$/.test(id)) redrawCharts(); };
        pop.addEventListener("input", function (e) {
            var i = e.target;
            if (i.dataset.cvar) {
                var gl = cssVar(i.dataset.cvar);
                setCardValue(id, i.dataset.cvar, i.value.toLowerCase() === gl.toLowerCase() ? null : i.value, true);
            } else if (i.dataset.rvar) {
                var def = o.ranges.filter(function (x) { return x[0] === i.dataset.rvar; })[0][4];
                var n = Number(i.value);
                setCardValue(id, i.dataset.rvar, n === def ? null : n, true);
                i.previousElementSibling.querySelector("em").textContent = n + " px";
            } else if (i.dataset.opt === "barW") {
                var b = Number(i.value);
                setCardValue(id, "barW", b === (settings.barW || 0) ? null : b);
                i.previousElementSibling.querySelector("em").textContent = b ? b + " px" : "อัตโนมัติ";
            } else if (i.dataset.opt === "labels") {
                setCardValue(id, "labels", i.checked ? null : false);
            } else return;
            redraw();
        });
        pop.addEventListener("click", function (e) {
            if (e.target.closest("[data-pop-close]")) { closeCardPop(); return; }
            if (e.target.closest("[data-pop-reset]")) {
                settings.cards = settings.cards || {};
                delete settings.cards[id];
                saveSettings();
                applyCardSettings();
                redraw();
                closeCardPop();
                openCardPop(id, btn);
                toast("คืนค่าการ์ดนี้แล้ว");
            }
        });
    }

    /* ---------------- สถานะ ---------------- */

    var stats = [];
    var statById = {};
    var model = D.empty();
    var touched = {};               // เดือนที่แก้ไขบนหน้าเว็บ (ฉบับร่าง)
    var charts = {};
    var firstRender = true;

    var state = {
        month: null,
        ymode: localStorage.getItem("redline-los-ymode") || "cal",
        trendMetric: "onTime",
        trendRange: "13",
        expanded: false,
        llLine: "North",
        lfLine: "North",
        lfDay: "Weekday",
        f: { line: "all", flag: "all", cat: "all", q: "", sort: "date" },
        thrCancel: 20,
        thrDelay: 10,
        edit: { inc: false, chg: false }
    };

    /* ---------------- ตัวช่วย ---------------- */

    function esc(s) {
        return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
        });
    }

    function fmt(v, dec) {
        if (v == null || isNaN(v)) return "–";
        return Number(v).toLocaleString("en-US", { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
    }

    function pct(v) { return v == null || isNaN(v) ? "–" : fmt(v, 2) + "%"; }

    function lineName(l) { return l === "North" ? "สายเหนือ" : l === "West" ? "สายตะวันตก" : (l || ""); }

    function shortBE(id, day) {
        var p = id.split("-");
        return (day ? day + " " : "") + M.TH_ABBR[Number(p[1]) - 1] + " " + String(Number(p[0]) + 543).slice(2);
    }

    var toastTimer = null;
    function toast(msg, kind) {
        var t = $("#toast");
        t.textContent = msg;
        t.className = "toast" + (kind ? " " + kind : "");
        t.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.hidden = true; }, kind === "err" ? 6000 : 3200);
    }

    function cssVar(name, el) {
        if (typeof el === "string") el = document.getElementById(el);
        return getComputedStyle(el || document.documentElement).getPropertyValue(name).trim() || colorDefault(name);
    }

    function isDark() { return document.documentElement.getAttribute("data-theme") === "dark"; }

    function axisColors() {
        return isDark()
            ? { grid: "rgba(255,255,255,0.08)", tick: "#bfaeb2", label: "#f6eeef" }
            : { grid: "rgba(80,10,20,0.08)", tick: "#76686c", label: "#1b1416" };
    }

    function monthsWithStats() { return stats.map(function (s) { return s.id; }); }

    function monthIncidents(m) { return D.forMonth(model.incidents, m || state.month); }
    function monthChanges(m) { return D.forMonth(model.changes, m || state.month); }

    /* ---------------- ฉบับร่าง ---------------- */

    function saveDraft() {
        var months = Object.keys(touched);
        if (!months.length) { saveJSON(DRAFT_KEY, null); return; }
        saveJSON(DRAFT_KEY, {
            at: Date.now(),
            touched: months,
            incidents: model.incidents.filter(function (r) { return touched[r.Month]; }),
            changes: model.changes.filter(function (r) { return touched[r.Month]; }),
            headers: model.headers
        });
    }

    function applyDraft(target, draft) {
        (draft.touched || []).forEach(function (m) { touched[m] = true; });
        target.incidents = target.incidents.filter(function (r) { return !touched[r.Month]; }).concat(draft.incidents || []);
        target.changes = target.changes.filter(function (r) { return !touched[r.Month]; }).concat(draft.changes || []);
        if (draft.headers) target.headers = draft.headers;
    }

    function markDirty() {
        touched[state.month] = true;
        saveDraft();
        renderEditBars();
        renderMonthStrip();
    }

    function hasDraft() { return Object.keys(touched).length > 0; }

    /* =========================================================
       เริ่มต้น
       ========================================================= */

    window.initDashboard = async function () {
        stats = (window.statistics || []).slice().sort(function (a, b) { return a.id.localeCompare(b.id); });
        stats.forEach(function (s) { statById[s.id] = s; });

        try {
            model = await D.load();
        } catch (e) {
            console.warn(e);
            model = D.empty();
            var box = $("#loadError");
            box.hidden = false;
            $("#loadErrorText").textContent = "อ่าน " + D.FILE + " ไม่สำเร็จ: " + e.message + " · แสดงเฉพาะตัวเลข KPI";
        }

        var draft = loadJSON(DRAFT_KEY, null);
        if (draft && draft.touched && draft.touched.length) applyDraft(model, draft);

        var hash = (location.hash || "").replace("#", "");
        var ids = monthsWithStats();
        state.month = statById[hash] ? hash : ids[ids.length - 1];

        bindStatic();
        renderCustom();
        renderAll();
    };

    function renderAll() {
        renderYearbar();
        renderMonthStrip();
        renderHero();
        renderKPI();
        renderPlans();
        renderTrend();
        renderChanges();
        renderIncidents();
        renderLineLoad();
        renderLoadFactor();
        renderEditBars();

        if (firstRender && window.SiteFX) {
            SiteFX.countUpAll(".tile b, .dist .r b, .ll-box b");
        }
        firstRender = false;
    }

    function selectMonth(id) {
        if (!statById[id] || id === state.month) return;
        state.month = id;
        history.replaceState(null, "", "#" + id);
        renderAll();
    }

    /* =========================================================
       ปี / เดือน
       ========================================================= */

    function yearOf(id) { return state.ymode === "fy" ? M.fiscalBE(id) : M.yearBE(id); }

    function monthsOfYear(be) {
        var y = be - 543;
        var out = [];
        if (state.ymode === "fy") {
            for (var i = 0; i < 12; i++) out.push(M.add((y - 1) + "-10", i));
        } else {
            for (var j = 1; j <= 12; j++) out.push(y + "-" + String(j).padStart(2, "0"));
        }
        return out;
    }

    function renderYearbar() {
        var years = [];
        monthsWithStats().forEach(function (id) {
            var y = yearOf(id);
            if (years.indexOf(y) === -1) years.push(y);
        });
        var cur = yearOf(state.month);
        $("#yearTabs").innerHTML = years.map(function (y) {
            return '<button type="button" role="tab" data-year="' + y + '"' + (y === cur ? ' class="is-on" aria-selected="true"' : "") + ">" +
                (state.ymode === "fy" ? "ปีงบ " : "") + y + "</button>";
        }).join("");
        $$("#yearMode button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.ymode === state.ymode); });
        renderPeriodBar();
    }

    /* แถบเลือกปี/เดือนแบบลอย เมื่อเลื่อนหน้าลงมา */
    function renderPeriodBar() {
        var bar = $("#periodBar");
        if (!bar || !state.month) return;
        var years = [];
        monthsWithStats().forEach(function (id) { var y = yearOf(id); if (years.indexOf(y) === -1) years.push(y); });
        var cur = yearOf(state.month);
        $("#pbYear").innerHTML = years.map(function (y) {
            return '<option value="' + y + '"' + (y === cur ? " selected" : "") + ">" + (state.ymode === "fy" ? "ปีงบ " : "ปี ") + y + "</option>";
        }).join("");
        $("#pbMonths").innerHTML = monthsOfYear(cur).map(function (id) {
            var has = !!statById[id];
            return '<button type="button" data-month="' + id + '"' + (id === state.month ? ' class="is-on" aria-current="true"' : "") +
                (has ? "" : " disabled") + ' title="' + esc(M.full(id)) + '">' + M.abbrOnly(id) + "</button>";
        }).join("");
        var all = monthsWithStats();
        var i = all.indexOf(state.month);
        $("#pbPrev").disabled = i <= 0;
        $("#pbNext").disabled = i < 0 || i >= all.length - 1;
        $("#pbLabel").textContent = M.full(state.month);
        var on = $("#pbMonths .is-on"), box = $("#pbMonths");
        if (on && box.scrollWidth > box.clientWidth) box.scrollLeft = on.offsetLeft - box.offsetLeft - box.clientWidth / 2 + on.offsetWidth / 2;
    }

    function bindPeriodBar() {
        var bar = $("#periodBar");
        if (!bar) return;
        var step = function (d) {
            var all = monthsWithStats();
            var i = all.indexOf(state.month) + d;
            if (i >= 0 && i < all.length) selectMonth(all[i]);
        };
        $("#pbPrev").addEventListener("click", function () { step(-1); });
        $("#pbNext").addEventListener("click", function () { step(1); });
        $("#pbMonths").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-month]");
            if (b && !b.disabled) selectMonth(b.dataset.month);
        });
        $("#pbYear").addEventListener("change", function () {
            var months = monthsOfYear(Number(this.value)).filter(function (id) { return statById[id]; });
            if (!months.length) return;
            var same = months.filter(function (id) { return id.slice(5) === state.month.slice(5); })[0];
            selectMonth(same || months[months.length - 1]);
        });
        var strip = $("#monthStrip");
        var update = function () {
            var r = strip.getBoundingClientRect();
            var show = r.bottom < 0;
            bar.classList.toggle("is-on", show);
            bar.setAttribute("aria-hidden", show ? "false" : "true");
            if (!show) closePbFocus();
        };
        var closePbFocus = function () { if (bar.contains(document.activeElement)) document.activeElement.blur(); };
        window.addEventListener("scroll", update, { passive: true });
        window.addEventListener("resize", update);
        update();
    }

    function renderMonthStrip() {
        var months = monthsOfYear(yearOf(state.month));
        $("#monthStrip").innerHTML = months.map(function (id) {
            var has = !!statById[id];
            var inc = monthIncidents(id).length + monthChanges(id).length;
            var title = M.full(id) + (has ? "" : " · ยังไม่มีข้อมูล") + (inc ? " · มีเหตุการณ์ " + monthIncidents(id).length + " รายการ" : "");
            return '<button type="button" role="tab" data-month="' + id + '"' +
                (id === state.month ? ' class="is-on" aria-selected="true"' : "") +
                (has ? "" : " disabled") + ' title="' + esc(title) + '">' +
                (inc ? '<span class="dot"></span>' : "") +
                M.abbrOnly(id) + "<small>" + String(M.yearBE(id)).slice(2) + (touched[id] ? " ✎" : "") + "</small></button>";
        }).join("");
        renderPeriodBar();
    }

    function renderHero() {
        var id = state.month;
        $("#heroSub").textContent = "เดือน" + M.full(id) + " · ข้อมูลวันที่ 1 – " + M.lastDay(id) + " " + M.abbrOnly(id) + " " + String(M.yearBE(id)).slice(2);
        document.title = "LOS " + M.full(id) + " · ตรวจการจ้าง (10 นาที) · Red Line";
    }

    /* =========================================================
       KPI
       ========================================================= */

    var ICONS = {
        onTime: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        reliability: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
        availability: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 11h14M8 21l2-4M16 21l-2-4"/><circle cx="9" cy="14" r=".6"/><circle cx="15" cy="14" r=".6"/>',
        cancelled: '<circle cx="12" cy="12" r="9"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7"/>'
    };

    function renderKPI() {
        var s = statById[state.month] || {};
        var rows = [
            ["onTime", "ความตรงต่อเวลา", "ขบวนรถล่าช้าไม่เกิน 10 นาที"],
            ["reliability", "ความน่าเชื่อถือในการให้บริการ", "ตามจำนวนเที่ยววิ่ง"],
            ["availability", "ความพร้อมของรถไฟฟ้า", "ตามจำนวนขบวน"],
            ["cancelled", "การยกเลิกเที่ยววิ่ง", "เที่ยว"]
        ];
        var html = "";
        rows.forEach(function (r) {
            var v = s[r[0]] || {};
            html += '<div class="kpi-lbl"><i><svg viewBox="0 0 24 24">' + ICONS[r[0]] + "</svg></i><div><b>" + r[1] + "</b><small>" + r[2] + "</small></div></div>";
            [["north", "t-n", "สายเหนือ"], ["west", "t-w", "สายตะวันตก"], ["total", "t-t", "ทั้งสองสาย"]].forEach(function (c) {
                var val = v[c[0]];
                var badge = "";
                var txt;
                if (r[0] === "cancelled") {
                    txt = fmt(val, 0);
                } else {
                    txt = pct(val);
                    if (val != null) badge = val >= CONTRACT ? '<span class="badge">✓ ผ่าน 95%</span>' : '<span class="badge fail">ต่ำกว่า 95%</span>';
                }
                html += '<div class="tile ' + c[1] + '"><small>' + c[2] + "</small>" + badge + "<b>" + txt + "</b></div>";
            });
        });
        $("#kpiGrid").innerHTML = html;

        var dist = s.distance || {}, trips = s.trips || {};
        var box = function (title, o, dec, unit) {
            return "<div><h4>" + title + '</h4><div class="r">' +
                '<div class="n"><small>สายเหนือ</small><b>' + fmt(o.north, dec) + "</b></div>" +
                '<div class="w"><small>สายตะวันตก</small><b>' + fmt(o.west, dec) + "</b></div>" +
                '<div class="t"><small>รวม (' + unit + ")</small><b>" + fmt(o.total, dec) + "</b></div></div></div>";
        };
        $("#distBox").innerHTML = box("ระยะทางที่วิ่งให้บริการ", dist, 2, "กม.") + box("จำนวนเที่ยววิ่งที่ให้บริการ", trips, 0, "เที่ยว");
        $("#kpiNote").textContent = "เดือน" + M.full(state.month) + " · เทียบเกณฑ์สัญญาจ้าง 95%";
    }

    /* =========================================================
       แผนการเดินรถ
       ========================================================= */

    function renderPlans() {
        $$(".plan[data-plan]").forEach(function (el) {
            var line = el.dataset.plan;
            var p = D.planFor(model, line, state.month);
            if (!p.plan) {
                el.innerHTML = '<p class="empty-note" style="grid-column:1/-1">ยังไม่มีข้อมูลแผนการเดินรถ · เพิ่มได้ที่หน้า "จัดการข้อมูล"</p>';
                return;
            }
            var pl = p.plan;
            var minHw = Math.min.apply(null, p.headway.map(function (h) { return h.HeadwayMin || 999; }));
            el.innerHTML =
                "<div>" +
                '<div class="big"><small>เวลาเดินทางต้นทาง – ปลายทาง</small><b>' + fmt(pl.TravelMin) + " นาที</b></div>" +
                '<div class="soft"><small>จำนวนขบวนรถ</small><br><b>' + fmt(pl.Trains) + "</b> ขบวน</div>" +
                '<p class="note">' + esc(pl.TrainsNote) + "</p>" +
                '<div class="soft"><small>เที่ยววิ่งต่อวัน · ' + esc(pl.DaysNote) + "</small><br><b>" + fmt(pl.TripsPerDay) + "</b> เที่ยว</div>" +
                "</div>" +
                '<table class="freq"><thead><tr><th>ช่วงเวลาให้บริการ</th><th>ความถี่ (นาที)</th></tr></thead><tbody>' +
                (p.headway.length ? p.headway.map(function (h) {
                    var hot = h.HeadwayMin === minHw && p.headway.length > 1;
                    return "<tr" + (hot ? ' class="hot"' : "") + "><td>" + esc(h.Period) + "</td><td" + (hot ? ' class="hot"' : "") + ">" + fmt(h.HeadwayMin) + "</td></tr>";
                }).join("") : '<tr><td colspan="2">–</td></tr>') +
                '</tbody></table>';
            if (pl.ServiceHours) {
                el.querySelector(".freq").insertAdjacentHTML("beforeend",
                    '<tfoot><tr><td colspan="2" style="font-size:12.5px;color:var(--mute)">เวลาให้บริการ ' + esc(pl.ServiceHours) + " น.</td></tr></tfoot>");
            }
        });
    }

    /* =========================================================
       สถิติย้อนหลัง
       ========================================================= */

    function trendMonths() {
        var ids = monthsWithStats();
        var cur = state.month;
        var upto = ids.filter(function (id) { return id <= cur; });
        if (state.trendRange === "13") return upto.slice(-13);
        if (state.trendRange === "fy") return upto.filter(function (id) { return M.fiscalBE(id) === M.fiscalBE(cur); });
        if (state.trendRange === "cal") return upto.filter(function (id) { return M.yearBE(id) === M.yearBE(cur); });
        return ids;
    }

    var METRICS = {
        onTime: ["สถิติความตรงต่อเวลา – ทั้ง 2 สาย", "ขบวนรถล่าช้าไม่เกิน 10 นาที (%)"],
        reliability: ["สถิติความน่าเชื่อถือในการให้บริการ – ทั้ง 2 สาย", "ตามจำนวนเที่ยววิ่ง (%)"],
        availability: ["สถิติความพร้อมของรถไฟฟ้า – ทั้ง 2 สาย", "ตามจำนวนขบวน (%)"],
        total: ["ตรงต่อเวลา · น่าเชื่อถือ · ความพร้อม – รวม 2 สาย", "ภาพรวม 3 ดัชนี (%)"]
    };

    function trendSeries(metric, months) {
        var g = function (key, side) { return months.map(function (id) { var s = statById[id]; return s && s[key] ? s[key][side] : null; }); };
        if (metric === "total") {
            return [
                { label: "ตรงต่อเวลา", data: g("onTime", "total"), color: cssVar("--c-north", "trendCard") },
                { label: "น่าเชื่อถือ", data: g("reliability", "total"), color: cssVar("--c-west", "trendCard") },
                { label: "ความพร้อม", data: g("availability", "total"), color: cssVar("--c-total", "trendCard") }
            ];
        }
        return [
            { label: "สายเหนือ", data: g(metric, "north"), color: cssVar("--c-north", "trendCard") },
            { label: "สายตะวันตก", data: g(metric, "west"), color: cssVar("--c-west", "trendCard") }
        ];
    }

    function rangeText(months) {
        if (!months.length) return "";
        var a = months[0], b = months[months.length - 1];
        return "1 " + M.abbr(a) + " – " + M.lastDay(b) + " " + M.abbr(b);
    }

    function makeTrendChart(canvas, metric, months, opts) {
        var series = trendSeries(metric, months);
        var all = [];
        series.forEach(function (s) { s.data.forEach(function (v) { if (v != null) all.push(v); }); });
        var lo = all.length ? Math.min.apply(null, all) : 90;
        var min = Math.max(0, Math.min(90, Math.floor((lo - 1) / 5) * 5));
        var ax = axisColors();
        var labels = months.map(function (id) { return M.abbr(id); });
        var many = months.length > 16;

        var datasets = series.map(function (s) {
            return {
                type: "bar",
                order: 2,
                label: s.label,
                data: s.data,
                backgroundColor: s.color,
                borderRadius: 6,
                barThickness: cardOpt("trendCard", "barW", settings.barW) || undefined,
                maxBarThickness: cardOpt("trendCard", "barW", settings.barW) || 34,
                datalabels: {
                    display: !!opts.labels && !many && cardOpt("trendCard", "labels", true),
                    anchor: "end",
                    align: "end",
                    rotation: -90,
                    offset: 2,
                    color: ax.label,
                    font: { size: 10.5, weight: "700" },
                    formatter: function (v) { return v == null ? "" : (+v).toFixed(2); }
                }
            };
        });
        datasets.push({
            type: "line",
            order: 0,
            label: "สัญญาจ้าง 95%",
            data: months.map(function () { return CONTRACT; }),
            borderColor: cssVar("--c-contract", "trendCard"),
            borderDash: [6, 5],
            borderWidth: 2.5,
            pointRadius: 0,
            datalabels: { display: false }
        });

        return new Chart(canvas, {
            data: { labels: labels, datasets: datasets },
            plugins: window.ChartDataLabels ? [window.ChartDataLabels] : [],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                animation: { duration: firstRender ? 900 : 350 },
                layout: { padding: { top: opts.labels ? 46 : 6 } },
                interaction: { mode: "index", intersect: false },
                plugins: {
                    legend: { position: "bottom", labels: { color: ax.tick, usePointStyle: true, boxWidth: 10, font: { family: "Sarabun", size: 13 } } },
                    tooltip: { callbacks: { label: function (c) { return c.dataset.label + ": " + (c.raw == null ? "–" : (+c.raw).toFixed(2) + "%"); } } }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: ax.tick, font: { family: "Sarabun", size: 12 }, autoSkip: true, maxRotation: 0 } },
                    y: { min: min, max: 100, grid: { color: ax.grid }, ticks: { color: ax.tick, callback: function (v) { return v + "%"; } } }
                }
            }
        });
    }

    function destroyChart(key) {
        if (charts[key]) { charts[key].destroy(); delete charts[key]; }
    }

    function renderTrend() {
        var months = trendMonths();
        var card = $("#trendCard");
        card.classList.toggle("is-expanded", state.expanded);
        $("#trendExpand").textContent = state.expanded ? "⤡ ยุบกลับ" : "⤢ ขยายดูทุกกราฟ";
        $("#trendExpand").setAttribute("aria-expanded", state.expanded ? "true" : "false");
        $$("#trendTabs button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.metric === state.trendMetric); });

        var rangeLbl = { "13": "13 เดือนล่าสุด", fy: "ปีงบ " + M.fiscalBE(state.month), cal: "ปี " + M.yearBE(state.month), all: "ทั้งหมด" }[state.trendRange];
        $("#trendTitle").textContent = state.expanded ? "สถิติย้อนหลัง · " + rangeLbl + " · ทุกกราฟ" : METRICS[state.trendMetric][0].replace("สถิติ", "สถิติ" + (state.trendRange === "13" ? "ย้อนหลัง 13 เดือน · " : "")) ;
        $("#trendNote").textContent = (state.expanded ? "4 กราฟ" : METRICS[state.trendMetric][1]) + " · " + rangeText(months) + " · เส้นประ = สัญญาจ้าง 95%";

        Object.keys(charts).forEach(function (k) { if (k.indexOf("trend") === 0) destroyChart(k); });

        if (!state.expanded) {
            charts.trend = makeTrendChart($("#trendChart"), state.trendMetric, months, { labels: months.length <= 13 });
            return;
        }
        var keys = ["onTime", "reliability", "availability", "total"];
        $("#trendAll").innerHTML = keys.map(function (k, i) {
            return '<div class="subchart" id="sub' + i + '"><div class="card-head"><div class="grow"><h3>' + METRICS[k][0] + "</h3><p>" +
                METRICS[k][1] + " · " + rangeText(months) + '</p></div><div class="head-tools"><button type="button" class="pill" data-png="sub' + i + '">PNG</button></div></div>' +
                '<div class="chart-box"><canvas id="trendC' + i + '"></canvas></div></div>';
        }).join("");
        keys.forEach(function (k, i) {
            charts["trend" + i] = makeTrendChart($("#trendC" + i), k, months, { labels: true });
        });
    }

    /* =========================================================
       ตาราง: การเปลี่ยนตารางเดินรถ
       ========================================================= */

    function hdr(table, key) { return D.headerLabel(model, table, key); }

    function thCell(table, key, attrs, editing) {
        return "<th" + (attrs || "") + ' data-h="' + key + '"' + (editing ? ' contenteditable="true" spellcheck="false"' : "") + ">" + esc(hdr(table, key)) + "</th>";
    }

    function editCell(obj, key, editing, cls) {
        var v = obj[key] == null ? "" : obj[key];
        return '<td class="' + (cls || "") + '" data-k="' + key + '"' + (editing ? ' contenteditable="true" spellcheck="false"' : "") + ">" + esc(v) + "</td>";
    }

    function actCell(kind, idx, extra) {
        return '<td class="act"><div class="row-act">' +
            '<button type="button" data-act="up" data-kind="' + kind + '" data-i="' + idx + '" title="เลื่อนขึ้น">↑</button>' +
            '<button type="button" data-act="down" data-kind="' + kind + '" data-i="' + idx + '" title="เลื่อนลง">↓</button>' +
            '<button type="button" data-act="del" data-kind="' + kind + '" data-i="' + idx + '" title="ลบแถว">✕</button>' +
            "</div>" + (extra || "") + "</td>";
    }

    function renderChanges() {
        var ed = state.edit.chg;
        var rows = monthChanges();
        var t = $("#chgTable");
        t.classList.toggle("is-edit", ed);
        var html = "<thead><tr>" + thCell("chg", "Corner", "", ed) + thCell("chg", "Top", ' colspan="2"', ed) + (ed ? '<th class="act" rowspan="2"></th>' : "") + "</tr>" +
            "<tr>" + thCell("chg", "Date", "", ed) + thCell("chg", "Plan", "", ed) + thCell("chg", "Cause", "", ed) + "</tr></thead><tbody>";
        if (!rows.length) {
            html += '<tr class="empty"><td colspan="' + (ed ? 4 : 3) + '">ไม่มีการเปลี่ยนตารางเดินรถหรือแผนเดินรถในเดือนนี้</td></tr>';
        }
        rows.forEach(function (r, i) {
            html += '<tr data-row="' + i + '">' + editCell(r, "Date", ed) + editCell(r, "Plan", ed) + editCell(r, "Cause", ed) + (ed ? actCell("chg", i) : "") + "</tr>";
        });
        html += '<tr class="sum"><td>รวม</td><td colspan="2" class="hot">' + rows.length + " ครั้ง</td>" + (ed ? "<td class=\"act\"></td>" : "") + "</tr></tbody>";
        t.innerHTML = html;
        $("#chgNote").textContent = "เดือน" + M.full(state.month) + " · ตั้งแต่วันที่ 1 – " + M.lastDay(state.month) + " " + M.abbr(state.month);
        $('[data-add="chg"]').hidden = !ed;
        $('[data-edit="chg"]').textContent = ed ? "✓ เสร็จสิ้น" : "แก้ไข";
        $('[data-edit="chg"]').classList.toggle("is-on", ed);
    }

    /* =========================================================
       ตาราง: สาเหตุความล่าช้า / ยกเลิก
       ========================================================= */

    var INC_COLS = ["Date", "Time", "Line", "FromStation", "FromSide", "To", "ToStation", "ToSide", "Cause", "Delayed", "Cancelled", "DelayMin"];

    function dayNum(s) {
        var m = String(s || "").match(/\d+/);
        return m ? Number(m[0]) : 99;
    }

    function incFiltered(rows) {
        var f = state.f;
        var q = f.q.trim().toLowerCase();
        var out = rows.filter(function (r) {
            if (f.line !== "all" && r.Line !== f.line) return false;
            if (f.cat !== "all" && (r.Category || "อื่น ๆ") !== f.cat) return false;
            if (f.flag === "cancel" && !((r.Cancelled || 0) >= state.thrCancel)) return false;
            if (f.flag === "delay" && !((r.DelayMin || 0) >= state.thrDelay)) return false;
            if (q) {
                var hay = INC_COLS.map(function (k) { return r[k]; }).join(" ").toLowerCase() + " " + lineName(r.Line) + " " + (r.Category || "");
                if (hay.indexOf(q) === -1) return false;
            }
            return true;
        });
        var by = {
            cancel: function (a, b) { return (b.Cancelled || 0) - (a.Cancelled || 0); },
            delay: function (a, b) { return (b.DelayMin || 0) - (a.DelayMin || 0); },
            trips: function (a, b) { return (b.Delayed || 0) - (a.Delayed || 0); }
        }[f.sort];
        if (by) out.sort(by);
        return out;
    }

    function causeHTML(text) {
        return D.richCause(text).map(function (segs) {
            var inner = segs.map(function (s) {
                var cls = (s.b ? " b" : "") + (s.u ? " u" : "") + (s.red ? " r" : "");
                return cls ? '<span class="' + cls.trim() + '">' + esc(s.text) + "</span>" : esc(s.text);
            }).join("");
            return '<span class="ln">' + (inner || "&nbsp;") + "</span>";
        }).join("");
    }

    function renderChips(rows) {
        var f = state.f;
        var cnt = function (fn) { return rows.filter(fn).length; };
        var chip = function (group, val, label, n) {
            return '<button type="button" data-g="' + group + '" data-v="' + esc(val) + '"' + (f[group] === val ? ' class="is-on"' : "") + ">" + esc(label) + (n != null ? "<em>" + n + "</em>" : "") + "</button>";
        };
        var cats = [];
        rows.forEach(function (r) { var c = r.Category || "อื่น ๆ"; if (cats.indexOf(c) === -1) cats.push(c); });
        var html = chip("line", "all", "ทุกสาย", rows.length) +
            chip("line", "North", "สายเหนือ", cnt(function (r) { return r.Line === "North"; })) +
            chip("line", "West", "สายตะวันตก", cnt(function (r) { return r.Line === "West"; })) +
            '<span class="sep"></span>' +
            chip("flag", "all", "ทุกเหตุการณ์") +
            chip("flag", "cancel", "ยกเลิกมาก ≥ " + state.thrCancel, cnt(function (r) { return (r.Cancelled || 0) >= state.thrCancel; })) +
            chip("flag", "delay", "ล่าช้านาน ≥ " + state.thrDelay + " นาที", cnt(function (r) { return (r.DelayMin || 0) >= state.thrDelay; }));
        if (cats.length) {
            html += '<span class="sep"></span>' + chip("cat", "all", "ทุกหมวด") +
                cats.map(function (c) { return chip("cat", c, c, cnt(function (r) { return (r.Category || "อื่น ๆ") === c; })); }).join("");
        }
        $("#incChips").innerHTML = html;
    }

    function renderIncidents() {
        var ed = state.edit.inc;
        var all = monthIncidents();
        var rows = ed ? all : incFiltered(all);
        var t = $("#incTable");
        t.classList.toggle("is-edit", ed);

        $$("#incCard .tools input, #incCard .tools select").forEach(function (el) { el.disabled = ed; });
        $("#incChips").hidden = ed;
        if (!ed) renderChips(all);

        var html = "<thead><tr>" + INC_COLS.map(function (k) { return thCell("inc", k, "", ed); }).join("") + (ed ? '<th class="act">หมวด / จัดการ</th>' : "") + "</tr></thead><tbody>";

        if (!all.length) {
            html += '<tr class="empty"><td colspan="' + (ed ? 13 : 12) + '">ไม่มีเหตุการณ์ล่าช้า / ยกเลิกเที่ยววิ่งในเดือนนี้' + (ed ? " · กด “＋ เพิ่มเหตุการณ์” ด้านล่าง" : "") + "</td></tr>";
        } else if (!rows.length) {
            html += '<tr class="empty"><td colspan="12">ไม่พบรายการตามตัวกรอง</td></tr>';
        }

        rows.forEach(function (r) {
            var idx = all.indexOf(r);
            html += '<tr data-row="' + idx + '">';
            INC_COLS.forEach(function (k) {
                if (k === "Cause") {
                    html += '<td class="cause" data-k="Cause"' + (ed ? ' contenteditable="true" spellcheck="false"' : "") + ">" + (ed ? esc(r.Cause) : causeHTML(r.Cause)) + "</td>";
                } else if (k === "Line") {
                    html += '<td data-k="Line"' + (ed ? ' contenteditable="true"' : "") + ">" + esc(lineName(r.Line)) + "</td>";
                } else if (k === "Delayed" || k === "Cancelled" || k === "DelayMin") {
                    var v = r[k] == null || r[k] === "" ? (k === "Delayed" && !ed ? null : 0) : r[k];   // ว่าง = รายงานไม่ได้แยกจำนวน
                    var hot = (k === "Cancelled" && v > 0) || (k === "DelayMin" && v >= state.thrDelay) || (k === "Delayed" && v > 0);
                    html += '<td class="n' + (hot ? " hot" : "") + '" data-k="' + k + '"' + (ed ? ' contenteditable="true" inputmode="numeric"' : "") + ">" + fmt(v) + "</td>";
                } else {
                    html += editCell(r, k, ed);
                }
            });
            if (ed) {
                html += actCell("inc", idx, '<select class="cat" data-i="' + idx + '" aria-label="หมวดสาเหตุ" style="margin-top:6px">' +
                    D.CATEGORIES.map(function (c) { return "<option" + ((r.Category || "อื่น ๆ") === c ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select>");
            }
            html += "</tr>";
        });

        if (all.length) {
            var sum = function (list, k) { return list.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0); };
            var src = ed ? all : rows;
            var label = (!ed && rows.length !== all.length) ? "รวม (ตามตัวกรอง " + rows.length + " จาก " + all.length + " รายการ)" : "รวม";
            html += '<tr class="sum"><td colspan="9">' + label + "</td>" +
                '<td class="n">' + (src.some(function (r) { return r.Delayed != null && r.Delayed !== ""; }) ? fmt(sum(src, "Delayed")) : "–") + '</td><td class="n hot">' + fmt(sum(src, "Cancelled")) + '</td><td class="n">' + fmt(sum(src, "DelayMin")) + "</td>" +
                (ed ? '<td class="act"></td>' : "") + "</tr>";
        }
        html += "</tbody>";
        t.innerHTML = html;

        var totC = all.reduce(function (a, r) { return a + (r.Cancelled || 0); }, 0);
        $("#incNote").textContent = "เดือน" + M.full(state.month) + " · " + all.length + " เหตุการณ์ · ยกเลิกรวม " + fmt(totC) + " เที่ยว";
        $('[data-add="inc"]').hidden = !ed;
        $('[data-edit="inc"]').textContent = ed ? "✓ เสร็จสิ้น" : "แก้ไข";
        $('[data-edit="inc"]').classList.toggle("is-on", ed);
    }

    /* ---------------- แถบแก้ไข / ฉบับร่าง ---------------- */

    function renderEditBars() {
        var canSave = window.RedlineGitHub && RedlineGitHub.canSave();
        ["inc", "chg"].forEach(function (kind) {
            var bar = $('[data-editbar="' + kind + '"]');
            var ed = state.edit[kind];
            var draft = hasDraft();
            if (!ed && !draft) { bar.hidden = true; return; }
            bar.hidden = false;
            var months = Object.keys(touched).sort().map(function (m) { return M.abbr(m); }).join(", ");
            bar.innerHTML = '<span class="grow">' +
                (ed ? "✎ โหมดแก้ไข · คลิกข้อความในตาราง (รวมหัวตาราง) เพื่อแก้ได้ทันที · บันทึกเป็นฉบับร่างในเครื่องให้อัตโนมัติ" : "✎ มีฉบับร่างที่ยังไม่ได้บันทึกขึ้น GitHub") +
                (draft ? " · เดือนที่แก้: " + months : "") + "</span>" +
                (draft ? (canSave
                    ? '<button type="button" class="pill red" data-draft="save">บันทึกขึ้น GitHub</button>'
                    : '<a class="pill" href="admin.html" title="เข้าสู่ระบบ + ใส่ GitHub token ที่หน้าจัดการข้อมูล">เข้าสู่ระบบเพื่อบันทึก</a>') +
                    '<button type="button" class="pill green" data-draft="xlsx">ดาวน์โหลด Excel</button>' +
                    '<button type="button" class="pill" data-draft="discard">ทิ้งฉบับร่าง</button>' : "");
        });
    }

    async function saveDraftToGitHub(btn) {
        if (!window.RedlineGitHub || !RedlineGitHub.canSave()) { toast("กรุณาเข้าสู่ระบบที่หน้าจัดการข้อมูลก่อน", "err"); return; }
        btn.disabled = true;
        btn.textContent = "กำลังบันทึก…";
        try {
            var remote;
            try {
                var buf = await RedlineGitHub.readFile(D.FILE);
                remote = D.fromWorkbook(XLSX.read(buf, { type: "array", cellDates: true }));
            } catch (e) {
                remote = JSON.parse(JSON.stringify(model));
            }
            applyDraft(remote, {
                touched: Object.keys(touched),
                incidents: model.incidents.filter(function (r) { return touched[r.Month]; }),
                changes: model.changes.filter(function (r) { return touched[r.Month]; }),
                headers: model.headers
            });
            var months = Object.keys(touched).sort().map(function (m) { return M.abbr(m); }).join(", ");
            await RedlineGitHub.saveFile(D.FILE, D.toArrayBuffer(remote), "อัปเดตรายงาน LOS " + months);
            model = remote;
            touched = {};
            saveDraft();
            state.edit.inc = state.edit.chg = false;
            renderAll();
            toast("บันทึกขึ้น GitHub แล้ว · หน้าเว็บจะอัปเดตภายใน 1–2 นาที", "ok");
        } catch (e) {
            console.error(e);
            toast("บันทึกไม่สำเร็จ: " + e.message, "err");
            btn.disabled = false;
            btn.textContent = "บันทึกขึ้น GitHub";
        }
    }

    function downloadBlob(blob, name) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }

    /* =========================================================
       Line Load
       ========================================================= */

    function renderLineLoad() {
        destroyChart("ll");
        $$("#llTabs button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.line === state.llLine); });
        var rows = D.forMonth(model.lineLoad, state.month).filter(function (r) { return r.Line === state.llLine; })
            .sort(function (a, b) { return (a.Order || 0) - (b.Order || 0); });
        var info = D.forMonth(model.lineLoadInfo, state.month).filter(function (r) { return r.Line === state.llLine; })[0] || {};
        var has = rows.some(function (r) { return r.Down != null || r.Up != null; });
        var monthly = String(info.Basis || "").toLowerCase() === "month";
        $("#llTitle").textContent = monthly ? "Line Load ผู้โดยสารสะสมรายช่วงสถานี" : "Line Load ช่วงเวลาเร่งด่วน";
        $("#llNote").textContent = monthly
            ? "ผู้โดยสารสะสมทั้งเดือนในแต่ละช่วงสถานี (รูปแบบรายงานก่อน ต.ค. 2567) · ไม่รวม EMV Contactless gate"
            : "คำนวณเฉพาะผู้โดยสารที่เข้าระบบผ่าน AFC ของรถไฟฟ้าสายสีแดง ไม่รวม EMV Contactless gate";
        $("#llEmpty").hidden = has;
        $("#llCard .ll-body").hidden = !has;
        if (!has) return;

        var segs = [];
        var prev = null;
        rows.forEach(function (r, i) {
            if (r.Label) { prev = r.Label; return; }
            var next = null;
            for (var j = i + 1; j < rows.length; j++) if (rows[j].Label) { next = rows[j].Label; break; }
            segs.push({ label: (prev || "") + "–" + (next || ""), down: r.Down, up: r.Up });
        });

        var ax = axisColors();
        // ให้แท่ง Down/Up ของแต่ละช่วงอยู่ชิดกัน ไม่ว่าจะมีกี่ช่วง
        var plotW = Math.max(200, ($("#llChart").parentNode.clientWidth || 800) - 80);
        var catW = plotW / Math.max(1, segs.length);
        var bw = cardOpt("llCard", "barW", settings.barW) || Math.round(Math.min(56, Math.max(24, catW * 0.3)));
        var catPct = Math.min(0.86, (2 * bw + 6) / catW);
        var llBar = { borderRadius: 5, barPercentage: 0.94, categoryPercentage: catPct, maxBarThickness: bw + 6 };
        charts.ll = new Chart($("#llChart"), {
            type: "bar",
            data: {
                labels: segs.map(function (s) { return s.label; }),
                datasets: [
                    Object.assign({ label: monthly ? "Down (เข้าเมือง)" : "Down (เข้าเมือง " + (info.DownTime || "") + ")", data: segs.map(function (s) { return s.down; }), backgroundColor: cssVar("--c-total", "llCard") }, llBar),
                    Object.assign({ label: monthly ? "Up (ออกเมือง)" : "Up (ออกเมือง " + (info.UpTime || "") + ")", data: segs.map(function (s) { return s.up; }), backgroundColor: cssVar("--c-north", "llCard") }, llBar)
                ]
            },
            plugins: window.ChartDataLabels ? [window.ChartDataLabels] : [],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                layout: { padding: { top: 20 } },
                plugins: {
                    legend: { position: "bottom", labels: { color: ax.tick, usePointStyle: true, boxWidth: 10, font: { family: "Sarabun", size: 13 } } },
                    datalabels: { anchor: "end", align: "end", color: ax.label, font: { size: 10.5, weight: "700" }, formatter: function (v) { return v == null ? "" : fmt(v); }, display: segs.length <= 14 && cardOpt("llCard", "labels", true) }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: ax.tick, font: { family: "Sarabun", size: 11.5 }, maxRotation: 0, autoSkip: false } },
                    y: { beginAtZero: true, grid: { color: ax.grid }, ticks: { color: ax.tick }, title: { display: true, text: monthly ? "ผู้โดยสารสะสมทั้งเดือน (คน)" : "ผู้โดยสาร (คน/ชม.)", color: ax.tick } }
                }
            }
        });

        var cap = info.MaxCapacity || 0;
        var maxOf = function (k) {
            var best = null;
            segs.forEach(function (s) { if (s[k] != null && (!best || s[k] > best.v)) best = { v: s[k], at: s.label }; });
            return best;
        };
        var d = maxOf("down"), u = maxOf("up");
        var box = function (title, m, time) {
            if (!m) return "";
            return '<div class="ll-box"><small>' + title + " · " + esc(time || "") + "</small><b>" + (cap ? fmt(m.v / cap * 100, 2) + "%" : fmt(m.v)) + "</b><span>" + fmt(m.v) + " คน · ช่วง " + esc(m.at) + "</span></div>";
        };
        if (monthly) {
            var pc = function (v) { return v == null ? "–" : fmt(v * 100, 2) + "%"; };
            var mbox = function (title, m) {
                return m ? '<div class="ll-box"><small>' + title + "</small><b>" + fmt(m.v) + "</b><span>คน/เดือน · ช่วง " + esc(m.at) + "</span></div>" : "";
            };
            $("#llSide").innerHTML =
                '<div class="ll-box dark"><small>' + (info.LoadUp != null || info.LoadDown != null ? "Line Load (สรุปทั้งเดือน)" : "ผู้โดยสารสะสมทั้งเดือน") + "</small><b>" +
                (info.LoadUp != null || info.LoadDown != null ? pc(Math.max(info.LoadUp || 0, info.LoadDown || 0)) : fmt(Math.max(d ? d.v : 0, u ? u.v : 0))) +
                "</b><span>Up " + pc(info.LoadUp) + " · Down " + pc(info.LoadDown) + "<br>Load Factor Up " + pc(info.LFUp) + " · Down " + pc(info.LFDown) + "</span></div>" +
                mbox("สูงสุดขาเข้า (Down)", d) + mbox("สูงสุดขาออก (Up)", u);
            return;
        }
        $("#llSide").innerHTML =
            '<div class="ll-box dark"><small>ความจุสูงสุด (Max Capacity)</small><b>' + fmt(cap) + "</b><span>คน/ชั่วโมง/ทิศทาง</span></div>" +
            box("Max Line Load ขาเข้า (Down)", d, info.DownTime) + box("Max Line Load ขาออก (Up)", u, info.UpTime);
    }

    /* =========================================================
       Load Factor
       ========================================================= */

    function renderLoadFactor() {
        destroyChart("lf");
        $$("#lfLine button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.line === state.lfLine); });
        $$("#lfDay button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.day === state.lfDay); });
        var rows = D.forMonth(model.loadFactor, state.month).filter(function (r) {
            return r.Line === state.lfLine && String(r.DayType).toLowerCase() === state.lfDay.toLowerCase();
        });
        var has = rows.length > 0;
        $("#lfEmpty").hidden = has;
        if (!has) {
            var lfi = D.forMonth(model.lineLoadInfo, state.month).filter(function (r) { return r.Line === state.lfLine; })[0];
            var p2 = function (v) { return v == null ? "–" : fmt(v * 100, 2) + "%"; };
            $("#lfEmpty").textContent = lfi && (lfi.LFUp != null || lfi.LFDown != null)
                ? "รายงานเดือนนี้ไม่มีกราฟ Load Factor รายชั่วโมง · ค่าสรุปทั้งเดือน " + (state.lfLine === "West" ? "สายตะวันตก" : "สายเหนือ") + ": Up " + p2(lfi.LFUp) + " · Down " + p2(lfi.LFDown)
                : "ยังไม่มีข้อมูล Load Factor ของเดือนนี้ · เพิ่มได้ที่หน้า \"จัดการข้อมูล\"";
        }
        $("#lfCard .chart-box").hidden = !has;
        if (!has) return;

        var up = rows.map(function (r) { return r.Up == null ? null : r.Up * 100; });
        var down = rows.map(function (r) { return r.Down == null ? null : r.Down * 100; });
        var top = Math.max.apply(null, up.concat(down).filter(function (v) { return v != null; }).concat([1]));
        var yMax = Math.ceil(top * 1.15 / 5) * 5;
        var ax = axisColors();

        charts.lf = new Chart($("#lfChart"), {
            data: {
                labels: rows.map(function (r) { return r.Period; }),
                datasets: [
                    { type: "line", label: "Up (ออกเมือง)", data: up, borderColor: cssVar("--c-north", "lfCard"), backgroundColor: cssVar("--c-north", "lfCard"), tension: 0.3, pointRadius: 3, borderWidth: 2.5 },
                    { type: "line", label: "Down (เข้าเมือง)", data: down, borderColor: cssVar("--c-total", "lfCard"), backgroundColor: cssVar("--c-total", "lfCard"), tension: 0.3, pointRadius: 3, borderWidth: 2.5 },
                    { type: "bar", label: "ช่วงเร่งด่วน", data: rows.map(function (r) { return r.Peak ? yMax : null; }), backgroundColor: isDark() ? "rgba(255,255,255,0.07)" : "rgba(27,20,22,0.07)", barPercentage: 1, categoryPercentage: 1, order: 10 }
                ]
            },
            plugins: window.ChartDataLabels ? [window.ChartDataLabels] : [],
            options: {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: "index", intersect: false },
                plugins: {
                    legend: { position: "bottom", labels: { color: ax.tick, usePointStyle: true, boxWidth: 10, font: { family: "Sarabun", size: 13 } } },
                    datalabels: { display: false },
                    tooltip: {
                        filter: function (c) { return c.dataset.type === "line"; },
                        callbacks: { label: function (c) { return c.dataset.label + ": " + (c.raw == null ? "–" : c.raw.toFixed(2) + "%"); } }
                    }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: ax.tick, font: { family: "Sarabun", size: 11 }, maxRotation: 50 } },
                    y: { min: 0, max: yMax, grid: { color: ax.grid }, ticks: { color: ax.tick, callback: function (v) { return v + "%"; } } }
                }
            }
        });
    }

    /* =========================================================
       แผงปรับแต่ง
       ========================================================= */

    function renderCustom() {
        var cp = function (def) {
            return '<label class="cp"><input type="color" data-var="' + def[0] + '" value="' + color(def[0]) + '" /><span>' + def[1] + "</span><code>" + color(def[0]).toUpperCase() + "</code></label>";
        };
        $("#colorsData").innerHTML = COLOR_DEFS.data.map(cp).join("");
        $("#colorsTable").innerHTML = COLOR_DEFS.table.map(cp).join("");
        $("#presets").innerHTML = PRESETS.map(function (p, i) {
            return '<button type="button" data-preset="' + i + '">' + p[1].map(function (c) { return '<i style="background:' + c + '"></i>'; }).join("") + p[0] + "</button>";
        }).join("");
        $("#rgWidth").value = settings.width;
        $("#rgHeight").value = settings.chartH;
        $("#rgBar").value = settings.barW;
        updateCustomLabels();
    }

    function updateCustomLabels() {
        $("#rgWidthV").textContent = settings.width + " px";
        $("#rgHeightV").textContent = settings.chartH + " px";
        $("#rgBarV").textContent = settings.barW ? settings.barW + " px" : "อัตโนมัติ";
        $("#custPeek").innerHTML = ["--c-north", "--c-west", "--c-total", "--c-th"].map(function (v) { return '<i style="background:' + color(v) + '"></i>'; }).join("") +
            "<span>กว้าง " + settings.width + " · กราฟสูง " + settings.chartH + "</span>";
        $$(".cp input").forEach(function (i) { i.value = color(i.dataset.var); i.parentNode.querySelector("code").textContent = color(i.dataset.var).toUpperCase(); });
    }

    var redrawTimer = null;
    function redrawCharts() {
        clearTimeout(redrawTimer);
        redrawTimer = setTimeout(function () {
            renderTrend();
            renderLineLoad();
            renderLoadFactor();
        }, 120);
    }

    /* ---------------- ขนาดการ์ด ½ ⅔ เต็ม ---------------- */

    function initSizes() {
        $$("[data-size]").forEach(function (card) {
            var key = card.dataset.size;
            var def = card.classList.contains("s6") ? 6 : card.classList.contains("s8") ? 8 : 12;
            card.dataset.sizeDefault = def;
            var cur = settings.sizes[key] || def;
            setCardSize(card, cur);
            var box = card.querySelector(".sz");
            if (!box) return;
            box.innerHTML = [[6, "½"], [8, "⅔"], [12, "เต็ม"]].map(function (s) {
                return '<button type="button" data-sz="' + s[0] + '" title="ความกว้างการ์ด ' + s[1] + '"' + (s[0] === cur ? ' class="is-on"' : "") + ">" + s[1] + "</button>";
            }).join("");
        });
    }

    function setCardSize(card, n) {
        card.classList.remove("s6", "s8", "s12");
        card.classList.add("s" + n);
        $$(".sz button", card).forEach(function (b) { b.classList.toggle("is-on", Number(b.dataset.sz) === n); });
    }

    /* =========================================================
       PNG
       ========================================================= */

    async function exportPNG(targetId, btn) {
        var el = document.getElementById(targetId);
        if (!el || typeof html2canvas === "undefined") { toast("ไม่พบไลบรารีสร้างภาพ", "err"); return; }
        var card = el.closest(".card") || el;
        var old = btn ? btn.textContent : "";
        if (btn) { btn.disabled = true; btn.textContent = "…"; }
        card.classList.add("is-capturing");
        try {
            var bg = getComputedStyle(card).backgroundColor || "#ffffff";
            var canvas = await html2canvas(el, { scale: 2, backgroundColor: bg, useCORS: true, logging: false });
            canvas.toBlob(function (b) { downloadBlob(b, "LOS_" + state.month + "_" + targetId + ".png"); }, "image/png");
            toast("ดาวน์โหลดภาพ PNG แล้ว", "ok");
        } catch (e) {
            console.error(e);
            toast("สร้างภาพไม่สำเร็จ: " + e.message, "err");
        } finally {
            card.classList.remove("is-capturing");
            if (btn) { btn.disabled = false; btn.textContent = old; }
        }
    }

    async function exportPPT(kind, btn) {
        if (!window.LOSPPT) { toast("ไม่พบตัวสร้าง PPT", "err"); return; }
        var old = btn.innerHTML;
        btn.disabled = true;
        btn.textContent = "กำลังสร้างไฟล์ PPT…";
        try {
            var res = await LOSPPT.build({
                kind: kind,
                month: state.month,
                stats: stats,
                model: model,
                colors: {
                    north: customColor("--c-north", "trendCard"), west: customColor("--c-west", "trendCard"), total: customColor("--c-total", "trendCard"),
                    contract: customColor("--c-contract", "trendCard"), hot: customColor("--c-hot", "incCard")
                }
            });
            downloadBlob(res.blob, res.name);
            toast("ดาวน์โหลด " + res.name + " แล้ว (" + res.slides + " สไลด์)", "ok");
        } catch (e) {
            console.error(e);
            toast("สร้าง PPT ไม่สำเร็จ: " + e.message, "err");
        } finally {
            btn.disabled = false;
            btn.innerHTML = old;
        }
    }

    /* =========================================================
       แก้ไขตาราง
       ========================================================= */

    function rowsFor(kind) { return kind === "inc" ? monthIncidents() : monthChanges(); }
    function listFor(kind) { return kind === "inc" ? model.incidents : model.changes; }

    function onCellInput(e) {
        var cell = e.target.closest("[contenteditable]");
        if (!cell) return;
        var table = cell.closest("table");
        var kind = table.id === "incTable" ? "inc" : "chg";
        var text = cell.innerText.replace(/\u00a0/g, " ").replace(/\n$/, "");

        if (cell.dataset.h) {
            var key = cell.dataset.h;
            model.headers[kind] = model.headers[kind] || {};
            if (text.trim() === "" || text === D.DEFAULT_HEADERS[kind][key]) delete model.headers[kind][key];
            else model.headers[kind][key] = text;
            markDirty();
            return;
        }

        var tr = cell.closest("tr[data-row]");
        if (!tr) return;
        var obj = rowsFor(kind)[Number(tr.dataset.row)];
        if (!obj) return;
        var k = cell.dataset.k;
        if (k === "Delayed" || k === "Cancelled" || k === "DelayMin") {
            var n = parseFloat(text.replace(/[^\d.\-]/g, ""));
            obj[k] = isNaN(n) ? 0 : n;
        } else if (k === "Line") {
            obj[k] = D.normLine(text);
        } else {
            obj[k] = text;
        }
        markDirty();
    }

    function onCellBlur(e) {
        var cell = e.target.closest && e.target.closest("[contenteditable]");
        if (!cell || cell.dataset.h) return;
        var table = cell.closest("table");
        // อัปเดตแถวรวมโดยไม่วาดทั้งตาราง (ไม่ให้เคอร์เซอร์กระโดด)
        if (table && table.id === "incTable") {
            var all = monthIncidents();
            var sum = function (k) { return all.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0); };
            var s = table.querySelector("tr.sum");
            if (s) {
                var tds = s.querySelectorAll("td.n");
                tds[0].textContent = fmt(sum("Delayed"));
                tds[1].textContent = fmt(sum("Cancelled"));
                tds[2].textContent = fmt(sum("DelayMin"));
            }
            if (cell.dataset.k === "Line") cell.textContent = lineName(rowsFor("inc")[Number(cell.closest("tr").dataset.row)].Line);
        }
    }

    function rowAction(btn) {
        var kind = btn.dataset.kind;
        var rows = rowsFor(kind);
        var i = Number(btn.dataset.i);
        var list = listFor(kind);
        var obj = rows[i];
        if (!obj) return;
        if (btn.dataset.act === "del") {
            if (!confirm("ลบแถวนี้?")) return;
            list.splice(list.indexOf(obj), 1);
        } else {
            var j = btn.dataset.act === "up" ? i - 1 : i + 1;
            if (j < 0 || j >= rows.length) return;
            var a = list.indexOf(obj), b = list.indexOf(rows[j]);
            list[a] = rows[j];
            list[b] = obj;
        }
        markDirty();
        if (kind === "inc") renderIncidents(); else renderChanges();
    }

    function addRow(kind) {
        var id = state.month;
        var be = M.yearBE(id);
        if (kind === "inc") {
            model.incidents.push({
                Month: id, Date: "1 " + M.abbrOnly(id) + " " + be, Time: "", Line: "North", FromStation: "", FromSide: "",
                To: "-", ToStation: "-", ToSide: "-", Cause: "", Delayed: 0, Cancelled: 0, DelayMin: 0, Category: D.CATEGORIES[D.CATEGORIES.length - 1]
            });
            markDirty();
            renderIncidents();
            var last = $$("#incTable tr[data-row]").pop();
            if (last) last.querySelector('[data-k="Date"]').focus();
        } else {
            model.changes.push({ Month: id, Date: "1 " + shortBE(id).trim(), Plan: "", Cause: "" });
            markDirty();
            renderChanges();
            var lr = $$("#chgTable tr[data-row]").pop();
            if (lr) lr.querySelector('[data-k="Date"]').focus();
        }
    }

    /* =========================================================
       ผูกเหตุการณ์
       ========================================================= */

    function bindStatic() {
        injectCardButtons();
        applySettings();
        initSizes();
        bindPeriodBar();

        document.addEventListener("click", function (e) {
            var g = e.target.closest("[data-gear]");
            if (g) { e.stopPropagation(); openCardPop(g.dataset.gear, g); return; }
            if (!e.target.closest("#cardPop")) closeCardPop();
        }, true);
        document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeCardPop(); });

        $("#yearTabs").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-year]");
            if (!b) return;
            var months = monthsOfYear(Number(b.dataset.year)).filter(function (id) { return statById[id]; });
            if (!months.length) return;
            // เดือนเดียวกันของปีนั้น ถ้ามี ไม่งั้นเดือนล่าสุดของปีนั้น
            var same = months.filter(function (id) { return id.slice(5) === state.month.slice(5); })[0];
            selectMonth(same || months[months.length - 1]);
        });

        $("#yearMode").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-ymode]");
            if (!b || b.dataset.ymode === state.ymode) return;
            state.ymode = b.dataset.ymode;
            try { localStorage.setItem("redline-los-ymode", state.ymode); } catch (er) { /* ignore */ }
            renderYearbar();
            renderMonthStrip();
        });

        $("#monthStrip").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-month]");
            if (b && !b.disabled) selectMonth(b.dataset.month);
        });

        document.addEventListener("keydown", function (e) {
            if (e.target.closest && e.target.closest("input, select, textarea, [contenteditable]")) return;
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            var ids = monthsWithStats();
            var i = ids.indexOf(state.month) + (e.key === "ArrowRight" ? 1 : -1);
            if (ids[i]) selectMonth(ids[i]);
        });

        /* สถิติย้อนหลัง */
        $("#trendTabs").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-metric]");
            if (!b) return;
            state.trendMetric = b.dataset.metric;
            renderTrend();
        });
        $("#trendRange").addEventListener("change", function () { state.trendRange = this.value; renderTrend(); });
        $("#trendExpand").addEventListener("click", function () {
            state.expanded = !state.expanded;
            renderTrend();
            if (!state.expanded) $("#trendCard").scrollIntoView({ behavior: "smooth", block: "start" });
        });

        /* Line Load / Load Factor */
        $("#llTabs").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-line]");
            if (b) { state.llLine = b.dataset.line; renderLineLoad(); }
        });
        $("#lfLine").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-line]");
            if (b) { state.lfLine = b.dataset.line; renderLoadFactor(); }
        });
        $("#lfDay").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-day]");
            if (b) { state.lfDay = b.dataset.day; renderLoadFactor(); }
        });

        /* ตัวกรองเหตุการณ์ */
        $("#incSearch").addEventListener("input", function () { state.f.q = this.value; renderIncidents(); });
        $("#incSort").addEventListener("change", function () { state.f.sort = this.value; renderIncidents(); });
        $("#thrCancel").addEventListener("input", function () { state.thrCancel = Math.max(1, Number(this.value) || 1); renderIncidents(); });
        $("#thrDelay").addEventListener("input", function () { state.thrDelay = Math.max(1, Number(this.value) || 1); renderIncidents(); });
        $("#incChips").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-g]");
            if (!b) return;
            state.f[b.dataset.g] = b.dataset.v;
            renderIncidents();
        });

        /* แก้ไข */
        $$("[data-edit]").forEach(function (b) {
            b.addEventListener("click", function () {
                var kind = b.dataset.edit;
                state.edit[kind] = !state.edit[kind];
                if (kind === "inc" && state.edit.inc) state.f = { line: "all", flag: "all", cat: "all", q: state.f.q, sort: "date" };
                if (kind === "inc") renderIncidents(); else renderChanges();
                renderEditBars();
                if (!state.edit[kind] && hasDraft()) toast("เก็บเป็นฉบับร่างในเครื่องแล้ว · กด “บันทึกขึ้น GitHub” เพื่อให้ทุกคนเห็น");
            });
        });
        $$("[data-add]").forEach(function (b) { b.addEventListener("click", function () { addRow(b.dataset.add); }); });

        ["#incTable", "#chgTable"].forEach(function (sel) {
            var t = $(sel);
            t.addEventListener("input", onCellInput);
            t.addEventListener("focusout", onCellBlur);
            t.addEventListener("click", function (e) {
                var b = e.target.closest("button[data-act]");
                if (b) rowAction(b);
            });
            t.addEventListener("keydown", function (e) {
                // Enter ใน th / ช่องสั้น = ไปช่องถัดไป ; Shift+Enter = ขึ้นบรรทัดใหม่
                var cell = e.target.closest("[contenteditable]");
                if (!cell || e.key !== "Enter" || e.shiftKey) return;
                if (cell.dataset.k === "Cause" || cell.dataset.k === "Plan") return;
                e.preventDefault();
                cell.blur();
            });
            t.addEventListener("paste", function (e) {
                var cell = e.target.closest("[contenteditable]");
                if (!cell) return;
                e.preventDefault();
                var text = (e.clipboardData || window.clipboardData).getData("text/plain");
                document.execCommand("insertText", false, text);
            });
        });
        $("#incTable").addEventListener("change", function (e) {
            var s = e.target.closest("select.cat");
            if (!s) return;
            var obj = monthIncidents()[Number(s.dataset.i)];
            if (obj) { obj.Category = s.value; markDirty(); }
        });

        document.addEventListener("click", function (e) {
            var d = e.target.closest("[data-draft]");
            if (d) {
                if (d.dataset.draft === "save") saveDraftToGitHub(d);
                if (d.dataset.draft === "xlsx") {
                    var wb = D.toArrayBuffer(model);
                    downloadBlob(new Blob([wb], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), "los-data.xlsx");
                    toast("ดาวน์โหลด los-data.xlsx แล้ว · อัปโหลดได้ที่หน้าจัดการข้อมูล", "ok");
                }
                if (d.dataset.draft === "discard") {
                    if (!confirm("ทิ้งการแก้ไขที่ยังไม่ได้บันทึกทั้งหมด?")) return;
                    saveJSON(DRAFT_KEY, null);
                    location.reload();
                }
                return;
            }
            var png = e.target.closest("[data-png]");
            if (png) { exportPNG(png.dataset.png, png); return; }
            var ppt = e.target.closest("[data-ppt]");
            if (ppt) { exportPPT(ppt.dataset.ppt, ppt); return; }
            var sz = e.target.closest(".sz button[data-sz]");
            if (sz) {
                var card = sz.closest("[data-size]");
                var n = Number(sz.dataset.sz);
                setCardSize(card, n);
                if (n === Number(card.dataset.sizeDefault)) delete settings.sizes[card.dataset.size];
                else settings.sizes[card.dataset.size] = n;
                saveSettings();
            }
        });

        $("#pptAllBtn").addEventListener("click", function () { exportPPT("all", this); });

        /* ปรับแต่ง */
        $("#customBtn").addEventListener("click", function () {
            var c = $("#custCard");
            if (c.classList.contains("is-collapsed")) {
                var t = c.querySelector("[data-collapse-toggle]");
                if (t) t.click();
            }
            c.scrollIntoView({ behavior: "smooth", block: "start" });
        });
        $("#custCard").addEventListener("input", function (e) {
            var i = e.target;
            if (i.matches(".cp input")) {
                if (i.value.toLowerCase() === colorDefault(i.dataset.var).toLowerCase()) delete settings.colors[i.dataset.var];
                else settings.colors[i.dataset.var] = i.value;
            } else if (i.id === "rgWidth") settings.width = Number(i.value);
            else if (i.id === "rgHeight") settings.chartH = Number(i.value);
            else if (i.id === "rgBar") settings.barW = Number(i.value);
            else return;
            applySettings();
            saveSettings();
            updateCustomLabels();
            if (i.id !== "rgWidth") redrawCharts();
        });
        $("#presets").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-preset]");
            if (!b) return;
            var p = PRESETS[Number(b.dataset.preset)][1];
            ["--c-north", "--c-west", "--c-total"].forEach(function (v, k) {
                if (p[k].toLowerCase() === colorDefault(v)) delete settings.colors[v];
                else settings.colors[v] = p[k];
            });
            applySettings(); saveSettings(); updateCustomLabels(); redrawCharts();
        });
        $("#custReset").addEventListener("click", function (e) {
            e.stopPropagation();
            settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
            saveSettings();
            applySettings();
            renderCustom();
            initSizes();
            redrawCharts();
            toast("คืนค่าสีและขนาดเริ่มต้นแล้ว");
        });

        window.addEventListener("themechange", redrawCharts);
        var lastW = window.innerWidth, llTimer = null;
        window.addEventListener("resize", function () {
            if (window.innerWidth === lastW) return;
            lastW = window.innerWidth;
            closeCardPop();
            clearTimeout(llTimer);
            llTimer = setTimeout(function () { if (state.month) renderLineLoad(); }, 250);
        });
        window.addEventListener("beforeunload", function (e) {
            if ((state.edit.inc || state.edit.chg) && hasDraft()) { e.preventDefault(); e.returnValue = ""; }
        });
    }
})();
