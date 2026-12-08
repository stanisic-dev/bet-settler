import { test } from "node:test";
import assert from "node:assert/strict";
import { parseMarket, parseScore, marketLabel, settle, settleTicket, splitLine, SettleError, type Market, type Result, type Score } from "../src/index.js";

// ── parser ─────────────────────────────────────────────────
const parses: [string, Market][] = [
  ["AH home -0.75", { kind: "ah", team: "home", line: -0.75 }],
  ["ah away +0.25", { kind: "ah", team: "away", line: 0.25 }],
  ["AH home -1.0", { kind: "ah", team: "home", line: -1 }],
  ["AH away 0", { kind: "ah", team: "away", line: 0 }],
  ["AH home -0.5/-1", { kind: "ah", team: "home", line: -0.75 }],
  ["AH away 0,+0.5", { kind: "ah", team: "away", line: 0.25 }],
  ["O/U 2.25 over", { kind: "ou", line: 2.25, pick: "over" }],
  ["OU 3 under", { kind: "ou", line: 3, pick: "under" }],
  ["O/U 2/2.5 over", { kind: "ou", line: 2.25, pick: "over" }],
  ["Over 2.5", { kind: "ou", line: 2.5, pick: "over" }],
  ["under 1.75", { kind: "ou", line: 1.75, pick: "under" }],
  ["O/U 2.5 o", { kind: "ou", line: 2.5, pick: "over" }],
  ["TT home O/U 1.5 over", { kind: "ou", line: 1.5, pick: "over", team: "home" }],
  ["TT away under 0.5", { kind: "ou", line: 0.5, pick: "under", team: "away" }],
  ["CS 2-1", { kind: "cs", home: 2, away: 1 }],
  ["cs 0:0", { kind: "cs", home: 0, away: 0 }],
  ["HTFT 1/X", { kind: "htft", ht: "1", ft: "X" }],
  ["HT/FT x/2", { kind: "htft", ht: "X", ft: "2" }],
  ["1X2 X", { kind: "1x2", pick: "X" }],
  ["1X2 home", { kind: "1x2", pick: "1" }],
  ["1X2 away", { kind: "1x2", pick: "2" }],
  ["FT 1X2 1", { kind: "1x2", pick: "1" }],
  ["DC 1X", { kind: "dc", pick: "1X" }],
  ["DC 2X", { kind: "dc", pick: "X2" }],
  ["DC 21", { kind: "dc", pick: "12" }],
  ["dc x1", { kind: "dc", pick: "1X" }],
  ["DNB away", { kind: "dnb", pick: "away" }],
  ["DNB h", { kind: "dnb", pick: "home" }],
  ["BTTS no", { kind: "btts", pick: "no" }],
  ["1H O/U 0.5 over", { kind: "ou", line: 0.5, pick: "over", period: "1H" }],
  ["1H AH home -0.25", { kind: "ah", team: "home", line: -0.25, period: "1H" }],
  ["1h BTTS yes", { kind: "btts", pick: "yes", period: "1H" }],
  ["  CS   1 - 1  ", { kind: "cs", home: 1, away: 1 }],
];
for (const [text, market] of parses) {
  test(`parseMarket("${text}")`, () => assert.deepEqual(parseMarket(text), market));
}

const unparsable = [
  "", "corners over 9.5", "AH home", "AH draw -0.5", "AH home -0.3", "AH home -0.5/-1.5", "AH home abc",
  "O/U 2.5", "O/U 2.5 sideways", "O/U -1 over", "Over", "CS 2", "HTFT 1", "HTFT 3/1", "1H HTFT 1/1",
  "DC 11", "BTTS perhaps", "1X2", "DNB", "TT home 1.5", "TT both over 1.5",
];
for (const text of unparsable) {
  test(`parseMarket rejects "${text}"`, () => {
    assert.throws(() => parseMarket(text), (e: unknown) => e instanceof SettleError && e.code === "PARSE");
  });
}
test("parseMarket rejects a non-string", () => {
  assert.throws(() => parseMarket(42 as unknown as string), (e: unknown) => e instanceof SettleError && e.code === "PARSE");
});

for (const [text, score] of [
  ["2-1", { home: 2, away: 1 }],
  ["0:0", { home: 0, away: 0 }],
  ["2-1 (1-0)", { home: 2, away: 1, ht: { home: 1, away: 0 } }],
  ["3-2 HT 1-1", { home: 3, away: 2, ht: { home: 1, away: 1 } }],
  [" 10 - 0 ", { home: 10, away: 0 }],
] as [string, Score][]) {
  test(`parseScore("${text}")`, () => assert.deepEqual(parseScore(text), score));
}
for (const text of ["", "2", "2-", "a-b", "2-1 (1)", "-1-0"]) {
  test(`parseScore rejects "${text}"`, () => assert.throws(() => parseScore(text), (e: unknown) => e instanceof SettleError && e.code === "PARSE"));
}

