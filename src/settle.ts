import { SettleError, type Market, type Outcome, type Period, type Result, type Score, type Settlement, type Side } from "./types.js";

type Single = "win" | "loss" | "push";
const VERB: Record<Single, string> = { win: "wins", loss: "loses", push: "pushes" };

const OUTCOME_NAME: Record<Outcome, string> = { "1": "home win", X: "draw", "2": "away win" };

function isGoals(n: unknown): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0;
}

/** Throws SettleError("INVALID_SCORE") unless goals are non-negative integers and the half-time score fits inside the final one. */
export function validateScore(score: Score): void {
  if (!score || typeof score !== "object") throw new SettleError("INVALID_SCORE", "score must be an object { home, away, ht? }");
  if (!isGoals(score.home) || !isGoals(score.away)) {
    throw new SettleError("INVALID_SCORE", `goals must be non-negative integers, got ${String(score.home)}-${String(score.away)}`);
  }
  if (score.ht !== undefined) {
    const ht = score.ht;
    if (!ht || !isGoals(ht.home) || !isGoals(ht.away)) {
      throw new SettleError("INVALID_SCORE", "half-time goals must be non-negative integers");
    }
    if (ht.home > score.home || ht.away > score.away) {
      throw new SettleError("INVALID_SCORE", `half-time ${ht.home}-${ht.away} is more than the final ${score.home}-${score.away}`);
    }
  }
}

/** Throws SettleError("INVALID_ODDS") unless odds are a finite decimal price of at least 1. */
export function validateOdds(odds: number): void {
  if (typeof odds !== "number" || !Number.isFinite(odds) || odds < 1) {
    throw new SettleError("INVALID_ODDS", `odds must be decimal odds ≥ 1, got ${String(odds)}`);
  }
}

function checkLine(line: unknown, allowNegative: boolean): number {
  if (typeof line !== "number" || !Number.isFinite(line)) throw new SettleError("INVALID_LINE", `line must be a number, got ${String(line)}`);
  if (!Number.isInteger(line * 4)) throw new SettleError("INVALID_LINE", `line ${line} is not a multiple of 0.25`);
  if (!allowNegative && line < 0) throw new SettleError("INVALID_LINE", `a goal line cannot be negative, got ${line}`);
  return line;
}

/** A quarter line is two half bets on the neighbouring lines: 2.25 = 2 and 2.5, -0.75 = -0.5 and -1. */
export function splitLine(line: number): number[] {
  return Number.isInteger(line * 2) ? [line] : [line - 0.25, line + 0.25];
}

function sign(x: number): Single {
  return x > 0 ? "win" : x < 0 ? "loss" : "push";
}

function combine(parts: Single[]): Result {
  const [a, b] = parts as [Single, Single?];
  if (b === undefined || a === b) return a;
  // The two halves are half a goal apart, so with whole-goal scores one of them is always the push.
  return a === "win" || b === "win" ? "half-win" : "half-loss";
}

/** Stake multiplier for a result at the given decimal odds. */
export function multiplierFor(result: Result, odds: number): number {
  switch (result) {
    case "win": return odds;
    case "half-win": return round((1 + odds) / 2);
    case "push":
    case "void": return 1;
    case "half-loss": return 0.5;
    case "loss": return 0;
  }
}

export function round(x: number): number {
  return Math.round(x * 1e10) / 1e10;
}

function periodScore(score: Score, period: Period | undefined): { home: number; away: number } {
  if (period === "1H") {
    if (!score.ht) throw new SettleError("MISSING_HT", "first-half markets need the half-time score");
    return score.ht;
  }
  if (period !== undefined && period !== "FT") throw new SettleError("UNKNOWN_MARKET", `unknown period ${String(period)}`);
  return score;
}

function outcomeOf(s: { home: number; away: number }): Outcome {
  return s.home > s.away ? "1" : s.home < s.away ? "2" : "X";
}

export function fmtLine(line: number, signed: boolean): string {
  const s = String(line);
  return signed && line > 0 ? `+${s}` : s;
}

function fmtSigned(x: number): string {
  return x > 0 ? `+${x}` : String(x);
}

/** Canonical text form of a market; `parseMarket(marketLabel(m))` gives `m` back. */
export function marketLabel(m: Market): string {
  const p = "period" in m && m.period === "1H" ? "1H " : "";
  switch (m.kind) {
    case "1x2": return `${p}1X2 ${m.pick}`;
    case "dc": return `${p}DC ${m.pick}`;
    case "dnb": return `${p}DNB ${m.pick}`;
    case "ou": return `${p}${m.team ? `TT ${m.team} ` : ""}O/U ${fmtLine(m.line, false)} ${m.pick}`;
    case "btts": return `${p}BTTS ${m.pick}`;
    case "ah": return `${p}AH ${m.team} ${fmtLine(m.line, true)}`;
    case "cs": return `${p}CS ${m.home}-${m.away}`;
    case "htft": return `HTFT ${m.ht}/${m.ft}`;
  }
}

function settleLine(values: (part: number) => number, line: number, describe: (part: number, v: number) => string): { result: Result; why: string } {
  const parts = splitLine(line);
  const singles = parts.map((part) => sign(values(part)));
  const result = combine(singles);
  if (parts.length === 1) return { result, why: describe(line, values(line)) };
  const why = parts.map((part, i) => `${describe(part, values(part))} → ${VERB[singles[i] as Single]}`).join("; ");
  return { result, why: `split stake — ${why}` };
}

