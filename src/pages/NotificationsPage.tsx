import React from 'react';
import { Bell, CheckCircle2, QrCode, Scale, Users, Wallet } from 'lucide-react';
import { formatDateTime } from '../lib/format';
import type { Locale, NotificationItem } from '../shared/types';

interface NotificationsPageProps {
  notifications: NotificationItem[];
  locale: Locale;
  onOpenNotification: (n: NotificationItem) => void;
}

export const NotificationsPage: React.FC<NotificationsPageProps> = ({
  notifications,
  locale,
  onOpenNotification,
}) => {
  const isEn = locale === 'en';

  const getIcon = (kind: NotificationItem['kind']) => {
    switch (kind) {
      case 'join_request':
      case 'join_reviewed':
        return <Users className="w-4 h-4" />;
      case 'settlement_changed':
      case 'payment_reminder':
        return <Scale className="w-4 h-4" />;
      case 'payment_confirmed':
        return <CheckCircle2 className="w-4 h-4" />;
      case 'qr_updated':
        return <QrCode className="w-4 h-4" />;
      case 'handover':
        return <Wallet className="w-4 h-4" />;
      default:
        return <Bell className="w-4 h-4" />;
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Notifications' : 'Thông báo'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'In-app notifications are automatically removed after 30 days.'
            : 'Thông báo trong ứng dụng tự động xóa sau 30 ngày.'}
        </p>
      </div>

      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)]">
        {notifications.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <Bell className="w-7 h-7 text-[var(--sf-muted)] mx-auto" />
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn ? 'No notifications right now.' : 'Chưa có thông báo nào.'}
            </p>
          </div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onOpenNotification(n)}
              className="w-full p-4 flex items-start gap-3 text-left hover:bg-[var(--sf-surface-subtle)] transition-colors min-h-[60px]"
            >
              <div className="w-9 h-9 rounded-full bg-[var(--sf-primary-soft)] text-[var(--sf-primary)] flex items-center justify-center shrink-0 mt-0.5">
                {getIcon(n.kind)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-[var(--sf-ink)]">{n.title}</div>
                <div className="text-sm text-[var(--sf-muted)] mt-0.5">{n.body}</div>
                <div className="text-xs text-[var(--sf-muted)] mt-1">
                  {formatDateTime(n.createdAt, locale)}
                </div>
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
