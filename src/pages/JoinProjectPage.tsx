import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2, QrCode } from 'lucide-react';
import { api } from '../lib/api';
import type { Currency, Locale, ProjectStatus } from '../shared/types';

interface JoinProjectPageProps {
  token: string;
  locale: Locale;
  onBack: () => void;
  onOpenProject: (projectId: string) => void;
  onToast: (msg: string) => void;
}

export const JoinProjectPage: React.FC<JoinProjectPageProps> = ({
  token,
  locale,
  onBack,
  onOpenProject,
  onToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{
    project: {
      id: string;
      name: string;
      status: ProjectStatus;
      currency: Currency;
      ownerName: string;
      memberCount: number;
    };
    alreadyMember: boolean;
    hasPendingRequest: boolean;
  } | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const isEn = locale === 'en';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .previewJoin(token)
      .then((res) => {
        if (active) setInfo(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Mã mời không hợp lệ');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleRequestJoin = async () => {
    setError(null);
    try {
      await api.submitJoin(token);
      setSubmitted(true);
      onToast(isEn ? 'Join request sent' : 'Đã gửi yêu cầu tham gia');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi yêu cầu');
    }
  };

  return (
    <div className="space-y-5 max-w-lg">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Join Project' : 'Tham gia dự án'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn ? 'Invited via project QR code' : 'Bạn vừa mở liên kết từ mã QR mời'}
          </p>
        </div>
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          {isEn ? 'Back' : 'Quay lại'}
        </button>
      </div>

      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-6 space-y-4">
        {loading ? (
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn ? 'Checking invite link...' : 'Đang kiểm tra mã mời...'}
          </p>
        ) : error && !info ? (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 text-[var(--sf-neg)]">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-sm">{error}</p>
                <p className="text-xs text-[var(--sf-muted)] mt-1">
                  {isEn
                    ? 'Ask the Project Owner to generate a new invite QR.'
                    : 'Hãy nhờ Chủ dự án gửi mã QR mới.'}
                </p>
              </div>
            </div>
          </div>
        ) : info ? (
          <>
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-[var(--sf-primary-soft)] text-[var(--sf-primary)] flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--sf-ink)]">{info.project.name}</h2>
                <p className="text-xs text-[var(--sf-muted)]">
                  {isEn ? 'Owner' : 'Chủ dự án'}: {info.project.ownerName} · {info.project.memberCount}{' '}
                  {isEn ? 'members' : 'thành viên'} · {info.project.currency}
                </p>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-xl border border-red-300 dark:border-red-800 bg-[var(--sf-neg-soft)] p-3 text-sm text-[var(--sf-neg)]"
              >
                {error}
              </div>
            )}

            {info.alreadyMember ? (
              <button
                type="button"
                onClick={() => onOpenProject(info.project.id)}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
              >
                {isEn ? 'Open Project' : 'Mở dự án ngay'}
              </button>
            ) : info.project.status === 'ended' ? (
              <p className="text-sm text-[var(--sf-neg)] font-semibold">
                {isEn
                  ? 'This project has ended and no longer accepts new members.'
                  : 'Dự án đã kết thúc, không nhận thêm thành viên mới.'}
              </p>
            ) : info.hasPendingRequest || submitted ? (
              <div className="rounded-xl bg-[var(--sf-primary-soft)] p-4 text-sm text-[var(--sf-primary)] flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    {isEn
                      ? 'Pending approval from Owner or Admin'
                      : 'Đang chờ Chủ dự án hoặc Quản trị viên duyệt'}
                  </p>
                  <p className="text-xs opacity-80 mt-0.5">
                    {isEn
                      ? 'Duplicate requests are automatically rejected.'
                      : 'Yêu cầu tham gia trùng lặp sẽ tự động bị từ chối.'}
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleRequestJoin}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110"
              >
                {isEn ? 'Send Join Request' : 'Gửi yêu cầu tham gia'}
              </button>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
};
