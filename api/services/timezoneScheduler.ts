import logger from '../utils/logger';

// ─── Types & Defaults ────────────────────────────────────────────────────────

export const DEFAULT_TIMEZONE = 'Africa/Freetown';

export interface UserSchedulePreferences {
  timezone?: string;
  preferredNotificationStart?: string; // "09:00"
  preferredNotificationEnd?: string;   // "21:00"
  workingDays?: number[];              // [1, 2, 3, 4, 5] (0=Sun, 1=Mon, ..., 6=Sat)
  daysOff?: number[];                  // [0, 6]
  quietHoursStart?: string | null;     // "22:00"
  quietHoursEnd?: string | null;       // "08:00"
  dndUntil?: Date | string | null;
  allowWeekendNotifications?: boolean;
  notificationFrequencyLimit?: number;
}

export interface SchedulingDecision {
  canDeliverNow: boolean;
  reason?: string;
  delayMs: number;
  scheduledForUtc: Date;
  localTimeFormatted: string;
  recipientTimezone: string;
}

// ─── IANA Timezone Validation ────────────────────────────────────────────────

export function isValidIanaTimezone(tz?: string | null): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz });
    return true;
  } catch (e) {
    return false;
  }
}

export function sanitizeTimezone(tz?: string | null): string {
  if (tz && isValidIanaTimezone(tz)) {
    return tz;
  }
  return DEFAULT_TIMEZONE;
}

// ─── Local Time Conversion Helpers ──────────────────────────────────────────

export interface LocalTimeComponents {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dayOfWeek: number; // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
}

/**
 * Accurately extracts recipient local date/time parts using standard Intl.DateTimeFormat.
 */
export function getLocalTimeComponents(utcDate: Date, timezone: string): LocalTimeComponents {
  const safeTz = sanitizeTimezone(timezone);
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(utcDate);
  const lookup: Record<string, string> = {};
  for (const p of parts) {
    lookup[p.type] = p.value;
  }

  // Map weekday string to 0-6 (0 = Sun, 6 = Sat)
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  const hour = parseInt(lookup.hour, 10) % 24; // Handle 24 as 0
  const minute = parseInt(lookup.minute, 10);
  const second = parseInt(lookup.second, 10);
  const day = parseInt(lookup.day, 10);
  const month = parseInt(lookup.month, 10);
  const year = parseInt(lookup.year, 10);
  const dayOfWeek = weekdayMap[lookup.weekday] ?? 0;

  return { year, month, day, hour, minute, second, dayOfWeek };
}

/**
 * Parse time string "HH:mm" into minutes from midnight (0 to 1439).
 */
export function parseTimeToMinutes(timeStr: string): number {
  if (!timeStr || !timeStr.includes(':')) return 0;
  const [h, m] = timeStr.split(':').map((s) => parseInt(s, 10));
  return (h || 0) * 60 + (m || 0);
}

// ─── Quiet Hours & Availability Evaluation ──────────────────────────────────

/**
 * Checks if current local hour/minute falls within quiet hours.
 * Supports spans crossing midnight (e.g., 22:00 -> 08:00) as well as within-day spans.
 */
export function isInsideQuietHours(
  localHour: number,
  localMinute: number,
  quietStart?: string | null,
  quietEnd?: string | null
): boolean {
  if (!quietStart || !quietEnd) return false;

  const currentMin = localHour * 60 + localMinute;
  const startMin = parseTimeToMinutes(quietStart);
  const endMin = parseTimeToMinutes(quietEnd);

  if (startMin === endMin) return false;

  if (startMin > endMin) {
    // Crosses midnight, e.g. 22:00 (1320) to 08:00 (480)
    return currentMin >= startMin || currentMin < endMin;
  } else {
    // Within same day, e.g. 13:00 to 15:00
    return currentMin >= startMin && currentMin < endMin;
  }
}

/**
 * Checks whether a given day is considered a day off based on user configuration.
 */
export function isDayOff(
  dayOfWeek: number,
  workingDays: number[] = [1, 2, 3, 4, 5],
  daysOff: number[] = [0, 6],
  allowWeekend: boolean = true
): boolean {
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  if (isWeekend && !allowWeekend) return true;
  if (daysOff.includes(dayOfWeek)) return true;
  if (workingDays.length > 0 && !workingDays.includes(dayOfWeek)) return true;
  return false;
}

// ─── Target Window Calculation ──────────────────────────────────────────────

/**
 * Converts a target local date/time in the user's timezone into the corresponding UTC Date.
 */
export function localTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timezone: string
): Date {
  const safeTz = sanitizeTimezone(timezone);
  // Iterative convergence approach to find the exact UTC epoch
  // Start with approximate UTC date
  let guess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));

  for (let i = 0; i < 3; i++) {
    const comp = getLocalTimeComponents(guess, safeTz);
    const diffHours = hour - comp.hour;
    const diffMins = minute - comp.minute;
    const offsetMs = (diffHours * 60 + diffMins) * 60 * 1000;
    if (offsetMs === 0) break;
    guess = new Date(guess.getTime() + offsetMs);
  }

  return guess;
}

/**
 * Calculates whether a notification can be delivered right now according to the user's
 * local time, working days, quiet hours, and DND status, or calculates the delay
 * required until the next allowed local window.
 */
