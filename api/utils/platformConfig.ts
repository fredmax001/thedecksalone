const { prisma } = require('./prisma');

const KEYS = {
  eventOrganizerEnabled: 'features.eventOrganizerEnabled',
  phoneOtpSignupEnabled: 'features.phoneOtpSignupEnabled',
} as const;

export interface PlatformConfig {
  eventOrganizerEnabled: boolean;
  phoneOtpSignupEnabled: boolean;
}

const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  // Event Organizer role sign-up is deactivated by default until Admin activates it
  eventOrganizerEnabled: false,
  // Mobile Phone OTP sign-up (via Sent.dm SMS / WhatsApp) is enabled by default
  phoneOtpSignupEnabled: true,
};

function parseBool(value: string | undefined | null, fallback: boolean): boolean {
  if (value === undefined || value === null) return fallback;
  const normalized = String(value).trim().toLowerCase();
  if (normalized === 'true' || normalized === '1' || normalized === 'yes') return true;
  if (normalized === 'false' || normalized === '0' || normalized === 'no') return false;
  return fallback;
}

export async function getPlatformConfig(): Promise<PlatformConfig> {
  try {
    const rows = await prisma.systemConfig.findMany({
      where: { key: { in: Object.values(KEYS) } },
    });
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.key, row.value);
    }

    return {
      eventOrganizerEnabled: parseBool(
        map.get(KEYS.eventOrganizerEnabled),
        DEFAULT_PLATFORM_CONFIG.eventOrganizerEnabled
      ),
      phoneOtpSignupEnabled: parseBool(
        map.get(KEYS.phoneOtpSignupEnabled),
        DEFAULT_PLATFORM_CONFIG.phoneOtpSignupEnabled
      ),
    };
  } catch (err) {
    console.warn('[platformConfig] Falling back to defaults:', (err as Error)?.message || err);
    return { ...DEFAULT_PLATFORM_CONFIG };
  }
}

export interface UpdatePlatformConfigInput {
  eventOrganizerEnabled?: boolean;
  phoneOtpSignupEnabled?: boolean;
}

export async function updatePlatformConfig(
  updates: UpdatePlatformConfigInput,
  updatedBy?: string
): Promise<PlatformConfig> {
  const ops: Promise<any>[] = [];

  const upsertKey = (key: string, value: string) =>
    prisma.systemConfig.upsert({
      where: { key },
      update: { value, updatedBy: updatedBy || null },
      create: { key, value, updatedBy: updatedBy || null },
    });

  if (typeof updates.eventOrganizerEnabled === 'boolean') {
    ops.push(upsertKey(KEYS.eventOrganizerEnabled, String(updates.eventOrganizerEnabled)));
  }

  if (typeof updates.phoneOtpSignupEnabled === 'boolean') {
    ops.push(upsertKey(KEYS.phoneOtpSignupEnabled, String(updates.phoneOtpSignupEnabled)));
  }

  if (ops.length > 0) {
    await Promise.all(ops);
  }

  return getPlatformConfig();
}
