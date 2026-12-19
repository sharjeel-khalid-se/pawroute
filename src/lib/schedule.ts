const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

export interface ExistingBookingBlock {
  scheduled_date: string;
  start_time: string;
  duration_minutes: number;
}

export interface BusyInterval {
  startMs: number;
  endMs: number;
}

export interface AvailableSlot {
  date: string;
  dateLabel: string;
  dayName: string;
  startTime: string;
  endTime: string;
  label: string;
  endLabel: string;
  durationMinutes: number;
  spotsLeft: number;
}

export function resolveTimeZone(tz: string | null | undefined): string {
  const candidate = tz?.trim() || "America/New_York";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: candidate });
    return candidate;
  } catch {
    return "America/New_York";
  }
}

export function getTodayYmdInTimeZone(timeZone: string, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: resolveTimeZone(timeZone),
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function normalizeServiceDay(day: string): (typeof WEEKDAY_NAMES)[number] | null {
  const lower = day.trim().toLowerCase();
  const match = WEEKDAY_NAMES.find(
    (name) => name.toLowerCase() === lower || name.toLowerCase().slice(0, 3) === lower.slice(0, 3)
  );
  return match ?? null;
}

export function getUpcomingServiceDates(
  serviceDay: string,
  timeZone: string,
  count = 4,
  now: Date = new Date()
): Array<{ date: string; dateLabel: string; dayName: string }> {
  const targetDay = normalizeServiceDay(serviceDay);
  if (!targetDay) return [];

  const targetIdx = WEEKDAY_NAMES.indexOf(targetDay);
  const todayYmd = getTodayYmdInTimeZone(timeZone, now);
  const [y, m, d] = todayYmd.split("-").map(Number);

  // Anchor at noon UTC on the tenant's local calendar date so date stepping never hits DST drift
  const cursor = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const results: Array<{ date: string; dateLabel: string; dayName: string }> = [];

  for (let offset = 1; offset <= 42 && results.length < count; offset++) {
    const candidate = new Date(cursor.getTime() + offset * 86_400_000);
    if (candidate.getUTCDay() !== targetIdx) continue;

    const yyyy = candidate.getUTCFullYear();
    const mm = String(candidate.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(candidate.getUTCDate()).padStart(2, "0");
    const dateStr = `${yyyy}-${mm}-${dd}`;
    const dateLabel = new Intl.DateTimeFormat("en-US", {
      timeZone: "UTC",
      weekday: "short",
      month: "short",
      day: "numeric",
    }).format(candidate);

    results.push({ date: dateStr, dateLabel, dayName: targetDay });
  }

  return results;
}

export function parseTimeToMinutes(raw: string): number | null {
  const trimmed = raw.trim();
  const match12 = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let hours = Number(match12[1]);
    const mins = Number(match12[2]);
    const period = match12[3].toUpperCase();
    if (hours < 1 || hours > 12 || mins < 0 || mins > 59) return null;
    if (period === "AM" && hours === 12) hours = 0;
    if (period === "PM" && hours !== 12) hours += 12;
    return hours * 60 + mins;
  }

  const match24 = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (match24) {
    const hours = Number(match24[1]);
    const mins = Number(match24[2]);
    if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return null;
    return hours * 60 + mins;
  }

  return null;
}

export function formatMinutes24h(totalMinutes: number): string {
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function formatMinutes12h(totalMinutes: number): string {
  const hh24 = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  const period = hh24 >= 12 ? "PM" : "AM";
  const hh12 = hh24 % 12 === 0 ? 12 : hh24 % 12;
  return `${hh12}:${String(mm).padStart(2, "0")} ${period}`;
}

export function parseWindowLabel(label: string): { startMin: number; endMin: number } | null {
  const parts = label.split(/\s*[-–—]\s*/);
  if (parts.length !== 2) return null;
  const startMin = parseTimeToMinutes(parts[0]);
  const endMin = parseTimeToMinutes(parts[1]);
  if (startMin === null || endMin === null || endMin <= startMin) return null;
  return { startMin, endMin };
}

export function isSlotOverlapping(
  slotStart: number,
  slotEnd: number,
  existingStart: number,
  existingEnd: number
): boolean {
  return slotStart < existingEnd && slotEnd > existingStart;
}

export function buildCandidateStartMinutes(params: {
  workStartHour: number;
  workEndHour: number;
  windowLabel: string;
  durationMinutes: number;
  stepMinutes?: number;
}): number[] {
  const workStart = Math.max(0, Math.min(23, params.workStartHour)) * 60;
  const workEnd = Math.max(workStart + 60, Math.min(24, params.workEndHour) * 60);
  const step = params.stepMinutes ?? 90;
  const parsedWindow = parseWindowLabel(params.windowLabel);

  const rangeStart = parsedWindow ? Math.max(workStart, parsedWindow.startMin) : workStart;
  const rangeEnd = parsedWindow ? Math.min(workEnd, parsedWindow.endMin) : workEnd;

  const starts: number[] = [];
  for (let start = rangeStart; start <= rangeEnd; start += step) {
    if (start === rangeEnd && parsedWindow) continue;
    if (start + params.durationMinutes <= workEnd) {
      starts.push(start);
    }
  }

  return starts;
}

export function computeOpenSlots(params: {
  serviceDay: string;
  timeZone: string;
  windowLabel: string;
  workStartHour: number;
  workEndHour: number;
  maxDogsPerDay: number;
  durationMinutes: number;
  bookings: ExistingBookingBlock[];
  busyIntervals?: BusyInterval[];
  upcomingCount?: number;
}): {
  dates: Array<{ date: string; dateLabel: string; dayName: string }>;
  slots: AvailableSlot[];
} {
  const dates = getUpcomingServiceDates(
    params.serviceDay,
    params.timeZone,
    params.upcomingCount ?? 4
  );

  const candidateStarts = buildCandidateStartMinutes({
    workStartHour: params.workStartHour,
    workEndHour: params.workEndHour,
    windowLabel: params.windowLabel,
    durationMinutes: params.durationMinutes,
  });

  const byDate = new Map<string, ExistingBookingBlock[]>();
  for (const booking of params.bookings) {
    const list = byDate.get(booking.scheduled_date) ?? [];
    list.push(booking);
    byDate.set(booking.scheduled_date, list);
  }

  const busy = params.busyIntervals ?? [];

  const slots: AvailableSlot[] = [];
  for (const entry of dates) {
    const dayBookings = byDate.get(entry.date) ?? [];
    const spotsLeft = Math.max(0, params.maxDogsPerDay - dayBookings.length);
    if (spotsLeft <= 0) continue;

    for (const startMin of candidateStarts) {
      const endMin = startMin + params.durationMinutes;
      const hasBookingConflict = dayBookings.some((booking) => {
        const bStart = parseTimeToMinutes(booking.start_time);
        if (bStart === null) return false;
        const bEnd = bStart + Math.max(15, Number(booking.duration_minutes) || 90);
        return isSlotOverlapping(startMin, endMin, bStart, bEnd);
      });

      if (hasBookingConflict) continue;

      if (busy.length > 0) {
        const slotUtcStart = zonedDateTimeToUtc(
          entry.date,
          formatMinutes24h(startMin),
          params.timeZone
        );
        if (slotUtcStart) {
          const slotStartMs = slotUtcStart.getTime();
          const slotEndMs = slotStartMs + params.durationMinutes * 60_000;
          const hasCalendarConflict = busy.some(
            (interval) => slotStartMs < interval.endMs && slotEndMs > interval.startMs
          );
          if (hasCalendarConflict) continue;
        }
      }

      slots.push({
        date: entry.date,
        dateLabel: entry.dateLabel,
        dayName: entry.dayName,
        startTime: formatMinutes24h(startMin),
        endTime: formatMinutes24h(endMin),
        label: formatMinutes12h(startMin),
        endLabel: formatMinutes12h(endMin),
        durationMinutes: params.durationMinutes,
        spotsLeft,
      });
    }
  }

  return { dates, slots };
}

/**
 * Converts a local wall-clock date (`YYYY-MM-DD`) and time (`HH:MM`) in an IANA time zone
 * into an exact UTC Date (accurate across DST boundaries without external libraries).
 */
export function zonedDateTimeToUtc(
  dateYmd: string,
  time24h: string,
  timeZone: string
): Date | null {
  const dateMatch = dateYmd.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const totalMins = parseTimeToMinutes(time24h);
  if (!dateMatch || totalMins === null) return null;

  const tz = resolveTimeZone(timeZone);
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Math.floor(totalMins / 60);
  const minute = totalMins % 60;

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  let guess = targetAsUtcMs;
  for (let i = 0; i < 2; i++) {
    const parts = fmt.formatToParts(new Date(guess));
    const getNum = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
    const renderedUtcMs = Date.UTC(
      getNum("year"),
      getNum("month") - 1,
      getNum("day"),
      getNum("hour") % 24,
      getNum("minute"),
      getNum("second")
    );
    const delta = targetAsUtcMs - renderedUtcMs;
    if (delta === 0) break;
    guess += delta;
  }

  return new Date(guess);
}
