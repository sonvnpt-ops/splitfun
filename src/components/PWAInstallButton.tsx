import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Locale } from '../shared/types';
import { Modal } from './Modal';

export const PWAInstallButton: React.FC<{ locale?: Locale; compact?: boolean }> = ({
  locale = 'vi',
  compact = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="min-h-[44px] px-3.5 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-primary)] hover:bg-[var(--sf-primary-soft)] inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
      >
        <Download className="w-4 h-4" />
        {!compact && (locale === 'en' ? 'Install App' : 'Cài đặt App')}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[44px] px-3.5 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-primary)] hover:bg-[var(--sf-primary-soft)] inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-4 h-4" />
          {!compact && (locale === 'en' ? 'Install iOS' : 'Cài đặt iOS')}
        </button>
        {showIOSGuide && (
          <Modal
            title={locale === 'en' ? 'Install on iPhone / iPad' : 'Cài đặt trên iPhone / iPad'}
            onClose={() => setShowIOSGuide(false)}
          >
            <ol className="space-y-2 text-sm text-[var(--sf-ink)] list-decimal pl-5">
              <li>
                {locale === 'en'
                  ? 'Tap the Share button in Safari toolbar.'
                  : 'Nhấn nút Chia sẻ (Share) trên thanh công cụ Safari.'}
              </li>
              <li>
                {locale === 'en'
                  ? 'Scroll down and tap "Add to Home Screen".'
                  : 'Cuộn xuống và chọn "Thêm vào MH chính" (Add to Home Screen).'}
              </li>
            </ol>
          </Modal>
        )}
      </>
    );
  }

  return null;
};
