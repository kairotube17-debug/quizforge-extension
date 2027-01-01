/**
 * QuizForge Full-Page Web App Logic
 * Uses chrome.storage.local for subjects, quizzes, wrongBank, and pendingQuiz.
 */

(() => {
  const isExtension = typeof chrome !== "undefined" && !!(chrome.storage && chrome.storage.local);
  const parseQuizJson = globalThis.QuizForgeParser.parseQuizJson;
  const syncMerge = globalThis.QuizForgeSyncMerge;
  const coreState = globalThis.QuizForgeCoreState;

  function stripTfPrefix(text) {
    return String(text ?? "").replace(/^(?:true\s*(?:or|\/)\s*false|t\s*\/\s*f)\s*[:\-–—.]\s*/i, "");
  }

  const STORAGE_KEYS = {
    SUBJECTS: "subjects",
    PENDING_QUIZ: "pendingQuiz",
    ACTIVE_SESSION: "activeSession",
    AUTO_BACKUP: "autoBackupEnabled",
    GIST_ID: "gistId",
    GITHUB_TOKEN: "githubToken",
    DELETED_QUIZ_IDS: "deletedQuizIds",
    DELETED_SUBJECT_IDS: "deletedSubjectIds",
    SYNC_DEVICE_ACKS: "syncDeviceAcks",
    ACTIVE_SESSION_UPDATED_AT: "activeSessionUpdatedAt"
  };

  const THEME_STORAGE_KEY = "quizforge_theme";
  const STREAK_SETTINGS_KEY = "quizforge_streak_settings";

  const THEMES = [
    { id: "midnight", name: "Midnight", desc: "Default", bg: "#131417", surface: "#1B1D22", raised: "#24272E", primary: "#0099FF", text: "#FFFFFF", metaColor: "#1B1D22" },
    { id: "oled", name: "True OLED", desc: "Pure black", bg: "#000000", surface: "#0D0E11", raised: "#16181D", primary: "#0A84FF", text: "#FFFFFF", metaColor: "#000000" },
    { id: "nordic", name: "Nordic Slate", desc: "Cool slate", bg: "#0F172A", surface: "#162033", raised: "#1E293B", primary: "#38BDF8", text: "#F1F5F9", metaColor: "#162033" },
    { id: "forest", name: "Forest Focus", desc: "Calm pine", bg: "#0E1512", surface: "#141E1A", raised: "#1C2923", primary: "#34D399", text: "#ECFDF5", metaColor: "#141E1A" },
    { id: "he-slide", name: "H&E Slide", desc: "Slate indigo", bg: "#15142B", surface: "#1F1D3A", raised: "#292749", primary: "#9D92FF", text: "#EEEDF8", metaColor: "#1F1D3A" },
    { id: "light", name: "Paper Light", desc: "Warm daylight", bg: "#F5F2EC", surface: "#FFFFFF", raised: "#ECE7DD", primary: "#1D4ED8", text: "#1C1917", metaColor: "#FFFFFF" }
  ];

  function getSavedTheme() {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (THEMES.some((t) => t.id === saved)) return saved;
    } catch {}
    return "midnight";
  }

  function applyTheme(themeId, { persist = true } = {}) {
    const theme = THEMES.find((t) => t.id === themeId) || THEMES[0];
    document.documentElement.dataset.theme = theme.id;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme.metaColor);
    if (persist) {
      try { window.localStorage.setItem(THEME_STORAGE_KEY, theme.id); } catch {}
    }
    const grid = document.getElementById("theme-picker-grid");
    if (grid) {
      grid.querySelectorAll(".theme-option").forEach((card) => {
        const active = card.dataset.themeId === theme.id;
        card.classList.toggle("is-active", active);
        card.setAttribute("aria-checked", String(active));
      });
    }
  }

  const StreakSettings = (() => {
    const skApi = typeof globalThis !== "undefined" ? globalThis.QuizForgeStreakAnimations : null;
    const normStyle = (v) => (skApi ? skApi.normalizeStreakStyle(v) : (typeof v === "string" ? v : "coin-block"));
    const defaultStyle = () => (skApi ? skApi.DEFAULT_STYLE : "coin-block");
    const systemReduced = () => {
      try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; }
    };
    const defaults = () => ({
      enabled: true,
      showChip: true,
      sound: true,
      fullscreen: true,
      reducedMotion: systemReduced(),
      style: defaultStyle()
    });
    let current = defaults();
    function load() {
      const d = defaults();
      try {
        const raw = window.localStorage.getItem(STREAK_SETTINGS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            current = {
              enabled: typeof parsed.enabled === "boolean" ? parsed.enabled : d.enabled,
              showChip: typeof parsed.showChip === "boolean" ? parsed.showChip : d.showChip,
              sound: typeof parsed.sound === "boolean" ? parsed.sound : d.sound,
              fullscreen: typeof parsed.fullscreen === "boolean" ? parsed.fullscreen : d.fullscreen,
              reducedMotion: typeof parsed.reducedMotion === "boolean" ? parsed.reducedMotion : d.reducedMotion,
              style: normStyle(parsed.style)
            };
            return current;
          }
        }
      } catch {}
      current = d;
      return current;
    }
    function save() {
      try { window.localStorage.setItem(STREAK_SETTINGS_KEY, JSON.stringify(current)); } catch {}
    }
    function update(patch) {
      const next = { ...current, ...patch };
      if (Object.prototype.hasOwnProperty.call(patch, "style")) {
        next.style = normStyle(patch.style);
      }
      current = next;
      save();
      return current;
    }
    return { load, get: () => current, update };
  })();

  /* ========== Ember Streak System ========== */
  const Streak = (() => {
    const layer = document.getElementById("sk-layer");
    const canvas = document.getElementById("sk-fx");
    const ctx = canvas ? canvas.getContext("2d") : null;
    const TIERS = [5, 10, 20, 30];
    const PALETTE = {
      5:  ["#FFB020", "#FF8A00", "#FFE066", "#fff"],
      10: ["#FF6B2C", "#FF3B1F", "#FFC23D", "#fff"],
      20: ["#FF3D7F", "#FF7A45", "#FFD65A", "#0099FF", "#fff"],
      30: ["#7DD3FC", "#8B7CFF", "#FFD65A", "#FF5CA8", "#4ADE80", "#fff"]
    };
    const LINES = {
      5:  ["Warming up nicely.", "Good rhythm. Keep it.", "That's clicking now."],
      10: ["Ten straight. This is sticking.", "You're cooking.", "Double digits, no misses."],
      20: ["Twenty without a miss. Seriously sharp.", "You know this material."],
      30: ["Thirty in a row. That is mastery.", "A flawless thirty. Take a bow."]
    };
    const pick = (a) => a[Math.random() * a.length | 0];
    const cfg = () => StreakSettings.get();

    let uid = 0;
    function ember(tier, cls = "") {
      const g = "em" + (++uid);
      const [top, bottom, core] = {
        5:  ["#FFC93D", "#FF7A00", "#FFE9A3"],
        10: ["#FF9B2F", "#F0361D", "#FFD36B"],
        20: ["#FF7A45", "#E11D74", "#FFC1A1"],
        30: ["#8EE3FF", "#5B3DF5", "#E6F7FF"]
      }[tier];
      const ink = "#2a1020";
      const eyes = {
        5:  `<circle cx="46" cy="87" r="9" fill="#fff"/><circle cx="74" cy="87" r="9" fill="#fff"/><circle cx="47" cy="88" r="4.8" fill="${ink}"/><circle cx="75" cy="88" r="4.8" fill="${ink}"/><circle cx="49" cy="85" r="2" fill="#fff"/><circle cx="77" cy="85" r="2" fill="#fff"/>`,
        10: `<rect x="27" y="77" width="28" height="19" rx="6" fill="${ink}"/><rect x="65" y="77" width="28" height="19" rx="6" fill="${ink}"/><rect x="53" y="81" width="14" height="5" rx="2" fill="${ink}"/><path d="M33 82l8 0-5 9zM71 82l8 0-5 9z" fill="#fff" opacity=".6"/>`,
        20: `<path d="M37 90q9-13 18 0M65 90q9-13 18 0" fill="none" stroke="${ink}" stroke-width="5.5" stroke-linecap="round"/>`,
        30: `<circle cx="46" cy="87" r="10.5" fill="#fff"/><circle cx="74" cy="87" r="10.5" fill="#fff"/><circle cx="47" cy="88" r="5.5" fill="${ink}"/><circle cx="75" cy="88" r="5.5" fill="${ink}"/><circle cx="49.5" cy="84.5" r="2.4" fill="#fff"/><circle cx="77.5" cy="84.5" r="2.4" fill="#fff"/>`
      }[tier];
      const mouth = tier === 5
        ? `<path d="M50 105q10 9 20 0" fill="none" stroke="${ink}" stroke-width="4.5" stroke-linecap="round"/>`
        : `<path d="M44 103h32q-3 20-16 20t-16-20z" fill="${ink}"/><path d="M52 118q8-7 16 0q-8 6-16 0z" fill="#FF7B8E"/>`;
      const feet = `<ellipse cx="46" cy="141" rx="11" ry="6" fill="${bottom}"/><ellipse cx="74" cy="141" rx="11" ry="6" fill="${bottom}"/>`;
      const arms = tier >= 20
        ? `<path d="M18 100Q-2 88 5 64M102 100q20-12 13-36" fill="none" stroke="${bottom}" stroke-width="11" stroke-linecap="round"/>`
        : "";
      const crown = tier === 30
        ? `<path d="M32 40l-4-28 18 13 14-23 14 23 18-13-4 28z" fill="#FFD65A" stroke="#B7791F" stroke-width="3" stroke-linejoin="round"/><circle cx="60" cy="27" r="4" fill="#FF5CA8"/>`
        : "";
      return `<svg class="sk-ember ${cls}" viewBox="0 0 120 150" aria-hidden="true">
        <defs><linearGradient id="${g}" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>
        ${feet}${arms}<g class="flame"><path fill="url(#${g})" d="M62 8C65 32 88 40 91 60c7-4 9-11 9-17 11 13 16 32 14 52-3 30-26 45-54 45S9 125 7 96C6 77 15 61 28 50c0 9 4 16 10 18C32 42 46 21 62 8z"/></g>
        <path class="core" fill="${core}" opacity=".9" d="M60 60c9 17 34 28 34 50 0 16-15 26-34 26s-34-10-34-26c0-22 25-33 34-50z"/>
        <g class="eyes">${eyes}</g>${mouth}${crown}</svg>`;
    }

    /* ---- particles ---- */
    let parts = [], raf = 0, last = 0;
    function size() {
      if (!canvas || !ctx) return;
      const d = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = window.innerWidth * d;
      canvas.height = window.innerHeight * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.imageSmoothingEnabled = true;
    }
    window.addEventListener("resize", size);
    size();

    function burst(x, y, n, colors, { speed = 9, angle = -Math.PI / 2, spread = Math.PI * 2, gravity = 0.25, life = 80, spark = false } = {}) {
      if (!ctx || cfg().reducedMotion) return;
      if (window.innerWidth < 640) n = Math.round(n * 0.6);
      for (let i = 0; i < n; i++) {
        const a = angle + (Math.random() - 0.5) * spread;
        const v = speed * (0.35 + Math.random() * 0.65);
        parts.push({
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: gravity,
          life: life * (0.6 + Math.random() * 0.6), age: 0,
          r: spark ? 2 + Math.random() * 2 : 4 + Math.random() * 5,
          rot: Math.random() * 6, spin: (Math.random() - 0.5) * 0.35, c: pick(colors), spark
        });
      }
      if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
    }

    function tick(now) {
      if (!ctx) { raf = 0; return; }
      const k = Math.min(3, (now - last) / 16.67);
      last = now;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      parts = parts.filter((p) => (p.age += k) < p.life && p.y < window.innerHeight + 30);
      for (const p of parts) {
        p.vx *= Math.pow(0.975, k);
        p.vy = p.vy * Math.pow(0.975, k) + p.g * k;
        p.x += p.vx * k;
        p.y += p.vy * k;
        p.rot += p.spin * k;
        ctx.globalAlpha = Math.min(1, (p.life - p.age) / 20);
        ctx.fillStyle = ctx.strokeStyle = p.c;
        if (p.spark) {
          ctx.lineWidth = p.r;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 2.5, p.y - p.vy * 2.5);
          ctx.stroke();
        } else {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.cos(p.age * 0.2 + p.rot));
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2, 3);
          else ctx.rect(-p.r, -p.r * 0.6, p.r * 2, p.r * 1.2);
          ctx.fill();
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      raf = parts.length ? requestAnimationFrame(tick) : 0;
    }

    /* ---- synthesized sound (no external files) ---- */
    let ac = null, master = null, live = [];
    function audio() {
      try {
        if (!ac) {
          const A = window.AudioContext || window.webkitAudioContext;
          if (!A) return null;
          ac = new A();
          master = ac.createGain();
          master.gain.value = 0.5;
          master.connect(ac.destination);
        }
        if (ac.state === "suspended") ac.resume().catch(() => {});
        return ac;
      } catch {
        return null;
      }
    }
    function note(f, at, dur, vol = 0.18, type = "triangle") {
      const s = cfg();
      if (!s.enabled || !s.sound) return;
      const ctxAudio = audio();
      if (!ctxAudio || !master) return;
      try {
        const t = ctxAudio.currentTime + at;
        const o = ctxAudio.createOscillator();
        const g = ctxAudio.createGain();
        o.type = type;
        o.frequency.value = f;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.001, t + dur);
        o.connect(g).connect(master);
        o.onended = () => { live = live.filter((x) => x !== o); };
        o.start(t);
        o.stop(t + dur + 0.05);
        live.push(o);
      } catch {}
    }
    function hush() {
      live.forEach((o) => { try { o.stop(); } catch {} });
      live = [];
    }
    const SOUNDS = {
      ding: () => { note(880, 0, 0.16, 0.08, "sine"); note(1318, 0.06, 0.22, 0.07, "sine"); },
      miss: () => note(220, 0, 0.22, 0.07, "sine"),
      5:  () => [659, 880, 1109].forEach((f, i) => note(f, i * 0.08, 0.32)),
      10: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => note(f, i * 0.075, 0.35)); note(262, 0, 0.6, 0.12, "sine"); },
      20: () => {
        [392, 523, 659, 784].forEach((f, i) => note(f, i * 0.11, 0.25));
        [523, 659, 784, 1047].forEach((f) => note(f, 0.55, 1, 0.11));
        note(131, 0.55, 0.9, 0.2, "sine");
      },
      30: () => {
        [[523, 0], [523, 0.14], [523, 0.28], [659, 0.42], [784, 0.66], [659, 0.84]].forEach(([f, t]) => note(f, t, 0.22, 0.16, "triangle"));
        [523, 784, 1047, 1319].forEach((f) => note(f, 1.05, 1.8, 0.11));
        note(98, 1.05, 1.6, 0.25, "sine");
        [1568, 2093, 2637, 3136, 2637, 3136].forEach((f, i) => note(f, 1.35 + i * 0.09, 0.3, 0.05, "sine"));
      }
    };

    /* ---- animation helpers ---- */
    let timers = [], anims = [], open = null;
    let lastPlayedStyle = null, activeAnimHandle = null, previewTimer = 0;
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));
    function anim(target, frames, o) {
      if (!target || typeof target.animate !== "function") return null;
      const a = target.animate(frames, { fill: "both", ...o });
      anims.push(a);
      return a;
    }
    function clear() {
      if (previewTimer) { clearTimeout(previewTimer); previewTimer = 0; }
      if (activeAnimHandle && typeof activeAnimHandle.cancel === "function") {
        const handle = activeAnimHandle;
        activeAnimHandle = null;
        handle.cancel();
      }
      timers.forEach(clearTimeout);
      timers = [];
      anims.forEach((a) => { try { a.cancel(); } catch {} });
      anims = [];
      hush();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      parts = [];
      if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      if (layer) layer.replaceChildren();
      open = null;
    }
    const popIn = (target, delay = 0, duration = 450) => anim(
      target,
      cfg().reducedMotion
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: "scale(.3)" }, { opacity: 1, transform: "scale(1.15)", offset: 0.65 }, { opacity: 1, transform: "scale(1)" }],
      { duration, delay, easing: "ease-out" }
    );
    const hop = (node, from = 150, delay = 0) => anim(
      node,
      cfg().reducedMotion
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { opacity: 0, transform: `translateY(${from}px) scale(.86,1.14)` },
            { opacity: 1, transform: "translateY(-16px) scale(.94,1.08)", offset: 0.56 },
            { opacity: 1, transform: "translateY(4px) scale(1.1,.9)", offset: 0.78 },
            { opacity: 1, transform: "none" }
          ],
      { duration: 640, delay, easing: "cubic-bezier(.22,1,.36,1)" }
    );
    function el(html) {
      const t = document.createElement("template");
      t.innerHTML = html.trim();
      return t.content.firstChild;
    }

    function cardGlow(color, pulses) {
      const card = document.getElementById("question-card");
      if (!card || card.getBoundingClientRect().height === 0) return;
      anim(
        card,
        [{ boxShadow: "0 0 0 0 transparent" }, { boxShadow: `0 0 0 3px ${color}, 0 0 46px ${color}88` }, { boxShadow: "0 0 0 0 transparent" }],
        { duration: 600, iterations: pulses, fill: "none" }
      );
    }

    function navWave(indices, color) {
      if (cfg().reducedMotion || !Array.isArray(indices) || !indices.length) return;
      const buttons = document.querySelectorAll(".question-map button");
      indices.forEach((qIdx, i) => {
        const b = buttons[qIdx];
        if (!b) return;
        anim(
          b,
          [{ transform: "none" }, { transform: "translateY(-10px) scale(1.15)", background: color, color: "#fff" }, { transform: "none" }],
          { duration: 380, delay: i * 45, fill: "none" }
        );
      });
    }

    function bannerHeading(tier) {
      if (tier === 5) return "5 in a row!";
      if (tier === 10) return "10 in a row. On fire!";
      if (tier === 20) return "20 in a row. Unstoppable!";
      return "30 in a row. Legendary!";
    }

    function banner(tier, indices = []) {
      if (!layer) return;
      const calm = cfg().reducedMotion;
      const c = PALETTE[tier][0];
      const b = el(`<div class="sk-banner sk-t${tier}" style="--c:${c}">${ember(tier)}<div class="sk-bubble"><div class="t">${bannerHeading(tier)}</div><div class="s">${pick(LINES[tier])}</div></div></div>`);
      layer.append(b);
      const mascot = b.querySelector("svg");
      const bubble = b.querySelector(".sk-bubble");

      const life = tier === 5 ? 2400 : tier === 10 ? 3100 : 3400;
      hop(mascot, 150, 0);
      popIn(bubble, 380, 320);

      later(() => {
        anim(
          b,
          calm
            ? [{ opacity: 1 }, { opacity: 0 }]
            : [{ opacity: 1, transform: "translateY(0)" }, { opacity: 0, transform: "translateY(28px)" }],
          { duration: 320, easing: "ease-in" }
        );
      }, life - 320);

      cardGlow(c, tier === 5 ? 1 : 2);
      navWave(indices, c);
      later(() => {
        const r = mascot.getBoundingClientRect();
        const y = r.top + r.height * 0.45;
        if (tier === 5) {
          burst(r.left + r.width / 2, y, 20, PALETTE[5], { speed: 7, spark: true, gravity: 0.12, life: 36 });
        } else {
          burst(r.left + 12, y, tier >= 20 ? 70 : 52, PALETTE[tier], { speed: 12, angle: -2.2, spread: 1.5, life: 74 });
          burst(r.right - 12, y, tier >= 20 ? 70 : 52, PALETTE[tier], { speed: 12, angle: -0.94, spread: 1.5, life: 74 });
        }
      }, 260);
      later(() => b.remove(), life);
    }

    function stage(tier) {
      if (!layer) return;
      const calm = cfg().reducedMotion;
      const big = tier === 30;
      const s = el(`<div class="sk-stage sk-t${tier}" role="dialog" aria-label="${tier} correct in a row">
        ${big && !calm ? '<div class="sk-rays"></div><div class="sk-ring" style="color:#7DD3FC"></div><div class="sk-ring" style="color:#FFD65A"></div><div class="sk-ring" style="color:#FF5CA8"></div>' : ""}
        ${ember(tier, "hero")}
        <div class="sk-num">${calm ? tier : 0}</div>
        <div class="sk-title">${big ? "LEGENDARY!" : "Unstoppable!"}</div>
        <div class="sk-bubble"><div class="s">${pick(LINES[tier])}</div></div>
        <button type="button" class="sk-go">Keep going</button>
        <div class="sk-hint">Tap anywhere or press any key to skip</div></div>`);
      layer.append(s);
      const q = (x) => s.querySelector(x);
      const hero = q(".hero");
      const num = q(".sk-num");
      const born = performance.now();

      open = {
        el: s,
        born,
        close() {
          if (!open) return;
          open = null;
          timers.forEach(clearTimeout);
          timers = [];
          anims.forEach((a) => { try { a.cancel(); } catch {} });
          anims = [];
          hush();
          if (raf) { cancelAnimationFrame(raf); raf = 0; }
          parts = [];
          if (ctx) ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
          s.style.pointerEvents = "none";
          const fade = s.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: "both" });
          fade.onfinish = () => s.remove();
        }
      };

      s.addEventListener("click", () => { if (open && performance.now() - born > 450) open.close(); });
      anim(s, [{ opacity: 0 }, { opacity: 1 }], { duration: big ? 380 : 250 });

      hop(hero, 420, big ? 250 : 0);
      popIn(num, big ? 650 : 350);
      popIn(q(".sk-title"), big ? 1050 : 750);
      popIn(q(".sk-bubble"), big ? 1350 : 950, 360);
      popIn(q(".sk-go"), big ? 1700 : 1100);

      if (!calm) {
        const from = big ? 650 : 350;
        const dur = big ? 650 : 500;
        for (let i = 1; i <= tier; i++) {
          later(() => { num.textContent = String(i); }, from + dur * Math.sqrt(i / tier));
        }
        const corners = (n, colors) => {
          burst(0, window.innerHeight, n, colors, { speed: window.innerHeight / 34 + 6, angle: -1.15, spread: 0.7, gravity: 0.28, life: 130 });
          burst(window.innerWidth, window.innerHeight, n, colors, { speed: window.innerHeight / 34 + 6, angle: -1.99, spread: 0.7, gravity: 0.28, life: 130 });
        };
        later(() => corners(big ? 120 : 90, PALETTE[tier]), big ? 1050 : 650);
        for (let i = 0; i < (big ? 26 : 14); i++) {
          later(() => burst(Math.random() * window.innerWidth, window.innerHeight + 10, 3, PALETTE[tier], { speed: 9, spread: 0.5, gravity: -0.04, life: 90, spark: true }), 300 + i * 150);
        }
        if (big) {
          s.querySelectorAll(".sk-ring").forEach((r, i) =>
            anim(r, [{ opacity: 0.9, transform: "scale(.3)" }, { opacity: 0, transform: "scale(9)" }],
              { duration: 900, delay: 700 + i * 170, fill: "none", easing: "ease-out" })
          );
          later(() => anim(s, [0, -9, 8, -6, 5, -2, 0].map((x) => ({ translate: `${x}px ${-x / 2}px` })), { duration: 450, fill: "none" }), 660);
          [1250, 1650, 2050, 2500, 2950, 3500].forEach((t, i) =>
            later(() => burst(window.innerWidth * (i % 2 ? 0.78 : 0.22) + (Math.random() - 0.5) * 90, window.innerHeight * (0.16 + Math.random() * 0.3), 60, [pick(PALETTE[30]), "#fff"], { speed: 9, gravity: 0.1, life: 55, spark: true }), t)
          );
          later(() => corners(70, PALETTE[30]), 2300);
          later(() => anim(hero, [{ transform: "translateY(0)" }, { transform: "translateY(-14px)" }], { duration: 650, iterations: Infinity, direction: "alternate", easing: "ease-in-out", fill: "none" }), 1100);
        }
      }
      later(() => { if (open && open.el === s) open.close(); }, big ? 7000 : 4200);
    }

    // While a full-screen stage is up, capture keys so Enter / 1-4 / A-D / Arrows never leak into the quiz.
    window.addEventListener("keydown", (e) => {
      if (!open || e.ctrlKey || e.metaKey || e.altKey || e.key === "Tab") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat && performance.now() - open.born > 450) open.close();
    }, true);

    function celebrate(streakCount, { indices = [], force = false, style = null } = {}) {
      const s = cfg();
      if (!force && !s.enabled) return;
      const lib = typeof globalThis !== "undefined" ? globalThis.QuizForgeStreakAnimations : null;
      const isMilestone = lib ? lib.isMilestoneStreak(streakCount) : (streakCount > 0 && streakCount % 5 === 0);
      if (!isMilestone) return;

      const selectedStyle = style !== null ? style : s.style;
      if (selectedStyle === "off" && !force) return;

      clear();
      if (layer) layer.classList.toggle("sk-calm", s.reducedMotion);
      if (s.sound && (force || s.enabled)) {
        const soundKey = streakCount >= 30 ? 30 : streakCount >= 20 ? 20 : streakCount >= 10 ? 10 : 5;
        SOUNDS[soundKey]();
      }

      if (lib) {
        const chosenId = lib.pickAnimationStyle(selectedStyle, lastPlayedStyle);
        if (!chosenId) return;
        lastPlayedStyle = chosenId;
        const isLightTheme = document.documentElement.getAttribute("data-theme") === "light";
        activeAnimHandle = lib.renderAnimation({
          layer,
          canvas,
          ctx,
          streak: streakCount,
          tier: lib.getMilestoneTier(streakCount),
          styleId: chosenId,
          reducedMotion: s.reducedMotion,
          isLightTheme,
          onCleanup: () => { activeAnimHandle = null; }
        });
        return;
      }

      const fallbackTier = TIERS.includes(streakCount) ? streakCount : (streakCount >= 30 ? 30 : streakCount >= 20 ? 20 : streakCount >= 10 ? 10 : 5);
      if (fallbackTier >= 20 && s.fullscreen) stage(fallbackTier);
      else banner(fallbackTier, indices);
    }

    function schedulePreview(streakCount, opts = {}, delayMs = 80) {
      if (previewTimer) clearTimeout(previewTimer);
      previewTimer = setTimeout(() => {
        previewTimer = 0;
        celebrate(streakCount, { force: true, ...opts });
      }, delayMs);
    }

    function syncChipVisibility() {
      const box = document.getElementById("sk-chip");
      if (!box) return;
      box.classList.toggle("hidden", !cfg().showChip);
    }

    function chip(n, event) {
      const box = document.getElementById("sk-chip");
      if (!box) return;
      syncChipVisibility();
      const count = Math.max(0, Number(n) || 0);
      const reached = [...TIERS].reverse().find((t) => count >= t);
      const prev = Math.floor(count / 5) * 5;
      const next = prev + 5;
      box.style.setProperty("--c", reached ? PALETTE[reached][0] : count ? "var(--primary)" : "var(--text-muted)");
      box.classList.toggle("hot", Boolean(reached));
      const countEl = document.getElementById("sk-count");
      const barEl = document.getElementById("sk-bar");
      const nextEl = document.getElementById("sk-next");
      if (countEl) countEl.textContent = String(count);
      if (barEl) barEl.style.width = `${((count - prev) / (next - prev)) * 100}%`;
      if (nextEl) nextEl.textContent = `next: ${next}`;
      box.classList.remove("bump", "lost");
      void box.offsetWidth;
      if (event && !cfg().reducedMotion) box.classList.add(event);
    }

    return {
      celebrate,
      schedulePreview,
      chip,
      clear,
      hush,
      syncChipVisibility,
      unlock: () => { if (cfg().enabled && cfg().sound) audio(); },
      correct(n, indices = []) {
        chip(n, "bump");
        if (!cfg().enabled) return;
        const lib = typeof globalThis !== "undefined" ? globalThis.QuizForgeStreakAnimations : null;
        const isMilestone = lib ? lib.isMilestoneStreak(n) : (n > 0 && n % 5 === 0);
        if (isMilestone) later(() => celebrate(n, { indices }), 280);
        else SOUNDS.ding();
      },
      wrong() {
        clear();
        chip(0, "lost");
        if (cfg().enabled) SOUNDS.miss();
      }
    };
  })();

  // App State
  let state = {
    subjects: [],
    currentSubjectId: null,
    pendingQuiz: null,
    autoBackupEnabled: true,
    gistId: "",
    githubToken: "",
    deletedQuizIds: {},
    deletedSubjectIds: {},
    syncClientId: "",
    syncDeviceAcks: {},
    session: null, // active quiz session
    activeSessionUpdatedAt: 0
  };
  let answerSavePromise = Promise.resolve();
  let sessionSavePromise = Promise.resolve();
  let storageWritePromise = Promise.resolve();
  let autoBackupTimer = null;
  let autoPushTimer = null;
  let essaySaveTimer = null;
  let applyingRemoteSync = false;
  let syncPromise = null;
  let syncAgainRequested = false;
  let syncBackoffUntil = 0;
  let lastSyncAt = 0;
  const DEVICE_ACK_INTERVAL_MS = 6 * 60 * 60 * 1000;
  const RATE_LIMIT_MIN_MS = 15_000;
  const RATE_LIMIT_MAX_MS = 300_000;
  const RATE_LIMIT_DEFAULT_MS = 60_000;
  let handlingHistoryPop = false;
  const expandedLectureKeys = new Set();

  // DOM References
  const views = {
    home: document.getElementById("view-home"),
    subject: document.getElementById("view-subject"),
    player: document.getElementById("view-player"),
    results: document.getElementById("view-results")
  };

  const els = {
    breadcrumbSep: document.getElementById("breadcrumb-sep"),
    breadcrumbSubject: document.getElementById("breadcrumb-subject"),
    toastBanner: document.getElementById("toast-banner"),
    cloudSyncStatus: document.getElementById("cloud-sync-status"),

    // Home
    subjectsGrid: document.getElementById("subjects-grid"),
    homeEmptyState: document.getElementById("home-empty-state"),
    activeSessionCard: document.getElementById("active-session-card"),
    activeSessionSummary: document.getElementById("active-session-summary"),
    resumeActiveSessionBtn: document.getElementById("resume-active-session-btn"),
    discardActiveSessionBtn: document.getElementById("discard-active-session-btn"),

    // Subject
    subjectViewTitle: document.getElementById("subject-view-title"),
    subjectViewMeta: document.getElementById("subject-view-meta"),
    subjectViewTotalQuestions: document.getElementById("subject-view-total-questions"),
    wrongBankCountTitle: document.getElementById("wrong-bank-count-title"),
    retryBankBtn: document.getElementById("retry-bank-btn"),
    copyBoosterPromptBtn: document.getElementById("copy-booster-prompt-btn"),
    quizzesList: document.getElementById("quizzes-list"),
    subjectEmptyState: document.getElementById("subject-empty-state"),
    topicAccuracySection: document.getElementById("topic-accuracy-section"),
    topicAccuracyToggle: document.getElementById("topic-accuracy-toggle"),
    topicAccuracyCount: document.getElementById("topic-accuracy-count"),
    topicAccuracyList: document.getElementById("topic-accuracy-list"),
    quizSortSelect: document.getElementById("quiz-sort-select"),

    // Player
    playerModePill: document.getElementById("player-mode-pill"),
    playerQuizTitle: document.getElementById("player-quiz-title"),
    playerProgressText: document.getElementById("player-progress-text"),
    progressBar: document.querySelector(".segmented-bar"),
    progressFill: document.getElementById("seg-progress"),
    questionMap: document.getElementById("question-map"),
    questionCard: document.getElementById("question-card"),
    statCorrect: document.getElementById("stat-correct"),
    statWrong: document.getElementById("stat-wrong"),
    statRemaining: document.getElementById("stat-remaining"),
    questionTypeBadge: document.getElementById("question-type-badge"),
    questionText: document.getElementById("question-text"),
    optionsContainer: document.getElementById("options-container"),
    explanationPanel: document.getElementById("explanation-panel"),
    explanationStatus: document.getElementById("explanation-status"),
    explanationBody: document.getElementById("explanation-body"),
    explanationTopic: document.getElementById("explanation-topic"),
    prevQuestionBtn: document.getElementById("prev-question-btn"),
    nextQuestionBtn: document.getElementById("next-question-btn"),

    // Results
    resultsModeLabel: document.getElementById("results-mode-label"),
    resultsPercentage: document.getElementById("results-percentage"),
    resultsCorrectCount: document.getElementById("results-correct-count"),
    resultsWrongCount: document.getElementById("results-wrong-count"),
    resultsSkippedCount: document.getElementById("results-skipped-count"),
    resultsBankNote: document.getElementById("results-bank-note"),
    resultsPartBreakdown: document.getElementById("results-part-breakdown"),
    resultsRetryWrongBtn: document.getElementById("results-retry-wrong-btn"),
    missedSection: document.getElementById("missed-section"),
    missedList: document.getElementById("missed-list"),

    // Modals
    modalAddSubject: document.getElementById("modal-add-subject"),
    addSubjectForm: document.getElementById("add-subject-form"),
    newSubjectName: document.getElementById("new-subject-name"),
    addSubjectError: document.getElementById("add-subject-error"),

    modalPendingQuiz: document.getElementById("modal-pending-quiz"),
    pendingQuizForm: document.getElementById("pending-quiz-form"),
    pendingQuizSummary: document.getElementById("pending-quiz-summary"),
    pendingSubjectSelect: document.getElementById("pending-subject-select"),
    pendingNewSubjectWrap: document.getElementById("pending-new-subject-wrap"),
    pendingNewSubjectInput: document.getElementById("pending-new-subject-input"),
    pendingLectureNumber: document.getElementById("pending-lecture-number"),
    pendingQuizError: document.getElementById("pending-quiz-error"),

    modalPasteJson: document.getElementById("modal-paste-json"),
    pasteJsonForm: document.getElementById("paste-json-form"),
    pasteQuizTitle: document.getElementById("paste-quiz-title"),
    pasteJsonTextarea: document.getElementById("paste-json-textarea"),
    pasteJsonError: document.getElementById("paste-json-error"),

    modalSettings: document.getElementById("modal-settings"),
    themePickerGrid: document.getElementById("theme-picker-grid"),
    streakEnabledToggle: document.getElementById("streak-enabled-toggle"),
    streakChipToggle: document.getElementById("streak-chip-toggle"),
    streakSoundToggle: document.getElementById("streak-sound-toggle"),
    streakFullscreenToggle: document.getElementById("streak-fullscreen-toggle"),
    streakReducedMotionToggle: document.getElementById("streak-reduced-motion-toggle"),
    streakStyleSelect: document.getElementById("streak-style-select"),
    streakPreviewBtn: document.getElementById("streak-preview-btn"),
    autoBackupSetting: document.getElementById("auto-backup-setting"),
    autoBackupToggle: document.getElementById("auto-backup-toggle"),
    gistIdInput: document.getElementById("gist-id-input"),
    githubTokenInput: document.getElementById("github-token-input"),
    saveCloudSyncBtn: document.getElementById("save-cloud-sync-btn"),
    exportBackupBtn: document.getElementById("export-backup-btn"),
    importFileInput: document.getElementById("import-file-input"),
    importStatus: document.getElementById("import-status")
  };

  // Utilities
  function generateId(prefix) {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function getQuizStorageId(quiz) {
    return quiz?.id || `quiz:${String(quiz?.title || "")}:${getSafeTimestamp(quiz?.createdAt)}`;
  }

  function getWrongBankQuestionId(item) {
    item = item || {};
    const normalize = (value) =>
      String(value ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    const options = Array.isArray(item.o) ? item.o.map(normalize).sort() : [];
    const isTf = item.type === "tf" ||
      (options.length === 2 && options[0] === "false" && options[1] === "true");
    const qText = isTf ? stripTfPrefix(item.q) : item.q;
    return JSON.stringify([normalize(qText), options]);
  }

  function getQuestionTopic(topic) {
    return typeof topic === "string" && topic.trim() ? topic.trim() : "Untagged";
  }

  function getSafeTimestamp(value, fallback = 0) {
    if (value === null || value === undefined || value === "") return fallback;
    const timestamp = Number(value);
    return Number.isFinite(timestamp) && timestamp >= 0 ? timestamp : fallback;
  }

  function getQuizTimestamp(quiz) {
    for (const value of [quiz?.createdAt, quiz?.addedAt]) {
      if (value === null || value === undefined || value === "") continue;
      const timestamp = Number(value);
      if (Number.isFinite(timestamp) && timestamp > 0) return timestamp;
      if (typeof value === "string") {
        const parsed = Date.parse(value);
        if (Number.isFinite(parsed)) return parsed;
      }
    }
    return null;
  }

  function cleanLectureTitle(title) {
    return String(title || "Untitled Quiz").trim().replace(/\s+/g, " ");
  }

  function normalizeLectureTitle(title) {
    return cleanLectureTitle(title).normalize("NFKC").toLowerCase();
  }

  function normalizeQuestionText(question) {
    return String(question ?? "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }

  const QUIZ_SORT_STORAGE_KEY = "quizforge_quiz_sort";

  function getSavedQuizSort() {
    try {
      const value = localStorage.getItem(QUIZ_SORT_STORAGE_KEY);
      if (value === "lecture" || value === "newest" || value === "oldest") return value;
    } catch { /* ignore storage errors */ }
    return "lecture";
  }

  function setSavedQuizSort(mode) {
    const valid = mode === "newest" || mode === "oldest" ? mode : "lecture";
    try {
      localStorage.setItem(QUIZ_SORT_STORAGE_KEY, valid);
    } catch { /* ignore storage errors */ }
    return valid;
  }

  function getLectureGroupTimestamp(group) {
    let maxTs = null;
    for (const quiz of group?.quizzes || []) {
      const ts = getQuizTimestamp(quiz);
      if (ts !== null && (maxTs === null || ts > maxTs)) maxTs = ts;
    }
    return maxTs;
  }

  function compareLectureTitlesNatural(aTitle, bTitle) {
    const aHasNum = /\d/.test(aTitle || "");
    const bHasNum = /\d/.test(bTitle || "");
    if (aHasNum && !bHasNum) return -1;
    if (!aHasNum && bHasNum) return 1;
    return String(aTitle || "").localeCompare(String(bTitle || ""), undefined, {
      numeric: true,
      sensitivity: "base"
    });
  }

  function sortLectureGroups(groups, sortMode) {
    const sorted = [...groups];
    if (sortMode === "newest" || sortMode === "oldest") {
      sorted.sort((a, b) => {
        const aTs = getLectureGroupTimestamp(a);
        const bTs = getLectureGroupTimestamp(b);
        if (aTs !== null && bTs !== null && aTs !== bTs) {
          return sortMode === "newest" ? bTs - aTs : aTs - bTs;
        }
        if (aTs === null && bTs !== null) return 1;
        if (aTs !== null && bTs === null) return -1;
        return compareLectureTitlesNatural(a.title, b.title);
      });
      return sorted;
    }
    sorted.sort((a, b) => compareLectureTitlesNatural(a.title, b.title));
    return sorted;
  }

  function getLectureGroups(quizzes) {
    const groupsByKey = new Map();
    quizzes.forEach((quiz, insertionIndex) => {
      const cleanTitle = cleanLectureTitle(quiz.title);
      const key = normalizeLectureTitle(cleanTitle);
      if (!groupsByKey.has(key)) {
        groupsByKey.set(key, { key, title: cleanTitle, quizzes: [] });
      }
      groupsByKey.get(key).quizzes.push({ quiz, insertionIndex });
    });

    return [...groupsByKey.values()].map((group) => {
      group.quizzes.sort((a, b) => {
        const aTimestamp = getQuizTimestamp(a.quiz);
        const bTimestamp = getQuizTimestamp(b.quiz);
        if (aTimestamp !== null && bTimestamp !== null && aTimestamp !== bTimestamp) {
          return aTimestamp - bTimestamp;
        }
        if (aTimestamp === null && bTimestamp !== null) return 1;
        if (aTimestamp !== null && bTimestamp === null) return -1;
        return a.insertionIndex - b.insertionIndex;
      });
      return { ...group, quizzes: group.quizzes.map((item) => item.quiz) };
    });
  }

  function repairTrueFalseItem(item) {
    if (!item || typeof item !== "object" || item.type === "essay") return item;
    const rawOptions = Array.isArray(item.o) ? item.o : [];
    if (rawOptions.length !== 2) return item;
    const normalized = rawOptions.map((value) => String(value ?? "").trim().toLowerCase());
    const first = normalized[0];
    const second = normalized[1];
    const isBool = (value) => value === "true" || value === "false";
    if (!isBool(first) || !isBool(second)) return item;

    if (first === second) {
      const correctAnswer = first === "false" ? "False" : "True";
      const oppositeAnswer = correctAnswer === "True" ? "False" : "True";
      return {
        ...item,
        type: "tf",
        o: [correctAnswer, oppositeAnswer]
      };
    }

    if (item.type !== "tf") {
      return {
        ...item,
        type: "tf"
      };
    }
    return item;
  }

  function normalizeLectureMissedQuestion(item) {
    if (!item || typeof item !== "object") return null;
    const repaired = repairTrueFalseItem(item);
    const q = typeof repaired.q === "string" ? repaired.q.trim() : String(repaired.q ?? "").trim();
    if (!normalizeQuestionText(q)) return null;
    const rawStreak = Number(repaired.streak);
    return {
      ...(typeof repaired.type === "string" ? { type: repaired.type } : {}),
      q,
      o: Array.isArray(repaired.o) ? repaired.o : [],
      t: getQuestionTopic(repaired.t),
      streak: Number.isFinite(rawStreak) ? Math.min(3, Math.max(0, Math.floor(rawStreak))) : 0,
      updatedAt: getSafeTimestamp(repaired.updatedAt),
      ...(typeof repaired.e === "string" ? { e: repaired.e } : {})
    };
  }

  function getLectureMissedQuestionKey(item) {
    item = item || {};
    const options = Array.isArray(item.o) ? item.o : [];
    if (options.length > 0) return getWrongBankQuestionId(item);
    return normalizeQuestionText(stripTfPrefix(item.q));
  }

  function pruneOrphanedWrongQuestions(subject, now = Date.now(), { stampTombstones = true } = {}) {
    const safeSubject = subject || {};
    const quizzes = Array.isArray(safeSubject.quizzes) ? safeSubject.quizzes : [];
    const survivingWrongKeys = new Set();
    const survivingMissedKeys = new Set();
    const survivingTextKeys = new Set();
    const groupKeysByLectureKey = new Map();
    const groupTextKeysByLectureKey = new Map();

    for (const quiz of quizzes) {
      const groupKey = normalizeLectureTitle(cleanLectureTitle(quiz?.title));
      if (!groupKeysByLectureKey.has(groupKey)) {
        groupKeysByLectureKey.set(groupKey, new Set());
        groupTextKeysByLectureKey.set(groupKey, new Set());
      }
      const groupKeys = groupKeysByLectureKey.get(groupKey);
      const groupTextKeys = groupTextKeysByLectureKey.get(groupKey);
      for (const rawQ of Array.isArray(quiz?.questions) ? quiz.questions : []) {
        const repaired = repairTrueFalseItem(rawQ);
        const wrongKey = getWrongBankQuestionId(repaired);
        const missedKey = getLectureMissedQuestionKey(repaired);
        const textKey = normalizeQuestionText(stripTfPrefix(repaired?.q));
        survivingWrongKeys.add(wrongKey);
        survivingMissedKeys.add(missedKey);
        if (textKey) survivingTextKeys.add(textKey);
        groupKeys.add(missedKey);
        if (textKey) groupTextKeys.add(textKey);
      }
    }

    const nextMasteredQuestions = stampTombstones
      ? { ...(safeSubject.masteredQuestions || {}) }
      : (safeSubject.masteredQuestions || {});
    const stampOrphan = (item) => {
      if (!stampTombstones) return;
      const wrongKey = getWrongBankQuestionId(item);
      const missedKey = getLectureMissedQuestionKey(item);
      if (wrongKey) nextMasteredQuestions[wrongKey] = now;
      if (missedKey) nextMasteredQuestions[missedKey] = now;
    };

    const rawWrongBank = Array.isArray(safeSubject.wrongBank) ? safeSubject.wrongBank : [];
    const nextWrongBank = [];
    let removedWrongCount = 0;
    for (const rawItem of rawWrongBank) {
      const item = repairTrueFalseItem(rawItem);
      const wrongKey = getWrongBankQuestionId(item);
      const textKey = normalizeQuestionText(stripTfPrefix(item?.q));
      const hasEmptyOptions = !Array.isArray(item?.o) || item.o.length === 0;
      const keep = survivingWrongKeys.has(wrongKey) ||
        (hasEmptyOptions && Boolean(textKey) && survivingTextKeys.has(textKey));
      if (keep) {
        nextWrongBank.push(rawItem);
      } else {
        removedWrongCount++;
        stampOrphan(item);
      }
    }

    const nextLectureMissed = {};
    let removedMissedCount = 0;
    for (const [rawGroupKey, rawItems] of Object.entries(safeSubject.lectureMissed || {})) {
      const groupKey = normalizeLectureTitle(rawGroupKey);
      const items = Array.isArray(rawItems) ? rawItems : [];
      const groupKeys = groupKeysByLectureKey.get(groupKey);
      const groupTextKeys = groupTextKeysByLectureKey.get(groupKey);
      const kept = [];
      for (const rawItem of items) {
        const item = repairTrueFalseItem(rawItem);
        const wrongKey = getWrongBankQuestionId(item);
        const missedKey = getLectureMissedQuestionKey(item);
        const textKey = normalizeQuestionText(stripTfPrefix(item?.q));
        const hasEmptyOptions = !Array.isArray(item?.o) || item.o.length === 0;
        const keepInGroup = Boolean(groupKeys) && (
          groupKeys.has(missedKey) ||
          (hasEmptyOptions && Boolean(textKey) && groupTextKeys.has(textKey))
        );
        if (keepInGroup) {
          kept.push(rawItem);
        } else {
          removedMissedCount++;
          const existsInSubject = survivingWrongKeys.has(wrongKey) ||
            survivingMissedKeys.has(missedKey) ||
            (hasEmptyOptions && Boolean(textKey) && survivingTextKeys.has(textKey));
          if (!existsInSubject) {
            stampOrphan(item);
          }
        }
      }
      if (kept.length > 0) nextLectureMissed[groupKey] = kept;
    }

    if (removedWrongCount === 0 && removedMissedCount === 0) {
      return { subject: safeSubject, removedWrongCount: 0, removedMissedCount: 0 };
    }

    return {
      subject: {
        ...safeSubject,
        wrongBank: nextWrongBank,
        lectureMissed: nextLectureMissed,
        masteredQuestions: nextMasteredQuestions,
        ...(stampTombstones ? { updatedAt: now } : {})
      },
      removedWrongCount,
      removedMissedCount
    };
  }

  function appendUniqueLectureMissedQuestion(items, item) {
    const normalized = normalizeLectureMissedQuestion(item);
    if (!normalized) return;
    const questionKey = getLectureMissedQuestionKey(normalized);
    const existingIndex = items.findIndex((existing) => getLectureMissedQuestionKey(existing) === questionKey);
    if (existingIndex === -1) {
      items.push(normalized);
    } else {
      const existing = items[existingIndex];
      const existingStreak = Number(existing.streak) || 0;
      const incomingStreak = Number(normalized.streak) || 0;
      if (incomingStreak > existingStreak ||
        (incomingStreak === existingStreak &&
          getSafeTimestamp(item?.updatedAt) > getSafeTimestamp(existing?.updatedAt))) {
        items[existingIndex] = normalized;
      }
    }
  }

  function normalizeLectureMissedMap(source) {
    const normalized = {};
    for (const [rawKey, rawItems] of Object.entries(source || {})) {
      const key = normalizeLectureTitle(rawKey);
      if (!Array.isArray(normalized[key])) normalized[key] = [];
      for (const item of Array.isArray(rawItems) ? rawItems : []) {
        appendUniqueLectureMissedQuestion(normalized[key], item);
      }
    }
    return normalized;
  }

  function mergeLectureMissedMaps(first = {}, second = {}) {
    const merged = normalizeLectureMissedMap(first);
    for (const [rawKey, rawItems] of Object.entries(second || {})) {
      const key = normalizeLectureTitle(rawKey);
      if (!Array.isArray(merged[key])) merged[key] = [];
      for (const item of Array.isArray(rawItems) ? rawItems : []) {
        appendUniqueLectureMissedQuestion(merged[key], item);
      }
    }
    return merged;
  }

  function backfillLectureMissedMap(quizzes, wrongBank) {
    const lectureMissed = {};
    const sortMode = getSavedQuizSort();
    if (els.quizSortSelect && els.quizSortSelect.value !== sortMode) {
      els.quizSortSelect.value = sortMode;
      syncCustomSelect(els.quizSortSelect);
    }

    for (const group of sortLectureGroups(getLectureGroups(quizzes), sortMode)) {
      const lectureQuestions = new Set(group.quizzes.flatMap((quiz) =>
        (quiz.questions || []).map((question) => normalizeQuestionText(question?.q)).filter(Boolean)
      ));
      const matched = (wrongBank || []).filter((item) => {
        const explicitLecture = item?.lectureTitle || item?.lecture || item?.lectureKey ||
          item?.quizTitle || item?.sourceTitle || item?.title;
        return (explicitLecture && normalizeLectureTitle(explicitLecture) === group.key) ||
          lectureQuestions.has(normalizeQuestionText(item?.q));
      });
      const items = [];
      matched.forEach((item) => appendUniqueLectureMissedQuestion(items, item));
      if (items.length) lectureMissed[group.key] = items;
    }
    return lectureMissed;
  }

  function getLectureMissedCount(subject, lectureKey) {
    const items = subject?.lectureMissed?.[lectureKey];
    return Array.isArray(items) ? items.length : 0;
  }

  function addLectureMissedQuestion(subject, lectureKey, question, now = Date.now()) {
    if (!lectureKey) return;
    if (!subject.lectureMissed || typeof subject.lectureMissed !== "object" || Array.isArray(subject.lectureMissed)) {
      subject.lectureMissed = {};
    }
    const key = normalizeLectureTitle(lectureKey);
    if (!Array.isArray(subject.lectureMissed[key])) subject.lectureMissed[key] = [];
    const freshItem = normalizeLectureMissedQuestion({
      ...(typeof question.type === "string" ? { type: question.type } : {}),
      q: question.q,
      o: question.originalO,
      t: question.t,
      streak: 0,
      updatedAt: now,
      ...(typeof question.e === "string" ? { e: question.e } : {})
    });
    const questionKey = getLectureMissedQuestionKey(freshItem);
    if (subject.masteredQuestions && Object.prototype.hasOwnProperty.call(subject.masteredQuestions, questionKey)) {
      delete subject.masteredQuestions[questionKey];
    }
    const index = subject.lectureMissed[key].findIndex((item) => getLectureMissedQuestionKey(item) === questionKey);
    if (index === -1) subject.lectureMissed[key].push(freshItem);
    else subject.lectureMissed[key][index] = freshItem;
  }

  function findLectureMissedQuestion(subject, lectureKey, question) {
    const key = normalizeLectureTitle(lectureKey);
    if (!Array.isArray(subject.lectureMissed?.[key])) return null;
    const questionKey = getLectureMissedQuestionKey({
      type: question.type,
      q: question.q,
      o: question.originalO ?? question.o
    });
    const index = subject.lectureMissed[key].findIndex((item) => getLectureMissedQuestionKey(item) === questionKey);
    return index === -1 ? null : { key, index, item: subject.lectureMissed[key][index] };
  }

  function findMatchingWrongBankItem(subject, question) {
    const wrongBank = Array.isArray(subject.wrongBank) ? subject.wrongBank : [];
    const questionId = getWrongBankQuestionId({ q: question.q, o: question.originalO });
    return wrongBank.find((item) => getWrongBankQuestionId(item) === questionId) ||
      wrongBank.find((item) => normalizeQuestionText(item.q) === normalizeQuestionText(question.q)) || null;
  }

  function recordLectureMissedAnswer(subject, session, question, now) {
    const lectureItem = findLectureMissedQuestion(subject, session.lectureKey, question);
    if (!lectureItem) return false;

    const wrongBankItem = findMatchingWrongBankItem(subject, question);
    const questionKey = getLectureMissedQuestionKey({
      type: question.type,
      q: question.q,
      o: question.originalO ?? question.o
    });
    const bankKey = getWrongBankQuestionId({
      type: question.type,
      q: question.q,
      o: question.originalO ?? question.o
    });
    if (question.isCorrect) {
      const currentStreak = Number(lectureItem.item.streak) || 0;
      const nextLectureStreak = Math.min(3, currentStreak + 1);
      const bankStreak = wrongBankItem ? Number(wrongBankItem.streak) || 0 : 0;
      const sharedStreak = wrongBankItem
        ? Math.min(3, Math.max(bankStreak + 1, nextLectureStreak))
        : nextLectureStreak;
      lectureItem.item.streak = sharedStreak;
      lectureItem.item.updatedAt = now;
      question.streak = sharedStreak;
      question.lectureMasteryStreak = sharedStreak;
      question.lectureGraduated = sharedStreak >= 3;

      if (wrongBankItem) {
        wrongBankItem.streak = sharedStreak;
        wrongBankItem.updatedAt = now;
        if (sharedStreak >= 3) {
          subject.wrongBank = (subject.wrongBank || []).filter((item) =>
            item !== wrongBankItem &&
            getWrongBankQuestionId(item) !== bankKey &&
            normalizeQuestionText(stripTfPrefix(item.q)) !== normalizeQuestionText(stripTfPrefix(question.q))
          );
        } else {
          const nextReview = now + [1, 3][sharedStreak - 1] * 86400000;
          wrongBankItem.dueAt = nextReview;
          wrongBankItem.nextReview = nextReview;
        }
      }

      if (sharedStreak >= 3) {
        if (!subject.masteredQuestions || typeof subject.masteredQuestions !== "object" || Array.isArray(subject.masteredQuestions)) {
          subject.masteredQuestions = {};
        }
        subject.masteredQuestions[questionKey] = now;
        subject.masteredQuestions[bankKey] = now;
        subject.lectureMissed[lectureItem.key] = subject.lectureMissed[lectureItem.key]
          .filter((item) => getLectureMissedQuestionKey(item) !== questionKey);
      }
    } else {
      const existingStreak = wrongBankItem
        ? Math.max(Number(wrongBankItem.streak) || 0, Number(lectureItem.item.streak) || 0)
        : (Number(lectureItem.item.streak) || 0);
      const preservedStreak = Math.min(3, Math.max(0, existingStreak));
      lectureItem.item.streak = preservedStreak;
      lectureItem.item.updatedAt = now;
      question.streak = preservedStreak;
      question.lectureMasteryStreak = preservedStreak;
      question.lectureGraduated = false;
      if (wrongBankItem) {
        wrongBankItem.streak = preservedStreak;
        wrongBankItem.dueAt = now;
        wrongBankItem.nextReview = now;
        wrongBankItem.updatedAt = now;
      }
    }

    return true;
  }

  function normalizeWrongBankItem(item) {
    const question = repairTrueFalseItem(item && typeof item === "object" ? item : {});
    const streak = Number(question.streak);
    const dueAt = Number(question.dueAt);
    const createdAt = getSafeTimestamp(question.createdAt);
    const lectureTitle = typeof question.lectureTitle === "string" && question.lectureTitle.trim()
      ? cleanLectureTitle(question.lectureTitle)
      : "";
    return {
      ...question,
      o: Array.isArray(question.o) ? question.o : [],
      t: getQuestionTopic(question.t),
      ...(lectureTitle ? { lectureTitle } : {}),
      streak: Number.isFinite(streak) ? Math.max(0, Math.floor(streak)) : 0,
      dueAt: Number.isFinite(dueAt) ? dueAt : 0,
      createdAt,
      updatedAt: getSafeTimestamp(question.updatedAt, createdAt)
    };
  }

  function resolveQuestionLectureTitle(subject, question) {
    if (typeof question?.lectureTitle === "string" && question.lectureTitle.trim()) {
      return cleanLectureTitle(question.lectureTitle);
    }
    if (!subject || !question) return "";

    const targetKey = getLectureMissedQuestionKey({
      type: question.type,
      q: question.q,
      o: question.originalO ?? question.o
    });
    const targetNorm = normalizeQuestionText(stripTfPrefix(question.q));
    const groups = getLectureGroups(Array.isArray(subject.quizzes) ? subject.quizzes : []);
    const groupTitleByKey = new Map(groups.map((g) => [g.key, g.title]));

    // 1. Check subject.lectureMissed first
    if (subject.lectureMissed && typeof subject.lectureMissed === "object" && !Array.isArray(subject.lectureMissed)) {
      const missedMatches = [];
      for (const [lectureKey, items] of Object.entries(subject.lectureMissed)) {
        if (!Array.isArray(items)) continue;
        const found = items.some((entry) => {
          const entryKey = getLectureMissedQuestionKey(entry);
          return (targetKey && entryKey === targetKey) ||
            (targetNorm && normalizeQuestionText(stripTfPrefix(entry?.q)) === targetNorm);
        });
        if (found) {
          const mapped = groupTitleByKey.get(lectureKey) || cleanLectureTitle(lectureKey);
          if (mapped && !missedMatches.includes(mapped)) missedMatches.push(mapped);
        }
      }
      if (missedMatches.length === 1) return missedMatches[0];
      if (missedMatches.length > 1) return `${missedMatches[0]} (+${missedMatches.length - 1})`;
    }

    // 2. Fallback: search group.quizzes (exact key first, then normalized text)
    const exactMatches = [];
    const textMatches = [];
    for (const group of groups) {
      let hasExact = false;
      let hasText = false;
      for (const quiz of group.quizzes || []) {
        for (const qItem of quiz?.questions || []) {
          if (targetKey && getLectureMissedQuestionKey(qItem) === targetKey) {
            hasExact = true;
            break;
          }
          if (targetNorm && normalizeQuestionText(stripTfPrefix(qItem?.q)) === targetNorm) {
            hasText = true;
          }
        }
        if (hasExact) break;
      }
      if (hasExact && !exactMatches.includes(group.title)) exactMatches.push(group.title);
      else if (hasText && !textMatches.includes(group.title)) textMatches.push(group.title);
    }

    const matches = exactMatches.length > 0 ? exactMatches : textMatches;
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) return `${matches[0]} (+${matches.length - 1})`;
    return "";
  }

  function normalizeSubject(subject) {
    subject = subject && typeof subject === "object" ? subject : {};
    const createdAt = getSafeTimestamp(subject.createdAt);
    const quizzes = (Array.isArray(subject.quizzes) ? subject.quizzes : []).map((rawQuiz) => {
      const quiz = rawQuiz && typeof rawQuiz === "object" ? rawQuiz : {};
      const quizCreatedAt = getSafeTimestamp(quiz.createdAt);
      return {
        ...quiz,
        createdAt: quizCreatedAt,
        updatedAt: getSafeTimestamp(quiz.updatedAt, quizCreatedAt),
        questions: Array.isArray(quiz.questions) ? quiz.questions.map(repairTrueFalseItem) : []
      };
    });
    const wrongBank = Array.isArray(subject.wrongBank) ? subject.wrongBank.map(normalizeWrongBankItem) : [];
    const hasLectureMissedMap = subject.lectureMissed && typeof subject.lectureMissed === "object" &&
      !Array.isArray(subject.lectureMissed);
    return {
      ...subject,
      createdAt,
      updatedAt: getSafeTimestamp(subject.updatedAt, createdAt),
      quizzes,
      wrongBank,
      lectureMissed: hasLectureMissedMap
        ? normalizeLectureMissedMap(subject.lectureMissed)
        : backfillLectureMissedMap(quizzes, wrongBank),
      masteredQuestions: syncMerge.normalizeTimestampMap(subject.masteredQuestions),
      lectureMissedClearedAt: syncMerge.normalizeTimestampMap(subject.lectureMissedClearedAt),
      topicStats: subject.topicStats && typeof subject.topicStats === "object" && !Array.isArray(subject.topicStats)
        ? subject.topicStats
        : {}
    };
  }

  function shuffleArray(arr) {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function showToast(message) {
    els.toastBanner.textContent = message;
    els.toastBanner.classList.remove("hidden");
    setTimeout(() => {
      els.toastBanner.classList.add("hidden");
    }, 3500);
  }

  // Storage helpers
  function createBackupPayload() {
    return {
      app: "QuizForge",
      version: 1,
      exportedAt: new Date().toISOString(),
      subjects: state.subjects,
      deletedQuizIds: state.deletedQuizIds,
      deletedSubjectIds: state.deletedSubjectIds,
      wrongBank: state.subjects.flatMap((subject) =>
        (subject.wrongBank || []).map((item) => ({ ...item, subjectId: subject.id }))
      ),
      topicStats: Object.fromEntries(state.subjects.map((subject) => [subject.id, subject.topicStats || {}])),
      activeSession: state.session,
      activeSessionUpdatedAt: state.activeSessionUpdatedAt
    };
  }

  let autoBackupPausedForSession = false;

  function triggerAutoBackup() {
    if (!isExtension || !state.autoBackupEnabled || autoBackupPausedForSession) return;
    if (autoBackupTimer) clearTimeout(autoBackupTimer);
    autoBackupTimer = setTimeout(() => {
      autoBackupTimer = null;
      if (!state.autoBackupEnabled || autoBackupPausedForSession) return;
      const backup = JSON.stringify(createBackupPayload());
      const blob = new Blob([backup], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      let revoked = false;
      const revokeUrl = () => {
        if (revoked) return;
        revoked = true;
        URL.revokeObjectURL(url);
      };
      const fallbackTimer = setTimeout(revokeUrl, 30000);
      const pauseForUserCancel = () => {
        if (autoBackupPausedForSession) return;
        autoBackupPausedForSession = true;
        showToast("Auto-backup paused for this session: your browser's \"Ask where to save each file before downloading\" setting is intercepting silent backups. Disable it in browser settings or turn off Auto-Backup in QuizForge Settings.");
      };
      chrome.downloads.download({
        url,
        filename: "QuizForge/quizforge-autobackup.json",
        conflictAction: "overwrite",
        saveAs: false
      }, (downloadId) => {
        const error = chrome.runtime.lastError;
        if (error) {
          clearTimeout(fallbackTimer);
          revokeUrl();
          console.error("Unable to create automatic QuizForge backup:", error.message);
          if (/cancel/i.test(error.message || "")) pauseForUserCancel();
          return;
        }
        if (downloadId === undefined || !chrome.downloads?.onChanged) return;
        const onChanged = (delta) => {
          if (delta.id !== downloadId) return;
          const nextState = delta.state?.current;
          if (nextState === "complete" || nextState === "interrupted") {
            chrome.downloads.onChanged.removeListener(onChanged);
            clearTimeout(fallbackTimer);
            revokeUrl();
            if (delta.error?.current === "USER_CANCELED") {
              pauseForUserCancel();
            }
          }
        };
        chrome.downloads.onChanged.addListener(onChanged);
      });
    }, 2000);
  }

  function storageSet(values) {
    let snapshot;
    try {
      snapshot = typeof structuredClone === "function"
        ? structuredClone(values)
        : JSON.parse(JSON.stringify(values));
    } catch (error) {
      return Promise.reject(error);
    }
    const write = () => new Promise((resolve, reject) => {
      if (!isExtension) {
        try {
          Object.entries(snapshot).forEach(([key, value]) => {
            window.localStorage.setItem(key, JSON.stringify(value));
          });
          if (hasSyncData(snapshot) && !applyingRemoteSync) {
            scheduleAutoPush();
          }
          resolve();
        } catch (error) {
          reject(error);
        }
        return;
      }
      chrome.storage.local.set(snapshot, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else {
          if (hasSyncData(snapshot) && !applyingRemoteSync) {
            scheduleAutoPush();
          }
          resolve();
        }
      });
    });
    const pendingWrite = storageWritePromise.catch(() => {}).then(write);
    storageWritePromise = pendingWrite;
    return pendingWrite;
  }

  function hasSyncData(values) {
    return [
      STORAGE_KEYS.SUBJECTS,
      STORAGE_KEYS.DELETED_QUIZ_IDS,
      STORAGE_KEYS.DELETED_SUBJECT_IDS,
      STORAGE_KEYS.ACTIVE_SESSION,
      STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT
    ].some((key) => Object.prototype.hasOwnProperty.call(values, key));
  }

  function storageRemove(key) {
    return new Promise((resolve, reject) => {
      if (!isExtension) {
        try {
          window.localStorage.removeItem(key);
          resolve();
        } catch (error) {
          reject(error);
        }
        return;
      }
      chrome.storage.local.remove(key, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    });
  }

  function repairActiveSessionQuestions(session) {
    if (!session || typeof session !== "object" || !Array.isArray(session.questions) || session.questions.length === 0) {
      return null;
    }
    if (session.mode === "normal" || session.mode === "exam") {
      session.trackWrongAnswers = true;
      session.mode = "practice";
    }
    if (!Number.isFinite(Number(session.streakCount)) || Number(session.streakCount) < 0) {
      session.streakCount = 0;
    }
    if (!Array.isArray(session.streakIndices)) {
      session.streakIndices = [];
    }
    session.questions = session.questions.map((question) => {
      if (!question || typeof question !== "object" || question.type === "essay") return question;
      const repaired = repairTrueFalseItem({ ...question, o: question.originalO });
      if (repaired.type === "tf") {
        const correctAnswer = repaired.o[0];
        return {
          ...question,
          type: "tf",
          originalO: repaired.o,
          correctAnswer,
          options: ["True", "False"],
          ...(question.selectedAnswer !== null
            ? { isCorrect: question.selectedAnswer === correctAnswer }
            : {})
        };
      }
      return question;
    });
    return session;
  }

  function getCoreStateHelpers() {
    return {
      getQuizId: getQuizStorageId,
      getSafeTimestamp,
      stripTfPrefix,
      normalizeQuestionText,
      cleanLectureTitle,
      normalizeLectureTitle,
      repairTrueFalseItem,
      getWrongBankQuestionId,
      getLectureMissedQuestionKey
    };
  }

  const PRE_MIGRATION_SNAPSHOT_KEY = "quizforge_last_good_snapshot";

  function createPreMigrationSnapshot(snapshotData) {
    try {
      if (typeof window === "undefined" || !window.localStorage) return;
      if (window.localStorage.getItem(PRE_MIGRATION_SNAPSHOT_KEY) !== null) return;
      const safeSnapshot = {
        createdAt: Date.now(),
        subjects: Array.isArray(snapshotData?.subjects) ? snapshotData.subjects : [],
        activeSession: snapshotData?.activeSession || null,
        activeSessionUpdatedAt: getSafeTimestamp(snapshotData?.activeSessionUpdatedAt),
        deletedQuizIds: snapshotData?.deletedQuizIds || {},
        deletedSubjectIds: snapshotData?.deletedSubjectIds || {}
      };
      window.localStorage.setItem(PRE_MIGRATION_SNAPSHOT_KEY, JSON.stringify(safeSnapshot));
    } catch {
      // Never block startup if localStorage is unavailable or over quota.
    }
  }

  async function loadStorage() {
    const data = await storageGet([
      STORAGE_KEYS.SUBJECTS,
      STORAGE_KEYS.PENDING_QUIZ,
      STORAGE_KEYS.ACTIVE_SESSION,
      STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT,
      STORAGE_KEYS.AUTO_BACKUP,
      STORAGE_KEYS.GIST_ID,
      STORAGE_KEYS.GITHUB_TOKEN,
      STORAGE_KEYS.DELETED_QUIZ_IDS,
      STORAGE_KEYS.DELETED_SUBJECT_IDS,
      STORAGE_KEYS.SYNC_DEVICE_ACKS
    ]);
    const storedSubjects = Array.isArray(data.subjects) ? data.subjects : [];
    state.deletedQuizIds = syncMerge.normalizeTimestampMap(data[STORAGE_KEYS.DELETED_QUIZ_IDS]);
    state.deletedSubjectIds = syncMerge.normalizeTimestampMap(data[STORAGE_KEYS.DELETED_SUBJECT_IDS]);
    state.syncDeviceAcks = syncMerge.normalizeTimestampMap(data[STORAGE_KEYS.SYNC_DEVICE_ACKS]);
    const hasCorruptedTf = (item) => {
      const repaired = repairTrueFalseItem(item);
      return repaired !== item;
    };
    const needsTfRepair = storedSubjects.some((subject) =>
      (Array.isArray(subject?.quizzes) && subject.quizzes.some((quiz) =>
        Array.isArray(quiz?.questions) && quiz.questions.some(hasCorruptedTf)
      )) ||
      (Array.isArray(subject?.wrongBank) && subject.wrongBank.some(hasCorruptedTf)) ||
      (subject?.lectureMissed && typeof subject.lectureMissed === "object" && !Array.isArray(subject.lectureMissed) &&
        Object.values(subject.lectureMissed).some((items) => Array.isArray(items) && items.some(hasCorruptedTf)))
    );
    const needsLectureMissedBackfill = storedSubjects.some((subject) =>
      !subject?.lectureMissed || typeof subject.lectureMissed !== "object" || Array.isArray(subject.lectureMissed)
    );
    const normalizedSubjects = storedSubjects.map(normalizeSubject);
    state.subjects = syncMerge.filterTombstonedData(
      normalizedSubjects, state.deletedSubjectIds, state.deletedQuizIds
    );
    let collapsedDuplicates = 0;
    state.subjects = state.subjects.map((subject) => {
      const nextWrongBank = [];
      const wrongIndexByKey = new Map();
      for (const rawItem of Array.isArray(subject.wrongBank) ? subject.wrongBank : []) {
        const item = normalizeWrongBankItem(rawItem);
        const key = getWrongBankQuestionId(item);
        const existingIndex = wrongIndexByKey.get(key);
        if (existingIndex === undefined) {
          wrongIndexByKey.set(key, nextWrongBank.length);
          nextWrongBank.push(item);
        } else {
          collapsedDuplicates++;
          const existing = nextWrongBank[existingIndex];
          const existingStreak = Number(existing.streak) || 0;
          const incomingStreak = Number(item.streak) || 0;
          if (incomingStreak > existingStreak ||
            (incomingStreak === existingStreak &&
              getSafeTimestamp(item.updatedAt) > getSafeTimestamp(existing.updatedAt))) {
            nextWrongBank[existingIndex] = item;
          }
        }
      }
      const nextLectureMissed = {};
      for (const [rawKey, rawItems] of Object.entries(subject.lectureMissed || {})) {
        const key = normalizeLectureTitle(rawKey);
        const list = Array.isArray(rawItems) ? rawItems : [];
        const deduped = [];
        for (const rawItem of list) {
          const beforeLen = deduped.length;
          const normalized = normalizeLectureMissedQuestion(rawItem);
          if (!normalized) continue;
          const itemKey = getLectureMissedQuestionKey(normalized);
          const alreadyExists = deduped.some((existing) => getLectureMissedQuestionKey(existing) === itemKey);
          appendUniqueLectureMissedQuestion(deduped, rawItem);
          if (alreadyExists && deduped.length === beforeLen) collapsedDuplicates++;
        }
        if (deduped.length > 0) nextLectureMissed[key] = deduped;
      }
      return {
        ...subject,
        wrongBank: nextWrongBank,
        lectureMissed: nextLectureMissed
      };
    });
    const rawActiveSession = data[STORAGE_KEYS.ACTIVE_SESSION];
    const repairedCandidateSession = rawActiveSession && Array.isArray(rawActiveSession.questions) && rawActiveSession.questions.length > 0
      ? repairActiveSessionQuestions(rawActiveSession)
      : null;
    const rawActiveSessionUpdatedAt = Math.max(
      getSafeTimestamp(data[STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]),
      getSafeTimestamp(repairedCandidateSession?.updatedAt)
    );
    const preReconcileSnapshot = {
      subjects: state.subjects,
      activeSession: repairedCandidateSession,
      activeSessionUpdatedAt: rawActiveSessionUpdatedAt,
      deletedQuizIds: state.deletedQuizIds,
      deletedSubjectIds: state.deletedSubjectIds
    };
    const orphanCleanupNow = Date.now();
    const reconciled = coreState.reconcileAppState(
      {
        subjects: state.subjects,
        deletedQuizIds: state.deletedQuizIds,
        deletedSubjectIds: state.deletedSubjectIds,
        activeSession: repairedCandidateSession,
        activeSessionUpdatedAt: rawActiveSessionUpdatedAt
      },
      getCoreStateHelpers(),
      { now: orphanCleanupNow, stampTombstones: true }
    );
    const totalRemovedOrphanWrong = reconciled.stats.removedWrongCount;
    const totalRemovedOrphanMissed = reconciled.stats.removedMissedCount;
    const totalRemovedOrphans = totalRemovedOrphanWrong + totalRemovedOrphanMissed;
    const clearedOrphanedSession = reconciled.stats.clearedSession;
    const hadAutomaticCleanup = clearedOrphanedSession || totalRemovedOrphans > 0;
    if (hadAutomaticCleanup) {
      createPreMigrationSnapshot(preReconcileSnapshot);
    }
    state.subjects = reconciled.subjects;
    const needsTombstoneFilter = state.subjects.length !== normalizedSubjects.length ||
      state.subjects.some((subject, index) => subject.quizzes.length !== normalizedSubjects[index]?.quizzes.length);
    state.pendingQuiz = data.pendingQuiz || null;
    state.autoBackupEnabled = data[STORAGE_KEYS.AUTO_BACKUP] !== false;
    state.gistId = typeof data[STORAGE_KEYS.GIST_ID] === "string" ? data[STORAGE_KEYS.GIST_ID] : "";
    state.githubToken = typeof data[STORAGE_KEYS.GITHUB_TOKEN] === "string" ? data[STORAGE_KEYS.GITHUB_TOKEN] : "";
    if (data[STORAGE_KEYS.AUTO_BACKUP] === undefined) {
      storageSet({ [STORAGE_KEYS.AUTO_BACKUP]: true }).catch((error) => {
        console.error("Unable to initialize auto-backup setting:", error);
      });
    }
    state.session = reconciled.activeSession;
    state.activeSessionUpdatedAt = reconciled.activeSessionUpdatedAt;
    if (collapsedDuplicates > 0) {
      console.info(`QuizForge: collapsed ${collapsedDuplicates} duplicate wrongBank/lectureMissed ${collapsedDuplicates === 1 ? "entry" : "entries"} during loadStorage().`);
    }
    if (hadAutomaticCleanup) {
      console.info(
        `QuizForge: reconciled state on load (clearedSession=${clearedOrphanedSession}, removedWrong=${totalRemovedOrphanWrong}, removedMissed=${totalRemovedOrphanMissed}).`
      );
      await storageSet({
        [STORAGE_KEYS.SUBJECTS]: state.subjects,
        [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
        [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
        [STORAGE_KEYS.ACTIVE_SESSION]: state.session,
        [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
      }).catch((error) => {
        console.error("Unable to persist reconciled state:", error);
      });
      await saveState().catch((error) => {
        console.error("Unable to propagate reconciled state cleanup:", error);
      });
    } else if (rawActiveSession && !state.session) {
      await storageRemove(STORAGE_KEYS.ACTIVE_SESSION).catch(() => {});
    }
    if (!hadAutomaticCleanup && (needsLectureMissedBackfill || needsTfRepair || collapsedDuplicates > 0)) {
      await storageSet({ [STORAGE_KEYS.SUBJECTS]: state.subjects }).catch((error) => {
        console.error("Unable to save per-lecture missed-question migration:", error);
      });
    }
    if (!hadAutomaticCleanup && (needsTombstoneFilter || needsLectureMissedBackfill || needsTfRepair || collapsedDuplicates > 0)) {
      await saveState().catch((error) => {
        console.error("Unable to apply saved deletion tombstones:", error);
      });
    }
  }

  function storageGet(keys) {
    if (isExtension) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.get(keys, (data) => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message));
          else resolve(data);
        });
      });
    }

    try {
      const data = {};
      keys.forEach((key) => {
        const value = window.localStorage.getItem(key);
        if (value !== null) data[key] = JSON.parse(value);
      });
      return Promise.resolve(data);
    } catch (error) {
      return Promise.reject(error);
    }
  }

  function touchSubject(subject, timestamp = Date.now()) {
    subject.updatedAt = timestamp;
    return timestamp;
  }

  function mergeTimedItems(localItems, remoteItems, getKey) {
    return syncMerge.mergeTimedItems(localItems, remoteItems, getKey);
  }

  function mergeTopicStats(localStats = {}, remoteStats = {}) {
    const merged = {};
    for (const topic of new Set([...Object.keys(localStats || {}), ...Object.keys(remoteStats || {})])) {
      const local = localStats?.[topic];
      const remote = remoteStats?.[topic];
      const localSeen = Number(local?.seen) || 0;
      const remoteSeen = Number(remote?.seen) || 0;
      const chosen = remoteSeen > localSeen ? remote : local || remote || {};
      merged[topic] = { ...chosen, seen: Number(chosen.seen) || 0, correct: Number(chosen.correct) || 0 };
    }
    return merged;
  }

  function mergeSubjectData(localSubject, remoteSubject, deletedQuizIds = {}) {
    const local = normalizeSubject(localSubject);
    const remote = normalizeSubject(remoteSubject);
    const latest = getSafeTimestamp(remote.updatedAt) > getSafeTimestamp(local.updatedAt) ? remote : local;
    const earlier = latest === local ? remote : local;
    const base = { ...earlier, ...latest };
    const quizzes = syncMerge.mergeQuizItems(local.quizzes, remote.quizzes, deletedQuizIds);
    const masteredQuestions = syncMerge.mergeTimestampMaps(
      local.masteredQuestions,
      remote.masteredQuestions
    );
    const lectureMissedClearedAt = syncMerge.mergeTimestampMaps(
      local.lectureMissedClearedAt,
      remote.lectureMissedClearedAt
    );
    const wrongBank = mergeTimedItems(
      local.wrongBank,
      remote.wrongBank,
      (item) => getWrongBankQuestionId(item)
    ).filter((item) => {
      const key = getWrongBankQuestionId(item);
      const masteredAt = masteredQuestions[key];
      return !(Number.isFinite(masteredAt) && masteredAt >= getSafeTimestamp(item.updatedAt));
    });
    const mergedLectureMissed = mergeLectureMissedMaps(latest.lectureMissed, earlier.lectureMissed);
    const lectureMissed = {};
    for (const [lectureKey, items] of Object.entries(mergedLectureMissed)) {
      const normalizedKey = normalizeLectureTitle(lectureKey);
      const clearedAt = lectureMissedClearedAt[normalizedKey];
      const kept = (Array.isArray(items) ? items : []).filter((item) => {
        const itemUpdatedAt = getSafeTimestamp(item.updatedAt);
        if (Number.isFinite(clearedAt) && clearedAt >= itemUpdatedAt) return false;
        const key = getLectureMissedQuestionKey(item);
        const masteredAt = masteredQuestions[key];
        return !(Number.isFinite(masteredAt) && masteredAt >= itemUpdatedAt);
      });
      if (kept.length > 0) lectureMissed[lectureKey] = kept;
    }

    const mergedSubject = normalizeSubject({
      ...base,
      id: local.id || remote.id,
      name: latest.name || local.name || remote.name,
      createdAt: Math.min(getSafeTimestamp(local.createdAt), getSafeTimestamp(remote.createdAt)),
      updatedAt: Math.max(getSafeTimestamp(local.updatedAt), getSafeTimestamp(remote.updatedAt)),
      quizzes,
      wrongBank,
      lectureMissed,
      masteredQuestions,
      lectureMissedClearedAt,
      topicStats: mergeTopicStats(local.topicStats, remote.topicStats)
    });
    return pruneOrphanedWrongQuestions(mergedSubject, 0, { stampTombstones: false }).subject;
  }

  function mergeQuizData(local, remote) {
    const deletedQuizIds = syncMerge.mergeTimestampMaps(local?.deletedQuizIds, remote?.deletedQuizIds);
    const deletedSubjectIds = syncMerge.mergeTimestampMaps(local?.deletedSubjectIds, remote?.deletedSubjectIds);
    const deviceAcks = syncMerge.mergeTimestampMaps(local?.deviceAcks, remote?.deviceAcks);
    const subjects = [];
    const candidates = [
      ...(Array.isArray(local?.subjects) ? local.subjects : []),
      ...(Array.isArray(remote?.subjects) ? remote.subjects : [])
    ].filter((subject) => subject &&
      !Object.prototype.hasOwnProperty.call(deletedSubjectIds, String(subject.id || "")));
    for (const rawSubject of candidates) {
      const subject = normalizeSubject(rawSubject);
      const name = String(subject.name || "").trim().toLowerCase();
      const index = subjects.findIndex((existing) =>
        (subject.id && existing.id === subject.id) ||
        (name && String(existing.name || "").trim().toLowerCase() === name)
      );
      if (index === -1) subjects.push(subject);
      else subjects[index] = mergeSubjectData(subjects[index], subject, deletedQuizIds);
    }
    const mergedSubjects = syncMerge.filterTombstonedData(subjects, deletedSubjectIds, deletedQuizIds);
    const mergedSession = syncMerge.mergeActiveSession(
      local,
      remote,
      mergedSubjects,
      deletedSubjectIds,
      deletedQuizIds
    );
    const reconciled = coreState.reconcileAppState(
      {
        subjects: mergedSubjects,
        deletedQuizIds,
        deletedSubjectIds,
        activeSession: mergedSession.activeSession,
        activeSessionUpdatedAt: mergedSession.activeSessionUpdatedAt
      },
      getCoreStateHelpers(),
      { stampTombstones: false }
    );
    return {
      version: Math.max(Number(local?.version) || 1, Number(remote?.version) || 1),
      deletedQuizIds,
      deletedSubjectIds,
      deviceAcks,
      subjects: reconciled.subjects,
      activeSession: reconciled.activeSession,
      activeSessionUpdatedAt: reconciled.activeSessionUpdatedAt
    };
  }

  function canonicalCloudData(data) {
    const deletedQuizIds = syncMerge.normalizeTimestampMap(data?.deletedQuizIds);
    const deletedSubjectIds = syncMerge.normalizeTimestampMap(data?.deletedSubjectIds);
    const subjects = syncMerge.filterTombstonedData(
      Array.isArray(data?.subjects) ? data.subjects : [], deletedSubjectIds, deletedQuizIds
    )
      .map(normalizeSubject)
      .sort((a, b) => String(a.id || a.name).localeCompare(String(b.id || b.name)))
      .map((subject) => ({
        ...subject,
        quizzes: [...subject.quizzes].sort((a, b) => String(a.id || a.title).localeCompare(String(b.id || b.title))),
        wrongBank: [...subject.wrongBank].sort((a, b) => getWrongBankQuestionId(a).localeCompare(getWrongBankQuestionId(b))),
        topicStats: Object.fromEntries(Object.entries(subject.topicStats || {}).sort(([a], [b]) => a.localeCompare(b)))
      }));
    const activeSession = data?.activeSession &&
      typeof data.activeSession === "object" &&
      Array.isArray(data.activeSession.questions) &&
      data.activeSession.questions.length > 0
      ? data.activeSession
      : null;
    const activeSessionUpdatedAt = getSafeTimestamp(
      data?.activeSessionUpdatedAt,
      getSafeTimestamp(activeSession?.updatedAt)
    );
    return {
      version: Number(data?.version) || 1,
      subjects,
      deletedQuizIds: Object.fromEntries(Object.entries(deletedQuizIds).sort(([a], [b]) => a.localeCompare(b))),
      deletedSubjectIds: Object.fromEntries(Object.entries(deletedSubjectIds).sort(([a], [b]) => a.localeCompare(b))),
      deviceAcks: Object.fromEntries(Object.entries(syncMerge.normalizeTimestampMap(data?.deviceAcks))
        .sort(([a], [b]) => a.localeCompare(b))),
      activeSession,
      activeSessionUpdatedAt
    };
  }

  function canonicalContentOnly(data) {
    const canonical = canonicalCloudData(data);
    return {
      version: canonical.version,
      subjects: canonical.subjects,
      deletedQuizIds: canonical.deletedQuizIds,
      deletedSubjectIds: canonical.deletedSubjectIds,
      activeSession: canonical.activeSession,
      activeSessionUpdatedAt: canonical.activeSessionUpdatedAt
    };
  }

  function getRateLimitDelayMs(response) {
    const retryAfter = response?.headers?.get?.("Retry-After");
    if (retryAfter) {
      const asSeconds = Number(retryAfter);
      if (Number.isFinite(asSeconds) && asSeconds >= 0) {
        return Math.min(RATE_LIMIT_MAX_MS, Math.max(RATE_LIMIT_MIN_MS, asSeconds * 1000));
      }
      const asDateMs = Date.parse(retryAfter);
      if (Number.isFinite(asDateMs)) {
        return Math.min(RATE_LIMIT_MAX_MS, Math.max(RATE_LIMIT_MIN_MS, asDateMs - Date.now()));
      }
    }
    const remaining = response?.headers?.get?.("x-ratelimit-remaining");
    const resetSec = Number(response?.headers?.get?.("x-ratelimit-reset"));
    if (remaining === "0" && Number.isFinite(resetSec) && resetSec > 0) {
      const deltaMs = resetSec * 1000 - Date.now();
      return Math.min(RATE_LIMIT_MAX_MS, Math.max(RATE_LIMIT_MIN_MS, deltaMs));
    }
    return RATE_LIMIT_DEFAULT_MS;
  }

  async function parseGitHubError(response, fallbackPrefix) {
    let detail = "";
    try {
      const json = await response.json();
      if (json && typeof json.message === "string") {
        detail = sanitizeSyncErrorMessage(json.message).slice(0, 140);
      }
    } catch {
      // Ignore non-JSON error body
    }
    const suffix = detail ? `: ${detail}` : ".";
    const error = new Error(`${fallbackPrefix} (${response.status})${suffix}`);
    error.status = response.status;
    error.retryAfterMs = (response.status === 403 || response.status === 429)
      ? getRateLimitDelayMs(response)
      : 0;
    return error;
  }

  function stableStringify(value) {
    if (Array.isArray(value)) {
      return `[${value.map((item) => (item === undefined || typeof item === "function" || typeof item === "symbol" ? "null" : stableStringify(item))).join(",")}]`;
    }
    if (value && typeof value === "object") {
      return `{${Object.keys(value)
        .sort()
        .filter((key) => value[key] !== undefined && typeof value[key] !== "function" && typeof value[key] !== "symbol")
        .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
        .join(",")}}`;
    }
    return JSON.stringify(value);
  }

  let lastSyncError = "";

  function sanitizeSyncErrorMessage(message) {
    let text = String(message || "Unknown sync error");
    if (state.githubToken) text = text.split(state.githubToken).join("[redacted]");
    if (state.gistId) text = text.split(state.gistId).join("[redacted]");
    return text;
  }

  function setCloudSyncStatus(status, errorMessage = "") {
    els.cloudSyncStatus.textContent = status;
    els.cloudSyncStatus.dataset.status = status.toLowerCase().replace(/\s+/g, "-");
    if (status === "Sync Error" || status === "Rate Limited") {
      lastSyncError = sanitizeSyncErrorMessage(errorMessage || lastSyncError || "Unknown sync error");
      els.cloudSyncStatus.title = lastSyncError;
    } else {
      lastSyncError = "";
      els.cloudSyncStatus.title = "";
    }
  }

  function getCloudSyncHeaders(token = state.githubToken) {
    return {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28"
    };
  }

  async function pushCloudData(data, gistId = state.gistId, token = state.githubToken) {
    const payload = canonicalCloudData(data);
    const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
      method: "PATCH",
      headers: { ...getCloudSyncHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({
        files: {
          "quizforge-sync.json": { content: JSON.stringify(payload) }
        }
      })
    });
    if (!response.ok) throw await parseGitHubError(response, "GitHub Gist update failed");
  }

  async function syncNow(options = {}) {
    const manual = Boolean(options && typeof options === "object" && options.manual);
    if (!state.gistId || !state.githubToken) {
      setCloudSyncStatus("Local Only");
      return false;
    }
    if (Date.now() < syncBackoffUntil) {
      if (manual) {
        const secs = Math.max(1, Math.ceil((syncBackoffUntil - Date.now()) / 1000));
        const msg = `GitHub rate limit — retry in ${secs}s`;
        setCloudSyncStatus("Rate Limited", msg);
        showToast(msg);
      }
      return false;
    }
    if (syncPromise) {
      syncAgainRequested = true;
      return syncPromise;
    }
    const gistId = state.gistId;
    const githubToken = state.githubToken;

    syncPromise = (async () => {
      let lastSyncSucceeded = false;
      setCloudSyncStatus("Syncing...");
      try {
        const response = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, {
          headers: getCloudSyncHeaders(githubToken)
        });
        if (!response.ok) throw await parseGitHubError(response, "GitHub Gist fetch failed");
        const gist = await response.json();
        const file = gist.files?.["quizforge-sync.json"];
        const fetchRawGistFile = async (rawUrlString) => {
          const rawUrl = new URL(rawUrlString);
          if (rawUrl.protocol !== "https:" || rawUrl.hostname !== "gist.githubusercontent.com") {
            throw new Error("GitHub returned an unexpected Gist file URL.");
          }
          const rawResponse = await fetch(rawUrl.href, { cache: "no-store" });
          if (!rawResponse.ok) throw new Error(`GitHub Gist file fetch failed (${rawResponse.status}).`);
          return JSON.parse(await rawResponse.text());
        };
        let remoteData = { version: 1, subjects: [] };
        if (file?.content && !file.truncated) {
          try {
            remoteData = JSON.parse(file.content);
          } catch (error) {
            if (error instanceof SyntaxError && file?.raw_url) {
              remoteData = await fetchRawGistFile(file.raw_url);
            } else {
              throw error;
            }
          }
        } else if (file?.raw_url) {
          remoteData = await fetchRawGistFile(file.raw_url);
        }

        if (!state.syncClientId) {
          const sessionKey = "quizforgeSyncClientId";
          try {
            state.syncClientId = sessionStorage.getItem(sessionKey) || generateId("client");
            sessionStorage.setItem(sessionKey, state.syncClientId);
          } catch {
            state.syncClientId = generateId("client");
          }
        }
        const syncTime = Date.now();
        const localData = {
          version: 1,
          subjects: state.subjects,
          deletedQuizIds: state.deletedQuizIds,
          deletedSubjectIds: state.deletedSubjectIds,
          deviceAcks: state.syncDeviceAcks,
          activeSession: state.session,
          activeSessionUpdatedAt: state.activeSessionUpdatedAt
        };
        const mergedData = mergeQuizData(localData, remoteData);
        mergedData.deletedQuizIds = syncMerge.pruneAcknowledgedTombstones(
          mergedData.deletedQuizIds, mergedData.deviceAcks, syncTime
        );
        mergedData.deletedSubjectIds = syncMerge.pruneAcknowledgedTombstones(
          mergedData.deletedSubjectIds, mergedData.deviceAcks, syncTime
        );
        const localContentString = stableStringify(canonicalContentOnly(localData));
        const mergedContentString = stableStringify(canonicalContentOnly(mergedData));
        const remoteContentString = stableStringify(canonicalContentOnly(remoteData));
        const hasTombstones = Object.keys(mergedData.deletedQuizIds).length > 0 ||
          Object.keys(mergedData.deletedSubjectIds).length > 0;
        const remoteAck = Number(remoteData?.deviceAcks?.[state.syncClientId]) || 0;
        const needsAckUpdate = hasTombstones && (!remoteAck || (syncTime - remoteAck > DEVICE_ACK_INTERVAL_MS));
        const contentChanged = mergedContentString !== remoteContentString;
        const shouldPush = contentChanged || needsAckUpdate;
        if (shouldPush) {
          mergedData.deviceAcks = syncMerge.mergeTimestampMaps(mergedData.deviceAcks, {
            [state.syncClientId]: syncTime
          });
          state.syncDeviceAcks = mergedData.deviceAcks;
        }
        if (mergedContentString !== localContentString) {
          const previousState = {
            subjects: state.subjects,
            deletedQuizIds: state.deletedQuizIds,
            deletedSubjectIds: state.deletedSubjectIds,
            syncDeviceAcks: state.syncDeviceAcks,
            session: state.session,
            activeSessionUpdatedAt: state.activeSessionUpdatedAt
          };
          state.subjects = mergedData.subjects;
          state.deletedQuizIds = mergedData.deletedQuizIds;
          state.deletedSubjectIds = mergedData.deletedSubjectIds;
          state.syncDeviceAcks = mergedData.deviceAcks;
          state.session = repairActiveSessionQuestions(mergedData.activeSession);
          state.activeSessionUpdatedAt = mergedData.activeSessionUpdatedAt;
          applyingRemoteSync = true;
          try {
            await storageSet({
              [STORAGE_KEYS.SUBJECTS]: state.subjects,
              [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
              [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
              [STORAGE_KEYS.SYNC_DEVICE_ACKS]: state.syncDeviceAcks,
              [STORAGE_KEYS.ACTIVE_SESSION]: state.session,
              [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
            });
          } catch (error) {
            Object.assign(state, previousState);
            throw error;
          } finally {
            applyingRemoteSync = false;
          }
          rerenderCurrentDataView();
        } else if (shouldPush) {
          state.deletedQuizIds = mergedData.deletedQuizIds;
          state.deletedSubjectIds = mergedData.deletedSubjectIds;
          state.syncDeviceAcks = mergedData.deviceAcks;
          applyingRemoteSync = true;
          try {
            await storageSet({
              [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
              [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
              [STORAGE_KEYS.SYNC_DEVICE_ACKS]: state.syncDeviceAcks
            });
          } finally {
            applyingRemoteSync = false;
          }
        }
        if (shouldPush) await pushCloudData(mergedData, gistId, githubToken);
        syncBackoffUntil = 0;
        lastSyncSucceeded = true;
        lastSyncAt = Date.now();
        setCloudSyncStatus("Synced");
        return true;
      } catch (error) {
        const message = sanitizeSyncErrorMessage(error?.message || "Unknown sync error");
        lastSyncError = message;
        syncAgainRequested = false;
        if (error?.retryAfterMs > 0) {
          syncBackoffUntil = Date.now() + error.retryAfterMs;
          if (autoPushTimer) {
            clearTimeout(autoPushTimer);
            autoPushTimer = null;
          }
          const secs = Math.max(1, Math.ceil(error.retryAfterMs / 1000));
          setCloudSyncStatus("Rate Limited", `GitHub rate limit — retry in ${secs}s`);
          if (manual) showToast(`GitHub rate limit — retry in ${secs}s`);
        } else {
          setCloudSyncStatus("Sync Error", message);
          if (manual) showToast(`Sync failed: ${message}`);
        }
        console.error("QuizForge sync error:", message);
        return false;
      } finally {
        syncPromise = null;
        if (syncAgainRequested && lastSyncSucceeded && Date.now() >= syncBackoffUntil) {
          syncAgainRequested = false;
          setTimeout(() => syncNow(), 1500);
        }
      }
    })();
    return syncPromise;
  }

  function scheduleAutoPush() {
    if (!state.gistId || !state.githubToken) {
      setCloudSyncStatus("Local Only");
      return;
    }
    if (autoPushTimer) clearTimeout(autoPushTimer);
    autoPushTimer = setTimeout(() => {
      autoPushTimer = null;
      syncNow();
    }, 15_000);
  }

  async function saveCloudSyncSettings() {
    syncBackoffUntil = 0;
    state.gistId = els.gistIdInput.value.trim();
    state.githubToken = els.githubTokenInput.value.trim();
    try {
      await storageSet({
        [STORAGE_KEYS.GIST_ID]: state.gistId,
        [STORAGE_KEYS.GITHUB_TOKEN]: state.githubToken
      });
    } catch (error) {
      setCloudSyncStatus("Sync Error");
      showToast(`Unable to save cloud sync settings: ${error.message}`);
      return;
    }
    if (!state.gistId || !state.githubToken) {
      setCloudSyncStatus("Local Only");
      showToast("Cloud sync settings saved locally. Enter both values to sync.");
      return;
    }
    await syncNow();
  }

  function rerenderCurrentDataView() {
    if (!views.home.classList.contains("hidden")) renderHome();
    else if (!views.subject.classList.contains("hidden")) renderSubject();
    else if (!views.player.classList.contains("hidden")) {
      if (state.session) renderPlayer();
      else renderHome();
    }
  }

  function saveState() {
    const promise = storageSet({
      [STORAGE_KEYS.SUBJECTS]: state.subjects,
      [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
      [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
      [STORAGE_KEYS.SYNC_DEVICE_ACKS]: state.syncDeviceAcks
    });
    scheduleAutoPush();
    return promise;
  }

  function saveSubjects() {
    return saveState();
  }

  function syncAfterDeletion() {
    if (autoPushTimer) {
      clearTimeout(autoPushTimer);
      autoPushTimer = null;
    }
    syncNow();
  }

  function clearPendingQuiz() {
    return storageRemove(STORAGE_KEYS.PENDING_QUIZ).then(() => {
      state.pendingQuiz = null;
    });
  }

  function stampActiveSession(timestamp = Date.now()) {
    if (state.session) state.session.updatedAt = timestamp;
    state.activeSessionUpdatedAt = timestamp;
    return timestamp;
  }

  function saveActiveSession() {
    return storageSet({
      [STORAGE_KEYS.ACTIVE_SESSION]: state.session,
      [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
    });
  }

  async function clearActiveSession() {
    await sessionSavePromise.catch(() => {});
    state.session = null;
    state.activeSessionUpdatedAt = Date.now();
    await storageSet({
      [STORAGE_KEYS.ACTIVE_SESSION]: null,
      [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
    });
    scheduleAutoPush();
  }

  function persistSession() {
    sessionSavePromise = saveActiveSession();
    sessionSavePromise.catch((error) => console.error("Unable to save active quiz session:", error));
    return sessionSavePromise;
  }

  function persistAnswerState() {
    answerSavePromise = storageSet({
      [STORAGE_KEYS.SUBJECTS]: state.subjects,
      [STORAGE_KEYS.DELETED_QUIZ_IDS]: state.deletedQuizIds,
      [STORAGE_KEYS.DELETED_SUBJECT_IDS]: state.deletedSubjectIds,
      [STORAGE_KEYS.ACTIVE_SESSION]: state.session,
      [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
    });
    sessionSavePromise = answerSavePromise;
    answerSavePromise.catch((error) => console.error("Unable to save answer progress:", error));
    scheduleAutoPush();
    return answerSavePromise;
  }

  const ARABIC_CHAR_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;
  const ARABIC_CHAR_GLOBAL_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
  const LATIN_CHAR_RE = /[A-Za-z]/;
  const LATIN_CHAR_GLOBAL_RE = /[A-Za-z]/g;

  function detectTextDirection(text) {
    const str = typeof text === "string" ? text : "";
    const arabicMatches = str.match(ARABIC_CHAR_GLOBAL_RE);
    const latinMatches = str.match(LATIN_CHAR_GLOBAL_RE);
    const arabicCount = arabicMatches ? arabicMatches.length : 0;
    const latinCount = latinMatches ? latinMatches.length : 0;
    if (arabicCount === 0) return "ltr";
    if (latinCount === 0) return "rtl";
    if (arabicCount >= 3 && arabicCount >= latinCount * 0.35) return "rtl";
    for (let i = 0; i < str.length; i += 1) {
      const ch = str[i];
      if (ARABIC_CHAR_RE.test(ch)) return "rtl";
      if (LATIN_CHAR_RE.test(ch)) return "ltr";
    }
    return "ltr";
  }

  function splitBidiBlocks(text) {
    const raw = typeof text === "string" ? text : "";
    const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const blocks = [];
    for (const line of lines) {
      if (/\s+\|\s+/.test(line)) {
        const parts = line.split(/\s+\|\s+/).map((part) => part.trim()).filter(Boolean);
        const hasArabicSide = parts.some((part) => ARABIC_CHAR_RE.test(part));
        const hasLatinSide = parts.some((part) => LATIN_CHAR_RE.test(part));
        if (parts.length > 1 && hasArabicSide && hasLatinSide) {
          blocks.push(...parts);
          continue;
        }
      }
      blocks.push(line);
    }
    return blocks;
  }

  function renderBidiBlocks(container, text, { prefixBadge = null } = {}) {
    container.replaceChildren();
    const blocks = splitBidiBlocks(text);
    if (!blocks.length) {
      if (prefixBadge) container.append(prefixBadge);
      return;
    }
    blocks.forEach((blockText, index) => {
      const dir = detectTextDirection(blockText);
      const block = document.createElement("div");
      block.className = `bidi-block ${dir === "rtl" ? "is-rtl" : "is-ltr"}`;
      block.setAttribute("dir", dir);
      if (index === 0 && prefixBadge) {
        block.append(prefixBadge, document.createTextNode(blockText));
      } else {
        block.textContent = blockText;
      }
      container.append(block);
    });
  }

  function createExplanationElement(text, className = "") {
    if (typeof text !== "string" || !text.trim()) return null;
    const explanation = document.createElement("div");
    explanation.className = `question-explanation${className ? ` ${className}` : ""}`;
    const content = document.createElement("div");
    content.className = "question-explanation-content";
    renderBidiBlocks(content, text.trim());
    explanation.append(content);
    return explanation;
  }

  // View Navigation
  function getVisibleViewName() {
    return Object.entries(views).find(([, element]) => !element.classList.contains("hidden"))?.[0] || "home";
  }

  function isSameRoute(route, viewName, subjectId) {
    return route?.view === viewName && (route.subjectId || null) === (subjectId || null);
  }

  function syncViewHistory(viewName) {
    if (handlingHistoryPop || !window.history?.pushState) return;

    const subjectId = viewName === "home" ? null : state.currentSubjectId;
    const current = window.history.state;
    if (current?.quizForge && isSameRoute(current, viewName, subjectId)) return;

    const next = { quizForge: true, view: viewName, subjectId: subjectId || null };
    if (current?.quizForge && current.modal) {
      window.history.replaceState({ ...current, ...next, modal: current.modal }, "", window.location.href);
      return;
    }

    if (current?.quizForge && viewName === "results" && current.view === "player") {
      next.previous = current.previous || { view: current.view, subjectId: current.subjectId || null };
      window.history.replaceState(next, "", window.location.href);
      return;
    }

    if (current?.quizForge) {
      next.previous = {
        view: current.view || "home",
        subjectId: current.subjectId || null,
        previous: current.previous || null
      };
      window.history.pushState(next, "", window.location.href);
    } else {
      window.history.replaceState(next, "", window.location.href);
    }
  }

  function renderHistoryView(viewName, subjectId) {
    state.currentSubjectId = viewName === "home" ? null : subjectId || null;
    if (viewName === "home") {
      renderHome();
    } else if (viewName === "subject") {
      renderSubject();
    } else if (viewName === "player") {
      renderPlayer();
    } else if (viewName === "results") {
      showView("results");
    } else {
      renderHome();
    }
  }

  function handleHistoryPopState(event) {
    const target = event.state;
    if (!target?.quizForge) {
      document.querySelectorAll(".modal-backdrop").forEach((modal) => modal.classList.add("hidden"));
      return;
    }

    handlingHistoryPop = true;
    try {
      let viewName = ["home", "subject", "player", "results"].includes(target.view) ? target.view : "home";
      let subjectId = viewName === "home" ? null : target.subjectId || null;
      const currentView = getVisibleViewName();
      let routeAdjusted = viewName !== target.view;

      document.querySelectorAll(".modal-backdrop").forEach((modal) => {
        modal.classList.toggle("hidden", modal.id !== target.modal);
      });
      syncSettingsGearState(!els.modalSettings.classList.contains("hidden"));

      if (viewName === "subject" && !state.subjects.some((subject) => subject.id === subjectId)) {
        viewName = "home";
        subjectId = null;
        routeAdjusted = true;
      } else if (viewName === "player" && (!state.session || state.session.subjectId !== subjectId)) {
        viewName = state.subjects.some((subject) => subject.id === subjectId) ? "subject" : "home";
        subjectId = viewName === "home" ? null : subjectId;
        routeAdjusted = true;
      }

      if (routeAdjusted) {
        window.history.replaceState({ ...target, view: viewName, subjectId }, "", window.location.href);
      }

      const routeChanged = currentView !== viewName ||
        (viewName !== "home" && state.currentSubjectId !== subjectId);
      if (routeChanged) renderHistoryView(viewName, subjectId);
      else showView(viewName);
    } finally {
      handlingHistoryPop = false;
    }
  }

  function initializeNavigationHistory() {
    const existing = window.history.state;
    const initial = {
      ...(existing && typeof existing === "object" ? existing : {}),
      quizForge: true,
      view: "home",
      subjectId: null
    };
    delete initial.modal;
    delete initial.previous;
    window.history.replaceState(initial, "", window.location.href);
    window.addEventListener("popstate", handleHistoryPopState);
  }

  function navigateBackTo(viewName, subjectId = null) {
    const routeSubjectId = viewName === "home" ? null : subjectId || null;
    const current = window.history.state;
    if (current?.quizForge && !current.modal) {
      let previous = current.previous;
      let backSteps = 1;
      while (previous) {
        if (isSameRoute(previous, viewName, routeSubjectId)) {
          window.history.go(-backSteps);
          return;
        }
        previous = previous.previous;
        backSteps++;
      }
    }

    if (current?.quizForge) {
      const replacement = { ...current, view: viewName, subjectId: routeSubjectId };
      delete replacement.modal;
      window.history.replaceState(replacement, "", window.location.href);
    }
    renderHistoryView(viewName, routeSubjectId);
  }

  function showView(viewName) {
    if (viewName !== "player") Streak.clear();
    syncViewHistory(viewName);
    Object.entries(views).forEach(([key, el]) => {
      el.classList.toggle("hidden", key !== viewName);
    });
    if (window.matchMedia("(max-width: 768px)").matches) window.scrollTo(0, 0);

    const subject = getCurrentSubject();
    if (viewName === "home" || !subject) {
      els.breadcrumbSep.classList.add("hidden");
      els.breadcrumbSubject.classList.add("hidden");
    } else {
      els.breadcrumbSep.classList.remove("hidden");
      els.breadcrumbSubject.classList.remove("hidden");
      els.breadcrumbSubject.textContent = subject.name;
    }
  }

  function getCurrentSubject() {
    return state.subjects.find((s) => s.id === state.currentSubjectId) || null;
  }

  // Two-Tap Delete Helper (no alert/confirm)
  function setupTwoTapDelete(button, defaultLabel, confirmLabel, onConfirm) {
    let armed = false;
    let timer = null;
    button.textContent = defaultLabel;

    button.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!armed) {
        armed = true;
        button.textContent = confirmLabel;
        button.classList.remove("btn-danger-outline");
        button.classList.add("btn-danger-confirm");
        timer = setTimeout(() => {
          armed = false;
          button.textContent = defaultLabel;
          button.classList.remove("btn-danger-confirm");
          button.classList.add("btn-danger-outline");
        }, 3500);
      } else {
        clearTimeout(timer);
        onConfirm();
      }
    });
  }

  // Render Home Dashboard
  function renderHome() {
    state.currentSubjectId = null;
    showView("home");

    const hasActiveSession = Boolean(state.session && Array.isArray(state.session.questions));
    els.activeSessionCard.classList.toggle("hidden", !hasActiveSession);
    if (hasActiveSession) {
      const current = Math.min(state.session.currentIndex + 1, state.session.questions.length);
      els.activeSessionSummary.textContent = `${state.session.title} • Question ${current} of ${state.session.questions.length}`;
    }

    els.subjectsGrid.innerHTML = "";
    if (state.subjects.length === 0) {
      els.homeEmptyState.classList.remove("hidden");
      return;
    }
    els.homeEmptyState.classList.add("hidden");

    for (const subj of state.subjects) {
      const quizCount = (subj.quizzes || []).length;
      const wrongCount = (subj.wrongBank || []).length;

      const card = document.createElement("div");
      card.className = "glass-card subject-card";
      card.dataset.subjectId = subj.id;

      const top = document.createElement("div");
      const title = document.createElement("h3");
      title.className = "subject-card-title";
      title.textContent = subj.name;

      const stats = document.createElement("div");
      stats.className = "subject-card-stats";

      const quizPill = document.createElement("span");
      quizPill.className = "stat-pill";
      quizPill.textContent = `${quizCount} ${quizCount === 1 ? "quiz" : "quizzes"}`;

      const wrongPill = document.createElement("span");
      wrongPill.className = "stat-pill" + (wrongCount > 0 ? " has-wrong" : "");
      wrongPill.textContent = `${wrongCount} wrong bank`;

      stats.append(quizPill, wrongPill);
      top.append(title, stats);

      const footer = document.createElement("div");
      footer.className = "subject-card-footer";

      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "btn btn-ghost btn-sm";
      openBtn.textContent = "Open →";
      openBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        openSubject(subj.id);
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-outline btn-sm";
      setupTwoTapDelete(delBtn, "Delete", "Tap again to delete", async () => {
        const removedWrongBank = (subj.wrongBank || []).length > 0;
        const deletedAt = Date.now();
        const previousState = {
          subjects: state.subjects,
          deletedQuizIds: state.deletedQuizIds,
          deletedSubjectIds: state.deletedSubjectIds,
          session: state.session,
          activeSessionUpdatedAt: state.activeSessionUpdatedAt
        };
        state.deletedSubjectIds = { ...state.deletedSubjectIds, [subj.id]: deletedAt };
        for (const quiz of subj.quizzes || []) {
          state.deletedQuizIds = {
            ...state.deletedQuizIds,
            [getQuizStorageId(quiz)]: deletedAt
          };
        }
        const reconciled = coreState.reconcileAppState(
          {
            subjects: state.subjects.filter((s) => s.id !== subj.id),
            deletedQuizIds: state.deletedQuizIds,
            deletedSubjectIds: state.deletedSubjectIds,
            activeSession: state.session,
            activeSessionUpdatedAt: state.activeSessionUpdatedAt
          },
          getCoreStateHelpers(),
          { now: deletedAt, stampTombstones: true }
        );
        state.subjects = reconciled.subjects;
        state.session = reconciled.activeSession;
        state.activeSessionUpdatedAt = reconciled.activeSessionUpdatedAt;
        try {
          if (reconciled.stats.clearedSession) {
            await storageSet({
              [STORAGE_KEYS.ACTIVE_SESSION]: null,
              [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
            });
          }
          await saveState();
        } catch (error) {
          Object.assign(state, previousState);
          renderHome();
          showToast(`Unable to delete subject: ${error.message}`);
          return;
        }
        if (removedWrongBank) triggerAutoBackup();
        renderHome();
        const sessionSuffix = reconciled.stats.clearedSession ? " (closed active session)" : "";
        showToast(`Deleted "${subj.name}"${sessionSuffix}.`);
        syncAfterDeletion();
      });

      footer.append(openBtn, delBtn);
      card.append(top, footer);
      card.addEventListener("click", () => openSubject(subj.id));
      els.subjectsGrid.appendChild(card);
    }
  }

  // Open & Render Subject View
  function openSubject(subjectId) {
    state.currentSubjectId = subjectId;
    renderSubject();
  }

  function getTopicQuestions(subject, topic) {
    const candidates = [
      ...(subject.quizzes || []).flatMap((quiz) => quiz.questions || []),
      ...(subject.wrongBank || [])
    ];
    const found = new Map();
    for (const item of candidates) {
      if (getQuestionTopic(item.t) !== topic || !Array.isArray(item.o)) continue;
      const id = getWrongBankQuestionId(item);
      if (!found.has(id)) {
        found.set(id, {
          q: item.q,
          o: item.o,
          ...(typeof item.e === "string" ? { e: item.e } : {}),
          t: topic
        });
      }
    }
    return [...found.values()];
  }

  function getTopicHeatmapStyles(accuracyPct) {
    const rawPct = Number(accuracyPct);
    const pct = Math.min(100, Math.max(0, Number.isFinite(rawPct) ? rawPct : 0));
    const anchors = [
      { pct: 0, hue: 356 },
      { pct: 50, hue: 34 },
      { pct: 70, hue: 95 },
      { pct: 100, hue: 148 }
    ];
    let hue = anchors[anchors.length - 1].hue;

    for (let index = 0; index < anchors.length - 1; index++) {
      const start = anchors[index];
      const end = anchors[index + 1];
      if (pct > end.pct) continue;
      const progress = (pct - start.pct) / (end.pct - start.pct);
      const easedProgress = progress * progress * (3 - 2 * progress);
      const startHue = index === 0 && start.hue === 356 ? 356 : start.hue;
      const endHue = index === 0 ? end.hue + 360 : end.hue;
      hue = startHue + (endHue - startHue) * easedProgress;
      if (hue >= 360) hue -= 360;
      break;
    }

    const saturation = 58 + (pct / 100) * 10;
    const hueValue = Number(hue.toFixed(2));
    const saturationValue = Number(saturation.toFixed(2));
    return {
      "--topic-hue": `${hueValue}`,
      "--topic-saturation": `${saturationValue}%`
    };
  }

  function renderTopicAccuracy(subject) {
    const lectureGroups = getLectureGroups(subject.quizzes || []);
    const topics = Object.entries(subject.topicStats || {})
      .map(([topic, stats]) => ({
        topic,
        seen: Number(stats?.seen) || 0,
        correct: Number(stats?.correct) || 0
      }))
      .filter((item) => item.seen >= 3)
      .map((item) => ({ ...item, accuracy: item.correct / item.seen }))
      .sort((a, b) => a.accuracy - b.accuracy || a.topic.localeCompare(b.topic));

    els.topicAccuracyList.innerHTML = "";
    if (els.topicAccuracyCount) {
      els.topicAccuracyCount.textContent = `${topics.length} ${topics.length === 1 ? "topic" : "topics"}`;
    }
    els.topicAccuracySection.classList.toggle("hidden", topics.length === 0);
    for (const item of topics) {
      const row = document.createElement("div");
      row.className = "topic-accuracy-row topic-card";
      Object.entries(getTopicHeatmapStyles(item.accuracy * 100)).forEach(([property, value]) => {
        row.style.setProperty(property, value);
      });
      const info = document.createElement("div");
      const name = document.createElement("h4");
      name.className = "topic-accuracy-name";
      name.textContent = item.topic;
      const meta = document.createElement("div");
      meta.className = "topic-accuracy-meta";
      const accuracy = document.createElement("span");
      accuracy.className = "topic-accuracy-value";
      accuracy.textContent = `${Math.round(item.accuracy * 100)}% accuracy`;
      const answered = document.createElement("span");
      answered.className = "topic-accuracy-answered";
      answered.textContent = `${item.seen} answered`;
      meta.append(accuracy, document.createTextNode(" • "), answered);
      info.append(name, meta);

      const questions = getTopicQuestions(subject, item.topic);
      const lectureMatches = lectureGroups.filter((group) => questions.length > 0 && questions.every((question) =>
        group.quizzes.some((quiz) => (quiz.questions || []).some((candidate) =>
          normalizeQuestionText(candidate?.q) === normalizeQuestionText(question.q)
        ))
      ));
      const lectureContext = lectureMatches.length === 1 ? lectureMatches[0] : null;
      const drillBtn = document.createElement("button");
      drillBtn.type = "button";
      drillBtn.className = "btn btn-ghost btn-sm";
      drillBtn.textContent = "Drill";
      drillBtn.disabled = questions.length === 0;
      drillBtn.addEventListener("click", () => {
        if (!questions.length) return;
        startQuizSession({
          subjectId: subject.id,
          title: `${item.topic} — Topic Drill`,
          rawQuestions: questions,
          mode: "practice",
          ...(lectureContext ? {
            lectureKey: lectureContext.key,
            lectureTitle: lectureContext.title
          } : {})
        });
      });
      row.append(info, drillBtn);
      els.topicAccuracyList.appendChild(row);
    }
  }

  function renderSubject() {
    const subj = getCurrentSubject();
    if (!subj) {
      renderHome();
      return;
    }
    showView("subject");

    const quizzes = subj.quizzes || [];
    subj.wrongBank = (subj.wrongBank || []).map(normalizeWrongBankItem);
    subj.topicStats = subj.topicStats || {};
    const wrongBank = subj.wrongBank;

    els.subjectViewTitle.textContent = subj.name;
    els.subjectViewMeta.textContent = `${quizzes.length} saved ${quizzes.length === 1 ? "quiz" : "quizzes"}`;
    const totalQuestions = quizzes.reduce(
      (sum, quiz) => sum + (Array.isArray(quiz?.questions) ? quiz.questions.length : 0),
      0
    );
    els.subjectViewTotalQuestions.textContent = `${totalQuestions} total ${totalQuestions === 1 ? "question" : "questions"}`;

    els.wrongBankCountTitle.textContent = `${wrongBank.length} ${wrongBank.length === 1 ? "Question" : "Questions"} to Review`;
    els.retryBankBtn.disabled = wrongBank.length === 0;
    els.copyBoosterPromptBtn.classList.toggle("hidden", wrongBank.length === 0);

    renderTopicAccuracy(subj);

    els.quizzesList.innerHTML = "";
    if (quizzes.length === 0) {
      els.subjectEmptyState.classList.remove("hidden");
      return;
    }
    els.subjectEmptyState.classList.add("hidden");

    const renderQuizRow = (quiz, { number = null, lectureTitle = null, lectureKey = null, missedCount = 0 } = {}) => {
      const row = document.createElement("div");
      row.className = `glass-card quiz-row${number === null ? "" : " quiz-sub-row"}`;

      const info = document.createElement("div");
      const qTitle = document.createElement("h4");
      qTitle.className = "quiz-row-title";
      qTitle.textContent = number === null ? quiz.title : `Quiz ${number}`;

      const qMeta = document.createElement("div");
      qMeta.className = "quiz-row-meta";
      const timestamp = getQuizTimestamp(quiz);
      const dateStr = new Date(timestamp ?? Date.now()).toLocaleDateString();
      qMeta.textContent = `${quiz.questions.length} questions • Added ${dateStr}`;
      if (number === null && missedCount > 0) {
        qMeta.append(document.createTextNode(" · "));
        const missedMeta = document.createElement("span");
        missedMeta.className = "quiz-missed-inline";
        missedMeta.textContent = `${missedCount} missed`;
        qMeta.appendChild(missedMeta);
      }

      if (number !== null) {
        const numberBadge = document.createElement("span");
        numberBadge.className = "quiz-number-badge";
        numberBadge.textContent = String(number);
        numberBadge.setAttribute("aria-label", `Quiz ${number}`);
        info.append(numberBadge);
      }
      const quizInfo = document.createElement("div");
      quizInfo.className = "quiz-row-info";
      quizInfo.append(qTitle, qMeta);
      info.className = "quiz-row-details";
      info.append(quizInfo);

      const actions = document.createElement("div");
      actions.className = "quiz-row-actions";

      const startBtn = document.createElement("button");
      startBtn.type = "button";
      startBtn.className = "btn btn-primary btn-sm";
      startBtn.textContent = "Start";
      startBtn.addEventListener("click", () => {
        startQuizSession({
          subjectId: subj.id,
          title: number === null ? quiz.title : `${lectureTitle} — Quiz ${number}`,
          rawQuestions: quiz.questions,
          mode: "practice",
          trackWrongAnswers: true,
          quizId: getQuizStorageId(quiz),
          lectureKey,
          lectureTitle
        });
      });

      let missedBtn = null;
      if (number === null && missedCount > 0) {
        missedBtn = document.createElement("button");
        missedBtn.type = "button";
        missedBtn.className = "btn btn-ghost btn-sm quiz-missed-btn";
        missedBtn.textContent = `Missed (${missedCount})`;
        missedBtn.addEventListener("click", () => startLectureMissedDrill(subj.id, lectureKey, lectureTitle));
      }

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger-outline btn-sm";
      setupTwoTapDelete(delBtn, "Delete", "Confirm?", async () => {
        const quizId = getQuizStorageId(quiz);
        const deletedAt = Date.now();
        const previousState = {
          subjects: state.subjects,
          deletedQuizIds: state.deletedQuizIds,
          deletedSubjectIds: state.deletedSubjectIds,
          session: state.session,
          activeSessionUpdatedAt: state.activeSessionUpdatedAt
        };
        state.deletedQuizIds = { ...state.deletedQuizIds, [quizId]: deletedAt };
        const nextSubjects = state.subjects.map((subject) => {
          if (subject.id !== subj.id) return subject;
          const remainingQuizzes = subject.quizzes.filter((item) => getQuizStorageId(item) !== quizId);
          return { ...subject, quizzes: remainingQuizzes, updatedAt: deletedAt };
        });
        const reconciled = coreState.reconcileAppState(
          {
            subjects: nextSubjects,
            deletedQuizIds: state.deletedQuizIds,
            deletedSubjectIds: state.deletedSubjectIds,
            activeSession: state.session,
            activeSessionUpdatedAt: state.activeSessionUpdatedAt
          },
          getCoreStateHelpers(),
          { now: deletedAt, stampTombstones: true }
        );
        state.subjects = reconciled.subjects;
        state.session = reconciled.activeSession;
        state.activeSessionUpdatedAt = reconciled.activeSessionUpdatedAt;
        const removedWrongCount = reconciled.stats.removedWrongCount;
        try {
          if (reconciled.stats.clearedSession) {
            await storageSet({
              [STORAGE_KEYS.ACTIVE_SESSION]: null,
              [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
            });
          }
          await saveState();
        } catch (error) {
          Object.assign(state, previousState);
          renderSubject();
          showToast(`Unable to delete quiz: ${error.message}`);
          return;
        }
        renderSubject();
        const details = [];
        if (reconciled.stats.clearedSession) details.push("closed active session");
        if (removedWrongCount > 0) {
          details.push(`removed ${removedWrongCount} wrong-bank ${removedWrongCount === 1 ? "question" : "questions"}`);
        }
        const suffix = details.length > 0 ? ` (${details.join(", ")})` : "";
        showToast(`Deleted "${quiz.title}"${suffix}.`);
        syncAfterDeletion();
      });

      actions.append(startBtn);
      if (missedBtn) actions.appendChild(missedBtn);
      actions.appendChild(delBtn);
      row.append(info, actions);
      return row;
    };

    const renderLectureMissedActions = (lectureKey, lectureTitle) => {
      const missedCount = getLectureMissedCount(subj, lectureKey);
      if (!missedCount) return null;

      const actionBar = document.createElement("div");
      actionBar.className = "lecture-missed-actions";
      const label = document.createElement("div");
      label.className = "lecture-missed-label";
      label.textContent = `${lectureTitle} Missed Questions (${missedCount})`;

      const buttons = document.createElement("div");
      buttons.className = "lecture-missed-buttons";
      const practiceBtn = document.createElement("button");
      practiceBtn.type = "button";
      practiceBtn.className = "btn btn-primary btn-sm";
      practiceBtn.textContent = `Practice Missed (${missedCount})`;
      practiceBtn.addEventListener("click", () => startLectureMissedDrill(subj.id, lectureKey, lectureTitle));

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "btn btn-ghost btn-sm lecture-missed-clear";
      clearBtn.textContent = "Clear";
      clearBtn.addEventListener("click", async () => {
        const previousMissed = Array.isArray(subj.lectureMissed[lectureKey]) ? subj.lectureMissed[lectureKey] : [];
        const previousWrongBank = Array.isArray(subj.wrongBank) ? [...subj.wrongBank] : [];
        const previousMasteredQuestions = { ...(subj.masteredQuestions || {}) };
        const normalizedKey = normalizeLectureTitle(lectureKey);
        if (!subj.lectureMissedClearedAt || typeof subj.lectureMissedClearedAt !== "object" || Array.isArray(subj.lectureMissedClearedAt)) {
          subj.lectureMissedClearedAt = {};
        }
        const hadPreviousClearedAt = Object.prototype.hasOwnProperty.call(subj.lectureMissedClearedAt, normalizedKey);
        const previousClearedAt = subj.lectureMissedClearedAt[normalizedKey];
        const clearedAt = Date.now();
        delete subj.lectureMissed[lectureKey];
        subj.lectureMissedClearedAt[normalizedKey] = clearedAt;

        const remainingMissedKeys = new Set();
        for (const [otherKey, otherItems] of Object.entries(subj.lectureMissed || {})) {
          if (normalizeLectureTitle(otherKey) === normalizedKey) continue;
          for (const otherItem of Array.isArray(otherItems) ? otherItems : []) {
            remainingMissedKeys.add(getWrongBankQuestionId(repairTrueFalseItem(otherItem)));
            remainingMissedKeys.add(getLectureMissedQuestionKey(repairTrueFalseItem(otherItem)));
          }
        }
        const keysToRemove = new Set();
        if (!subj.masteredQuestions || typeof subj.masteredQuestions !== "object" || Array.isArray(subj.masteredQuestions)) {
          subj.masteredQuestions = {};
        }
        for (const clearedItem of previousMissed) {
          const repaired = repairTrueFalseItem(clearedItem);
          const wrongKey = getWrongBankQuestionId(repaired);
          const missedKey = getLectureMissedQuestionKey(repaired);
          if (!remainingMissedKeys.has(wrongKey) && !remainingMissedKeys.has(missedKey)) {
            if (wrongKey) {
              keysToRemove.add(wrongKey);
              subj.masteredQuestions[wrongKey] = clearedAt;
            }
            if (missedKey) {
              keysToRemove.add(missedKey);
              subj.masteredQuestions[missedKey] = clearedAt;
            }
          }
        }
        if (keysToRemove.size > 0) {
          subj.wrongBank = previousWrongBank.filter((item) => {
            const repaired = repairTrueFalseItem(item);
            return !keysToRemove.has(getWrongBankQuestionId(repaired)) &&
              !keysToRemove.has(getLectureMissedQuestionKey(repaired));
          });
        }

        const previousSubjects = state.subjects;
        const previousSession = state.session;
        const previousSessionUpdatedAt = state.activeSessionUpdatedAt;
        touchSubject(subj, clearedAt);
        const reconciled = coreState.reconcileAppState(
          {
            subjects: state.subjects,
            deletedQuizIds: state.deletedQuizIds,
            deletedSubjectIds: state.deletedSubjectIds,
            activeSession: state.session,
            activeSessionUpdatedAt: state.activeSessionUpdatedAt
          },
          getCoreStateHelpers(),
          { now: clearedAt, stampTombstones: true }
        );
        state.subjects = reconciled.subjects;
        state.session = reconciled.activeSession;
        state.activeSessionUpdatedAt = reconciled.activeSessionUpdatedAt;
        try {
          if (reconciled.stats.clearedSession) {
            await storageSet({
              [STORAGE_KEYS.ACTIVE_SESSION]: null,
              [STORAGE_KEYS.ACTIVE_SESSION_UPDATED_AT]: state.activeSessionUpdatedAt
            });
          }
          await saveSubjects();
          renderSubject();
          const clearedSuffix = reconciled.stats.clearedSession ? " (closed active session)" : "";
          showToast(`Cleared missed questions for ${lectureTitle}${clearedSuffix}.`);
          syncAfterDeletion();
        } catch (error) {
          state.subjects = previousSubjects;
          state.session = previousSession;
          state.activeSessionUpdatedAt = previousSessionUpdatedAt;
          subj.lectureMissed[lectureKey] = previousMissed;
          subj.wrongBank = previousWrongBank;
          subj.masteredQuestions = previousMasteredQuestions;
          if (hadPreviousClearedAt) subj.lectureMissedClearedAt[normalizedKey] = previousClearedAt;
          else delete subj.lectureMissedClearedAt[normalizedKey];
          showToast(`Unable to clear lecture missed questions: ${error.message}`);
        }
      });

      buttons.append(practiceBtn, clearBtn);
      actionBar.append(label, buttons);
      return actionBar;
    };

    const sortMode = getSavedQuizSort();
    if (els.quizSortSelect && els.quizSortSelect.value !== sortMode) {
      els.quizSortSelect.value = sortMode;
      syncCustomSelect(els.quizSortSelect);
    }

    for (const group of sortLectureGroups(getLectureGroups(quizzes), sortMode)) {
      if (group.quizzes.length === 1) {
        const missedCount = getLectureMissedCount(subj, group.key);
        els.quizzesList.appendChild(renderQuizRow(group.quizzes[0], {
          lectureTitle: group.title,
          lectureKey: group.key,
          missedCount
        }));
        continue;
      }

      const lectureKey = `${subj.id}:${group.key}`;
      const expanded = expandedLectureKeys.has(lectureKey);
      const groupCard = document.createElement("section");
      groupCard.className = "lecture-group";

      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "glass-card lecture-group-toggle";
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.setAttribute("aria-controls", `lecture-items-${generateId("group")}`);

      const heading = document.createElement("span");
      heading.className = "lecture-group-heading";
      const title = document.createElement("span");
      title.className = "lecture-group-title";
      title.textContent = group.title;
      const questionCount = group.quizzes.reduce((total, quiz) => total + quiz.questions.length, 0);
      const summary = document.createElement("span");
      summary.className = "lecture-group-meta";
      const missedCount = getLectureMissedCount(subj, group.key);
      summary.append(document.createTextNode(`${group.quizzes.length} quizzes · ${questionCount} questions`));
      if (missedCount > 0) {
        const missedBadge = document.createElement("span");
        missedBadge.className = "lecture-group-missed-badge";
        missedBadge.textContent = `${missedCount} missed`;
        summary.append(document.createTextNode(" · "), missedBadge);
      }
      heading.append(title, summary);

      const chevron = document.createElement("span");
      chevron.className = "lecture-group-chevron";
      chevron.setAttribute("aria-hidden", "true");
      toggle.append(heading, chevron);

      const content = document.createElement("div");
      content.className = `lecture-group-content${expanded ? " is-expanded" : ""}`;
      content.id = toggle.getAttribute("aria-controls");
      content.setAttribute("aria-hidden", String(!expanded));
      content.inert = !expanded;
      const items = document.createElement("div");
      items.className = "lecture-group-items";
      const missedActions = renderLectureMissedActions(group.key, group.title);
      if (missedActions) items.appendChild(missedActions);
      group.quizzes.forEach((quiz, index) => {
        items.appendChild(renderQuizRow(quiz, {
          number: index + 1,
          lectureTitle: group.title,
          lectureKey: group.key
        }));
      });
      content.appendChild(items);

      toggle.addEventListener("click", () => {
        const isExpanded = expandedLectureKeys.has(lectureKey);
        if (isExpanded) expandedLectureKeys.delete(lectureKey);
        else expandedLectureKeys.add(lectureKey);
        const nextExpanded = !isExpanded;
        toggle.setAttribute("aria-expanded", String(nextExpanded));
        content.classList.toggle("is-expanded", nextExpanded);
        content.setAttribute("aria-hidden", String(!nextExpanded));
        content.inert = !nextExpanded;
      });

      groupCard.append(toggle, content);
      els.quizzesList.appendChild(groupCard);
    }
  }

  // Quiz Player
  function startLectureMissedDrill(subjectId, lectureKey, lectureTitle) {
    const subject = state.subjects.find((item) => item.id === subjectId);
    const key = normalizeLectureTitle(lectureKey);
    const questions = subject?.lectureMissed?.[key] || [];
    if (!questions.length) {
      showToast(`No missed questions remain for ${lectureTitle}.`);
      return;
    }
    startQuizSession({
      subjectId,
      title: `${lectureTitle} — Missed Questions`,
      rawQuestions: questions,
      mode: "lecture-missed",
      lectureKey: key,
      lectureTitle
    });
  }

  function isMockFinal(questions) {
    const items = Array.isArray(questions) ? questions : [];
    const essays = items.filter((item) => getQuestionKind(item) === "essay");
    const mcq = items.filter((item) => getQuestionKind(item) === "mcq");
    const tf = items.filter((item) => getQuestionKind(item) === "tf");
    return essays.length >= 3 && mcq.length >= 40 && tf.length >= 20;
  }

  function getQuestionKind(item) {
    if (item?.type === "essay") return "essay";
    const options = Array.isArray(item?.o) ? item.o.map((value) => String(value).toLowerCase()) : [];
    return item?.type === "tf" || (options.length === 2 && options.includes("true") && options.includes("false"))
      ? "tf"
      : "mcq";
  }

  function getQuestionBadgeLabel(question) {
    const kind = getQuestionKind(question);
    const typeLabels = { mcq: "MCQ", tf: "True / False", essay: "Comparison" };
    const duplicatePartLabels = {
      mcq: new Set(["mcq", "multiplechoice"]),
      tf: new Set(["tf", "truefalse"]),
      essay: new Set(["essay", "comparison", "comparisons"])
    };
    const part = typeof question.part === "string" ? question.part.trim() : "";
    const normalizedPart = part.toLowerCase().replace(/[^a-z]/g, "");
    return part && !duplicatePartLabels[kind].has(normalizedPart) ? part : typeLabels[kind];
  }

  function startQuizSession({
    subjectId,
    title,
    rawQuestions,
    mode = "practice",
    trackWrongAnswers = false,
    quizId = null,
    lectureKey = null,
    lectureTitle = null
  }) {
    const preparedQuestions = mode === "retry"
      ? rawQuestions.map(normalizeWrongBankItem).filter((item) => item.o.length >= 2)
      : rawQuestions.map((item) => {
        const repaired = repairTrueFalseItem(item);
        return { ...repaired, t: getQuestionTopic(repaired.t) };
      });
    if (preparedQuestions.length === 0) {
      showToast("No valid questions are available to start this quiz.");
      return;
    }
    const subject = state.subjects.find((item) => item.id === subjectId);
    const savedQuiz = quizId
      ? subject?.quizzes?.find((item) => getQuizStorageId(item) === quizId)
      : null;
    const savedEssayAnswers = savedQuiz?.essayAnswers || {};
    const orderedQuestions = preparedQuestions
      .map((item, sourceIndex) => ({ item, sourceIndex }))
      .sort((a, b) => {
        const order = { mcq: 0, tf: 1, essay: 2 };
        return order[getQuestionKind(a.item)] - order[getQuestionKind(b.item)];
      })
      .map(({ item, sourceIndex }) => {
        if (getQuestionKind(item) === "essay") {
          const questionKey = `essay-${sourceIndex}`;
          const savedDraft = savedEssayAnswers[questionKey];
          return {
            type: "essay",
            q: item.q,
            questionKey,
            items: Array.isArray(item.items) ? item.items : ["Item A", "Item B"],
            criteria: Array.isArray(item.criteria) ? item.criteria : [],
            rows: Array.isArray(item.rows) ? item.rows : [],
            ...(typeof item.e === "string" ? { e: item.e } : {}),
            ...(typeof item.part === "string" ? { part: item.part } : {}),
            ...(typeof item.t === "string" ? { t: item.t } : {}),
            answerText: typeof savedDraft === "string" ? savedDraft : savedDraft?.answerText || "",
            tickedRows: Array.isArray(savedDraft?.tickedRows) ? [...savedDraft.tickedRows] : [],
            modelShown: false,
            selectedAnswer: null,
            isCorrect: null,
            originalO: []
          };
        }
        const correctAnswer = item.o[0];
        const isTf = getQuestionKind(item) === "tf";
        const displayOptions = isTf ? ["True", "False"] : shuffleArray(item.o);
        return {
          type: isTf ? "tf" : "mcq",
          q: item.q,
          ...(typeof item.e === "string" ? { e: item.e } : {}),
          ...(typeof item.part === "string" ? { part: item.part } : {}),
          ...(typeof item.marks === "number" ? { marks: item.marks } : {}),
          ...(typeof item.lectureTitle === "string" && item.lectureTitle.trim() ? { lectureTitle: cleanLectureTitle(item.lectureTitle) } : {}),
          t: getQuestionTopic(item.t),
          originalO: item.o,
          streak: item.streak || 0,
          dueAt: item.dueAt || 0,
          correctAnswer,
          options: displayOptions,
          selectedAnswer: null,
          isCorrect: null
        };
      });

    answerSavePromise = Promise.resolve();
    Streak.clear();
    state.currentSubjectId = subjectId;
    state.session = {
      subjectId,
      title,
      mode,
      ...(trackWrongAnswers ? { trackWrongAnswers: true } : {}),
      ...(quizId ? { quizId } : {}),
      ...(lectureKey ? { lectureKey: normalizeLectureTitle(lectureKey) } : {}),
      ...(lectureTitle ? { lectureTitle } : {}),
      questions: orderedQuestions,
      currentIndex: 0,
      streakCount: 0,
      streakIndices: []
    };

    Streak.chip(0);
    stampActiveSession();
    persistSession();
    showView("player");
    renderPlayer();
  }

  function isQuestionAnswered(question) {
    if (question.type === "essay") {
      return Boolean(String(question.answerText || "").trim()) || (question.tickedRows || []).some(Boolean);
    }
    return question.selectedAnswer !== null && question.selectedAnswer !== undefined;
  }

  function isQuestionCorrect(question) {
    if (question.type === "essay") {
      const rowCount = (question.rows || []).length;
      return rowCount > 0 && (question.tickedRows || []).filter(Boolean).length === rowCount;
    }
    return Boolean(question.isCorrect);
  }

  function renderExplanationPanel(question) {
    const isEssay = question.type === "essay";
    const answered = question.selectedAnswer !== null && question.selectedAnswer !== undefined;
    const status = isEssay ? "Comparison" : question.isCorrect ? "Correct" : "Wrong";
    els.explanationPanel.classList.toggle("is-placeholder", !isEssay && !answered);
    els.explanationBody.replaceChildren();
    els.explanationBody.classList.remove("is-muted");
    els.explanationStatus.className = "explanation-status";
    const showStatus = isEssay || answered;
    els.explanationStatus.classList.toggle("hidden", !showStatus);
    if (showStatus) {
      els.explanationStatus.textContent = status;
      els.explanationStatus.classList.add(isEssay ? "is-comparison" : question.isCorrect ? "is-correct" : "is-wrong");
    } else {
      els.explanationStatus.textContent = "";
    }

    const explanation = typeof question.e === "string" ? question.e.trim() : "";
    if (isEssay && !question.modelShown) {
      els.explanationBody.textContent = "Write your comparison, then reveal the model table to grade yourself.";
      els.explanationBody.classList.add("is-muted");
    } else if (!isEssay && !answered) {
      els.explanationBody.textContent = "Select an answer to see the explanation.";
      els.explanationBody.classList.add("is-muted");
    } else if (explanation) {
      const match = explanation.match(/^\[(PAST|NEW)\]\s*(.*)$/s);
      if (match) {
        const badge = document.createElement("span");
        badge.className = `explanation-badge ${match[1].toLowerCase()}`;
        badge.textContent = `[${match[1]}]`;
        renderBidiBlocks(els.explanationBody, match[2], { prefixBadge: badge });
      } else {
        renderBidiBlocks(els.explanationBody, explanation);
      }
    } else if (!isEssay && answered) {
      els.explanationBody.textContent = "No explanation is available for this question.";
      els.explanationBody.classList.add("is-muted");
    } else {
      els.explanationBody.textContent = "No explanation is available for this comparison.";
      els.explanationBody.classList.add("is-muted");
    }

    const rawTopic = typeof question.t === "string" ? question.t.trim() : "";
    const topicAlreadyInExplanation = Boolean(explanation && rawTopic &&
      explanation.toLowerCase().includes(rawTopic.toLowerCase()));
    const canRevealDetails = isEssay ? Boolean(question.modelShown) : answered;
    const topic = canRevealDetails && rawTopic && rawTopic !== "Untagged" && !topicAlreadyInExplanation
      ? rawTopic
      : "";
    els.explanationTopic.classList.toggle("hidden", !topic);
    els.explanationTopic.textContent = topic ? `Topic: ${topic}` : "";
  }

  function syncSavedEssayDraft(session, question) {
    if (!session.quizId || !question.questionKey) return false;
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    const quiz = subject?.quizzes?.find((item) => getQuizStorageId(item) === session.quizId);
    if (!quiz) return false;
    if (!quiz.essayAnswers || typeof quiz.essayAnswers !== "object" || Array.isArray(quiz.essayAnswers)) {
      quiz.essayAnswers = {};
    }
    quiz.essayAnswers[question.questionKey] = {
      answerText: question.answerText || "",
      tickedRows: Array.isArray(question.tickedRows) ? [...question.tickedRows] : []
    };
    quiz.updatedAt = touchSubject(subject);
    return true;
  }

  function persistEssayDraft(session, question, immediate = false) {
    const savedToQuiz = syncSavedEssayDraft(session, question);
    const save = () => {
      stampActiveSession();
      return savedToQuiz ? persistAnswerState() : persistSession();
    };
    if (essaySaveTimer) clearTimeout(essaySaveTimer);
    if (immediate) {
      essaySaveTimer = null;
      return save();
    }
    essaySaveTimer = setTimeout(() => {
      essaySaveTimer = null;
      save();
    }, 300);
    return Promise.resolve();
  }

  function renderPlayer() {
    const session = state.session;
    if (!session) return;

    const total = session.questions.length;
    const idx = session.currentIndex;
    const current = session.questions[idx];

    els.playerQuizTitle.textContent = session.title;
    els.playerModePill.classList.toggle("hidden", session.mode !== "retry");
    els.playerProgressText.textContent = `${idx + 1} / ${total}`;
    Streak.chip(session.streakCount || 0);

    // Progress reflects the current position; answer totals remain available at a glance.
    let correctCount = 0;
    let wrongCount = 0;
    for (const q of session.questions) {
      if (isQuestionAnswered(q)) {
        if (isQuestionCorrect(q)) correctCount++;
        else wrongCount++;
      }
    }
    const remainingCount = total - correctCount - wrongCount;

    els.statCorrect.textContent = String(correctCount);
    els.statWrong.textContent = String(wrongCount);
    els.statRemaining.textContent = String(remainingCount);

    const progressPercent = ((idx + 1) / total) * 100;
    els.progressFill.style.width = `${progressPercent}%`;
    els.progressBar.setAttribute("aria-valuenow", String(Math.round(progressPercent)));
    els.questionMap.replaceChildren(...session.questions.map((item, i) => {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.textContent = String(i + 1);
      const itemAnswered = isQuestionAnswered(item);
      const itemCorrect = isQuestionCorrect(item);
      pill.setAttribute("aria-label", `Question ${i + 1}${!itemAnswered ? ", unanswered" : itemCorrect ? ", answered correctly" : ", answered incorrectly"}${i === idx ? ", current question" : ""}`);
      if (i === idx) {
        pill.classList.add("is-current");
        pill.setAttribute("aria-current", "step");
      }
      if (itemAnswered) pill.classList.add(itemCorrect ? "is-correct" : "is-wrong");
      pill.addEventListener("click", () => jumpToQuestion(i));
      return pill;
    }));
    const activePill = els.questionMap.querySelector(".is-current");
    if (activePill && els.questionMap) {
      if (window.matchMedia("(max-width: 768px)").matches) {
        const targetLeft = activePill.offsetLeft - (els.questionMap.clientWidth - activePill.offsetWidth) / 2;
        els.questionMap.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
      } else {
        activePill.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    // Question card
    const answered = current.selectedAnswer !== null;
    els.questionTypeBadge.textContent = getQuestionBadgeLabel(current);
    const questionMeta = els.questionCard.querySelector(".question-meta");
    let lectureSourcePill = questionMeta.querySelector(".lecture-source-pill");
    const resolvedLecture = session.mode === "retry"
      ? resolveQuestionLectureTitle(getCurrentSubject(), current)
      : "";
    if (session.mode === "retry" && resolvedLecture) {
      if (!lectureSourcePill) {
        lectureSourcePill = document.createElement("span");
        lectureSourcePill.className = "lecture-source-pill";
        const iconSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        iconSvg.setAttribute("class", "lecture-source-pill-icon");
        iconSvg.setAttribute("width", "11");
        iconSvg.setAttribute("height", "11");
        iconSvg.setAttribute("viewBox", "0 0 24 24");
        iconSvg.setAttribute("fill", "none");
        iconSvg.setAttribute("stroke", "currentColor");
        iconSvg.setAttribute("stroke-width", "2");
        iconSvg.setAttribute("aria-hidden", "true");
        const path1 = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path1.setAttribute("d", "M4 19.5A2.5 2.5 0 0 1 6.5 17H20");
        const path2 = document.createElementNS("http://www.w3.org/2000/svg", "path");
        path2.setAttribute("d", "M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z");
        iconSvg.append(path1, path2);
        const textSpan = document.createElement("span");
        textSpan.className = "lecture-source-pill-text";
        lectureSourcePill.append(iconSvg, textSpan);
        els.questionTypeBadge.insertAdjacentElement("afterend", lectureSourcePill);
      }
      lectureSourcePill.setAttribute("title", resolvedLecture);
      const pillTextEl = lectureSourcePill.querySelector(".lecture-source-pill-text");
      if (pillTextEl) pillTextEl.textContent = resolvedLecture;
    } else {
      lectureSourcePill?.remove();
    }
    let masteryIndicator = questionMeta.querySelector(".lecture-mastery-pill");
    if (session.mode === "lecture-missed" || session.mode === "retry") {
      if (!masteryIndicator) {
        masteryIndicator = document.createElement("span");
        masteryIndicator.className = "lecture-mastery-pill";
        masteryIndicator.setAttribute("aria-live", "polite");
        questionMeta.appendChild(masteryIndicator);
      }
      const masteryStreak = Math.min(3, Math.max(0, Number(current.lectureMasteryStreak ?? current.streak) || 0));
      masteryIndicator.classList.toggle("is-graduated", Boolean(current.lectureGraduated));
      masteryIndicator.textContent = current.lectureGraduated
        ? "Graduated from Wrong-Answer Bank"
        : `Mastery: ${masteryStreak}/3`;
    } else {
      masteryIndicator?.remove();
    }
    els.questionText.textContent = current.type === "tf" ? stripTfPrefix(current.q) : current.q;
    renderExplanationPanel(current);

    els.optionsContainer.innerHTML = "";
    const letters = ["A", "B", "C", "D", "E", "F"];

    if (current.type === "essay") {
      els.optionsContainer.className = "comparison-wrap";
      const textarea = document.createElement("textarea");
      textarea.className = "comparison-textarea";
      textarea.placeholder = "Write your comparison points here...";
      textarea.value = current.answerText || "";
      textarea.addEventListener("input", () => {
        current.answerText = textarea.value;
        persistEssayDraft(session, current);
      });
      textarea.addEventListener("blur", () => persistEssayDraft(session, current, true));
      els.optionsContainer.appendChild(textarea);

      const tickCount = () => (current.tickedRows || []).filter((v) => v === true).length;
      const renderTable = () => {
        els.optionsContainer.querySelector(".comparison-table-scroll")?.remove();
        const scroll = document.createElement("div");
        scroll.className = "comparison-table-scroll";
        const table = document.createElement("table");
        table.className = "comparison-table";
        table.innerHTML = `<thead><tr><th>Criterion</th><th>${(current.items[0] || "Item A")}</th><th>${(current.items[1] || "Item B")}</th><th>I got it</th></tr></thead>`;
        const tbody = document.createElement("tbody");
        (current.rows || []).forEach((row, index) => {
          const tr = document.createElement("tr");
          tr.innerHTML = `<td></td><td></td><td></td><td><button type="button" class="comparison-got-btn"></button></td>`;
          tr.children[0].textContent = row.criterion || "";
          tr.children[1].textContent = row.a || "";
          tr.children[2].textContent = row.b || "";
          const btn = tr.querySelector("button");
          const ticked = Boolean((current.tickedRows || [])[index]);
          btn.classList.toggle("is-ticked", ticked);
          btn.textContent = ticked ? "Ticked" : "I got it";
          btn.setAttribute("aria-pressed", String(ticked));
          btn.addEventListener("click", () => {
            current.tickedRows = Array.isArray(current.tickedRows) ? current.tickedRows : [];
            current.tickedRows[index] = !Boolean(current.tickedRows[index]);
            persistEssayDraft(session, current, true);
            renderTable();
          });
          tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        scroll.appendChild(table);
        els.optionsContainer.appendChild(scroll);
        let live = els.optionsContainer.querySelector(".comparison-live-score");
        if (!live) { live = document.createElement("div"); live.className = "comparison-live-score muted-text"; els.optionsContainer.appendChild(live); }
        live.textContent = `${tickCount()} / ${(current.rows || []).length} rows ticked`;
      };

      if (session.mode === "practice" || session.mode === "normal") {
        const modelBtn = document.createElement("button");
        modelBtn.type = "button";
        modelBtn.className = "btn btn-ghost";
        modelBtn.textContent = current.modelShown ? "Hide Model Answer" : "Show Model Answer";
        modelBtn.addEventListener("click", () => { current.modelShown = !current.modelShown; stampActiveSession(); persistSession(); renderPlayer(); });
        els.optionsContainer.appendChild(modelBtn);
        if (current.modelShown) renderTable();
      }
      els.prevQuestionBtn.disabled = idx === 0;
      els.nextQuestionBtn.textContent = idx === total - 1 ? "Finish Quiz" : "Next →";
      return;
    }

    els.optionsContainer.className = "options-container";
    current.options.forEach((optText, optIdx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "option-btn";
      btn.disabled = answered;

      if (answered) {
        if (optText === current.correctAnswer) {
          btn.classList.add("is-correct");
        } else if (optText === current.selectedAnswer && !current.isCorrect) {
          btn.classList.add("is-wrong");
        }
      }

      const keySpan = document.createElement("span");
      keySpan.className = "option-key";
      keySpan.textContent = letters[optIdx] || String(optIdx + 1);

      const textSpan = document.createElement("span");
      textSpan.textContent = optText;

      btn.append(keySpan, textSpan);

      if (!answered) {
        btn.addEventListener("click", () => {
          Streak.unlock();
          current.selectedAnswer = optText;
          current.isCorrect = optText === current.correctAnswer;
          recordQuestionAnswer(session, current);
          if (current.type !== "essay") {
            if (current.isCorrect) {
              session.streakCount = (Number(session.streakCount) || 0) + 1;
              if (!Array.isArray(session.streakIndices)) session.streakIndices = [];
              session.streakIndices.push(idx);
            } else {
              session.streakCount = 0;
              session.streakIndices = [];
            }
          }
          stampActiveSession();
          persistAnswerState();
          renderPlayer();
          if (current.type !== "essay") {
            if (current.isCorrect) Streak.correct(session.streakCount, [...session.streakIndices]);
            else Streak.wrong();
          }
        });
      }

      els.optionsContainer.appendChild(btn);
    });

    els.prevQuestionBtn.disabled = idx === 0;
    els.nextQuestionBtn.textContent = idx === total - 1 ? "Finish Quiz" : "Next →";
  }

  function animateQuestionTransition(direction) {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const targets = [els.questionText, els.optionsContainer].filter(Boolean);
    const dx = direction > 0 ? 8 : direction < 0 ? -8 : 0;
    const dy = direction === 0 ? 4 : 0;
    targets.forEach((el) => {
      el.getAnimations?.().forEach((anim) => anim.cancel());
      el.animate?.(
        [
          { opacity: 0.4, transform: `translate(${dx}px, ${dy}px)` },
          { opacity: 1, transform: "translate(0, 0)" }
        ],
        { duration: 150, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    });
  }

  function jumpToQuestion(index) {
    if (!state.session || !Number.isInteger(index)) return;
    const targetIndex = Math.max(0, Math.min(index, state.session.questions.length - 1));
    if (targetIndex === state.session.currentIndex) return;
    const prevIndex = state.session.currentIndex;
    const direction = targetIndex === prevIndex + 1 ? 1 : targetIndex === prevIndex - 1 ? -1 : 0;
    state.session.currentIndex = targetIndex;
    stampActiveSession();
    persistSession();
    renderPlayer();
    animateQuestionTransition(direction);
  }

  function recordQuestionAnswer(session, question) {
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    if (!subject) return;

    question.t = getQuestionTopic(question.t);
    if (!subject.topicStats || typeof subject.topicStats !== "object") subject.topicStats = {};
    const storedStats = subject.topicStats[question.t];
    const stats = storedStats && typeof storedStats === "object" ? storedStats : { seen: 0, correct: 0 };
    stats.seen = (Number(stats.seen) || 0) + 1;
    stats.correct = (Number(stats.correct) || 0) + (question.isCorrect ? 1 : 0);
    subject.topicStats[question.t] = stats;

    const now = Date.now();
    touchSubject(subject, now);
    if (session.mode === "lecture-missed") {
      recordLectureMissedAnswer(subject, session, question, now);
      return;
    }

    const resolvedLectureKey = session.lectureKey ||
      (session.title ? normalizeLectureTitle(cleanLectureTitle(session.title)) : "");
    if (!question.isCorrect && resolvedLectureKey &&
      (session.mode === "normal" || session.mode === "practice")) {
      addLectureMissedQuestion(subject, resolvedLectureKey, question, now);
    }

    const questionId = getWrongBankQuestionId({ type: question.type, q: question.q, o: question.originalO });
    let wrongBankUpdated = false;
    if ((session.mode === "normal" || session.trackWrongAnswers) && !question.isCorrect) {
      if (!Array.isArray(subject.wrongBank)) subject.wrongBank = [];
      if (subject.masteredQuestions && Object.prototype.hasOwnProperty.call(subject.masteredQuestions, questionId)) {
        delete subject.masteredQuestions[questionId];
      }
      const index = subject.wrongBank.findIndex((item) => getWrongBankQuestionId(item) === questionId);
      const existing = index === -1 ? {} : normalizeWrongBankItem(subject.wrongBank[index]);
      const savedLectureTitle = typeof session.lectureTitle === "string" && session.lectureTitle.trim()
        ? cleanLectureTitle(session.lectureTitle)
        : (typeof existing.lectureTitle === "string" && existing.lectureTitle.trim() ? cleanLectureTitle(existing.lectureTitle) : "");
      const repairedWrong = repairTrueFalseItem({
        ...existing,
        ...(typeof question.type === "string" ? { type: question.type } : {}),
        q: question.q,
        o: question.originalO,
        ...(typeof question.e === "string" ? { e: question.e } : {}),
        ...(savedLectureTitle ? { lectureTitle: savedLectureTitle } : {}),
        t: question.t,
        streak: 0,
        dueAt: now,
        nextReview: now,
        updatedAt: now
      });
      const wrongItem = repairedWrong;
      if (index === -1) subject.wrongBank.push(wrongItem);
      else subject.wrongBank[index] = wrongItem;
      wrongBankUpdated = true;
    } else if (session.mode === "retry") {
      const bankItem = (subject.wrongBank || []).find((item) => getWrongBankQuestionId(item) === questionId);
      if (bankItem) {
        const normalizedItem = normalizeWrongBankItem(bankItem);
        normalizedItem.updatedAt = now;
        if (question.isCorrect) {
          normalizedItem.streak = Math.min(3, normalizedItem.streak + 1);
          question.streak = normalizedItem.streak;
          question.lectureMasteryStreak = normalizedItem.streak;
          question.lectureGraduated = normalizedItem.streak >= 3;
          if (normalizedItem.streak >= 3) {
            if (!subject.masteredQuestions || typeof subject.masteredQuestions !== "object" || Array.isArray(subject.masteredQuestions)) {
              subject.masteredQuestions = {};
            }
            subject.masteredQuestions[questionId] = now;
            subject.wrongBank = subject.wrongBank.filter((item) =>
              getWrongBankQuestionId(item) !== questionId &&
              normalizeQuestionText(stripTfPrefix(item.q)) !== normalizeQuestionText(stripTfPrefix(question.q))
            );
          } else {
            normalizedItem.dueAt = now + [1, 3][normalizedItem.streak - 1] * 86400000;
            normalizedItem.nextReview = normalizedItem.dueAt;
            subject.wrongBank[subject.wrongBank.indexOf(bankItem)] = normalizedItem;
          }
        } else {
          const preservedStreak = Math.min(3, Math.max(0, Number(normalizedItem.streak) || 0));
          normalizedItem.streak = preservedStreak;
          normalizedItem.dueAt = now;
          normalizedItem.nextReview = now;
          question.streak = preservedStreak;
          question.lectureMasteryStreak = preservedStreak;
          question.lectureGraduated = false;
          subject.wrongBank[subject.wrongBank.indexOf(bankItem)] = normalizedItem;
        }
        if (subject.lectureMissed && typeof subject.lectureMissed === "object" && !Array.isArray(subject.lectureMissed)) {
          const retryKey = getLectureMissedQuestionKey({
            type: question.type,
            q: question.q,
            o: question.originalO ?? question.o
          });
          const retryNormQ = normalizeQuestionText(stripTfPrefix(question.q));
          for (const key of Object.keys(subject.lectureMissed)) {
            const items = subject.lectureMissed[key];
            if (!Array.isArray(items)) continue;
            if (normalizedItem.streak >= 3) {
              subject.lectureMissed[key] = items.filter((item) => {
                const itemKey = getLectureMissedQuestionKey(item);
                return itemKey !== retryKey &&
                  !(Array.isArray(item.o) && item.o.length === 0 && normalizeQuestionText(stripTfPrefix(item.q)) === retryNormQ);
              });
            } else {
              for (const item of items) {
                const itemKey = getLectureMissedQuestionKey(item);
                if (itemKey === retryKey ||
                  (Array.isArray(item.o) && item.o.length === 0 && normalizeQuestionText(stripTfPrefix(item.q)) === retryNormQ)) {
                  item.streak = normalizedItem.streak;
                  item.updatedAt = now;
                }
              }
            }
          }
        }
        wrongBankUpdated = true;
      }
    }
    // Auto-backup runs on quiz finish, subject deletion, or backup import (not per question).
    void wrongBankUpdated;
  }

  async function finishQuizSession() {
    const session = state.session;
    if (!session) return;
    Streak.clear();

    if (essaySaveTimer) {
      clearTimeout(essaySaveTimer);
      essaySaveTimer = null;
      persistAnswerState();
    }
    try {
      await answerSavePromise;
    } catch (error) {
      showToast(`Unable to save quiz progress: ${error.message}`);
      return;
    }

    const total = session.questions.length;
    const correctQuestions = session.questions.filter(isQuestionCorrect);
    const wrongQuestions = session.questions.filter((q) => isQuestionAnswered(q) && !isQuestionCorrect(q));
    const skippedCount = session.questions.filter((q) => !isQuestionAnswered(q)).length;
    const missedQuestions = session.questions.filter((q) => !isQuestionCorrect(q));
    const subject = state.subjects.find((item) => item.id === session.subjectId);
    const bankNote = session.mode === "lecture-missed"
        ? `Lecture missed drill complete. ${getLectureMissedCount(subject, session.lectureKey)} questions remain for ${session.lectureTitle || "this lecture"}.`
      : session.mode === "retry"
        ? `Spaced review updated. ${subject?.wrongBank?.length || 0} items remain in the Wrong-Answer Bank.`
        : session.trackWrongAnswers && wrongQuestions.length > 0
          ? `${wrongQuestions.length} incorrect ${wrongQuestions.length === 1 ? "answer was" : "answers were"} added to the Wrong-Answer Bank${skippedCount ? `; ${skippedCount} ${skippedCount === 1 ? "question was" : "questions were"} skipped` : ""}.`
          : session.trackWrongAnswers && skippedCount > 0
            ? `${skippedCount} ${skippedCount === 1 ? "question was" : "questions were"} skipped. Skipped questions were not added to the Wrong-Answer Bank.`
            : session.trackWrongAnswers
              ? "Perfect score! No questions were added to the Wrong-Answer Bank."
              : "Practice complete. Wrong-Answer Bank unchanged.";

    try {
      await clearActiveSession();
    } catch (error) {
      showToast(`Quiz finished, but its saved session could not be cleared: ${error.message}`);
    }
    if (session.mode !== "lecture-missed") triggerAutoBackup();
    syncAfterDeletion();

    renderResults({
      session,
      total,
      correctCount: correctQuestions.length,
      wrongCount: wrongQuestions.length,
      skippedCount,
      missedQuestions,
      bankNote
    });
  }

  function renderResults({ session, total, correctCount, wrongCount, skippedCount, missedQuestions, bankNote }) {
    showView("results");

    const pct = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    els.resultsModeLabel.textContent =
      session.mode === "retry"
        ? "Wrong-Bank Retry Complete"
        : session.mode === "lecture-missed"
          ? "Lecture Missed Drill Complete"
          : "Quiz Complete";
    els.resultsPercentage.textContent = `${pct}%`;
    els.resultsPercentage.style.setProperty("--pct", 0);
    requestAnimationFrame(() => {
      els.resultsPercentage.style.setProperty("--pct", pct);
    });
    els.resultsCorrectCount.textContent = String(correctCount);
    els.resultsWrongCount.textContent = String(wrongCount);
    els.resultsSkippedCount.textContent = String(skippedCount);
    els.resultsBankNote.textContent = bankNote;
    els.resultsPartBreakdown.replaceChildren();
    const mockFinal = isMockFinal(session.questions);
    els.resultsPartBreakdown.classList.toggle("hidden", !mockFinal);
    if (mockFinal) {
      const mcqQuestions = session.questions.filter((question) => getQuestionKind(question) === "mcq");
      const tfQuestions = session.questions.filter((question) => getQuestionKind(question) === "tf");
      const essayQuestions = session.questions.filter((question) => getQuestionKind(question) === "essay");
      const mcqScore = mcqQuestions.length
        ? mcqQuestions.filter(isQuestionCorrect).length / mcqQuestions.length * 20
        : 0;
      const tfScore = tfQuestions.length
        ? tfQuestions.filter(isQuestionCorrect).length / tfQuestions.length * 10
        : 0;
      const essayRowCount = essayQuestions.reduce((count, question) => count + (question.rows || []).length, 0);
      const essayTickedCount = essayQuestions.reduce((count, question) =>
        count + (question.tickedRows || []).filter(Boolean).length, 0);
      const essayScore = essayRowCount ? essayTickedCount / essayRowCount * 10 : 0;
      const totalScore = mcqScore + tfScore + essayScore;
      const formatScore = (score) => Number(score.toFixed(1)).toString();
      [
        ["MCQ", mcqScore, 20],
        ["T/F", tfScore, 10],
        ["Essay", essayScore, 10],
        ["Total", totalScore, 40]
      ].forEach(([label, score, maximum]) => {
        const card = document.createElement("div");
        card.className = "part-breakdown-card";
        const title = document.createElement("strong");
        title.textContent = label;
        const value = document.createElement("div");
        value.textContent = `${formatScore(score)} / ${maximum}`;
        card.append(title, value);
        els.resultsPartBreakdown.appendChild(card);
      });
    }

    const retryQuestions = missedQuestions.filter((question) =>
      question.type !== "essay" && question.selectedAnswer !== null && !question.isCorrect
    );
    els.resultsRetryWrongBtn.classList.toggle(
      "hidden",
      session.mode === "lecture-missed" || retryQuestions.length === 0
    );
    els.resultsRetryWrongBtn.onclick = () => {
      const useMasteryTracking = Boolean(session.trackWrongAnswers || session.mode === "retry");
      const subject = useMasteryTracking
        ? state.subjects.find((item) => item.id === session.subjectId)
        : null;
      const rawQuestions = retryQuestions.map((m) => {
        const base = {
          ...(typeof m.type === "string" ? { type: m.type } : {}),
          q: m.q,
          o: m.originalO,
          ...(typeof m.e === "string" ? { e: m.e } : {}),
          ...(Object.prototype.hasOwnProperty.call(m, "t") ? { t: m.t } : {})
        };
        if (useMasteryTracking && subject) {
          const existing = (session.lectureKey
            ? findLectureMissedQuestion(subject, session.lectureKey, base)
            : null) || findMatchingWrongBankItem(subject, base);
          const streak = existing ? Math.min(3, Math.max(0, Number(existing.streak) || 0)) : 0;
          base.streak = streak;
        }
        return base;
      });
      if (useMasteryTracking && session.lectureKey) {
        startQuizSession({
          subjectId: session.subjectId,
          title: `${session.title} (Retry Wrong)`,
          rawQuestions,
          mode: "lecture-missed",
          lectureKey: session.lectureKey,
          lectureTitle: session.lectureTitle
        });
      } else {
        startQuizSession({
          subjectId: session.subjectId,
          title: `${session.title} (Retry Wrong)`,
          rawQuestions,
          mode: useMasteryTracking ? "retry" : "practice"
        });
      }
    };

    const resultsActions = els.resultsRetryWrongBtn.parentElement;
    resultsActions.querySelector(".results-lecture-missed-btn")?.remove();
    if (session.lectureKey) {
      const missedCount = getLectureMissedCount(
        state.subjects.find((subject) => subject.id === session.subjectId),
        session.lectureKey
      );
      if (missedCount > 0) {
        const practiceLectureBtn = document.createElement("button");
        practiceLectureBtn.type = "button";
        practiceLectureBtn.className = "btn btn-primary btn-sm results-lecture-missed-btn";
        practiceLectureBtn.textContent = `Practice ${session.lectureTitle || "Lecture"} Missed (${missedCount})`;
        practiceLectureBtn.addEventListener("click", () => {
          startLectureMissedDrill(session.subjectId, session.lectureKey, session.lectureTitle || "Lecture");
        });
        els.resultsRetryWrongBtn.after(practiceLectureBtn);
      }
    }

    els.missedList.innerHTML = "";
    if (missedQuestions.length === 0) {
      els.missedSection.classList.add("hidden");
      return;
    }

    els.missedSection.classList.remove("hidden");
    for (const m of missedQuestions) {
      const card = document.createElement("div");
      card.className = "glass-card missed-item";

      const qEl = document.createElement("p");
      qEl.className = "missed-q";
      qEl.textContent = m.q;

      const ansWrap = document.createElement("div");
      ansWrap.className = "missed-answers";

      const yours = document.createElement("div");
      yours.className = "ans-yours";
      if (m.type === "essay") {
        const ticked = (m.tickedRows || []).filter(Boolean).length;
        yours.textContent = `Your written answer: ${m.answerText || "No answer written"} · ${ticked}/${(m.rows || []).length} criteria ticked`;
        ansWrap.appendChild(yours);
      } else {
        yours.textContent = m.selectedAnswer === null ? "Your answer: Skipped" : `Your answer: ${m.selectedAnswer}`;
        const exact = document.createElement("div");
        exact.className = "ans-correct";
        exact.textContent = `Exact answer: ${m.correctAnswer}`;
        ansWrap.append(yours, exact);
      }
      card.append(qEl, ansWrap);
      const explanation = createExplanationElement(m.e, "missed-explanation");
      if (explanation) card.appendChild(explanation);
      els.missedList.appendChild(card);
    }
  }

  // Modals & Settings helpers
  function syncSettingsGearState(isOpen) {
    document.querySelectorAll(".settings-gear-btn").forEach((btn) => {
      btn.classList.toggle("is-open", Boolean(isOpen));
      btn.setAttribute("aria-expanded", String(Boolean(isOpen)));
    });
  }

  function switchSettingsTab(tabName) {
    const tabs = [...document.querySelectorAll(".settings-tab")];
    const panels = [...document.querySelectorAll(".settings-tabpanel")];
    const labels = { appearance: "Appearance", streaks: "Streaks", data: "Sync & Data" };
    tabs.forEach((tab) => {
      const active = tab.dataset.settingsTab === tabName;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });
    panels.forEach((panel) => {
      panel.classList.toggle("hidden", panel.dataset.settingsPanel !== tabName);
    });
    const titleEl = document.getElementById("settings-section-title");
    if (titleEl && labels[tabName]) titleEl.textContent = labels[tabName];
  }

  function renderThemePicker() {
    if (!els.themePickerGrid) return;
    const activeTheme = document.documentElement.dataset.theme || "midnight";
    els.themePickerGrid.replaceChildren(...THEMES.map((theme) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `theme-option${theme.id === activeTheme ? " is-active" : ""}`;
      btn.dataset.themeId = theme.id;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", String(theme.id === activeTheme));

      const left = document.createElement("span");
      left.className = "theme-option-left";

      const dots = document.createElement("span");
      dots.className = "theme-dots";
      dots.setAttribute("aria-hidden", "true");
      [theme.bg, theme.surface, theme.primary].forEach((color) => {
        const dot = document.createElement("span");
        dot.className = "theme-dot";
        dot.style.background = color;
        dots.appendChild(dot);
      });

      const nameWrap = document.createElement("span");
      nameWrap.className = "theme-option-name";
      nameWrap.textContent = theme.name;
      if (theme.id === "midnight") {
        const def = document.createElement("span");
        def.className = "theme-option-default";
        def.textContent = "Default";
        nameWrap.appendChild(def);
      }

      left.append(dots, nameWrap);

      const check = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      check.setAttribute("class", "theme-option-check");
      check.setAttribute("width", "14");
      check.setAttribute("height", "14");
      check.setAttribute("viewBox", "0 0 24 24");
      check.setAttribute("fill", "none");
      check.setAttribute("stroke", "currentColor");
      check.setAttribute("stroke-width", "2.2");
      check.setAttribute("stroke-linecap", "round");
      check.setAttribute("stroke-linejoin", "round");
      check.setAttribute("aria-hidden", "true");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M20 6L9 17l-5-5");
      check.appendChild(path);

      btn.append(left, check);
      btn.addEventListener("click", () => applyTheme(theme.id));
      return btn;
    }));
  }

  function syncStreakSettingsUI() {
    const s = StreakSettings.get();
    if (els.streakEnabledToggle) els.streakEnabledToggle.checked = s.enabled;
    if (els.streakChipToggle) els.streakChipToggle.checked = s.showChip;
    if (els.streakSoundToggle) {
      els.streakSoundToggle.checked = s.sound;
      els.streakSoundToggle.disabled = !s.enabled;
    }
    if (els.streakFullscreenToggle) {
      els.streakFullscreenToggle.checked = s.fullscreen;
      els.streakFullscreenToggle.disabled = !s.enabled;
    }
    if (els.streakReducedMotionToggle) {
      els.streakReducedMotionToggle.checked = s.reducedMotion;
      els.streakReducedMotionToggle.disabled = !s.enabled;
    }
    if (els.streakStyleSelect) {
      els.streakStyleSelect.value = s.style;
      els.streakStyleSelect.disabled = !s.enabled;
      syncCustomSelect(els.streakStyleSelect);
    }
    if (els.streakPreviewBtn) {
      els.streakPreviewBtn.disabled = !s.enabled;
    }
    document.querySelectorAll("[data-streak-dependent]").forEach((row) => {
      row.classList.toggle("is-disabled", !s.enabled);
    });
    Streak.syncChipVisibility();
  }

  function openSettings() {
    Streak.clear();
    els.importStatus.classList.add("hidden");
    els.importFileInput.value = "";
    syncStreakSettingsUI();
    renderThemePicker();
    syncSettingsGearState(true);
    openModal(els.modalSettings);
  }

  function closeSettings({ historyBack = false } = {}) {
    syncSettingsGearState(false);
    closeModal(els.modalSettings, { historyBack });
  }

  function openModal(modalEl) {
    if (!modalEl) return;
    if (!modalEl.classList.contains("hidden") && window.history.state?.modal === modalEl.id) return;
    const current = window.history.state;
    if (current?.quizForge && current.modal !== modalEl.id) {
      window.history.pushState({ ...current, modal: modalEl.id }, "", window.location.href);
    }
    modalEl.classList.remove("hidden");
    if (modalEl === els.modalSettings) syncSettingsGearState(true);
  }

  function closeModal(modalEl, { historyBack = false } = {}) {
    if (!modalEl) return;
    if (modalEl === els.modalSettings) syncSettingsGearState(false);
    const current = window.history.state;
    if (historyBack && current?.quizForge && current.modal === modalEl.id) {
      window.history.back();
      return;
    }
    modalEl.classList.add("hidden");
    if (current?.quizForge && current.modal === modalEl.id) {
      const replacement = { ...current };
      delete replacement.modal;
      window.history.replaceState(replacement, "", window.location.href);
    }
  }

  // Custom Accessible Dropdown (replaces ugly native OS <select> popups)
  const customSelectRegistry = new WeakMap();
  let activeCustomSelectClose = null;

  function syncCustomSelect(selectEl) {
    if (!selectEl) return;
    const entry = customSelectRegistry.get(selectEl);
    if (!entry) return;
    const selectedOpt = selectEl.options[selectEl.selectedIndex] || selectEl.options[0];
    entry.label.textContent = selectedOpt ? selectedOpt.textContent : "";
    entry.renderOptions();
  }

  function initCustomSelect(selectEl) {
    if (!selectEl || customSelectRegistry.has(selectEl)) return;

    const wrap = document.createElement("div");
    wrap.className = "qf-select-wrap";
    if (selectEl.classList.contains("subject-select-pill")) {
      wrap.classList.add("qf-select-wrap-pill");
    }
    if (selectEl.parentNode) {
      selectEl.parentNode.insertBefore(wrap, selectEl);
      wrap.appendChild(selectEl);
    }
    selectEl.classList.add("qf-sr-select");
    selectEl.setAttribute("tabindex", "-1");

    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "qf-select-trigger";
    trigger.setAttribute("aria-haspopup", "listbox");
    trigger.setAttribute("aria-expanded", "false");
    const ariaLabel = selectEl.getAttribute("aria-label");
    if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);

    const label = document.createElement("span");
    label.className = "qf-select-label";

    const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chevron.setAttribute("class", "qf-select-chevron");
    chevron.setAttribute("width", "14");
    chevron.setAttribute("height", "14");
    chevron.setAttribute("viewBox", "0 0 24 24");
    chevron.setAttribute("fill", "none");
    chevron.setAttribute("stroke", "currentColor");
    chevron.setAttribute("stroke-width", "2");
    chevron.setAttribute("stroke-linecap", "round");
    chevron.setAttribute("stroke-linejoin", "round");
    chevron.setAttribute("aria-hidden", "true");
    const chevPath = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    chevPath.setAttribute("points", "6 9 12 15 18 9");
    chevron.appendChild(chevPath);

    trigger.appendChild(label);
    trigger.appendChild(chevron);
    wrap.appendChild(trigger);

    const menu = document.createElement("div");
    menu.className = "qf-select-menu hidden";
    menu.setAttribute("role", "listbox");
    if (selectEl.id) menu.id = `${selectEl.id}-menu`;
    document.body.appendChild(menu);

    let isOpen = false;
    let activeIndex = -1;
    let optionButtons = [];

    const checkSvgMarkup =
      '<svg class="qf-select-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';

    function setActive(index) {
      if (!optionButtons.length) return;
      activeIndex = ((index % optionButtons.length) + optionButtons.length) % optionButtons.length;
      optionButtons.forEach((btn, i) => {
        btn.classList.toggle("is-active", i === activeIndex);
      });
      optionButtons[activeIndex].scrollIntoView({ block: "nearest" });
    }

    function renderOptions() {
      menu.innerHTML = "";
      optionButtons = [];
      const currentValue = selectEl.value;
      const appendOptionBtn = (opt) => {
        const idx = optionButtons.length;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "qf-select-option";
        btn.setAttribute("role", "option");
        btn.dataset.value = opt.value;
        const selected = opt.value === currentValue;
        btn.setAttribute("aria-selected", selected ? "true" : "false");
        if (selected) btn.classList.add("is-selected");

        const textSpan = document.createElement("span");
        textSpan.className = "qf-select-option-label";
        textSpan.textContent = opt.textContent;
        btn.appendChild(textSpan);

        if (selected) {
          btn.insertAdjacentHTML("beforeend", checkSvgMarkup);
        }

        btn.addEventListener("pointerenter", () => setActive(idx));
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          selectEl.value = opt.value;
          selectEl.dispatchEvent(new Event("change", { bubbles: true }));
          syncCustomSelect(selectEl);
          closeMenu(true);
        });

        menu.appendChild(btn);
        optionButtons.push(btn);
      };

      const children = Array.from(selectEl.children);
      const hasGroups = children.some((child) => child.tagName === "OPTGROUP");
      if (hasGroups) {
        children.forEach((child) => {
          if (child.tagName === "OPTGROUP") {
            const groupLabel = document.createElement("div");
            groupLabel.className = "qf-select-group-label";
            groupLabel.setAttribute("role", "presentation");
            groupLabel.textContent = child.label || "";
            menu.appendChild(groupLabel);
            Array.from(child.children).forEach((opt) => {
              if (opt.tagName === "OPTION") appendOptionBtn(opt);
            });
          } else if (child.tagName === "OPTION") {
            appendOptionBtn(child);
          }
        });
      } else {
        Array.from(selectEl.options).forEach(appendOptionBtn);
      }
    }

    function positionMenu() {
      const rect = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 8;
      const gap = 6;

      menu.style.minWidth = `${Math.max(rect.width, 168)}px`;
      menu.style.maxWidth = `${vw - margin * 2}px`;
      menu.style.maxHeight = `${Math.min(280, vh - margin * 2)}px`;

      const menuRect = menu.getBoundingClientRect();
      const menuW = Math.min(menuRect.width, vw - margin * 2);
      const menuH = Math.min(menuRect.height, vh - margin * 2);

      let left = rect.right - menuW;
      if (left < margin) left = rect.left;
      if (left + menuW > vw - margin) left = vw - margin - menuW;
      if (left < margin) left = margin;

      const spaceBelow = vh - rect.bottom - margin - gap;
      const spaceAbove = rect.top - margin - gap;
      let top;
      let openUp = false;
      if (spaceBelow >= menuH || spaceBelow >= spaceAbove) {
        top = rect.bottom + gap;
      } else {
        openUp = true;
        top = Math.max(margin, rect.top - gap - menuH);
      }

      menu.classList.toggle("is-above", openUp);
      menu.style.left = `${Math.round(left)}px`;
      menu.style.top = `${Math.round(top)}px`;
    }

    function closeMenu(restoreFocus = false) {
      if (!isOpen) return;
      isOpen = false;
      wrap.classList.remove("is-open");
      trigger.setAttribute("aria-expanded", "false");
      menu.classList.add("hidden");
      menu.classList.remove("is-open");
      if (activeCustomSelectClose === closeMenu) activeCustomSelectClose = null;
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      window.removeEventListener("resize", onWindowChange);
      window.removeEventListener("scroll", onWindowChange, true);
      if (restoreFocus) trigger.focus();
    }

    function onDocPointerDown(e) {
      if (!wrap.contains(e.target) && !menu.contains(e.target)) {
        closeMenu(false);
      }
    }

    function onWindowChange(e) {
      if (e && e.type === "scroll") {
        if (menu.contains(e.target)) return;
        positionMenu();
        return;
      }
      closeMenu(false);
    }

    function openMenu() {
      if (activeCustomSelectClose && activeCustomSelectClose !== closeMenu) {
        activeCustomSelectClose(false);
      }
      renderOptions();
      isOpen = true;
      wrap.classList.add("is-open");
      trigger.setAttribute("aria-expanded", "true");
      menu.classList.remove("hidden");
      positionMenu();
      requestAnimationFrame(() => {
        if (isOpen) menu.classList.add("is-open");
      });

      const selectedIdx = Math.max(0, selectEl.selectedIndex);
      setActive(selectedIdx);

      activeCustomSelectClose = closeMenu;
      document.addEventListener("pointerdown", onDocPointerDown, true);
      window.addEventListener("resize", onWindowChange);
      window.addEventListener("scroll", onWindowChange, true);
    }

    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      if (isOpen) closeMenu(false);
      else openMenu();
    });

    trigger.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!isOpen) {
          openMenu();
        } else {
          setActive(activeIndex + (e.key === "ArrowDown" ? 1 : -1));
        }
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (!isOpen) {
          openMenu();
        } else if (optionButtons[activeIndex]) {
          optionButtons[activeIndex].click();
        }
      } else if (e.key === "Escape" && isOpen) {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    });

    customSelectRegistry.set(selectEl, { wrap, trigger, label, menu, renderOptions, closeMenu });
    syncCustomSelect(selectEl);
  }

  function openPendingQuizModal() {
    if (!state.pendingQuiz || !Array.isArray(state.pendingQuiz.questions)) return;

    const count = state.pendingQuiz.questions.length;
    els.pendingQuizSummary.textContent = `Detected ${count} ${count === 1 ? "question" : "questions"} ready to import.`;
    els.pendingLectureNumber.value = "";
    els.pendingNewSubjectInput.value = "";
    els.pendingQuizError.classList.add("hidden");

    els.pendingSubjectSelect.innerHTML = "";
    for (const subj of state.subjects) {
      const opt = document.createElement("option");
      opt.value = subj.id;
      opt.textContent = subj.name;
      els.pendingSubjectSelect.appendChild(opt);
    }

    const newOpt = document.createElement("option");
    newOpt.value = "__new__";
    newOpt.textContent = "+ Create New Subject...";
    els.pendingSubjectSelect.appendChild(newOpt);

    if (state.subjects.length === 0) {
      els.pendingSubjectSelect.value = "__new__";
      els.pendingNewSubjectWrap.classList.remove("hidden");
    } else {
      const preferredSubjectId = state.pendingQuiz.preselectedSubjectId;
      els.pendingSubjectSelect.value = state.subjects.some((subject) => subject.id === preferredSubjectId)
        ? preferredSubjectId
        : state.subjects[0].id;
      els.pendingNewSubjectWrap.classList.add("hidden");
    }

    syncCustomSelect(els.pendingSubjectSelect);
    openModal(els.modalPendingQuiz);
    requestAnimationFrame(() => els.pendingLectureNumber.focus());
  }

  function handlePlayerKeydown(event) {
    if (event.key === "Escape" && !els.modalSettings.classList.contains("hidden")) {
      event.preventDefault();
      closeSettings({ historyBack: true });
      return;
    }
    if (
      event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
      views.player.classList.contains("hidden") ||
      document.querySelector(".modal-backdrop:not(.hidden)") ||
      event.target.closest?.("input, textarea, select")
    ) return;

    const key = event.key.toLowerCase();
    const optionIndex = /^[1-6]$/.test(key) ? Number(key) - 1 : /^[a-f]$/.test(key) ? key.charCodeAt(0) - 97 : -1;
    if (optionIndex >= 0) {
      const option = els.optionsContainer.querySelectorAll(".option-btn")[optionIndex];
      if (option && !option.disabled) {
        Streak.unlock();
        event.preventDefault();
        option.click();
      }
      return;
    }

    const button = key === "enter" || key === "arrowright"
      ? els.nextQuestionBtn
      : key === "arrowleft"
        ? els.prevQuestionBtn
        : null;
    if (button && !button.disabled) {
      event.preventDefault();
      button.click();
    }
  }

  async function copyBoosterPrompt() {
    const subject = getCurrentSubject();
    if (!subject || !subject.wrongBank?.length) return;
    const now = Date.now();
    const selected = subject.wrongBank
      .map(normalizeWrongBankItem)
      .sort((a, b) => Number(b.dueAt <= now) - Number(a.dueAt <= now) || a.streak - b.streak || a.dueAt - b.dueAt)
      .slice(0, 15)
      .map((item) => ({
        q: item.q,
        correctAnswer: item.o[0],
        ...(item.e ? { e: item.e } : {}),
        ...(item.t ? { t: item.t } : {})
      }));
    const prompt = `You are a university examiner. Use ONLY the attached lecture PDF. For EACH weak item below, write exactly 2 brand-new, high-difficulty exam questions that test the exact same concept from a different angle. Do not copy the original question or invent facts beyond the attached lecture. Ensure one unambiguous correct answer and put the correct option first.

Output ONLY a raw valid JSON array with no intro, explanations outside the JSON, or markdown. Every object must use this format: [{"q":"...","o":["correct","d1","d2","d3"],"e":"...","t":"..."}]. Include a concise lecture-heading/trap explanation in "e" and a lecture section or heading of at most 6 words in "t". For True/False items, use two options with the correct option first.

Weak items:
${JSON.stringify(selected, null, 2)}`;

    try {
      await navigator.clipboard.writeText(prompt);
      showToast("Booster prompt copied. Attach the lecture PDF in AI Studio, then paste the prompt.");
    } catch {
      showToast("Could not copy the booster prompt. Check clipboard permission and try again.");
    }
  }

  // Event Listeners
  function bindEvents() {
    document.getElementById("brand-home-btn").addEventListener("click", renderHome);
    document.getElementById("dock-home-btn").addEventListener("click", renderHome);
    if (els.topicAccuracyToggle && els.topicAccuracyList) {
      const collapseEl = document.getElementById("topic-accuracy-collapse");
      els.topicAccuracyToggle.addEventListener("click", () => {
        const isExpanded = els.topicAccuracyToggle.getAttribute("aria-expanded") === "true";
        const nextExpanded = !isExpanded;
        els.topicAccuracyToggle.setAttribute("aria-expanded", String(nextExpanded));
        if (collapseEl) {
          collapseEl.classList.toggle("is-expanded", nextExpanded);
          collapseEl.setAttribute("aria-hidden", String(!nextExpanded));
          if (nextExpanded) collapseEl.removeAttribute("inert");
          else collapseEl.setAttribute("inert", "");
        } else {
          els.topicAccuracyList.classList.toggle("hidden", !nextExpanded);
        }
      });
    }
    if (els.quizSortSelect) {
      els.quizSortSelect.value = getSavedQuizSort();
      initCustomSelect(els.quizSortSelect);
      els.quizSortSelect.addEventListener("change", () => {
        setSavedQuizSort(els.quizSortSelect.value);
        syncCustomSelect(els.quizSortSelect);
        renderSubject();
      });
    }
    document.getElementById("back-to-home-btn").addEventListener("click", () => navigateBackTo("home"));
    els.resumeActiveSessionBtn.addEventListener("click", () => {
      if (!state.session) return;
      state.currentSubjectId = state.session.subjectId;
      showView("player");
      renderPlayer();
    });
    els.discardActiveSessionBtn.addEventListener("click", async () => {
      try {
        await clearActiveSession();
        renderHome();
        showToast("Active quiz discarded.");
      } catch (error) {
        showToast(`Unable to discard active quiz: ${error.message}`);
      }
    });
    els.copyBoosterPromptBtn.addEventListener("click", copyBoosterPrompt);
    els.cloudSyncStatus.addEventListener("click", () => syncNow({ manual: true }));
    els.saveCloudSyncBtn.addEventListener("click", saveCloudSyncSettings);
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && autoPushTimer) {
        clearTimeout(autoPushTimer);
        autoPushTimer = null;
        if (state.gistId && state.githubToken) syncNow();
        return;
      }
      if (
        !document.hidden && state.gistId && state.githubToken &&
        Date.now() - lastSyncAt > 15_000
      ) syncNow();
    });
    window.addEventListener("pagehide", () => {
      if (!essaySaveTimer) return;
      clearTimeout(essaySaveTimer);
      essaySaveTimer = null;
      persistAnswerState();
    });
    if (isExtension) {
      els.autoBackupToggle.addEventListener("change", () => {
        state.autoBackupEnabled = els.autoBackupToggle.checked;
        storageSet({ [STORAGE_KEYS.AUTO_BACKUP]: state.autoBackupEnabled }).catch((error) => {
          console.error("Unable to save auto-backup setting:", error);
        });
        if (state.autoBackupEnabled) triggerAutoBackup();
        else if (autoBackupTimer) {
          clearTimeout(autoBackupTimer);
          autoBackupTimer = null;
        }
      });
    }
    document.addEventListener("keydown", handlePlayerKeydown);

    // Close modal buttons
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-close-modal");
        if (id === "modal-settings") closeSettings({ historyBack: true });
        else closeModal(document.getElementById(id), { historyBack: true });
      });
    });

    // Settings modal backdrop click
    els.modalSettings.addEventListener("click", (e) => {
      if (e.target === els.modalSettings) closeSettings({ historyBack: true });
    });

    // Settings tabs + ArrowLeft/ArrowRight navigation
    const settingsTabs = [...document.querySelectorAll(".settings-tab")];
    settingsTabs.forEach((tab, index) => {
      tab.addEventListener("click", () => switchSettingsTab(tab.dataset.settingsTab));
      tab.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const dir = e.key === "ArrowRight" ? 1 : -1;
        const next = settingsTabs[(index + dir + settingsTabs.length) % settingsTabs.length];
        switchSettingsTab(next.dataset.settingsTab);
        next.focus();
      });
    });

    // Streak settings live bindings
    if (els.streakEnabledToggle) {
      els.streakEnabledToggle.addEventListener("change", () => {
        const enabled = els.streakEnabledToggle.checked;
        StreakSettings.update({ enabled });
        if (!enabled) Streak.clear();
        syncStreakSettingsUI();
      });
    }
    if (els.streakChipToggle) {
      els.streakChipToggle.addEventListener("change", () => {
        StreakSettings.update({ showChip: els.streakChipToggle.checked });
        syncStreakSettingsUI();
      });
    }
    if (els.streakSoundToggle) {
      els.streakSoundToggle.addEventListener("change", () => {
        const sound = els.streakSoundToggle.checked;
        StreakSettings.update({ sound });
        if (!sound) Streak.hush();
        syncStreakSettingsUI();
      });
    }
    if (els.streakFullscreenToggle) {
      els.streakFullscreenToggle.addEventListener("change", () => {
        StreakSettings.update({ fullscreen: els.streakFullscreenToggle.checked });
        syncStreakSettingsUI();
      });
    }
    if (els.streakReducedMotionToggle) {
      els.streakReducedMotionToggle.addEventListener("change", () => {
        StreakSettings.update({ reducedMotion: els.streakReducedMotionToggle.checked });
        syncStreakSettingsUI();
      });
    }
    if (els.streakStyleSelect) {
      initCustomSelect(els.streakStyleSelect);
      els.streakStyleSelect.addEventListener("change", () => {
        StreakSettings.update({ style: els.streakStyleSelect.value });
        syncStreakSettingsUI();
      });
    }
    if (els.streakPreviewBtn) {
      els.streakPreviewBtn.addEventListener("click", () => {
        const currentStyle = StreakSettings.get().style;
        if (currentStyle === "off") {
          showToast("Milestone animations are Off — pick a style to preview.");
          return;
        }
        Streak.unlock();
        if (views.player && !views.player.classList.contains("hidden")) {
          closeSettings();
        }
        Streak.schedulePreview(5, { style: currentStyle }, 20);
      });
    }

    // Preview milestone buttons
    document.querySelectorAll("[data-preview-tier]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tier = Number(btn.getAttribute("data-preview-tier"));
        if (!tier) return;
        const currentStyle = StreakSettings.get().style;
        if (currentStyle === "off") {
          showToast("Milestone animations are Off — pick a style to preview.");
          return;
        }
        Streak.unlock();
        closeSettings();
        Streak.schedulePreview(tier, { style: currentStyle }, 80);
      });
    });

    // Add Subject
    const openAddSubject = () => {
      els.newSubjectName.value = "";
      els.addSubjectError.classList.add("hidden");
      openModal(els.modalAddSubject);
      els.newSubjectName.focus();
    };
    document.getElementById("open-add-subject-btn").addEventListener("click", openAddSubject);
    document.getElementById("empty-add-subject-btn").addEventListener("click", openAddSubject);

    els.addSubjectForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = els.newSubjectName.value.trim();
      if (!name) {
        els.addSubjectError.textContent = "Please enter a subject name.";
        els.addSubjectError.classList.remove("hidden");
        return;
      }

      const timestamp = Date.now();
      const newSubj = {
        id: generateId("subj"),
        name,
        createdAt: timestamp,
        updatedAt: timestamp,
        quizzes: [],
        wrongBank: [],
        lectureMissed: {},
        topicStats: {}
      };
      state.subjects.push(newSubj);
      await saveSubjects();
      closeModal(els.modalAddSubject);
      renderHome();
      showToast(`Created subject "${name}".`);
    });

    // Pending Quiz Intake
    initCustomSelect(els.pendingSubjectSelect);
    els.pendingSubjectSelect.addEventListener("change", () => {
      syncCustomSelect(els.pendingSubjectSelect);
      const isNew = els.pendingSubjectSelect.value === "__new__";
      els.pendingNewSubjectWrap.classList.toggle("hidden", !isNew);
      if (isNew) els.pendingNewSubjectInput.focus();
    });

    const discardPending = async () => {
      try {
        await clearPendingQuiz();
        closeModal(els.modalPendingQuiz, { historyBack: true });
      } catch (error) {
        showToast(`Unable to discard pending quiz: ${error.message}`);
      }
    };
    document.getElementById("dismiss-pending-btn").addEventListener("click", discardPending);
    document.getElementById("cancel-pending-btn").addEventListener("click", discardPending);

    els.pendingQuizForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.pendingQuiz) return;

      const previousSubjects = state.subjects.map((subject) => ({
        ...subject,
        quizzes: [...(subject.quizzes || [])],
        wrongBank: [...(subject.wrongBank || [])]
      }));
      let targetSubject = null;
      if (els.pendingSubjectSelect.value === "__new__") {
        const newName = els.pendingNewSubjectInput.value.trim();
        if (!newName) {
          els.pendingQuizError.textContent = "Please enter a name for the new subject.";
          els.pendingQuizError.classList.remove("hidden");
          return;
        }
        const timestamp = Date.now();
        targetSubject = {
          id: generateId("subj"),
          name: newName,
          createdAt: timestamp,
          updatedAt: timestamp,
          quizzes: [],
          wrongBank: [],
          lectureMissed: {},
          topicStats: {}
        };
        state.subjects.push(targetSubject);
      } else {
        targetSubject = state.subjects.find((s) => s.id === els.pendingSubjectSelect.value);
      }

      if (!targetSubject) {
        els.pendingQuizError.textContent = "Please select a valid subject.";
        els.pendingQuizError.classList.remove("hidden");
        return;
      }

      const questions = state.pendingQuiz.questions;
      const lectureNumber = els.pendingLectureNumber.value.trim();
      const quizTitle = lectureNumber
        ? `Lecture ${lectureNumber}`
        : `Lecture (${new Date().toLocaleDateString()})`;

      const timestamp = Date.now();
      const newQuiz = {
        id: generateId("quiz"),
        title: quizTitle,
        createdAt: timestamp,
        updatedAt: timestamp,
        questions
      };

      targetSubject.quizzes.unshift(newQuiz);
      touchSubject(targetSubject, timestamp);
      try {
        await saveSubjects();
      } catch (error) {
        state.subjects = previousSubjects;
        els.pendingQuizError.textContent = `Unable to save quiz: ${error.message}`;
        els.pendingQuizError.classList.remove("hidden");
        return;
      }
      try {
        await clearPendingQuiz();
      } catch (error) {
        showToast(`Quiz saved, but pending import could not be cleared: ${error.message}`);
      }
      closeModal(els.modalPendingQuiz);

      const launchConfig = {
        subjectId: targetSubject.id,
        title: newQuiz.title,
        rawQuestions: newQuiz.questions,
        mode: "practice",
        trackWrongAnswers: true,
        quizId: newQuiz.id,
        lectureKey: normalizeLectureTitle(newQuiz.title),
        lectureTitle: cleanLectureTitle(newQuiz.title)
      };
      startQuizSession(launchConfig);
    });

    // Paste Quiz JSON
    document.getElementById("open-paste-json-btn").addEventListener("click", () => {
      els.pasteQuizTitle.value = "";
      els.pasteJsonTextarea.value = "";
      els.pasteJsonError.classList.add("hidden");
      openModal(els.modalPasteJson);
      els.pasteJsonTextarea.focus();
    });

    els.pasteJsonForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const subj = getCurrentSubject();
      if (!subj) return;

      const parsed = parseQuizJson(els.pasteJsonTextarea.value);
      if (!parsed) {
        els.pasteJsonError.textContent =
          'Invalid quiz JSON. Expected an array of {"q": "...", "o": ["correct", ...]} objects.';
        els.pasteJsonError.classList.remove("hidden");
        return;
      }

      const title =
        els.pasteQuizTitle.value.trim() || `Quiz #${subj.quizzes.length + 1}`;
      const timestamp = Date.now();
      subj.quizzes.unshift({
        id: generateId("quiz"),
        title,
        createdAt: timestamp,
        updatedAt: timestamp,
        questions: parsed
      });

      touchSubject(subj, timestamp);
      await saveSubjects();
      closeModal(els.modalPasteJson);
      renderSubject();
      showToast(`Saved "${title}" (${parsed.length} questions).`);
    });

    // Wrong Bank Retry
    els.retryBankBtn.addEventListener("click", () => {
      const subj = getCurrentSubject();
      if (!subj || !subj.wrongBank || subj.wrongBank.length === 0) return;
      subj.wrongBank = subj.wrongBank.map(normalizeWrongBankItem);
      startQuizSession({
        subjectId: subj.id,
        title: `${subj.name} — Wrong-Answer Bank`,
        rawQuestions: subj.wrongBank,
        mode: "retry"
      });
    });

    // Player Navigation
    els.prevQuestionBtn.addEventListener("click", () => {
      if (state.session && state.session.currentIndex > 0) jumpToQuestion(state.session.currentIndex - 1);
    });

    els.nextQuestionBtn.addEventListener("click", () => {
      if (!state.session) return;
      const isLast = state.session.currentIndex === state.session.questions.length - 1;
      if (isLast) {
        const firstUnanswered = state.session.questions.findIndex((question) => !isQuestionAnswered(question));
        const unansweredCount = state.session.questions.filter((question) => !isQuestionAnswered(question)).length;
        if (firstUnanswered !== -1 && !window.confirm(
          `You have ${unansweredCount} unanswered ${unansweredCount === 1 ? "question" : "questions"}. Submit anyway? Choose Cancel to jump to the first unanswered question.`
        )) {
          jumpToQuestion(firstUnanswered);
          return;
        }
        finishQuizSession();
      } else {
        jumpToQuestion(state.session.currentIndex + 1);
      }
    });

    let touchStart = null;
    els.questionCard.addEventListener("touchstart", (event) => {
      if (event.touches.length !== 1) {
        touchStart = null;
        return;
      }
      touchStart = { x: event.touches[0].clientX, y: event.touches[0].clientY };
    }, { passive: true });
    els.questionCard.addEventListener("touchend", (event) => {
      if (!touchStart || !state.session || views.player.classList.contains("hidden")) return;
      const touch = event.changedTouches[0];
      const deltaX = touch.clientX - touchStart.x;
      const deltaY = touch.clientY - touchStart.y;
      touchStart = null;
      if (Math.abs(deltaX) <= 50 || Math.abs(deltaX) <= Math.abs(deltaY)) return;
      if (deltaX < 0 && state.session.currentIndex < state.session.questions.length - 1) {
        jumpToQuestion(state.session.currentIndex + 1);
      } else if (deltaX > 0 && state.session.currentIndex > 0) {
        jumpToQuestion(state.session.currentIndex - 1);
      }
    }, { passive: true });
    els.questionCard.addEventListener("touchcancel", () => { touchStart = null; }, { passive: true });

    document.getElementById("exit-quiz-btn").addEventListener("click", () => {
      Streak.clear();
      navigateBackTo("subject", state.currentSubjectId);
    });

    document.getElementById("results-back-subject-btn").addEventListener("click", () => {
      Streak.clear();
      state.session = null;
      navigateBackTo("subject", state.currentSubjectId);
    });

    // Settings & Backup
    document.getElementById("settings-btn").addEventListener("click", () => {
      openSettings();
    });

    els.exportBackupBtn.addEventListener("click", () => {
      const today = new Date().toISOString().slice(0, 10);
      const payload = createBackupPayload();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quizforge-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    });

    els.importFileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const setImportStatus = (msg, ok) => {
        els.importStatus.textContent = msg;
        els.importStatus.className = `form-status ${ok ? "ok" : "err"}`;
      };

      try {
        const text = await file.text();
        const data = JSON.parse(text);
        const importedSubjects = Array.isArray(data) ? data : data?.subjects;
        const importedSession = Array.isArray(data) ? null : data?.activeSession;

        if (!Array.isArray(importedSubjects)) {
          setImportStatus("Invalid backup file: missing subjects array.", false);
          return;
        }

        const validSubjects = importedSubjects.every(
          (s) =>
            s &&
            typeof s.name === "string" &&
            Array.isArray(s.quizzes) &&
            Array.isArray(s.wrongBank || [])
        );
        if (!validSubjects) {
          setImportStatus("Invalid backup schema inside subjects.", false);
          return;
        }

        const mode =
          document.querySelector('input[name="import-mode"]:checked')?.value || "merge";
        const importTimestamp = Date.now();

        if (mode === "replace") {
          state.subjects = importedSubjects.map((s) => ({
            id: s.id || generateId("subj"),
            name: s.name,
            createdAt: s.createdAt || importTimestamp,
            updatedAt: s.updatedAt || importTimestamp,
            quizzes: (s.quizzes || []).map((quiz) => {
              const createdAt = getSafeTimestamp(quiz.createdAt, importTimestamp);
              return { ...quiz, createdAt, updatedAt: getSafeTimestamp(quiz.updatedAt, createdAt) };
            }),
            wrongBank: (s.wrongBank || []).map((item) => {
              const createdAt = getSafeTimestamp(item.createdAt, importTimestamp);
              return normalizeWrongBankItem({
                ...item,
                createdAt,
                updatedAt: getSafeTimestamp(item.updatedAt, createdAt)
              });
            }),
            lectureMissed: s.lectureMissed,
            topicStats: s.topicStats || {}
          }));
        } else {
          const byId = new Map(state.subjects.map((s) => [s.id, s]));
          for (const incoming of importedSubjects) {
            if (incoming.id && byId.has(incoming.id)) {
              const target = byId.get(incoming.id);
              let targetUpdated = false;
              const existingQuizIds = new Set(target.quizzes.map((q) => q.id));
              for (const q of incoming.quizzes || []) {
                if (!existingQuizIds.has(q.id)) {
                  const createdAt = getSafeTimestamp(q.createdAt, importTimestamp);
                  target.quizzes.push({
                    ...q,
                    createdAt,
                    updatedAt: getSafeTimestamp(q.updatedAt, createdAt)
                  });
                  existingQuizIds.add(q.id);
                  targetUpdated = true;
                }
              }
              if (!Array.isArray(target.wrongBank)) target.wrongBank = [];
              const existingWrong = new Set(target.wrongBank.map(getWrongBankQuestionId));
              for (const w of incoming.wrongBank || []) {
                const questionId = getWrongBankQuestionId(w);
                if (!existingWrong.has(questionId)) {
                  target.wrongBank.push(normalizeWrongBankItem({
                    ...w,
                    createdAt: getSafeTimestamp(w.createdAt, importTimestamp),
                    updatedAt: getSafeTimestamp(w.updatedAt, importTimestamp)
                  }));
                  existingWrong.add(questionId);
                  targetUpdated = true;
                }
              }
              if (incoming.lectureMissed && typeof incoming.lectureMissed === "object" &&
                !Array.isArray(incoming.lectureMissed)) {
                const mergedLectureMissed = mergeLectureMissedMaps(target.lectureMissed, incoming.lectureMissed);
                if (stableStringify(mergedLectureMissed) !== stableStringify(target.lectureMissed || {})) {
                  target.lectureMissed = mergedLectureMissed;
                  targetUpdated = true;
                }
              }
              if (!target.topicStats || typeof target.topicStats !== "object") target.topicStats = {};
              for (const [topic, stats] of Object.entries(incoming.topicStats || {})) {
                if (!target.topicStats[topic]) {
                  target.topicStats[topic] = stats;
                  targetUpdated = true;
                }
              }
              if (targetUpdated) touchSubject(target, importTimestamp);
            } else {
              state.subjects.push({
                id: incoming.id || generateId("subj"),
                name: incoming.name,
                createdAt: incoming.createdAt || importTimestamp,
                updatedAt: incoming.updatedAt || importTimestamp,
                quizzes: (incoming.quizzes || []).map((quiz) => {
                  const createdAt = getSafeTimestamp(quiz.createdAt, importTimestamp);
                  return { ...quiz, createdAt, updatedAt: getSafeTimestamp(quiz.updatedAt, createdAt) };
                }),
                wrongBank: (incoming.wrongBank || []).map((item) => {
                  const createdAt = getSafeTimestamp(item.createdAt, importTimestamp);
                  return normalizeWrongBankItem({
                    ...item,
                    createdAt,
                    updatedAt: getSafeTimestamp(item.updatedAt, createdAt)
                  });
                }),
                lectureMissed: incoming.lectureMissed,
                topicStats: incoming.topicStats || {}
              });
            }
          }
        }

        state.deletedQuizIds = syncMerge.mergeTimestampMaps(state.deletedQuizIds, data.deletedQuizIds);
        state.deletedSubjectIds = syncMerge.mergeTimestampMaps(state.deletedSubjectIds, data.deletedSubjectIds);
        state.subjects = syncMerge.filterTombstonedData(
          state.subjects.map(normalizeSubject), state.deletedSubjectIds, state.deletedQuizIds
        );
        await saveSubjects();
        if (
          importedSession && Array.isArray(importedSession.questions) &&
          state.subjects.some((subject) => subject.id === importedSession.subjectId)
        ) {
          state.session = importedSession;
          state.activeSessionUpdatedAt = Math.max(
            getSafeTimestamp(data?.activeSessionUpdatedAt),
            getSafeTimestamp(importedSession.updatedAt),
            Date.now()
          );
          await saveActiveSession();
        }
        triggerAutoBackup();
        renderHome();
        setImportStatus(
          `Successfully imported ${importedSubjects.length} subject(s) (${mode} mode).`,
          true
        );
      } catch (err) {
        setImportStatus(`Failed to parse JSON: ${err.message}`, false);
      }
    });

    // Listen for new pendingQuiz arriving while tab is already open
    if (isExtension) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== "local") return;
        if (changes[STORAGE_KEYS.PENDING_QUIZ]?.newValue) {
          state.pendingQuiz = changes[STORAGE_KEYS.PENDING_QUIZ].newValue;
          openPendingQuizModal();
        }
      });
    }
  }

  // Initialize
  async function init() {
    if ("serviceWorker" in navigator && window.location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./sw.js").catch((error) => {
        console.error("Unable to register QuizForge service worker:", error);
      });
    }
    await loadStorage();
    applyTheme(getSavedTheme(), { persist: false });
    StreakSettings.load();
    syncStreakSettingsUI();
    renderThemePicker();
    switchSettingsTab("appearance");
    initializeNavigationHistory();
    els.autoBackupSetting.classList.toggle("hidden", !isExtension);
    els.autoBackupToggle.checked = state.autoBackupEnabled;
    els.gistIdInput.value = state.gistId;
    els.githubTokenInput.value = state.githubToken;
    setCloudSyncStatus(state.gistId && state.githubToken ? "Syncing..." : "Local Only");
    bindEvents();
    renderHome();
    if (state.pendingQuiz) {
      openPendingQuizModal();
    }
    if (state.gistId && state.githubToken) syncNow();
  }

  init();
})();
