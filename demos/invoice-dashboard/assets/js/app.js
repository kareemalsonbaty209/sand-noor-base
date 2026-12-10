/* ==========================================================================
   لوحة المتابعة — بتقرا نفس بيانات أداة «فاتورة» من localStorage
   ========================================================================== */
(function () {
  "use strict";

  var STORE_KEY = "sand.invoices.v1";
  var MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  var STATUS_TEXT = { paid: "مدفوعة", unpaid: "غير مدفوعة", overdue: "متأخرة" };

  /* ---------- أدوات ---------- */
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function isoDate(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function daysAgo(n) { var d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return isoDate(d); }
  function addDays(iso, n) { var d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return isoDate(d); }
  function money(n) {
    return (Number(n) || 0).toLocaleString("en-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ج.م";
  }
  function compact(n) {
    var v = Number(n) || 0;
    if (v >= 1000000) return (v / 1000000).toFixed(1).replace(/\.0$/, "") + " مليون";
    if (v >= 1000) return Math.round(v / 1000) + " ألف";
    return String(Math.round(v));
  }
  function plural(n, forms) {
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    if (n >= 3 && n <= 10) return n + " " + forms[2];
    return n + " " + forms[3];
  }
  function dateLabel(iso) {
    if (!iso) return "—";
    var d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return iso;
    return d.getDate() + " " + MONTHS_AR[d.getMonth()] + " " + d.getFullYear();
  }
  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function todayISO() { return isoDate(new Date()); }

  /* ---------- قراءة البيانات ---------- */
  function readStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.invoices)) return null;
      return parsed;
    } catch (err) { return null; }
  }

  function computeTotals(inv) {
    if (inv.total != null) return { subtotal: inv.subtotal || 0, discount: inv.discountTotal || 0, tax: inv.tax || 0, total: inv.total };
    var subtotal = 0;
    (inv.items || []).forEach(function (it) { subtotal += (Number(it.qty) || 0) * (Number(it.price) || 0); });
    var dv = Number(inv.discount && inv.discount.value) || 0;
    var discount = inv.discount && inv.discount.type === "percent" ? subtotal * Math.min(dv, 100) / 100 : Math.min(dv, subtotal);
    var net = subtotal - discount;
    var tax = net * (Number(inv.taxRate) || 0) / 100;
    return { subtotal: subtotal, discount: discount, tax: tax, total: net + tax };
  }

  function statusOf(inv) {
    if (inv.payStatus === "paid") return "paid";
    if (inv.dueDate && inv.dueDate < todayISO()) return "overdue";
    return "unpaid";
  }

  /* ---------- بيانات تجريبية ---------- */
  function demoInvoices() {
    var seed = [
      { client: "شركة نون للمحتوى", net: 2200, days: 4, paid: true, items: [{ desc: "ترجمة 12 صفحة إنجليزي ← عربي", qty: 12, price: 150 }, { desc: "مراجعة لغوية وتدقيق", qty: 1, price: 400 }] },
      { client: "مكتب الأمل للاستشارات", net: 8400, days: 11, paid: false, items: [{ desc: "تقرير سوق شهري — 3 إصدارات", qty: 3, price: 2800 }] },
      { client: "د. هالة منصور", net: 1200, days: 46, paid: false, items: [{ desc: "تحرير فصل كتاب (8 آلاف كلمة)", qty: 1, price: 1200 }] },
      { client: "ستوديو بيت الكلمة", net: 5650, days: 38, paid: true, items: [{ desc: "ترجمة مواد تسويقية", qty: 1, price: 4650 }, { desc: "مكالمات مراجعة", qty: 2, price: 500 }] },
      { client: "مدرسة النيل الدولية", net: 12000, days: 19, paid: false, items: [{ desc: "ترجمة دليل الطلاب واللوائح", qty: 1, price: 12000 }] },
      { client: "أحمد فتحي — مشروع كتاب", net: 3750, days: 71, paid: true, items: [{ desc: "تحرير وتنسيق مخطوطة", qty: 1, price: 3750 }] },
      { client: "شركة ريف للتصدير", net: 18900, days: 78, paid: false, items: [{ desc: "ترجمة كتالوج المنتجات", qty: 1, price: 15900 }, { desc: "تنسيق نسخة إنجليزية", qty: 1, price: 3000 }] },
      { client: "مجلة سطور", net: 2100, days: 102, paid: true, items: [{ desc: "ترجمة 6 مقالات", qty: 6, price: 350 }] },
      { client: "عميل خاص — فيلم وثائقي", net: 4500, days: 2, paid: false, items: [{ desc: "ترجمة وترقيم فيلم وثائقي (45 دقيقة)", qty: 1, price: 4500 }] }
    ];
    return seed.map(function (row, index) {
      var issue = daysAgo(row.days);
      var tax = row.net * 0.14;
      return {
        id: "demo_" + index,
        docType: "invoice",
        number: "INV-2026-" + String(index + 1).padStart(4, "0"),
        issueDate: issue,
        dueDate: addDays(issue, 14),
        payStatus: row.paid ? "paid" : "unpaid",
        client: { name: row.client, contact: "", address: "" },
        items: row.items,
        discount: { type: "percent", value: 0 },
        taxRate: 14,
        notes: "",
        subtotal: row.net,
        discountTotal: 0,
        tax: tax,
        total: row.net + tax
      };
    });
  }

  /* ---------- الحالة ---------- */
  var state = {
    invoices: [],
    isDemo: false,
    filters: { search: "", status: "all", from: "", to: "", sort: "date-desc" }
  };

  var el = {};
  function cache() {
    ["kpiCount", "kpiCountSub", "kpiTotal", "kpiPaid", "kpiPaidSub", "kpiDue", "kpiDueSub",
      "kpiLate", "kpiLateSub", "chart", "statusList", "aging", "tableBody", "resultCount",
      "emptyState", "shownTotal", "allTotal", "shownAmount", "searchInput", "statusFilter",
      "fromDate", "toDate", "sortBy", "resetFilters", "refreshBtn", "asOf", "demoBanner"
    ].forEach(function (id) { el[id] = document.getElementById(id); });
  }

  /* ---------- المؤشرات ---------- */
  function renderKpis() {
    var all = state.invoices;
    var total = 0, paid = 0, due = 0, late = 0, openCount = 0, lateCount = 0, paidCount = 0;
    all.forEach(function (inv) {
      var t = computeTotals(inv).total;
      var st = statusOf(inv);
      total += t;
      if (st === "paid") { paid += t; paidCount++; }
      else {
        openCount++;
        due += t;
        if (st === "overdue") { late += t; lateCount++; }
      }
    });
    el.kpiCount.textContent = all.length;
    el.kpiCountSub.textContent = plural(all.length, ["فاتورة واحدة", "فاتورتين", "فواتير", "فاتورة"]);
    el.kpiTotal.textContent = money(total);
    el.kpiPaid.textContent = money(paid);
    el.kpiPaidSub.textContent = total > 0
      ? Math.round(paid / total * 100) + "% من الإجمالي · " + plural(paidCount, ["فاتورة", "فاتورتين", "فواتير", "فاتورة"])
      : "مفيش مبالغ لسه";
    el.kpiDue.textContent = money(due);
    el.kpiDueSub.textContent = plural(openCount, ["فاتورة مفتوحة", "فاتورتين مفتوحتين", "فواتير مفتوحة", "فاتورة مفتوحة"]);
    el.kpiLate.textContent = money(late);
    el.kpiLateSub.textContent = lateCount ? plural(lateCount, ["فاتورة عدّت الاستحقاق", "فاتورتين عدّوا الاستحقاق", "فواتير عدّت الاستحقاق", "فاتورة عدّت الاستحقاق"]) : "مفيش متأخرات";
  }

  /* ---------- الرسم ---------- */
  function renderChart() {
    var months = [];
    var cursor = new Date();
    cursor.setDate(1);
    for (var i = 5; i >= 0; i--) {
      var d = new Date(cursor.getFullYear(), cursor.getMonth() - i, 1);
      months.push({ key: d.getFullYear() + "-" + pad2(d.getMonth() + 1), label: MONTHS_AR[d.getMonth()], total: 0 });
    }
    state.invoices.forEach(function (inv) {
      if (!inv.issueDate) return;
      var key = String(inv.issueDate).slice(0, 7);
      var bucket = months.find(function (m) { return m.key === key; });
      if (bucket) bucket.total += computeTotals(inv).total;
    });
    var max = Math.max.apply(null, months.map(function (m) { return m.total; }).concat([1]));
    var currentKey = months[months.length - 1].key;
    el.chart.innerHTML = months.map(function (m) {
      var pct = max > 0 ? Math.round(m.total / max * 100) : 0;
      return '<div class="bar-col' + (m.total === 0 ? " is-zero" : "") + (m.key === currentKey ? " is-current" : "") + '">' +
        '<span class="bar-value">' + (m.total ? compact(m.total) : "—") + "</span>" +
        '<div class="bar-track"><span class="bar" style="height:' + Math.max(pct, m.total ? 6 : 3) + '%"></span></div>' +
        '<span class="bar-label">' + m.label + "</span></div>";
    }).join("");
  }

  /* ---------- الحالات والأعمار ---------- */
  function renderStatus() {
    var buckets = { paid: { amount: 0, count: 0 }, unpaid: { amount: 0, count: 0 }, overdue: { amount: 0, count: 0 } };
    var total = 0;
    state.invoices.forEach(function (inv) {
      var st = statusOf(inv);
      var t = computeTotals(inv).total;
      buckets[st].amount += t; buckets[st].count++; total += t;
    });
    el.statusList.innerHTML = ["paid", "unpaid", "overdue"].map(function (key) {
      var pct = total > 0 ? Math.round(buckets[key].amount / total * 100) : 0;
      return '<li><div class="status-top"><span class="status-name"><i class="dot ' + key + '"></i>' +
        STATUS_TEXT[key] + " (" + buckets[key].count + ')</span><span class="status-amount">' + money(buckets[key].amount) + "</span></div>" +
        '<div class="status-bar"><i class="' + key + '" style="width:' + pct + '%"></i></div></li>';
    }).join("");

    var ages = [['<span dir="ltr">1–15</span> يوم', 1, 15, 0], ['<span dir="ltr">16–30</span> يوم', 16, 30, 0], ['<span dir="ltr">31–60</span> يوم', 31, 60, 0], ['أكتر من <span dir="ltr">60</span> يوم', 61, 99999, 0]];
    state.invoices.forEach(function (inv) {
      if (statusOf(inv) !== "overdue") return;
      var due = new Date(inv.dueDate + "T12:00:00");
      var days = Math.floor((new Date(todayISO() + "T12:00:00") - due) / 86400000);
      ages.forEach(function (a) { if (days >= a[1] && days <= a[2]) a[3] += computeTotals(inv).total; });
    });
    el.aging.innerHTML = "<h3>أعمار المتأخرات</h3><ul>" + ages.map(function (a) {
      return "<li><span>" + a[0] + "</span><b>" + money(a[3]) + "</b></li>";
    }).join("") + "</ul>";
  }

  /* ---------- الفلترة ---------- */
  function filtered() {
    var f = state.filters;
    var q = f.search.trim().toLowerCase();
    var rows = state.invoices.filter(function (inv) {
      var st = statusOf(inv);
      if (f.status !== "all" && st !== f.status) return false;
      if (f.from && inv.issueDate && inv.issueDate < f.from) return false;
      if (f.to && inv.issueDate && inv.issueDate > f.to) return false;
      if (q) {
        var haystack = [inv.number, inv.client && inv.client.name, inv.client && inv.client.contact]
          .filter(Boolean).join(" ").toLowerCase();
        if (haystack.indexOf(q) === -1) return false;
      }
      return true;
    });
    rows.sort(function (a, b) {
      switch (f.sort) {
        case "date-asc": return String(a.issueDate).localeCompare(String(b.issueDate));
        case "total-desc": return computeTotals(b).total - computeTotals(a).total;
        case "client-asc": return String(a.client && a.client.name || "").localeCompare(String(b.client && b.client.name || ""), "ar");
        default: return String(b.issueDate).localeCompare(String(a.issueDate));
      }
    });
    return rows;
  }

  function renderTable() {
    var rows = filtered();
    el.resultCount.textContent = rows.length + " نتيجة";
    el.shownTotal.textContent = rows.length;
    el.allTotal.textContent = state.invoices.length;
    el.shownAmount.textContent = money(rows.reduce(function (sum, inv) { return sum + computeTotals(inv).total; }, 0));
    el.emptyState.hidden = rows.length > 0;

    el.tableBody.innerHTML = rows.map(function (inv) {
      var st = statusOf(inv);
      var t = computeTotals(inv);
      var client = inv.client && inv.client.name || "بدون اسم";
      return "<tr>" +
        '<td class="cell-doc" data-label="رقم المستند"><span dir="ltr">' + esc(inv.number || "—") + "</span></td>" +
        '<td class="cell-client" data-label="العميل">' + esc(client) + "</td>" +
        '<td data-label="الإصدار">' + dateLabel(inv.issueDate) + "</td>" +
        '<td data-label="الاستحقاق">' + dateLabel(inv.dueDate) + "</td>" +
        '<td class="cellnum" data-label="الإجمالي">' + money(t.total) + "</td>" +
        '<td data-label="الحالة"><span class="badge ' + st + '">' + STATUS_TEXT[st] + "</span></td>" +
        '<td class="cell-actions"><a class="row-link" href="../invoice-app/index.html">افتح في الأداة</a></td>' +
        "</tr>";
    }).join("");
  }

  function renderAll() {
    renderKpis(); renderChart(); renderStatus(); renderTable();
    el.asOf.textContent = "آخر تحديث: " + new Date().toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" });
  }

  function load() {
    var store = readStore();
    if (store && store.invoices && store.invoices.length) {
      state.invoices = store.invoices;
      state.isDemo = false;
      el.demoBanner.hidden = true;
    } else {
      state.invoices = demoInvoices();
      state.isDemo = true;
      el.demoBanner.hidden = false;
    }
    renderAll();
  }

  function bindFilters() {
    var sync = function () {
      state.filters.search = el.searchInput.value;
      state.filters.status = el.statusFilter.value;
      state.filters.from = el.fromDate.value;
      state.filters.to = el.toDate.value;
      state.filters.sort = el.sortBy.value;
      renderTable();
    };
    ["searchInput", "statusFilter", "fromDate", "toDate", "sortBy"].forEach(function (id) {
      el[id].addEventListener("input", sync);
      el[id].addEventListener("change", sync);
    });
    el.resetFilters.addEventListener("click", function () {
      el.searchInput.value = ""; el.statusFilter.value = "all";
      el.fromDate.value = ""; el.toDate.value = ""; el.sortBy.value = "date-desc";
      sync();
    });
    el.refreshBtn.addEventListener("click", load);
    window.addEventListener("storage", function (e) { if (e.key === STORE_KEY) load(); });
  }

  function init() {
    cache();
    load();
    bindFilters();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
