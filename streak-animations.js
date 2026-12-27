/* QuizForge Streak Milestone Animation Library — Real Game Sprite Edition
 * Uses local offline PNG sprite frames in assets/sprites/ (100% MV3 CSP-compliant).
 * 4 Real Hero Scenes (mario-run, hulk-smash, spidey-swing, goku-beam) + minimal-focus + random + off.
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
      label: "Interactive Heroes",
      options: [
        { id: "mario-run", label: "Mario Coin Block Jump" },
        { id: "hulk-smash", label: "Hulk Gamma Smash" },
        { id: "spidey-swing", label: "Spider-Man Web Swing" },
        { id: "goku-beam", label: "Goku Kamehameha" }
      ]
    },
    {
      label: "Clean Focus",
      options: [
        { id: "minimal-focus", label: "Minimal Focus Pulse" }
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
    "mario-run",
    "hulk-smash",
    "spidey-swing",
    "goku-beam",
    "minimal-focus"
  ];

  const META_IDS = ["random", "off"];
  const DEFAULT_STYLE = "mario-run";

  // Safe migration map for legacy IDs
  const LEGACY_MAP = {
    "plumber-run": "mario-run",
    "gamma-smash": "hulk-smash",
    "web-swing": "spidey-swing",
    "ki-beam": "goku-beam",
    "supersonic-flyby": "random",
    "storm-hammer": "hulk-smash",
    "ronin-slash": "goku-beam",
    "coin-block": "mario-run",
    "star-power": "mario-run",
    "heart-levelup": "mario-run",
    "pixel-fireball": "goku-beam",
    "arcade-fireworks": "hulk-smash",
    "castle-flag": "mario-run",
    "space-blaster": "goku-beam",
    "combo-bar": "goku-beam",
    "flame-burst": "hulk-smash",
    "confetti-cannon": "spidey-swing",
    "focus-glow": "minimal-focus"
  };

  const SPRITE_PATHS = {
    mario: {
      idle: "assets/sprites/mario/idle.png",
      run1: "assets/sprites/mario/run1.png",
      run2: "assets/sprites/mario/run2.png",
      run3: "assets/sprites/mario/run3.png",
      jump: "assets/sprites/mario/jump.png",
      victory: "assets/sprites/mario/victory.png",
      qblock: "assets/sprites/mario/qblock.png",
      qblockEmpty: "assets/sprites/mario/qblock-empty.png",
      coin1: "assets/sprites/mario/coin1.png",
      coin2: "assets/sprites/mario/coin2.png",
      coin3: "assets/sprites/mario/coin3.png",
      coin4: "assets/sprites/mario/coin4.png"
    },
    hulk: {
      drop: "assets/sprites/hulk/drop.png",
      smash1: "assets/sprites/hulk/smash1.png",
      smash2: "assets/sprites/hulk/smash2.png",
      roar: "assets/sprites/hulk/roar.png"
    },
    spidey: {
      swing: "assets/sprites/spidey/swing.png",
      webshoot: "assets/sprites/spidey/webshoot.png",
      land: "assets/sprites/spidey/land.png"
    },
    goku: {
      idle: "assets/sprites/goku/idle.png",
      charge: "assets/sprites/goku/charge.png",
      fire: "assets/sprites/goku/fire.png"
    }
  };

  const imageCache = new Map();
  function loadSprite(src) {
    if (typeof Image === "undefined") return null;
    let img = imageCache.get(src);
    if (!img) {
      img = new Image();
      img.decoding = "async";
      img.src = src;
      imageCache.set(src, img);
    }
    return img;
  }

  function preloadGroup(group) {
    const map = SPRITE_PATHS[group];
    if (!map) return;
    Object.values(map).forEach(loadSprite);
  }

  function drawSpriteAnchored(ctx, img, x, y, scale, anchorX = 0.5, anchorY = 1, flipX = false) {
    if (!img || !img.complete || img.naturalWidth === 0) return;
    const dw = Math.round(img.naturalWidth * scale);
    const dh = Math.round(img.naturalHeight * scale);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate(Math.round(x), Math.round(y));
    if (flipX) ctx.scale(-1, 1);
    ctx.drawImage(img, Math.round(-dw * anchorX), Math.round(-dh * anchorY), dw, dh);
    ctx.restore();
  }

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
      case "mario-run":
        return `STREAK x${n}!`;
      case "hulk-smash":
        return `SMASH! x${n}`;
      case "spidey-swing":
        return `THWIP! x${n}`;
      case "goku-beam":
        return `KAME x${n}!`;
      case "minimal-focus":
        return `${n} Streak`;
      default:
        return `${n} STREAK!`;
    }
  }

  function normalizeStreakStyle(value) {
    if (typeof value !== "string") return DEFAULT_STYLE;
    const v = value.trim().toLowerCase();
    if (ANIMATION_IDS.includes(v) || META_IDS.includes(v)) return v;
    if (Object.prototype.hasOwnProperty.call(LEGACY_MAP, v)) return LEGACY_MAP[v];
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

  /* ---------- Geometry & Helpers ---------- */
  const INK = "#11131A";

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeOutBack(t) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function getVisibleRect(el) {
    if (!el || typeof el.getBoundingClientRect !== "function") return null;
    const r = el.getBoundingClientRect();
    if (r.width < 12 || r.height < 12) return null;
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
      cx: r.left + r.width / 2,
      cy: r.top + r.height / 2
    };
  }

  function getStageGeometry(w, h) {
    const cardEl = typeof document !== "undefined" ? document.getElementById("question-card") : null;
    const navEl = typeof document !== "undefined" ? document.querySelector(".question-navigator") : null;
    const expEl = typeof document !== "undefined" ? document.getElementById("explanation-panel") : null;
    const mapBtns = typeof document !== "undefined" ? Array.from(document.querySelectorAll(".question-map button")) : [];

    const realCard = getVisibleRect(cardEl);
    const realNav = getVisibleRect(navEl);
    const realExp = getVisibleRect(expEl);

    let card = realCard;
    let isGhost = false;
    if (!card) {
      const cw = Math.min(680, w * 0.84);
      const ch = Math.min(280, h * 0.42);
      const cl = (w - cw) / 2;
      const ct = h * 0.34;
      card = { left: cl, top: ct, right: cl + cw, bottom: ct + ch, width: cw, height: ch, cx: w / 2, cy: ct + ch / 2 };
      isGhost = true;
    }

    const nav = realNav || {
      left: Math.max(16, card.left - 190),
      top: card.top,
      right: Math.max(60, card.left - 24),
      bottom: card.top + 140,
      width: 160,
      height: 140,
      cx: Math.max(40, card.left - 105),
      cy: card.top + 70
    };

    const exp = realExp || {
      left: card.left,
      top: card.bottom + 14,
      right: card.right,
      bottom: Math.min(h - 24, card.bottom + 120),
      width: card.width,
      height: 100,
      cx: card.cx,
      cy: Math.min(h - 50, card.bottom + 64)
    };

    return { cardEl: realCard ? cardEl : null, navEl: realNav ? navEl : null, expEl: realExp ? expEl : null, mapBtns, card, nav, exp, isGhost };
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

  function drawComicText(ctx, text, x, y, opts = {}) {
    const size = opts.size || 38;
    const fill = opts.fill || "#FDE047";
    const fill2 = opts.fill2 || "#F59E0B";
    const skew = opts.skew || -0.14;
    const rot = opts.rot || -0.05;
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    const scale = opts.scale !== undefined ? opts.scale : 1;
    const glow = opts.glow || null;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.transform(1, 0, skew, 1, 0, 0);
    ctx.scale(scale, scale);

    ctx.font = `900 italic ${size}px "Segoe UI", system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";

    if (glow) {
      ctx.shadowColor = glow;
      ctx.shadowBlur = 16;
    }

    ctx.fillStyle = INK;
    ctx.fillText(text, 4, 5);
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(6, size * 0.18);
    ctx.strokeStyle = INK;
    ctx.strokeText(text, 0, 0);

    const grad = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
    grad.addColorStop(0, "#FFFFFF");
    grad.addColorStop(0.28, fill);
    grad.addColorStop(1, fill2);
    ctx.fillStyle = grad;
    ctx.fillText(text, 0, 0);

    ctx.restore();
  }

  function drawGhostCard(ctx, card, alpha = 0.72) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(15, 23, 42, 0.32)";
    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(card.left, card.top, card.width, card.height, 16);
    else ctx.rect(card.left, card.top, card.width, card.height);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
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

    // Preload relevant sprite group lazily
    if (resolvedStyle === "mario-run") preloadGroup("mario");
    else if (resolvedStyle === "hulk-smash") preloadGroup("hulk");
    else if (resolvedStyle === "spidey-swing") preloadGroup("spidey");
    else if (resolvedStyle === "goku-beam") preloadGroup("goku");

    let rafId = 0;
    let timeoutId = 0;
    let stopped = false;
    let overlayEl = null;
    const waapiHandles = [];

    function animateEl(el, keyframes, opts) {
      if (!el || typeof el.animate !== "function") return null;
      const h = el.animate(keyframes, { fill: "none", ...opts });
      waapiHandles.push(h);
      return h;
    }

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
      waapiHandles.forEach((h) => {
        try { h.cancel(); } catch {}
      });
      waapiHandles.length = 0;
      if (overlayEl && overlayEl.parentNode) {
        overlayEl.parentNode.removeChild(overlayEl);
      }
      overlayEl = null;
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

    const wInit = typeof window !== "undefined" ? window.innerWidth : 1024;
    const hInit = typeof window !== "undefined" ? window.innerHeight : 768;
    const stage = getStageGeometry(wInit, hInit);

    overlayEl = makeElement(
      `<div class="qf-sk-overlay qf-sk-style-${resolvedStyle} ${isLightTheme ? "is-light" : "is-dark"}" aria-hidden="true"></div>`
    );
    layer.appendChild(overlayEl);

    if (reducedMotion) {
      const badge = makeElement(
        `<div class="qf-sk-badge qf-sk-modern-badge is-static ${isLightTheme ? "is-light" : "is-dark"}" role="status" aria-live="polite">
          <span class="qf-sk-badge-text">${escapeText(headline)}</span>
        </div>`
      );
      overlayEl.appendChild(badge);
      timeoutId = setTimeout(teardown, 1300);
      return { cancel: teardown };
    }

    if (resolvedStyle === "minimal-focus") {
      if (stage.cardEl) {
        animateEl(
          stage.cardEl,
          [
            { boxShadow: "0 0 0 0 transparent" },
            { boxShadow: "0 0 0 3px var(--primary, #3b82f6), 0 0 36px rgba(59,130,246,0.45)" },
            { boxShadow: "0 0 0 0 transparent" }
          ],
          { duration: 1200, easing: "ease-out" }
        );
      } else {
        overlayEl.appendChild(makeElement(`<div class="qf-sk-edge-glow"></div>`));
      }
      stage.mapBtns.slice(0, 12).forEach((btn, i) => {
        animateEl(
          btn,
          [{ transform: "scale(1)" }, { transform: "scale(1.16)" }, { transform: "scale(1)" }],
          { duration: 420, delay: i * 45, easing: "ease-out" }
        );
      });
      const badge = makeElement(
        `<div class="qf-sk-badge qf-sk-modern-badge is-focus-toast ${isLightTheme ? "is-light" : "is-dark"}">
          <span class="qf-sk-badge-text">${escapeText(headline)}</span>
        </div>`
      );
      overlayEl.appendChild(badge);
      timeoutId = setTimeout(teardown, 1700);
      return { cancel: teardown };
    }

    const durationMs = Math.min(2600, 1950 + (activeTier - 1) * 180);
    const startTime = performance.now();
    let lastTime = startTime;
    let triggeredImpact = false;

    const particles = [];
    const coins = [];
    const spawnBurst = (cx, cy, count, colors, speed = 260, gravity = 560) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.75);
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - 110,
          r: 3.5 + Math.random() * 4.5,
          color: colors[i % colors.length],
          age: 0,
          life: 0.45 + Math.random() * 0.45,
          gravity
        });
      }
    };

    function drawParticles(dt) {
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
        const a = Math.max(0, 1 - p.age / p.life);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    const isMobile = wInit <= 640;

    function frame(now) {
      if (stopped) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / durationMs);

      const w = typeof window !== "undefined" ? window.innerWidth : wInit;
      const h = typeof window !== "undefined" ? window.innerHeight : hInit;
      const card = stage.card;

      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = false;

      if (stage.isGhost) {
        drawGhostCard(ctx, card, t > 0.85 ? (1 - t) / 0.15 : 0.72);
      }

      /* 1. MARIO COIN BLOCK JUMP (Real SMW sprites) */
      if (resolvedStyle === "mario-run") {
        const s = isMobile ? 2.4 : 3.0;
        const blockX = card.cx;
        const blockY = card.top - 96 * (isMobile ? 0.85 : 1);
        const runStart = card.left - 60;
        const runEnd = card.right + 80;

        let mx, my = card.top, spriteKey = "idle", blockBounce = 0;

        if (t < 0.36) {
          const p = t / 0.36;
          mx = runStart + (blockX - runStart) * easeInOutCubic(p);
          const runFrames = ["run1", "run2", "run3"];
          spriteKey = runFrames[Math.floor(elapsed / 80) % runFrames.length];
        } else if (t < 0.68) {
          const p = (t - 0.36) / 0.32;
          mx = blockX;
          my = card.top - Math.sin(p * Math.PI) * 58;
          spriteKey = "jump";
          if (p > 0.4 && !triggeredImpact) {
            triggeredImpact = true;
            if (stage.cardEl) {
              animateEl(stage.cardEl, [{ transform: "translateY(0)" }, { transform: "translateY(8px)" }, { transform: "translateY(0)" }], { duration: 300 });
            }
            const coinCount = 2 + activeTier;
            for (let i = 0; i < coinCount; i++) {
              coins.push({
                x: blockX,
                y: blockY - 18,
                vx: (i - (coinCount - 1) / 2) * 85,
                vy: -340 - Math.random() * 80,
                frameIdx: i % 4
              });
            }
            spawnBurst(blockX, blockY - 10, 12 + activeTier * 3, ["#FDE047", "#F59E0B", "#FFFFFF"], 200, 420);
          }
          if (p > 0.36 && p < 0.72) blockBounce = -Math.sin(((p - 0.36) / 0.36) * Math.PI) * 16;
        } else if (t < 0.82) {
          mx = blockX;
          my = card.top;
          spriteKey = "victory";
        } else {
          const p = (t - 0.82) / 0.18;
          mx = blockX + (runEnd - blockX) * p;
          const runFrames = ["run1", "run2", "run3"];
          spriteKey = runFrames[Math.floor(elapsed / 70) % runFrames.length];
        }

        const blockImg = loadSprite(triggeredImpact ? SPRITE_PATHS.mario.qblockEmpty : SPRITE_PATHS.mario.qblock);
        drawSpriteAnchored(ctx, blockImg, blockX, blockY + blockBounce, s, 0.5, 0.5);

        // Spinning real SMW coins bouncing off card.top
        const coinKeys = ["coin1", "coin2", "coin3", "coin4"];
        for (const c of coins) {
          c.vy += 880 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          if (c.y > card.top - 4 && c.vy > 0 && c.x > card.left && c.x < card.right) {
            c.y = card.top - 4;
            c.vy *= -0.58;
          }
          const cKey = coinKeys[(c.frameIdx + Math.floor(elapsed / 80)) % 4];
          drawSpriteAnchored(ctx, loadSprite(SPRITE_PATHS.mario[cKey]), c.x, c.y, s * 0.85, 0.5, 1);
        }

        drawSpriteAnchored(ctx, loadSprite(SPRITE_PATHS.mario[spriteKey]), mx, my, s, 0.5, 1);
        drawParticles(dt);

        if (t > 0.48) {
          const bt = Math.min(1, (t - 0.48) / 0.14);
          drawComicText(ctx, headline, blockX, blockY - 48, {
            size: isMobile ? 28 : 36,
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(250, 204, 21, 0.7)"
          });
        }
      }

      /* 2. HULK GAMMA SMASH (Real SNES sprites) */
      else if (resolvedStyle === "hulk-smash") {
        const s = isMobile ? 1.05 : 1.35;
        const landX = card.cx;
        const landY = card.top + 6;
        let hy = landY, spriteKey = "drop";

        if (t < 0.24) {
          const p = t / 0.24;
          hy = -40 + (landY + 40) * (p * p);
          spriteKey = "drop";
        } else if (t < 0.45) {
          spriteKey = t < 0.34 ? "smash1" : "smash2";
          if (!triggeredImpact) {
            triggeredImpact = true;
            if (stage.cardEl) {
              animateEl(
                stage.cardEl,
                [
                  { transform: "translateY(0) scale(1)" },
                  { transform: "translateY(16px) scale(1.03, 0.94)" },
                  { transform: "translateY(-6px) scale(0.99, 1.02)" },
                  { transform: "translateY(0) scale(1)" }
                ],
                { duration: 480 }
              );
            }
            if (stage.navEl) animateEl(stage.navEl, [{ transform: "translateX(0)" }, { transform: "translateX(-10px)" }, { transform: "translateX(0)" }], { duration: 360 });
            if (stage.expEl) animateEl(stage.expEl, [{ transform: "translateY(0)" }, { transform: "translateY(10px)" }, { transform: "translateY(0)" }], { duration: 380 });
            stage.mapBtns.slice(0, 14).forEach((b, i) => animateEl(b, [{ transform: "scale(1)" }, { transform: "scale(1.24)" }, { transform: "scale(1)" }], { duration: 320, delay: i * 28 }));
            spawnBurst(landX, landY, 16 + activeTier * 5, ["#4ADE80", "#16A34A", "#334155"], 300, 620);
          }
        } else if (t < 0.78) {
          spriteKey = "roar";
        } else {
          const p = (t - 0.78) / 0.22;
          hy = landY - p * p * 520;
          spriteKey = "drop";
        }

        // Shockwave ring + green fracture cracks
        if (t >= 0.24) {
          const sw = (t - 0.24) / 0.45;
          if (sw < 1) {
            ctx.save();
            ctx.strokeStyle = `rgba(74, 222, 128, ${1 - sw})`;
            ctx.lineWidth = 10 * (1 - sw);
            ctx.beginPath();
            ctx.ellipse(landX, landY, sw * (card.width * 0.7), sw * 88, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - (t - 0.24) / 0.72);
          ctx.strokeStyle = "#4ADE80";
          ctx.lineWidth = 3;
          [[-1, -18, 22], [-0.45, -10, 42], [0.45, 10, 38], [1, 20, 24]].forEach(([dir, ox, dy]) => {
            ctx.beginPath();
            ctx.moveTo(landX, landY);
            ctx.lineTo(landX + dir * 48 + ox, landY + dy * 0.45);
            ctx.lineTo(landX + dir * 105 + ox, landY + dy);
            ctx.stroke();
          });
          ctx.restore();
        }

        drawSpriteAnchored(ctx, loadSprite(SPRITE_PATHS.hulk[spriteKey]), landX, hy, s, 0.5, 1);
        drawParticles(dt);

        if (t > 0.28) {
          const bt = Math.min(1, (t - 0.28) / 0.14);
          drawComicText(ctx, headline, landX, card.top - 128, {
            size: isMobile ? 30 : 40,
            fill: "#86EFAC",
            fill2: "#16A34A",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(34, 197, 94, 0.75)"
          });
        }
      }

      /* 3. SPIDER-MAN WEB SWING (Real Arcade sprites) */
      else if (resolvedStyle === "spidey-swing") {
        const s = isMobile ? 1.0 : 1.3;
        const anchorX = stage.card.right - 20;
        const anchorY = Math.max(16, stage.card.top - 140);
        const swingP = easeInOutCubic(t);
        const angle = -Math.PI * 0.68 + swingP * Math.PI * 0.96;
        const radius = (isMobile ? 140 : 190);
        const ax = anchorX + Math.cos(angle) * radius;
        const ay = anchorY + Math.sin(angle) * radius;

        // Taut silk web line
        ctx.save();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 3;
        ctx.shadowColor = "rgba(255,255,255,0.85)";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        ctx.lineTo(ax, ay - 20);
        ctx.stroke();
        ctx.restore();

        let spriteKey = "swing";
        if (t > 0.44 && t < 0.72) spriteKey = "webshoot";
        else if (t >= 0.72) spriteKey = "land";

        if (t > 0.46 && !triggeredImpact) {
          triggeredImpact = true;
          if (stage.cardEl) {
            animateEl(stage.cardEl, [{ transform: "translateX(0) rotate(0deg)" }, { transform: "translateX(14px) rotate(1.4deg)" }, { transform: "translateX(0) rotate(0deg)" }], { duration: 420 });
          }
          spawnBurst(card.right - 12, card.top + 12, 10 + activeTier * 3, ["#FFFFFF", "#E2E8F0"], 180, 220);
        }

        drawSpriteAnchored(ctx, loadSprite(SPRITE_PATHS.spidey[spriteKey]), ax, ay, s, 0.5, 0.85);
        drawParticles(dt);

        if (t > 0.42) {
          const bt = Math.min(1, (t - 0.42) / 0.14);
          drawComicText(ctx, headline, card.cx, card.top - 52, {
            size: isMobile ? 28 : 36,
            fill: "#FCA5A5",
            fill2: "#EF4444",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(239, 68, 68, 0.65)"
          });
        }
      }

      /* 4. GOKU KAMEHAMEHA (Real 3DS sprites) */
      else if (resolvedStyle === "goku-beam") {
        const s = isMobile ? 1.0 : 1.28;
        const originX = Math.max(54, stage.nav.cx - 8);
        const originY = card.cy + 40;
        const charge = t < 0.34 ? t / 0.34 : 1;

        let spriteKey = "idle";
        if (t >= 0.12 && t < 0.36) spriteKey = "charge";
        else if (t >= 0.36) spriteKey = "fire";

        if (t >= 0.36 && !triggeredImpact) {
          triggeredImpact = true;
          if (stage.cardEl) {
            animateEl(stage.cardEl, [{ transform: "translateX(0)" }, { transform: "translateX(6px)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: 600 });
          }
          spawnBurst(card.right - 20, card.cy, 18 + activeTier * 5, ["#38BDF8", "#FFFFFF", "#60A5FA"], 240, 120);
        }

        if (t >= 0.36 && t < 0.88) {
          const beamProg = Math.min(1, (t - 0.36) / 0.16);
          const beamEnd = originX + (card.right + 80 - originX) * beamProg;
          const beamH = (24 + activeTier * 5) * (t > 0.72 ? (0.88 - t) / 0.16 : 1);
          ctx.save();
          ctx.shadowColor = "#38BDF8";
          ctx.shadowBlur = 24;
          ctx.fillStyle = "rgba(56, 189, 248, 0.68)";
          ctx.fillRect(originX + 24, card.cy - beamH, beamEnd - originX, beamH * 2);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(originX + 24, card.cy - beamH * 0.42, beamEnd - originX, beamH * 0.84);
          ctx.restore();
        }

        // Charge orb
        const orbR = (10 + charge * 18);
        const og = ctx.createRadialGradient(originX + 26, card.cy, 2, originX + 26, card.cy, orbR);
        og.addColorStop(0, "#FFFFFF");
        og.addColorStop(0.55, "#38BDF8");
        og.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(originX + 26, card.cy, orbR, 0, Math.PI * 2);
        ctx.fill();

        drawSpriteAnchored(ctx, loadSprite(SPRITE_PATHS.goku[spriteKey]), originX, originY, s, 0.5, 1);
        drawParticles(dt);

        if (t > 0.38) {
          const bt = Math.min(1, (t - 0.38) / 0.14);
          drawComicText(ctx, headline, card.cx, card.top - 52, {
            size: isMobile ? 28 : 38,
            fill: "#7DD3FC",
            fill2: "#0284C7",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(56, 189, 248, 0.8)"
          });
        }
      }

      if (elapsed < durationMs) {
        rafId = requestAnimationFrame(frame);
      } else {
        teardown();
      }
    }

    rafId = requestAnimationFrame(frame);
    timeoutId = setTimeout(teardown, durationMs + 280);

    return { cancel: teardown };
  }

  return {
    STYLE_GROUPS,
    ANIMATION_IDS,
    META_IDS,
    DEFAULT_STYLE,
    SPRITE_PATHS,
    isMilestoneStreak,
    getMilestoneTier,
    getMilestoneHeadline,
    normalizeStreakStyle,
    pickAnimationStyle,
    renderAnimation
  };
});
