const LOCAL_DEV_API_BASE = "http://localhost:5000/api";

// Must be read statically so Next.js inlines NEXT_PUBLIC_API_URL into client bundles at build time.
const RAW_PUBLIC_API_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "";

function normalizeApiBase(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (/\/api$/i.test(trimmed)) {
    return trimmed;
  }
  return `${trimmed}/api`;
}

function isLocalhostUrl(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)/i.test(
    url.trim()
  );
}

/**
 * Resolves the backend `/api` base URL.
 * In production builds, requires a non-localhost NEXT_PUBLIC_API_URL so builds
 * fail fast instead of silently falling back to localhost.
 */
export function resolveApiBase(): string {
  if (process.env.NODE_ENV === "production") {
    if (!RAW_PUBLIC_API_URL) {
      throw new Error(
        "Missing NEXT_PUBLIC_API_URL environment variable in production."
      );
    }
    if (!/^https?:\/\//i.test(RAW_PUBLIC_API_URL)) {
      throw new Error(
        "Invalid NEXT_PUBLIC_API_URL in production: must be an absolute http(s) URL."
      );
    }
    if (isLocalhostUrl(RAW_PUBLIC_API_URL)) {
      throw new Error(
        "Invalid NEXT_PUBLIC_API_URL in production: localhost is not allowed."
      );
    }
    return normalizeApiBase(RAW_PUBLIC_API_URL);
  }

  return normalizeApiBase(RAW_PUBLIC_API_URL || LOCAL_DEV_API_BASE);
}

export const API_BASE = resolveApiBase();
