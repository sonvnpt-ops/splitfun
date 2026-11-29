import type { Currency, Locale, MemberRole } from '../shared/types';

export function formatMoney(amountMinor: number, currency: Currency, locale: Locale = 'vi'): string {
  const rounded = Math.round(amountMinor);
  if (currency === 'USD') {
    const dollars = rounded / 100;
    return new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(dollars);
  }
  return new Intl.NumberFormat('vi-VN').format(rounded) + ' ₫';
}

export function formatSignedMoney(
  amountMinor: number,
  currency: Currency,
  locale: Locale = 'vi'
): string {
  const r = Math.round(amountMinor);
  if (r === 0) return formatMoney(0, currency, locale);
  return (r > 0 ? '+' : '−') + formatMoney(Math.abs(r), currency, locale);
}

export function formatDate(isoOrYmd: string, locale: Locale = 'vi'): string {
  if (!isoOrYmd) return '';
  const d = isoOrYmd.length === 10 ? new Date(isoOrYmd + 'T00:00:00') : new Date(isoOrYmd);
  if (Number.isNaN(d.getTime())) return isoOrYmd;
  return d.toLocaleDateString(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(iso: string, locale: Locale = 'vi'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function daysSince(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const diff = Date.now() - new Date(iso).getTime();
  return Math.max(0, Math.floor(diff / 86400_000));
}

export type PermissionAction =
  | 'view_full_finance'
  | 'add_expense'
  | 'edit_any_expense'
  | 'unlock_expense'
  | 'manage_fund'
  | 'confirm_settlement'
  | 'review_join'
  | 'manage_members'
  | 'manage_report_link'
  | 'view_activity_log'
  | 'manage_settings'
  | 'start_handover';

export function can(
  action: PermissionAction,
  role: MemberRole | null,
  isTreasurer: boolean
): boolean {
  if (!role) return false;
  const isOwner = role === 'owner';
  const isAdmin = role === 'admin';
  switch (action) {
    case 'view_full_finance':
      return isOwner || isTreasurer;
    case 'add_expense':
      return true;
    case 'edit_any_expense':
      return isTreasurer;
    case 'unlock_expense':
      return isOwner;
    case 'manage_fund':
    case 'confirm_settlement':
      return isTreasurer;
    case 'review_join':
      return isOwner || isAdmin;
    case 'manage_members':
    case 'manage_settings':
      return isOwner;
    case 'manage_report_link':
    case 'view_activity_log':
    case 'start_handover':
      return isOwner || isTreasurer;
    default:
      return false;
  }
}
