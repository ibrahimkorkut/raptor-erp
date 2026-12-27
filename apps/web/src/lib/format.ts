import type { SupportedCurrency, SupportedLocale } from '@raptor/shared';

export function formatMoney(
  value: number | string | null | undefined,
  currency: SupportedCurrency | string = 'TRY',
  locale: SupportedLocale = 'tr-TR'
): string {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: safe >= 10000 ? 0 : 2,
    }).format(safe);
  } catch {
    return `${safe.toFixed(2)} ${currency}`;
  }
}

export function formatNumber(value: number | string | null | undefined, locale: SupportedLocale = 'tr-TR'): string {
  const num = Number(value ?? 0);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(Number.isFinite(num) ? num : 0);
}

export function formatDate(value: string | null | undefined, locale: SupportedLocale = 'tr-TR'): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { day: '2-digit', month: 'short', year: 'numeric' }).format(d);
}
