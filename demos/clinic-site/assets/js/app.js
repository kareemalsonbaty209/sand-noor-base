/* عيادة د. سلمى شريف — سكربت الواجهة
   كل حاجة بتشتغل في المتصفح، من غير سيرفر ولا مكتبات خارجية. */
(function () {
  "use strict";

  var CLINIC_WHATSAPP = "201005550199"; // 0100 555 0199 بصيغة دولية
  var CLINIC_PHONE_DISPLAY = "0100 555 0199";

  /* مواعيد العمل: getDay() => 0 الأحد ... 6 السبت */
  var HOURS = {
    0: { open: 12 * 60, close: 21 * 60, label: "الأحد" },
    1: { open: 12 * 60, close: 21 * 60, label: "الاتنين" },
    2: { open: 12 * 60, close: 21 * 60, label: "الثلاثاء" },
    3: { open: 12 * 60, close: 21 * 60, label: "الأربع" },
    4: { open: 12 * 60, close: 18 * 60, label: "الخميس" },
    5: null,
    6: { open: 12 * 60, close: 21 * 60, label: "السبت" }
  };
  var DAY_NAMES = ["الأحد", "الاتنين", "الثلاثاء", "الأربع", "الخميس", "الجمعة", "السبت"];
  var MONTH_NAMES = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو",
    "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

  function pad(n) { return n < 10 ? "0" + n : String(n); }

  function timeLabel(minutes) {
    var h = Math.floor(minutes / 60);
    var m = minutes % 60;
    var suffix = h >= 12 ? "م" : "ص";
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ":" + pad(m) + " " + suffix;
  }

  function dateLabel(d) {
    return DAY_NAMES[d.getDay()] + " " + d.getDate() + " " + MONTH_NAMES[d.getMonth()];
  }

  /* ---------- حالة العيادة الآن ---------- */
  function clinicState(now) {
    var today = HOURS[now.getDay()];
    var mins = now.getHours() * 60 + now.getMinutes();
    if (!today) return { open: false, note: "الجمعة أجازة — بنستقبلك من السبت" };
    if (mins < today.open) return { open: false, note: "بنفتح النهاردة " + timeLabel(today.open) };
    if (mins >= today.close) return { open: false, note: "قفلنا النهاردة — بنفتح بكرة " + timeLabel(today.open) };
    return { open: true, note: "بنقفل النهاردة " + timeLabel(today.close) };
  }

  /* ---------- أقرب ميعاد متاح (كل نص ساعة) ---------- */
  function nextAvailableSlot(now) {
    var probe = new Date(now.getTime());
    for (var day = 0; day < 8; day++) {
      var hours = HOURS[probe.getDay()];
      if (hours) {
        var start = hours.open;
        if (day === 0) {
          // لازم يكون في وقت كافي قبل الميعاد (45 دقيقة)
          var earliest = probe.getHours() * 60 + probe.getMinutes() + 45;
          start = Math.max(start, Math.ceil(earliest / 30) * 30);
        }
        for (var t = start; t <= hours.close - 30; t += 30) {
          if (day === 0 && t < probe.getHours() * 60 + probe.getMinutes() + 45) continue;
          return { minutes: t, date: new Date(probe.getTime()), sameDay: day === 0 };
        }
      }
      probe.setDate(probe.getDate() + 1);
      probe.setHours(0, 0, 0, 0);
    }
    return null;
  }

  function renderStatus() {
    var statusEl = document.getElementById("openStatus");
    var noteEl = document.getElementById("openNote");
    var slotEl = document.getElementById("nextSlot");
    var slotDay = document.getElementById("nextSlotDay");
    var slotSub = document.getElementById("nextSlotSub");
    if (!statusEl) return;

    var now = new Date();
    var state = clinicState(now);
    statusEl.textContent = state.open ? "مفتوح الآن" : "مقفول الآن";
    statusEl.setAttribute("data-state", state.open ? "open" : "closed");
    noteEl.textContent = state.note;

    var slot = nextAvailableSlot(now);
    if (slot) {
      var when;
      var tomorrow = new Date(now.getTime() + 86400000);
      if (slot.sameDay) when = "النهاردة";
      else if (slot.date.getDate() === tomorrow.getDate() && slot.date.getMonth() === tomorrow.getMonth()) when = "بكرة";
      else when = dateLabel(slot.date);
      slotEl.removeAttribute("dir");
      slotEl.textContent = timeLabel(slot.minutes);
      slotDay.textContent = when;
      slotSub.textContent = "آخر ميعاد بنحجز عليه قبل الغلق بنص ساعة";
    } else {
      slotEl.setAttribute("dir", "ltr");
      slotEl.textContent = CLINIC_PHONE_DISPLAY;
      slotDay.textContent = "كلّمنا وهنظبطك";
      slotSub.textContent = "المواعيد قريبة، وبنحاول ندخّلك في نفس اليوم";
    }
  }

  /* ---------- قائمة الموبايل ---------- */
  function initMenu() {
    var btn = document.getElementById("menuBtn");
    var nav = document.getElementById("nav");
    if (!btn || !nav) return;

    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", open ? "false" : "true");
      btn.setAttribute("aria-label", open ? "فتح القائمة" : "غلق القائمة");
      nav.classList.toggle("is-open", !open);
    });

    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        btn.setAttribute("aria-expanded", "false");
        nav.classList.remove("is-open");
      }
    });
  }

  /* ---------- الحجز ---------- */
  function initBooking() {
    var form = document.getElementById("bookingForm");
    if (!form) return;

    var dateInput = document.getElementById("date");
    var today = new Date();
    dateInput.min = today.getFullYear() + "-" + pad(today.getMonth() + 1) + "-" + pad(today.getDate());

    function setError(name, message) {
      var box = form.querySelector('.error[data-for="' + name + '"]');
      var input = form.elements[name];
      if (box) box.textContent = message || "";
      if (input) {
        if (message) input.setAttribute("aria-invalid", "true");
        else input.removeAttribute("aria-invalid");
      }
    }

    function clearErrors() {
      ["name", "phone", "service", "date", "time"].forEach(function (n) { setError(n, ""); });
    }

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      clearErrors();

      var name = form.elements.name.value.trim();
      var phoneRaw = form.elements.phone.value.trim();
      var phone = phoneRaw.replace(/[\s\-()]/g, "");
      var service = form.elements.service.value;
      var dateValue = form.elements.date.value;
      var time = form.elements.time.value;
      var notes = form.elements.notes.value.trim();
      var firstBad = null;

      if (name.length < 2) { setError("name", "اكتب اسمك بالكامل عشان نعرف نسجله"); firstBad = firstBad || "name"; }
      if (!/^01[0125][0-9]{8}$/.test(phone)) { setError("phone", "رقم الموبايل لازم يكون 11 رقم ويبدأ بـ 01"); firstBad = firstBad || "phone"; }
      if (!service) { setError("service", "اختار الخدمة اللي محتاجها"); firstBad = firstBad || "service"; }
      if (!dateValue) {
        setError("date", "اختار اليوم اللي يناسبك");
        firstBad = firstBad || "date";
      } else {
        var chosen = new Date(dateValue + "T12:00:00");
        var todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        if (chosen < todayStart) {
          setError("date", "اليوم ده عدّى، اختار يوم جاي");
          firstBad = firstBad || "date";
        } else if (chosen.getDay() === 5) {
          setError("date", "الجمعة العيادة مغلقة، اختار يوم تاني");
          firstBad = firstBad || "date";
        }
      }
      if (!time) { setError("time", "اختار الميعاد اللي يريحك"); firstBad = firstBad || "time"; }

      if (firstBad) {
        var el = form.elements[firstBad];
        if (el && el.focus) el.focus();
        return;
      }

      var chosenDate = new Date(dateValue + "T12:00:00");
      var lines = [
        "السلام عليكم، عايز أحجز ميعاد في عيادة د. سلمى شريف.",
        "الاسم: " + name,
        "رقم الموبايل: " + phone,
        "الخدمة: " + service,
        "اليوم المفضل: " + dateLabel(chosenDate) + " (" + dateValue + ")",
        "الميعاد: " + time
      ];
      if (notes) lines.push("ملاحظات: " + notes);
      lines.push("— الرسالة دي جاية من موقع العيادة");

      var message = lines.join("\n");
      var preview = document.getElementById("preview");
      var previewText = document.getElementById("previewText");
      previewText.textContent = message;
      preview.hidden = false;

      var url = "https://wa.me/" + CLINIC_WHATSAPP + "?text=" + encodeURIComponent(message);
      window.open(url, "_blank", "noopener");
    });
  }

  /* ---------- ظهور تدريجي ---------- */
  function initReveal() {
    var targets = document.querySelectorAll(".card, .steps li, .quotes figure, .hero-card, .map-card, .booking-form");
    if (!("IntersectionObserver" in window)) return;
    targets.forEach(function (el) { el.classList.add("reveal"); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
    targets.forEach(function (el) { io.observe(el); });
  }

  renderStatus();
  initMenu();
  initBooking();
  initReveal();
  window.setInterval(renderStatus, 60000);
})();
