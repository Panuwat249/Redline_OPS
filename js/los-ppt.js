/* =========================================================
   los-ppt.js  —  สร้างไฟล์ PowerPoint "รายงาน LOS ตรวจการจ้าง (10 นาที)"

   ใช้ไฟล์ต้นฉบับ assets/los-template.pptx เป็นแม่แบบ แล้วแทนค่าในสไลด์
   (ข้อความ / ตาราง / ข้อมูลกราฟ + Excel ที่ฝังในกราฟ) ด้วยข้อมูลของเดือนที่เลือก
   → หน้าตาเหมือนต้นฉบับทุกอย่าง และยังแก้กราฟต่อใน PowerPoint ได้

   ลำดับสไลด์ในแม่แบบ
     1 ปก · 2 KPI · 3/4 แผนสายเหนือ · 5/6 แผนสายตะวันตก
     7 คั่น · 8-10 กราฟ 13 เดือน · 11 คั่น · 12 กราฟรวม 2 สาย
     13 คั่น · 14 ตารางเปลี่ยนตารางเดินรถ · 15 คั่น · 16-17 ตารางสาเหตุ
     18 คั่น · 19 คั่น Line load · 20/21 Line load · 22 คั่น · 23/24 LF Weekday
     25 คั่น · 26/27 LF Weekend · 28 ปิด
   ========================================================= */

