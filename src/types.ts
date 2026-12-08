/** Final score of a match. `ht` is the half-time score; first-half markets and HT/FT need it. */
export interface Score {
  home: number;
  away: number;
  ht?: { home: number; away: number };
}

export type Period = "FT" | "1H";
export type Side = "home" | "away";
export type Outcome = "1" | "X" | "2";

export type Market =
  | { kind: "1x2"; pick: Outcome; period?: Period }
  | { kind: "dc"; pick: "1X" | "X2" | "12"; period?: Period }
  | { kind: "dnb"; pick: Side; period?: Period }
  | { kind: "ou"; line: number; pick: "over" | "under"; period?: Period; team?: Side }
  | { kind: "btts"; pick: "yes" | "no"; period?: Period }
  | { kind: "ah"; team: Side; line: number; period?: Period }
  | { kind: "cs"; home: number; away: number; period?: Period }
  | { kind: "htft"; ht: Outcome; ft: Outcome };

export type Result = "win" | "loss" | "push" | "half-win" | "half-loss" | "void";

export interface Settlement {
  result: Result;
  /** What one unit of stake returns: win at 1.9 → 1.9, push → 1, half-win → (1 + odds) / 2, half-loss → 0.5, loss → 0. */
  payoutMultiplier: number;
  explain: string;
}

export type ErrorCode = "INVALID_SCORE" | "MISSING_HT" | "UNKNOWN_MARKET" | "INVALID_LINE" | "INVALID_ODDS" | "PARSE" | "EMPTY_TICKET";

export class SettleError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.name = "SettleError";
    this.code = code;
  }
}
