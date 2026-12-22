import React, { useState } from 'react';
import { CheckCircle2, ImagePlus, X } from 'lucide-react';
import { api } from '../lib/api';
import { processImageFile } from '../lib/imageUtils';
import type { FeedbackType, Locale } from '../shared/types';

interface FeedbackPageProps {
  locale: Locale;
  isOffline: boolean;
  onToast: (msg: string) => void;
}

export const FeedbackPage: React.FC<FeedbackPageProps> = ({
  locale,
  isOffline,
  onToast,
}) => {
  const [type, setType] = useState<FeedbackType>('suggestion');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<string[]>([]);
  const [err, setErr] = useState('');
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const isEn = locale === 'en';

  const handlePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErr('');
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    const next: string[] = [];
    for (const f of files) {
      if (attachments.length + next.length >= 3) {
        setErr(isEn ? 'Maximum 3 attachments' : 'Tối đa 3 ảnh đính kèm');
        break;
      }
      try {
        const proc = await processImageFile(f, 'receipt');
        next.push(proc.dataUrl);
      } catch (e2) {
        setErr(e2 instanceof Error ? e2.message : 'Lỗi xử lý ảnh');
      }
    }
    if (next.length) setAttachments((prev) => [...prev, ...next]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    if (!body.trim()) {
      setErr(isEn ? 'Please enter your feedback or bug report.' : 'Vui lòng nhập mô tả góp ý hoặc lỗi.');
      return;
    }
    setSending(true);
    try {
      const res = await api.submitFeedback({ type, body: body.trim(), attachments });
      setSubmittedCode(res.feedback.code);
      setBody('');
      setAttachments([]);
      onToast(isEn ? `Feedback submitted (${res.feedback.code})` : `Đã gửi phản hồi (${res.feedback.code})`);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Lỗi gửi phản hồi');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Send Feedback' : 'Gửi phản hồi'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Share suggestions or report bugs. You will receive a reference code.'
            : 'Gửi góp ý hoặc báo lỗi trực tiếp cho đội ngũ phát triển.'}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4"
      >
        <div className="inline-flex rounded-xl border border-[var(--sf-border)] p-1">
          {(
            [
              ['suggestion', isEn ? 'Suggestion' : 'Góp ý'],
              ['bug', isEn ? 'Bug report' : 'Báo lỗi'],
              ['other', isEn ? 'Other' : 'Khác'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={type === k}
              onClick={() => setType(k)}
              className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
                type === k
                  ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                  : 'text-[var(--sf-muted)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div>
          <label htmlFor="fb-body" className="block text-sm font-semibold mb-1">
            {isEn ? 'Description' : 'Mô tả chi tiết'}
          </label>
          <textarea
            id="fb-body"
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={
              isEn ? 'Describe what happened or what you would like to see...' : 'Nhập nội dung góp ý hoặc mô tả lỗi...'
            }
            className="w-full p-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
          />
        </div>

        {err && <p className="text-xs text-[var(--sf-neg)]">{err}</p>}

        <div className="flex flex-wrap items-center gap-3">
          {attachments.map((src, idx) => (
            <div
              key={idx}
              className="relative w-16 h-16 rounded-xl border border-[var(--sf-border)] overflow-hidden"
            >
              <img src={src} alt={`Đính kèm ${idx + 1}`} className="w-full h-full object-cover" />
              <button
                type="button"
                aria-label="Xóa ảnh"
                onClick={() => setAttachments(attachments.filter((_, i) => i !== idx))}
                className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-950/75 text-white flex items-center justify-center"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
          {attachments.length < 3 && (
            <label className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[var(--sf-surface-subtle)]">
              <ImagePlus className="w-4 h-4" />
              {isEn ? 'Attach images (max 3, 5 MB)' : 'Đính kèm ảnh (tối đa 3, 5 MB)'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
                multiple
                hidden
                onChange={handlePick}
              />
            </label>
          )}
        </div>

        <button
          type="submit"
          disabled={sending || isOffline}
          className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold disabled:opacity-50"
        >
          {sending ? (isEn ? 'Submitting...' : 'Đang gửi...') : isEn ? 'Submit Feedback' : 'Gửi phản hồi'}
        </button>
      </form>

      {submittedCode && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-[var(--sf-pos-soft)] p-4 text-sm text-[var(--sf-pos)] flex items-center gap-2.5"
        >
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <span>
            {isEn ? 'Your feedback reference code: ' : 'Mã phản hồi của bạn: '}
            <strong className="num">{submittedCode}</strong>
          </span>
        </div>
      )}
    </div>
  );
};