/**
 * Settle one bet from the final score.
 * `odds` are decimal odds; the returned `payoutMultiplier` is what one unit of stake returns.
 */
export function settle(market: Market, score: Score, odds: number): Settlement {
  validateScore(score);
  validateOdds(odds);
  if (!market || typeof market !== "object") throw new SettleError("UNKNOWN_MARKET", "market must be an object");
  const { result, why } = decide(market, score);
  const label = marketLabel(market);
  const ht = score.ht ? ` (HT ${score.ht.home}-${score.ht.away})` : "";
  return {
    result,
    payoutMultiplier: multiplierFor(result, odds),
    explain: `${label} @ ${odds} on ${score.home}-${score.away}${ht}: ${why} → ${result}`,
  };
}

/** A leg that was called off (postponed, abandoned) settles void at odds 1.0. */
export function settleVoid(market: Market, reason = "event void"): Settlement {
  return { result: "void", payoutMultiplier: 1, explain: `${marketLabel(market)}: ${reason} → void` };
}

function decide(m: Market, score: Score): { result: Result; why: string } {
  switch (m.kind) {
    case "1x2": {
      const s = periodScore(score, m.period);
      const o = outcomeOf(s);
      if (!(m.pick in OUTCOME_NAME)) throw new SettleError("UNKNOWN_MARKET", `1X2 pick must be 1, X or 2, got ${String(m.pick)}`);
      return { result: o === m.pick ? "win" : "loss", why: `${s.home}-${s.away} is a ${OUTCOME_NAME[o]}` };
    }
    case "dc": {
      const s = periodScore(score, m.period);
      if (m.pick !== "1X" && m.pick !== "X2" && m.pick !== "12") throw new SettleError("UNKNOWN_MARKET", `double chance pick must be 1X, X2 or 12, got ${String(m.pick)}`);
      const o = outcomeOf(s);
      return { result: m.pick.includes(o) ? "win" : "loss", why: `${s.home}-${s.away} is a ${OUTCOME_NAME[o]}, ${m.pick} covers ${m.pick.split("").map((c) => OUTCOME_NAME[c as Outcome]).join(" or ")}` };
    }
    case "dnb": {
      const s = periodScore(score, m.period);
      checkSide(m.pick);
      const margin = m.pick === "home" ? s.home - s.away : s.away - s.home;
      return { result: sign(margin), why: margin === 0 ? "draw, stake returned" : `${m.pick} margin ${fmtSigned(margin)}` };
    }
    case "ou": {
      const s = periodScore(score, m.period);
      const line = checkLine(m.line, false);
      if (m.pick !== "over" && m.pick !== "under") throw new SettleError("UNKNOWN_MARKET", `O/U pick must be over or under, got ${String(m.pick)}`);
      if (m.team !== undefined) checkSide(m.team);
      const goals = m.team === "home" ? s.home : m.team === "away" ? s.away : s.home + s.away;
      const what = m.team ? `${m.team} scored ${goals}` : `${goals} goals`;
      const v = (part: number) => (m.pick === "over" ? goals - part : part - goals);
      return settleLine(v, line, (part, x) => (x === 0 ? `${what}, exactly on ${fmtLine(part, false)}` : `${what} vs ${fmtLine(part, false)}`));
    }
    case "btts": {
      const s = periodScore(score, m.period);
      if (m.pick !== "yes" && m.pick !== "no") throw new SettleError("UNKNOWN_MARKET", `BTTS pick must be yes or no, got ${String(m.pick)}`);
      const both = s.home > 0 && s.away > 0;
      return { result: both === (m.pick === "yes") ? "win" : "loss", why: both ? "both teams scored" : "not both teams scored" };
    }
    case "ah": {
      const s = periodScore(score, m.period);
      checkSide(m.team);
      const line = checkLine(m.line, true);
      const margin = m.team === "home" ? s.home - s.away : s.away - s.home;
      return settleLine((part) => margin + part, line, (part, x) => (part === 0 ? `${m.team} margin ${fmtSigned(margin)}, no handicap` : `${m.team} margin ${fmtSigned(margin)} ${part < 0 ? "-" : "+"} ${Math.abs(part)} = ${fmtSigned(x)}`));
    }
    case "cs": {
      const s = periodScore(score, m.period);
      if (!isGoals(m.home) || !isGoals(m.away)) throw new SettleError("UNKNOWN_MARKET", "correct score needs non-negative integer goals");
      const hit = s.home === m.home && s.away === m.away;
      return { result: hit ? "win" : "loss", why: hit ? "exact score" : `score was ${s.home}-${s.away}` };
    }
    case "htft": {
      if (!score.ht) throw new SettleError("MISSING_HT", "HT/FT needs the half-time score");
      if (!(m.ht in OUTCOME_NAME) || !(m.ft in OUTCOME_NAME)) throw new SettleError("UNKNOWN_MARKET", "HT/FT picks must be 1, X or 2");
      const a = outcomeOf(score.ht);
      const b = outcomeOf(score);
      return { result: a === m.ht && b === m.ft ? "win" : "loss", why: `went ${a}/${b}` };
    }
    default:
      throw new SettleError("UNKNOWN_MARKET", `unknown market kind ${String((m as { kind?: unknown }).kind)}`);
  }
}

function checkSide(side: unknown): asserts side is Side {
  if (side !== "home" && side !== "away") throw new SettleError("UNKNOWN_MARKET", `team must be home or away, got ${String(side)}`);
}
