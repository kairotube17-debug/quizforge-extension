const test = require("node:test");
const assert = require("node:assert/strict");
const lib = require("../streak-animations.js");

test("isMilestoneStreak matches positive multiples of 5 only", () => {
  for (const n of [5, 10, 15, 20, 25, 30]) {
    assert.equal(lib.isMilestoneStreak(n), true, `expected ${n} to be a milestone`);
  }
  for (const n of [0, -5, 1, 4, 6, 9, 11, 14, 19, NaN, null, undefined, "5"]) {
    assert.equal(lib.isMilestoneStreak(n), false, `expected ${n} NOT to be a milestone`);
  }
});

test("getMilestoneTier escalates at 5, 10, 15, and 20+", () => {
  assert.equal(lib.getMilestoneTier(5), 1);
  assert.equal(lib.getMilestoneTier(10), 2);
  assert.equal(lib.getMilestoneTier(15), 3);
  assert.equal(lib.getMilestoneTier(20), 4);
  assert.equal(lib.getMilestoneTier(35), 4);
});

test("normalizeStreakStyle preserves 8 valid IDs, migrates legacy IDs, and falls back to DEFAULT_STYLE", () => {
  assert.equal(lib.ANIMATION_IDS.length, 8);
  assert.equal(lib.DEFAULT_STYLE, "plumber-run");
  for (const id of [...lib.ANIMATION_IDS, "random", "off"]) {
    assert.equal(lib.normalizeStreakStyle(id), id);
  }
  assert.equal(lib.normalizeStreakStyle("coin-block"), "plumber-run");
  assert.equal(lib.normalizeStreakStyle("pixel-fireball"), "ki-beam");
  assert.equal(lib.normalizeStreakStyle("flame-burst"), "storm-hammer");
  assert.equal(lib.normalizeStreakStyle("focus-glow"), "minimal-focus");
  assert.equal(lib.normalizeStreakStyle(undefined), lib.DEFAULT_STYLE);
  assert.equal(lib.normalizeStreakStyle(null), lib.DEFAULT_STYLE);
  assert.equal(lib.normalizeStreakStyle("bogus"), lib.DEFAULT_STYLE);
});

test("pickAnimationStyle handles off, concrete IDs, and non-repeating random", () => {
  assert.equal(lib.pickAnimationStyle("off", "plumber-run"), null);
  assert.equal(lib.pickAnimationStyle("gamma-smash", "gamma-smash"), "gamma-smash");

  let last = null;
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    const picked = lib.pickAnimationStyle("random", last);
    assert.ok(lib.ANIMATION_IDS.includes(picked), `invalid picked id: ${picked}`);
    assert.notEqual(picked, last, "random must not repeat immediately");
    seen.add(picked);
    last = picked;
  }
  assert.ok(seen.size > 1, "random should cover multiple animations");
});

test("getMilestoneHeadline includes the dynamic streak number", () => {
  for (const styleId of lib.ANIMATION_IDS) {
    const h = lib.getMilestoneHeadline(15, styleId);
    assert.ok(h.includes("15"), `expected headline for ${styleId} to include 15, got "${h}"`);
  }
});
