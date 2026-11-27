import {
  isValidIanaTimezone,
  sanitizeTimezone,
  getLocalTimeComponents,
  isInsideQuietHours,
  isDayOff,
  localTimeToUtc,
  evaluateSchedulingWindow,
  buildIdempotencyKey,
  DEFAULT_TIMEZONE,
} from '../services/timezoneScheduler';

describe('Global Timezone & Local Scheduling Service', () => {
  describe('Timezone Validation & Sanitization', () => {
    it('validates standard IANA timezones correctly', () => {
      expect(isValidIanaTimezone('Africa/Freetown')).toBe(true);
      expect(isValidIanaTimezone('Europe/London')).toBe(true);
      expect(isValidIanaTimezone('America/New_York')).toBe(true);
      expect(isValidIanaTimezone('Asia/Shanghai')).toBe(true);
      expect(isValidIanaTimezone('Australia/Sydney')).toBe(true);
      expect(isValidIanaTimezone('Invalid/City_Name')).toBe(false);
      expect(isValidIanaTimezone('')).toBe(false);
      expect(isValidIanaTimezone(null)).toBe(false);
    });

    it('falls back to Africa/Freetown for invalid or empty timezones', () => {
      expect(sanitizeTimezone('Invalid/Zone')).toBe(DEFAULT_TIMEZONE);
      expect(sanitizeTimezone(undefined)).toBe(DEFAULT_TIMEZONE);
      expect(sanitizeTimezone('America/Chicago')).toBe('America/Chicago');
    });
  });

  describe('Local Time Conversion', () => {
    it('correctly maps UTC dates to recipient local time parts', () => {
      // 2026-11-09T14:30:00Z (which is 09:30 AM in America/New_York, EST UTC-5)
      const testUtc = new Date('2026-11-09T14:30:00Z');
      const nyLocal = getLocalTimeComponents(testUtc, 'America/New_York');

      expect(nyLocal.year).toBe(2026);
      expect(nyLocal.month).toBe(11);
      expect(nyLocal.day).toBe(9);
      expect(nyLocal.hour).toBe(9);
      expect(nyLocal.minute).toBe(30);
      expect(nyLocal.dayOfWeek).toBe(1); // Monday
    });

    it('converts local target time back to exact UTC epoch', () => {
      const utc = localTimeToUtc(2026, 11, 9, 9, 30, 'America/New_York');
      const verify = getLocalTimeComponents(utc, 'America/New_York');
      expect(verify.hour).toBe(9);
      expect(verify.minute).toBe(30);
    });
  });

  describe('Quiet Hours Evaluation', () => {
    it('detects overnight quiet hours correctly (e.g. 22:00 to 08:00)', () => {
      // 23:30 local -> inside quiet hours
      expect(isInsideQuietHours(23, 30, '22:00', '08:00')).toBe(true);
      // 03:00 local -> inside quiet hours
      expect(isInsideQuietHours(3, 0, '22:00', '08:00')).toBe(true);
      // 07:59 local -> inside quiet hours
      expect(isInsideQuietHours(7, 59, '22:00', '08:00')).toBe(true);
      // 08:00 local -> outside quiet hours
      expect(isInsideQuietHours(8, 0, '22:00', '08:00')).toBe(false);
      // 14:00 local -> outside quiet hours
      expect(isInsideQuietHours(14, 0, '22:00', '08:00')).toBe(false);
      // 21:59 local -> outside quiet hours
      expect(isInsideQuietHours(21, 59, '22:00', '08:00')).toBe(false);
    });
  });

  describe('Days Off & Working Days Evaluation', () => {
    it('identifies days off and weekend exclusions', () => {
      const workingDays = [1, 2, 3, 4, 5]; // Mon-Fri
      const daysOff = [0, 6]; // Sun, Sat

      expect(isDayOff(1, workingDays, daysOff, true)).toBe(false); // Monday
      expect(isDayOff(6, workingDays, daysOff, true)).toBe(true);  // Saturday (in daysOff)
      expect(isDayOff(0, workingDays, daysOff, false)).toBe(true); // Sunday
    });
  });

  describe('Intelligent Scheduling Decisions', () => {
    it('bypasses schedule immediately for CRITICAL priority', () => {
      const decision = evaluateSchedulingWindow(
        { timezone: 'America/New_York', quietHoursStart: '22:00', quietHoursEnd: '08:00' },
        'CRITICAL',
        new Date('2026-11-09T05:00:00Z') // midnight in NY
      );

      expect(decision.canDeliverNow).toBe(true);
      expect(decision.delayMs).toBe(0);
      expect(decision.reason).toBe('CRITICAL_BYPASS');
    });

    it('delays delivery if recipient is currently in local quiet hours', () => {
      // 2026-11-09T05:00:00Z is 00:00 (Midnight) in America/New_York
      const testMidnightInNY = new Date('2026-11-09T05:00:00Z');

      const decision = evaluateSchedulingWindow(
        {
          timezone: 'America/New_York',
          preferredNotificationStart: '09:00',
          preferredNotificationEnd: '21:00',
          quietHoursStart: '22:00',
          quietHoursEnd: '08:00',
        },
        'NORMAL',
        testMidnightInNY
      );

      expect(decision.canDeliverNow).toBe(false);
      expect(decision.reason).toBe('IN_QUIET_HOURS');
      expect(decision.delayMs).toBeGreaterThan(0);

      // Verify that the calculated scheduled date is in the morning local time (09:00 local)
      const scheduledLocal = getLocalTimeComponents(decision.scheduledForUtc, 'America/New_York');
      expect(scheduledLocal.hour).toBe(9);
      expect(scheduledLocal.minute).toBe(0);
    });

    it('generates consistent idempotency keys', () => {
      const key1 = buildIdempotencyKey('LISTENER_INACTIVE_3D', 'user_123', '2026-11-09');
      const key2 = buildIdempotencyKey('LISTENER_INACTIVE_3D', 'user_123', '2026-11-09');
      expect(key1).toBe('LISTENER_INACTIVE_3D:user_123:2026-11-09');
      expect(key1).toBe(key2);
    });
  });
});
