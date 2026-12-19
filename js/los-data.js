/* =========================================================
   los-data.js  —  อ่าน / เขียนไฟล์ data/los-data.xlsx
   ใช้ร่วมกันระหว่าง los.html (แสดงผล) และ admin.html (เพิ่ม/แก้ข้อมูล)

   ชีตในไฟล์ (หัวคอลัมน์แถวแรก)
     Plan           Line, FromMonth, ServiceHours, TravelMin, Trains, TrainsNote, TripsPerDay, DaysNote
     Headway        Line, FromMonth, Period, HeadwayMin
     ScheduleChange Month, Date, Plan, Cause
     Incidents      Month, Date, Time, Line, FromStation, FromSide, To, ToStation, ToSide,
                    Cause, Delayed, Cancelled, DelayMin, Category
     LineLoad       Month, Line, Order, Label, Down, Up
     LineLoadInfo   Month, Line, MaxCapacity, DownTime, UpTime, Basis, LoadUp, LoadDown, LFUp, LFDown
                    (Basis = peak: ผู้โดยสารช่วงเร่งด่วน (คน) · month: ผู้โดยสารสะสมทั้งเดือน รายงานปี 2565–2567)
     LoadFactor     Month, Line, DayType, Period, Up, Down, Peak
     Headers        Table, Key, Label      (ชื่อหัวตารางที่แก้บนหน้าเว็บ)

   Month = YYYY-MM (ค.ศ.)  ·  Line = North / West
   ========================================================= */

