/* =========================================================
   los-import.js  —  ดึงข้อมูลจากไฟล์ PowerPoint รายงาน LOS (.pptx) เข้า los-data.xlsx

   อ่านตาม "เนื้อหา" ของสไลด์ ไม่ยึดลำดับสไลด์ → ไฟล์ที่มีสไลด์เพิ่ม/สลับลำดับก็อ่านได้
   (เอาเฉพาะส่วนหลักตามรูปแบบรายงาน ส่วนอื่นข้าม)

     เดือน            ← "เดือนพฤศจิกายน 2569" บนสไลด์ KPI (หรือชื่อไฟล์ เช่น LOS_RL_Nov_2026)
     แผนเดินรถ        ← สไลด์ "ใช้เวลาในการเดินทาง / ใช้รถไฟฟ้า" และ "เวลาที่ให้บริการ / ตารางความถี่"
     เปลี่ยนตารางเดินรถ ← ตารางที่มีหัว "ตารางเดินรถเดิม"
     เหตุการณ์         ← ตารางที่มีหัว "สาเหตุ" + "เวลาที่เกิดเหตุ" (ข้ามแถว "(ต่อ)" / "รวม")
     Line Load        ← กราฟในสไลด์ "Line Load สายเหนือ/ตะวันตก" + กล่อง Max Capacity
     Load Factor      ← กราฟในสไลด์ "Load Factor สาย... (Weekday/Weekend)"

   LOSImport.read(arrayBuffer, fileName) → { month, plans, changes, incidents, lineLoad, lineLoadInfo, loadFactor, notes }
   LOSImport.merge(model, results)       → รวมเข้า model (ไฟล์ที่ส่งทีหลังชนะ ถ้าเดือนซ้ำ)
   ========================================================= */

