export const SESSION_POLICY_REVISION = 'nyse-algorithmic-v1' as const;
const EXCHANGE_TIME_ZONE = 'America/New_York';

/**
 * One-off historical NYSE full-day closures outside recurring annual rules.
 * Regular close: 16:00 ET. Early close: 13:00 ET.
 */
const NYSE_SPECIAL_HOLIDAYS = new Set<string>([
  '2025-01-09', // National Day of Mourning (Jimmy Carter)
]);

const NYSE_HOLIDAYS_BY_YEAR = new Map<number, ReadonlySet<string>>();
const NYSE_EARLY_CLOSES_BY_YEAR = new Map<number, ReadonlySet<string>>();
const TRADING_DAYS_BY_YEAR = new Map<number, number>();

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatYmdUtc(dt: Date): string {
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function nthWeekdayOfMonthYmd(
  year: number,
  month: number,
  targetDow: number,
  nth: number,
): string {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (targetDow - firstDow + 7) % 7;
  const day = 1 + offset + (nth - 1) * 7;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function lastWeekdayOfMonthYmd(year: number, month: number, targetDow: number): string {
  const lastDate = new Date(Date.UTC(year, month, 0));
  const lastDow = lastDate.getUTCDay();
  const back = (lastDow - targetDow + 7) % 7;
  return `${year}-${pad2(month)}-${pad2(lastDate.getUTCDate() - back)}`;
}

/** Anonymous Gregorian Computus for Easter Sunday, returning YYYY-MM-DD for Easter Sunday. */
function computeEasterSundayYmd(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function addObservedFixedHoliday(
  holidays: Set<string>,
  year: number,
  month: number,
  day: number,
  observeSaturday: boolean,
): void {
  const dt = new Date(Date.UTC(year, month - 1, day));
  const dow = dt.getUTCDay();
  if (dow === 6) {
    if (observeSaturday) {
      holidays.add(formatYmdUtc(new Date(Date.UTC(year, month - 1, day - 1))));
    }
    return;
  }
  if (dow === 0) {
    holidays.add(formatYmdUtc(new Date(Date.UTC(year, month - 1, day + 1))));
    return;
  }
  holidays.add(`${year}-${pad2(month)}-${pad2(day)}`);
}

function getNyseHolidaysForYear(year: number): ReadonlySet<string> {
  const cached = NYSE_HOLIDAYS_BY_YEAR.get(year);
  if (cached) return cached;

  const holidays = new Set<string>();
  // NYSE Rule 7.2: New Year's Day falling on Saturday is not observed on Dec 31.
  addObservedFixedHoliday(holidays, year, 1, 1, false);
  // MLK Day (3rd Monday in January; observed by NYSE since 1998)
  if (year >= 1998) {
    holidays.add(nthWeekdayOfMonthYmd(year, 1, 1, 3));
  }
  // Presidents' Day / Washington's Birthday (3rd Monday in February)
  holidays.add(nthWeekdayOfMonthYmd(year, 2, 1, 3));
  // Good Friday (Easter Sunday minus 2 days)
  const easter = computeEasterSundayYmd(year);
  holidays.add(addDaysYmd(easter, -2));
  // Memorial Day (last Monday in May)
  holidays.add(lastWeekdayOfMonthYmd(year, 5, 1));
  // Juneteenth (June 19; observed by NYSE starting 2022)
  if (year >= 2022) {
    addObservedFixedHoliday(holidays, year, 6, 19, true);
  }
  // Independence Day (July 4)
  addObservedFixedHoliday(holidays, year, 7, 4, true);
  // Labor Day (1st Monday in September)
  holidays.add(nthWeekdayOfMonthYmd(year, 9, 1, 1));
  // Thanksgiving Day (4th Thursday in November)
  holidays.add(nthWeekdayOfMonthYmd(year, 11, 4, 4));
  // Christmas Day (December 25)
  addObservedFixedHoliday(holidays, year, 12, 25, true);

  for (const special of NYSE_SPECIAL_HOLIDAYS) {
    if (special.startsWith(`${year}-`)) {
      holidays.add(special);
    }
  }

  NYSE_HOLIDAYS_BY_YEAR.set(year, holidays);
  return holidays;
}

function getNyseEarlyClosesForYear(year: number): ReadonlySet<string> {
  const cached = NYSE_EARLY_CLOSES_BY_YEAR.get(year);
  if (cached) return cached;

  const earlyCloses = new Set<string>();
  // July 3 closes early at 13:00 ET when July 4 falls on Tue-Fri (dow 2..5)
  const jul4Dow = new Date(Date.UTC(year, 6, 4)).getUTCDay();
  if (jul4Dow >= 2 && jul4Dow <= 5) {
    earlyCloses.add(`${year}-07-03`);
  }
  // Friday after Thanksgiving always closes at 13:00 ET
  const thanksgiving = nthWeekdayOfMonthYmd(year, 11, 4, 4);
  earlyCloses.add(addDaysYmd(thanksgiving, 1));
  // Dec 24 closes early at 13:00 ET when Dec 25 falls on Tue-Fri (dow 2..5)
  const dec25Dow = new Date(Date.UTC(year, 11, 25)).getUTCDay();
  if (dec25Dow >= 2 && dec25Dow <= 5) {
    earlyCloses.add(`${year}-12-24`);
  }

  NYSE_EARLY_CLOSES_BY_YEAR.set(year, earlyCloses);
  return earlyCloses;
}

function getTradingDaysInYear(year: number): number {
  const cached = TRADING_DAYS_BY_YEAR.get(year);
  if (cached !== undefined) return cached;

  let count = 0;
  let cursor = `${year}-01-01`;
  const end = `${year}-12-31`;
  while (cursor <= end) {
    if (isUsTradingDay(cursor)) {
      count += 1;
    }
    cursor = addDaysYmd(cursor, 1);
  }
  TRADING_DAYS_BY_YEAR.set(year, count);
  return count;
}

function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD session date: "${ymd}"`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
  return formatYmdUtc(dt);
}

function getDayOfWeekUtc(ymd: string): number {
  const { year, month, day } = parseYmd(ymd);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function isUsTradingDay(ymd: string): boolean {
  const { year } = parseYmd(ymd);
  const dow = getDayOfWeekUtc(ymd);
  if (dow === 0 || dow === 6) return false;
  return !getNyseHolidaysForYear(year).has(ymd);
}

export function getSessionCloseMinutesEt(ymd: string): number {
  const { year } = parseYmd(ymd);
  return getNyseEarlyClosesForYear(year).has(ymd) ? 13 * 60 : 16 * 60;
}

export function getPreviousTradingDate(ymd: string): string {
  let cursor = addDaysYmd(ymd, -1);
  for (let i = 0; i < 14; i += 1) {
    if (isUsTradingDay(cursor)) {
      return cursor;
    }
    cursor = addDaysYmd(cursor, -1);
  }
  throw new Error(`Unable to find previous trading day before ${ymd}`);
}

export function getExchangeDateAndMinutesEt(instant: Date): { ymd: string; minutesEt: number } {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: EXCHANGE_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  const rawHour = Number(get('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get('minute'));
  return {
    ymd: `${year}-${month}-${day}`,
    minutesEt: hour * 60 + minute,
  };
}

/**
 * Returns the latest completed U.S. trading session date (YYYY-MM-DD).
 * During Tuesday open hours (before 16:00 ET), returns Monday — so Monday's close
 * is normal Available evidence rather than Stale.
 */
export function getLatestCompletedSessionDate(instant: Date): string {
  const { ymd, minutesEt } = getExchangeDateAndMinutesEt(instant);
  if (isUsTradingDay(ymd) && minutesEt >= getSessionCloseMinutesEt(ymd)) {
    return ymd;
  }
  return getPreviousTradingDate(ymd);
}

export function getExchangeDateForInstant(instant: Date): string {
  return getExchangeDateAndMinutesEt(instant).ymd;
}

export function getCompletedSessionsBetween(fromYmd: string, toYmd: string): string[] {
  if (fromYmd > toYmd) {
    return [];
  }
  const sessions: string[] = [];
  let cursor = fromYmd;
  let guard = 0;
  while (cursor <= toYmd && guard < 2000) {
    if (isUsTradingDay(cursor)) {
      sessions.push(cursor);
    }
    cursor = addDaysYmd(cursor, 1);
    guard += 1;
  }
  return sessions;
}

export function getNextTradingDate(ymd: string): string {
  let cursor = addDaysYmd(ymd, 1);
  for (let i = 0; i < 14; i += 1) {
    if (isUsTradingDay(cursor)) {
      return cursor;
    }
    cursor = addDaysYmd(cursor, 1);
  }
  return cursor;
}

/**
 * Counts U.S. trading sessions strictly after `fromYmd` up to `toYmd`.
 * Returns 0 when equal and a negative count when `fromYmd > toYmd`.
 */
export function countTradingSessionsBetween(fromYmd: string, toYmd: string): number {
  if (fromYmd === toYmd) return 0;
  if (fromYmd > toYmd) {
    return -countTradingSessionsBetween(toYmd, fromYmd);
  }
  const fromYear = parseYmd(fromYmd).year;
  const toYear = parseYmd(toYmd).year;
  let count = 0;

  if (fromYear === toYear) {
    let cursor = addDaysYmd(fromYmd, 1);
    while (cursor <= toYmd) {
      if (isUsTradingDay(cursor)) {
        count += 1;
      }
      cursor = addDaysYmd(cursor, 1);
    }
    return count;
  }

  let tailCursor = addDaysYmd(fromYmd, 1);
  const fromYearEnd = `${fromYear}-12-31`;
  while (tailCursor <= fromYearEnd) {
    if (isUsTradingDay(tailCursor)) {
      count += 1;
    }
    tailCursor = addDaysYmd(tailCursor, 1);
  }

  for (let year = fromYear + 1; year < toYear; year += 1) {
    count += getTradingDaysInYear(year);
  }

  let headCursor = `${toYear}-01-01`;
  while (headCursor <= toYmd) {
    if (isUsTradingDay(headCursor)) {
      count += 1;
    }
    headCursor = addDaysYmd(headCursor, 1);
  }

  return count;
}

export function calendarDaysBetween(fromYmd: string, toYmd: string): number {
  const from = parseYmd(fromYmd);
  const to = parseYmd(toYmd);
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function formatSessionDateShort(ymd: string): string {
  const { year, month, day } = parseYmd(ymd);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * Returns the exact UTC instant for US exchange regular/early close on YYYY-MM-DD in America/New_York.
 */
export function getSessionCloseInstant(ymd: string): Date {
  const { year, month, day } = parseYmd(ymd);
  const closeMinutes = getSessionCloseMinutesEt(ymd);
  const probe = new Date(Date.UTC(year, month - 1, day, 20, 0, 0));
  const etAt20Utc = getExchangeDateAndMinutesEt(probe);
  const deltaMinutes = closeMinutes - etAt20Utc.minutesEt;
  return new Date(probe.getTime() + deltaMinutes * 60_000);
}

/**
 * Resolves an execution economicTime ISO string from a UI date picker value:
 * uses clock.nowIso() when matching today's exchange date, or the exchange close
 * (clamped after minSameDayIso + 1s and never exceeding clock.now()) when backdated.
 */
export function resolveExecutionEconomicIso(
  executionDate: string,
  now: Date,
  minSameDayIso?: string | null,
): string {
  const todayYmd = getExchangeDateForInstant(now);
  if (executionDate === todayYmd) {
    return now.toISOString();
  }
  let targetMs = getSessionCloseInstant(executionDate).getTime();
  if (minSameDayIso) {
    const minMs = Date.parse(minSameDayIso);
    if (!Number.isNaN(minMs) && getExchangeDateForInstant(new Date(minMs)) === executionDate && targetMs <= minMs) {
      targetMs = minMs + 1000;
    }
  }
  if (targetMs > now.getTime()) {
    targetMs = now.getTime();
  }
  return new Date(targetMs).toISOString();
}

export const nyseSessionCalendar = {
  getExchangeDateForInstant,
  countTradingSessionsBetween,
  calendarDaysBetween,
  formatSessionDateShort,
  getCompletedSessionsBetween,
} as const;
