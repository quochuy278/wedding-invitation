import dayjs, { type Dayjs } from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezone);

const isoDateFormat: string = "YYYY-MM-DD";

export type DateTimeInputDefaults = { date: string; hour: string; minute: string };

export function dateFromTimestamp(timestamp: string | number): Date {
  return dayjs(timestamp).toDate();
}

export function timestampValue(timestamp: string): number {
  return Date.parse(timestamp);
}

function toDateTimeInputDefaults(zonedDate: Dayjs): DateTimeInputDefaults {
  const date: string = zonedDate.format("DD/MM/YYYY");
  const hour: string = zonedDate.format("HH");
  const minute: string = zonedDate.format("mm");
  return { date, hour, minute };
}

export function dateTimeInputDefaults(timestamp: string, timeZone: string): DateTimeInputDefaults {
  const zonedDate: Dayjs = dayjs(timestamp).tz(timeZone);
  return toDateTimeInputDefaults(zonedDate);
}

export function previousDayEndInputDefaults(
  timestamp: string,
  timeZone: string,
): DateTimeInputDefaults {
  const zonedDate: Dayjs = dayjs(timestamp).tz(timeZone);
  const previousDayEnd: Dayjs = zonedDate.subtract(1, "day").endOf("day");
  return toDateTimeInputDefaults(previousDayEnd);
}

export function formatDottedDate(timestamp: string, timeZone: string): string {
  const date: string = formatLocalDate(timestamp, timeZone);
  return date.replaceAll("/", ".");
}

export function now(): Dayjs {
  return dayjs();
}

export function localTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function formatLocalDateTime(timestamp: string, timeZone?: string): string {
  const date: Date = dateFromTimestamp(timestamp);
  return date.toLocaleString("vi-VN", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export function formatLocalTime(timestamp: string, timeZone?: string): string {
  const date: Date = dateFromTimestamp(timestamp);
  return date.toLocaleTimeString("vi-VN", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export function formatLocalWeekday(timestamp: string, timeZone?: string): string {
  const date: Date = dateFromTimestamp(timestamp);
  return date.toLocaleDateString("vi-VN", { timeZone, weekday: "long" });
}

export function formatLocalDate(timestamp: string, timeZone?: string): string {
  const date: Date = dayjs(timestamp).toDate();
  return date.toLocaleDateString("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function parseCalendarDate(value: string): Dayjs | undefined {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date: Dayjs = dayjs.utc(`${value}T00:00:00.000Z`);
  return date.format(isoDateFormat) === value ? date : undefined;
}

export function calendarFormatter(timeZone: string): Intl.DateTimeFormat | undefined {
  if (timeZone.length > 100 || !/^[A-Za-z]/.test(timeZone)) return undefined;
  try {
    return new Intl.DateTimeFormat("en", {
      timeZone,
      calendar: "gregory",
      era: "short",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
  } catch {
    return undefined;
  }
}

export function zonedDayStart(date: Dayjs, formatter: Intl.DateTimeFormat): Date {
  const targetDay: number = date.year() * 10000 + (date.month() + 1) * 100 + date.date();
  let before: number = date.subtract(1, "day").valueOf();
  let after: number = date.add(1, "day").valueOf();

  // Find the first instant of the local day, even when a clock change skips or repeats midnight.
  while (after - before > 1) {
    const instant: number = Math.floor((before + after) / 2);
    const parts = formatter.formatToParts(instant);
    const year: number = Number(parts.find((part) => part.type === "year")?.value);
    const month: number = Number(parts.find((part) => part.type === "month")?.value);
    const day: number = Number(parts.find((part) => part.type === "day")?.value);
    const isBeforeCommonEra: boolean = parts.some(
      (part) => part.type === "era" && part.value === "BC",
    );
    const calendarYear: number = isBeforeCommonEra ? 1 - year : year;
    const localDay: number = calendarYear * 10000 + month * 100 + day;
    if (localDay < targetDay) before = instant;
    else after = instant;
  }

  return new Date(after);
}
