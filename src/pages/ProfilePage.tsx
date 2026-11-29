import React, { useState } from 'react';
import {
  ImagePlus,
  LogOut,
  Maximize2,
  Share2,
  Trash2,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import { processImageFile } from '../lib/imageUtils';
import type { Locale, ThemeMode, UserProfile } from '../shared/types';

interface ProfilePageProps {
  user: UserProfile;
  locale: Locale;
  theme: ThemeMode;
  isOffline: boolean;
  onUserUpdated: (u: UserProfile) => void;
  onLocaleChange: (loc: Locale) => void;
  onThemeChange: (th: ThemeMode) => void;
  onLogout: () => void;
  onLogoutAll: () => void;
  onToast: (msg: string) => void;
}

export const ProfilePage: React.FC<ProfilePageProps> = ({
  user,
  locale,
  theme,
  isOffline,
  onUserUpdated,
  onLocaleChange,
  onThemeChange,
  onLogout,
  onLogoutAll,
  onToast,
}) => {
  const [qrZoom, setQrZoom] = useState(false);
  const [qrErr, setQrErr] = useState('');
  const [deleteModal, setDeleteModal] = useState(false);
  const [eligibility, setEligibility] = useState<{
    leftAllProjects: boolean;
    settledAllObligations: boolean;
    notOwnerOrTreasurer: boolean;
    canDelete: boolean;
  } | null>(null);

  const isEn = locale === 'en';

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setQrErr('');
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const processed = await processImageFile(file, 'qr');
      const res = await api.updateQr(processed.dataUrl);
      onUserUpdated(res.user);
      onToast(
        isEn
          ? 'Payment QR updated (EXIF stripped)'
          : 'Đã cập nhật mã QR cá nhân (đã xóa EXIF)'
      );
    } catch (err) {
      setQrErr(err instanceof Error ? err.message : 'Lỗi tải ảnh QR');
    }
  };

  const handleDeleteQr = async () => {
    try {
      const res = await api.updateQr(null);
      onUserUpdated(res.user);
      onToast(isEn ? 'Payment QR removed' : 'Đã xóa mã QR cá nhân');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi xóa QR');
    }
  };

  const handleShareQr = async () => {
    if (!user.qrDataUrl) return;
    try {
      if (navigator.share) {
        const blob = await (await fetch(user.qrDataUrl)).blob();
        const file = new File([blob], 'my-payment-qr.png', { type: 'image/png' });
        await navigator.share({ title: `QR — ${user.displayName}`, files: [file] });
      } else {
        onToast(isEn ? 'Share is not supported on this browser' : 'Thiết bị chưa hỗ trợ chia sẻ');
      }
    } catch {
      // cancelled
    }
  };

  const openDeleteDialog = async () => {
    setDeleteModal(true);
    try {
      const res = await api.checkDeleteEligibility();
      setEligibility(res);
    } catch {
      setEligibility(null);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
        {isEn ? 'Profile & Settings' : 'Hồ sơ và cài đặt'}
      </h1>

      {/* Account Info */}
      <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 flex items-center gap-4">
        <div className="w-12 h-12 rounded-full bg-[var(--sf-primary-soft)] text-[var(--sf-primary)] font-display text-lg font-bold flex items-center justify-center shrink-0">
          {user.displayName.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="font-bold text-[var(--sf-ink)]">{user.displayName}</div>
          <div className="text-sm text-[var(--sf-muted)] truncate">
            {user.email} ·{' '}
            {user.provider === 'google'
              ? 'Google'
              : user.provider === 'facebook'
              ? 'Facebook'
              : 'Email'}
          </div>
        </div>
      </section>

      {/* Personal Payment QR (PRD 2.5 & R-3.2) */}
      <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--sf-ink)]">
            {isEn ? 'Personal Payment QR' : 'QR thanh toán cá nhân'}
          </h2>
          <p className="text-xs text-[var(--sf-muted)] mt-0.5">
            {isEn
              ? 'Visible only to members of your shared projects. Verify your account details before sharing.'
              : 'Chỉ hiển thị với thành viên trong các dự án bạn tham gia. Chỉ tải lên QR thuộc quyền sử dụng của bạn.'}
          </p>
        </div>

        {user.qrDataUrl ? (
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <img
              src={user.qrDataUrl}
              alt="QR cá nhân"
              referrerPolicy="no-referrer"
              className="w-40 h-40 object-contain rounded-xl border border-[var(--sf-border)] bg-white p-1.5"
            />
            <div className="space-y-2 text-xs text-[var(--sf-muted)]">
              {user.qrUpdatedAt && (
                <div>
                  {isEn ? 'Last updated: ' : 'Cập nhật lần cuối: '}
                  {formatDateTime(user.qrUpdatedAt, locale)}
                </div>
              )}
              <div>
                {isEn
                  ? 'Updating your QR automatically notifies members who owe you in unsettled projects.'
                  : 'Khi thay đổi QR, hệ thống tự động thông báo cho các thành viên đang cần chuyển tiền cho bạn.'}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn ? 'No payment QR uploaded yet.' : 'Bạn chưa tải lên ảnh QR thanh toán cá nhân.'}
          </p>
        )}

        {qrErr && <p className="text-xs text-[var(--sf-neg)]">{qrErr}</p>}

        <div className="flex flex-wrap gap-2">
          <label
            className={`min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer ${
              isOffline ? 'opacity-50 pointer-events-none' : 'hover:bg-[var(--sf-surface-subtle)]'
            }`}
          >
            <ImagePlus className="w-4 h-4" />
            {user.qrDataUrl
              ? isEn
                ? 'Replace QR'
                : 'Thay thế'
              : isEn
              ? 'Upload QR'
              : 'Tải lên QR'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              disabled={isOffline}
              onChange={handleUploadQr}
            />
          </label>

          {user.qrDataUrl && (
            <>
              <button
                type="button"
                onClick={() => setQrZoom(true)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Maximize2 className="w-4 h-4" />
                {isEn ? 'Enlarge' : 'Phóng to'}
              </button>
              <button
                type="button"
                onClick={handleShareQr}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Share2 className="w-4 h-4" />
                {isEn ? 'Share' : 'Chia sẻ'}
              </button>
              <button
                type="button"
                disabled={isOffline}
                onClick={handleDeleteQr}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)] inline-flex items-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                {isEn ? 'Remove' : 'Xóa'}
              </button>
            </>
          )}
        </div>
      </section>

      {/* Language & Theme */}
      <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
        <div>
          <span className="block text-sm font-semibold mb-1.5">
            {isEn ? 'Language' : 'Ngôn ngữ'}
          </span>
          <div className="inline-flex rounded-xl border border-[var(--sf-border)] p-1">
            {(['vi', 'en'] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                aria-pressed={locale === loc}
                onClick={() => onLocaleChange(loc)}
                className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold ${
                  locale === loc
                    ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                    : 'text-[var(--sf-muted)]'
                }`}
              >
                {loc === 'vi' ? 'Tiếng Việt' : 'English'}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="block text-sm font-semibold mb-1.5">
            {isEn ? 'Appearance' : 'Giao diện'}
          </span>
          <div className="inline-flex rounded-xl border border-[var(--sf-border)] p-1">
            {(
              [
                ['system', isEn ? 'System' : 'Theo thiết bị'],
                ['light', isEn ? 'Light' : 'Sáng'],
                ['dark', isEn ? 'Dark' : 'Tối'],
              ] as const
            ).map(([th, label]) => (
              <button
                key={th}
                type="button"
                aria-pressed={theme === th}
                onClick={() => onThemeChange(th)}
                className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold ${
                  theme === th
                    ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                    : 'text-[var(--sf-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Session & Account Deletion */}
      <section className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={onLogout}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          {isEn ? 'Sign out' : 'Đăng xuất'}
        </button>
        <button
          type="button"
          disabled={isOffline}
          onClick={onLogoutAll}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
        >
          {isEn ? 'Sign out all devices' : 'Đăng xuất khỏi tất cả thiết bị'}
        </button>
        <button
          type="button"
          disabled={isOffline}
          onClick={openDeleteDialog}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)]"
        >
          {isEn ? 'Delete account' : 'Xóa tài khoản'}
        </button>
      </section>

      {qrZoom && user.qrDataUrl && (
        <Modal title={isEn ? 'My Payment QR' : 'QR nhận tiền của tôi'} onClose={() => setQrZoom(false)}>
          <img
            src={user.qrDataUrl}
            alt="QR nhận tiền phóng to"
            referrerPolicy="no-referrer"
            className="w-full max-w-xs mx-auto rounded-xl bg-white p-2 border border-[var(--sf-border)]"
          />
        </Modal>
      )}

      {deleteModal && (
        <Modal
          title={isEn ? 'Delete Account' : 'Xóa tài khoản'}
          onClose={() => setDeleteModal(false)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn
                ? 'Account deletion requires meeting all three conditions:'
                : 'Chỉ xóa được tài khoản khi đáp ứng đủ 3 điều kiện:'}
            </p>
            {eligibility ? (
              <div className="divide-y divide-[var(--sf-border)] text-sm">
                {(
                  [
                    [
                      isEn ? 'Left all active projects' : 'Đã rời khỏi tất cả dự án',
                      eligibility.leftAllProjects,
                    ],
                    [
                      isEn ? 'All financial obligations settled' : 'Đã hoàn tất nghĩa vụ tài chính',
                      eligibility.settledAllObligations,
                    ],
                    [
                      isEn
                        ? 'Not holding Owner / Treasurer role'
                        : 'Không còn là Chủ dự án / Thủ quỹ chưa bàn giao',
                      eligibility.notOwnerOrTreasurer,
                    ],
                  ] as const
                ).map(([label, ok]) => (
                  <div key={label} className="py-2.5 flex items-center justify-between gap-2">
                    <span>{label}</span>
                    <span className={`font-semibold ${ok ? 'text-[var(--sf-pos)]' : 'text-[var(--sf-neg)]'}`}>
                      {ok ? (isEn ? 'Met' : 'Đạt') : isEn ? 'Not met' : 'Chưa đạt'}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--sf-muted)]">Đang kiểm tra điều kiện...</p>
            )}
            <p className="text-xs text-[var(--sf-muted)]">
              {isEn
                ? 'Personal profile data is anonymized while financial records remain intact.'
                : 'Dữ liệu cá nhân sẽ được ẩn danh hóa thành "Thành viên đã xóa tài khoản", giao dịch tài chính vẫn được giữ lại.'}
            </p>
            <button
              type="button"
              disabled={!eligibility?.canDelete}
              onClick={async () => {
                try {
                  await api.deleteAccount();
                  setDeleteModal(false);
                  onLogout();
                } catch (err) {
                  onToast(err instanceof Error ? err.message : 'Không thể xóa tài khoản');
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-[var(--sf-neg)] text-white text-sm font-semibold disabled:opacity-45"
            >
              {isEn ? 'Confirm Account Deletion' : 'Xác nhận xóa tài khoản'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
