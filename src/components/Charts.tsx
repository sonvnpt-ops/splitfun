import React from 'react';
import { formatMoney } from '../lib/format';
import type { CategoryBreakdownItem, Currency, Locale, MemberBalance } from '../shared/types';

const CATEGORY_BAR_COLORS = [
  'bg-teal-600 dark:bg-teal-400',
  'bg-orange-500 dark:bg-orange-400',
  'bg-sky-500 dark:bg-sky-400',
  'bg-amber-500 dark:bg-amber-400',
  'bg-rose-500 dark:bg-rose-400',
  'bg-violet-500 dark:bg-violet-400',
];

export const PaidVsOwedBars: React.FC<{
  balances: MemberBalance[];
  currency: Currency;
  locale: Locale;
}> = ({ balances, currency, locale }) => {
  const maxVal = Math.max(
    ...balances.map((b) => Math.max(b.paidRaw, b.owedRaw)),
    1
  );

  return (
    <div className="divide-y divide-[var(--sf-border)]">
      {balances.map((b) => {
        const paidPct = Math.min(100, (b.paidRaw / maxVal) * 100);
        const owedPct = Math.min(100, (b.owedRaw / maxVal) * 100);
        return (
          <div key={b.userId} className="py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-2 text-sm mb-1.5">
              <span className="font-semibold text-[var(--sf-ink)] truncate">
                {b.displayName}
                {!b.isActive && (
                  <span className="text-xs font-normal text-[var(--sf-muted)] ml-1.5">
                    ({locale === 'en' ? 'left' : 'đã rời'})
                  </span>
                )}
              </span>
              <span className="num text-xs sm:text-sm text-[var(--sf-muted)] shrink-0">
                <strong className="text-[var(--sf-primary)]">
                  {formatMoney(b.paidRaw, currency, locale)}
                </strong>{' '}
                / <span className="text-[var(--sf-fun)]">{formatMoney(b.owedRaw, currency, locale)}</span>
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--sf-primary)]"
                  style={{ width: `${paidPct}%` }}
                />
              </div>
              <div className="h-2 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--sf-fun)] opacity-75"
                  style={{ width: `${owedPct}%` }}
                />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const CategoryBreakdownChart: React.FC<{
  items: CategoryBreakdownItem[];
  currency: Currency;
  locale: Locale;
}> = ({ items, currency, locale }) => {
  if (items.length === 0) {
    return (
      <p className="text-sm text-[var(--sf-muted)] py-4">
        {locale === 'en' ? 'No expenses recorded yet.' : 'Chưa có dữ liệu chi phí theo danh mục.'}
      </p>
    );
  }

  return (
    <div className="divide-y divide-[var(--sf-border)]">
      {items.map((item, index) => (
        <div key={item.category} className="py-3 first:pt-0 last:pb-0">
          <div className="flex items-center justify-between gap-2 text-sm mb-1.5">
            <span className="text-[var(--sf-ink)] truncate">{item.category}</span>
            <span className="num text-xs sm:text-sm font-semibold text-[var(--sf-ink)] shrink-0">
              {formatMoney(item.amountMinor, currency, locale)} · {item.percentage}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-[var(--sf-surface-subtle)] overflow-hidden">
            <div
              className={`h-full rounded-full ${CATEGORY_BAR_COLORS[index % CATEGORY_BAR_COLORS.length]}`}
              style={{ width: `${item.percentage}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};

export const FundSparkline: React.FC<{
  points: number[];
  currency: Currency;
  locale: Locale;
}> = ({ points, currency, locale }) => {
  if (points.length === 0) return null;
  const min = Math.min(...points, 0);
  const max = Math.max(...points, 1);
  const range = Math.max(max - min, 1);
  const width = 400;
  const height = 76;

  const coords = points.map((val, i) => {
    const x = points.length === 1 ? width / 2 : (i / (points.length - 1)) * (width - 16) + 8;
    const y = height - 10 - ((val - min) / range) * (height - 20);
    return { x, y, val };
  });

  const polylinePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const areaPoints =
    coords.length > 1
      ? `${coords[0].x},${height - 6} ${polylinePoints} ${coords[coords.length - 1].x},${height - 6}`
      : '';

  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={
          locale === 'en' ? 'Fund balance trend chart' : 'Biểu đồ biến động số dư quỹ'
        }
        className="w-full h-20 overflow-visible"
      >
        {areaPoints && (
          <polygon points={areaPoints} fill="var(--sf-primary-soft)" opacity="0.7" />
        )}
        <polyline
          fill="none"
          stroke="var(--sf-primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
        {coords.map((c, idx) => (
          <circle
            key={idx}
            cx={c.x}
            cy={c.y}
            r="4"
            fill="var(--sf-surface)"
            stroke="var(--sf-fun)"
            strokeWidth="2.5"
          >
            <title>{formatMoney(c.val, currency, locale)}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
};
