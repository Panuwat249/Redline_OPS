/* =========================================================
   admin.js  —  หน้า "จัดการข้อมูล" (admin.html)

   • เข้าสู่ระบบด้วยรายชื่อใน admin/users.js
   • บันทึกขึ้น GitHub ด้วย token ที่เก็บในเครื่อง (js/github.js)
   • แท็บ: ประสิทธิภาพรายเดือน (ops-data.xlsx) · ต้นทุนรายปีงบ (cost-data.xlsx)
            · รายงาน LOS (los-data.xlsx) · อัปโหลดไฟล์ Excel ทั้งไฟล์
   ========================================================= */

(function () {
    "use strict";

    var GH = window.RedlineGitHub;
    var D = window.LOSData;
    var Mo = D.Month;

    var FILES = { ops: "data/ops-data.xlsx", cost: "data/cost-data.xlsx", los: D.FILE };
    var NORTH_KM = 22.452, WEST_KM = 14.539;

    var $ = function (s, r) { return (r || document).querySelector(s); };
    var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

    function esc(s) {
        return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
        });
    }
    function num(v) {
        if (v === "" || v == null) return null;
        var n = parseFloat(String(v).replace(/,/g, "").replace(/%$/, ""));
        return isNaN(n) ? null : n;
    }
    function fmt(v, dec) {
        if (v == null || isNaN(v)) return "–";
        return Number(v).toLocaleString("en-US", { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });
    }
    function round(v, d) { var f = Math.pow(10, d); return Math.round(v * f) / f; }

    var toastTimer;
    function toast(msg, kind) {
        var t = $("#toast");
        t.textContent = msg;
        t.className = "toast" + (kind ? " " + kind : "");
        t.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { t.hidden = true; }, kind === "err" ? 7000 : 3500);
    }

    function downloadBlob(buf, name) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    }

    /* อ่านไฟล์ล่าสุด: GitHub (raw) ก่อน ถ้าไม่ได้ค่อยอ่านจากเว็บไซต์ */
    async function readBook(path) {
        var buf = null;
        try { buf = await GH.readFile(path); } catch (e) { /* ใช้สำรอง */ }
        if (!buf) {
            var res = await fetch(path + "?t=" + Date.now());
            if (res.status === 404) return null;
            if (!res.ok) throw new Error("อ่าน " + path + " ไม่สำเร็จ (" + res.status + ")");
            buf = await res.arrayBuffer();
        }
        return XLSX.read(buf, { type: "array", cellDates: true });
    }

    function bookBytes(wb) { return XLSX.write(wb, { type: "array", bookType: "xlsx" }); }

    async function saveOrDownload(path, bytes, message, btn) {
        if (!GH.token()) {
            downloadBlob(bytes, path.split("/").pop());
            toast("ยังไม่มี GitHub token ในเครื่องนี้ → ดาวน์โหลดไฟล์ให้แทน (อัปโหลดขึ้น GitHub เองได้)", "err");
            return false;
        }
        var old = btn ? btn.textContent : "";
        if (btn) { btn.disabled = true; btn.textContent = "กำลังบันทึก…"; }
        try {
            await GH.saveFile(path, bytes, message);
            toast("บันทึกขึ้น GitHub แล้ว · หน้าเว็บจะอัปเดตภายใน 1–2 นาที", "ok");
            return true;
        } catch (e) {
            console.error(e);
            toast("บันทึกไม่สำเร็จ: " + e.message, "err");
            return false;
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = old; }
        }
    }

    /* =========================================================
       เข้าสู่ระบบ / token
       ========================================================= */

    function showApp() {
        var s = GH.session();
        $("#loginCard").hidden = !!s;
        $("#app").hidden = !s;
        $("#heroActions").hidden = !s;
        $("#whoami").textContent = s ? "สวัสดี " + s.name + " · เลือกแท็บด้านล่างเพื่อเพิ่ม / แก้ไขข้อมูล" : "กรุณาเข้าสู่ระบบ";
        if (s) { renderToken(); loadAll(); }
    }

    function renderToken() {
        var has = !!GH.token();
        var st = $("#tokenStatus");
        st.className = "status " + (has ? "ok" : "no");
        st.textContent = has ? "✓ มี token ในเครื่องนี้" : "ยังไม่มี token";
        $("#tokenBody").hidden = has;
        $("#tokenToggle").textContent = has ? "เปลี่ยน token" : "ซ่อน";
        var r = GH.repo();
        $("#repoName").textContent = r.owner + "/" + r.repo;
    }

    function bindLogin() {
        $("#loginForm").addEventListener("submit", function (e) {
            e.preventDefault();
            var s = GH.login($("#loginUser").value, $("#loginPass").value);
            $("#loginErr").hidden = !!s;
            if (s) { $("#loginPass").value = ""; showApp(); }
        });
        $("#logoutBtn").addEventListener("click", function () {
            var forget = GH.token() && confirm("ลบ GitHub token ออกจากเครื่องนี้ด้วยไหม?\n(ถ้าเป็นเครื่องส่วนกลาง แนะนำให้ลบ)");
            GH.logout(forget);
            location.reload();
        });
        $("#tokenToggle").addEventListener("click", function () {
            var b = $("#tokenBody");
            b.hidden = !b.hidden;
            this.textContent = b.hidden ? (GH.token() ? "เปลี่ยน token" : "ตั้งค่า token") : "ซ่อน";
        });
        $("#tokenSave").addEventListener("click", async function () {
            var v = $("#tokenInput").value.trim();
            if (!v) { toast("วาง token ก่อน", "err"); return; }
            GH.setToken(v);
            this.disabled = true;
            try {
                var r = await GH.check();
                if (!r.ok) throw new Error("token นี้ไม่มีสิทธิ์เขียน repo");
                $("#tokenInput").value = "";
                toast("เชื่อมต่อ GitHub สำเร็จ · บันทึกข้อมูลได้แล้ว", "ok");
            } catch (e) {
                GH.setToken("");
                toast("ใช้ token นี้ไม่ได้: " + e.message, "err");
            } finally {
                this.disabled = false;
                renderToken();
            }
        });
        $("#tokenForget").addEventListener("click", function () {
            GH.setToken("");
            renderToken();
            toast("ลบ token ออกจากเครื่องนี้แล้ว");
        });

        $$(".tabs-main button").forEach(function (b) {
            b.addEventListener("click", function () {
                $$(".tabs-main button").forEach(function (x) { x.classList.toggle("is-on", x === b); });
                $$(".tab-pane").forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
                try { sessionStorage.setItem("redline-admin-tab", b.dataset.tab); } catch (e) { /* ignore */ }
            });
        });
        var last = null;
        try { last = sessionStorage.getItem("redline-admin-tab"); } catch (e) { /* ignore */ }
        if (last) { var tb = $('.tabs-main button[data-tab="' + last + '"]'); if (tb) tb.click(); }
    }

    var books = {};

    async function loadAll() {
        try {
            var res = await Promise.all([readBook(FILES.ops), readBook(FILES.cost), readBook(FILES.los)]);
            books.ops = res[0];
            books.cost = res[1];
            books.los = res[2];
            initOps();
            initCost();
            initLos();
        } catch (e) {
            console.error(e);
            toast("โหลดข้อมูลไม่สำเร็จ: " + e.message, "err");
        }
    }

    /* =========================================================
       1) ประสิทธิภาพรายเดือน  (ops-data.xlsx · ชีต Stats)
       ========================================================= */

    var OPS_METRICS = [
        ["TSP5", "ความตรงต่อเวลา (≤ 5 นาที)", "TSP 5 นาที (%)", "pct"],
        ["TSP10", "ความตรงต่อเวลา (≤ 10 นาที)", "TSP 10 นาที — ใช้ในรายงาน LOS (%)", "pct"],
        ["TSA", "ความน่าเชื่อถือ", "TSA ตามจำนวนเที่ยว (%)", "pct"],
        ["TA", "ความพร้อมของขบวนรถ", "TA ตามจำนวนขบวน (%)", "pct"],
        ["Trips", "จำนวนเที่ยววิ่งจริง", "เที่ยว", "int"],
        ["Dist", "ระยะทางที่วิ่งให้บริการ", "กม. (= เที่ยว × ระยะทางสาย)", "km"],
        ["Cancel", "ยกเลิกเที่ยววิ่ง", "เที่ยว", "int"]
    ];
    var ops = { header: [], rows: [] };

    function opsSheet() {
        var wb = books.ops;
        return wb ? (wb.Sheets.Stats || wb.Sheets[wb.SheetNames[0]]) : null;
    }

    function idOf(v) {
        if (v instanceof Date) return v.getFullYear() + "-" + String(v.getMonth() + 1).padStart(2, "0");
        var m = String(v || "").match(/^(\d{4})[-/](\d{1,2})/);
        return m ? m[1] + "-" + m[2].padStart(2, "0") : String(v || "");
    }

    function initOps() {
        var ws = opsSheet();
        var aoa = ws ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) : [];
        ops.header = aoa[0] && aoa[0].length ? aoa[0] : ["Id", "Month"].concat(OPS_METRICS.reduce(function (a, m) { return a.concat([m[0] + "_N", m[0] + "_W", m[0] + "_Total"]); }, []));
        ops.rows = aoa.slice(1).filter(function (r) { return r[0]; }).map(function (r) {
            var o = {};
            ops.header.forEach(function (h, i) { o[h] = r[i]; });
            o.Id = idOf(o.Id);
            return o;
        }).sort(function (a, b) { return a.Id.localeCompare(b.Id); });

        var last = ops.rows.length ? ops.rows[ops.rows.length - 1].Id : null;
        var next = last ? Mo.add(last, 1) : new Date().toISOString().slice(0, 7);
        var sel = $("#opsMonth");
        sel.innerHTML = '<option value="' + next + '">＋ เดือนใหม่: ' + Mo.full(next) + "</option>" +
            ops.rows.slice().reverse().map(function (r) { return '<option value="' + r.Id + '">แก้ไข: ' + Mo.full(r.Id) + "</option>"; }).join("");
        sel.onchange = renderOps;
        renderOps();
    }

    function opsRow(id) { return ops.rows.filter(function (r) { return r.Id === id; })[0] || null; }

    function renderOps() {
        var id = $("#opsMonth").value;
        var row = opsRow(id);
        var prev = opsRow(Mo.add(id, -1));
        var note = $("#opsNote");
        note.className = "form-note" + (row ? "" : " new");
        note.textContent = row ? "กำลังแก้ไขข้อมูลเดิมของเดือน" + Mo.full(id) : "เพิ่มข้อมูลเดือนใหม่: " + Mo.full(id) + (prev ? " · ตัวเลขสีเทาใต้ช่อง = เดือนก่อนหน้า" : "");

        var html = '<div></div><div class="gh">สายเหนือ</div><div class="gh">สายตะวันตก</div><div class="gh">รวม 2 สาย</div>';
        OPS_METRICS.forEach(function (m) {
            html += '<div class="gl"><b>' + m[1] + "</b><small>" + m[2] + "</small></div>";
            ["N", "W", "Total"].forEach(function (side) {
                var key = m[0] + "_" + side;
                var v = row ? row[key] : "";
                var auto = side === "Total" || (m[0] === "Dist" && side !== "Total");
                html += '<div><input inputmode="decimal" data-k="' + key + '" data-kind="' + m[3] + '"' + (auto ? ' class="auto" title="คำนวณอัตโนมัติ — พิมพ์ทับได้"' : "") +
                    ' value="' + esc(v === "" || v == null ? "" : v) + '" placeholder="' + (prev && prev[key] !== "" && prev[key] != null ? esc(prev[key]) : "") + '" />' +
                    (prev && prev[key] !== "" && prev[key] != null ? '<div class="prev">ก่อนหน้า ' + esc(fmt(num(prev[key]), m[3] === "int" ? 0 : 2)) + "</div>" : "") + "</div>";
            });
        });
        $("#opsForm").innerHTML = html;
        $("#opsDiff").textContent = "";
        $$("#opsForm input").forEach(function (i) {
            i.addEventListener("input", function () {
                if (i.classList.contains("auto")) i.dataset.manual = i.value === "" ? "" : "1";
                recalcOps();
            });
        });
        if (!row) recalcOps();
    }

    function opsVal(k) { var i = $('#opsForm input[data-k="' + k + '"]'); return i ? num(i.value) : null; }
    function opsSet(k, v) {
        var i = $('#opsForm input[data-k="' + k + '"]');
        if (!i || i.dataset.manual === "1" || v == null || isNaN(v)) return;
        i.value = v;
    }

    function recalcOps() {
        var tN = opsVal("Trips_N"), tW = opsVal("Trips_W");
        if (tN != null && tW != null) opsSet("Trips_Total", tN + tW);
        if (tN != null) opsSet("Dist_N", round(tN * NORTH_KM, 2));
        if (tW != null) opsSet("Dist_W", round(tW * WEST_KM, 2));
        var dN = opsVal("Dist_N"), dW = opsVal("Dist_W");
        if (dN != null && dW != null) opsSet("Dist_Total", round(dN + dW, 2));
        var cN = opsVal("Cancel_N"), cW = opsVal("Cancel_W");
        if (cN != null && cW != null) opsSet("Cancel_Total", cN + cW);
        ["TSP5", "TSP10", "TSA", "TA"].forEach(function (m) {
            var n = opsVal(m + "_N"), w = opsVal(m + "_W");
            if (n == null || w == null) return;
            var t = (tN && tW) ? (n * tN + w * tW) / (tN + tW) : (n + w) / 2;
            opsSet(m + "_Total", round(t, 2));
        });
        validateOps();
    }

    function validateOps() {
        var bad = [];
        $$("#opsForm input").forEach(function (i) {
            var v = num(i.value);
            var wrong = i.value !== "" && (v == null || v < 0 || (i.dataset.kind === "pct" && v > 100));
            i.classList.toggle("bad", wrong);
            if (wrong) bad.push(i.dataset.k);
        });
        ["TSP10_N", "TSP10_W", "TSA_N", "TSA_W", "TA_N", "TA_W", "Trips_N", "Trips_W"].forEach(function (k) {
            if (opsVal(k) == null) bad.push(k);
        });
        return bad;
    }

    function buildOpsBook() {
        var bad = validateOps();
        if (bad.length) {
            toast("กรอกให้ครบ / ถูกต้องก่อน: " + bad.slice(0, 4).join(", ") + (bad.length > 4 ? " …" : ""), "err");
            return null;
        }
        var id = $("#opsMonth").value;
        var row = opsRow(id) || { Id: id };
        row.Month = Mo.full(id);
        $$("#opsForm input").forEach(function (i) { var v = num(i.value); row[i.dataset.k] = v == null ? 0 : v; });
        if (!opsRow(id)) ops.rows.push(row);
        ops.rows.sort(function (a, b) { return a.Id.localeCompare(b.Id); });

        var aoa = [ops.header].concat(ops.rows.map(function (r) { return ops.header.map(function (h) { return r[h] == null ? "" : r[h]; }); }));
        var ws = XLSX.utils.aoa_to_sheet(aoa);
        ws["!cols"] = ops.header.map(function (h, i) { return { wch: i === 1 ? 18 : 11 }; });
        var name = books.ops && books.ops.Sheets.Stats ? "Stats" : (books.ops ? books.ops.SheetNames[0] : "Stats");
        if (!books.ops) { books.ops = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(books.ops, ws, name); }
        else books.ops.Sheets[name] = ws;
        return { bytes: bookBytes(books.ops), label: Mo.full(id), isNew: !opsRow(id) };
    }

    /* =========================================================
       2) ต้นทุนรายปีงบ  (cost-data.xlsx)
       ========================================================= */

    var GROUPS = [
        ["Staff", "StaffCost", "ค่าใช้จ่ายด้านบุคลากร"],
        ["Energy", "EnergyCost", "ค่าพลังงาน"],
        ["Maintenance", "MaintenanceCost", "ค่าซ่อมบำรุง"],
        ["Indirect", "IndirectCost", "ค่าใช้จ่ายทางอ้อม"]
    ];
    var COST_META = [
        ["CarKm", "ระยะทางตู้รถ (Car-Km)"],
        ["Passenger", "ผู้โดยสารทั้งปี (คน)"],
        ["AvgFare", "ค่าโดยสารเฉลี่ย (บาท/คน)"],
        ["PaxActualPerDay_North", "ผู้โดยสารจริง/วัน · สายเหนือ"],
        ["PaxTargetPerDay_North", "เป้าผู้โดยสาร/วัน · สายเหนือ"],
        ["PaxActualPerDay_West", "ผู้โดยสารจริง/วัน · สายตะวันตก"],
        ["PaxTargetPerDay_West", "เป้าผู้โดยสาร/วัน · สายตะวันตก"],
        ["PaxActualPerDay_Total", "ผู้โดยสารจริง/วัน · รวม"],
        ["PaxTargetPerDay_Total", "เป้าผู้โดยสาร/วัน · รวม"],
        ["CostPerTrip_North", "ต้นทุนต่อเที่ยว · สายเหนือ (บาท)"],
        ["CostPerTrip_West", "ต้นทุนต่อเที่ยว · สายตะวันตก (บาท)"]
    ];
    var cost = { header: [], rows: [], detail: [], costHeader: [] };

    function sheetRows(wb, name) { return wb && wb.Sheets[name] ? XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "" }) : []; }

    function initCost() {
        var wb = books.cost;
        var ws = wb && wb.Sheets.dashboard_cost;
        cost.header = ws ? XLSX.utils.sheet_to_json(ws, { header: 1 })[0] : ["FiscalYear"].concat(GROUPS.map(function (g) { return g[1]; }), ["TotalCost"], COST_META.map(function (m) { return m[0]; }), ["CostPerCarKm", "CostPerPassenger"]);
        cost.rows = sheetRows(wb, "dashboard_cost");
        cost.detail = sheetRows(wb, "dashboard_cost_detail");
        var years = cost.rows.map(function (r) { return Number(r.FiscalYear); }).filter(Boolean).sort();
        var next = years.length ? years[years.length - 1] + 1 : 2570;
        $("#costYear").innerHTML = '<option value="' + next + '">＋ ปีงบใหม่: ' + next + "</option>" +
            years.slice().reverse().map(function (y) { return '<option value="' + y + '">แก้ไข: ปีงบ ' + y + "</option>"; }).join("");
        $("#costYear").onchange = renderCost;
        renderCost();
    }

    function costRow(y) { return cost.rows.filter(function (r) { return Number(r.FiscalYear) === y; })[0] || null; }

    function renderCost() {
        var y = Number($("#costYear").value);
        var row = costRow(y);
        var years = cost.rows.map(function (r) { return Number(r.FiscalYear); }).filter(function (v) { return v < y; });
        var prevY = years.length ? Math.max.apply(null, years) : null;
        var items = cost.detail.filter(function (d) { return Number(d.FiscalYear) === y; });
        var prevItems = cost.detail.filter(function (d) { return Number(d.FiscalYear) === prevY; });
        if (!items.length) items = prevItems.map(function (d) { return { CostGroup: d.CostGroup, CostItem: d.CostItem, Amount: "" }; });
        var prevAmt = {};
        prevItems.forEach(function (d) { prevAmt[d.CostGroup + "|" + d.CostItem] = d.Amount; });

        var note = $("#costNote");
        note.className = "form-note" + (row ? "" : " new");
        note.textContent = row ? "กำลังแก้ไขปีงบ " + y : "เพิ่มปีงบใหม่ " + y + (prevY ? " · รายการต้นทุนคัดลอกชื่อมาจากปีงบ " + prevY + " (ช่องสีเทา = ยอดปีก่อน)" : "");

        $("#costItems").innerHTML = GROUPS.map(function (g) {
            var list = items.filter(function (d) { return d.CostGroup === g[0]; });
            return '<div class="grp" data-group="' + g[0] + '"><div class="grp-h"><b>' + g[2] + "</b><span data-sum></span>" +
                '<button type="button" data-additem>＋ รายการ</button></div>' +
                list.map(function (d) { return itemRow(d.CostItem, d.Amount, prevAmt[g[0] + "|" + d.CostItem]); }).join("") + "</div>";
        }).join("");

        $("#costMeta").innerHTML = COST_META.map(function (m) {
            var v = row ? row[m[0]] : "";
            var pr = prevY ? costRow(prevY) : null;
            return "<label for=\"cm_" + m[0] + "\">" + m[1] + '</label><input id="cm_' + m[0] + '" data-k="' + m[0] + '" inputmode="decimal" value="' + esc(v) +
                '" placeholder="' + esc(pr && pr[m[0]] !== "" ? round(num(pr[m[0]]) || 0, 2) : "") + '" />';
        }).join("");
        $("#costDiff").textContent = "";
        calcCost();
    }

    function itemRow(name, amt, prev) {
        return '<div class="it"><input data-name value="' + esc(name) + '" placeholder="ชื่อรายการ" />' +
            '<input class="amt" data-amt inputmode="decimal" value="' + esc(amt === "" || amt == null ? "" : amt) + '" placeholder="' + esc(prev != null && prev !== "" ? fmt(num(prev), 2) : "จำนวนเงิน (บาท)") + '" />' +
            '<button type="button" data-delitem title="ลบรายการ">✕</button></div>';
    }

    function costTotals() {
        var t = {};
        GROUPS.forEach(function (g) {
            t[g[1]] = $$('.grp[data-group="' + g[0] + '"] [data-amt]').reduce(function (a, i) { return a + (num(i.value) || 0); }, 0);
        });
        t.TotalCost = GROUPS.reduce(function (a, g) { return a + t[g[1]]; }, 0);
        var carKm = num($("#cm_CarKm") && $("#cm_CarKm").value), pax = num($("#cm_Passenger") && $("#cm_Passenger").value);
        t.CostPerCarKm = carKm ? round(t.TotalCost / carKm, 2) : 0;
        t.CostPerPassenger = pax ? round(t.TotalCost / pax, 2) : 0;
        return t;
    }

    function calcCost() {
        var t = costTotals();
        GROUPS.forEach(function (g) {
            var s = $('.grp[data-group="' + g[0] + '"] [data-sum]');
            if (s) s.textContent = fmt(t[g[1]], 2) + " บาท";
        });
        $("#costCalc").innerHTML =
            "<label>ต้นทุนรวม 4 หมวด</label><output>" + fmt(t.TotalCost, 2) + "</output>" +
            "<label>ต้นทุนต่อ Car-Km (บาท)</label><output>" + fmt(t.CostPerCarKm, 2) + "</output>" +
            "<label>ต้นทุนต่อผู้โดยสาร (บาท)</label><output>" + fmt(t.CostPerPassenger, 2) + "</output>";
    }

    function bindCost() {
        var pane = $('[data-pane="cost"]');
        pane.addEventListener("input", function (e) {
            if (e.target.matches("[data-amt], #costMeta input")) {
                e.target.classList.toggle("bad", e.target.value !== "" && num(e.target.value) == null);
                calcCost();
            }
        });
        pane.addEventListener("click", function (e) {
            var add = e.target.closest("[data-additem]");
            if (add) {
                add.closest(".grp").insertAdjacentHTML("beforeend", itemRow("", "", null));
                add.closest(".grp").lastElementChild.querySelector("input").focus();
            }
            var del = e.target.closest("[data-delitem]");
            if (del && confirm("ลบรายการนี้?")) { del.closest(".it").remove(); calcCost(); }
        });
    }

    function buildCostBook() {
        var y = Number($("#costYear").value);
        var items = [];
        var bad = false;
        GROUPS.forEach(function (g) {
            $$('.grp[data-group="' + g[0] + '"] .it').forEach(function (it) {
                var name = it.querySelector("[data-name]").value.trim();
                var raw = it.querySelector("[data-amt]").value;
                if (!name && !raw) return;
                if (!name || num(raw) == null) { bad = true; it.querySelector(name ? "[data-amt]" : "[data-name]").classList.add("bad"); return; }
                items.push({ FiscalYear: y, CostGroup: g[0], CostItem: name, Amount: num(raw) });
            });
        });
        if (bad) { toast("มีรายการที่ยังไม่ได้ใส่ชื่อหรือจำนวนเงิน", "err"); return null; }
        if (!items.length) { toast("ยังไม่มีรายการต้นทุน", "err"); return null; }
        var t = costTotals();
        if (!num($("#cm_CarKm").value) || !num($("#cm_Passenger").value)) { toast("กรอก Car-Km และจำนวนผู้โดยสารก่อน (ใช้คำนวณต้นทุนต่อหน่วย)", "err"); return null; }

        var row = costRow(y) || { FiscalYear: y };
        GROUPS.forEach(function (g) { row[g[1]] = round(t[g[1]], 2); });
        row.TotalCost = round(t.TotalCost, 2);
        COST_META.forEach(function (m) { var v = num($("#cm_" + m[0]).value); row[m[0]] = v == null ? 0 : v; });
        row.CostPerCarKm = t.CostPerCarKm;
        row.CostPerPassenger = t.CostPerPassenger;
        var isNew = !costRow(y);
        if (isNew) cost.rows.push(row);
        cost.rows.sort(function (a, b) { return Number(a.FiscalYear) - Number(b.FiscalYear); });
        cost.detail = cost.detail.filter(function (d) { return Number(d.FiscalYear) !== y; }).concat(items)
            .sort(function (a, b) { return Number(a.FiscalYear) - Number(b.FiscalYear); });

        var wb = books.cost || XLSX.utils.book_new();
        var put = function (name, header, rows, widths) {
            var ws = XLSX.utils.aoa_to_sheet([header].concat(rows.map(function (r) { return header.map(function (h) { return r[h] == null ? "" : r[h]; }); })));
            ws["!cols"] = header.map(function (h) { return { wch: (widths && widths[h]) || 16 }; });
            if (wb.Sheets[name]) wb.Sheets[name] = ws; else XLSX.utils.book_append_sheet(wb, ws, name);
        };
        var header = cost.header.slice();
        ["TotalCost", "CostPerCarKm", "CostPerPassenger"].concat(COST_META.map(function (m) { return m[0]; })).forEach(function (h) { if (header.indexOf(h) === -1) header.push(h); });
        put("dashboard_cost", header, cost.rows);
        put("dashboard_cost_detail", ["FiscalYear", "CostGroup", "CostItem", "Amount"], cost.detail, { CostItem: 60 });
        // ชีต Cost (สรุป 4 หมวด) ให้ตรงกันด้วย
        put("Cost", ["FiscalYear", "StaffCost", "EnergyCost", "MaintenanceCost", "IndirectCost"], cost.rows.map(function (r) {
            return { FiscalYear: String(r.FiscalYear), StaffCost: r.StaffCost, EnergyCost: r.EnergyCost, MaintenanceCost: r.MaintenanceCost, IndirectCost: r.IndirectCost };
        }));
        books.cost = wb;
        return { bytes: bookBytes(wb), label: "ปีงบ " + y, isNew: isNew };
    }

    /* =========================================================
       3) รายงาน LOS  (los-data.xlsx)
       ========================================================= */

    var los = { model: null, month: null, ll: {}, lf: {}, llLine: "North", lfLine: "North", lfDay: "Weekday", planWas: false };

    function initLos() {
        los.model = books.los ? D.fromWorkbook(books.los) : D.empty();
        // เดือนที่มี KPI หรือมีข้อมูล LOS แล้ว + เดือนถัดไป (เดือนใหม่)
        var ids = ops.rows.map(function (r) { return r.Id; });
        ["incidents", "changes", "lineLoad", "lineLoadInfo", "loadFactor"].forEach(function (k) {
            (los.model[k] || []).forEach(function (r) { if (/^\d{4}-\d{2}$/.test(r.Month || "") && ids.indexOf(r.Month) === -1) ids.push(r.Month); });
        });
        ids.sort();
        var next = ids.length ? Mo.add(ids[ids.length - 1], 1) : null;
        var opts = ids.slice().reverse();
        if (next) opts.unshift(next);
        $("#losMonth").innerHTML = opts.map(function (id) { return '<option value="' + id + '">' + Mo.full(id) + (id === next ? " (เดือนใหม่)" : "") + "</option>"; }).join("");
        $("#losMonth").value = ids.length ? ids[ids.length - 1] : next;
        $("#losMonth").onchange = renderLos;
        renderLos();
    }

    function pctStr(v) { return v == null ? "" : (round(v * 100, 2) + "%"); }

    function llText(line) {
        return D.forMonth(los.model.lineLoad, los.month).filter(function (r) { return r.Line === line; })
            .sort(function (a, b) { return (a.Order || 0) - (b.Order || 0); })
            .map(function (r) { return [r.Label || "", r.Down == null ? "" : r.Down, r.Up == null ? "" : r.Up].join("\t"); }).join("\n");
    }

    function lfText(line, day) {
        return D.forMonth(los.model.loadFactor, los.month).filter(function (r) { return r.Line === line && String(r.DayType).toLowerCase() === day.toLowerCase(); })
            .map(function (r) { return [r.Period, pctStr(r.Up), pctStr(r.Down), r.Peak ? 1 : 0].join("\t"); }).join("\n");
    }

    function renderLos() {
        los.month = $("#losMonth").value;
        los.ll = {};
        los.lf = {};
        var m = los.month;
        $("#losIncLink").href = "los.html#" + m;
        $("#losIncLink").hidden = !ops.rows.some(function (r) { return r.Id === m; });
        renderAdmTables();

        // แผนเดินรถ
        var own = los.model.plan.some(function (p) { return p.FromMonth === m; });
        los.planWas = own;
        $("#losPlanChange").checked = own;
        renderPlanForm();

        renderLL();
        renderLF();
        $("#losDiff").textContent = los.dirty ? "✎ มีการแก้ไขที่ยังไม่ได้บันทึก" : "";
    }

    /* ---------- ตารางสาเหตุ / การเปลี่ยนตารางเดินรถ (พิมพ์ได้เหมือนหน้ารายงาน LOS) ---------- */

    var INC_COLS = ["Date", "Time", "Line", "FromStation", "FromSide", "To", "ToStation", "ToSide", "Cause", "Delayed", "Cancelled", "DelayMin"];
    var NUM_COLS = { Delayed: 1, Cancelled: 1, DelayMin: 1 };
    function lineName(l) { return l === "North" ? "สายเหนือ" : l === "West" ? "สายตะวันตก" : (l || ""); }
    function admRows(kind) { return D.forMonth(kind === "inc" ? los.model.incidents : los.model.changes, los.month); }
    function admCell(k, v, cls) {
        return '<td class="' + (cls || "") + '" data-k="' + k + '" contenteditable="true" spellcheck="false">' + esc(v == null ? "" : v) + "</td>";
    }
    function admRich(k, v) {
        return '<td class="rich" data-k="' + k + '" contenteditable="true" spellcheck="false">' + LOSRich.editHTML(v) + "</td>";
    }
    function admAct(kind, i, extra) {
        return '<td class="act"><div class="row-act">' +
            '<button type="button" data-adm-act="up" data-kind="' + kind + '" data-i="' + i + '" title="เลื่อนขึ้น">↑</button>' +
            '<button type="button" data-adm-act="down" data-kind="' + kind + '" data-i="' + i + '" title="เลื่อนลง">↓</button>' +
            '<button type="button" data-adm-act="del" data-kind="' + kind + '" data-i="' + i + '" title="ลบแถว">✕</button></div>' + (extra || "") + "</td>";
    }

    function renderAdmTables() {
        var m = los.month;
        var inc = admRows("inc"), chg = admRows("chg");
        var h = function (t, k) { return "<th>" + esc(D.headerLabel(los.model, t, k)) + "</th>"; };

        var html = "<thead><tr>" + INC_COLS.map(function (k) { return h("inc", k); }).join("") + '<th class="act">หมวด / จัดการ</th></tr></thead><tbody>';
        if (!inc.length) html += '<tr class="empty"><td colspan="13">ยังไม่มีเหตุการณ์ในเดือน' + esc(Mo.full(m)) + " · กด “＋ เพิ่มเหตุการณ์” ด้านล่าง</td></tr>";
        inc.forEach(function (r, i) {
            html += '<tr data-row="' + i + '">';
            INC_COLS.forEach(function (k) {
                if (k === "Cause") html += '<td class="cause" data-k="Cause" contenteditable="true" spellcheck="false">' + LOSRich.editHTML(r.Cause) + "</td>";
                else if (k === "Line") html += admCell(k, lineName(r.Line));
                else if (NUM_COLS[k]) html += admCell(k, r[k] == null ? 0 : r[k], "n");
                else html += admCell(k, r[k]);
            });
            html += admAct("inc", i, '<select class="cat" data-i="' + i + '" aria-label="หมวดสาเหตุ" style="margin-top:6px">' +
                D.CATEGORIES.map(function (c) { return "<option" + ((r.Category || "อื่น ๆ") === c ? " selected" : "") + ">" + esc(c) + "</option>"; }).join("") + "</select>");
            html += "</tr>";
        });
        if (inc.length) html += '<tr class="sum"><td colspan="9">รวม</td><td class="n" data-sum="Delayed"></td><td class="n hot" data-sum="Cancelled"></td><td class="n" data-sum="DelayMin"></td><td class="act"></td></tr>';
        $("#admIncTable").innerHTML = html + "</tbody>";
        admSums();

        var ch = "<thead><tr>" + h("chg", "Date") + h("chg", "Plan") + h("chg", "Cause") + '<th class="act"></th></tr></thead><tbody>';
        if (!chg.length) ch += '<tr class="empty"><td colspan="4">ไม่มีการเปลี่ยนตารางเดินรถหรือแผนเดินรถในเดือนนี้</td></tr>';
        chg.forEach(function (r, i) {
            ch += '<tr data-row="' + i + '">' + admCell("Date", r.Date) + admRich("Plan", r.Plan) + admRich("Cause", r.Cause) + admAct("chg", i) + "</tr>";
        });
        $("#admChgTable").innerHTML = ch + "</tbody>";

        $("#losIncInfo").textContent = "· เดือน" + Mo.full(m) + " " + inc.length + " รายการ";
        $("#losChgInfo").textContent = "· " + chg.length + " ครั้ง";
    }

    function admSums() {
        var inc = admRows("inc");
        Array.prototype.forEach.call(document.querySelectorAll("#admIncTable [data-sum]"), function (td) {
            var k = td.dataset.sum;
            td.textContent = inc.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0).toLocaleString("en-US");
        });
    }

    function admDirty() { los.dirty = true; $("#losDiff").textContent = "✎ มีการแก้ไขที่ยังไม่ได้บันทึก"; }

    function bindAdmTables() {
        LOSRich.init();
        ["#admIncTable", "#admChgTable"].forEach(function (sel) {
            var t = $(sel);
            var kind = sel === "#admIncTable" ? "inc" : "chg";
            t.addEventListener("input", function (e) {
                var cell = e.target.closest && e.target.closest("[contenteditable]");
                if (!cell) return;
                var tr = cell.closest("tr[data-row]");
                var obj = tr && admRows(kind)[Number(tr.dataset.row)];
                if (!obj) return;
                var k = cell.dataset.k;
                var text = cell.innerText.replace(/\u00a0/g, " ").replace(/\n$/, "");
                if (cell.classList.contains("cause") || cell.classList.contains("rich")) obj[k] = LOSRich.fromCell(cell);
                else if (NUM_COLS[k]) { var n = parseFloat(text.replace(/[^\d.\-]/g, "")); obj[k] = isNaN(n) ? 0 : n; admSums(); }
                else if (k === "Line") obj.Line = D.normLine(text);
                else if (k === "FromSide" || k === "ToSide") obj[k] = D.normSide ? D.normSide(text) : text;
                else obj[k] = text;
                admDirty();
            });
            t.addEventListener("focusout", function (e) {
                var cell = e.target.closest && e.target.closest('[data-k="Line"]');
                var tr = cell && cell.closest("tr[data-row]");
                var obj = tr && admRows(kind)[Number(tr.dataset.row)];
                if (obj) cell.textContent = lineName(obj.Line);
            });
            t.addEventListener("keydown", function (e) {
                var cell = e.target.closest && e.target.closest("[contenteditable]");
                if (!cell || e.key !== "Enter" || e.shiftKey) return;
                if (cell.dataset.k === "Cause" || cell.dataset.k === "Plan") return;
                e.preventDefault();
                var next = cell.nextElementSibling;
                if (next && next.isContentEditable) next.focus(); else cell.blur();
            });
            t.addEventListener("paste", function (e) {
                if (!e.target.closest || !e.target.closest("[contenteditable]")) return;
                e.preventDefault();
                document.execCommand("insertText", false, (e.clipboardData || window.clipboardData).getData("text/plain"));
            });
            t.addEventListener("change", function (e) {
                var s = e.target.closest("select.cat");
                var obj = s && admRows("inc")[Number(s.dataset.i)];
                if (obj) { obj.Category = s.value; admDirty(); }
            });
            t.addEventListener("click", function (e) {
                var b = e.target.closest("[data-adm-act]");
                if (!b) return;
                var rows = admRows(b.dataset.kind), i = Number(b.dataset.i), obj = rows[i];
                var list = b.dataset.kind === "inc" ? los.model.incidents : los.model.changes;
                if (!obj) return;
                if (b.dataset.admAct === "del") {
                    if (!confirm("ลบแถวนี้?")) return;
                    list.splice(list.indexOf(obj), 1);
                } else {
                    var j = b.dataset.admAct === "up" ? i - 1 : i + 1;
                    if (j < 0 || j >= rows.length) return;
                    var a = list.indexOf(obj), c = list.indexOf(rows[j]);
                    list[a] = rows[j];
                    list[c] = obj;
                }
                admDirty();
                renderAdmTables();
            });
        });
        Array.prototype.forEach.call(document.querySelectorAll("[data-adm-add]"), function (b) {
            b.addEventListener("click", function () {
                var m = los.month;
                var dshort = "1 " + Mo.abbr(m);
                if (b.dataset.admAdd === "inc") {
                    los.model.incidents.push({
                        Month: m, Date: dshort, Time: "", Line: "North", FromStation: "", FromSide: "", To: "-", ToStation: "-", ToSide: "-",
                        Cause: "", Delayed: 0, Cancelled: 0, DelayMin: 0, Category: D.CATEGORIES[D.CATEGORIES.length - 1]
                    });
                } else {
                    los.model.changes.push({ Month: m, Date: dshort, Plan: "", Cause: "" });
                }
                admDirty();
                renderAdmTables();
                var rowsEl = document.querySelectorAll((b.dataset.admAdd === "inc" ? "#admIncTable" : "#admChgTable") + " tr[data-row]");
                var last = rowsEl[rowsEl.length - 1];
                if (last) { var c = last.querySelector('[data-k="Date"]'); c.focus(); getSelection().selectAllChildren(c); }
            });
        });
    }

    function renderPlanForm() {
        var m = los.month;
        var on = $("#losPlanChange").checked;
        var html = '<div class="plan-form"' + (on ? "" : " disabled") + ">";
        var from = [];
        ["North", "West"].forEach(function (line) {
            var pf = D.planFor(los.model, line, m);
            var p = pf.plan || {};
            if (p.FromMonth) from.push((line === "North" ? "เหนือ" : "ตะวันตก") + " ตั้งแต่ " + Mo.abbr(p.FromMonth));
            var hw = pf.headway.map(function (h) { return h.Period + "\t" + (h.HeadwayMin == null ? "" : h.HeadwayMin); }).join("\n");
            var dis = on ? "" : " disabled";
            html += '<fieldset data-line="' + line + '"><legend>' + (line === "North" ? "สายเหนือ" : "สายตะวันตก") + "</legend>" +
                '<label>เวลาเดินทาง (นาที)<input data-p="TravelMin" value="' + esc(p.TravelMin) + '"' + dis + " /></label>" +
                '<label>จำนวนขบวน<input data-p="Trains" value="' + esc(p.Trains) + '"' + dis + " /></label>" +
                '<label>เที่ยววิ่ง/วัน<input data-p="TripsPerDay" value="' + esc(p.TripsPerDay) + '"' + dis + " /></label>" +
                '<label>เวลาให้บริการ<input data-p="ServiceHours" value="' + esc(p.ServiceHours) + '"' + dis + " /></label>" +
                '<label class="wide">หมายเหตุจำนวนขบวน<input data-p="TrainsNote" value="' + esc(p.TrainsNote) + '"' + dis + " /></label>" +
                '<label class="wide">วันที่ให้บริการ<input data-p="DaysNote" value="' + esc(p.DaysNote) + '"' + dis + " /></label>" +
                '<label class="wide">ความถี่ (ช่วงเวลา [Tab] นาที · 1 แถว/ช่วง)<textarea data-p="Headway" rows="4"' + dis + ">" + esc(hw) + "</textarea></label>" +
                "</fieldset>";
        });
        html += "</div>";
        $("#losPlan").innerHTML = html;
        $("#losPlanFrom").textContent = from.length ? "· แผนที่ใช้อยู่: " + from.join(" / ") : "";
    }

    function renderLL() {
        $$("#losLLLine button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.line === los.llLine); });
        var key = los.llLine;
        var buf = los.ll[key];
        var info = buf ? buf.info : (D.forMonth(los.model.lineLoadInfo, los.month).filter(function (r) { return r.Line === key; })[0] || {});
        $("#losLLInfo").innerHTML =
            '<label>Max Capacity (คน/ชม./ทิศทาง)<input data-i="MaxCapacity" value="' + esc(info.MaxCapacity == null ? "" : info.MaxCapacity) + '" /></label>' +
            '<label>ช่วงเวลา Down<input data-i="DownTime" value="' + esc(info.DownTime || "07.00 - 08.00") + '" /></label>' +
            '<label>ช่วงเวลา Up<input data-i="UpTime" value="' + esc(info.UpTime || "17.00 - 18.00") + '" /></label>';
        $("#losLL").value = buf ? buf.text : llText(key);
    }

    function renderLF() {
        $$("#losLFLine button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.line === los.lfLine); });
        $$("#losLFDay button").forEach(function (b) { b.classList.toggle("is-on", b.dataset.day === los.lfDay); });
        var key = los.lfLine + "|" + los.lfDay;
        $("#losLF").value = los.lf[key] != null ? los.lf[key] : lfText(los.lfLine, los.lfDay);
    }

    function stashLL() {
        var info = {};
        $$("#losLLInfo input").forEach(function (i) { info[i.dataset.i] = i.value.trim(); });
        los.ll[los.llLine] = { info: info, text: $("#losLL").value };
    }
    function stashLF() { los.lf[los.lfLine + "|" + los.lfDay] = $("#losLF").value; }

    function splitLine(l) {
        return (l.indexOf("\t") !== -1 ? l.split("\t") : l.split(/\s{2,}|\s*[;|]\s*/)).map(function (c) { return c.trim(); });
    }
    function frac(v) {
        if (v == null || String(v).trim() === "") return null;
        var s = String(v).trim();
        var n = num(s);
        if (n == null) return null;
        if (/%$/.test(s) || n > 1.5) return round(n / 100, 6);
        return n;
    }

    function bindLos() {
        bindAdmTables();
        $("#losPlanChange").addEventListener("change", renderPlanForm);
        $("#losLLLine").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-line]");
            if (!b) return;
            stashLL();
            los.llLine = b.dataset.line;
            renderLL();
        });
        $("#losLFLine").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-line]");
            if (!b) return;
            stashLF();
            los.lfLine = b.dataset.line;
            renderLF();
        });
        $("#losLFDay").addEventListener("click", function (e) {
            var b = e.target.closest("button[data-day]");
            if (!b) return;
            stashLF();
            los.lfDay = b.dataset.day;
            renderLF();
        });
    }

    function buildLosBook() {
        stashLL();
        stashLF();
        var m = los.month;
        var model = los.model;
        var errors = [];

        // แผนเดินรถ
        var on = $("#losPlanChange").checked;
        if (on || los.planWas) {
            model.plan = model.plan.filter(function (p) { return p.FromMonth !== m; });
            model.headway = model.headway.filter(function (h) { return h.FromMonth !== m; });
        }
        if (on) {
            $$("#losPlan fieldset").forEach(function (fs) {
                var line = fs.dataset.line;
                var g = function (k) { return fs.querySelector('[data-p="' + k + '"]').value.trim(); };
                model.plan.push({
                    Line: line, FromMonth: m, ServiceHours: g("ServiceHours"), TravelMin: num(g("TravelMin")), Trains: num(g("Trains")),
                    TrainsNote: g("TrainsNote"), TripsPerDay: num(g("TripsPerDay")), DaysNote: g("DaysNote")
                });
                g("Headway").split("\n").filter(function (l) { return l.trim(); }).forEach(function (l) {
                    var c = splitLine(l);
                    model.headway.push({ Line: line, FromMonth: m, Period: c[0], HeadwayMin: num(c[1]) });
                });
            });
        }

        // Line Load
        Object.keys(los.ll).forEach(function (line) {
            var buf = los.ll[line];
            var rows = buf.text.split("\n").filter(function (l) { return l.trim(); }).map(splitLine);
            model.lineLoad = model.lineLoad.filter(function (r) { return !(r.Month === m && r.Line === line); });
            model.lineLoadInfo = model.lineLoadInfo.filter(function (r) { return !(r.Month === m && r.Line === line); });
            if (!rows.length) return;
            rows.forEach(function (c, i) {
                var down = num(c[1]), up = num(c[2]);
                var isNum = down != null || up != null;
                if (!isNum && !c[0]) errors.push("Line Load " + line + " แถว " + (i + 1));
                model.lineLoad.push({ Month: m, Line: line, Order: i + 1, Label: isNum ? "" : c[0], Down: down, Up: up });
            });
            model.lineLoadInfo.push({ Month: m, Line: line, MaxCapacity: num(buf.info.MaxCapacity), DownTime: buf.info.DownTime, UpTime: buf.info.UpTime });
        });

        // Load Factor
        Object.keys(los.lf).forEach(function (key) {
            var p = key.split("|");
            var rows = los.lf[key].split("\n").filter(function (l) { return l.trim(); }).map(splitLine);
            model.loadFactor = model.loadFactor.filter(function (r) { return !(r.Month === m && r.Line === p[0] && String(r.DayType).toLowerCase() === p[1].toLowerCase()); });
            rows.forEach(function (c, i) {
                var up = frac(c[1]), down = frac(c[2]);
                if (!c[0] || (up == null && down == null)) errors.push("Load Factor " + p[0] + " " + p[1] + " แถว " + (i + 1));
                model.loadFactor.push({ Month: m, Line: p[0], DayType: p[1], Period: c[0], Up: up, Down: down, Peak: num(c[3]) ? 1 : 0 });
            });
        });

        if (errors.length) { toast("ข้อมูลไม่ครบ: " + errors.slice(0, 3).join(", "), "err"); return null; }
        books.los = D.toWorkbook(model);
        return { bytes: D.toArrayBuffer(model), label: Mo.full(m), isNew: false };
    }

    /* =========================================================
       บันทึก / ดาวน์โหลด
       ========================================================= */

    var BUILDERS = {
        ops: function () { return buildOpsBook(); },
        cost: function () { return buildCostBook(); },
        los: function () { return buildLosBook(); }
    };
    var MESSAGES = {
        ops: function (r) { return (r.isNew ? "เพิ่ม" : "แก้ไข") + "ข้อมูลประสิทธิภาพ " + r.label; },
        cost: function (r) { return (r.isNew ? "เพิ่ม" : "แก้ไข") + "ข้อมูลต้นทุน " + r.label; },
        los: function (r) { return "อัปเดตข้อมูลรายงาน LOS " + r.label; }
    };

    function bindSave() {
        document.addEventListener("click", async function (e) {
            var s = e.target.closest("[data-save]");
            var d = e.target.closest("[data-dl]");
            var kind = (s || d) && (s || d).dataset[s ? "save" : "dl"];
            if (!kind) return;
            var res = BUILDERS[kind]();
            if (!res) return;
            if (d) { downloadBlob(res.bytes, FILES[kind].split("/").pop()); toast("ดาวน์โหลด " + FILES[kind].split("/").pop() + " แล้ว", "ok"); return; }
            if (!confirm("บันทึก “" + MESSAGES[kind](res) + "” ขึ้น GitHub?")) return;
            var ok = await saveOrDownload(FILES[kind], res.bytes, MESSAGES[kind](res), s);
            if (ok) {
                if (kind === "los") { los.dirty = false; renderLos(); }
                if (kind === "ops") { initOps(); initLos(); }
                if (kind === "cost") initCost();
                $("#" + kind + "Diff").textContent = "✓ บันทึกแล้ว " + new Date().toLocaleTimeString("th-TH");
            }
        });
    }

    /* =========================================================
       4) อัปโหลดไฟล์ Excel ทั้งไฟล์
       ========================================================= */

    function detect(wb) {
        var n = wb.SheetNames;
        if (n.indexOf("dashboard_cost") !== -1) return "cost";
        if (n.indexOf("Incidents") !== -1 || n.indexOf("LineLoad") !== -1 || n.indexOf("Plan") !== -1) return "los";
        if (n.indexOf("Stats") !== -1) return "ops";
        var first = XLSX.utils.sheet_to_json(wb.Sheets[n[0]], { header: 1 })[0] || [];
        if (first.join(",").match(/TSP10|OnTime/i)) return "ops";
        return null;
    }

    function summarize(kind, wb) {
        var cur = books[kind];
        var out = [];
        var count = function (b, sheet) { return b && b.Sheets[sheet] ? XLSX.utils.sheet_to_json(b.Sheets[sheet], { defval: "" }).length : 0; };
        var sheets = kind === "ops" ? [wb.Sheets.Stats ? "Stats" : wb.SheetNames[0]]
            : kind === "cost" ? ["dashboard_cost", "dashboard_cost_detail", "Cost"]
                : Object.keys(D.SHEETS);
        sheets.forEach(function (s) {
            var a = count(cur, s), b = count(wb, s);
            out.push({ sheet: s, before: a, after: b });
        });
        var extra = "";
        if (kind === "ops") {
            var ids = function (b) { var ws = b && (b.Sheets.Stats || b.Sheets[b.SheetNames[0]]); return ws ? XLSX.utils.sheet_to_json(ws, { defval: "" }).map(function (r) { return idOf(r.Id); }) : []; };
            var oldIds = ids(cur), newIds = ids(wb);
            var added = newIds.filter(function (i) { return oldIds.indexOf(i) === -1; });
            var removed = oldIds.filter(function (i) { return newIds.indexOf(i) === -1; });
            extra = (added.length ? '<p class="add">＋ เดือนใหม่: ' + added.map(Mo.full).join(", ") + "</p>" : "") +
                (removed.length ? '<p class="warn">⚠ เดือนที่หายไป: ' + removed.map(Mo.full).join(", ") + "</p>" : "");
        }
        if (kind === "cost") {
            var ys = function (b) { return sheetRows(b, "dashboard_cost").map(function (r) { return Number(r.FiscalYear); }); };
            var oy = ys(cur), ny = ys(wb);
            var ay = ny.filter(function (y) { return oy.indexOf(y) === -1; }), ry = oy.filter(function (y) { return ny.indexOf(y) === -1; });
            extra = (ay.length ? '<p class="add">＋ ปีงบใหม่: ' + ay.join(", ") + "</p>" : "") + (ry.length ? '<p class="warn">⚠ ปีงบที่หายไป: ' + ry.join(", ") + "</p>" : "");
        }
        return { rows: out, extra: extra };
    }

    var pending = null;

    async function handlePpt(files) {
        if (!window.LOSImport) { toast("ไม่พบตัวอ่าน PowerPoint", "err"); return; }
        $("#upResult").innerHTML = '<div class="up-sum">กำลังอ่าน ' + files.length + " ไฟล์…</div>";
        try {
            var results = [];
            for (var i = 0; i < files.length; i++) results.push(await LOSImport.read(await files[i].arrayBuffer(), files[i].name));
            var model = books.los ? D.fromWorkbook(books.los) : D.empty();
            var sum = LOSImport.merge(model, results);
            var bad = results.filter(function (r) { return !r.month; });
            pending = { kind: "los", bytes: D.toArrayBuffer(model), name: files.length + " ไฟล์ PowerPoint", model: model, label: sum.map(function (x) { return Mo.abbr(x.month); }).join(", ") };
            $("#upResult").innerHTML = '<div class="up-sum"><b>ดึงข้อมูลจาก PowerPoint ' + files.length + " ไฟล์</b> → จะบันทึกลง <code>" + FILES.los + "</code>" +
                "<table><thead><tr><th>เดือน</th><th>ไฟล์</th><th>เหตุการณ์</th><th>เปลี่ยนตาราง</th><th>Line Load</th><th>Load Factor</th><th>แผนเดินรถ</th></tr></thead><tbody>" +
                sum.map(function (x) {
                    return "<tr><td><b>" + Mo.full(x.month) + "</b></td><td>" + esc(x.file) + '</td><td class="add">' + x.incidents + "</td><td>" + x.changes +
                        "</td><td>" + (x.lineLoad ? x.lineLoad + " ช่วง" : "–") + "</td><td>" + (x.loadFactor ? x.loadFactor + " ชม." : "–") + "</td><td>" + (x.plan || "เหมือนเดิม") + "</td></tr>";
                }).join("") + "</tbody></table>" +
                (bad.length ? '<p class="warn">⚠ หาเดือนไม่เจอ (ข้าม): ' + bad.map(function (r) { return esc(r.file); }).join(", ") + "</p>" : "") +
                '<p class="muted">เดือนที่อยู่ในตารางนี้จะถูกแทนด้วยข้อมูลจากไฟล์ · เดือนอื่นคงเดิม · หมวดสาเหตุเดาจากข้อความ (แก้ได้ในหน้า LOS)</p>' +
                '<div class="actions"><span class="grow"></span><button type="button" class="pill" id="upCancel">ยกเลิก</button>' +
                '<button type="button" class="pill green" id="upXlsx">ดาวน์โหลด Excel</button><button type="button" class="pill red" id="upSave">บันทึกขึ้น GitHub</button></div></div>';
        } catch (e) {
            console.error(e);
            toast("อ่าน PowerPoint ไม่สำเร็จ: " + e.message, "err");
            $("#upResult").innerHTML = "";
        }
    }

    function handleFiles(list) {
        var files = Array.prototype.slice.call(list || []);
        if (!files.length) return;
        var ppt = files.filter(function (f) { return /\.pptx$/i.test(f.name); });
        if (ppt.length) handlePpt(ppt);
        else handleFile(files[0]);
    }

    async function handleFile(file) {
        if (!file) return;
        try {
            var buf = await file.arrayBuffer();
            var wb = XLSX.read(buf, { type: "array", cellDates: true });
            var kind = detect(wb);
            if (!kind) {
                $("#upResult").innerHTML = '<div class="up-sum"><p class="warn">ไม่รู้จักไฟล์นี้ · ต้องมีชีต Stats (ops-data), dashboard_cost (cost-data) หรือ Incidents / Plan (los-data)</p></div>';
                return;
            }
            pending = { kind: kind, bytes: buf, name: file.name };
            var s = summarize(kind, wb);
            var shrink = s.rows.some(function (r) { return r.after < r.before; });
            $("#upResult").innerHTML = '<div class="up-sum"><b>' + esc(file.name) + "</b> → จะบันทึกแทน <code>" + FILES[kind] + "</code>" +
                '<table><thead><tr><th>ชีต</th><th>แถวเดิม</th><th>แถวใหม่</th></tr></thead><tbody>' +
                s.rows.map(function (r) {
                    var cls = r.after > r.before ? "add" : r.after < r.before ? "warn" : "";
                    return "<tr><td>" + r.sheet + "</td><td>" + r.before + '</td><td class="' + cls + '">' + r.after + "</td></tr>";
                }).join("") + "</tbody></table>" + s.extra +
                (shrink ? '<p class="warn">⚠ บางชีตมีแถวน้อยลง ตรวจให้แน่ใจว่าเป็นไฟล์ล่าสุด</p>' : "") +
                '<div class="actions"><span class="grow">ไฟล์จะถูกอัปโหลดตามต้นฉบับ (คงรูปแบบใน Excel)</span>' +
                '<button type="button" class="pill" id="upCancel">ยกเลิก</button><button type="button" class="pill red" id="upSave">บันทึกขึ้น GitHub</button></div></div>';
        } catch (e) {
            console.error(e);
            toast("อ่านไฟล์ไม่สำเร็จ: " + e.message, "err");
        }
    }

    function bindUpload() {
        var drop = $("#drop");
        $("#upFile").addEventListener("change", function () { handleFiles(this.files); this.value = ""; });
        ["dragenter", "dragover"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
        ["dragleave", "drop"].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove("is-over"); }); });
        drop.addEventListener("drop", function (e) { handleFiles(e.dataTransfer.files); });
        $("#upResult").addEventListener("click", async function (e) {
            if (e.target.id === "upCancel") { pending = null; $("#upResult").innerHTML = ""; }
            if (e.target.id === "upXlsx" && pending) { downloadBlob(pending.bytes, FILES[pending.kind].split("/").pop()); }
            if (e.target.id === "upSave" && pending) {
                var msg = pending.label ? "ดึงข้อมูลรายงาน LOS จาก PowerPoint: " + pending.label : "อัปโหลดไฟล์ " + pending.name + " แทน " + FILES[pending.kind];
                var ok = await saveOrDownload(FILES[pending.kind], pending.bytes, msg, e.target);
                if (ok) {
                    books[pending.kind] = XLSX.read(pending.bytes, { type: "array", cellDates: true });
                    if (pending.kind === "ops") { initOps(); initLos(); }
                    if (pending.kind === "cost") initCost();
                    if (pending.kind === "los") initLos();
                    pending = null;
                    $("#upResult").innerHTML = '<div class="up-sum"><p class="add">✓ บันทึกแล้ว</p></div>';
                }
            }
        });
    }

    /* ---------------- เริ่ม ---------------- */

    document.addEventListener("DOMContentLoaded", function () {
        if (typeof XLSX === "undefined") { toast("โหลดไลบรารี Excel ไม่สำเร็จ", "err"); return; }
        bindLogin();
        bindCost();
        bindLos();
        bindSave();
        bindUpload();
        showApp();
    });
})();
