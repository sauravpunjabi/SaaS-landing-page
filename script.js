/* ==========================================================================
   Tally & Thread
   Vanilla JS, no dependencies. Each numbered block stands on its own.
   ========================================================================== */

const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
const finePointer = matchMedia("(hover: hover) and (pointer: fine)");

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (n, min, max) => Math.min(Math.max(n, min), max);

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });
const whole = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

/* Ease a number from its current value to `to`. Safe to call mid-animation:
   it restarts from whatever is on screen, so fast typing never jumps. */
function countTo(el, to, format, duration = 450) {
  const from = el._value ?? to;
  cancelAnimationFrame(el._raf);
  if (reduceMotion.matches || from === to) {
    el._value = to;
    el.textContent = format(to);
    return;
  }
  const start = performance.now();
  const frame = (now) => {
    const t = Math.min((now - start) / duration, 1);
    el._value = from + (to - from) * (1 - (1 - t) ** 3);
    el.textContent = format(el._value);
    if (t < 1) el._raf = requestAnimationFrame(frame);
  };
  el._raf = requestAnimationFrame(frame);
}

/* 1. Header: hides on scroll down, returns on scroll up ------------------- */
{
  const header = $("[data-header]");
  let lastY = scrollY;

  addEventListener("scroll", () => {
    const y = scrollY;
    const delta = y - lastY;
    if (Math.abs(delta) < 6) return; // ignore trackpad jitter
    const hide = delta > 0 && y > header.offsetHeight && !header.contains(document.activeElement);
    header.classList.toggle("is-hidden", hide);
    lastY = y;
  }, { passive: true });

  // Keyboard users tabbing into a hidden header bring it back
  header.addEventListener("focusin", () => header.classList.remove("is-hidden"));
}

/* 2. Mobile menu --------------------------------------------------------
   A modal <dialog> makes the page behind it inert and closes on Esc.
   The keydown handler wraps Tab so focus cycles inside the menu. */
{
  const menu = $("[data-menu]");
  const openBtn = $("[data-menu-open]");
  let restoreFocus = true;

  openBtn.addEventListener("click", () => {
    restoreFocus = true;
    menu.showModal();
    openBtn.setAttribute("aria-expanded", "true");
  });

  $("[data-menu-close]").addEventListener("click", () => menu.close());

  // A menu link closes the menu, the browser scrolls to the section, and
  // keyboard focus moves there too instead of jumping back to the header
  menu.addEventListener("click", (e) => {
    const link = e.target.closest("a[href^='#']");
    if (!link) return;
    restoreFocus = false;
    menu.close();
    const target = document.querySelector(link.hash);
    if (target) {
      target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }
  });

  menu.addEventListener("close", () => {
    openBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus) openBtn.focus();
  });

  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Tab") return;
    const items = $$("a[href], button", menu);
    const first = items[0];
    const last = items.at(-1);
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  // Rotating a phone or widening the window past the breakpoint closes it
  matchMedia("(min-width: 48em)").addEventListener("change", (e) => {
    if (e.matches && menu.open) menu.close();
  });
}

/* 3. Front page: live invoice preview ------------------------------------- */

