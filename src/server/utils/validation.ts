import { z } from 'zod';

export function parseId(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return null;
  }
  return n;
}

export function isValidDateStr(str: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const d = new Date(`${str}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str;
}

export function isSafeUrl(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeImageUrl(val: string): boolean {
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed.length <= 450_000;
  }
  return isSafeUrl(trimmed);
}

export const optionalSafeUrlSchema = z
  .string()
  .max(500)
  .refine(isSafeUrl, 'La URL debe usar protocolo http(s) o ruta relativa segura.')
  .optional()
  .nullable()
  .or(z.literal(''));

export const optionalSafeImageUrlSchema = z
  .string()
  .max(450_000)
  .refine(isSafeImageUrl, 'La imagen debe ser una URL http(s) válida o una foto JPG/PNG/WebP menor a 450 KB.')
  .optional()
  .nullable()
  .or(z.literal(''));

export const requiredSafeUrlSchema = z
  .string()
  .min(1)
  .max(500)
  .refine(isSafeUrl, 'La URL debe usar protocolo http(s) o ruta relativa segura.');
