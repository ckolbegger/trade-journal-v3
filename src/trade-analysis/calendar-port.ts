/**
 * Pure calendar port for TradeAnalysis (`specs/design/overview.md` line 117):
 * TradeAnalysis never imports from `market-data`, a clock, or storage.
 * Coordinators supply `nyseSessionCalendar` (or custom test adapters) across this boundary.
 */
export interface TradeAnalysisCalendar {
  readonly getExchangeDateForInstant: (instant: Date) => string;
  readonly countTradingSessionsBetween: (fromYmd: string, toYmd: string) => number;
  readonly calendarDaysBetween: (fromYmd: string, toYmd: string) => number;
  readonly formatSessionDateShort: (ymd: string) => string;
  readonly getCompletedSessionsBetween: (fromYmd: string, toYmd: string) => readonly string[];
}
