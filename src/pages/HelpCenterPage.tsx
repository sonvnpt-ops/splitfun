import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Locale } from '../shared/types';

const CHAPTERS = {
  vi: [
    {
      title: 'Tạo dự án',
      body: 'Chọn Tạo dự án, nhập tên chuyến đi/sự kiện, loại tiền tệ (VND hoặc USD), danh mục chi phí và hạn mức mỗi khoản nếu cần. Người tạo mặc định là Chủ dự án kiêm Thủ quỹ.',
      visual: 'project',
    },
    {
      title: 'Mời thành viên',
      body: 'Vào mục Thành viên, chọn Mời bằng QR để lấy mã mời riêng của dự án. Thành viên quét QR, đăng nhập và gửi yêu cầu tham gia; Chủ dự án hoặc Quản trị viên sẽ duyệt.',
      visual: 'invite',
    },
    {
      title: 'Nhập khoản chi',
      body: 'Chọn Thêm khoản chi, điền nội dung, số tiền, người thanh toán và danh sách người chịu chi. Người thanh toán bắt buộc nằm trong danh sách chịu chi; chi phí được chia đều tự động.',
      visual: 'expense',
    },
    {
      title: 'Quản lý quỹ và tạm ứng',
      body: 'Thủ quỹ ghi nhận các khoản Tạm ứng, Nộp tiền hoặc Hoàn tiền kèm ghi chú bắt buộc. Tạm ứng là nghiệp vụ quỹ riêng, tự động cấn trừ vào quyết toán cuối cùng.',
      visual: 'fund',
    },
    {
      title: 'Theo dõi tài chính',
      body: 'Dashboard và Tài chính của tôi hiển thị số đã chi, số phải chịu, tỷ trọng theo danh mục và tiến độ quyết toán theo thời gian thực.',
      visual: 'chart',
    },
    {
      title: 'Quyết toán',
      body: 'Hệ thống tính sẵn số tiền từng người cần chuyển hoặc được nhận. Các thành viên chuyển khoản bên ngoài bằng QR cá nhân, sau đó Thủ quỹ bấm Xác nhận thanh toán.',
      visual: 'settle',
    },
    {
      title: 'Kết thúc dự án',
      body: 'Chủ dự án chuyển trạng thái sang Đã kết thúc để khóa thêm/sửa/xóa khoản chi và giao dịch quỹ. Vẫn có thể xác nhận thanh toán quyết toán hoặc mở lại dự án khi cần.',
      visual: 'end',
    },
  ],
  en: [
    {
      title: 'Create a Project',
      body: 'Choose Create Project, enter trip/event name, currency (VND or USD), categories, and optional per-expense limit. The creator starts as both Project Owner and Treasurer.',
      visual: 'project',
    },
    {
      title: 'Invite Members',
      body: 'Open Members and select Invite via QR. Guests sign in, submit a join request, and the Owner or Admin approves them.',
      visual: 'invite',
    },
    {
      title: 'Record Expenses',
      body: 'Select Add Expense, enter description, amount, payer, and participants. Payers must be in participants; costs are split equally.',
      visual: 'expense',
    },
    {
      title: 'Manage Fund & Advances',
      body: 'The Treasurer logs Advances, Deposits, and Refunds with mandatory notes. Advances are automatically offset in final settlement.',
      visual: 'fund',
    },
    {
      title: 'Track Finances',
      body: 'Dashboard and My Finance show paid amounts, shares owed, category breakdowns, and live settlement progress.',
      visual: 'chart',
    },
    {
      title: 'Settle Up',
      body: 'Transfer outside the app using personal payment QR codes, then the Treasurer confirms each member’s settlement status.',
      visual: 'settle',
    },
    {
      title: 'End Project',
      body: 'The Owner can end the project to lock expenses and fund transactions while still allowing settlement confirmations or reopening.',
      visual: 'end',
    },
  ],
};

const GuideDiagram: React.FC<{ kind: string }> = ({ kind }) => (
  <svg
    viewBox="0 0 360 120"
    role="img"
    aria-hidden="true"
    className="w-full h-32 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)]"
  >
    <rect x="24" y="24" width="120" height="72" rx="12" fill="var(--sf-surface)" stroke="var(--sf-border)" />
    <rect x="40" y="42" width="64" height="10" rx="5" fill="var(--sf-primary)" opacity="0.85" />
    <rect x="40" y="62" width="88" height="8" rx="4" fill="var(--sf-muted)" opacity="0.3" />
    <path d="M164 60h32" stroke="var(--sf-primary)" strokeWidth="3" strokeLinecap="round" />
    <path d="M190 52l8 8-8 8" fill="none" stroke="var(--sf-primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <rect x="216" y="24" width="120" height="72" rx="12" fill="var(--sf-surface)" stroke="var(--sf-primary)" />
    <circle cx="250" cy="60" r="16" fill="var(--sf-primary-soft)" />
    <text x="276" y="64" fontSize="13" fontWeight="600" fill="var(--sf-ink)">
      {kind.toUpperCase()}
    </text>
  </svg>
);

export const HelpCenterPage: React.FC<{ locale: Locale }> = ({ locale }) => {
  const [step, setStep] = useState(0);
  const isEn = locale === 'en';
  const list = CHAPTERS[isEn ? 'en' : 'vi'];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Help Center' : 'Hướng dẫn sử dụng'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)]">
          {isEn
            ? 'Step-by-step workflow from creating a project to settling up.'
            : 'Hướng dẫn theo trình tự sử dụng từ tạo dự án đến khi quyết toán.'}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)] overflow-hidden">
          {list.map((ch, idx) => (
            <button
              key={ch.title}
              type="button"
              aria-current={step === idx ? 'step' : undefined}
              onClick={() => setStep(idx)}
              className={`w-full px-4 py-3.5 text-left text-sm font-medium transition-colors min-h-[48px] flex items-center gap-3 ${
                step === idx
                  ? 'bg-[var(--sf-primary-soft)] text-[var(--sf-primary)] font-semibold'
                  : 'text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)]'
              }`}
            >
              <span className="num text-xs w-5 text-[var(--sf-muted)]">0{idx + 1}.</span>
              <span>{ch.title}</span>
            </button>
          ))}
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-6 space-y-4">
          <div className="text-xs font-semibold text-[var(--sf-primary)]">
            {isEn ? `Step ${step + 1} of ${list.length}` : `Bước ${step + 1} / ${list.length}`}
          </div>
          <h2 className="text-xl font-bold text-[var(--sf-ink)]">{list[step].title}</h2>
          <p className="text-sm text-[var(--sf-ink)] leading-relaxed">{list[step].body}</p>
          <GuideDiagram kind={list[step].visual} />

          <div className="flex items-center justify-between pt-2 border-t border-[var(--sf-border)]">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => setStep((s) => s - 1)}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold disabled:opacity-45 inline-flex items-center gap-1.5"
            >
              <ChevronLeft className="w-4 h-4" />
              {isEn ? 'Previous' : 'Trước'}
            </button>
            <button
              type="button"
              disabled={step === list.length - 1}
              onClick={() => setStep((s) => s + 1)}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold disabled:opacity-45 inline-flex items-center gap-1.5"
            >
              {isEn ? 'Next' : 'Tiếp theo'}
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
