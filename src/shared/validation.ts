const SAFE_IMAGE_DATA_URL_RE =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const SAFE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const MAX_IMAGE_DATA_URL_LENGTH = 7_000_000;
export const MAX_AMOUNT_MINOR = 1_000_000_000_000_000; // 1e15, well below Number.MAX_SAFE_INTEGER
export const MAX_COMPANIONS_PER_MEMBER = 100;

export function isSafeImageDataUrl(
  value: unknown,
  maxLength = MAX_IMAGE_DATA_URL_LENGTH
): value is string {
  if (typeof value !== 'string') return false;
  if (value.length === 0 || value.length > maxLength) return false;
  return SAFE_IMAGE_DATA_URL_RE.test(value);
}

export function isSafeAvatarUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeAvatarUrl(value: unknown): string | undefined {
  if (!isSafeAvatarUrl(value)) return undefined;
  return value.trim();
}

export function isSafeOAuthUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function isSafePositiveAmount(
  value: unknown,
  max = MAX_AMOUNT_MINOR
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value > 0 &&
    Math.round(value) <= max
  );
}

export function isSafeNonNegativeAmount(
  value: unknown,
  max = MAX_AMOUNT_MINOR
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    Math.round(value) <= max
  );
}

export function isSafeDateString(value: unknown): value is string {
  if (typeof value !== 'string' || !SAFE_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}
