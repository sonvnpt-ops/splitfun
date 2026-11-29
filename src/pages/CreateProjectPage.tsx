import React, { useState } from 'react';
import { AlertCircle, ArrowLeft, Plus, X } from 'lucide-react';
import { api } from '../lib/api';
import type { Currency, Locale, ProjectCardDTO, ProjectStatus } from '../shared/types';

const DEFAULT_CATEGORIES = [
  'Di chuyển',
  'Ăn uống',
  'Lưu trú',
  'Vui chơi/tham quan',
  'Mua sắm',
  'Chi phí khác',
];

interface CreateProjectPageProps {
  existingProjects: ProjectCardDTO[];
  locale: Locale;
  onCancel: () => void;
  onCreated: (projectId: string) => void;
  onToast: (msg: string) => void;
}

export const CreateProjectPage: React.FC<CreateProjectPageProps> = ({
  existingProjects,
  locale,
  onCancel,
  onCreated,
  onToast,
}) => {
  const [mode, setMode] = useState<'blank' | 'clone'>('blank');
  const [cloneSourceId, setCloneSourceId] = useState(existingProjects[0]?.project.id ?? '');
  const [name, setName] = useState('');
  const [currency, setCurrency] = useState<Currency>('VND');
  const [status, setStatus] = useState<'preparing' | 'active'>('active');
  const [limitInput, setLimitInput] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [categories, setCategories] = useState<string[]>([...DEFAULT_CATEGORIES]);
  const [newCat, setNewCat] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isEn = locale === 'en';

  const handleModeChange = (next: 'blank' | 'clone') => {
    setMode(next);
    if (next === 'clone' && cloneSourceId) {
      const src = existingProjects.find((p) => p.project.id === cloneSourceId)?.project;
      if (src) {
        setCategories([...src.categories]);
        setCurrency(src.currency);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError(isEn ? 'Please enter a project name.' : 'Vui lòng nhập tên dự án.');
      return;
    }

    let expenseLimitMinor: number | null = null;
    if (limitInput.trim()) {
      const parsed = Number(limitInput.replace(/[^\d.]/g, ''));
      if (!parsed || parsed <= 0) {
        setError(isEn ? 'Expense limit must be greater than 0.' : 'Hạn mức phải lớn hơn 0.');
        return;
      }
      expenseLimitMinor = currency === 'USD' ? Math.round(parsed * 100) : Math.round(parsed);
    }

    setSubmitting(true);
    try {
      const res = await api.createProject({
        name: name.trim(),
        currency,
        status,
        expenseLimitMinor,
        startDate: startDate || null,
        endDate: endDate || null,
        categories,
        cloneFromProjectId: mode === 'clone' ? cloneSourceId : null,
      });
      onToast(isEn ? `Created "${res.project.name}"` : `Đã tạo dự án “${res.project.name}”`);
      onCreated(res.project.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lỗi tạo dự án');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Create Project' : 'Tạo dự án mới'}
        </h1>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          {isEn ? 'Cancel' : 'Hủy'}
        </button>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-6 space-y-5"
      >
        <div
          role="group"
          aria-label={isEn ? 'Creation mode' : 'Cách tạo'}
          className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] p-1"
        >
          <button
            type="button"
            aria-pressed={mode === 'blank'}
            onClick={() => handleModeChange('blank')}
            className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
              mode === 'blank'
                ? 'bg-[var(--sf-surface)] text-[var(--sf-ink)] shadow-xs'
                : 'text-[var(--sf-muted)]'
            }`}
          >
            {isEn ? 'Blank project' : 'Dự án trắng'}
          </button>
          <button
            type="button"
            disabled={existingProjects.length === 0}
            aria-pressed={mode === 'clone'}
            onClick={() => handleModeChange('clone')}
            className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 disabled:opacity-50 ${
              mode === 'clone'
                ? 'bg-[var(--sf-surface)] text-[var(--sf-ink)] shadow-xs'
                : 'text-[var(--sf-muted)]'
            }`}
          >
            {isEn ? 'Clone project' : 'Nhân bản dự án'}
          </button>
        </div>

        {mode === 'clone' && (
          <div>
            <label
              htmlFor="clone-src"
              className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
            >
              {isEn ? 'Clone template from' : 'Nhân bản từ dự án'}
            </label>
            <select
              id="clone-src"
              value={cloneSourceId}
              onChange={(e) => {
                setCloneSourceId(e.target.value);
                const src = existingProjects.find((p) => p.project.id === e.target.value)?.project;
                if (src) {
                  setCategories([...src.categories]);
                  setCurrency(src.currency);
                }
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
            >
              {existingProjects.map((p) => (
                <option key={p.project.id} value={p.project.id}>
                  {p.project.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-[var(--sf-muted)] mt-1.5">
              {isEn
                ? 'Copies categories and role configuration only. No members or financial data are copied.'
                : 'Chỉ sao chép danh mục chi phí và cấu hình vai trò. Không sao chép thành viên hoặc dữ liệu tài chính.'}
            </p>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-300 dark:border-red-800 bg-[var(--sf-neg-soft)] p-3 text-sm text-[var(--sf-neg)] flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label htmlFor="p-name" className="block text-sm font-semibold text-[var(--sf-ink)] mb-1">
            {isEn ? 'Project name' : 'Tên dự án'}
          </label>
          <input
            id="p-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={isEn ? 'e.g. Nha Trang Trip 08/2027' : 'Ví dụ: Nha Trang 08/2027'}
            className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <span className="block text-sm font-semibold text-[var(--sf-ink)] mb-1">
              {isEn ? 'Currency (1 per project)' : 'Tiền tệ (cố định theo dự án)'}
            </span>
            <div className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1">
              {(['VND', 'USD'] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  aria-pressed={currency === cur}
                  onClick={() => setCurrency(cur)}
                  className={`min-h-[36px] px-4 rounded-lg text-sm font-semibold ${
                    currency === cur
                      ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                      : 'text-[var(--sf-muted)]'
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="p-limit"
              className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
            >
              {isEn ? `Per-expense limit (${currency})` : `Hạn mức mỗi khoản (${currency})`}
            </label>
            <input
              id="p-limit"
              type="text"
              inputMode="decimal"
              value={limitInput}
              onChange={(e) => setLimitInput(e.target.value)}
              placeholder={isEn ? 'Unlimited' : 'Không giới hạn'}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] num"
            />
          </div>
        </div>

        <div>
          <span className="block text-sm font-semibold text-[var(--sf-ink)] mb-1">
            {isEn ? 'Initial status' : 'Trạng thái ban đầu'}
          </span>
          <div className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1">
            {(
              [
                ['preparing', isEn ? 'Preparing' : 'Chuẩn bị'],
                ['active', isEn ? 'Active' : 'Đang hoạt động'],
              ] as const
            ).map(([st, label]) => (
              <button
                key={st}
                type="button"
                aria-pressed={status === st}
                onClick={() => setStatus(st)}
                className={`min-h-[36px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
                  status === st
                    ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                    : 'text-[var(--sf-muted)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="p-start"
              className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
            >
              {isEn ? 'Start date (optional)' : 'Ngày bắt đầu (tùy chọn)'}
            </label>
            <input
              id="p-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
            />
          </div>
          <div>
            <label
              htmlFor="p-end"
              className="block text-sm font-semibold text-[var(--sf-ink)] mb-1"
            >
              {isEn ? 'End date (optional)' : 'Ngày kết thúc (tùy chọn)'}
            </label>
            <input
              id="p-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
            />
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-semibold text-[var(--sf-ink)]">
            {isEn ? 'Expense categories' : 'Danh mục chi phí'}
          </span>
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <span
                key={cat}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--sf-ink)]"
              >
                {cat}
                {categories.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Xóa ${cat}`}
                    onClick={() => setCategories(categories.filter((c) => c !== cat))}
                    className="text-[var(--sf-muted)] hover:text-[var(--sf-neg)]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <input
              type="text"
              value={newCat}
              onChange={(e) => setNewCat(e.target.value)}
              placeholder={isEn ? 'Add custom category' : 'Thêm danh mục riêng'}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
            />
            <button
              type="button"
              onClick={() => {
                const v = newCat.trim();
                if (v && !categories.includes(v)) {
                  setCategories([...categories, v]);
                  setNewCat('');
                }
              }}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              {isEn ? 'Add' : 'Thêm'}
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-[var(--sf-border)] space-y-3">
          <p className="text-xs text-[var(--sf-muted)]">
            {isEn
              ? 'You will default to both Project Owner and Treasurer. Remember to designate a trusted Admin if managing a shared fund.'
              : 'Bạn sẽ mặc định là Chủ dự án và Thủ quỹ. Gợi ý: hãy chỉ định thêm một Quản trị viên đáng tin cậy nếu dự án có quỹ chung.'}
          </p>
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold hover:brightness-110 disabled:opacity-50"
          >
            {isEn ? 'Create Project' : 'Tạo dự án'}
          </button>
        </div>
      </form>
    </div>
  );
};
