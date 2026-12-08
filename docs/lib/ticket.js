import { parseMarket } from "./parse.js";
import { marketLabel, round, settle, settleVoid, validateOdds } from "./settle.js";
import { SettleError } from "./types.js";
/**
 * Settle an accumulator. Each leg contributes its own multiplier: win → odds, half-win → (1 + odds) / 2,
 * push or void → 1, half-loss → 0.5, loss → 0. The ticket pays the product.
 *
 * Ticket result: "loss" if any leg lost, "void" if every leg is void, "push" if every leg pushed or was void,
 * otherwise "half-loss" if any leg half-lost, "half-win" if any leg half-won, else "win".
 */
export function settleTicket(legs) {
    if (!Array.isArray(legs) || legs.length === 0)
        throw new SettleError("EMPTY_TICKET", "a ticket needs at least one leg");
    const settled = [];
    let multiplier = 1;
    let fullOdds = 1;
    legs.forEach((leg, i) => {
        const market = typeof leg.market === "string" ? parseMarket(leg.market) : leg.market;
        validateOdds(leg.odds);
        let s;
        if (leg.void) {
            s = settleVoid(market, typeof leg.void === "string" ? leg.void : "event void");
        }
        else {
            if (!leg.score)
                throw new SettleError("INVALID_SCORE", `leg ${i + 1} (${marketLabel(market)}) has no score and is not void`);
            s = settle(market, leg.score, leg.odds);
        }
        settled.push(s);
        multiplier *= s.payoutMultiplier;
        fullOdds *= leg.odds;
    });
    const results = settled.map((s) => s.result);
    const has = (r) => results.includes(r);
    const result = has("loss")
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