export function evaluateSchedulingWindow(
  prefs: UserSchedulePreferences,
  priority: 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW' = 'NORMAL',
  baseUtcDate: Date = new Date()
): SchedulingDecision {
  const tz = sanitizeTimezone(prefs.timezone);

  // 1. CRITICAL priority (Security, Password Reset, Emergency alerts) always bypasses schedule
  if (priority === 'CRITICAL') {
    return {
      canDeliverNow: true,
      reason: 'CRITICAL_BYPASS',
      delayMs: 0,
      scheduledForUtc: baseUtcDate,
      localTimeFormatted: formatLocalTime(baseUtcDate, tz),
      recipientTimezone: tz,
    };
  }

  // 2. Temporary Do Not Disturb (DND) check
  if (prefs.dndUntil) {
    const dndDate = new Date(prefs.dndUntil);
    if (!isNaN(dndDate.getTime()) && dndDate.getTime() > baseUtcDate.getTime()) {
      const delayMs = dndDate.getTime() - baseUtcDate.getTime();
      return {
        canDeliverNow: false,
        reason: 'DO_NOT_DISTURB_ACTIVE',
        delayMs,
        scheduledForUtc: dndDate,
        localTimeFormatted: formatLocalTime(dndDate, tz),
        recipientTimezone: tz,
      };
    }
  }

  const local = getLocalTimeComponents(baseUtcDate, tz);
  const quietStart = prefs.quietHoursStart ?? '22:00';
  const quietEnd = prefs.quietHoursEnd ?? '08:00';
  const prefStart = prefs.preferredNotificationStart ?? '09:00';
  const prefEnd = prefs.preferredNotificationEnd ?? '21:00';
  const workingDays = prefs.workingDays ?? [1, 2, 3, 4, 5];
  const daysOff = prefs.daysOff ?? [0, 6];
  const allowWeekend = prefs.allowWeekendNotifications ?? true;

  const inQuietHours = isInsideQuietHours(local.hour, local.minute, quietStart, quietEnd);
  const currentMin = local.hour * 60 + local.minute;
  const prefStartMin = parseTimeToMinutes(prefStart);
  const prefEndMin = parseTimeToMinutes(prefEnd);
  const withinPreferredHours = currentMin >= prefStartMin && currentMin < prefEndMin;

  const currentDayOff = isDayOff(local.dayOfWeek, workingDays, daysOff, allowWeekend);

  // HIGH priority can deliver during the day even if it's a day off, provided it's outside quiet hours
  const isHighPriorityAllowed = priority === 'HIGH' && !inQuietHours;

  if (!inQuietHours && withinPreferredHours && (!currentDayOff || priority === 'HIGH')) {
    return {
      canDeliverNow: true,
      delayMs: 0,
      scheduledForUtc: baseUtcDate,
      localTimeFormatted: formatLocalTime(baseUtcDate, tz),
      recipientTimezone: tz,
    };
  }

  // 3. Find Next Valid Delivery Window
  // Target start time: preferredNotificationStart or 09:30 default
  const [targetH, targetM] = prefStart.split(':').map((s) => parseInt(s, 10));
  const safeTargetHour = isNaN(targetH) ? 9 : targetH;
  const safeTargetMinute = isNaN(targetM) ? 30 : targetM;

  // Scan upcoming 7 days to find the earliest valid morning window
  let candidateDate = new Date(baseUtcDate.getTime());
  let targetUtc: Date | null = null;

  for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
    const testUtc = new Date(candidateDate.getTime() + dayOffset * 24 * 60 * 60 * 1000);
    const testLocal = getLocalTimeComponents(testUtc, tz);

    // Calculate target local time for this candidate day
    const candidateUtc = localTimeToUtc(
      testLocal.year,
      testLocal.month,
      testLocal.day,
      safeTargetHour,
      safeTargetMinute,
      tz
    );

    // Skip if target time is in the past
    if (candidateUtc.getTime() <= baseUtcDate.getTime()) {
      continue;
    }

    const candidateLocal = getLocalTimeComponents(candidateUtc, tz);
    const candidateDayOff = isDayOff(candidateLocal.dayOfWeek, workingDays, daysOff, allowWeekend);

    if (priority === 'HIGH' || !candidateDayOff) {
      targetUtc = candidateUtc;
      break;
    }
  }

  if (!targetUtc) {
    // Fallback: 12 hours from now
    targetUtc = new Date(baseUtcDate.getTime() + 12 * 60 * 60 * 1000);
  }

  const delayMs = Math.max(0, targetUtc.getTime() - baseUtcDate.getTime());

  return {
    canDeliverNow: false,
    reason: inQuietHours ? 'IN_QUIET_HOURS' : currentDayOff ? 'DAY_OFF' : 'OUTSIDE_PREFERRED_HOURS',
    delayMs,
    scheduledForUtc: targetUtc,
    localTimeFormatted: formatLocalTime(targetUtc, tz),
    recipientTimezone: tz,
  };
}

export function formatLocalTime(utcDate: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: sanitizeTimezone(timezone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(utcDate);
  } catch {
    return utcDate.toISOString();
  }
}

/**
 * Generate a strict idempotency key for scheduled or dispatched notifications.
 * Pattern: `ruleCode:userId:bucket`
 */
export function buildIdempotencyKey(ruleCode: string, userId: string, bucket?: string): string {
  const safeBucket = bucket || new Date().toISOString().slice(0, 10); // Default to YYYY-MM-DD
  return `${ruleCode}:${userId}:${safeBucket}`;
}