// ── tickets ────────────────────────────────────────────────
const s = (t: string) => parseScore(t);
const tickets: [string, Parameters<typeof settleTicket>[0], Result, number][] = [
  ["all win", [{ market: "1X2 1", odds: 2, score: s("1-0") }, { market: "Over 2.5", odds: 1.9, score: s("2-1") }], "win", 3.8],
  ["one loss kills it", [{ market: "1X2 1", odds: 2, score: s("1-0") }, { market: "Over 2.5", odds: 1.9, score: s("1-0") }], "loss", 0],
  ["void leg counts as 1.0", [{ market: "1X2 1", odds: 2, score: s("1-0") }, { market: "BTTS yes", odds: 1.8, void: true }], "win", 2],
  ["void with a reason", [{ market: "1X2 1", odds: 2, score: s("1-0") }, { market: "BTTS yes", odds: 1.8, void: "postponed" }], "win", 2],
  ["all legs void", [{ market: "1X2 1", odds: 2, void: true }, { market: "BTTS yes", odds: 1.8, void: true }], "void", 1],
  ["push and void", [{ market: "DNB home", odds: 1.5, score: s("1-1") }, { market: "BTTS yes", odds: 1.8, void: true }], "push", 1],
  ["half-win leg is (1+odds)/2", [{ market: "AH home -0.75", odds: 1.9, score: s("2-1") }, { market: "1X2 2", odds: 3, score: s("0-1") }], "half-win", 4.35],
  ["half-loss leg is 0.5", [{ market: "AH home -0.25", odds: 1.9, score: s("1-1") }, { market: "1X2 2", odds: 3, score: s("0-1") }], "half-loss", 1.5],
  ["half-loss beats half-win in the label", [{ market: "AH home -0.25", odds: 1.9, score: s("1-1") }, { market: "O/U 2.75 over", odds: 2, score: s("2-1") }], "half-loss", 0.75],
  ["push leg drops out", [{ market: "O/U 2 over", odds: 1.9, score: s("1-1") }, { market: "CS 1-0", odds: 7, score: s("1-0") }], "win", 7],
  ["single leg", [{ market: { kind: "cs", home: 2, away: 2 }, odds: 11, score: s("2-2") }], "win", 11],
  ["four legs mixed", [
    { market: "AH away +0.25", odds: 1.95, score: s("1-1") },
    { market: "O/U 2.25 over", odds: 1.9, score: s("2-1") },
    { market: "DNB home", odds: 1.4, void: "abandoned" },
    { market: "HTFT X/1", odds: 4.5, score: s("2-1 (0-0)") },
  ], "half-win", 12.61125],
];
for (const [name, legs, result, mult] of tickets) {
  test(`ticket: ${name}`, () => {
    const t = settleTicket(legs);
    assert.equal(t.result, result, t.explain);
    assert.equal(t.payoutMultiplier, mult);
    assert.equal(t.legs.length, legs.length);
    assert.match(t.explain, new RegExp(`^${legs.length}-leg ticket: .* → ${result}, pays ×`));
  });
}
test("ticket: fullOdds is the product of all odds", () => {
  assert.equal(settleTicket([{ market: "1X2 1", odds: 2, score: s("0-1") }, { market: "Over 2.5", odds: 1.5, void: true }]).fullOdds, 3);
});
test("ticket: errors", () => {
  assert.throws(() => settleTicket([]), (e: unknown) => e instanceof SettleError && e.code === "EMPTY_TICKET");
  assert.throws(() => settleTicket(null as unknown as []), (e: unknown) => e instanceof SettleError && e.code === "EMPTY_TICKET");
  assert.throws(() => settleTicket([{ market: "1X2 1", odds: 2 }]), (e: unknown) => e instanceof SettleError && e.code === "INVALID_SCORE");
  assert.throws(() => settleTicket([{ market: "1X2 1", odds: 0.5, void: true }]), (e: unknown) => e instanceof SettleError && e.code === "INVALID_ODDS");
  assert.throws(() => settleTicket([{ market: "nonsense", odds: 2, score: s("1-0") }]), (e: unknown) => e instanceof SettleError && e.code === "PARSE");
});

// ── properties over every score 0..6 and every quarter line ──
const scores: Score[] = [];
for (let h = 0; h <= 6; h++) for (let a = 0; a <= 6; a++) scores.push({ home: h, away: a, ht: { home: Math.floor(h / 2), away: Math.floor(a / 2) } });
const lines = Array.from({ length: 33 }, (_, i) => (i - 16) / 4); // -4 … +4 in quarters
const goalLines = lines.filter((l) => l >= 0);
const OPPOSITE: Record<Result, Result> = { win: "loss", loss: "win", "half-win": "half-loss", "half-loss": "half-win", push: "push", void: "void" };

/** Independent oracle: average the two halves' payouts directly. */
function oracle(value: number, line: number, odds: number): number {
  const parts = Number.isInteger(line * 2) ? [line] : [line - 0.25, line + 0.25];
  const pay = (x: number) => (x > 0 ? odds : x < 0 ? 0 : 1);
  return parts.reduce((acc, p) => acc + pay(value + p), 0) / parts.length;
}

