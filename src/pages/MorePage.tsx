import React from 'react';
import {
  Bell,
  Clock,
  FileText,
  FolderOpen,
  HelpCircle,
  Home,
  List,
  MessageSquare,
  Plus,
  QrCode,
  Scale,
  Settings,
  Shield,
  User,
  Users,
  Wallet,
} from 'lucide-react';
import type { Locale } from '../shared/types';

interface MorePageProps {
  hasActiveProject: boolean;
  isAdmin: boolean;
  locale: Locale;
  onNavigate: (screen: string) => void;
}

export const MorePage: React.FC<MorePageProps> = ({
  hasActiveProject,
  isAdmin,
  locale,
  onNavigate,
}) => {
  const isEn = locale === 'en';

  const groups = [
    {
      title: isEn ? 'Getting Started' : 'Bắt đầu',
      items: [
        { id: 'plist', label: isEn ? 'Projects List' : 'Danh sách dự án', icon: FolderOpen },
        { id: 'create', label: isEn ? 'Create / Clone Project' : 'Tạo / Nhân bản dự án', icon: Plus },
        { id: 'join-demo', label: isEn ? 'Join via QR (sample)' : 'Tham gia qua QR (mẫu)', icon: QrCode },
      ],
    },
    ...(hasActiveProject
      ? [
          {
            title: isEn ? 'Inside Current Project' : 'Trong dự án hiện tại',
            items: [
              { id: 'dash', label: isEn ? 'Project Dashboard' : 'Dashboard dự án', icon: Home },
              { id: 'exp', label: isEn ? 'Expenses & Details' : 'Khoản chi & Chi tiết', icon: List },
              { id: 'add', label: isEn ? 'Add Expense' : 'Thêm khoản chi', icon: Plus },
              { id: 'fund', label: isEn ? 'Shared Fund & Advances' : 'Quỹ chung & Tạm ứng', icon: Wallet },
              { id: 'settle', label: isEn ? 'Settlement' : 'Quyết toán', icon: Scale },
              { id: 'my', label: isEn ? 'My Finance' : 'Tài chính của tôi', icon: User },
              { id: 'mem', label: isEn ? 'Members & Requests' : 'Thành viên & Yêu cầu', icon: Users },
              { id: 'rep', label: isEn ? 'Financial Report' : 'Báo cáo & Link chỉ đọc', icon: FileText },
              { id: 'log', label: 'Activity Log', icon: Clock },
              { id: 'cfg', label: isEn ? 'Project Settings' : 'Cài đặt dự án', icon: Settings },
              { id: 'hand', label: isEn ? 'Treasurer Handover' : 'Bàn giao Thủ quỹ', icon: Scale },
            ],
          },
        ]
      : []),
    {
      title: isEn ? 'Account & Support' : 'Tài khoản & Hỗ trợ',
      items: [
        { id: 'notif', label: isEn ? 'Notifications' : 'Thông báo', icon: Bell },
        { id: 'prof', label: isEn ? 'Profile & Settings' : 'Hồ sơ & Cài đặt', icon: User },
        { id: 'help', label: isEn ? 'Help Center' : 'Hướng dẫn sử dụng', icon: HelpCircle },
        { id: 'fb', label: isEn ? 'Send Feedback' : 'Gửi phản hồi', icon: MessageSquare },
        ...(isAdmin
          ? [{ id: 'admin', label: 'Admin Dashboard', icon: Shield }]
          : []),
      ],
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'All Screens' : 'Tất cả màn hình'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Quick navigation across every SplitFun workflow.'
            : 'Điều hướng nhanh tới toàn bộ các màn hình của SplitFun.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        {groups.map((grp) => (
          <section
            key={grp.title}
            className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] overflow-hidden"
          >
            <h2 className="px-5 py-3.5 text-sm font-bold text-[var(--sf-ink)] border-b border-[var(--sf-border)]">
              {grp.title}
            </h2>
            <div className="divide-y divide-[var(--sf-border)]">
              {grp.items.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className="w-full px-5 py-3 text-left text-sm font-medium text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] flex items-center gap-3 min-h-[48px] transition-colors"
                  >
                    <Icon className="w-4 h-4 text-[var(--sf-primary)] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};
