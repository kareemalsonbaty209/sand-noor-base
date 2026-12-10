/* ==========================================================================
   فاتورة — مولد فواتير وعروض أسعار
   كل حاجة في المتصفح: مفيش سيرفر، مفيش مكتبات، مفيش إنترنت مطلوب.
   البيانات بتتخزن في localStorage تحت المفتاح sand.invoices.v1
   ========================================================================== */
(function () {
  "use strict";

  var STORE_KEY = "sand.invoices.v1";
  var DRAFT_KEY = "sand.invoice.draft.v1";
  var SCHEMA = 1;

  /* ---------------- تخزين ---------------- */
  function blankStore() {
    return {
      version: SCHEMA,
      seller: { name: "", taxId: "", phone: "", email: "", address: "", payment: "" },
      counter: 1,
      invoices: []
    };
  }

  function loadStore() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return blankStore();
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return blankStore();
      var base = blankStore();
      base.seller = Object.assign(base.seller, parsed.seller || {});
      base.counter = parsed.counter || 1;
      base.invoices = Array.isArray(parsed.invoices) ? parsed.invoices : [];
      return base;
    } catch (err) {
      console.warn("تعذر قراءة البيانات المحفوظة", err);
      return blankStore();
    }
  }

  function saveStore(store) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(store));
      return true;
    } catch (err) {
      // التخزين ممكن يكون مقفول (تصفح متخفي أو وضع خاص)
      console.warn("مش قادر أحفظ في المتصفح", err);
      return false;
    }
  }

  /* ---------------- أدوات ---------------- */
  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function isoDate(d) { return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); }
  function addDays(iso, days) {
    var d = new Date(iso + "T12:00:00");
    d.setDate(d.getDate() + days);
    return isoDate(d);
  }
  function money(n) {
    var v = Number(n) || 0;
    return v.toLocaleString("en-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ج.م";
  }
  function num(n) {
    return (Number(n) || 0).toLocaleString("en-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  var MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  function dateLabel(iso) {
    if (!iso) return "—";
    var d = new Date(iso + "T12:00:00");
    if (isNaN(d)) return iso;
    return d.getDate() + " " + MONTHS_AR[d.getMonth()] + " " + d.getFullYear();
  }
  function todayISO() { return isoDate(new Date()); }
  function uid() { return "inv_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  /* ---------------- تفقيط المبلغ بالعربي ---------------- */
  var ONES = ["", "واحد", "اثنان", "ثلاثة", "أربعة", "خمسة", "ستة", "سبعة", "ثمانية", "تسعة", "عشرة",
    "أحد عشر", "اثنا عشر", "ثلاثة عشر", "أربعة عشر", "خمسة عشر", "ستة عشر", "سبعة عشر", "ثمانية عشر", "تسعة عشر"];
  var TENS = ["", "", "عشرون", "ثلاثون", "أربعون", "خمسون", "ستون", "سبعون", "ثمانون", "تسعون"];
  var HUNDREDS = ["", "مائة", "مائتان", "ثلاثمائة", "أربعمائة", "خمسمائة", "ستمائة", "سبعمائة", "ثمانمائة", "تسعمائة"];

  function threeDigits(n) {
    var parts = [];
    var h = Math.floor(n / 100);
    var r = n % 100;
    if (h) parts.push(HUNDREDS[h]);
    if (r) {
      if (r < 20) parts.push(ONES[r]);
      else {
        var t = Math.floor(r / 10);
        var o = r % 10;
        parts.push(o ? ONES[o] + " و" + TENS[t] : TENS[t]);
      }
    }
    return parts.join(" و");
  }

  function scaleWords(n, one, two, few, many) {
    if (n === 1) return one;
    if (n === 2) return two;
    if (n >= 3 && n <= 10) return threeDigits(n) + " " + few;
    return threeDigits(n) + " " + many;
  }

  function tafqeet(amount) {
    var total = Math.round((Number(amount) || 0) * 100) / 100;
    var pounds = Math.floor(total);
    var piasters = Math.round((total - pounds) * 100);
    if (piasters === 100) { pounds += 1; piasters = 0; }

    var chunks = [];
    var millions = Math.floor(pounds / 1000000);
    var thousands = Math.floor((pounds % 1000000) / 1000);
    var rest = pounds % 1000;

    if (millions) chunks.push(scaleWords(millions, "مليون", "مليونان", "ملايين", "مليون"));
    if (thousands) chunks.push(scaleWords(thousands, "ألف", "ألفان", "آلاف", "ألف"));
    if (rest) chunks.push(threeDigits(rest));

    function unit(n, one, two, few, many) {
      if (n === 1) return one;
      if (n === 2) return two;
      var r = n % 100;
      if (r >= 3 && r <= 10) return few;
      return many;
    }
    var words;
    if (pounds === 1) words = "جنيه واحد مصري";
    else if (pounds === 2) words = "جنيهان مصريان";
    else if (pounds === 0) words = "";
    else words = (chunks.length ? chunks.join(" و") : "صفر") + " " +
      (pounds % 1000 === 0 ? "جنيه مصري"
        : unit(pounds, "جنيه واحد مصري", "جنيهان مصريان", "جنيهات مصرية", "جنيهًا مصريًا"));

    if (piasters) {
      var pw = piasters === 1 ? "قرش واحد"
        : piasters === 2 ? "قرشين"
        : threeDigits(piasters) + " " + unit(piasters, "قرش واحد", "قرشين", "قروش", "قرشًا");
      words = words ? words + " و" + pw : pw;
    }
    return "فقط " + words + " لا غير";
  }

  /* ---------------- الحالة ---------------- */
  var store = loadStore();
  var draft = null;

  function newDraft() {
    var today = todayISO();
    var number = (draftNumberBase() + (store.counter)).toString().padStart(4, "0");
    return {
      id: null,
      docType: "invoice",
      number: "INV-" + new Date().getFullYear() + "-" + number,
      issueDate: today,
      dueDate: addDays(today, 14),
      payStatus: "unpaid",
      client: { name: "", contact: "", address: "" },
      items: [{ desc: "", qty: 1, price: 0 }],
      discount: { type: "percent", value: 0 },
      taxRate: 14,
      notes: ""
    };
  }

  function draftNumberBase() { return 0; }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      var d = JSON.parse(raw);
      if (!d || !Array.isArray(d.items)) return null;
      return d;
    } catch (err) { return null; }
  }

  var saveDraftTimer = null;
  function persistDraft() {
    clearTimeout(saveDraftTimer);
    saveDraftTimer = setTimeout(function () {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch (err) { /* التخزين ممتلئ */ }
    }, 400);
  }

  /* ---------------- الحسابات ---------------- */
  function computeTotals(inv) {
    var subtotal = 0;
    (inv.items || []).forEach(function (it) {
      var qty = Number(it.qty) || 0;
      var price = Number(it.price) || 0;
      subtotal += qty * price;
    });
    var discountValue = Number(inv.discount && inv.discount.value) || 0;
    var discount = inv.discount && inv.discount.type === "percent"
      ? subtotal * Math.min(discountValue, 100) / 100
      : Math.min(discountValue, subtotal);
    if (!isFinite(discount) || discount < 0) discount = 0;
    var net = subtotal - discount;
    var rate = Number(inv.taxRate) || 0;
    var tax = net * rate / 100;
    var total = net + tax;
    return { subtotal: subtotal, discount: discount, net: net, rate: rate, tax: tax, total: total };
  }

  function derivedStatus(inv) {
    if (inv.payStatus === "paid") return "paid";
    if (inv.dueDate && inv.dueDate < todayISO()) return "overdue";
    return "unpaid";
  }

  var STATUS_TEXT = { paid: "مدفوعة", unpaid: "غير مدفوعة", overdue: "متأخرة" };

  /* ---------------- عناصر الصفحة ---------------- */
  var el = {};
  function cacheEls() {
    [
      "sellerName", "sellerTaxId", "sellerPhone", "sellerEmail", "sellerAddress", "sellerPayment",
      "docType", "docNumber", "issueDate", "dueDate", "payStatus",
      "clientName", "clientContact", "clientAddress",
      "itemsList", "itemsHint", "addItemBtn", "addSampleBtn",
      "discountValue", "discountType", "taxRate", "totalChip", "notes",
      "pSellerName", "pSellerContact", "pSellerAddress", "pSellerTax",
      "pDocType", "pDocNumber", "pStatus", "pClientName", "pClientContact", "pClientAddress",
      "pIssueDate", "pDueDate", "pItems", "pSubtotal", "pDiscountRow", "pDiscount", "pNet",
      "pTaxRate", "pTax", "pTotal", "pWords", "pNotes", "pNotesWrap", "pPayment",
      "savedBtn", "savedCount", "newBtn", "saveBtn", "printBtn", "printTop",
      "drawer", "drawerClose", "savedList", "clearAllBtn", "toast",
      "tabEditor", "tabPreview", "editorPane", "previewPane", "sellerHint", "sellerCard"
    ].forEach(function (id) { el[id] = document.getElementById(id); });
  }

  /* ---------------- رسم البنود ---------------- */
  function renderItems() {
    el.itemsList.innerHTML = "";
    if (!draft.items.length) {
      var empty = document.createElement("p");
      empty.className = "items-empty";
      empty.textContent = "مفيش بنود لسه. اضغط «ضيف بند» أو «املأ مثال».";
      el.itemsList.appendChild(empty);
    }
    draft.items.forEach(function (item, index) {
      var row = document.createElement("div");
      row.className = "item";
      row.innerHTML =
        '<label class="field field-desc"><span>الوصف</span>' +
        '<input type="text" data-idx="' + index + '" data-key="desc" placeholder="مثال: ترجمة 12 صفحة إنجليزي ← عربي" value="' + esc(item.desc) + '"></label>' +
        '<label class="field field-qty"><span>الكمية</span>' +
        '<input type="number" inputmode="decimal" min="0" step="0.5" data-idx="' + index + '" data-key="qty" value="' + (item.qty === 0 ? 0 : item.qty || "") + '"></label>' +
        '<label class="field field-price"><span>سعر الوحدة</span>' +
        '<input type="number" inputmode="decimal" min="0" step="1" data-idx="' + index + '" data-key="price" value="' + (item.price === 0 ? 0 : item.price || "") + '"></label>' +
        '<div class="line-total"><span>الإجمالي</span><b>' + num((Number(item.qty) || 0) * (Number(item.price) || 0)) + "</b></div>" +
        '<div class="del"><button type="button" data-remove="' + index + '" aria-label="احذف البند رقم ' + (index + 1) + '">×</button></div>';
      el.itemsList.appendChild(row);
    });
    el.itemsHint.textContent = draft.items.length + (draft.items.length === 1 ? " بند" : " بنود");
  }

  function contactLine(parts) {
    return parts.filter(Boolean).map(function (part) {
      return '<span dir="ltr">' + esc(part) + "</span>";
    }).join("<br>");
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* ---------------- رسم المعاينة ---------------- */
  function renderPreview() {
    var t = computeTotals(draft);
    var seller = store.seller;

    el.pSellerName.textContent = seller.name || "اسم النشاط";
    el.pSellerContact.innerHTML = contactLine([seller.phone, seller.email]) || "الموبايل · الإيميل";
    el.pSellerAddress.textContent = seller.address || "العنوان";
    el.pSellerTax.innerHTML = seller.taxId ? 'الرقم الضريبي: <span dir="ltr">' + esc(seller.taxId) + "</span>" : "";
    el.pSellerTax.style.display = seller.taxId ? "" : "none";

    el.pDocType.textContent = draft.docType === "quote" ? "عرض سعر" : "فاتورة";
    el.pDocNumber.textContent = draft.number || "—";
    var st = derivedStatus(draft);
    el.pStatus.textContent = STATUS_TEXT[st];
    el.pStatus.setAttribute("data-state", st);

    el.pClientName.textContent = draft.client.name || "اسم العميل";
    el.pClientContact.innerHTML = draft.client.contact ? '<span dir="auto">' + esc(draft.client.contact) + "</span>" : "";
    el.pClientAddress.textContent = draft.client.address || "";
    el.pIssueDate.textContent = dateLabel(draft.issueDate);
    el.pDueDate.textContent = dateLabel(draft.dueDate);

    var rows = draft.items.filter(function (it) {
      return String(it.desc || "").trim() || Number(it.price) > 0;
    });
    el.pItems.innerHTML = rows.length
      ? rows.map(function (it) {
          var qty = Number(it.qty) || 0;
          var price = Number(it.price) || 0;
          return "<tr><td>" + esc(it.desc || "بند بدون وصف") + "</td>" +
            '<td class="cellnum">' + num(qty) + "</td>" +
            '<td class="cellnum">' + num(price) + "</td>" +
            '<td class="cellnum">' + num(qty * price) + "</td></tr>";
        }).join("")
      : '<tr><td colspan="4" style="color:#6C7772">لسه مفيش بنود</td></tr>';

    el.pSubtotal.textContent = money(t.subtotal);
    el.pDiscountRow.style.display = t.discount > 0 ? "" : "none";
    el.pDiscount.textContent = "− " + money(t.discount);
    el.pNet.textContent = money(t.net);
    el.pTaxRate.innerHTML = '<span dir="ltr">' + (t.rate % 1 === 0 ? t.rate : t.rate.toFixed(2)) + "%</span>";
    el.pTax.textContent = money(t.tax);
    el.pTotal.textContent = money(t.total);
    el.pWords.textContent = tafqeet(t.total);

    var notes = String(draft.notes || "").trim();
    el.pNotesWrap.style.display = notes ? "" : "none";
    el.pNotes.textContent = notes;

    el.pPayment.textContent = "طريقة الدفع: " + (seller.payment || "—");
    el.totalChip.textContent = money(t.total);

    el.sellerHint.textContent = seller.name ? seller.name : "لسه مضافة";
  }

  /* ---------------- ربط المدخلات ---------------- */
  function fillInputs() {
    el.sellerName.value = store.seller.name || "";
    el.sellerTaxId.value = store.seller.taxId || "";
    el.sellerPhone.value = store.seller.phone || "";
    el.sellerEmail.value = store.seller.email || "";
    el.sellerAddress.value = store.seller.address || "";
    el.sellerPayment.value = store.seller.payment || "";

    el.docType.value = draft.docType;
    el.docNumber.value = draft.number || "";
    el.issueDate.value = draft.issueDate || "";
    el.dueDate.value = draft.dueDate || "";
    el.payStatus.value = draft.payStatus || "unpaid";
    el.clientName.value = draft.client.name || "";
    el.clientContact.value = draft.client.contact || "";
    el.clientAddress.value = draft.client.address || "";
    el.discountValue.value = draft.discount.value;
    el.discountType.value = draft.discount.type;
    el.taxRate.value = draft.taxRate;
    el.notes.value = draft.notes || "";
  }

  function bindSeller() {
    var map = {
      sellerName: "name", sellerTaxId: "taxId", sellerPhone: "phone",
      sellerEmail: "email", sellerAddress: "address", sellerPayment: "payment"
    };
    Object.keys(map).forEach(function (id) {
      el[id].addEventListener("input", function () {
        store.seller[map[id]] = el[id].value;
        saveStore(store);
        renderPreview();
      });
    });
  }

  function bindDoc() {
    el.docType.addEventListener("change", function () {
      draft.docType = el.docType.value;
      // ترقيم منفصل للعروض والفواتير
      var year = new Date().getFullYear();
      var prefix = draft.docType === "quote" ? "QT" : "INV";
      var current = String(draft.number || "");
      if (!current.startsWith(prefix + "-")) {
        var seq = String(store.counter).padStart(4, "0");
        draft.number = prefix + "-" + year + "-" + seq;
        el.docNumber.value = draft.number;
      }
      persistDraft();
      renderPreview();
    });

    el.docNumber.addEventListener("input", function () {
      draft.number = el.docNumber.value;
      persistDraft(); renderPreview();
    });
    el.issueDate.addEventListener("change", function () {
      draft.issueDate = el.issueDate.value;
      persistDraft(); renderPreview();
    });
    el.dueDate.addEventListener("change", function () {
      draft.dueDate = el.dueDate.value;
      persistDraft(); renderPreview();
    });
    el.payStatus.addEventListener("change", function () {
      draft.payStatus = el.payStatus.value;
      persistDraft(); renderPreview();
    });

    el.clientName.addEventListener("input", function () {
      draft.client.name = el.clientName.value; persistDraft(); renderPreview();
    });
    el.clientContact.addEventListener("input", function () {
      draft.client.contact = el.clientContact.value; persistDraft(); renderPreview();
    });
    el.clientAddress.addEventListener("input", function () {
      draft.client.address = el.clientAddress.value; persistDraft(); renderPreview();
    });

    el.discountValue.addEventListener("input", function () {
      draft.discount.value = el.discountValue.value === "" ? 0 : Number(el.discountValue.value);
      persistDraft(); renderPreview();
    });
    el.discountType.addEventListener("change", function () {
      draft.discount.type = el.discountType.value;
      persistDraft(); renderPreview();
    });
    el.taxRate.addEventListener("input", function () {
      draft.taxRate = el.taxRate.value === "" ? 0 : Number(el.taxRate.value);
      persistDraft(); renderPreview();
    });
    el.notes.addEventListener("input", function () {
      draft.notes = el.notes.value; persistDraft(); renderPreview();
    });
  }

  function bindItems() {
    el.itemsList.addEventListener("input", function (e) {
      var target = e.target;
      var idx = target.getAttribute("data-idx");
      var key = target.getAttribute("data-key");
      if (idx === null || !key) return;
      var item = draft.items[Number(idx)];
      if (!item) return;
      item[key] = key === "desc" ? target.value : (target.value === "" ? 0 : Number(target.value));
      persistDraft();
      var row = target.closest(".item");
      var totalEl = row && row.querySelector(".line-total b");
      if (totalEl) totalEl.textContent = num((Number(item.qty) || 0) * (Number(item.price) || 0));
      renderPreview();
    });

    el.itemsList.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-remove]");
      if (!btn) return;
      var idx = Number(btn.getAttribute("data-remove"));
      draft.items.splice(idx, 1);
      if (!draft.items.length) draft.items.push({ desc: "", qty: 1, price: 0 });
      renderItems(); renderPreview(); persistDraft();
    });

    el.addItemBtn.addEventListener("click", function () {
      draft.items.push({ desc: "", qty: 1, price: 0 });
      renderItems(); renderPreview(); persistDraft();
      var inputs = el.itemsList.querySelectorAll('input[data-key="desc"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    });

    el.addSampleBtn.addEventListener("click", function () {
      draft.items = [
        { desc: "ترجمة 12 صفحة إنجليزي ← عربي", qty: 12, price: 150 },
        { desc: "مراجعة لغوية وتدقيق", qty: 1, price: 400 }
      ];
      if (!draft.client.name) { draft.client.name = "شركة نون للمحتوى"; el.clientName.value = draft.client.name; }
      if (!String(draft.notes || "").trim()) {
        draft.notes = "الدفع خلال 15 يوم من تاريخ الفاتورة. الأسعار سارية لمدة 30 يوم.";
        el.notes.value = draft.notes;
      }
      renderItems(); renderPreview(); persistDraft();
      toast("اتضاف مثال جاهز، عدّل عليه براحتك");
    });
  }

  /* ---------------- حفظ / جديد / فتح ---------------- */
  function validate() {
    var problems = [];
    if (!String(draft.client.name || "").trim()) { problems.push("اسم العميل"); el.clientName.setAttribute("aria-invalid", "true"); }
    else el.clientName.removeAttribute("aria-invalid");

    var usable = draft.items.filter(function (it) {
      return String(it.desc || "").trim() && Number(it.price) > 0;
    });
    if (!usable.length) problems.push("بند واحد على الأقل بوصف وسعر");
    return problems;
  }

  function saveInvoice() {
    var problems = validate();
    if (problems.length) {
      toast("ناقص: " + problems.join(" و"));
      return;
    }
    var t = computeTotals(draft);
    var now = new Date().toISOString();
    var record = {
      id: draft.id || uid(),
      docType: draft.docType,
      number: draft.number,
      issueDate: draft.issueDate,
      dueDate: draft.dueDate,
      payStatus: draft.payStatus,
      client: Object.assign({}, draft.client),
      items: draft.items.map(function (it) {
        return { desc: it.desc, qty: Number(it.qty) || 0, price: Number(it.price) || 0 };
      }),
      discount: { type: draft.discount.type, value: Number(draft.discount.value) || 0 },
      taxRate: Number(draft.taxRate) || 0,
      notes: draft.notes || "",
      subtotal: t.subtotal, discountTotal: t.discount, tax: t.tax, total: t.total,
      updatedAt: now
    };

    var existing = store.invoices.findIndex(function (inv) { return inv.id === record.id; });
    if (existing >= 0) {
      record.createdAt = store.invoices[existing].createdAt || now;
      store.invoices[existing] = record;
    } else {
      record.createdAt = now;
      store.invoices.unshift(record);
      store.counter = (store.counter || 1) + 1;
    }
    saveStore(store);
    draft.id = record.id;
    persistDraft();
    updateSavedCount();
    toast(existing >= 0 ? "اتحدّثت الفاتورة" : "اتحفظت الفاتورة");
  }

  function startNew(keepSeller) {
    draft = newDraft();
    localStorage.removeItem(DRAFT_KEY);
    fillInputs();
    renderItems();
    renderPreview();
    updateSavedCount();
    switchTab("editor");
    if (keepSeller !== false) toast("فاتورة جديدة جاهزة");
  }

  function openInvoice(id) {
    var inv = store.invoices.find(function (x) { return x.id === id; });
    if (!inv) return;
    draft = {
      id: inv.id, docType: inv.docType || "invoice", number: inv.number,
      issueDate: inv.issueDate, dueDate: inv.dueDate, payStatus: inv.payStatus || "unpaid",
      client: Object.assign({ name: "", contact: "", address: "" }, inv.client),
      items: (inv.items || []).map(function (it) { return { desc: it.desc, qty: it.qty, price: it.price }; }),
      discount: Object.assign({ type: "percent", value: 0 }, inv.discount),
      taxRate: inv.taxRate == null ? 14 : inv.taxRate,
      notes: inv.notes || ""
    };
    if (!draft.items.length) draft.items = [{ desc: "", qty: 1, price: 0 }];
    fillInputs(); renderItems(); renderPreview(); persistDraft();
    closeDrawer();
    switchTab("editor");
    toast("فتحنا " + (draft.number || "الفاتورة"));
  }

  function duplicateInvoice(id) {
    var inv = store.invoices.find(function (x) { return x.id === id; });
    if (!inv) return;
    draft = {
      id: null, docType: inv.docType || "invoice",
      number: (inv.docType === "quote" ? "QT-" : "INV-") + new Date().getFullYear() + "-" + String(store.counter).padStart(4, "0"),
      issueDate: todayISO(), dueDate: addDays(todayISO(), 14), payStatus: "unpaid",
      client: Object.assign({ name: "", contact: "", address: "" }, inv.client),
      items: (inv.items || []).map(function (it) { return { desc: it.desc, qty: it.qty, price: it.price }; }),
      discount: Object.assign({ type: "percent", value: 0 }, inv.discount),
      taxRate: inv.taxRate == null ? 14 : inv.taxRate,
      notes: inv.notes || ""
    };
    if (!draft.items.length) draft.items = [{ desc: "", qty: 1, price: 0 }];
    fillInputs(); renderItems(); renderPreview(); persistDraft();
    closeDrawer();
    switchTab("editor");
    toast("نسخة جديدة من " + (inv.number || "الفاتورة") + " — احفظها لما تخلص");
  }

  function deleteInvoice(id) {
    var inv = store.invoices.find(function (x) { return x.id === id; });
    if (!inv) return;
    if (!window.confirm("تحذف " + (inv.number || "الفاتورة") + " نهائي؟")) return;
    store.invoices = store.invoices.filter(function (x) { return x.id !== id; });
    saveStore(store);
    renderSaved(); updateSavedCount();
    toast("اتحذفت");
  }

  function updateSavedCount() {
    el.savedCount.textContent = store.invoices.length;
  }

  /* ---------------- درج المحفوظة ---------------- */
  function renderSaved() {
    if (!store.invoices.length) {
      el.savedList.innerHTML = '<p class="empty">مفيش فواتير محفوظة لسه. اعمل فاتورة واضغط «حفظ».</p>';
      return;
    }
    el.savedList.innerHTML = store.invoices.map(function (inv) {
      var st = derivedStatus(inv);
      var t = computeTotals(inv);
      return '<div class="saved-item">' +
        '<div class="saved-top"><span class="saved-client">' + esc(inv.client && inv.client.name || "بدون اسم") + "</span>" +
        '<span class="saved-total">' + money(inv.total != null ? inv.total : t.total) + "</span></div>" +
        '<div class="saved-meta">' +
        "<span>" + esc(inv.number || "—") + "</span>" +
        "<span>" + dateLabel(inv.issueDate) + "</span>" +
        '<span class="badge ' + st + '">' + STATUS_TEXT[st] + "</span></div>" +
        '<div class="saved-actions">' +
        '<button class="btn btn-outline btn-sm" data-open="' + inv.id + '">فتح</button>' +
        '<button class="btn btn-ghost btn-sm" data-dup="' + inv.id + '">نسخة</button>' +
        '<button class="btn btn-ghost btn-sm" data-del="' + inv.id + '">حذف</button>' +
        "</div></div>";
    }).join("");
  }

  function openDrawer() {
    renderSaved();
    el.drawer.hidden = false;
    document.body.style.overflow = "hidden";
    el.drawerClose.focus();
  }
  function closeDrawer() {
    el.drawer.hidden = true;
    document.body.style.overflow = "";
  }

  /* ---------------- تابات الموبايل ---------------- */
  function switchTab(which) {
    var isPreview = which === "preview";
    el.tabEditor.classList.toggle("is-active", !isPreview);
    el.tabPreview.classList.toggle("is-active", isPreview);
    el.tabEditor.setAttribute("aria-selected", String(!isPreview));
    el.tabPreview.setAttribute("aria-selected", String(isPreview));
    el.editorPane.classList.toggle("is-hidden", isPreview);
    el.previewPane.classList.toggle("is-active", isPreview);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------------- توست ---------------- */
  var toastTimer = null;
  function toast(message) {
    el.toast.textContent = message;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove("show"); }, 2600);
  }

  /* ---------------- تشغيل ---------------- */
  function init() {
    cacheEls();
    draft = loadDraft() || newDraft();
    if (!draft.items || !draft.items.length) draft.items = [{ desc: "", qty: 1, price: 0 }];

    fillInputs();
    renderItems();
    renderPreview();
    updateSavedCount();

    bindSeller();
    bindDoc();
    bindItems();

    el.saveBtn.addEventListener("click", saveInvoice);
    el.newBtn.addEventListener("click", function () { startNew(); });
    el.printBtn.addEventListener("click", function () { window.print(); });
    el.printTop.addEventListener("click", function () {
      switchTab("preview");
      setTimeout(function () { window.print(); }, 150);
    });

    el.savedBtn.addEventListener("click", openDrawer);
    el.drawerClose.addEventListener("click", closeDrawer);
    el.drawer.addEventListener("click", function (e) {
      if (e.target === el.drawer) closeDrawer();
    });
    el.savedList.addEventListener("click", function (e) {
      var open = e.target.closest("[data-open]");
      var dup = e.target.closest("[data-dup]");
      var del = e.target.closest("[data-del]");
      if (open) openInvoice(open.getAttribute("data-open"));
      if (dup) duplicateInvoice(dup.getAttribute("data-dup"));
      if (del) deleteInvoice(del.getAttribute("data-del"));
    });
    el.clearAllBtn.addEventListener("click", function () {
      if (!store.invoices.length) { toast("مفيش حاجة تتمسح"); return; }
      if (!window.confirm("هتمسح كل الفواتير المحفوظة (" + store.invoices.length + "). متأكد؟")) return;
      store.invoices = [];
      store.counter = 1;
      saveStore(store);
      renderSaved(); updateSavedCount(); toast("اتمسح الكل");
    });

    el.tabEditor.addEventListener("click", function () { switchTab("editor"); });
    el.tabPreview.addEventListener("click", function () { switchTab("preview"); });

    document.addEventListener("keydown", function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        saveInvoice();
      }
      if (e.key === "Escape" && !el.drawer.hidden) closeDrawer();
    });

    // لو في فاتورة مفتوحة من قبل، السطر ده بيمنع فتح لوحة جديدة فوقها
    if (store.seller.name) el.sellerCard.open = false;
    else el.sellerCard.open = true;
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