(function () {
    "use strict";

    var TEMPLATE = "assets/los-template.pptx";
    var NS = {
        a: "http://schemas.openxmlformats.org/drawingml/2006/main",
        p: "http://schemas.openxmlformats.org/presentationml/2006/main",
        c: "http://schemas.openxmlformats.org/drawingml/2006/chart",
        r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
        rel: "http://schemas.openxmlformats.org/package/2006/relationships",
        ct: "http://schemas.openxmlformats.org/package/2006/content-types"
    };
    var SLIDE_CT = "application/vnd.openxmlformats-officedocument.presentationml.slide+xml";

    var templateCache = null;

    /* ---------------- XML ช่วยเหลือ ---------------- */

    function parse(text) { return new DOMParser().parseFromString(text, "application/xml"); }
    function serialize(doc) { return new XMLSerializer().serializeToString(doc); }
    function kids(el, ns, name) {
        var out = [];
        for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.namespaceURI === NS[ns] && n.localName === name) out.push(n);
        return out;
    }
    function all(el, ns, name) { return Array.prototype.slice.call(el.getElementsByTagNameNS(NS[ns], name)); }
    function first(el, ns, name) { return el.getElementsByTagNameNS(NS[ns], name)[0] || null; }
    function make(doc, ns, name) { return doc.createElementNS(NS[ns], ns + ":" + name); }

    /* shape ตามชื่อ (p:sp / p:graphicFrame) เรียงตามลำดับในสไลด์ */
    function shapes(doc, name) {
        return all(doc, "p", "cNvPr").filter(function (c) { return c.getAttribute("name") === name; })
            .map(function (c) { return c.parentNode.parentNode; });
    }
    function paras(el) { return all(el, "a", "p"); }
    function paraText(p) { return all(p, "a", "t").map(function (t) { return t.textContent; }).join(""); }

    function runOf(p) {
        var r = kids(p, "a", "r")[0];
        if (r) return r;
        var doc = p.ownerDocument;
        r = make(doc, "a", "r");
        var end = kids(p, "a", "endParaRPr")[0];
        var rPr = make(doc, "a", "rPr");
        if (end) {
            Array.prototype.forEach.call(end.attributes, function (at) { rPr.setAttribute(at.name, at.value); });
            for (var n = end.firstChild; n; n = n.nextSibling) rPr.appendChild(n.cloneNode(true));
        }
        r.appendChild(rPr);
        r.appendChild(make(doc, "a", "t"));
        if (end) p.insertBefore(r, end); else p.appendChild(r);
        return r;
    }

    /* แทนข้อความทั้งย่อหน้า (คงรูปแบบของ run แรก) */
    function setParaText(p, text) {
        var r = runOf(p);
        first(r, "a", "t").textContent = text;
        kids(p, "a", "r").concat(kids(p, "a", "br"), kids(p, "a", "fld")).forEach(function (x) { if (x !== r) p.removeChild(x); });
    }

    /* แทนเฉพาะ run ที่เป็นตัวเลข (เช่น "1" "," "357") ด้วยค่าใหม่ — ข้อความรอบ ๆ คงเดิม */
    function setNumberRuns(p, value) {
        var runs = kids(p, "a", "r").filter(function (r) { return /^[\d.,]+$/.test(first(r, "a", "t").textContent.trim()); });
        if (!runs.length) return false;
        runs.forEach(function (r, i) { first(r, "a", "t").textContent = i === 0 ? String(value) : ""; });
        return true;
    }

    function setShapePara(doc, name, idx, paraIdx, text, numbersOnly) {
        var sh = shapes(doc, name)[idx];
        if (!sh) return;
        var ps = paras(sh).filter(function (p) { return paraText(p).trim() !== "" || kids(p, "a", "r").length; });
        var p = ps[paraIdx];
        if (!p) return;
        if (numbersOnly) { if (!setNumberRuns(p, text)) setParaText(p, text); }
        else setParaText(p, text);
    }

    /* ใส่ข้อความหลายบรรทัดลงเซลล์ตาราง (1 บรรทัด = 1 ย่อหน้า) */
    function setCellText(tc, text) {
        var body = first(tc, "a", "txBody");
        var ps = kids(body, "a", "p");
        var proto = ps[0];
        ps.slice(1).forEach(function (p) { body.removeChild(p); });
        var lines = String(text == null ? "" : text).split("\n");
        setParaText(proto, lines[0]);
        var prev = proto;
        lines.slice(1).forEach(function (line) {
            var p = proto.cloneNode(true);
            setParaText(p, line);
            body.insertBefore(p, prev.nextSibling);
            prev = p;
        });
    }

    function cloneRPr(rPr, doc, tag) {
        var el = make(doc, "a", tag || "rPr");
        Array.prototype.forEach.call(rPr.attributes, function (at) { if (at.name !== "err") el.setAttribute(at.name, at.value); });
        for (var n = rPr.firstChild; n; n = n.nextSibling) el.appendChild(n.cloneNode(true));
        return el;
    }

    function setFill(rPr, hex) {
        var doc = rPr.ownerDocument;
        var sf = kids(rPr, "a", "solidFill")[0];
        if (!sf) {
            sf = make(doc, "a", "solidFill");
            rPr.insertBefore(sf, rPr.firstChild);
        }
        while (sf.firstChild) sf.removeChild(sf.firstChild);
        var c = make(doc, "a", "srgbClr");
        c.setAttribute("val", hex.replace("#", "").toUpperCase());
        sf.appendChild(c);
    }

    /* สาเหตุแบบมีรูปแบบ (ตัวหนา / ขีดเส้นใต้ / สีแดง) เหมือนต้นฉบับ */
    function setCellRich(tc, text, red) {
        var doc = tc.ownerDocument;
        var body = first(tc, "a", "txBody");
        var ps = kids(body, "a", "p");
        var pPr = kids(ps[0], "a", "pPr")[0];
        var baseR = all(tc, "a", "rPr").filter(function (r) {
            var l = first(r, "a", "latin");
            return l && l.getAttribute("typeface") === "Prompt" && r.getAttribute("b") !== "1";
        })[0] || all(tc, "a", "rPr")[0];
        ps.forEach(function (p) { body.removeChild(p); });

        LOSData.richCause(text).forEach(function (segs) {
            var p = make(doc, "a", "p");
            if (pPr) p.appendChild(pPr.cloneNode(true));
            segs.forEach(function (s) {
                if (!s.text) return;
                var r = make(doc, "a", "r");
                var rPr = cloneRPr(baseR, doc);
                rPr.setAttribute("b", s.b ? "1" : "0");
                rPr.setAttribute("u", s.u ? "sng" : "none");
                setFill(rPr, s.red ? red : "262626");
                r.appendChild(rPr);
                var t = make(doc, "a", "t");
                t.textContent = s.text;
                r.appendChild(t);
                p.appendChild(r);
            });
            p.appendChild(cloneRPr(baseR, doc, "endParaRPr"));
            body.appendChild(p);
        });
    }

    function cells(tr) { return kids(tr, "a", "tc"); }

    /* ---------------- ตัวจัดการไฟล์ pptx ---------------- */

    function Deck(zip) {
        this.zip = zip;
        this.docs = {};
    }

    Deck.prototype.doc = async function (path) {
        if (!this.docs[path]) {
            var f = this.zip.file(path);
            if (!f) throw new Error("ไม่พบ " + path + " ในแม่แบบ");
            this.docs[path] = parse(await f.async("string"));
        }
        return this.docs[path];
    };

    Deck.prototype.flush = function () {
        var self = this;
        Object.keys(this.docs).forEach(function (p) { self.zip.file(p, serialize(self.docs[p])); });
    };

    Deck.prototype.init = async function () {
        this.pres = await this.doc("ppt/presentation.xml");
        this.presRels = await this.doc("ppt/_rels/presentation.xml.rels");
        this.types = await this.doc("[Content_Types].xml");
        var self = this;
        var relMap = {};
        all(this.presRels, "rel", "Relationship").forEach(function (r) { relMap[r.getAttribute("Id")] = r.getAttribute("Target"); });
        // ลำดับสไลด์ปัจจุบัน: [{n: เลขไฟล์เดิม, path}]
        this.order = all(this.pres, "p", "sldId").map(function (s) {
            var target = relMap[s.getAttributeNS(NS.r, "id")];
            return { el: s, path: "ppt/" + target, n: Number((target.match(/slide(\d+)\.xml/) || [])[1]) };
        });
        this.nextFile = Math.max.apply(null, this.order.map(function (o) { return o.n; })) + 1;
        self.nextId = Math.max.apply(null, all(this.pres, "p", "sldId").map(function (s) { return Number(s.getAttribute("id")); })) + 1;
    };

    Deck.prototype.slidePath = function (n) { return "ppt/slides/slide" + n + ".xml"; };

    Deck.prototype.find = function (n) {
        return this.order.filter(function (o) { return o.n === n; })[0] || null;
    };

    Deck.prototype.remove = function (n) {
        var o = this.find(n);
        if (!o) return;
        var rid = o.el.getAttributeNS(NS.r, "id");
        o.el.parentNode.removeChild(o.el);
        all(this.presRels, "rel", "Relationship").forEach(function (r) { if (r.getAttribute("Id") === rid) r.parentNode.removeChild(r); });
        var part = "/ppt/slides/slide" + n + ".xml";
        all(this.types, "ct", "Override").forEach(function (ov) { if (ov.getAttribute("PartName") === part) ov.parentNode.removeChild(ov); });
        this.zip.remove(this.slidePath(n));
        this.zip.remove("ppt/slides/_rels/slide" + n + ".xml.rels");
        delete this.docs[this.slidePath(n)];
        this.order = this.order.filter(function (x) { return x !== o; });
    };

    /* ทำสำเนาสไลด์ n ไว้ต่อท้าย "after" (เลขไฟล์) → คืนเลขไฟล์ใหม่ */
    Deck.prototype.clone = async function (n, after) {
        var newN = this.nextFile++;
        var xml = serialize(await this.doc(this.slidePath(n)));
        this.zip.file(this.slidePath(newN), xml);
        var rels = await this.zip.file("ppt/slides/_rels/slide" + n + ".xml.rels").async("string");
        rels = rels.replace(/<Relationship [^>]*notesSlide[^>]*\/>/g, "");
        this.zip.file("ppt/slides/_rels/slide" + newN + ".xml.rels", rels);

        var ov = make(this.types, "ct", "Override");
        ov.setAttribute("PartName", "/ppt/slides/slide" + newN + ".xml");
        ov.setAttribute("ContentType", SLIDE_CT);
        this.types.documentElement.appendChild(ov);

        var ids = all(this.presRels, "rel", "Relationship").map(function (r) { return Number(r.getAttribute("Id").replace(/\D/g, "")) || 0; });
        var rid = "rId" + (Math.max.apply(null, ids) + 1);
        var rel = make(this.presRels, "rel", "Relationship");
        rel.setAttribute("Id", rid);
        rel.setAttribute("Type", "http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide");
        rel.setAttribute("Target", "slides/slide" + newN + ".xml");
        this.presRels.documentElement.appendChild(rel);

        var ref = this.find(after);
        var sid = make(this.pres, "p", "sldId");
        sid.setAttribute("id", String(this.nextId++));
        sid.setAttributeNS(NS.r, "r:id", rid);
        ref.el.parentNode.insertBefore(sid, ref.el.nextSibling);
        var o = { el: sid, path: this.slidePath(newN), n: newN };
        this.order.splice(this.order.indexOf(ref) + 1, 0, o);
        return newN;
    };

    /* เลขหน้า: ทุกสไลด์ยกเว้นหน้าปก ใส่ช่องเลขหน้า (ถ้าไม่มี) และเขียนเลขตามลำดับจริง */
    Deck.prototype.numberSlides = async function () {
        for (var k = 1; k < this.order.length; k++) {
            var doc = await this.doc(this.order[k].path);
            var sp = all(doc, "p", "ph").filter(function (ph) { return ph.getAttribute("type") === "sldNum"; }).map(function (ph) {
                var e = ph; while (e && e.localName !== "sp") e = e.parentNode; return e;
            })[0];
            if (!sp) {
                var tree = first(doc, "p", "spTree");
                var ids = all(doc, "p", "cNvPr").map(function (c) { return Number(c.getAttribute("id")) || 0; });
                var frag = new DOMParser().parseFromString(
                    '<p:sp xmlns:p="' + NS.p + '" xmlns:a="' + NS.a + '"><p:nvSpPr><p:cNvPr id="' + (Math.max.apply(null, ids.concat([1])) + 1) + '" name="Slide Number"/>' +
                    '<p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldNum" sz="quarter" idx="12"/></p:nvPr></p:nvSpPr>' +
                    '<p:spPr><a:xfrm><a:off x="9349044" y="6492875"/><a:ext cx="2743200" cy="365125"/></a:xfrm></p:spPr>' +
                    '<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:pPr algn="r"/><a:fld id="{BE3F91F0-07D3-4F9B-B93B-318943AAF8DD}" type="slidenum"><a:rPr lang="th-TH"/><a:t>0</a:t></a:fld></a:p></p:txBody></p:sp>',
                    "application/xml").documentElement;
                sp = doc.importNode(frag, true);
                var ext = kids(tree, "p", "extLst")[0] || null;
                tree.insertBefore(sp, ext);
            }
            var t = all(sp, "a", "fld").map(function (f) { return first(f, "a", "t"); })[0];
            if (t) t.textContent = String(k + 1);
        }
    };

    Deck.prototype.chartPath = async function (slideN) {
        var rels = await this.zip.file("ppt/slides/_rels/slide" + slideN + ".xml.rels").async("string");
        var m = rels.match(/Target="\.\.\/charts\/(chart\d+\.xml)"/);
        return m ? "ppt/charts/" + m[1] : null;
    };

    /* ---------------- กราฟ ----------------
       spec.series[i] = { name?, cats?, vals }  (ตามลำดับ c:ser ในไฟล์)
       spec.max / spec.min  = แกน Y
       spec.colors[i] = สี (เฉพาะที่ผู้ใช้ปรับเอง) */
    Deck.prototype.chart = async function (slideN, spec) {
        var path = await this.chartPath(slideN);
        if (!path) return;
        var doc = await this.doc(path);
        var sers = all(doc, "c", "ser");
        var cols = "BCDEFGHIJ";
        var header = [""];
        var table = [];
        var n = 0;

        sers.forEach(function (ser, i) {
            // ถ้ากำหนด match ให้จับคู่ซีรีส์ตามชื่อในแม่แบบ (บางกราฟไม่มีซีรีส์ Peak Hours)
            var si = i;
            if (spec.series.some(function (x) { return x.match; })) {
                var nm = paraLikeText(ser);
                si = -1;
                spec.series.forEach(function (x, k) { if (si === -1 && x.match && x.match.test(nm)) si = k; });
            }
            var s = spec.series[si];
            if (!s) return;
            var col = cols[i];
            n = Math.max(n, s.vals.length);
            header[i + 1] = s.name || paraLikeText(ser);

            // ชื่อซีรีส์
            var tx = kids(ser, "c", "tx")[0];
            if (tx) {
                var sref = first(tx, "c", "strRef");
                if (sref) {
                    first(sref, "c", "f").textContent = "Sheet1!$" + col + "$1";
                    if (s.name) { var v = first(sref, "c", "v"); if (v) v.textContent = s.name; }
                } else if (s.name) {
                    var tv = kids(tx, "c", "v")[0];
                    if (tv) tv.textContent = s.name;
                }
            }

            // หมวด (แกน X)
            var cat = kids(ser, "c", "cat")[0];
            if (cat && s.cats) {
                var ref = kids(cat, "c", "numRef")[0] || kids(cat, "c", "strRef")[0];
                var lit = kids(cat, "c", "numLit")[0];
                if (ref) {
                    first(ref, "c", "f").textContent = "Sheet1!$A$2:$A$" + (s.cats.length + 1);
                    var cache = first(ref, "c", "numCache") || first(ref, "c", "strCache");
                    fillCache(cache, s.cats, false);
                    s.cats.forEach(function (c, k) { table[k] = table[k] || []; table[k][0] = c; });
                } else if (lit) {
                    // แม่แบบใส่หมวดของแถบ Peak เป็นเลข 0 → เปลี่ยนเป็นชื่อช่วงเวลาจริง (บางโปรแกรมใช้หมวดของซีรีส์แรกเป็นแกน X)
                    var sl = make(doc, "c", "strLit");
                    cat.replaceChild(sl, lit);
                    fillCache(sl, s.cats, false);
                }
            }

            // ค่า
            var val = kids(ser, "c", "val")[0];
            if (val) {
                var nref = first(val, "c", "numRef");
                if (nref) {
                    first(nref, "c", "f").textContent = "Sheet1!$" + col + "$2:$" + col + "$" + (s.vals.length + 1);
                    fillCache(first(nref, "c", "numCache"), s.vals, true);
                } else {
                    var nl = first(val, "c", "numLit");
                    if (nl) fillCache(nl, s.vals, true);
                }
                s.vals.forEach(function (v, k) { table[k] = table[k] || []; table[k][i + 1] = v; });
            }

            if (spec.colors && spec.colors[si]) colorSeries(ser, spec.colors[si]);
            if (s.labels) setPointLabels(ser, s.labels, s.vals.length, spec.labelFmt, spec.keepLabelLayout, s.labelPos);
        });

        // แกน Y
        var valAx = first(doc, "c", "valAx");
        if (valAx && (spec.max != null || spec.min != null)) {
            var sc = first(valAx, "c", "scaling");
            [["max", spec.max], ["min", spec.min]].forEach(function (mm) {
                if (mm[1] == null) return;
                var el = kids(sc, "c", mm[0])[0];
                if (!el) { el = make(doc, "c", mm[0]); sc.appendChild(el); }
                el.setAttribute("val", String(mm[1]));
            });
            // c:max ต้องมาก่อน c:min ตาม schema
            var mx = kids(sc, "c", "max")[0], mn = kids(sc, "c", "min")[0];
            if (mx && mn && mx.compareDocumentPosition(mn) & Node.DOCUMENT_POSITION_PRECEDING) sc.insertBefore(mx, mn);
        }

        // รูปแบบตัวเลขแกน Y และระยะห่างเส้นกริด
        if (valAx && spec.numFmt) {
            var nf = kids(valAx, "c", "numFmt")[0];
            if (!nf) { nf = make(doc, "c", "numFmt"); valAx.insertBefore(nf, kids(valAx, "c", "majorTickMark")[0] || null); }
            nf.setAttribute("formatCode", spec.numFmt);
            nf.setAttribute("sourceLinked", "0");
        }
        if (valAx && spec.majorUnit) {
            var mu = kids(valAx, "c", "majorUnit")[0];
            if (!mu) {
                mu = make(doc, "c", "majorUnit");
                var after = kids(valAx, "c", "crossBetween")[0];
                valAx.insertBefore(mu, after ? after.nextSibling : null);
            }
            mu.setAttribute("val", String(spec.majorUnit));
        }

        // Excel ที่ฝังในกราฟ (กด "แก้ไขข้อมูล" ใน PowerPoint แล้วตรงกับกราฟ)
        var relPath = path.replace("charts/", "charts/_rels/") + ".rels";
        var relXml = await this.zip.file(relPath).async("string");
        var em = relXml.match(/Target="\.\.\/embeddings\/([^"]+\.xlsx)"/);
        if (em && typeof XLSX !== "undefined") {
            var aoa = [header.map(function (h) { return h == null ? "" : h; })];
            for (var k = 0; k < n; k++) aoa.push((table[k] || []).map(function (v) { return v == null ? null : v; }));
            var wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Sheet1");
            this.zip.file("ppt/embeddings/" + em[1], XLSX.write(wb, { type: "array", bookType: "xlsx" }));
        }
    };

    /* ป้ายตัวเลขเฉพาะจุดที่ต้องการ (idxs) · จุดอื่นซ่อน · fmt = รูปแบบตัวเลข เช่น "0.00%" */
    function setPointLabels(ser, idxs, n, fmt, keepLayout, posFn) {
        var dl = kids(ser, "c", "dLbls")[0];
        if (!dl) return;
        var doc = ser.ownerDocument;
        var old = kids(dl, "c", "dLbl");
        var shown = old.filter(function (d) { return !kids(d, "c", "delete").length; })[0];
        var posEl = (shown && kids(shown, "c", "dLblPos")[0]) || kids(dl, "c", "dLblPos")[0];
        var pos = posEl ? posEl.getAttribute("val") : null;
        old.forEach(function (d) { dl.removeChild(d); });
        if (fmt) {
            var nf = kids(dl, "c", "numFmt")[0];
            if (!nf) {
                nf = make(doc, "c", "numFmt");
                dl.insertBefore(nf, kids(dl, "c", "spPr")[0] || kids(dl, "c", "txPr")[0] || kids(dl, "c", "dLblPos")[0] || kids(dl, "c", "showLegendKey")[0] || null);
            }
            nf.setAttribute("formatCode", fmt);
            nf.setAttribute("sourceLinked", "0");
        }
        var anchor = dl.firstChild;
        var el = function (name, val) { var e = make(doc, "c", name); e.setAttribute("val", String(val)); return e; };
        for (var i = 0; i < n; i++) {
            var d = make(doc, "c", "dLbl");
            d.appendChild(el("idx", i));
            if (idxs.indexOf(i) === -1) d.appendChild(el("delete", 1));
            else {
                var lay = keepLayout && shown && kids(shown, "c", "layout")[0];
                if (lay) d.appendChild(lay.cloneNode(true));
                if (fmt) { var f = el("numFmt", 0); f.removeAttribute("val"); f.setAttribute("formatCode", fmt); f.setAttribute("sourceLinked", "0"); d.appendChild(f); }
                // พื้นหลังป้าย = สีเดียวกับเส้น/แท่ง · ตัวอักษรขาวหนา
                var fill = seriesFill(ser);
                if (fill) {
                    var sp = make(doc, "c", "spPr");
                    sp.appendChild(fill);
                    var ln = make(doc, "a", "ln");
                    ln.appendChild(make(doc, "a", "noFill"));
                    sp.appendChild(ln);
                    d.appendChild(sp);
                    d.appendChild(doc.importNode(new DOMParser().parseFromString(
                        '<c:txPr xmlns:c="' + NS.c + '" xmlns:a="' + NS.a + '"><a:bodyPr wrap="none" lIns="38100" tIns="19050" rIns="38100" bIns="19050" anchor="ctr"><a:spAutoFit/></a:bodyPr><a:lstStyle/>' +
                        '<a:p><a:pPr><a:defRPr sz="1100" b="1"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="th-TH"/></a:p></c:txPr>',
                        "application/xml").documentElement, true));
                }
                var p = posFn ? posFn(i) : pos;
                if (p) d.appendChild(el("dLblPos", p));
                [["showLegendKey", 0], ["showVal", 1], ["showCatName", 0], ["showSerName", 0], ["showPercent", 0], ["showBubbleSize", 0]].forEach(function (x) { d.appendChild(el(x[0], x[1])); });
            }
            dl.insertBefore(d, anchor);
        }
    }

    // สีของซีรีส์ (แท่ง = พื้น · เส้น = สีเส้น) คืน a:solidFill ชุดใหม่
    function seriesFill(ser) {
        var sp = kids(ser, "c", "spPr")[0];
        if (!sp) return null;
        var f = kids(sp, "a", "solidFill")[0];
        if (!f) { var ln = kids(sp, "a", "ln")[0]; f = ln && kids(ln, "a", "solidFill")[0]; }
        return f ? f.cloneNode(true) : null;
    }

    // จุดค่าสูงสุดของแต่ละกลุ่มช่วงเวลา
    function maxIdx(vals, groups) {
        return groups.map(function (g) {
            var best = -1;
            g.forEach(function (i) { if (vals[i] != null && (best < 0 || vals[i] > vals[best])) best = i; });
            return best;
        }).filter(function (i) { return i >= 0; });
    }

    // กลุ่มช่วง Peak ที่ติดกัน (ไม่มี = ทั้งวัน)
    function peakGroups(rows) {
        var groups = [], cur = null;
        rows.forEach(function (r, i) { if (r.Peak) { if (!cur) { cur = []; groups.push(cur); } cur.push(i); } else cur = null; });
        return groups.length ? groups : [rows.map(function (r, i) { return i; })];
    }

    function paraLikeText(ser) {
        var v = first(ser, "c", "v");
        return v ? v.textContent : "";
    }

    function fillCache(cache, values, numeric) {
        var doc = cache.ownerDocument;
        all(cache, "c", "pt").forEach(function (pt) { pt.parentNode.removeChild(pt); });
        var pc = kids(cache, "c", "ptCount")[0];
        if (!pc) { pc = make(doc, "c", "ptCount"); cache.appendChild(pc); }
        pc.setAttribute("val", String(values.length));
        var ext = kids(cache, "c", "extLst")[0] || null;
        values.forEach(function (v, i) {
            if (v == null || v === "") return;
            var pt = make(doc, "c", "pt");
            pt.setAttribute("idx", String(i));
            if (numeric && typeof v === "number" && Math.round(v) !== v && cache.localName !== "numLit") pt.setAttribute("formatCode", "0.00");
            var ve = make(doc, "c", "v");
            ve.textContent = String(v);
            pt.appendChild(ve);
            cache.insertBefore(pt, ext);
        });
    }

    function colorSeries(ser, hex) {
        var doc = ser.ownerDocument;
        var hexv = hex.replace("#", "").toUpperCase();
        var targets = kids(ser, "c", "spPr");
        var mk = kids(ser, "c", "marker")[0];
        if (mk) targets = targets.concat(kids(mk, "c", "spPr"));
        targets.forEach(function (sp) {
            all(sp, "a", "solidFill").forEach(function (sf) {
                while (sf.firstChild) sf.removeChild(sf.firstChild);
                var c = make(doc, "a", "srgbClr");
                c.setAttribute("val", hexv);
                sf.appendChild(c);
            });
        });
    }

    /* ---------------- ตัวเลข / วันที่ ---------------- */

    var M = function () { return LOSData.Month; };

    function pctText(v) {
        if (v == null || isNaN(v)) return "-";
        return String(Math.round(v * 100) / 100) + "%";
    }
    function intText(v) { return v == null || isNaN(v) ? "-" : Math.round(v).toLocaleString("en-US"); }
    function lineName(l) { return l === "North" ? "สายเหนือ" : l === "West" ? "สายตะวันตก" : (l || "-"); }
    function round(v, d) { var f = Math.pow(10, d); return v == null ? null : Math.round(v * f) / f; }

    /* ---------------- ประมาณความสูงแถวของตารางสาเหตุ ---------------- */

    var LINE_EMU = 197000;
    var CHARS_PER_LINE = 58;

    function causeLines(r) {
        var lines = String(r.Cause || "").split("\n").reduce(function (a, l) {
            return a + Math.max(1, Math.ceil(l.length / CHARS_PER_LINE));
        }, 0);
        return Math.max(3, lines);
    }

    function paginate(rows, capFirst, capLast) {
        // แบ่งหน้าตามจำนวนบรรทัด: หน้าสุดท้ายมีแถวรวม จึงจุได้น้อยกว่า
        var pages = [];
        var cur = [], used = 0;
        rows.forEach(function (r) {
            var l = causeLines(r);
            if (cur.length && used + l > capFirst) { pages.push(cur); cur = []; used = 0; }
            cur.push(r);
            used += l;
        });
        if (cur.length || !pages.length) pages.push(cur);
        var last = pages[pages.length - 1];
        var lastLines = last.reduce(function (a, r) { return a + causeLines(r); }, 0);
        if (last.length > 1 && lastLines > capLast) pages.push([last.pop()]);
        return pages;
    }

    /* ---------------- สร้างรายงาน ---------------- */

    async function loadTemplate() {
        if (!templateCache) {
            var res = await fetch(TEMPLATE);
            if (!res.ok) throw new Error("โหลดแม่แบบ " + TEMPLATE + " ไม่สำเร็จ (" + res.status + ")");
            templateCache = await res.arrayBuffer();
        }
        return templateCache;
    }

    function shapeXfrm(doc, name) {
        var sh = shapes(doc, name)[0];
        if (!sh) return null;
        return { off: first(sh, "a", "off"), ext: first(sh, "a", "ext") };
    }

    function tableOf(doc) { return first(doc, "a", "tbl"); }

    async function build(opt) {
        if (typeof JSZip === "undefined") throw new Error("ไม่พบไลบรารี JSZip");
        var Mo = M();
        var month = opt.month;
        var model = opt.model;
        var statById = {};
        opt.stats.forEach(function (s) { statById[s.id] = s; });
        var s = statById[month] || {};
        var colors = opt.colors || {};
        var hot = (colors.hot || "#A70D0D");

        var zip = await JSZip.loadAsync(await loadTemplate());
        var deck = new Deck(zip);
        await deck.init();

        var abbrM = Mo.abbr(month);               // "พ.ย. 69"
        var last = Mo.lastDay(month);
        var rangeMonth = "ตั้งแต่วันที่ 1 - " + last + " " + abbrM;
        var ids = opt.stats.map(function (x) { return x.id; }).filter(function (id) { return id <= month; });
        var months13 = ids.slice(-13);
        var range13 = "ตั้งแต่วันที่ 1 " + Mo.abbr(months13[0]) + " ถึง " + Mo.lastDay(months13[months13.length - 1]) + " " + Mo.abbr(months13[months13.length - 1]);

        /* ---- สไลด์ 2 : KPI ---- */
        var d2 = await deck.doc(deck.slidePath(2));
        var metricKeys = ["onTime", "reliability", "availability"];
        var sides = ["north", "west", "total"];
        metricKeys.forEach(function (k, mi) {
            sides.forEach(function (side, si) {
                setShapePara(d2, "Value", mi * 3 + si, 1, pctText((s[k] || {})[side]));
            });
        });
        sides.forEach(function (side, si) {
            setShapePara(d2, "Cancel value", si, 0, intText((s.cancelled || {})[side]));
            setShapePara(d2, "Card value", si, 1, intText((s.distance || {})[side]));
            setShapePara(d2, "Card value", 3 + si, 1, intText((s.trips || {})[side]));
        });
        all(d2, "p", "cNvPr").forEach(function (c) {
            if (!/^Title/.test(c.getAttribute("name"))) return;
            var ps = paras(c.parentNode.parentNode);
            if (ps[1]) setParaText(ps[1], "เดือน" + Mo.full(month) + " (" + last + " " + abbrM + ")");
        });

        /* ---- สไลด์ 3-6 : แผนการเดินรถ ---- */
        var planSlides = [["North", 3, 4], ["West", 5, 6]];
        for (var pi = 0; pi < planSlides.length; pi++) {
            var line = planSlides[pi][0];
            var pf = LOSData.planFor(model, line, month);
            if (!pf.plan) continue;
            var pl = pf.plan;
            var d3 = await deck.doc(deck.slidePath(planSlides[pi][1]));
            setShapePara(d3, "Card Time", 0, 1, pl.TravelMin, true);
            var tr = shapes(d3, "Card Trains")[0];
            if (tr) {
                var tps = paras(tr).filter(function (p) { return paraText(p).trim(); });
                tps.forEach(function (p) {
                    var t = paraText(p);
                    if (/ขบวน/.test(t) && /\d/.test(t) && !/^\s*\(/.test(t)) setNumberRuns(p, pl.Trains);
                    else if (/^\s*\(/.test(t) && pl.TrainsNote) setParaText(p, pl.TrainsNote);
                });
            }

            var d4 = await deck.doc(deck.slidePath(planSlides[pi][2]));
            var hours = shapes(d4, "Card Hours")[0];
            if (hours && pl.ServiceHours) {
                var hp = paras(hours).filter(function (p) { return paraText(p).trim(); })[1];
                if (hp) { var r0 = kids(hp, "a", "r")[0]; if (r0) first(r0, "a", "t").textContent = pl.ServiceHours + " "; }
            }
            setShapePara(d4, "Card Trips", 0, 1, pl.TripsPerDay, true);

            if (pf.headway.length) {
                var tbl = tableOf(d4);
                var trs = kids(tbl, "a", "tr");
                var headH = Number(trs[0].getAttribute("h"));
                var frameH = Number(shapeXfrm(d4, "Table Round Frame").ext.getAttribute("cy"));
                var minHw = Math.min.apply(null, pf.headway.map(function (h) { return h.HeadwayMin || 999; }));
                var protoN = trs[1], protoHot = trs[1];
                trs.slice(1).forEach(function (t) { if (paraText(cells(t)[1]).trim() === "10") protoHot = t; else protoN = t; });
                trs.slice(1).forEach(function (t) { tbl.removeChild(t); });
                var rowH = Math.floor((frameH - headH) / pf.headway.length);
                pf.headway.forEach(function (h) {
                    var row = (h.HeadwayMin === minHw && pf.headway.length > 1 ? protoHot : protoN).cloneNode(true);
                    row.setAttribute("h", String(rowH));
                    setCellText(cells(row)[0], h.Period);
                    setCellText(cells(row)[1], String(h.HeadwayMin == null ? "-" : h.HeadwayMin));
                    tbl.appendChild(row);
                });
            }
        }

        /* ---- สไลด์ 8-10, 12 : กราฟ 13 เดือน ---- */
        var serial = months13.map(function (id) { return Mo.serial(id); });
        var get = function (k, side) { return months13.map(function (id) { var x = statById[id]; return x && x[k] ? round(x[k][side], 4) : null; }); };
        var contract = months13.map(function () { return 95; });
        var lowest = function (arrs) {
            var v = [];
            arrs.forEach(function (a) { a.forEach(function (x) { if (x != null) v.push(x); }); });
            var lo = v.length ? Math.min.apply(null, v) : 60;
            return lo < 60 ? Math.floor(lo / 10) * 10 : 60;
        };
        var trendSlides = [[8, "onTime"], [9, "reliability"], [10, "availability"]];
        for (var ti = 0; ti < trendSlides.length; ti++) {
            var nN = get(trendSlides[ti][1], "north"), nW = get(trendSlides[ti][1], "west");
            await deck.chart(trendSlides[ti][0], {
                series: [{ cats: serial, vals: nN }, { cats: serial, vals: nW }, { cats: serial, vals: contract }],
                min: lowest([nN, nW]), max: 100,
                colors: [colors.north, colors.west, colors.contract]
            });
        }
        var tP = get("onTime", "total"), tR = get("reliability", "total"), tA = get("availability", "total");
        await deck.chart(12, {
            series: [{ cats: serial, vals: tP }, { cats: serial, vals: tR }, { cats: serial, vals: tA }, { cats: serial, vals: contract }],
            min: lowest([tP, tR, tA]), max: 100,
            colors: [colors.north, colors.west, colors.total, colors.contract]
        });
        for (var si2 = 0; si2 < 4; si2++) {
            var dd = await deck.doc(deck.slidePath([8, 9, 10, 12][si2]));
            var tsh = shapes(dd, "Title 1")[0];
            var tp = tsh && paras(tsh).filter(function (p) { return paraText(p).trim(); });
            if (tp && tp[tp.length - 1]) setParaText(tp[tp.length - 1], range13);
        }

        /* ---- สไลด์ 14 : การเปลี่ยนตารางเดินรถ ---- */
        var chg = LOSData.forMonth(model.changes, month);
        var d14 = await deck.doc(deck.slidePath(14));
        setTitleRange(d14, rangeMonth);
        (function () {
            var tbl = tableOf(d14);
            var trs = kids(tbl, "a", "tr");
            // หัวตาราง (แก้ชื่อได้บนเว็บ)
            setCellText(cells(trs[0])[0], LOSData.headerLabel(model, "chg", "Corner"));
            setCellText(cells(trs[0])[1], LOSData.headerLabel(model, "chg", "Top"));
            setCellText(cells(trs[1])[0], LOSData.headerLabel(model, "chg", "Date"));
            setCellText(cells(trs[1])[1], LOSData.headerLabel(model, "chg", "Plan"));
            setCellText(cells(trs[1])[2], LOSData.headerLabel(model, "chg", "Cause"));
            var proto = trs[2];
            var total = trs[trs.length - 1];
            trs.slice(2, trs.length - 1).forEach(function (t) { tbl.removeChild(t); });
            var avail = trs.slice(2, trs.length - 1).reduce(function (a, t) { return a + Number(t.getAttribute("h")); }, 0);
            var list = chg.length ? chg : [{ Date: "-", Plan: "ไม่มีการเปลี่ยนตารางเดินรถหรือแผนเดินรถ", Cause: "-" }];
            var h = Math.max(380000, Math.floor(avail / list.length));
            list.forEach(function (r) {
                var row = proto.cloneNode(true);
                row.setAttribute("h", String(h));
                setCellText(cells(row)[0], r.Date);
                setCellText(cells(row)[1], r.Plan);
                setCellText(cells(row)[2], r.Cause);
                tbl.insertBefore(row, total);
            });
            setCellText(cells(total)[1], chg.length + " ครั้ง");
            fitTable(d14, tbl);
        })();

        /* ---- สไลด์ 16-17 : สาเหตุความล่าช้า / ยกเลิก ---- */
        var inc = LOSData.forMonth(model.incidents, month);
        var capCont = Math.floor((4815840 - 564174 - 260388) / LINE_EMU);
        var capLast = Math.floor((4711700 - 665554 - 448985) / LINE_EMU);
        var pages = paginate(inc, capCont, capLast);
        // หน้าต่อ (มี "(ต่อ)") ใช้แม่แบบสไลด์ 16 · หน้าสุดท้าย (มีแถวรวม) ใช้สไลด์ 17
        var pageSlides = [];
        var after = 16;
        for (var pg = 0; pg < pages.length - 1; pg++) {
            var nn = pg === 0 ? 16 : await deck.clone(16, after);
            pageSlides.push(nn);
            after = nn;
        }
        if (pages.length === 1) deck.remove(16);
        else if (after !== 16) {
            // ย้ายสไลด์ 17 ให้อยู่หลังหน้าต่อสุดท้าย
            var s17 = deck.find(17), ref = deck.find(after);
            ref.el.parentNode.insertBefore(s17.el, ref.el.nextSibling);
        }
        pageSlides.push(17);

        for (var pj = 0; pj < pages.length; pj++) {
            var dIn = await deck.doc(deck.slidePath(pageSlides[pj]));
            setTitleRange(dIn, rangeMonth);
            fillIncidentTable(dIn, pages[pj], pj === pages.length - 1, inc, model, hot);
        }

        /* ---- สไลด์ 18-27 : Line Load / Load Factor ---- */
        var llOk = {};
        for (var li = 0; li < 2; li++) {
            var ln = ["North", "West"][li];
            var slideN = [20, 21][li];
            var rows = LOSData.forMonth(model.lineLoad, month).filter(function (r) { return r.Line === ln; })
                .sort(function (a, b) { return (a.Order || 0) - (b.Order || 0); });
            var info = LOSData.forMonth(model.lineLoadInfo, month).filter(function (r) { return r.Line === ln; })[0] || {};
            // แม่แบบเป็นกราฟช่วงเวลาเร่งด่วน · รายงานรูปแบบเก่า (ผู้โดยสารสะสมทั้งเดือน) ไม่ใส่สไลด์นี้
            if (!rows.some(function (r) { return r.Down != null || r.Up != null; }) || String(info.Basis || "").toLowerCase() === "month") { deck.remove(slideN); continue; }
            llOk[ln] = true;
            var cats = rows.map(function (r) { return r.Label || ""; });
            await deck.chart(slideN, {
                series: [
                    { name: "Down (" + (info.DownTime || "") + " น.)", cats: cats, vals: rows.map(function (r) { return r.Down; }), labels: maxIdx(rows.map(function (r) { return r.Down; }), [rows.map(function (r, k) { return k; })]) },
                    { name: "Up (" + (info.UpTime || "") + " น.)", cats: cats, vals: rows.map(function (r) { return r.Up; }), labels: maxIdx(rows.map(function (r) { return r.Up; }), [rows.map(function (r, k) { return k; })]) }
                ],
                colors: [colors.total, colors.north],
                keepLabelLayout: true,
                labelFmt: "#,##0"
            });
            var dl = await deck.doc(deck.slidePath(slideN));
            var mx = 0;
            rows.forEach(function (r) { mx = Math.max(mx, r.Down || 0, r.Up || 0); });
            if (info.MaxCapacity) setShapePara(dl, "Card Capacity", 0, 1, intText(info.MaxCapacity), true);
            setShapePara(dl, "Card Line Load", 0, 1, intText(mx), true);
            if (info.MaxCapacity) setShapePara(dl, "Card Line Load", 0, 2, (mx / info.MaxCapacity * 100).toFixed(2), true);
        }

        var lfOk = { Weekday: 0, Weekend: 0 };
        var lfSlides = [["North", "Weekday", 23], ["West", "Weekday", 24], ["North", "Weekend", 26], ["West", "Weekend", 27]];
        for (var fi = 0; fi < lfSlides.length; fi++) {
            var spec = lfSlides[fi];
            var lrows = LOSData.forMonth(model.loadFactor, month).filter(function (r) {
                return r.Line === spec[0] && String(r.DayType).toLowerCase() === spec[1].toLowerCase();
            });
            if (!lrows.length) { deck.remove(spec[2]); continue; }
            lfOk[spec[1]]++;
            var top = 0;
            lrows.forEach(function (r) { top = Math.max(top, r.Up || 0, r.Down || 0); });
            var axMax = Math.max(0.3, Math.ceil(top * 1.15 * 20) / 20);
            var periods = lrows.map(function (r) { return r.Period; });
            // ป้ายตัวเลข: ค่าสูงสุดของแต่ละช่วง Peak (วันหยุดไม่มีช่วง Peak = ค่าสูงสุดของวัน)
            var grp = peakGroups(lrows);
            var upV = lrows.map(function (r) { return r.Up; }), dnV = lrows.map(function (r) { return r.Down; });
            await deck.chart(spec[2], {
                series: [
                    { match: /peak/i, cats: periods, vals: lrows.map(function (r) { return r.Peak ? axMax : null; }) },
                    // ป้ายของเส้นที่อยู่สูงกว่า ณ จุดนั้นวางด้านบน อีกเส้นวางด้านล่าง → ไม่ทับกัน
                    { match: /\bup\b/i, cats: periods, vals: upV, labels: maxIdx(upV, grp), labelPos: (function (u, d) { return function (i) { return (u[i] || 0) >= (d[i] || 0) ? "t" : "b"; }; })(upV, dnV) },
                    { match: /\bdown\b/i, cats: periods, vals: dnV, labels: maxIdx(dnV, grp), labelPos: (function (u, d) { return function (i) { return (d[i] || 0) > (u[i] || 0) ? "t" : "b"; }; })(upV, dnV) }
                ],
                max: axMax,
                min: 0,
                majorUnit: 0.05,
                numFmt: "0%",
                labelFmt: "0.00%",
                colors: [null, colors.north, colors.total]
            });
        }
        if (!llOk.North && !llOk.West) deck.remove(19);
        if (!lfOk.Weekday) deck.remove(22);
        if (!lfOk.Weekend) deck.remove(25);
        if (!llOk.North && !llOk.West && !lfOk.Weekday && !lfOk.Weekend) deck.remove(18);

        /* ---- เลือกเฉพาะบางส่วน ---- */
        if (opt.kind === "incidents" || opt.kind === "changes") {
            var keep = opt.kind === "changes" ? [14] : pageSlides;
            deck.order.slice().forEach(function (o) { if (keep.indexOf(o.n) === -1) deck.remove(o.n); });
        }

        await deck.numberSlides();
        deck.flush();
        var count = all(deck.pres, "p", "sldId").length;
        var blob = await zip.generateAsync({
            type: "blob",
            compression: "DEFLATE",
            mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation"
        });
        var suffix = opt.kind === "incidents" ? "_incidents" : opt.kind === "changes" ? "_schedule-change" : "";
        var EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
        return { blob: blob, slides: count, name: "LOS_RL_" + EN[Number(month.slice(5)) - 1] + "_" + month.slice(0, 4) + "_10min" + suffix + ".pptx" };
    }

    function setTitleRange(doc, text) {
        var t = shapes(doc, "Title 1")[0];
        if (!t) return;
        var ps = paras(t).filter(function (p) { return paraText(p).trim(); });
        if (ps.length > 1) setParaText(ps[ps.length - 1], text);
    }

    /* ปรับกรอบมน / แถบรวม ให้สูงเท่าตาราง */
    function fitTable(doc, tbl) {
        var h = kids(tbl, "a", "tr").reduce(function (a, t) { return a + Number(t.getAttribute("h")); }, 0);
        var frame = shapeXfrm(doc, "Table Round Frame");
        if (!frame) return;
        var cur = Number(frame.ext.getAttribute("cy"));
        if (h <= cur) return;   // ตารางไม่เกินกรอบเดิม → คงขนาดต้นฉบับ
        var y0 = Number(frame.off.getAttribute("y"));
        ["Table Round Bg", "Table Round Frame"].forEach(function (n) {
            var x = shapeXfrm(doc, n);
            if (x) x.ext.setAttribute("cy", String(h));
        });
        var gf = tbl.parentNode.parentNode.parentNode;   // a:tbl → a:graphicData → a:graphic → p:graphicFrame
        var gx = first(gf, "p", "xfrm");
        if (gx) first(gx, "a", "ext").setAttribute("cy", String(h));
        var tot = shapeXfrm(doc, "Table Round Total");
        if (tot) {
            var lastRow = kids(tbl, "a", "tr").pop();
            tot.off.setAttribute("y", String(y0 + h - Number(lastRow.getAttribute("h"))));
        }
    }

    function fillIncidentTable(doc, rows, isLast, allRows, model, hot) {
        var tbl = tableOf(doc);
        var trs = kids(tbl, "a", "tr");
        var keys = ["Date", "Time", "Line", "FromStation", "FromSide", "To", "ToStation", "ToSide", "Cause", "Delayed", "Cancelled", "DelayMin"];
        cells(trs[0]).forEach(function (tc, i) { if (keys[i]) setCellText(tc, LOSData.headerLabel(model, "inc", keys[i])); });

        var proto = trs[1];
        var tail = trs[2];
        var avail = Number(proto.getAttribute("h"));
        tbl.removeChild(proto);
        var list = rows.length ? rows : [{ Date: "-", Time: "-", Line: "-", FromStation: "-", FromSide: "-", To: "-", ToStation: "-", ToSide: "-", Cause: "ไม่มีเหตุการณ์ล่าช้าหรือยกเลิกเที่ยววิ่ง", Delayed: 0, Cancelled: 0, DelayMin: 0 }];
        var totalLines = list.reduce(function (a, r) { return a + causeLines(r); }, 0);

        list.forEach(function (r) {
            var row = proto.cloneNode(true);
            var lines = causeLines(r);
            row.setAttribute("h", String(Math.max(Math.round(avail * lines / totalLines), lines * LINE_EMU)));
            var tcs = cells(row);
            keys.forEach(function (k, i) {
                if (k === "Cause") setCellRich(tcs[i], r.Cause, hot);
                else if (k === "Line") setCellText(tcs[i], lineName(r.Line));
                else if (k === "Delayed" || k === "Cancelled" || k === "DelayMin") setCellText(tcs[i], String(r[k] == null ? 0 : r[k]));
                else setCellText(tcs[i], r[k] == null || r[k] === "" ? "-" : r[k]);
            });
            tbl.insertBefore(row, tail);
        });

        if (isLast) {
            var sum = function (k) { return allRows.reduce(function (a, r) { return a + (Number(r[k]) || 0); }, 0); };
            var tc = cells(tail);
            setCellText(tc[9], String(sum("Delayed")));
            setCellText(tc[10], String(sum("Cancelled")));
            setCellText(tc[11], String(sum("DelayMin")));
        }
        fitTable(doc, tbl);
    }

    window.LOSPPT = { build: build };
})();
