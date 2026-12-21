/* =========================================================
   LOSRich – ช่องข้อความสาเหตุแบบจัดรูปแบบได้ (ใช้ร่วมกันหน้า LOS / หน้าจัดการข้อมูล)
   ลากคลุมข้อความ → แถบเครื่องมือ · คลิกขวา → เมนู : ตัวหนา / ขีดเส้นใต้ / ตัวเอียง / สี / ล้างรูปแบบ
   ช่องที่ใช้ได้: td.cause[contenteditable="true"] · เก็บเป็นแท็กสั้น ๆ (ดู LOSData.richCause)
   ========================================================= */
(function () {
    "use strict";
    var D = window.LOSData;
    var CELL_SEL = 'td.cause[contenteditable="true"], td.rich[contenteditable="true"]';
    function $(s) { return document.querySelector(s); }
    function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }


    function hotHex() {
        var host = document.querySelector("#incCard") || document.documentElement;
        var v = getComputedStyle(host).getPropertyValue("--c-hot").trim() || "#c8102e";
        return normHex(v) || "#C8102E";
    }
    function normHex(v) {
        v = String(v || "").trim();
        var m = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (m) { var h = m[1]; if (h.length === 3) h = h.replace(/./g, "$&$&"); return "#" + h.toUpperCase(); }
        m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (m) return "#" + [m[1], m[2], m[3]].map(function (x) { return ("0" + Number(x).toString(16)).slice(-2); }).join("").toUpperCase();
        return null;
    }

    // ข้อความ → HTML ที่แก้ได้ (บรรทัดละ div · สีแดงธีมใช้ font สีเดียวกับธีม)
    function causeEditHTML(text) {
        var hot = hotHex();
        return D.richCause(text).map(function (segs) {
            var inner = segs.map(function (s) {
                var h = esc(s.text);
                if (s.i) h = "<i>" + h + "</i>";
                if (s.u) h = "<u>" + h + "</u>";
                if (s.b) h = "<b>" + h + "</b>";
                if (s.color || s.red) h = '<font color="' + (s.color || hot) + '">' + h + "</font>";
                return h;
            }).join("");
            return "<div>" + (inner || "<br>") + "</div>";
        }).join("");
    }

    // HTML ในช่องที่แก้ → ข้อความมีแท็ก (ถ้ารูปแบบตรงกับแบบอัตโนมัติ เก็บเป็นข้อความธรรมดา)
    function causeFromCell(cell) {
        var hot = hotHex();
        var lines = [[]];
        var newLine = function () { lines.push([]); };
        var lineEmpty = function () { return !lines[lines.length - 1].length; };
        var walk = function (node, f, top) {
            if (node.nodeType === 3) {
                var t = node.nodeValue.replace(/\u00a0/g, " ").replace(/\n/g, " ");
                if (t) lines[lines.length - 1].push({ text: t, b: f.b, u: f.u, i: f.i, red: !!f.red, color: f.color || null });
                return;
            }
            if (node.nodeType !== 1) return;
            var tag = node.tagName;
            if (tag === "BR") { newLine(); return; }
            var block = tag === "DIV" || tag === "P" || tag === "LI";
            if (block && !top && !(lineEmpty() && lines.length === 1 && !lines[0].length)) { if (!lineEmpty()) newLine(); }
            var g = { b: f.b, u: f.u, i: f.i, red: f.red, color: f.color };
            var cs = node.style || {};
            if (tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(cs.fontWeight || "")) g.b = true;
            if (cs.fontWeight === "normal" || cs.fontWeight === "400") g.b = false;
            if (tag === "U" || /underline/.test(cs.textDecoration || cs.textDecorationLine || "")) g.u = true;
            if (tag === "I" || tag === "EM" || cs.fontStyle === "italic") g.i = true;
            var col = normHex(node.getAttribute && node.getAttribute("color")) || normHex(cs.color);
            if (col) { if (col === hot) { g.red = true; g.color = null; } else { g.color = col; g.red = false; } }
            Array.prototype.forEach.call(node.childNodes, function (c) { walk(c, g, false); });
            // div ที่มีแค่ <br> = บรรทัดว่าง ซึ่ง BR สร้างบรรทัดใหม่ให้แล้ว
            if (block && node.lastChild && node.lastChild.tagName === "BR") lines.pop();
            if (block && !top) newLine();
        };
        Array.prototype.forEach.call(cell.childNodes, function (c, k) {
            if (k && c.nodeType === 1 && /^(DIV|P)$/.test(c.tagName) && !lineEmpty()) newLine();
            walk(c, {}, true);
            if (c.nodeType === 1 && /^(DIV|P)$/.test(c.tagName)) newLine();
        });
        while (lines.length > 1 && !lines[lines.length - 1].length) lines.pop();
        // รวมท่อนติดกันที่รูปแบบเหมือนกัน
        lines = lines.map(function (segs) {
            var out = [];
            segs.forEach(function (s) {
                var p = out[out.length - 1];
                if (p && p.b === s.b && p.u === s.u && p.i === s.i && p.red === s.red && p.color === s.color) p.text += s.text;
                else out.push(Object.assign({}, s));
            });
            return out;
        });
        var plain = lines.map(function (segs) { return segs.map(function (s) { return s.text; }).join(""); }).join("\n");
        var tagged = D.segsToTagged(lines);
        if (tagged === plain) {
            // ไม่มีรูปแบบเลย: ถ้าข้อความนี้จะถูกจัดรูปแบบอัตโนมัติ ใส่แท็กว่างกันไว้
            return D.segsToTagged(D.richCause(plain)) === plain ? plain : "<b></b>" + plain;
        }
        return D.segsToTagged(D.richCause(plain)) === tagged ? plain : tagged;
    }

    var RT_COLORS = [["r", "แดง (ตามธีม)"], ["#262626", "ดำ"], ["#C00000", "แดงเข้ม"], ["#E36C09", "ส้ม"], ["#B8860B", "เหลืองทอง"], ["#1F9D55", "เขียว"], ["#1F4E9C", "น้ำเงิน"], ["#7030A0", "ม่วง"], ["#7F7F7F", "เทา"]];
    var rtCell = null;

    function rtSwatches() {
        return RT_COLORS.map(function (c) {
            var col = c[0] === "r" ? "var(--c-hot, #c8102e)" : c[0];
            return '<button type="button" class="rt-sw" data-rt-color="' + c[0] + '" title="' + c[1] + '" style="background:' + col + '"></button>';
        }).join("") + '<label class="rt-sw rt-pick" title="เลือกสีเอง"><input type="color" data-rt-pick value="#1f4e9c"></label>';
    }

    function rtEnsure() {
        if ($("#rtBar")) return;
        var bar = document.createElement("div");
        bar.id = "rtBar";
        bar.className = "rt-bar";
        bar.hidden = true;
        bar.innerHTML = '<button type="button" data-rt="bold" title="ตัวหนา (Ctrl+B)"><b>B</b></button>' +
            '<button type="button" data-rt="underline" title="ขีดเส้นใต้ (Ctrl+U)"><u>U</u></button>' +
            '<button type="button" data-rt="italic" title="ตัวเอียง (Ctrl+I)"><i>I</i></button><span class="rt-sep"></span>' +
            rtSwatches() + '<span class="rt-sep"></span><button type="button" data-rt="clear" title="ล้างรูปแบบ">⨯ ล้าง</button>';
        document.body.appendChild(bar);

        var menu = document.createElement("div");
        menu.id = "rtMenu";
        menu.className = "rt-menu";
        menu.hidden = true;
        menu.innerHTML = '<button type="button" data-rt="bold"><b>B</b><span>ตัวหนา</span><kbd>Ctrl+B</kbd></button>' +
            '<button type="button" data-rt="underline"><u>U</u><span>ขีดเส้นใต้</span><kbd>Ctrl+U</kbd></button>' +
            '<button type="button" data-rt="italic"><i>I</i><span>ตัวเอียง</span><kbd>Ctrl+I</kbd></button>' +
            '<div class="rt-lbl">สีตัวอักษร</div><div class="rt-row">' + rtSwatches() + "</div>" +
            '<button type="button" data-rt="clear"><b>⨯</b><span>ล้างรูปแบบ</span></button>';
        document.body.appendChild(menu);

        [bar, menu].forEach(function (el) {
            // กดปุ่มแล้วไม่ให้ช่วงที่เลือกหายไป
            el.addEventListener("mousedown", function (e) { if (!e.target.closest("input")) e.preventDefault(); });
            el.addEventListener("click", function (e) {
                var b = e.target.closest("[data-rt]"), c = e.target.closest("[data-rt-color]");
                if (b) rtApply(b.dataset.rt);
                else if (c) rtApply("color", c.dataset.rtColor);
                else return;
                if (el === menu) rtHide();
                else rtPlace();
            });
            el.addEventListener("input", function (e) {
                if (e.target.matches("[data-rt-pick]")) { rtRestore(); rtApply("color", e.target.value); }
            });
        });
    }

    var rtSaved = null;
    function rtRestore() {
        if (!rtSaved || !rtCell) return;
        var sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(rtSaved);
    }

    function rtApply(cmd, val) {
        if (!rtCell) return;
        rtRestore();
        rtCell.focus();
        document.execCommand("styleWithCSS", false, false);
        if (cmd === "color") document.execCommand("foreColor", false, val === "r" ? hotHex() : normHex(val) || val);
        else if (cmd === "clear") document.execCommand("removeFormat", false, null);
        else document.execCommand(cmd, false, null);
        var sel = getSelection();
        if (sel.rangeCount) rtSaved = sel.getRangeAt(0).cloneRange();
        rtCell.dispatchEvent(new Event("input", { bubbles: true }));
    }

    function rtSelCell() {
        var sel = getSelection();
        if (!sel.rangeCount || sel.isCollapsed) return null;
        var n = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentNode);
        var cell = n && n.closest && n.closest(CELL_SEL);
        return cell && cell.contains(sel.focusNode) ? cell : null;
    }

    function rtPlace() {
        var bar = $("#rtBar");
        var cell = rtSelCell();
        if (!cell) { if (!bar.matches(":hover")) bar.hidden = true; return; }
        rtCell = cell;
        rtSaved = getSelection().getRangeAt(0).cloneRange();
        var r = rtSaved.getBoundingClientRect();
        bar.hidden = false;
        var w = bar.offsetWidth, h = bar.offsetHeight;
        var x = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2));
        var y = r.top - h - 10;
        if (y < 130) y = r.bottom + 10;   // อย่าให้ไปอยู่ใต้แถบเมนูด้านบน
        bar.style.left = x + "px";
        bar.style.top = y + "px";
    }

    function rtHide() { var b = $("#rtBar"), m = $("#rtMenu"); if (b) b.hidden = true; if (m) m.hidden = true; }

    var inited = false;
    function rtInit() {
        if (inited) return;
        inited = true;
        rtEnsure();
        document.addEventListener("selectionchange", function () {
            if (!$("#rtMenu").hidden) return;
            rtPlace();
        });
        window.addEventListener("scroll", function () { if (!$("#rtBar").hidden) rtPlace(); }, { passive: true });
        document.addEventListener("contextmenu", function (e) {
            var cell = e.target.closest && e.target.closest(CELL_SEL);
            if (!cell) return;
            var sel = getSelection();
            if (sel.isCollapsed || !rtSelCell()) {
                // ยังไม่ได้ลากคลุม → เลือกคำที่คลิก
                var rg = document.caretRangeFromPoint && document.caretRangeFromPoint(e.clientX, e.clientY);
                if (rg && sel.modify) { sel.removeAllRanges(); sel.addRange(rg); sel.modify("move", "backward", "word"); sel.modify("extend", "forward", "word"); }
            }
            if (!rtSelCell()) return;
            e.preventDefault();
            rtCell = cell;
            rtSaved = sel.getRangeAt(0).cloneRange();
            $("#rtBar").hidden = true;
            var m = $("#rtMenu");
            m.hidden = false;
            m.style.left = Math.min(e.clientX, innerWidth - m.offsetWidth - 8) + "px";
            m.style.top = Math.min(e.clientY, innerHeight - m.offsetHeight - 8) + "px";
        });
        document.addEventListener("mousedown", function (e) {
            var m = $("#rtMenu");
            if (!m.hidden && !m.contains(e.target)) m.hidden = true;
        });
        document.addEventListener("keydown", function (e) { if (e.key === "Escape") rtHide(); });
    }

    window.LOSRich = { editHTML: causeEditHTML, fromCell: causeFromCell, init: rtInit, hide: rtHide };
})();