test("property: over X and under X on a whole line both push at exactly X", () => {
  for (const sc of scores) {
    const total = sc.home + sc.away;
    const o = settle({ kind: "ou", line: total, pick: "over" }, sc, 1.9);
    const u = settle({ kind: "ou", line: total, pick: "under" }, sc, 1.9);
    assert.equal(o.result, "push");
    assert.equal(u.result, "push");
  }
});
test("property: over and under on the same line are opposite sides", () => {
  for (const sc of scores) for (const line of goalLines) {
    const o = settle({ kind: "ou", line, pick: "over" }, sc, 2).result;
    const u = settle({ kind: "ou", line, pick: "under" }, sc, 2).result;
    assert.equal(u, OPPOSITE[o], `${line} on ${sc.home}-${sc.away}`);
  }
});
test("property: AH home h on a score equals AH away h on the mirrored score", () => {
  for (const sc of scores) for (const line of lines) {
    const mirrored = { home: sc.away, away: sc.home };
    assert.deepEqual(
      settle({ kind: "ah", team: "home", line }, sc, 1.9).result,
      settle({ kind: "ah", team: "away", line }, mirrored, 1.9).result,
    );
  }
});
test("property: AH home -h and AH away +h are opposite sides of one line", () => {
  for (const sc of scores) for (const line of lines) {
    const home = settle({ kind: "ah", team: "home", line }, sc, 2).result;
    const away = settle({ kind: "ah", team: "away", line: line === 0 ? 0 : -line }, sc, 2).result;
    assert.equal(away, OPPOSITE[home]);
  }
});
test("property: AH multipliers match an independent oracle on every quarter line", () => {
  for (const sc of scores) for (const line of lines) for (const odds of [1.5, 1.9, 2.37]) {
    const got = settle({ kind: "ah", team: "home", line }, sc, odds).payoutMultiplier;
    assert.ok(Math.abs(got - oracle(sc.home - sc.away, line, odds)) < 1e-9, `${line} ${sc.home}-${sc.away} ${odds}`);
  }
});
test("property: O/U multipliers match an independent oracle on every quarter line", () => {
  for (const sc of scores) for (const line of goalLines) for (const odds of [1.5, 1.9]) {
    const t = sc.home + sc.away;
    assert.ok(Math.abs(settle({ kind: "ou", line, pick: "over" }, sc, odds).payoutMultiplier - oracle(t, -line, odds)) < 1e-9);
    assert.ok(Math.abs(settle({ kind: "ou", line, pick: "under" }, sc, odds).payoutMultiplier - oracle(-t, line, odds)) < 1e-9);
  }
});
test("property: AH 0 is draw-no-bet and AH -0.5 is the 1X2 home win", () => {
  for (const sc of scores) {
    assert.equal(settle({ kind: "ah", team: "home", line: 0 }, sc, 2).result, settle({ kind: "dnb", pick: "home" }, sc, 2).result);
    assert.equal(settle({ kind: "ah", team: "home", line: -0.5 }, sc, 2).result, settle({ kind: "1x2", pick: "1" }, sc, 2).result);
    assert.equal(settle({ kind: "ah", team: "away", line: 0.5 }, sc, 2).result, settle({ kind: "dc", pick: "X2" }, sc, 2).result);
  }
});
test("property: exactly one 1X2 pick and exactly one HT/FT pick win", () => {
  for (const sc of scores) {
    assert.equal((["1", "X", "2"] as const).filter((p) => settle({ kind: "1x2", pick: p }, sc, 2).result === "win").length, 1);
    let wins = 0;
    for (const a of ["1", "X", "2"] as const) for (const b of ["1", "X", "2"] as const) if (settle({ kind: "htft", ht: a, ft: b }, sc, 2).result === "win") wins++;
    assert.equal(wins, 1);
  }
});
test("property: team totals add up to the match total", () => {
  for (const sc of scores) {
    const h = settle({ kind: "ou", line: sc.home, pick: "over", team: "home" }, sc, 2).result;
    const a = settle({ kind: "ou", line: sc.away, pick: "under", team: "away" }, sc, 2).result;
    assert.equal(h, "push");
    assert.equal(a, "push");
  }
});
test("property: a quarter line never both wins and loses", () => {
  for (const line of lines) {
    const parts = splitLine(line);
    if (parts.length === 2) assert.equal((parts[1] as number) - (parts[0] as number), 0.5);
  }
});
test("property: parseMarket(marketLabel(m)) round-trips", () => {
  const markets: Market[] = [
    ...lines.map((line): Market => ({ kind: "ah", team: "home", line })),
    ...lines.map((line): Market => ({ kind: "ah", team: "away", line, period: "1H" })),
    ...goalLines.map((line): Market => ({ kind: "ou", line, pick: "over" })),
    ...goalLines.map((line): Market => ({ kind: "ou", line, pick: "under", team: "away" })),
    { kind: "1x2", pick: "X", period: "1H" }, { kind: "dc", pick: "X2" }, { kind: "dnb", pick: "home" },
    { kind: "btts", pick: "no" }, { kind: "cs", home: 4, away: 2 }, { kind: "htft", ht: "2", ft: "1" },
  ];
  for (const m of markets) assert.deepEqual(parseMarket(marketLabel(m)), m, marketLabel(m));
});
