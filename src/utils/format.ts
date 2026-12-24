import type { SupportedCurrency } from '../types/domain';

export function formatTimestamp(value: unknown, preferIst = false): string {
  if (!value) return '—';
  let date: Date | null = null;
  let isIstString = false;

  if (typeof value === 'string') {
    isIstString = value.includes('+05:30');
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) {
      date = d;
    } else {
      return value;
    }
  } else if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const secs = (value as { seconds: number }).seconds;
    date = new Date(secs * 1000);
  }

  if (!date) return '—';

  if (preferIst || isIstString) {
    const formatted = date.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
    return `${formatted.replace('am', 'AM').replace('pm', 'PM')} IST`;
  }

  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function toMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    return (value as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function shortHash(hash: string | undefined): string {
  if (!hash) return '—';
  return `${hash.slice(0, 12)}…${hash.slice(-6)}`;
}

export function humanizeLabel(str: string): string {
  return str
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (m) => m.toUpperCase());
}

const CURRENCY_LOCALE_MAP: Record<SupportedCurrency, string> = {
  INR: 'en-IN',
  USD: 'en-US',
  GBP: 'en-GB',
  EUR: 'de-DE',
  AED: 'en-AE',
  SGD: 'en-SG',
  AUD: 'en-AU',
  CAD: 'en-CA',
};

export function formatMoney(amount: number, currency: SupportedCurrency = 'USD'): string {
  const safeCurrency: SupportedCurrency = currency in CURRENCY_LOCALE_MAP ? currency : 'USD';
  const locale = CURRENCY_LOCALE_MAP[safeCurrency];
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: safeCurrency,
    maximumFractionDigits: safeCurrency === 'INR' ? 0 : 2,
    minimumFractionDigits: 0,
  }).format(Number.isFinite(amount) ? amount : 0);
}

export function formatDualTimezoneTimestamp(
  value: unknown,
  propertyTimezone?: string,
): { local: string; propertyLocal?: string; isOverseas: boolean } {
  const local = formatTimestamp(value, false);
  if (!propertyTimezone || !value) {
    return { local, isOverseas: false };
  }
  const browserTz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : undefined;
  const millis = toMillis(value);
  if (!millis) return { local, isOverseas: false };
  try {
    const propertyLocal = new Date(millis).toLocaleString('en-GB', {
      timeZone: propertyTimezone,
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    });
    return {
      local,
      propertyLocal,
      isOverseas: Boolean(browserTz && browserTz !== propertyTimezone),
    };
  } catch {
    return { local, isOverseas: false };
  }
}

