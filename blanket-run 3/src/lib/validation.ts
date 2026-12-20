export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const LIMITS = {
  id: 128,
  displayName: 80,
  email: 160,
  vehicleNote: 80,
  name: 80,
  neighborhood: 60,
  address: 140,
  hours: 60,
  contactName: 60,
  label: 60,
  sizeNote: 60,
  needChangeNote: 160,
  claimNote: 160,
  logSummary: 200,
  maxBundleItems: 1000,
  maxStock: 100000,
} as const;

export function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function clampInt(value: number | string, min: number, max: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return min;
  return Math.max(min, Math.min(max, Math.round(parsed)));
}

export function makeSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  const ts = Date.now().toString(36);
  return `${cleanPrefix}_${ts}_${rand}`.slice(0, LIMITS.id);
}

export function isValidFirestoreId(id: string): boolean {
  return id.length > 0 && id.length <= LIMITS.id && ID_PATTERN.test(id);
}

export function formatRelativeTime(date?: Date | null): string {
  if (!date) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}
