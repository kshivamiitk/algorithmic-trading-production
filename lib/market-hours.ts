const IST_TIME_ZONE = "Asia/Kolkata";

type MarketState = {
  open: boolean;
  date: string;
  time: string;
  reason: "OPEN" | "WEEKEND" | "HOLIDAY" | "BEFORE_OPEN" | "AFTER_CLOSE";
};

function istParts(now: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return {
    date: `${value("year")}-${value("month")}-${value("day")}`,
    weekday: value("weekday"),
    hour: Number(value("hour")),
    minute: Number(value("minute")),
    second: Number(value("second")),
  };
}

export function parseHolidayDates(value = "") {
  return new Set(value.split(",").map((date) => date.trim()).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)));
}

export function nseCashMarketState(now = new Date(), holidays = new Set<string>()): MarketState {
  const parts = istParts(now);
  const time = `${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}:${String(parts.second).padStart(2, "0")}`;
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return { open: false, date: parts.date, time, reason: "WEEKEND" };
  if (holidays.has(parts.date)) return { open: false, date: parts.date, time, reason: "HOLIDAY" };
  const minuteOfDay = parts.hour * 60 + parts.minute;
  if (minuteOfDay < 9 * 60 + 15) return { open: false, date: parts.date, time, reason: "BEFORE_OPEN" };
  if (minuteOfDay >= 15 * 60 + 30) return { open: false, date: parts.date, time, reason: "AFTER_CLOSE" };
  return { open: true, date: parts.date, time, reason: "OPEN" };
}

export function formatIstDateTime(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")} ${value("hour")}:${value("minute")}:${value("second")}`;
}