// Indian invoices print the total in words, grouped in crore, lakh and thousand
const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const below100 = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ""));
const below1000 = (n) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} hundred` : "", below100(n % 100)].filter(Boolean).join(" ");

function inWords(amount) {
  const rupees = Math.floor(amount);
  const paise = Math.round((amount - rupees) * 100);
  const groups = [
    [Math.floor(rupees / 1e7), "crore"],
    [Math.floor(rupees / 1e5) % 100, "lakh"],
    [Math.floor(rupees / 1e3) % 100, "thousand"],
    [rupees % 1000, ""],
  ].filter(([n]) => n).map(([n, unit]) => `${below1000(n)} ${unit}`.trim());
  return `Rupees ${groups.join(" ") || "zero"}${paise ? ` and ${below100(paise)} paise` : ""} only`;
}

{
  const root = $("[data-invoice]");
  const out = Object.fromEntries($$("[data-out]", root).map((el) => [el.dataset.out, el]));
  const client = $("#inv-client");
  const hours = $("#inv-hours");
  const rate = $("#inv-rate");
  const LICENCE = 3200;
  const GST = 0.18;
  let announceTimer;

  const read = (input, max) => clamp(parseFloat(input.value) || 0, 0, max);
  const round2 = (n) => Math.round(n * 100) / 100;

  function render(announce = true) {
    const h = read(hours, 999);
    const r = read(rate, 99999);
    const line = round2(h * r);
    const subtotal = line + LICENCE;
    const gst = round2(subtotal * GST);
    const total = round2(subtotal + gst);

    out.client.textContent = client.value.trim() || "Your client";
    out.calc.textContent = `${h} h × ${inr.format(r)}`;
    countTo(out.line, line, inr.format);
    countTo(out.subtotal, subtotal, inr.format);
    countTo(out.gst, gst, inr.format);
    countTo(out.total, total, inr.format);
    out.words.textContent = inWords(total);

    // One calm announcement after typing settles, not one per keystroke or frame
    clearTimeout(announceTimer);
    if (announce) {
      announceTimer = setTimeout(() => {
        out.announce.textContent = `Total due ${inr.format(total)}`;
      }, 800);
    }
  }

  root.addEventListener("input", () => render());
  render(false); // sync with any values the browser restored on reload
}

/* 4. Ticker: hover pauses in CSS; this button pauses for keyboard and touch */
{
  const marquee = $("[data-marquee]");
  const word = $("[data-marquee-word]");
  $("[data-marquee-toggle]").addEventListener("click", () => {
    word.textContent = marquee.classList.toggle("is-paused") ? "Play" : "Pause";
  });
}

/* 5a. Feature demo: timer ------------------------------------------------ */
{
  const root = $("[data-timer]");
  const display = $("[data-timer-display]", root);
  const label = $("[data-timer-label]", root);
  const today = $("[data-timer-today]", root);
  let startedAt = 0;
  let tick = 0;
  let loggedSec = 3 * 3600 + 25 * 60;

  const pad = (n) => String(n).padStart(2, "0");
  const hms = (s) => `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`;
  // Derived from the clock, so a throttled background tab still counts correctly
  const elapsed = () => Math.floor((Date.now() - startedAt) / 1000);

  $("[data-timer-btn]", root).addEventListener("click", () => {
    const running = root.hasAttribute("data-running");
    if (running) {
      clearInterval(tick);
      loggedSec += elapsed();
      today.textContent = hms(loggedSec);
    } else {
      startedAt = Date.now();
      display.textContent = hms(0);
      tick = setInterval(() => { display.textContent = hms(elapsed()); }, 250);
    }
    root.toggleAttribute("data-running", !running);
    label.textContent = running ? "Start timer" : "Stop timer";
  });
}

/* 5b. Feature demo: currency switch -------------------------------------- */
{
  const root = $("[data-currency]");
  const RATE = 85; // demo rate, shown in the UI

  root.addEventListener("change", (e) => {
    const toUsd = e.target.value === "USD";
    $$("[data-inr]", root).forEach((dd) => {
      const value = Number(dd.dataset.inr);
      dd.textContent = toUsd ? usd.format(value / RATE) : inr.format(value);
      dd.classList.remove("is-swapping");
      void dd.offsetWidth; // restart the CSS animation
      dd.classList.add("is-swapping");
    });
  });
}

/* 5c. Feature demo: drag to reorder --------------------------------------
   Pointer events cover mouse, pen and touch; arrow keys on the handle do the same. */
{
  const list = $("[data-reorder]");
  const status = $("[data-reorder-status]");
  let drag = null;

  const items = () => [...list.children];
  const announce = (item) => {
    const name = $(".reorder__name", item).textContent;
    status.textContent = `${name}, position ${items().indexOf(item) + 1} of ${items().length}.`;
  };
  const moveTo = (item, index) => {
    list.insertBefore(item, items().filter((el) => el !== item)[index] ?? null);
  };

  // FLIP: note where rows are, change the DOM, then animate from old spot to new
  function flip(mutate) {
    const before = new Map(items().map((el) => [el, el.getBoundingClientRect().top]));
    mutate();
    items().forEach((el) => { el.style.transition = "none"; el.style.transform = ""; });
    items().forEach((el) => {
      const dy = before.get(el) - el.getBoundingClientRect().top;
      if (dy) el.style.transform = `translateY(${dy}px)`;
    });
    void list.offsetHeight;
    items().forEach((el) => { el.style.transition = ""; el.style.transform = ""; });
  }

  list.addEventListener("pointerdown", (e) => {
    const handle = e.target.closest(".reorder__handle");
    if (!handle || e.button !== 0) return;
    const item = handle.closest("li");
    const from = items().indexOf(item);
    handle.setPointerCapture(e.pointerId);
    item.classList.add("is-dragging");
    // ponytail: assumes rows share one height, true for these single-line items
    drag = { item, from, to: from, startY: e.clientY, step: item.offsetHeight };
  });

  list.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const { item, from, step } = drag;
    const all = items();
    const dy = clamp(e.clientY - drag.startY, -from * step, (all.length - 1 - from) * step);
    drag.to = from + Math.round(dy / step);
    item.style.transform = `translateY(${dy}px)`;
    all.forEach((el, i) => {
      if (el === item) return;
      let shift = 0;
      if (i > from && i <= drag.to) shift = -step;
      if (i < from && i >= drag.to) shift = step;
      el.style.transform = shift ? `translateY(${shift}px)` : "";
    });
  });

  const drop = () => {
    if (!drag) return;
    const { item, from, to } = drag;
    drag = null;
    item.classList.remove("is-dragging");
    flip(() => moveTo(item, to));
    if (from !== to) announce(item);
  };
  list.addEventListener("pointerup", drop);
  list.addEventListener("pointercancel", drop);

  list.addEventListener("keydown", (e) => {
    const handle = e.target.closest(".reorder__handle");
    const dir = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!handle || !dir) return;
    e.preventDefault();
    const item = handle.closest("li");
    const to = items().indexOf(item) + dir;
    if (to < 0 || to >= items().length) return;
    flip(() => moveTo(item, to));
    handle.focus(); // moving a node in the DOM drops its focus
    announce(item);
  });
}

/* 5d. Feature demo: reminder schedule ------------------------------------ */
{
  const root = $("[data-remind]");
  const strip = $("[data-remind-strip]", root);
  const out = $("[data-remind-out]", root);
  const value = $("[data-remind-days]", root);
  const DUE = new Date(2027, 0, 14);
  const SPAN = 14;
  let days = 3;

  const dayAfterDue = (n) => new Date(DUE.getFullYear(), DUE.getMonth(), DUE.getDate() + n);
  const plural = (n) => `${n} ${n === 1 ? "day" : "days"}`;

  strip.innerHTML = Array.from({ length: SPAN + 1 }, (_, i) => {
    const d = dayAfterDue(i);
    const dow = d.toLocaleDateString("en-GB", { weekday: "narrow" });
    return `<li><span class="remind__dow">${dow}</span>${d.getDate()}</li>`;
  }).join("");

  function render(announce = true) {
    value.textContent = plural(days);
    [...strip.children].forEach((li, i) => {
      li.classList.toggle("is-due", i === 0);
      li.classList.toggle("is-wait", i > 0 && i < days);
      li.classList.toggle("is-reminder", i === days);
    });
    $$("[data-delta]", root).forEach((btn) => {
      const next = days + Number(btn.dataset.delta);
      btn.setAttribute("aria-disabled", String(next < 1 || next > SPAN));
    });
    if (!announce) return;
    const date = dayAfterDue(days).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    out.innerHTML = `Reminder goes to Oxbow &amp; Ash on <span class="num">${date}</span>, <span class="num">${plural(days)}</span> after the due date.`;
  }

  // aria-disabled instead of disabled, so focus is not lost at the ends of the range
  root.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-delta]");
    if (!btn || btn.getAttribute("aria-disabled") === "true") return;
    days += Number(btn.dataset.delta);
    render();
  });

  render(false);
}

/* 6. How it works: rail fill follows scroll position ---------------------- */
{
  const body = $("[data-steps]");
  const steps = $$(".step", body);
  let queued = false;

  function update() {
    queued = false;
    const box = body.getBoundingClientRect();
    const line = innerHeight * 0.6; // the fill tracks a line 60% down the viewport
    const progress = reduceMotion.matches ? 1 : clamp((line - box.top) / box.height, 0, 1);
    const filled = progress * box.height;
    body.style.setProperty("--progress", progress.toFixed(4));
    steps.forEach((step) => {
      step.classList.toggle("is-active", step.getBoundingClientRect().top - box.top + 24 <= filled);
    });
  }

  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(update);
  };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  reduceMotion.addEventListener("change", queue);
  update();
}

/* 7. Pricing: monthly / yearly ------------------------------------------- */
{
  const tiers = $("[data-pricing]");
  const amounts = $$("[data-monthly]", tiers);
  const notes = $$("[data-note-monthly]", tiers);
  const formatPrice = (n) => whole.format(n);

  amounts.forEach((el) => { el._value = Number(el.dataset.monthly); });

  document.addEventListener("change", (e) => {
    if (e.target.name !== "billing") return;
    const yearly = e.target.value === "yearly";
    amounts.forEach((el) => countTo(el, Number(yearly ? el.dataset.yearly : el.dataset.monthly), formatPrice, 500));
    notes.forEach((el) => { el.textContent = yearly ? el.dataset.noteYearly : el.dataset.noteMonthly; });
  });
}

/* 8. Accordions: FAQ (one open at a time) and the mobile footer ----------- */
$$("[data-accordion]").forEach((group) => {
  const single = group.dataset.accordion === "single";
  group.addEventListener("click", (e) => {
    const btn = e.target.closest(".acc-btn");
    if (!btn) return;
    const open = btn.getAttribute("aria-expanded") !== "true";
    if (single && open) {
      $$(".acc-btn[aria-expanded='true']", group).forEach((b) => b.setAttribute("aria-expanded", "false"));
    }
    btn.setAttribute("aria-expanded", String(open)); // CSS opens the panel from this
  });
});

/* 9. Signup: inline validation, then a success state --------------------- */
{
  const form = $("[data-signup]");
  const input = $("#signup-email");
  const error = $("#signup-error");
  const success = $("[data-signup-success]");
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  let touched = false;

  function validate() {
    const v = input.value.trim();
    let msg = "";
    if (!v) msg = "Enter your email address.";
    else if (!EMAIL.test(v)) msg = "That address looks incomplete. Try name@studio.in.";
    error.textContent = msg;
    input.setAttribute("aria-invalid", String(Boolean(msg)));
    return !msg;
  }

  // Judge on blur, then live while they fix it; never shout mid-typing on first entry
  input.addEventListener("blur", () => {
    if (!input.value.trim()) return;
    touched = true;
    validate();
  });
  input.addEventListener("input", () => { if (touched) validate(); });

  form.addEventListener("submit", (e) => {
    e.preventDefault(); // fictional product: nothing is sent anywhere
    touched = true;
    if (!validate()) {
      input.focus();
      return;
    }
    $("[data-signup-email]", success).textContent = input.value.trim();
    form.hidden = true;
    success.hidden = false;
    success.focus();
  });
}

/* 10. Scroll reveal: 12px rise and fade, 60ms stagger within each batch ---- */
{
  const targets = $$("[data-reveal]");
  if (reduceMotion.matches || !("IntersectionObserver" in window)) {
    targets.forEach((el) => el.classList.add("is-in"));
  } else {
    const io = new IntersectionObserver((entries) => {
      entries.filter((entry) => entry.isIntersecting).forEach((entry, i) => {
        entry.target.style.setProperty("--reveal-delay", `calc(var(--stagger) * ${i})`);
        entry.target.classList.add("is-in");
        io.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    targets.forEach((el) => io.observe(el));
  }
}

/* 11. Magnetic primary buttons: fine pointers only, off for reduced motion */
$$("[data-magnetic]").forEach((btn) => {
  btn.addEventListener("pointermove", (e) => {
    if (!finePointer.matches || reduceMotion.matches) return;
    const box = btn.getBoundingClientRect();
    // getBoundingClientRect includes the current pull, so take it back out
    const mx = parseFloat(btn.style.getPropertyValue("--mx")) || 0;
    const my = parseFloat(btn.style.getPropertyValue("--my")) || 0;
    const x = e.clientX - (box.left - mx + box.width / 2);
    const y = e.clientY - (box.top - my + box.height / 2);
    btn.style.setProperty("--mx", `${(x * 0.15).toFixed(2)}px`);
    btn.style.setProperty("--my", `${(y * 0.3).toFixed(2)}px`);
  });
  btn.addEventListener("pointerleave", () => {
    btn.style.removeProperty("--mx");
    btn.style.removeProperty("--my");
  });
});