(function () {
    "use strict";

    var NS = {
        a: "http://schemas.openxmlformats.org/drawingml/2006/main",
        p: "http://schemas.openxmlformats.org/presentationml/2006/main",
        c: "http://schemas.openxmlformats.org/drawingml/2006/chart",
        r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    };
    var TH_MONTH = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
    var EN_MONTH = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

    function all(el, ns, name) { return Array.prototype.slice.call(el.getElementsByTagNameNS(NS[ns], name)); }
    function kids(el, ns, name) {
        var out = [];
        for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.namespaceURI === NS[ns] && n.localName === name) out.push(n);
        return out;
    }
    function parse(t) { return new DOMParser().parseFromString(t, "application/xml"); }

    /* ข้อความของย่อหน้า (a:br = ขึ้นบรรทัดใหม่) */
    function paraText(p) {
        var s = "";
        for (var n = p.firstChild; n; n = n.nextSibling) {
            if (n.nodeType !== 1) continue;
            if (n.localName === "r" || n.localName === "fld") s += all(n, "a", "t").map(function (t) { return t.textContent; }).join("");
            else if (n.localName === "br") s += "\n";
        }
        return s;
    }
    function bodyText(el) {
        return all(el, "a", "p").map(paraText).join("\n")
            .split("\n").map(function (l) { return l.replace(/\s+/g, " ").trim(); }).join("\n")
            .replace(/^\n+|\n+$/g, "");
    }
    function flat(s) { return String(s || "").replace(/\s+/g, " ").trim(); }
    function num(s) {
        var m = String(s == null ? "" : s).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
        return m ? Number(m[0]) : null;
    }

    function shapesOf(doc) {
        return all(doc, "p", "sp").map(function (sp) {
            var c = all(sp, "p", "cNvPr")[0];
            var ph = all(sp, "p", "ph")[0];
            return { el: sp, name: c ? c.getAttribute("name") : "", ph: ph ? (ph.getAttribute("type") || "body") : "", text: bodyText(sp) };
        });
    }

    function titleOf(shapes) {
        var t = shapes.filter(function (s) { return /title/i.test(s.ph) || /^Title/i.test(s.name); })[0];
        return t ? t.text : "";
    }

    /* ---------------- ตาราง ---------------- */

    function tablesOf(doc) {
        return all(doc, "a", "tbl").map(function (tbl) {
            return kids(tbl, "a", "tr").map(function (tr) {
                var row = [];
                kids(tr, "a", "tc").forEach(function (tc) {
                    if (tc.getAttribute("hMerge") === "1") return;   // เซลล์ที่ถูกรวม
                    var body = kids(tc, "a", "txBody")[0];
                    var text = body ? kids(body, "a", "p").map(paraText).join("\n") : "";
                    row.push(text);
                });
                return row;
            });
        });
    }

    function cleanCell(s) {
        return String(s || "").split("\n").map(function (l) { return l.replace(/[ \t\u00a0]+/g, " ").trim(); }).join("\n").replace(/^\n+|\n+$/g, "");
    }

    /* ---------------- กราฟ ---------------- */

    function cacheVals(el) {
        if (!el) return [];
        var cache = all(el, "c", "numCache")[0] || all(el, "c", "strCache")[0] || all(el, "c", "numLit")[0] || all(el, "c", "strLit")[0];
        if (!cache) return [];
        var pc = all(cache, "c", "ptCount")[0];
        var n = pc ? Number(pc.getAttribute("val")) : 0;
        var out = new Array(n).fill(null);
        all(cache, "c", "pt").forEach(function (pt) {
            var i = Number(pt.getAttribute("idx"));
            var v = all(pt, "c", "v")[0];
            if (v) out[i] = v.textContent;
        });
        return out;
    }

    function chartSeries(doc) {
        return all(doc, "c", "ser").map(function (ser) {
            var tx = kids(ser, "c", "tx")[0];
            var name = tx ? all(tx, "c", "v").map(function (v) { return v.textContent; }).join("") : "";
            var type = ser.parentNode.localName;   // barChart / lineChart
            return { name: name, type: type, cats: cacheVals(kids(ser, "c", "cat")[0]), vals: cacheVals(kids(ser, "c", "val")[0]).map(function (v) { return v == null ? null : Number(v); }) };
        });
    }

    /* ---------------- หมวดสาเหตุ (เดาจากข้อความ) ---------------- */

    function guessCategory(cause) {
        var head = String(cause || "").split(/เที่ยววิ่งที่ยกเลิก/)[0].toLowerCase();
        if (/axle|signal|sig\b|sig\/|อาณัติ|interlock|cbi|ato|atp|ctc|point|ประแจ/.test(head)) return "อาณัติสัญญาณ (Signal)";
        if (/ocs|power|traction|ไฟฟ้าดับ|จ่ายไฟ|สถานีไฟฟ้า|catenary|สายส่ง|pantograph/.test(head)) return "ระบบไฟฟ้า (Power)";
        if (/psd|ประตูกั้น|platform screen|ชานชาลา/.test(head)) return "สถานี / ประตูกั้นชานชาลา";
        if (/ผู้โดยสาร|บุคคล|บุกรุก|ตกราง|เจ็บป่วย|passenger|trespass/.test(head)) return "บุคคล / ผู้โดยสาร";
        if (/ราง|rail|track defect|โยธา|ทาง/.test(head)) return "ทาง / โยธา (Track)";
        if (/ขบวน|train|tcms|door|ประตู|เบรก|brake|emu|รถไฟฟ้าขัดข้อง/.test(head)) return "ขบวนรถ (Rolling Stock)";
        return "อื่น ๆ";
    }

    /* =========================================================
       อ่านไฟล์
       ========================================================= */

    async function read(buf, fileName) {
        if (typeof JSZip === "undefined") throw new Error("ไม่พบไลบรารี JSZip");
        var zip = await JSZip.loadAsync(buf);
        var pres = parse(await zip.file("ppt/presentation.xml").async("string"));
        var prels = parse(await zip.file("ppt/_rels/presentation.xml.rels").async("string"));
        var relMap = {};
        Array.prototype.forEach.call(prels.getElementsByTagName("Relationship"), function (r) { relMap[r.getAttribute("Id")] = r.getAttribute("Target"); });
        var paths = all(pres, "p", "sldId").map(function (s) { return "ppt/" + relMap[s.getAttributeNS(NS.r, "id")]; });

        var out = { file: fileName, month: null, plans: {}, changes: [], incidents: [], lineLoad: [], lineLoadInfo: [], loadFactor: [], notes: [], slidesUsed: 0, slides: paths.length };
        var seenInc = {};

        for (var i = 0; i < paths.length; i++) {
            var path = paths[i];
            var f = zip.file(path);
            if (!f) continue;
            var doc = parse(await f.async("string"));
            var shapes = shapesOf(doc);
            var title = flat(titleOf(shapes));
            var allText = shapes.map(function (s) { return s.text; }).join("\n");
            var used = false;

            // เดือนของรายงาน
            if (!out.month) {
                var mm = allText.match(/เดือน\s*(มกราคม|กุมภาพันธ์|มีนาคม|เมษายน|พฤษภาคม|มิถุนายน|กรกฎาคม|สิงหาคม|กันยายน|ตุลาคม|พฤศจิกายน|ธันวาคม)\s*(25\d\d)/);
                if (mm) out.month = (Number(mm[2]) - 543) + "-" + String(TH_MONTH.indexOf(mm[1]) + 1).padStart(2, "0");
            }

            var line = /ตะวันตก|west/i.test(title) ? "West" : /เหนือ|north/i.test(title) ? "North" : null;

            // แผนเดินรถ: เวลาเดินทาง / จำนวนขบวน
            if (/ใช้เวลาในการเดินทาง/.test(allText) && line) {
                var p = out.plans[line] = out.plans[line] || {};
                shapes.forEach(function (s) {
                    var t = flat(s.text);
                    if (/ใช้เวลาในการเดินทาง/.test(t)) p.TravelMin = num(t.replace(/.*ใช้เวลาในการเดินทาง/, ""));
                    if (/ใช้รถไฟฟ้า/.test(t)) {
                        var m = t.match(/ใช้รถไฟฟ้า\s*([\d,]+)\s*ขบวน/);
                        if (m) p.Trains = num(m[1]);
                        var note = s.text.split("\n").filter(function (l) { return /^\s*\(/.test(l); }).join(" ");
                        if (!note) { var nm = t.match(/\(.*\)/); note = nm ? nm[0] : ""; }
                        if (note) p.TrainsNote = flat(note);
                    }
                });
                used = true;
            }

            // แผนเดินรถ: เวลาให้บริการ / เที่ยววิ่ง / ความถี่
            if (/เวลาที่ให้บริการในการเดินรถ/.test(allText)) {
                var pill = shapes.filter(function (s) { return /^สาย(เหนือ|ตะวันตก)$/.test(flat(s.text)); })[0];
                var ln = pill ? (/ตะวันตก/.test(pill.text) ? "West" : "North") : (/ตะวันตก/.test(allText) ? "West" : "North");
                var p2 = out.plans[ln] = out.plans[ln] || {};
                shapes.forEach(function (s) {
                    var t = flat(s.text);
                    if (/เวลาที่ให้บริการในการเดินรถ/.test(t)) {
                        var h = t.match(/(\d{1,2}[:.]\d{2})\s*-\s*(\d{1,2}[:.]\d{2})/);
                        if (h) p2.ServiceHours = h[1] + "-" + h[2];
                    }
                    if (/จำนวน/.test(t) && /เที่ยว/.test(t) && /วัน/.test(t)) {
                        var tm = t.match(/^(.*?)\s*จำนวน\s*([\d,]+)\s*เที่ยว/);
                        if (tm) { p2.DaysNote = flat(tm[1]); p2.TripsPerDay = num(tm[2]); }
                    }
                });
                var ht = tablesOf(doc).filter(function (t) { return t.length && /ช่วงเวลา/.test(t[0].join(" ")); })[0];
                if (ht) {
                    p2.headway = ht.slice(1).map(function (r) { return { Period: flat(r[0]).replace(/\s*-\s*/, " - "), HeadwayMin: num(r[1]) }; })
                        .filter(function (h) { return h.Period && h.HeadwayMin != null; });
                }
                used = true;
            }

            // ตาราง
            tablesOf(doc).forEach(function (t) {
                var head = t.slice(0, 2).map(function (r) { return r.join(" "); }).join(" ");
                if (/ตารางเดินรถเดิม/.test(head)) {
                    var start = t.findIndex(function (r) { return /^วันที่$/.test(flat(r[0])); }) + 1;
                    t.slice(start || 2).forEach(function (r) {
                        if (/^รวม/.test(flat(r[0])) || r.length < 3) return;
                        if (!flat(r.join(""))) return;
                        out.changes.push({ Date: cleanCell(r[0]), Plan: cleanCell(r[1]), Cause: cleanCell(r[2]) });
                    });
                    used = true;
                } else if (/สาเหตุ/.test(head) && /เวลา/.test(head) && t[0].length >= 12) {
                    t.slice(1).forEach(function (r) {
                        if (r.length < 12) return;                       // แถว "(ต่อ)" / "รวม"
                        if (/^รวม/.test(flat(r[0]))) return;
                        var inc = {
                            Date: flat(r[0]), Time: flat(r[1]), Line: D().normLine(flat(r[2])), FromStation: flat(r[3]), FromSide: flat(r[4]),
                            To: flat(r[5]), ToStation: flat(r[6]), ToSide: flat(r[7]), Cause: cleanCell(r[8]),
                            Delayed: num(r[9]) || 0, Cancelled: num(r[10]) || 0, DelayMin: num(r[11]) || 0
                        };
                        if (!inc.Date && !inc.Cause) return;
                        var key = inc.Date + "|" + inc.Time + "|" + inc.Cause.slice(0, 60);
                        if (seenInc[key]) return;                        // สไลด์ซ้ำ
                        seenInc[key] = true;
                        inc.Category = guessCategory(inc.Cause);
                        out.incidents.push(inc);
                    });
                    used = true;
                }
            });

            // กราฟ (Line Load / Load Factor)
            var crel = zip.file(path.replace("slides/", "slides/_rels/") + ".rels");
            if (crel && /line\s*load|load\s*factor/i.test(title)) {
                var rels = parse(await crel.async("string"));
                var targets = Array.prototype.map.call(rels.getElementsByTagName("Relationship"), function (r) { return r.getAttribute("Target"); })
                    .filter(function (t) { return /charts\/chart\d+\.xml$/.test(t); });
                for (var k = 0; k < targets.length; k++) {
                    var cdoc = parse(await zip.file("ppt/charts/" + targets[k].split("/").pop()).async("string"));
                    var ser = chartSeries(cdoc);
                    if (/load\s*factor/i.test(title) && line) {
                        var day = /weekend|เสาร์|หยุด/i.test(title) ? "Weekend" : "Weekday";
                        var up = ser.filter(function (s) { return s.type === "lineChart" && /up/i.test(s.name); })[0];
                        var dn = ser.filter(function (s) { return s.type === "lineChart" && /down/i.test(s.name); })[0];
                        var pk = ser.filter(function (s) { return s.type === "barChart"; })[0];
                        var cats = (up || dn || { cats: [] }).cats;
                        cats.forEach(function (c, j) {
                            if (!c) return;
                            out.loadFactor.push({
                                Line: line, DayType: day, Period: flat(c),
                                Up: up ? up.vals[j] : null, Down: dn ? dn.vals[j] : null,
                                Peak: pk && pk.vals[j] ? 1 : 0
                            });
                        });
                        used = true;
                    } else if (/line\s*load/i.test(title) && line) {
                        var d = ser.filter(function (s) { return /down/i.test(s.name); })[0] || ser[0];
                        var u = ser.filter(function (s) { return /up/i.test(s.name); })[0] || ser[1];
                        if (!d) continue;
                        var lc = d.cats.length ? d.cats : (u ? u.cats : []);
                        var n = Math.max(lc.length, d.vals.length);
                        for (var j = 0; j < n; j++) {
                            var dv = d.vals[j], uv = u ? u.vals[j] : null;
                            var lab = flat(lc[j]);
                            if (dv == null && uv == null) { if (lab) out.lineLoad.push({ Line: line, Label: lab, Down: null, Up: null }); }
                            else out.lineLoad.push({ Line: line, Label: "", Down: dv, Up: uv });
                        }
                        var cap = shapes.filter(function (s) { return /max\s*capacity/i.test(s.text); })[0];
                        var time = function (s) { var m = s && s.name.match(/(\d{1,2}[.:]\d{2}\s*-\s*\d{1,2}[.:]\d{2})/); return m ? m[1] : ""; };
                        out.lineLoadInfo.push({ Line: line, MaxCapacity: cap ? num(flat(cap.text).replace(/.*max\s*capacity/i, "")) : null, DownTime: time(d), UpTime: time(u) });
                        used = true;
                    }
                }
            }
            if (used) out.slidesUsed++;
        }

        if (!out.month && fileName) {
            var fm = String(fileName).toLowerCase().match(/(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[_\- ]*(20\d\d|25\d\d)/);
            if (fm) {
                var y = Number(fm[2]);
                out.month = (y > 2400 ? y - 543 : y) + "-" + String(EN_MONTH.indexOf(fm[1]) + 1).padStart(2, "0");
            }
        }
        if (!out.month) out.notes.push("หาเดือนของรายงานไม่เจอ");
        // Order ของ Line Load
        ["North", "West"].forEach(function (l) {
            var o = 0;
            out.lineLoad.forEach(function (r) { if (r.Line === l) r.Order = ++o; });
        });
        return out;
    }

    function D() { return window.LOSData; }

    /* =========================================================
       รวมเข้า model
       ========================================================= */

    function samePlan(a, b, hwA, hwB) {
        if (!a || !b) return false;
        var keys = ["TravelMin", "Trains", "TripsPerDay", "ServiceHours", "TrainsNote", "DaysNote"];
        for (var i = 0; i < keys.length; i++) {
            if (b[keys[i]] == null || b[keys[i]] === "") continue;       // ไฟล์ไม่มีค่านี้ → ถือว่าเหมือนเดิม
            if (flat(a[keys[i]]).replace(/\s/g, "") !== flat(b[keys[i]]).replace(/\s/g, "")) return false;
        }
        if (hwB && hwB.length) {
            var s = function (h) { return h.map(function (x) { return flat(x.Period).replace(/\s/g, "") + "=" + x.HeadwayMin; }).join("|"); };
            if (s(hwA || []) !== s(hwB)) return false;
        }
        return true;
    }

    /* results = ผลจาก read() ตามลำดับที่ส่งมา · เดือนซ้ำ → ใช้ไฟล์ที่มาทีหลัง */
    function merge(model, results) {
        var byMonth = {};
        results.forEach(function (r) { if (r.month) byMonth[r.month] = r; });
        var months = Object.keys(byMonth).sort();
        var summary = [];

        months.forEach(function (m) {
            var r = byMonth[m];
            var tag = function (x) { return Object.assign({ Month: m }, x); };

            model.incidents = model.incidents.filter(function (x) { return x.Month !== m; }).concat(r.incidents.map(tag));
            model.changes = model.changes.filter(function (x) { return x.Month !== m; }).concat(r.changes.map(tag));
            if (r.lineLoad.length) {
                model.lineLoad = model.lineLoad.filter(function (x) { return x.Month !== m; }).concat(r.lineLoad.map(tag));
                model.lineLoadInfo = model.lineLoadInfo.filter(function (x) { return x.Month !== m; }).concat(r.lineLoadInfo.map(tag));
            }
            if (r.loadFactor.length) model.loadFactor = model.loadFactor.filter(function (x) { return x.Month !== m; }).concat(r.loadFactor.map(tag));

            var planNote = [];
            ["North", "West"].forEach(function (line) {
                var p = r.plans[line];
                if (!p) return;
                // ลบแผนของเดือนนี้ก่อน แล้วเทียบกับแผนที่ใช้อยู่ ถ้าต่างค่อยเพิ่มแผนใหม่
                model.plan = model.plan.filter(function (x) { return !(x.Line === line && x.FromMonth === m); });
                model.headway = model.headway.filter(function (x) { return !(x.Line === line && x.FromMonth === m); });
                var cur = D().planFor(model, line, m);
                if (samePlan(cur.plan, p, cur.headway, p.headway)) return;
                var base = cur.plan || {};
                model.plan.push({
                    Line: line, FromMonth: m,
                    ServiceHours: p.ServiceHours || base.ServiceHours || "", TravelMin: p.TravelMin != null ? p.TravelMin : base.TravelMin,
                    Trains: p.Trains != null ? p.Trains : base.Trains, TrainsNote: p.TrainsNote || base.TrainsNote || "",
                    TripsPerDay: p.TripsPerDay != null ? p.TripsPerDay : base.TripsPerDay, DaysNote: p.DaysNote || base.DaysNote || ""
                });
                (p.headway && p.headway.length ? p.headway : cur.headway).forEach(function (h) {
                    model.headway.push({ Line: line, FromMonth: m, Period: h.Period, HeadwayMin: h.HeadwayMin });
                });
                planNote.push(line === "North" ? "แผนสายเหนือเปลี่ยน" : "แผนสายตะวันตกเปลี่ยน");
            });

            summary.push({
                month: m, file: r.file, incidents: r.incidents.length, changes: r.changes.length,
                lineLoad: r.lineLoad.filter(function (x) { return x.Down != null; }).length,
                loadFactor: r.loadFactor.length, plan: planNote.join(", "), notes: r.notes
            });
        });
        return summary;
    }

    window.LOSImport = { read: read, merge: merge, guessCategory: guessCategory };
})();
