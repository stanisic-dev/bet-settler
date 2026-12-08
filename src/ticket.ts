import { parseMarket } from "./parse.js";
import { marketLabel, round, settle, settleVoid, validateOdds } from "./settle.js";
import { SettleError, type Market, type Result, type Score, type Settlement } from "./types.js";

export interface Leg {
  /** A market object or its text form, e.g. "AH home -0.75". */
  market: Market | string;
  odds: number;
  /** Final score of this leg's match. Not needed when the leg is void. */
  score?: Score;
  /** The event was called off. `true` or a reason; the leg counts as odds 1.0. */
  void?: boolean | string;
}

export interface TicketSettlement extends Settlement {
  legs: Settlement[];
  /** Product of the legs' odds before settlement; what a full win would have paid. */
  fullOdds: number;
}

/**
 * Settle an accumulator. Each leg contributes its own multiplier: win → odds, half-win → (1 + odds) / 2,
 * push or void → 1, half-loss → 0.5, loss → 0. The ticket pays the product.
 *
 * Ticket result: "loss" if any leg lost, "void" if every leg is void, "push" if every leg pushed or was void,
 * otherwise "half-loss" if any leg half-lost, "half-win" if any leg half-won, else "win".
 */
export function settleTicket(legs: Leg[]): TicketSettlement {
  if (!Array.isArray(legs) || legs.length === 0) throw new SettleError("EMPTY_TICKET", "a ticket needs at least one leg");
  const settled: Settlement[] = [];
  let multiplier = 1;
  let fullOdds = 1;
  legs.forEach((leg, i) => {
    const market = typeof leg.market === "string" ? parseMarket(leg.market) : leg.market;
    validateOdds(leg.odds);
    let s: Settlement;
    if (leg.void) {
      s = settleVoid(market, typeof leg.void === "string" ? leg.void : "event void");
    } else {
      if (!leg.score) throw new SettleError("INVALID_SCORE", `leg ${i + 1} (${marketLabel(market)}) has no score and is not void`);
      s = settle(market, leg.score, leg.odds);
    }
    settled.push(s);
    multiplier *= s.payoutMultiplier;
    fullOdds *= leg.odds;
  });
  const results = settled.map((s) => s.result);
  const has = (r: Result) => results.includes(r);
  const result: Result = has("loss")
    ? "loss"
    : results.every((r) => r === "void")
      ? "void"
      : results.every((r) => r === "void" || r === "push")
        ? "push"
        : has("half-loss")
          ? "half-loss"
          : has("half-win")
            ? "half-win"
            : "win";
  const payoutMultiplier = round(multiplier);
  const parts = settled.map((s) => `${s.result} ×${s.payoutMultiplier}`).join(" · ");
  return {
    result,
    payoutMultiplier,
    fullOdds: round(fullOdds),
    legs: settled,
    explain: `${legs.length}-leg ticket: ${parts} → ${result}, pays ×${payoutMultiplier} of ×${round(fullOdds)}`,
  };
}
