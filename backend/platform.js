/**
 * One place decides which backend runs. Cloudflare sets APP_PLATFORM through a
 * Worker variable (default: cloudflare). The local Node server reads it from
 * the process environment (default: local).
 */
export const PLATFORM_CLOUDFLARE = 'cloudflare';
export const PLATFORM_LOCAL = 'local';

export function resolvePlatform(value, fallback) {
  const raw =
    value === undefined || value === null || String(value).trim() === ''
      ? fallback
      : String(value).trim().toLowerCase();
  if (raw !== PLATFORM_CLOUDFLARE && raw !== PLATFORM_LOCAL) {
    throw new Error(`Unsupported APP_PLATFORM "${raw}". Use "cloudflare" or "local".`);
  }
  return raw;
}

export function assertPlatform(actual, expected, runtimeName) {
  if (actual !== expected) {
    throw new Error(
      `APP_PLATFORM="${actual}" cannot run in the ${runtimeName} backend. Use APP_PLATFORM="${expected}".`,
    );
  }
}
