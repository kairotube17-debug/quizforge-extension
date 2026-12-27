/* QuizForge Streak Milestone Animation Library — HD 2D Cel-Shaded Edition
 * 8 Distinct, High-Detail UI-Interactive Character & Action Scenes (+ Random + Off).
 * Smooth high-DPI anti-aliased Canvas + interruptible WAAPI DOM card reactions.
 * Zero external URLs, images, fonts, audio, or CDNs. 100% MV3 CSP-compliant.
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
      label: "Interactive Heroes & Action",
      options: [
        { id: "plumber-run", label: "Rooftop Plumber Run" },
        { id: "gamma-smash", label: "Gamma Giant Smash" },
        { id: "supersonic-flyby", label: "Supersonic Flyby" },
        { id: "ki-beam", label: "Energy Beam Blast" },
        { id: "storm-hammer", label: "Storm Hammer Strike" },
        { id: "web-swing", label: "Acrobat Web Swing" },
        { id: "ronin-slash", label: "Neon Blade Slash" }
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
    "plumber-run",
    "gamma-smash",
    "supersonic-flyby",
    "ki-beam",
    "storm-hammer",
    "web-swing",
    "ronin-slash",
    "minimal-focus"
  ];

  const META_IDS = ["random", "off"];
  const DEFAULT_STYLE = "plumber-run";

  // Safe migration map for legacy IDs from v11
  const LEGACY_MAP = {
    "coin-block": "plumber-run",
    "star-power": "supersonic-flyby",
    "heart-levelup": "plumber-run",
    "pixel-fireball": "ki-beam",
    "arcade-fireworks": "gamma-smash",
    "castle-flag": "plumber-run",
    "space-blaster": "supersonic-flyby",
    "combo-bar": "ki-beam",
    "flame-burst": "storm-hammer",
    "confetti-cannon": "web-swing",
    "focus-glow": "minimal-focus"
  };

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
      case "plumber-run":
        return `STREAK x${n}!`;
      case "gamma-smash":
        return `SMASH! ${n}x STREAK`;
      case "supersonic-flyby":
        return n >= 10 ? `MACH ${n}!` : `UNSTOPPABLE! • ${n}x`;
      case "ki-beam":
        return `KAME x${n}!`;
      case "storm-hammer":
        return `THUNDER x${n}!`;
      case "web-swing":
        return `THWIP! ${n}x`;
      case "ronin-slash":
        return `${n}x SLASH!`;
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

  /* ---------- Geometry & DOM Helpers ---------- */
  const INK = "#11131A";

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function easeOutCubic(t) {
    return 1 - Math.pow(1 - t, 3);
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
    const rot = opts.rot || -0.06;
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
      ctx.shadowBlur = 18;
    }

    // Thick hard comic drop shadow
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

  function drawGhostCard(ctx, card, alpha = 0.75) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
    ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(card.left, card.top, card.width, card.height, 16);
    else ctx.rect(card.left, card.top, card.width, card.height);
    ctx.fill();
    ctx.stroke();

    // Subtle fake lines inside ghost card for grounding
    ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
    ctx.fillRect(card.left + 26, card.top + 32, card.width * 0.62, 16);
    ctx.fillRect(card.left + 26, card.top + 62, card.width * 0.44, 12);
    ctx.restore();
  }

  /* ---------- Articulated Cel-Shaded Character Drawings ---------- */
  function drawPlumber(ctx, x, y, scale, pose) {
    // pose: { phase, jump, crouch, victory, facing }
    const s = scale;
    const facing = pose.facing || 1;
    const legSwing = pose.jump ? 0.55 : pose.victory ? 0.12 : Math.sin(pose.phase) * 0.85;
    const armSwing = pose.jump ? -1.4 : pose.victory ? -1.8 : -Math.sin(pose.phase) * 0.8;
    const squashX = pose.crouch ? 1.18 : pose.jump ? 0.92 : 1;
    const squashY = pose.crouch ? 0.8 : pose.jump ? 1.12 : 1;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facing * s * squashX, s * squashY);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Ground shadow
    if (!pose.jump) {
      ctx.fillStyle = "rgba(0,0,0,0.28)";
      ctx.beginPath();
      ctx.ellipse(0, 2, 18, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Back leg
    ctx.save();
    ctx.translate(-5, -18);
    ctx.rotate(-legSwing * 0.8);
    ctx.fillStyle = "#1D4ED8";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-6, 0, 12, 16, 5);
    else ctx.rect(-6, 0, 12, 16);
    ctx.fill();
    ctx.stroke();
    // Boot
    ctx.fillStyle = "#78350F";
    ctx.beginPath();
    ctx.ellipse(3, 18, 9, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Back arm
    ctx.save();
    ctx.translate(-8, -36);
    ctx.rotate(-armSwing * 0.8);
    ctx.fillStyle = "#B91C1C";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-5, 0, 10, 15, 5);
    else ctx.rect(-5, 0, 10, 15);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, 16, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Torso (red shirt + blue overalls)
    ctx.fillStyle = "#EF4444";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-12, -40, 24, 24, 9);
    else ctx.rect(-12, -40, 24, 24);
    ctx.fill();
    ctx.stroke();

    // Blue overalls body
    ctx.fillStyle = "#2563EB";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-12, -28, 24, 15, 6);
    else ctx.rect(-12, -28, 24, 15);
    ctx.fill();
    ctx.stroke();
    // Straps + gold buttons
    ctx.fillRect(-9, -38, 5, 12);
    ctx.fillRect(4, -38, 5, 12);
    ctx.fillStyle = "#FACC15";
    ctx.beginPath();
    ctx.arc(-6.5, -28, 2.8, 0, Math.PI * 2);
    ctx.arc(6.5, -28, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Front leg
    ctx.save();
    ctx.translate(6, -18);
    ctx.rotate(legSwing);
    ctx.fillStyle = "#2563EB";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-6, 0, 12, 16, 5);
    else ctx.rect(-6, 0, 12, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#92400E";
    ctx.beginPath();
    ctx.ellipse(4, 18, 9.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Head
    ctx.save();
    ctx.translate(0, -52);
    ctx.fillStyle = "#FDE68A";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Nose
    ctx.fillStyle = "#F5C27C";
    ctx.beginPath();
    ctx.ellipse(11, 2, 6, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eye
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.ellipse(5, -3, 3.8, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1E3A8A";
    ctx.beginPath();
    ctx.arc(6, -3, 2, 0, Math.PI * 2);
    ctx.fill();

    // Mustache
    ctx.fillStyle = "#451A03";
    ctx.beginPath();
    ctx.ellipse(7, 7, 9, 4, 0.1, 0, Math.PI * 2);
    ctx.fill();

    // Classic Red Cap with cel-shade + rim light
    ctx.fillStyle = "#EF4444";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -5, 14.5, Math.PI, 0, false);
    ctx.lineTo(18, -5);
    ctx.quadraticCurveTo(19, -1, 12, -1);
    ctx.lineTo(-14, -1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Cap highlight
    ctx.fillStyle = "#FCA5A5";
    ctx.beginPath();
    ctx.ellipse(-4, -12, 6, 2.5, -0.3, 0, Math.PI * 2);
    ctx.fill();

    // Cap emblem
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(4, -10, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Front arm
    ctx.save();
    ctx.translate(9, -36);
    ctx.rotate(armSwing);
    ctx.fillStyle = "#EF4444";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-5, 0, 10, 16, 5);
    else ctx.rect(-5, 0, 10, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, 17, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  function drawQuestionBlock3D(ctx, x, y, size, bounceOffset) {
    const hs = size / 2;
    ctx.save();
    ctx.translate(x, y + bounceOffset);
    ctx.lineJoin = "round";

    // Soft glow behind block
    ctx.shadowColor = "rgba(250, 204, 21, 0.55)";
    ctx.shadowBlur = 16;

    // 3D base body
    const grad = ctx.createLinearGradient(-hs, -hs, hs, hs);
    grad.addColorStop(0, "#FEF08A");
    grad.addColorStop(0.5, "#F59E0B");
    grad.addColorStop(1, "#B45309");
    ctx.fillStyle = grad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-hs, -hs, size, size, 8);
    else ctx.rect(-hs, -hs, size, size);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Corner rivets
    ctx.fillStyle = "#78350F";
    const rv = hs - 7;
    [[-rv, -rv], [rv, -rv], [-rv, rv], [rv, rv]].forEach(([rx, ry]) => {
      ctx.beginPath();
      ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
      ctx.fill();
    });

    // Rim highlight
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-hs + 6, -hs + 5);
    ctx.lineTo(hs - 6, -hs + 5);
    ctx.stroke();

    // Bold "?"
    ctx.font = `900 ${Math.round(size * 0.62)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = INK;
    ctx.fillText("?", 2, 3);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText("?", 0, 1);

    ctx.restore();
  }

  function drawShadedCoin(ctx, x, y, r, spin) {
    const sx = Math.max(0.18, Math.abs(Math.cos(spin)));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sx, 1);
    const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    grad.addColorStop(0, "#FEF9C3");
    grad.addColorStop(0.55, "#FACC15");
    grad.addColorStop(1, "#D97706");
    ctx.fillStyle = grad;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = "#FEF08A";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function drawGammaGiant(ctx, x, y, scale, pose) {
    // Massive cel-shaded green powerhouse smashing down
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    const crouch = pose.slam ? 0.84 : 1;
    ctx.scale(pose.slam ? 1.16 : 1, crouch);

    // Subtle green ambient rim glow
    ctx.shadowColor = "rgba(74, 222, 128, 0.55)";
    ctx.shadowBlur = 18;

    // Legs in torn purple shorts
    ctx.fillStyle = "#6B21A8";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-28, -28, 56, 22, 6);
    else ctx.rect(-28, -28, 56, 22);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Muscular green legs
    ctx.fillStyle = "#16A34A";
    ctx.beginPath();
    ctx.rect(-24, -10, 18, 16);
    ctx.rect(6, -10, 18, 16);
    ctx.fill();
    ctx.stroke();

    // Broad muscular torso
    const torsoGrad = ctx.createLinearGradient(-42, -88, 42, -20);
    torsoGrad.addColorStop(0, "#4ADE80");
    torsoGrad.addColorStop(0.55, "#22C55E");
    torsoGrad.addColorStop(1, "#15803D");
    ctx.fillStyle = torsoGrad;
    ctx.beginPath();
    ctx.moveTo(-30, -24);
    ctx.lineTo(-46, -68);
    ctx.quadraticCurveTo(0, -96, 46, -68);
    ctx.lineTo(30, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Huge slamming arms & fists
    const armY = pose.slam ? -6 : -44;
    [-46, 46].forEach((ax, idx) => {
      const dir = idx === 0 ? -1 : 1;
      ctx.fillStyle = "#22C55E";
      ctx.beginPath();
      ctx.ellipse(ax + dir * 4, armY - 26, 17, 26, dir * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Giant fist
      ctx.fillStyle = "#4ADE80";
      ctx.beginPath();
      ctx.arc(ax + dir * 2, armY + 2, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Head + fierce expression + dark hair
    ctx.fillStyle = "#22C55E";
    ctx.beginPath();
    ctx.arc(0, -92, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(0, -98, 17, Math.PI, 0, false);
    ctx.fill();
    // Glowing fierce eyes
    ctx.fillStyle = "#ECFCCB";
    ctx.fillRect(-10, -94, 7, 3.5);
    ctx.fillRect(3, -94, 7, 3.5);
    // Shout mouth
    ctx.fillStyle = "#14532D";
    ctx.fillRect(-9, -84, 18, 6);

    ctx.restore();
  }

  function drawSupersonicHero(ctx, x, y, scale, angle) {
    // Blue, yellow & black flying hero with visor/goggles
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";

    // Mach vapor cone behind hero
    const coneGrad = ctx.createLinearGradient(-130, 0, 20, 0);
    coneGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
    coneGrad.addColorStop(0.6, "rgba(56, 189, 248, 0.38)");
    coneGrad.addColorStop(1, "rgba(255, 255, 255, 0.85)");
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(26, 0);
    ctx.lineTo(-130, -48);
    ctx.lineTo(-105, 0);
    ctx.lineTo(-130, 48);
    ctx.closePath();
    ctx.fill();

    // Cape/scarf trail
    ctx.fillStyle = "#FACC15";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, -8);
    ctx.quadraticCurveTo(-52, -26, -78, -6);
    ctx.quadraticCurveTo(-50, 2, -6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dynamic body silhouette (black/blue suit)
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-28, -11, 44, 22, 10);
    else ctx.rect(-28, -11, 44, 22);
    ctx.fill();
    ctx.stroke();

    // Blue & yellow chest armor
    ctx.fillStyle = "#2563EB";
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-6, -12, 24, 24, 9);
    else ctx.rect(-6, -12, 24, 24);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FACC15";
    ctx.fillRect(0, -10, 6, 20);

    // Outstretched fist forward
    ctx.fillStyle = "#FACC15";
    ctx.beginPath();
    ctx.arc(38, -2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Head + blue helmet + bright cyan visor
    ctx.fillStyle = "#2563EB";
    ctx.beginPath();
    ctx.arc(20, -2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#38BDF8";
    ctx.beginPath();
    ctx.ellipse(25, -3, 8, 5, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.ellipse(27, -5, 3.5, 1.5, 0.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawMartialArtist(ctx, x, y, scale, chargeGlow) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";

    // Aura flare
    const aura = ctx.createRadialGradient(0, -32, 6, 0, -32, 54 + chargeGlow * 18);
    aura.addColorStop(0, "rgba(56, 189, 248, 0.55)");
    aura.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -32, 54 + chargeGlow * 18, 0, Math.PI * 2);
    ctx.fill();

    // Hovering gi silhouette
    ctx.fillStyle = "#0F172A";
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-18, -4);
    ctx.lineTo(-14, -46);
    ctx.lineTo(14, -46);
    ctx.lineTo(18, -4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Orange sash accent
    ctx.fillStyle = "#F97316";
    ctx.fillRect(-15, -24, 30, 6);

    // Spiky hair silhouette
    ctx.fillStyle = "#0B1120";
    ctx.beginPath();
    ctx.moveTo(-12, -52);
    ctx.lineTo(-24, -64);
    ctx.lineTo(-10, -64);
    ctx.lineTo(-14, -80);
    ctx.lineTo(0, -70);
    ctx.lineTo(8, -82);
    ctx.lineTo(12, -66);
    ctx.lineTo(24, -66);
    ctx.lineTo(12, -52);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.fillStyle = "#0F172A";
    ctx.beginPath();
    ctx.arc(0, -52, 11, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawStormHammer(ctx, x, y, scale, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";

    // Handle
    ctx.fillStyle = "#78350F";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-5, 0, 10, 44, 4);
    else ctx.rect(-5, 0, 10, 44);
    ctx.fill();
    ctx.stroke();

    // Metallic hammer head
    const grad = ctx.createLinearGradient(-28, -28, 28, 6);
    grad.addColorStop(0, "#E2E8F0");
    grad.addColorStop(0.5, "#64748B");
    grad.addColorStop(1, "#334155");
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(-28, -26, 56, 32, 6);
    else ctx.rect(-28, -26, 56, 32);
    ctx.fill();
    ctx.stroke();

    // Cyan glowing rune line
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-16, -10);
    ctx.lineTo(16, -10);
    ctx.stroke();

    ctx.restore();
  }

  function drawAcrobat(ctx, x, y, scale, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.lineJoin = "round";

    // Red & blue swinging body
    ctx.fillStyle = "#1D4ED8";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 22, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Red chest
    ctx.fillStyle = "#EF4444";
    ctx.beginPath();
    ctx.ellipse(2, -6, 11, 13, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Head mask
    ctx.fillStyle = "#EF4444";
    ctx.beginPath();
    ctx.arc(8, -22, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Expressive white eyes
    ctx.fillStyle = "#FFFFFF";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(4, -24);
    ctx.quadraticCurveTo(10, -30, 14, -22);
    ctx.quadraticCurveTo(9, -18, 4, -24);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawLightning(ctx, x1, y1, x2, y2, segments, spread, color = "#E0F2FE") {
    ctx.save();
    ctx.strokeStyle = "#38BDF8";
    ctx.lineWidth = 7;
    ctx.shadowColor = "#38BDF8";
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    for (let i = 1; i < segments; i++) {
      const t = i / segments;
      const px = x1 + (x2 - x1) * t + (Math.random() - 0.5) * spread;
      const py = y1 + (y2 - y1) * t + (Math.random() - 0.5) * spread;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.shadowBlur = 0;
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

    // Ensure high-DPI smooth anti-aliasing
    ctx.imageSmoothingEnabled = true;

    overlayEl = makeElement(
      `<div class="qf-sk-overlay qf-sk-style-${resolvedStyle} ${isLightTheme ? "is-light" : "is-dark"}" aria-hidden="true"></div>`
    );
    layer.appendChild(overlayEl);

    // Reduced motion fallback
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

    // Minimal focus pulse uses clean DOM border beam + toast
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

    // One-shot trigger flags
    let triggeredImpact = false;
    let triggeredSecondary = false;

    // Particle pool
    const particles = [];
    const spawnBurst = (cx, cy, count, colors, speed = 260, gravity = 580, isDust = false) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.35 + Math.random() * 0.75);
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v - (isDust ? 40 : 120),
          r: isDust ? 10 + Math.random() * 14 : 3.5 + Math.random() * 5,
          color: colors[i % colors.length],
          age: 0,
          life: isDust ? 0.55 + Math.random() * 0.4 : 0.45 + Math.random() * 0.45,
          gravity: isDust ? -30 : gravity,
          isDust
        });
      }
    };

    const coins = [];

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
        ctx.globalAlpha = p.isDust ? a * 0.55 : a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (p.isDust ? 1 + p.age * 1.4 : 1), 0, Math.PI * 2);
        ctx.fill();
        if (!p.isDust) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    const scale = wInit <= 640 ? 0.82 : 1.05;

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
      ctx.imageSmoothingEnabled = true;

      if (stage.isGhost) {
        drawGhostCard(ctx, card, t > 0.85 ? (1 - t) / 0.15 : 0.78);
      }

      /* 1. PLUMBER RUN */
      if (resolvedStyle === "plumber-run") {
        const blockX = card.cx;
        const blockY = card.top - 96 * scale;
        const runEnd = card.right + 90;
        const runStart = card.left - 80;

        let hx, hy, jump = false, crouch = false, victory = false;
        let blockBounce = 0;

        if (t < 0.34) {
          const p = t / 0.34;
          hx = runStart + (blockX - runStart) * easeInOutCubic(p);
          hy = card.top;
        } else if (t < 0.42) {
          hx = blockX;
          hy = card.top;
          crouch = true;
        } else if (t < 0.68) {
          const p = (t - 0.42) / 0.26;
          hx = blockX;
          hy = card.top - Math.sin(p * Math.PI) * (54 * scale);
          jump = true;
          if (p > 0.42 && !triggeredImpact) {
            triggeredImpact = true;
            if (stage.cardEl) {
              animateEl(
                stage.cardEl,
                [{ transform: "translateY(0)" }, { transform: "translateY(7px) scale(0.995, 1.005)" }, { transform: "translateY(0)" }],
                { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
              );
            }
            const coinCount = 2 + activeTier;
            for (let i = 0; i < coinCount; i++) {
              coins.push({
                x: blockX,
                y: blockY - 22,
                vx: (i - (coinCount - 1) / 2) * 85 + (Math.random() - 0.5) * 30,
                vy: -330 - Math.random() * 90,
                spin: Math.random() * Math.PI
              });
            }
            spawnBurst(blockX, blockY - 12, 12 + activeTier * 4, ["#FEF08A", "#FACC15", "#FFFFFF"], 220, 420);
          }
          if (p > 0.35 && p < 0.72) {
            blockBounce = -Math.sin(((p - 0.35) / 0.37) * Math.PI) * 18;
          }
        } else if (t < 0.8) {
          hx = blockX;
          hy = card.top;
          victory = true;
        } else {
          const p = (t - 0.8) / 0.2;
          hx = blockX + (runEnd - blockX) * p;
          hy = card.top;
        }

        drawQuestionBlock3D(ctx, blockX, blockY, 44 * scale, blockBounce);

        // Update coins physically bouncing off card.top
        for (const c of coins) {
          c.vy += 880 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.spin += 11 * dt;
          if (c.y > card.top - 10 && c.vy > 0 && c.x > card.left && c.x < card.right) {
            c.y = card.top - 10;
            c.vy *= -0.58;
          }
          drawShadedCoin(ctx, c.x, c.y, 11 * scale, c.spin);
        }

        drawPlumber(ctx, hx, hy, scale, { phase: elapsed * 0.024, jump, crouch, victory, facing: 1 });
        drawParticles(dt);

        if (t > 0.48) {
          const bt = Math.min(1, (t - 0.48) / 0.14);
          drawComicText(ctx, headline, blockX, blockY - 46 * scale, {
            size: Math.round(34 * scale),
            scale: easeOutBack(bt),
            alpha: t > 0.84 ? (1 - t) / 0.16 : 1,
            glow: "rgba(250, 204, 21, 0.7)"
          });
        }
      }

      /* 2. GAMMA SMASH */
      else if (resolvedStyle === "gamma-smash") {
        const landX = card.cx;
        const landY = card.top + 8;
        let gx = landX, gy = landY, slam = false;

        if (t < 0.24) {
          const p = t / 0.24;
          gy = -60 + (landY + 60) * (p * p);
          // Downward speed lines
          ctx.strokeStyle = "rgba(74, 222, 128, 0.65)";
          ctx.lineWidth = 4;
          for (let i = -3; i <= 3; i++) {
            const lx = landX + i * 24;
            ctx.beginPath();
            ctx.moveTo(lx, gy - 140);
            ctx.lineTo(lx, gy - 30);
            ctx.stroke();
          }
        } else {
          slam = true;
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
                { duration: 480, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
              );
            }
            if (stage.navEl) {
              animateEl(stage.navEl, [{ transform: "translateX(0)" }, { transform: "translateX(-10px)" }, { transform: "translateX(0)" }], { duration: 360 });
            }
            if (stage.expEl) {
              animateEl(stage.expEl, [{ transform: "translateY(0)" }, { transform: "translateY(10px)" }, { transform: "translateY(0)" }], { duration: 380 });
            }
            stage.mapBtns.slice(0, 14).forEach((b, i) => {
              animateEl(b, [{ transform: "scale(1)" }, { transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: 320, delay: i * 28 });
            });
            spawnBurst(landX, landY, 16 + activeTier * 6, ["#4ADE80", "#16A34A", "#334155"], 320, 680, false);
            spawnBurst(landX, landY, 10 + activeTier * 3, ["#E2E8F0", "#CBD5E1"], 160, -20, true);
          }

          // Impact flash frame
          if (t < 0.29) {
            ctx.fillStyle = `rgba(187, 247, 208, ${(0.29 - t) / 0.05 * 0.45})`;
            ctx.fillRect(0, 0, w, h);
          }

          // Shockwave ring
          const sw = (t - 0.24) / 0.45;
          if (sw < 1) {
            ctx.save();
            ctx.strokeStyle = `rgba(74, 222, 128, ${1 - sw})`;
            ctx.lineWidth = 10 * (1 - sw);
            ctx.beginPath();
            ctx.ellipse(landX, landY, sw * (card.width * 0.72), sw * 95, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // Glowing branching cracks along card.top
          ctx.save();
          ctx.globalAlpha = Math.max(0, 1 - (t - 0.24) / 0.72);
          ctx.strokeStyle = "#4ADE80";
          ctx.lineWidth = 3;
          ctx.shadowColor = "#22C55E";
          ctx.shadowBlur = 10;
          [[-1, -18, 22], [-0.45, -10, 42], [0.45, 10, 38], [1, 20, 24]].forEach(([dir, ox, dy]) => {
            ctx.beginPath();
            ctx.moveTo(landX, landY);
            ctx.lineTo(landX + dir * 48 + ox, landY + dy * 0.45);
            ctx.lineTo(landX + dir * 105 + ox, landY + dy);
            ctx.stroke();
          });
          ctx.restore();

          if (t > 0.74) {
            const lp = (t - 0.74) / 0.26;
            gy = landY - lp * lp * 520;
            slam = false;
          }
        }

        drawGammaGiant(ctx, gx, gy, scale, { slam });
        drawParticles(dt);

        if (t > 0.28) {
          const bt = Math.min(1, (t - 0.28) / 0.14);
          drawComicText(ctx, headline, landX, card.top - 108 * scale, {
            size: Math.round(40 * scale),
            fill: "#86EFAC",
            fill2: "#16A34A",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(34, 197, 94, 0.75)"
          });
        }
      }

      /* 3. SUPERSONIC FLYBY */
      else if (resolvedStyle === "supersonic-flyby") {
        const p = easeInOutCubic(t);
        const hx = -120 + (w + 260) * p;
        const hy = (h * 0.78) - (h * 0.56) * p;

        // Diagonal comic speed lines
        ctx.save();
        ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
        ctx.lineWidth = 3;
        for (let i = 0; i < 8; i++) {
          const ly = (i / 8) * h + 30;
          ctx.beginPath();
          ctx.moveTo(0, ly + 80);
          ctx.lineTo(w, ly - 160);
          ctx.stroke();
        }
        ctx.restore();

        // Trigger card whip at mid-screen pass
        if (t > 0.42 && !triggeredImpact) {
          triggeredImpact = true;
          if (stage.cardEl) {
            animateEl(
              stage.cardEl,
              [
                { transform: "rotate(0deg) translate(0, 0)" },
                { transform: "rotate(-2.2deg) translate(16px, -8px)" },
                { transform: "rotate(0.8deg) translate(-5px, 2px)" },
                { transform: "rotate(0deg) translate(0, 0)" }
              ],
              { duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
            );
          }
          stage.mapBtns.slice(0, 14).forEach((b, i) => {
            animateEl(b, [{ transform: "scale(1)" }, { transform: "scale(1.2)" }, { transform: "scale(1)" }], { duration: 300, delay: i * 25 });
          });
          spawnBurst(card.cx, card.cy, 16 + activeTier * 4, ["#38BDF8", "#FACC15", "#FFFFFF"], 280, 140);
        }

        drawSupersonicHero(ctx, hx, hy, scale * 1.15, -0.34);
        drawParticles(dt);

        if (t > 0.35) {
          const bt = Math.min(1, (t - 0.35) / 0.14);
          drawComicText(ctx, headline, card.cx, card.top - 48 * scale, {
            size: Math.round(38 * scale),
            fill: "#38BDF8",
            fill2: "#2563EB",
            skew: -0.22,
            scale: easeOutBack(bt),
            alpha: t > 0.84 ? (1 - t) / 0.16 : 1,
            glow: "rgba(56, 189, 248, 0.8)"
          });
        }
      }

      /* 4. KI BEAM BLAST */
      else if (resolvedStyle === "ki-beam") {
        const originX = Math.max(46, stage.nav.cx - 10);
        const originY = card.cy;
        const charge = t < 0.34 ? t / 0.34 : 1;

        if (t >= 0.34 && !triggeredImpact) {
          triggeredImpact = true;
          if (stage.cardEl) {
            animateEl(
              stage.cardEl,
              [
                { transform: "translateX(0)" },
                { transform: "translateX(6px)" },
                { transform: "translateX(-4px)" },
                { transform: "translateX(4px)" },
                { transform: "translateX(0)" }
              ],
              { duration: 600 }
            );
          }
          spawnBurst(card.right - 20, originY, 18 + activeTier * 5, ["#38BDF8", "#FFFFFF", "#60A5FA"], 240, 120);
        }

        if (t >= 0.34 && t < 0.88) {
          const beamProg = Math.min(1, (t - 0.34) / 0.16);
          const beamEnd = originX + (card.right + 80 - originX) * beamProg;
          const beamH = (26 + activeTier * 5) * (t > 0.72 ? (0.88 - t) / 0.16 : 1);

          // Outer glow
          ctx.save();
          ctx.shadowColor = "#38BDF8";
          ctx.shadowBlur = 24;
          ctx.fillStyle = "rgba(56, 189, 248, 0.65)";
          ctx.fillRect(originX + 18, originY - beamH, beamEnd - originX, beamH * 2);
          ctx.fillStyle = "#FFFFFF";
          ctx.fillRect(originX + 18, originY - beamH * 0.42, beamEnd - originX, beamH * 0.84);
          ctx.restore();
        }

        // Charge orb
        const orbR = (10 + charge * 18) * scale;
        const og = ctx.createRadialGradient(originX + 18, originY - 26, 2, originX + 18, originY - 26, orbR);
        og.addColorStop(0, "#FFFFFF");
        og.addColorStop(0.55, "#38BDF8");
        og.addColorStop(1, "rgba(56, 189, 248, 0)");
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(originX + 18, originY - 26, orbR, 0, Math.PI * 2);
        ctx.fill();

        drawMartialArtist(ctx, originX, originY + 26, scale, charge);
        drawParticles(dt);

        if (t > 0.38) {
          const bt = Math.min(1, (t - 0.38) / 0.14);
          drawComicText(ctx, headline, card.cx, card.top - 52 * scale, {
            size: Math.round(38 * scale),
            fill: "#7DD3FC",
            fill2: "#0284C7",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(56, 189, 248, 0.8)"
          });
        }
      }

      /* 5. STORM HAMMER STRIKE */
      else if (resolvedStyle === "storm-hammer") {
        const hitX = card.cx;
        const hitY = card.top;
        // Dark storm vignette at top
        ctx.fillStyle = `rgba(15, 23, 42, ${Math.min(0.45, Math.sin(t * Math.PI) * 0.5)})`;
        ctx.fillRect(0, 0, w, card.top + 20);

        let hy, rot;
        if (t < 0.28) {
          const p = t / 0.28;
          hy = -80 + (hitY + 70) * (p * p);
          rot = p * Math.PI * 4;
        } else {
          hy = hitY - 12;
          rot = 0.25;
          if (!triggeredImpact) {
            triggeredImpact = true;
            if (stage.cardEl) {
              animateEl(stage.cardEl, [{ transform: "translateY(0)" }, { transform: "translateY(12px)" }, { transform: "translateY(0)" }], { duration: 360 });
            }
            spawnBurst(hitX, hitY, 16 + activeTier * 4, ["#38BDF8", "#FFFFFF", "#FACC15"], 260, 420);
          }
          // Branching lightning down card edges & to nav/exp
          if (t < 0.72) {
            drawLightning(ctx, hitX, 0, hitX, hitY, 6, 36);
            drawLightning(ctx, hitX, hitY, card.left, card.top + 8, 5, 18);
            drawLightning(ctx, hitX, hitY, card.right, card.top + 8, 5, 18);
            if (stage.nav) drawLightning(ctx, card.left, card.cy, stage.nav.right, stage.nav.cy, 4, 16);
          }
        }

        drawStormHammer(ctx, hitX, hy, scale, rot);
        drawParticles(dt);

        if (t > 0.3) {
          const bt = Math.min(1, (t - 0.3) / 0.14);
          drawComicText(ctx, headline, hitX, card.top - 78 * scale, {
            size: Math.round(38 * scale),
            fill: "#E0F2FE",
            fill2: "#38BDF8",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(56, 189, 248, 0.85)"
          });
        }
      }

      /* 6. ACROBAT WEB SWING */
      else if (resolvedStyle === "web-swing") {
        const anchorX = stage.card.right - 20;
        const anchorY = Math.max(20, stage.card.top - 140);
        const swingP = easeInOutCubic(t);
        const angle = -Math.PI * 0.68 + swingP * Math.PI * 0.96;
        const radius = 190 * scale;
        const ax = anchorX + Math.cos(angle) * radius;
        const ay = anchorY + Math.sin(angle) * radius;

        // Taut glowing silk web line
        ctx.save();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 3;
        ctx.shadowColor = "rgba(255,255,255,0.8)";
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY);
        ctx.lineTo(ax, ay);
        ctx.stroke();
        ctx.restore();

        if (t > 0.48 && !triggeredImpact) {
          triggeredImpact = true;
          if (stage.cardEl) {
            animateEl(
              stage.cardEl,
              [
                { transform: "translateX(0) rotate(0deg)" },
                { transform: "translateX(14px) rotate(1.4deg)" },
                { transform: "translateX(0) rotate(0deg)" }
              ],
              { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
            );
          }
          spawnBurst(card.right - 12, card.top + 12, 10 + activeTier * 3, ["#FFFFFF", "#E2E8F0"], 180, 220);
        }

        drawAcrobat(ctx, ax, ay, scale, angle * 0.35);
        drawParticles(dt);

        if (t > 0.42) {
          const bt = Math.min(1, (t - 0.42) / 0.14);
          drawComicText(ctx, headline, card.cx, card.top - 48 * scale, {
            size: Math.round(36 * scale),
            fill: "#FCA5A5",
            fill2: "#EF4444",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(239, 68, 68, 0.65)"
          });
        }
      }

      /* 7. RONIN SLASH */
      else if (resolvedStyle === "ronin-slash") {
        if (t < 0.28) {
          const sp = t / 0.28;
          const x1 = card.left - 40;
          const y1 = card.bottom + 20;
          const x2 = x1 + (card.width + 110) * sp;
          const y2 = y1 - (card.height + 60) * sp;

          ctx.save();
          ctx.strokeStyle = "#F43F5E";
          ctx.lineWidth = 22 * (1 - sp * 0.3);
          ctx.lineCap = "round";
          ctx.shadowColor = "#FB7185";
          ctx.shadowBlur = 22;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();

          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 7;
          ctx.stroke();
          ctx.restore();
        } else if (!triggeredImpact) {
          triggeredImpact = true;
          if (stage.cardEl) {
            animateEl(
              stage.cardEl,
              [
                { transform: "translateX(0)" },
                { transform: "translateX(-10px) skewX(-2deg)" },
                { transform: "translateX(0) skewX(0deg)" }
              ],
              { duration: 360 }
            );
          }
          spawnBurst(card.cx, card.cy, 20 + activeTier * 5, ["#F43F5E", "#FDE047", "#FFFFFF"], 280, 120);
        }

        drawParticles(dt);

        if (t > 0.26) {
          const bt = Math.min(1, (t - 0.26) / 0.14);
          drawComicText(ctx, headline, card.cx, card.top - 52 * scale, {
            size: Math.round(42 * scale),
            fill: "#FDE047",
            fill2: "#E11D48",
            scale: easeOutBack(bt),
            alpha: t > 0.85 ? (1 - t) / 0.15 : 1,
            glow: "rgba(244, 63, 94, 0.75)"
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
    isMilestoneStreak,
    getMilestoneTier,
    getMilestoneHeadline,
    normalizeStreakStyle,
    pickAnimationStyle,
    renderAnimation
  };
});
