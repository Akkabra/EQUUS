export function normalizeBackupValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeBackupValue(item));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    const keys = Object.keys(record).sort();
    for (const key of keys) {
      const val = record[key];
      if (val !== undefined) {
        sorted[key] = normalizeBackupValue(val);
      }
    }
    return sorted;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  return value;
}

export function stableStringify(value: unknown): string {
  return JSON.stringify(normalizeBackupValue(value));
}

export function stripInlineDataUrls(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.length > 256) {
      return `[omitted-inline-media:${value.length}b]`;
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripInlineDataUrls(item));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        out[key] = stripInlineDataUrls(val);
      }
    }
    return out;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  return value;
}

export async function sha256HexBrowser(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}