(function () {
    "use strict";

    var FILE = "data/los-data.xlsx";

    var SHEETS = {
        Plan: ["Line", "FromMonth", "ServiceHours", "TravelMin", "Trains", "TrainsNote", "TripsPerDay", "DaysNote"],
        Headway: ["Line", "FromMonth", "Period", "HeadwayMin"],
        ScheduleChange: ["Month", "Date", "Plan", "Cause"],
        Incidents: ["Month", "Date", "Time", "Line", "FromStation", "FromSide", "To", "ToStation", "ToSide",
            "Cause", "Delayed", "Cancelled", "DelayMin", "Category"],
        LineLoad: ["Month", "Line", "Order", "Label", "Down", "Up"],
        LineLoadInfo: ["Month", "Line", "MaxCapacity", "DownTime", "UpTime", "Basis", "LoadUp", "LoadDown", "LFUp", "LFDown"],
        LoadFactor: ["Month", "Line", "DayType", "Period", "Up", "Down", "Peak"],
        Headers: ["Table", "Key", "Label"]
    };

    var NUMERIC = {
        TravelMin: 1, Trains: 1, TripsPerDay: 1, HeadwayMin: 1, Delayed: 1, Cancelled: 1, DelayMin: 1,
        Order: 1, Down: 1, Up: 1, MaxCapacity: 1, Peak: 1, LoadUp: 1, LoadDown: 1, LFUp: 1, LFDown: 1
    };

    /* หัวตารางมาตรฐาน (เหมือนสไลด์ PPT) — แก้ชื่อได้บนหน้าเว็บ */
    var DEFAULT_HEADERS = {
        inc: {
            Date: "วันที่", Time: "เวลาที่\nเกิดเหตุ", Line: "สายที่ให้บริการ", FromStation: "สถานที่เกิดเหตุ\n(ต้นทาง)",
            FromSide: "ฝั่ง", To: "ถึง", ToStation: "สถานที่เกิดเหตุ\n(ปลายทาง)", ToSide: "ฝั่ง", Cause: "สาเหตุ",
            Delayed: "จำนวน\n(เที่ยว)\n(ล่าช้า)", Cancelled: "จำนวน\n(เที่ยว)\n(ยกเลิก)", DelayMin: "เวลาล่าช้าที่เกิดขึ้น\n(นาที)"
        },
        chg: {
            Corner: "Red Line", Top: "รวมการให้บริการทั้งสาย North Line และ West Line",
            Date: "วันที่", Plan: "ตารางเดินรถเดิม หรือแผนเดินรถ", Cause: "สาเหตุ"
        }
    };

    var CATEGORIES = [
        "อาณัติสัญญาณ (Signal)", "ขบวนรถ (Rolling Stock)", "ระบบไฟฟ้า (Power)",
        "ทาง / โยธา (Track)", "สถานี / ประตูกั้นชานชาลา", "บุคคล / ผู้โดยสาร", "อื่น ๆ"
    ];

    var TH_MONTH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
        "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    var TH_ABBR = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];

    /* ---------------- เดือน ---------------- */

    function parts(id) {
        var p = String(id).split("-");
        return { y: Number(p[0]), m: Number(p[1]) };
    }

    var Month = {
        full: function (id) { var p = parts(id); return TH_MONTH[p.m - 1] + " " + (p.y + 543); },
        abbr: function (id) { var p = parts(id); return TH_ABBR[p.m - 1] + " " + String(p.y + 543).slice(2); },
        abbrOnly: function (id) { return TH_ABBR[parts(id).m - 1]; },
        name: function (id) { return TH_MONTH[parts(id).m - 1]; },
        yearBE: function (id) { return parts(id).y + 543; },
        fiscalBE: function (id) { var p = parts(id); return p.y + 543 + (p.m >= 10 ? 1 : 0); },
        lastDay: function (id) { var p = parts(id); return new Date(p.y, p.m, 0).getDate(); },
        add: function (id, n) {
            var p = parts(id);
            var d = new Date(p.y, p.m - 1 + n, 1);
            return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
        },
        /* วันที่ Excel (serial) ของวันที่ 1 ของเดือน — ใช้ในกราฟ PowerPoint */
        serial: function (id) {
            var p = parts(id);
            return Math.round((Date.UTC(p.y, p.m - 1, 1) - Date.UTC(1899, 11, 30)) / 86400000);
        },
        TH_ABBR: TH_ABBR,
        TH_MONTH: TH_MONTH
    };

    /* ---------------- อ่านไฟล์ ---------------- */

    function normId(v) {
        if (v instanceof Date) return v.getFullYear() + "-" + String(v.getMonth() + 1).padStart(2, "0");
        var m = String(v == null ? "" : v).trim().match(/^(\d{4})[-/](\d{1,2})/);
        return m ? m[1] + "-" + m[2].padStart(2, "0") : String(v == null ? "" : v).trim();
    }

    function normLine(v) {
        var s = String(v || "").trim().toLowerCase();
        if (s.indexOf("west") !== -1 || s.indexOf("ตะวันตก") !== -1 || s === "w") return "West";
        if (s.indexOf("north") !== -1 || s.indexOf("เหนือ") !== -1 || s === "n") return "North";
        return String(v || "").trim();
    }

    // ฝั่ง: "UP+DOW N" / "UP+ DOWN" / "up + down" → "UP+DOWN"
    function normSide(v) {
        var s = String(v == null ? "" : v).trim();
        var t = s.replace(/\s+/g, "").toUpperCase();
        return /^(UP|DOWN)(\+(UP|DOWN))*$/.test(t) ? t : s;
    }

    function num(v) {
        if (v === "" || v == null) return null;
        var n = parseFloat(String(v).replace(/,/g, ""));
        return isNaN(n) ? null : n;
    }

    function readSheet(wb, name) {
        var ws = wb.Sheets[name];
        if (!ws) return [];
        return XLSX.utils.sheet_to_json(ws, { defval: "" }).map(function (row) {
            var out = {};
            SHEETS[name].forEach(function (col) {
                var v = row[col];
                if (col === "Month" || col === "FromMonth") v = normId(v);
                else if (col === "Line") v = normLine(v);
                else if (col === "FromSide" || col === "ToSide") v = normSide(v);
                else if (NUMERIC[col]) v = num(v);
                else v = v == null ? "" : String(v).replace(/\r\n/g, "\n");
                out[col] = v;
            });
            return out;
        });
    }

    function fromWorkbook(wb) {
        var headers = { inc: {}, chg: {} };
        readSheet(wb, "Headers").forEach(function (h) {
            if (h.Table && h.Key && h.Label) {
                headers[h.Table] = headers[h.Table] || {};
                headers[h.Table][h.Key] = h.Label;
            }
        });

        return {
            plan: readSheet(wb, "Plan"),
            headway: readSheet(wb, "Headway"),
            changes: readSheet(wb, "ScheduleChange"),
            incidents: readSheet(wb, "Incidents"),
            lineLoad: readSheet(wb, "LineLoad"),
            lineLoadInfo: readSheet(wb, "LineLoadInfo"),
            loadFactor: readSheet(wb, "LoadFactor"),
            headers: headers
        };
    }

    function empty() {
        return { plan: [], headway: [], changes: [], incidents: [], lineLoad: [], lineLoadInfo: [], loadFactor: [], headers: { inc: {}, chg: {} } };
    }

    async function load() {
        if (typeof XLSX === "undefined") throw new Error("ไม่พบไลบรารี XLSX");
        var res = await fetch(FILE + "?t=" + Date.now());
        if (res.status === 404) return empty();
        if (!res.ok) throw new Error("โหลด " + FILE + " ไม่สำเร็จ (" + res.status + ")");
        var wb = XLSX.read(await res.arrayBuffer(), { type: "array", cellDates: true });
        return fromWorkbook(wb);
    }

    /* ---------------- เขียนไฟล์ ---------------- */

    var README = [
        ["ข้อมูลหน้า \"รายงาน LOS ตรวจการจ้าง (10 นาที)\" — los.html"],
        ["แก้ผ่านหน้าเว็บ \"จัดการข้อมูล\" ได้เลย หรือแก้ไฟล์นี้แล้วอัปโหลดผ่านหน้าเว็บก็ได้"],
        ["Month ใช้รูปแบบ YYYY-MM (ค.ศ.) เช่น 2026-11 = พฤศจิกายน 2569 · Line = North / West"],
        ["ตัวเลข KPI / เที่ยววิ่ง / ระยะทาง / ยกเลิก อ่านจาก ops-data.xlsx (ไม่ต้องกรอกซ้ำที่นี่)"],
        ["Plan / Headway: ใช้แถวที่ FromMonth ล่าสุดที่ไม่เกินเดือนที่เลือก (กรอกใหม่เฉพาะเมื่อแผนเปลี่ยน)"],
        ["Incidents: Cause ขึ้นบรรทัดใหม่ได้ · บรรทัด \"เที่ยววิ่งที่ยกเลิก\" / \"UP track ... :\" / \"รถเสริม :\" จะเป็นตัวหนาสีแดงให้อัตโนมัติ"],
        ["Headers: ชื่อหัวตารางที่แก้ไว้บนหน้าเว็บ (ว่าง = ใช้ชื่อมาตรฐาน)"],
        ["LineLoadInfo.Basis: ว่าง/peak = ผู้โดยสารช่วงเวลาเร่งด่วน (คน) · month = ผู้โดยสารสะสมทั้งเดือน (รูปแบบรายงานก่อน ต.ค. 2567) · LoadUp/LoadDown/LFUp/LFDown = ค่าสรุป % (ใส่เป็นทศนิยม เช่น 0.0731)"],
        ["Incidents.Delayed ว่าง = รายงานเดือนนั้นไม่ได้แยกจำนวนเที่ยวที่ล่าช้า (รูปแบบรายงาน ม.ค.–พ.ค. 2565)"]
    ];

    function sortRows(rows, keys) {
        return rows.slice().sort(function (a, b) {
            for (var i = 0; i < keys.length; i++) {
                var x = a[keys[i]], y = b[keys[i]];
                if (x == null) x = "";
                if (y == null) y = "";
                if (x < y) return -1;
                if (x > y) return 1;
            }
            return 0;
        });
    }

    function toWorkbook(model) {
        var wb = XLSX.utils.book_new();
        var add = function (name, rows, widths) {
            var cols = SHEETS[name];
            var aoa = [cols].concat(rows.map(function (r) {
                return cols.map(function (c) { return r[c] == null ? "" : r[c]; });
            }));
            var ws = XLSX.utils.aoa_to_sheet(aoa);
            ws["!cols"] = cols.map(function (c) { return { wch: (widths && widths[c]) || 14 }; });
            XLSX.utils.book_append_sheet(wb, ws, name);
        };

        var rm = XLSX.utils.aoa_to_sheet(README);
        rm["!cols"] = [{ wch: 120 }];
        XLSX.utils.book_append_sheet(wb, rm, "README");

        add("Plan", sortRows(model.plan, ["Line", "FromMonth"]), { TrainsNote: 60, DaysNote: 36 });
        add("Headway", model.headway, {});
        add("ScheduleChange", sortRows(model.changes, ["Month"]), { Plan: 40, Cause: 40 });
        add("Incidents", sortRows(model.incidents, ["Month"]), { Cause: 90, Category: 22 });
        add("LineLoad", sortRows(model.lineLoad, ["Month", "Line", "Order"]), {});
        add("LineLoadInfo", sortRows(model.lineLoadInfo, ["Month", "Line"]), {});
        add("LoadFactor", model.loadFactor, {});

        var hdr = [];
        Object.keys(model.headers || {}).forEach(function (t) {
            Object.keys(model.headers[t] || {}).forEach(function (k) {
                if (model.headers[t][k]) hdr.push({ Table: t, Key: k, Label: model.headers[t][k] });
            });
        });
        add("Headers", hdr, { Label: 40 });
        return wb;
    }

    function toArrayBuffer(model) {
        return XLSX.write(toWorkbook(model), { type: "array", bookType: "xlsx" });
    }

    /* ---------------- ตัวช่วยเลือกข้อมูลของเดือน ---------------- */

    function forMonth(rows, month) {
        return rows.filter(function (r) { return r.Month === month; });
    }

    /* แผน/ความถี่: แถวที่ FromMonth ล่าสุดที่ไม่เกินเดือนที่เลือก */
    function planFor(model, line, month) {
        var rows = model.plan.filter(function (r) { return r.Line === line && (!r.FromMonth || r.FromMonth <= month); });
        rows.sort(function (a, b) { return (a.FromMonth || "").localeCompare(b.FromMonth || ""); });
        var plan = rows[rows.length - 1] || null;

        var hw = model.headway.filter(function (r) { return r.Line === line && (!r.FromMonth || r.FromMonth <= month); });
        var latest = hw.reduce(function (m, r) { return (r.FromMonth || "") > m ? r.FromMonth : m; }, "");
        hw = hw.filter(function (r) { return (r.FromMonth || "") === latest; });

        return { plan: plan, headway: hw };
    }

    function headerLabel(model, table, key) {
        var h = model.headers && model.headers[table];
        return (h && h[key]) || DEFAULT_HEADERS[table][key];
    }

    /* ---------------- ข้อความสาเหตุแบบมีรูปแบบ ----------------
       แยกเป็นบรรทัด แต่ละบรรทัดมีชิ้นส่วน {text, b, u, red}
       ใช้ทั้งบนเว็บและตอนสร้าง PPT ให้หน้าตาเหมือนกัน */
    /* สาเหตุแบบมีรูปแบบ
       - จัดรูปแบบเองด้วยแท็กสั้น ๆ (เก็บในไฟล์ Excel ได้ตรง ๆ):
         <b>ตัวหนา</b> <u>ขีดเส้นใต้</u> <i>ตัวเอียง</i> <r>สีแดงตามธีม</r> <c #1F4E9C>สีที่เลือก</c>
       - ข้อความที่ไม่มีแท็กเลย ใช้รูปแบบอัตโนมัติแบบเดิม (หัวข้อยกเลิก / UP track เป็นสีแดง)
       คืนค่า: [บรรทัด][ท่อน] = { text, b, u, i, red, color } */
    var TAG_RE = /<(\/?)(b|u|i|r|c)(?:\s+(#[0-9a-fA-F]{6}))?>/g;

    function hasTags(text) { TAG_RE.lastIndex = 0; return TAG_RE.test(String(text || "")); }

    function plainCause(text) { return String(text || "").replace(TAG_RE, ""); }

    function parseTagged(text) {
        var lines = [[]];
        var st = { b: 0, u: 0, i: 0, r: 0, c: [] };
        var push = function (str) {
            str.split("\n").forEach(function (part, k) {
                if (k) lines.push([]);
                if (!part) return;
                lines[lines.length - 1].push({
                    text: part, b: st.b > 0, u: st.u > 0, i: st.i > 0,
                    red: st.r > 0 && !st.c.length, color: st.c.length ? st.c[st.c.length - 1] : null
                });
            });
        };
        var last = 0, m;
        TAG_RE.lastIndex = 0;
        while ((m = TAG_RE.exec(text))) {
            push(text.slice(last, m.index));
            last = TAG_RE.lastIndex;
            var close = m[1] === "/", tag = m[2];
            if (tag === "c") { if (close) st.c.pop(); else st.c.push(m[3].toUpperCase()); }
            else st[tag] = Math.max(0, st[tag] + (close ? -1 : 1));
        }
        push(text.slice(last));
        return lines;
    }

    function richCause(text) {
        var src = String(text || "");
        if (hasTags(src)) return parseTagged(src.replace(/\r\n/g, "\n")).map(function (segs) {
            // ตัดช่องว่างท้ายบรรทัด
            if (segs.length) segs[segs.length - 1].text = segs[segs.length - 1].text.replace(/\s+$/, "");
            return segs;
        });
        return src.split("\n").map(function (line) {
            var t = line.replace(/\s+$/, "");
            if (/^เที่ยววิ่งที่ยกเลิก\s*:?$/.test(t.trim())) {
                return [{ text: t, b: true, u: true, red: true }];
            }
            var m = t.match(/^((?:UP|Up|DOWN|Down|up|down)\s*[Tt]rack[^:]*:|รถเสริม\s*:)(.*)$/);
            if (m) {
                return [{ text: m[1], b: true, red: true }, { text: m[2], red: true }];
            }
            return [{ text: t }];
        });
    }

    // ท่อนข้อความ (จาก richCause) → ข้อความมีแท็ก
    function segsToTagged(lines) {
        return lines.map(function (segs) {
            return segs.map(function (s) {
                var o = "", c = "";
                if (s.color) { o += "<c " + s.color + ">"; c = "</c>" + c; }
                else if (s.red) { o += "<r>"; c = "</r>" + c; }
                if (s.b) { o += "<b>"; c = "</b>" + c; }
                if (s.u) { o += "<u>"; c = "</u>" + c; }
                if (s.i) { o += "<i>"; c = "</i>" + c; }
                return o + s.text + c;
            }).join("");
        }).join("\n");
    }

    window.LOSData = {
        FILE: FILE,
        SHEETS: SHEETS,
        CATEGORIES: CATEGORIES,
        DEFAULT_HEADERS: DEFAULT_HEADERS,
        Month: Month,
        load: load,
        empty: empty,
        fromWorkbook: fromWorkbook,
        toWorkbook: toWorkbook,
        toArrayBuffer: toArrayBuffer,
        forMonth: forMonth,
        planFor: planFor,
        headerLabel: headerLabel,
        richCause: richCause,
        plainCause: plainCause,
        hasTags: hasTags,
        segsToTagged: segsToTagged,
        normLine: normLine,
        normSide: normSide
    };
})();
