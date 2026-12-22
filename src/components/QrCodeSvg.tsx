import React, { useMemo } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Share2 } from 'lucide-react';
import { daysSince, formatDateTime } from '../lib/format';
import { isSafeImageDataUrl } from '../shared/validation';
import type { Locale } from '../shared/types';
import { Modal } from './Modal';

export const QrMatrixSvg: React.FC<{ seed: string; size?: number }> = ({ seed, size = 200 }) => {
  const { modules, moduleSize } = useMemo(() => {
    const qr = QRCode.create(seed || 'splitfun', { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const cells: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.modules.get(r, c)) {
          cells.push({ r, c });
        }
      }
    }
    return { modules: cells, moduleSize: count };
  }, [seed]);

  return (
    <svg
      viewBox={`-2 -2 ${moduleSize + 4} ${moduleSize + 4}`}
      role="img"
      aria-label={`Mã QR: ${seed}`}
      style={{ width: size, height: size }}
      className="bg-white rounded-xl border border-[var(--sf-border)] mx-auto block"
      fill="#0F2537"
    >
      {modules.map((cell) => (
        <rect key={`${cell.r}-${cell.c}`} x={cell.c} y={cell.r} width="1" height="1" />
      ))}
    </svg>
  );
};

interface PersonalQrModalProps {
  displayName: string;
  qrDataUrl: string | null;
  qrUpdatedAt: string | null;
  locale: Locale;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const PersonalQrModal: React.FC<PersonalQrModalProps> = ({
  displayName,
  qrDataUrl,
  qrUpdatedAt,
  locale,
  onClose,
  onToast,
}) => {
  const safeQrDataUrl = isSafeImageDataUrl(qrDataUrl) ? qrDataUrl : null;
  const daysAgo = daysSince(qrUpdatedAt);
  const showRecentWarning = daysAgo !== null && daysAgo < 7;

  const handleShare = async () => {
    if (!safeQrDataUrl) return;
    try {
      if (navigator.share) {
        const blob = await (await fetch(safeQrDataUrl)).blob();
        const file = new File([blob], `qr-${displayName}.png`, { type: blob.type || 'image/png' });
        await navigator.share({
          title: `QR nhận tiền — ${displayName}`,
          files: [file],
        });
      } else {
        onToast(
          locale === 'en'
            ? 'Device share is unavailable in this browser'
            : 'Trình duyệt chưa hỗ trợ chia sẻ trực tiếp'
        );
      }
    } catch {
      // User cancelled share
    }
  };

  return (
    <Modal
      title={locale === 'en' ? `Payment QR — ${displayName}` : `QR nhận tiền của ${displayName}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        {showRecentWarning && (
          <div
            role="alert"
            className="rounded-xl border border-amber-300 dark:border-amber-700 bg-[var(--sf-warn-soft)] p-3 text-sm text-[var(--sf-warn)] flex items-start gap-2.5"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              {locale === 'en'
                ? `This QR was updated ${daysAgo === 0 ? 'today' : `${daysAgo} day(s) ago`}. Please verify account details with ${displayName} via another channel before transferring.`
                : `QR mới đổi ${daysAgo === 0 ? 'hôm nay' : `${daysAgo} ngày trước`}. Hãy xác nhận lại với chủ tài khoản qua kênh khác trước khi chuyển tiền.`}
            </div>
          </div>
        )}

        {safeQrDataUrl ? (
          <div className="flex flex-col items-center gap-3">
            <img
              src={safeQrDataUrl}
              alt={`QR nhận tiền của ${displayName}`}
              referrerPolicy="no-referrer"
              className="w-60 h-60 object-contain rounded-xl border border-[var(--sf-border)] bg-white p-2"
            />
            {qrUpdatedAt && (
              <p className="text-xs text-[var(--sf-muted)]">
                {locale === 'en' ? 'Last updated: ' : 'Cập nhật lần cuối: '}
                {formatDateTime(qrUpdatedAt, locale)}
              </p>
            )}
            <div className="flex items-center gap-2 w-full justify-center pt-1">
              <button
                type="button"
                onClick={handleShare}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                <Share2 className="w-4 h-4" />
                {locale === 'en' ? 'Share QR' : 'Chia sẻ QR'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-center text-[var(--sf-muted)] py-6">
            {locale === 'en'
              ? `${displayName} has not uploaded a personal payment QR yet.`
              : `${displayName} chưa thiết lập ảnh QR thanh toán cá nhân.`}
          </p>
        )}

        <p className="text-xs text-center text-[var(--sf-muted)] border-t border-[var(--sf-border)] pt-3">
          {locale === 'en'
            ? 'After transferring outside the app, the Treasurer will confirm your settlement status.'
            : 'QR chỉ cung cấp thông tin nhận tiền. Sau khi chuyển khoản, Thủ quỹ sẽ xác nhận trạng thái trong ứng dụng.'}
        </p>
      </div>
    </Modal>
  );
};
