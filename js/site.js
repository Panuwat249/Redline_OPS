/* =========================================================
   site.js  —  ส่วนกลางที่ใช้ทุกหน้า
   1) เมนูหลัก (ประสิทธิภาพ · ต้นทุน · รายงาน LOS) + ปุ่มจัดการข้อมูล
      ใส่  <div data-site-nav></div>  ไว้ในแถบบนของหน้า
      และกำหนดหน้าปัจจุบันที่  <body data-page="ops|cost|los|admin">
   2) แถบเมนูย่อติดหัวจอ เมื่อเลื่อนลงพ้นส่วนหัว
   3) ตัวเลขวิ่ง (count-up) ตอนเปิดหน้า / รีเฟรช / สลับเมนู
      SiteFX.countUp(elements)  หรือ  SiteFX.countUpAll("selector, selector")
   4) ปุ่มพับ/ขยายการ์ด   ใส่ data-collapse="ชื่อจำค่า" ที่การ์ด
      และ data-collapse-toggle ที่ปุ่ม/หัวการ์ด (จำสถานะไว้ในเครื่อง)
   ========================================================= */

(function () {
    "use strict";

    var PAGES = [
        { key: "ops",  href: "index.html", label: "ประสิทธิภาพการเดินรถ",
          icon: '<path d="M3 12h4l3-8 4 16 3-8h4"/>' },
        { key: "cost", href: "cost.html",  label: "ต้นทุนการเดินรถ",
          icon: '<circle cx="12" cy="12" r="9"/><path d="M15 9h-4.5a1.5 1.5 0 0 0 0 3h3a1.5 1.5 0 0 1 0 3H9M12 7v2M12 15v2"/>' },
        { key: "los",  href: "los.html",   label: "รายงาน LOS ตรวจการจ้าง",
          icon: '<path d="M9 4h6l1 2h3v15H5V6h3z"/><path d="M9 12l2 2 4-4"/>' }
    ];

    var LOCK_ICON = '<rect x="5" y="11" width="14" height="10" rx="3"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';

    function svg(path) {
        return '<svg viewBox="0 0 24 24" aria-hidden="true">' + path + "</svg>";
    }

    function navLinks(current) {
        return PAGES.map(function (p) {
            var on = p.key === current;
            return '<a class="site-nav-link' + (on ? " is-active" : "") + '" href="' + p.href + '"' +
                (on ? ' aria-current="page"' : "") + ">" + svg(p.icon) + "<span>" + p.label + "</span></a>";
        }).join("");
    }

    function renderNav() {
        var current = document.body.getAttribute("data-page") || "";

        document.querySelectorAll("[data-site-nav]").forEach(function (box) {
            box.classList.add("site-nav-wrap");
            box.innerHTML =
                '<nav class="site-nav" aria-label="เมนูหลัก">' + navLinks(current) + "</nav>" +
                '<a class="site-admin' + (current === "admin" ? " is-active" : "") + '" href="admin.html" title="เพิ่ม / แก้ไขข้อมูล (ต้องเข้าสู่ระบบ)">' +
                svg(LOCK_ICON) + "<span>จัดการข้อมูล</span></a>";
        });

        // แถบย่อติดหัวจอ
        var mini = document.createElement("div");
        mini.className = "site-mini";
        mini.innerHTML =
            '<div class="site-mini-inner">' +
            '<a class="site-mini-brand" href="index.html"><b>OPS</b><span>Red Line</span></a>' +
            '<nav class="site-nav" aria-label="เมนูหลัก (ย่อ)">' + navLinks(current) + "</nav>" +
            '<a class="site-admin" href="admin.html" title="จัดการข้อมูล">' + svg(LOCK_ICON) + "</a>" +
            '<button type="button" class="site-top" title="กลับขึ้นด้านบน" aria-label="กลับขึ้นด้านบน">' +
            svg('<path d="M6 15l6-6 6 6"/>') + "</button></div>";
        document.body.appendChild(mini);

        mini.querySelector(".site-top").addEventListener("click", function () {
            window.scrollTo({ top: 0, behavior: "smooth" });
        });

        var hero = document.querySelector("header");
        var onScroll = function () {
            var limit = hero ? hero.offsetTop + hero.offsetHeight - 40 : 300;
            var shown = window.scrollY > limit;
            mini.classList.toggle("is-shown", shown);
            document.body.classList.toggle("site-mini-on", shown);
            if (shown) {
                /* ความสูงจริงของแถบย่อ → ให้แถบ sticky อื่นเลื่อนลงพ้นพอดี */
                var h = Math.ceil(mini.getBoundingClientRect().height + 10);
                document.documentElement.style.setProperty("--site-mini-h", h + "px");
            }
        };
        window.addEventListener("scroll", onScroll, { passive: true });
        onScroll();
    }

    /* ---------------- ตัวเลขวิ่ง ---------------- */

    var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var NUM_RE = /-?\d[\d,]*(?:\.\d+)?/;

    function countUp(elements, duration) {
        if (reduceMotion) return;
        var dur = duration || 1400;
        var list = [];

        Array.prototype.forEach.call(elements, function (el) {
            if (!el || el.__counting) return;
            var text = el.textContent;
            var m = text.match(NUM_RE);
            if (!m) return;
            var raw = m[0];
            var target = parseFloat(raw.replace(/,/g, ""));
            if (!isFinite(target) || target === 0) return;
            var dec = (raw.split(".")[1] || "").length;
            var comma = raw.indexOf(",") !== -1 || Math.abs(target) >= 1000;
            list.push({
                el: el, target: target, dec: dec, comma: comma,
                before: text.slice(0, m.index), after: text.slice(m.index + raw.length), final: text
            });
            el.__counting = true;
        });

        if (!list.length) return;

        var t0 = performance.now();
        // เร็วตอนแรกแล้วค่อย ๆ ช้าลงจนหยุดที่ค่าจริง
        var ease = function (t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); };

        function fmt(item, v) {
            var s = v.toFixed(item.dec);
            if (item.comma) {
                var parts = s.split(".");
                parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
                s = parts.join(".");
            }
            return item.before + s + item.after;
        }

        (function tick(now) {
            var p = Math.min((now - t0) / dur, 1);
            var k = ease(p);
            list.forEach(function (item) {
                // ถ้าหน้าเขียนค่าใหม่ทับระหว่างวิ่ง ให้หยุดตัวนั้น
                if (item.stopped) return;
                item.el.textContent = p >= 1 ? item.final : fmt(item, item.target * k);
            });
            if (p < 1) requestAnimationFrame(tick);
            else list.forEach(function (item) { item.el.__counting = false; });
        })(t0);
    }

    function countUpAll(selector, root) {
        countUp((root || document).querySelectorAll(selector));
    }

    /* ---------------- การ์ดพับ/ขยาย ---------------- */

    function bindCollapse(root) {
        (root || document).querySelectorAll("[data-collapse]").forEach(function (card) {
            if (card.__collapseBound) return;
            card.__collapseBound = true;
            var key = "redline-collapse-" + card.getAttribute("data-collapse");
            var saved = null;
            try { saved = localStorage.getItem(key); } catch (e) { /* ignore */ }
            var startCollapsed = saved === null ? card.hasAttribute("data-collapsed-default") : saved === "1";
            card.classList.toggle("is-collapsed", startCollapsed);

            card.querySelectorAll("[data-collapse-toggle]").forEach(function (t) {
                t.setAttribute("aria-expanded", String(!startCollapsed));
                t.addEventListener("click", function (ev) {
                    // คลิกปุ่ม/ช่องเลือกอื่นในหัวการ์ด (เช่น เลือกปีงบ, ปุ่ม ?) ไม่ต้องพับ
                    var hit = ev.target.closest("button, select, a, input, label, .ct-btn");
                    if (hit && hit !== t && !hit.classList.contains("collapse-chev")) return;
                    var now = !card.classList.contains("is-collapsed");
                    card.classList.toggle("is-collapsed", now);
                    t.setAttribute("aria-expanded", String(!now));
                    try { localStorage.setItem(key, now ? "1" : "0"); } catch (e) { /* ignore */ }
                    window.dispatchEvent(new CustomEvent("cardtoggle", { detail: { card: card, collapsed: now } }));
                });
            });
        });
    }

    /* ---------------- แผงตั้งค่า: หมวดกาง/หุบ ----------------
       เปลี่ยน .ct-sec ที่มี .ct-label เป็น <details> ยุบไว้ก่อน · จำหมวดที่กางไว้ระหว่างที่แผงยังเปิดอยู่ */
    var foldOpen = {};
    function foldSections(root, key, fresh) {
        if (fresh || !foldOpen[key]) foldOpen[key] = {};
        var st = foldOpen[key];
        Array.prototype.forEach.call(root.querySelectorAll(".ct-sec"), function (sec) {
            var lbl = sec.firstElementChild;
            if (!lbl || !lbl.classList.contains("ct-label")) return;
            var name = lbl.textContent.replace(/\s*\(\d+\)\s*$/, "").trim();
            var d = document.createElement("details");
            d.className = sec.className + " ct-fold";
            var sum = document.createElement("summary");
            sum.className = "ct-label";
            sum.innerHTML = lbl.innerHTML;
            sec.removeChild(lbl);
            var body = document.createElement("div");
            body.className = "ct-fold-body";
            while (sec.firstChild) body.appendChild(sec.firstChild);
            d.appendChild(sum);
            d.appendChild(body);
            if (st[name]) d.open = true;
            d.addEventListener("toggle", function () { st[name] = d.open; });
            sec.parentNode.replaceChild(d, sec);
        });
    }

    window.SiteFX = { countUp: countUp, countUpAll: countUpAll, bindCollapse: bindCollapse, foldSections: foldSections };

    document.addEventListener("DOMContentLoaded", function () {
        renderNav();
        bindCollapse();
    });
})();
