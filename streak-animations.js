/* QuizForge Streak Milestone Animation Library
 * Zero-dependency, offline-safe, MV3 CSP-compliant.
 * 8 Retro Pixel + 3 Modern Motion + Random + Off.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.QuizForgeStreakAnimations = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const STYLE_GROUPS = [
    {
      label: "Retro Pixel Pack",
      options: [
        { id: "coin-block", label: "Coin Block Jump" },
        { id: "star-power", label: "Star Power-Up" },
        { id: "heart-levelup", label: "1-UP / Heart Level Up" },
        { id: "pixel-fireball", label: "Pixel Fireball Combo" },
        { id: "arcade-fireworks", label: "Arcade Fireworks" },
        { id: "castle-flag", label: "Castle Flag Clear" },
        { id: "space-blaster", label: "Pixel Space Blaster" },
        { id: "combo-bar", label: "Retro Arcade Combo Bar" }
      ]
    },
    {
      label: "Modern Motion Pack",
      options: [
        { id: "flame-burst", label: "Igniting Flame Burst" },
        { id: "confetti-cannon", label: "Dual Confetti Cannon" },
        { id: "focus-glow", label: "Minimal Focus Glow" }
      ]
    },
    {
      label: "Options",
      options: [
        { id: "random", label: "Random / Surprise Mix" },
        { id: "off", label: "Off" }
      ]
    }
  ];

  const ANIMATION_IDS = [
    "coin-block",
    "star-power",
    "heart-levelup",
    "pixel-fireball",
    "arcade-fireworks",
    "castle-flag",
    "space-blaster",
    "combo-bar",
    "flame-burst",
    "confetti-cannon",
    "focus-glow"
  ];

  const RETRO_IDS = new Set([
    "coin-block",
    "star-power",
    "heart-levelup",
    "pixel-fireball",
    "arcade-fireworks",
    "castle-flag",
    "space-blaster",
    "combo-bar"
  ]);

  const META_IDS = ["random", "off"];
  const DEFAULT_STYLE = "coin-block";

  function isMilestoneStreak(streak) {
    return Number.isInteger(streak) && streak > 0 && streak % 5 === 0;
  }

  function getMilestoneTier(streak) {
    const n = Number(streak) || 0;
    if (n >= 20) return 4;
    if (n >= 15) return 3;
    if (n >= 10) return 2;
    return 1;
  }

  function getMilestoneHeadline(streak, styleId) {
    const n = Math.max(1, Math.floor(Number(streak) || 5));
    switch (styleId) {
      case "heart-levelup":
        return n >= 10 ? `1-UP! ${n} STREAK` : `1-UP! +${n}!`;
      case "combo-bar":
        return `STREAK x${n}!`;
      case "pixel-fireball":
        return `${n}x COMBO!`;
      case "castle-flag":
        return `CLEAR! ${n} STREAK`;
      case "space-blaster":
        return `${n} IN A ROW!`;
      case "star-power":
        return `STAR! ${n} STREAK`;
      case "arcade-fireworks":
        return `${n} STREAK!`;
      case "coin-block":
        return `${n} STREAK!`;
      case "flame-burst":
        return `${n} ON FIRE!`;
      case "confetti-cannon":
        return `${n} IN A ROW!`;
      case "focus-glow":
        return `${n} Streak`;
      default:
        return `${n} STREAK!`;
    }
  }

  function normalizeStreakStyle(value) {
    if (typeof value !== "string") return DEFAULT_STYLE;
    const v = value.trim().toLowerCase();
    if (ANIMATION_IDS.includes(v) || META_IDS.includes(v)) return v;
    return DEFAULT_STYLE;
  }

  function pickAnimationStyle(selectedStyle, lastPlayedId, rng = Math.random) {
    const norm = normalizeStreakStyle(selectedStyle);
    if (norm === "off") return null;
    if (norm !== "random") return norm;
    const pool = ANIMATION_IDS.filter((id) => id !== lastPlayedId);
    const list = pool.length ? pool : ANIMATION_IDS;
    const raw = typeof rng === "function" ? rng() : Math.random();
    const clamped = Math.max(0, Math.min(0.9999999, Number(raw) || 0));
    return list[Math.floor(clamped * list.length)];
  }

  /* ---------- Crisp Pixel Sprite Matrices (12x12 to 16x16) ---------- */
  const PIXEL_PALETTES = {
    hero: {
      ".": null,
      "K": "#141018",
      "R": "#EF4444",
      "B": "#2563EB",
      "Y": "#FACC15",
      "S": "#FCD3A1",
      "W": "#FFFFFF"
    },
    block: {
      ".": null,
      "K": "#1A120B",
      "G": "#F59E0B",
      "Y": "#FDE047",
      "D": "#B45309",
      "W": "#FFFFFF"
    },
    coin: {
      ".": null,
      "K": "#1A120B",
      "Y": "#FACC15",
      "G": "#F59E0B",
      "W": "#FEF9C3"
    },
    star: {
      ".": null,
      "K": "#1A120B",
      "Y": "#FDE047",
      "O": "#FB923C",
      "W": "#FFFFFF"
    },
    heart: {
      ".": null,
      "K": "#0D1B12",
      "G": "#22C55E",
      "L": "#86EFAC",
      "D": "#15803D",
      "W": "#FFFFFF"
    },
    fire: {
      ".": null,
      "K": "#1C0B0B",
      "R": "#EF4444",
      "O": "#F97316",
      "Y": "#FDE047",
      "W": "#FFFFFF"
    },
    ship: {
      ".": null,
      "K": "#0B1120",
      "C": "#38BDF8",
      "B": "#2563EB",
      "W": "#FFFFFF",
      "R": "#F43F5E"
    }
  };

  const SPRITE_HERO = [
    "...KKKKKK...",
    "..KRRRRRRK..",
    "..KRRWWWRK..",
    "..KSSKSSSK..",
    "..KSSSSSSK..",
    "...KBBBBK...",
    ".KKRBBYBRKK.",
    ".KWRBBBBWRK.",
    "..KKBBBBKK..",
    "...KB..BK...",
    "..KKK..KKK..",
    "..KKK..KKK.."
  ];

  const SPRITE_BLOCK = [
    "KKKKKKKKKKKK",
    "KYYYYYYYYGGK",
    "KYDKWWWWKDGK",
    "KYDKWDDWKDGK",
    "KYDKKKWWKDGK",
    "KYD..KWWKDGK",
    "KYD..KDDKDGK",
    "KYD...KK.DGK",
    "KYD..KWWKDGK",
    "KYD..KKKKDGK",
    "KGGDDDDDDDDK",
    "KKKKKKKKKKKK"
  ];

  const SPRITE_COIN_FRAMES = [
    [
      "..KKKK..",
      ".KYYYYK.",
      "KYWYYGGK",
      "KYWYYGGK",
      "KYWYYGGK",
      "KYWYYGGK",
      ".KGGGGK.",
      "..KKKK.."
    ],
    [
      "...KK...",
      "..KYYK..",
      ".KYWWYK.",
      ".KYGGYK.",
      ".KYGGYK.",
      ".KYWWYK.",
      "..KGGK..",
      "...KK..."
    ],
    [
      "...KK...",
      "...KYK..",
      "...KWK..",
      "...KGK..",
      "...KGK..",
      "...KWK..",
      "...KGK..",
      "...KK..."
    ]
  ];

  const SPRITE_STAR = [
    ".....KK.....",
    "....KYYK....",
    "....KWWK....",
    "KKKKKYYKKKKK",
    "KYYYYWWYYYYK",
    ".KYKKYYKKYK.",
    "..KYYWWYYK..",
    "..KYYYYYYK..",
    ".KYYK..KYYK.",
    ".KOO....OOK.",
    "..KK....KK..",
    "............"
  ];

  const SPRITE_HEART = [
    "..KKKK..KKKK..",
    ".KGGGGKKGGGGK.",
    "KGWWGGLLGGGGDK",
    "KGWGGGGGGLLGDK",
    "KGGGGGGGGGGGDK",
    ".KGGGGGGGGGDK.",
    "..KGGGGGGGDK..",
    "...KGGGGGDK...",
    "....KGGGDK....",
    ".....KGDK.....",
    "......KK......"
  ];

  const SPRITE_FIREBALL = [
    "..KKKK..",
    ".KRRROK.",
    "KROYYOOK",
    "KRYWWYOK",
    "KRYWWYOK",
    "KROYYOOK",
    ".KOOORK.",
    "..KKKK.."
  ];

  const SPRITE_SHIP = [
    "....KK......",
    "...KWWK.....",
    "..KCCCCK....",
    ".KCBBBBCCKK.",
    "KRBBBBBBBWWK",
    "KRBBBBBBBWWK",
    ".KCBBBBCCKK.",
    "..KCCCCK....",
    "...KWWK.....",
    "....KK......"
  ];

  function drawSprite(ctx, matrix, palette, x, y, pixelSize, options = {}) {
    const rows = matrix.length;
    const cols = matrix[0].length;
    const ox = Math.round(x - (cols * pixelSize) / 2);
    const oy = Math.round(y - (rows * pixelSize) / 2);
    const tint = options.tint || null;
    ctx.imageSmoothingEnabled = false;
    for (let r = 0; r < rows; r++) {
      const row = matrix[r];
      for (let c = 0; c < cols; c++) {
        const ch = row[c];
        const color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = tint && ch !== "K" && ch !== "W" ? tint : color;
        ctx.fillRect(
          ox + c * pixelSize,
          oy + r * pixelSize,
          pixelSize,
          pixelSize
        );
      }
    }
  }

  function makeElement(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstChild;
  }

  function escapeText(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function createBadge(headline, styleId, tier, isLightTheme) {
    const isRetro = RETRO_IDS.has(styleId);
    const cls = isRetro ? "qf-sk-badge qf-sk-retro-plate" : "qf-sk-badge qf-sk-modern-badge";
    const themeCls = isLightTheme ? "is-light" : "is-dark";
    const tierCls = `qf-sk-tier-${Math.min(4, Math.max(1, tier || 1))}`;
    return makeElement(
      `<div class="${cls} ${themeCls} ${tierCls}" role="status" aria-live="polite">
        <span class="qf-sk-badge-text">${escapeText(headline)}</span>
      </div>`
    );
  }

  /* ---------- Main Renderer ---------- */
  function renderAnimation({
    layer,
    canvas,
    ctx,
    streak = 5,
    tier,
    styleId = DEFAULT_STYLE,
    reducedMotion = false,
    isLightTheme = false,
    onCleanup = null
  } = {}) {
    const activeTier = Number.isFinite(tier) ? tier : getMilestoneTier(streak);
    const resolvedStyle = ANIMATION_IDS.includes(styleId) ? styleId : DEFAULT_STYLE;
    const headline = getMilestoneHeadline(streak, resolvedStyle);

    let rafId = 0;
    let timeoutId = 0;
    let stopped = false;
    let overlayEl = null;
    let cardEl = null;
    const addedCardClasses = [];

    function teardown() {
      if (stopped) return;
      stopped = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = 0;
      }
      if (overlayEl && overlayEl.parentNode) {
        overlayEl.parentNode.removeChild(overlayEl);
      }
      overlayEl = null;
      if (cardEl && addedCardClasses.length) {
        addedCardClasses.forEach((c) => cardEl.classList.remove(c));
      }
      if (ctx && canvas) {
        const w = typeof window !== "undefined" ? window.innerWidth : canvas.width;
        const h = typeof window !== "undefined" ? window.innerHeight : canvas.height;
        ctx.clearRect(0, 0, w, h);
      }
      if (typeof onCleanup === "function") onCleanup();
    }

    if (!layer || !canvas || !ctx) {
      return { cancel: teardown };
    }

    // Ensure crisp pixel rendering
    const applyPixelCrisp = () => {
      ctx.imageSmoothingEnabled = false;
    };
    applyPixelCrisp();

    const width = () => (typeof window !== "undefined" ? window.innerWidth : 1024);
    const height = () => (typeof window !== "undefined" ? window.innerHeight : 768);
    const isMobile = width() <= 640;
    const scaleFactor = isMobile ? 0.78 : 1;

    overlayEl = makeElement(`<div class="qf-sk-overlay qf-sk-style-${resolvedStyle} ${isLightTheme ? "is-light" : "is-dark"}" aria-hidden="true"></div>`);
    layer.appendChild(overlayEl);

    // Reduced motion: calm static badge + fade
    if (reducedMotion) {
      const badge = createBadge(headline, resolvedStyle, activeTier, isLightTheme);
      badge.classList.add("is-static");
      overlayEl.appendChild(badge);
      timeoutId = setTimeout(teardown, 1300);
      return { cancel: teardown };
    }

    const durationMs = Math.min(2200, 1550 + (activeTier - 1) * 160);
    const startTime = performance.now();
    let lastTime = startTime;

    // Shared badge for most styles
    const badge = createBadge(headline, resolvedStyle, activeTier, isLightTheme);

    // Style-specific setup
    const particles = [];
    const spawnPixelBurst = (cx, cy, count, colors, speedBase = 160, gravity = 460) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
        const speed = speedBase * (0.45 + Math.random() * 0.75);
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: Math.round((3 + Math.random() * 3) * scaleFactor),
          color: colors[i % colors.length],
          life: 0.45 + Math.random() * 0.45,
          age: 0,
          gravity
        });
      }
    };

    const drawParticles = (dt) => {
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.age += dt;
        if (p.age >= p.life) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const alpha = Math.max(0, 1 - p.age / p.life);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = "#111827";
        const s = Math.max(2, p.size);
        ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, s + 2, s + 2);
        ctx.fillStyle = p.color;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
      }
      ctx.globalAlpha = 1;
    };

    // Per-style init
    let hitBlock = false;
    let cometShattered = false;
    let fireworksSpawned = 0;
    const confetti = [];
    const embers = [];

    if (resolvedStyle === "confetti-cannon") {
      const colors = ["#F59E0B", "#EF4444", "#3B82F6", "#10B981", "#A855F7", "#EC4899"];
      const perSide = Math.round((26 + activeTier * 10) * scaleFactor);
      for (let side = 0; side < 2; side++) {
        const startX = side === 0 ? 12 : width() - 12;
        const startY = height() - (isMobile ? 70 : 18);
        for (let i = 0; i < perSide; i++) {
          const baseAngle = side === 0 ? -Math.PI * 0.34 : -Math.PI * 0.66;
          const spread = (Math.random() - 0.5) * 0.58;
          const speed = (520 + Math.random() * 380) * (isMobile ? 0.85 : 1);
          confetti.push({
            x: startX,
            y: startY,
            vx: Math.cos(baseAngle + spread) * speed,
            vy: Math.sin(baseAngle + spread) * speed,
            w: 7 + Math.random() * 5,
            h: 4 + Math.random() * 3,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 10,
            color: colors[i % colors.length],
            wobble: Math.random() * 6
          });
        }
      }
    } else if (resolvedStyle === "flame-burst") {
      const flameSvg = makeElement(`
        <div class="qf-sk-flame-wrap">
          <svg class="qf-sk-flame-svg" viewBox="0 0 120 140" aria-hidden="true">
            <defs>
              <linearGradient id="qf-fl-outer" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#FDE047"/>
                <stop offset="55%" stop-color="#F97316"/>
                <stop offset="100%" stop-color="#DC2626"/>
              </linearGradient>
              <linearGradient id="qf-fl-inner" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#FFFFFF"/>
                <stop offset="100%" stop-color="#FACC15"/>
              </linearGradient>
            </defs>
            <path class="qf-sk-flame-outer" fill="url(#qf-fl-outer)" d="M60 10C72 36 98 48 98 84c0 24-17 44-38 44S22 108 22 84c0-20 10-34 20-44 0 10 4 16 8 18C44 38 52 22 60 10z"/>
            <path class="qf-sk-flame-inner" fill="url(#qf-fl-inner)" d="M60 48c8 16 20 26 20 44 0 13-9 22-20 22s-20-9-20-22c0-18 12-28 20-44z"/>
          </svg>
        </div>
      `);
      overlayEl.appendChild(flameSvg);
      const emberCount = Math.round((16 + activeTier * 6) * scaleFactor);
      for (let i = 0; i < emberCount; i++) {
        embers.push({
          x: width() * 0.5 + (Math.random() - 0.5) * 90,
          y: height() * 0.56 + (Math.random() - 0.5) * 20,
          vx: (Math.random() - 0.5) * 60,
          vy: -(90 + Math.random() * 140),
          r: 2.5 + Math.random() * 3,
          color: i % 2 === 0 ? "#FDE047" : "#FB923C",
          age: Math.random() * 0.3,
          life: 0.7 + Math.random() * 0.7
        });
      }
    } else if (resolvedStyle === "focus-glow") {
      cardEl = typeof document !== "undefined" ? document.getElementById("question-card") : null;
      const cardVisible = cardEl && cardEl.getBoundingClientRect().height > 0;
      if (cardVisible) {
        cardEl.classList.add("qf-sk-card-pulse");
        addedCardClasses.push("qf-sk-card-pulse");
      } else {
        const edgeRing = makeElement(`<div class="qf-sk-edge-glow"></div>`);
        overlayEl.appendChild(edgeRing);
      }
      badge.classList.add("is-focus-toast");
    } else if (resolvedStyle === "combo-bar") {
      const segCount = 12;
      const segs = Array.from({ length: segCount }, (_, i) => `<span class="qf-sk-meter-seg" style="--i:${i}"></span>`).join("");
      const meter = makeElement(`
        <div class="qf-sk-combo-meter ${isLightTheme ? "is-light" : "is-dark"}">
          <div class="qf-sk-combo-label">${escapeText(headline)}</div>
          <div class="qf-sk-meter-track">${segs}</div>
        </div>
      `);
      overlayEl.appendChild(meter);
    }

    if (resolvedStyle !== "combo-bar") {
      overlayEl.appendChild(badge);
    }

    function frame(now) {
      if (stopped) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);

      const w = width();
      const h = height();
      const cx = w * 0.5;
      const cy = isMobile ? h * 0.38 : h * 0.42;
      const ps = Math.max(3, Math.round(4 * scaleFactor));

      ctx.clearRect(0, 0, w, h);
      applyPixelCrisp();

      if (resolvedStyle === "coin-block") {
        const blockY = cy - 42 * scaleFactor;
        const bounceOffset = t > 0.22 && t < 0.42 ? -Math.sin(((t - 0.22) / 0.2) * Math.PI) * 14 : 0;
        drawSprite(ctx, SPRITE_BLOCK, PIXEL_PALETTES.block, cx, blockY + bounceOffset, ps);

        // Hero leap
        const jumpT = Math.min(1, t / 0.45);
        const heroY = blockY + 72 * scaleFactor - Math.sin(jumpT * Math.PI) * 38 * scaleFactor;
        drawSprite(ctx, SPRITE_HERO, PIXEL_PALETTES.hero, cx, heroY, ps);

        if (t >= 0.24 && !hitBlock) {
          hitBlock = true;
          spawnPixelBurst(cx, blockY - 12, 10 + activeTier * 4, ["#FDE047", "#F59E0B", "#FFFFFF"], 190, 420);
        }
        if (t >= 0.24) {
          const ct = Math.min(1, (t - 0.24) / 0.52);
          const coinY = blockY - 24 * scaleFactor - Math.sin(ct * Math.PI) * 70 * scaleFactor;
          const coinFrame = SPRITE_COIN_FRAMES[Math.floor(elapsed / 80) % SPRITE_COIN_FRAMES.length];
          drawSprite(ctx, coinFrame, PIXEL_PALETTES.coin, cx, coinY, ps);
        }
        drawParticles(dt);
      } else if (resolvedStyle === "star-power") {
        const rainbow = ["#FDE047", "#38BDF8", "#F472B6", "#4ADE80", "#FB923C"];
        const orbitR = 54 * scaleFactor * Math.sin(Math.min(1, t * 1.1) * Math.PI * 0.5);
        const angle = t * Math.PI * 3.5;
        const sx = cx + Math.cos(angle) * orbitR;
        const sy = cy - 12 + Math.sin(angle * 2) * (orbitR * 0.45);
        const tint = rainbow[Math.floor(elapsed / 90) % rainbow.length];
        drawSprite(ctx, SPRITE_STAR, PIXEL_PALETTES.star, sx, sy, ps + 1, { tint });
        if (Math.random() < 0.45) {
          spawnPixelBurst(sx, sy, 2, [tint, "#FFFFFF"], 75, 160);
        }
        drawParticles(dt);
      } else if (resolvedStyle === "heart-levelup") {
        const rise = Math.min(1, t / 0.65);
        const easeOut = 1 - Math.pow(1 - rise, 3);
        const hy = cy + 36 * scaleFactor - easeOut * 66 * scaleFactor;
        const pulse = 1 + Math.sin(elapsed * 0.015) * 0.06;
        drawSprite(ctx, SPRITE_HEART, PIXEL_PALETTES.heart, cx, hy, Math.max(3, Math.round(ps * pulse)));
        if (t > 0.25 && Math.random() < 0.35) {
          spawnPixelBurst(cx, hy, 2, ["#86EFAC", "#22C55E", "#FFFFFF"], 90, 90);
        }
        drawParticles(dt);
      } else if (resolvedStyle === "pixel-fireball") {
        const count = Math.min(3, 1 + Math.floor(activeTier / 2));
        for (let i = 0; i < count; i++) {
          const offset = i * 0.14;
          const ft = Math.max(0, Math.min(1, (t - offset) / 0.72));
          if (ft <= 0 || ft >= 1) continue;
          const fx = w * 0.1 + ft * w * 0.8;
          const bounce = Math.abs(Math.sin(ft * Math.PI * 3.5)) * 58 * scaleFactor;
          const fy = cy + 30 * scaleFactor - bounce;
          drawSprite(ctx, SPRITE_FIREBALL, PIXEL_PALETTES.fire, fx, fy, ps);
          if (Math.random() < 0.5) {
            spawnPixelBurst(fx - 8, fy, 1, ["#F97316", "#FDE047", "#EF4444"], 50, 120);
          }
        }
        drawParticles(dt);
      } else if (resolvedStyle === "arcade-fireworks") {
        const burstsTarget = 2 + activeTier;
        const colors = ["#FDE047", "#38BDF8", "#F472B6", "#4ADE80", "#FB923C", "#FFFFFF"];
        if (fireworksSpawned < burstsTarget && t >= (fireworksSpawned / burstsTarget) * 0.75) {
          const bx = w * (0.2 + ((fireworksSpawned * 0.27) % 0.6));
          const by = h * (0.2 + ((fireworksSpawned * 0.19) % 0.3));
          const c = colors[fireworksSpawned % colors.length];
          spawnPixelBurst(bx, by, 14 + activeTier * 3, [c, "#FFFFFF"], 180 + activeTier * 20, 220);
          fireworksSpawned++;
        }
        drawParticles(dt);
      } else if (resolvedStyle === "castle-flag") {
        const poleX = cx;
        const poleTop = cy - 90 * scaleFactor;
        const poleBot = cy + 44 * scaleFactor;
        // Pole
        ctx.fillStyle = "#111827";
        ctx.fillRect(Math.round(poleX) - 4, Math.round(poleTop), 8, Math.round(poleBot - poleTop));
        ctx.fillStyle = "#E2E8F0";
        ctx.fillRect(Math.round(poleX) - 2, Math.round(poleTop), 4, Math.round(poleBot - poleTop));
        // Flag sliding down
        const slideT = Math.min(1, t / 0.55);
        const flagY = poleTop + 8 + slideT * (poleBot - poleTop - 34);
        ctx.fillStyle = "#111827";
        ctx.fillRect(Math.round(poleX) + 2, Math.round(flagY) - 2, 28, 18);
        ctx.fillStyle = "#22C55E";
        ctx.fillRect(Math.round(poleX) + 4, Math.round(flagY), 24, 14);
        // Hero sliding down
        drawSprite(ctx, SPRITE_HERO, PIXEL_PALETTES.hero, poleX - 18 * scaleFactor, flagY + 8, ps);
        if (slideT >= 1 && !hitBlock) {
          hitBlock = true;
          spawnPixelBurst(poleX, poleBot - 14, 14 + activeTier * 4, ["#22C55E", "#FDE047", "#FFFFFF"], 170, 320);
        }
        drawParticles(dt);
      } else if (resolvedStyle === "space-blaster") {
        const shipX = w * 0.1 + Math.min(1, t / 0.78) * w * 0.8;
        const shipY = cy + Math.sin(t * Math.PI * 2) * 18 * scaleFactor;
        const cometX = cx + 60 * scaleFactor;
        const cometY = cy - 12;
        if (!cometShattered) {
          drawSprite(ctx, SPRITE_STAR, PIXEL_PALETTES.fire, cometX, cometY, ps);
        }
        if (shipX > cx - 10 && !cometShattered) {
          cometShattered = true;
          spawnPixelBurst(cometX, cometY, 16 + activeTier * 5, ["#38BDF8", "#FDE047", "#F43F5E", "#FFFFFF"], 220, 200);
        }
        if (t > 0.18 && t < 0.55) {
          ctx.fillStyle = "#38BDF8";
          ctx.fillRect(Math.round(shipX + 18), Math.round(shipY - 2), 26, 4);
        }
        drawSprite(ctx, SPRITE_SHIP, PIXEL_PALETTES.ship, shipX, shipY, ps);
        drawParticles(dt);
      } else if (resolvedStyle === "confetti-cannon") {
        for (const p of confetti) {
          p.vy += 880 * dt;
          p.vx *= Math.pow(0.45, dt);
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vr * dt;
          const flutter = Math.cos(elapsed * 0.01 + p.wobble);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.max(0.25, Math.abs(flutter)));
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
          ctx.restore();
        }
      } else if (resolvedStyle === "flame-burst") {
        for (const e of embers) {
          e.age += dt;
          if (e.age > e.life) {
            e.age = 0;
            e.x = cx + (Math.random() - 0.5) * 70;
            e.y = cy + 20;
          }
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          const a = Math.max(0, 1 - e.age / e.life);
          ctx.globalAlpha = a;
          ctx.fillStyle = e.color;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      if (t >= 0.82 && overlayEl) {
        const fade = Math.max(0, 1 - (t - 0.82) / 0.18);
        overlayEl.style.opacity = String(fade);
      }

      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(frame);
      } else {
        teardown();
      }
    }

    rafId = requestAnimationFrame(frame);
    timeoutId = setTimeout(teardown, durationMs + 250);

    return { cancel: teardown };
  }

  return {
    STYLE_GROUPS,
    ANIMATION_IDS,
    META_IDS,
    DEFAULT_STYLE,
    isMilestoneStreak,
    getMilestoneTier,
    getMilestoneHeadline,
    normalizeStreakStyle,
    pickAnimationStyle,
    renderAnimation
  };
});
