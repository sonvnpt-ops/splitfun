import React, { useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { api } from '../lib/api';
import { formatDateTime, formatMoney } from '../lib/format';
import type { Locale, ProjectDetailDTO, ProjectStatus } from '../shared/types';

interface ProjectSettingsPageProps {
  detail: ProjectDetailDTO;
  locale: Locale;
  isOffline: boolean;
  onRefresh: () => void;
  onCloneProject: () => void;
  onToast: (msg: string) => void;
}

export const ProjectSettingsPage: React.FC<ProjectSettingsPageProps> = ({
  detail,
  locale,
  isOffline,
  onRefresh,
  onCloneProject,
  onToast,
}) => {
  const isEn = locale === 'en';
  const { project, backups, expenses, settlementPayments } = detail;
  const isOwner = detail.myRole === 'owner';
  const isUsd = project.currency === 'USD';

  const [tab, setTab] = useState<'info' | 'status' | 'backup' | 'delete'>('info');
  const [name, setName] = useState(project.name);
  const [limitText, setLimitText] = useState(() => {
    if (project.expenseLimitMinor === null) return '';
    return isUsd ? (project.expenseLimitMinor / 100).toFixed(2) : String(project.expenseLimitMinor);
  });
  const [categories, setCategories] = useState<string[]>([...project.categories]);
  const [newCat, setNewCat] = useState('');
  const [limitWarningCount, setLimitWarningCount] = useState<number | null>(null);

  const [endModal, setEndModal] = useState(false);
  const [restoreStep, setRestoreStep] = useState<{ backupId: string; step: 1 | 2 } | null>(null);
  const [deleteStep, setDeleteStep] = useState<0 | 1 | 2>(0);
  const [deleteChecked, setDeleteChecked] = useState(false);
  const [deleteConfirmName, setDeleteConfirmName] = useState('');

  if (!isOwner) {
    return (
      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-8 text-center">
        <h1 className="text-xl font-bold text-[var(--sf-ink)]">
          {isEn ? 'Project Settings' : 'Cài đặt dự án'}
        </h1>
        <p className="text-sm text-[var(--sf-muted)] mt-2">
          {isEn
            ? 'Only the Project Owner can modify project settings.'
            : 'Chỉ Chủ dự án mới có quyền chỉnh sửa cài đặt dự án.'}
        </p>
      </div>
    );
  }

  const handleSaveInfo = async () => {
    if (!name.trim()) {
      onToast(isEn ? 'Project name is required' : 'Tên dự án không được để trống');
      return;
    }
    let expenseLimitMinor: number | null = null;
    if (limitText.trim()) {
      const n = Number(limitText.replace(/[^\d.]/g, ''));
      if (!n || n <= 0) {
        onToast(isEn ? 'Limit must be greater than 0' : 'Hạn mức phải lớn hơn 0');
        return;
      }
      expenseLimitMinor = isUsd ? Math.round(n * 100) : Math.round(n);
    }

    try {
      const res = await api.updateProjectSettings(project.id, {
        name: name.trim(),
        expenseLimitMinor,
        categories,
      });
      setLimitWarningCount(res.overLimitCount > 0 ? res.overLimitCount : null);
      onToast(isEn ? 'Settings saved' : 'Đã lưu cài đặt dự án');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi lưu cài đặt');
    }
  };

  const handleChangeStatus = async (status: ProjectStatus) => {
    try {
      await api.changeProjectStatus(project.id, status);
      setEndModal(false);
      onToast(
        status === 'ended'
          ? isEn
            ? 'Project ended; expenses locked'
            : 'Đã kết thúc dự án và khóa khoản chi'
          : isEn
          ? 'Project status updated'
          : 'Đã cập nhật trạng thái dự án'
      );
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi đổi trạng thái');
    }
  };

  const handleCreateBackup = async () => {
    try {
      await api.createBackup(project.id, `Sao lưu ${new Date().toLocaleTimeString('vi-VN')}`);
      onToast(isEn ? 'Backup created' : 'Đã tạo bản sao lưu tài chính');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi tạo sao lưu');
    }
  };

  const handleRestoreBackup = async () => {
    if (!restoreStep) return;
    try {
      await api.restoreBackup(project.id, restoreStep.backupId);
      setRestoreStep(null);
      onToast(isEn ? 'Financial data restored' : 'Đã khôi phục dữ liệu tài chính');
      onRefresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi khôi phục');
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Project Settings' : 'Cài đặt dự án'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {isEn ? 'Project Owner only' : 'Chỉ Chủ dự án'} · {project.name}
          </p>
        </div>
        <span
          className={`text-sm font-semibold ${
            project.status === 'ended' ? 'text-[var(--sf-neg)]' : 'text-[var(--sf-pos)]'
          }`}
        >
          {project.status === 'preparing'
            ? isEn
              ? 'Preparing'
              : 'Chuẩn bị'
            : project.status === 'active'
            ? isEn
              ? 'Active'
              : 'Đang hoạt động'
            : isEn
            ? 'Ended'
            : 'Đã kết thúc'}
        </span>
      </div>

      <div
        role="group"
        aria-label="Nhóm cài đặt"
        className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1 overflow-x-auto max-w-full"
      >
        {(
          [
            ['info', isEn ? 'General' : 'Thông tin'],
            ['status', isEn ? 'Status' : 'Trạng thái'],
            ['backup', isEn ? 'Backups' : 'Sao lưu'],
            ['delete', isEn ? 'Delete Project' : 'Xóa dự án'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={tab === k}
            onClick={() => setTab(k)}
            className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
              tab === k
                ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                : 'text-[var(--sf-muted)] hover:text-[var(--sf-ink)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-5 space-y-4">
        {tab === 'info' && (
          <>
            <div>
              <label htmlFor="cfg-name" className="block text-sm font-semibold mb-1">
                {isEn ? 'Project name' : 'Tên dự án'}
              </label>
              <input
                id="cfg-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
              />
            </div>

            <div>
              <label htmlFor="cfg-limit" className="block text-sm font-semibold mb-1">
                {isEn
                  ? `Per-expense limit (${project.currency})`
                  : `Hạn mức mỗi khoản chi (${project.currency})`}
              </label>
              <input
                id="cfg-limit"
                type="text"
                inputMode="decimal"
                value={limitText}
                onChange={(e) => setLimitText(e.target.value)}
                placeholder={isEn ? 'Unlimited' : 'Không giới hạn'}
                className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)] num"
              />
              <p className="text-xs text-[var(--sf-muted)] mt-1">
                {isEn
                  ? 'Changes apply to new expenses only (existing expenses remain intact).'
                  : 'Thay đổi hạn mức chỉ áp dụng cho khoản chi mới.'}
              </p>
            </div>

            {limitWarningCount !== null && limitWarningCount > 0 && (
              <div className="rounded-xl bg-[var(--sf-warn-soft)] p-3 text-sm text-[var(--sf-warn)] flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {isEn
                    ? `${limitWarningCount} existing expense(s) exceed the new limit; they remain unaffected.`
                    : `Có ${limitWarningCount} khoản chi hiện vượt hạn mức mới, các khoản này không bị ảnh hưởng.`}
                </span>
              </div>
            )}

            <div className="space-y-2">
              <span className="block text-sm font-semibold">
                {isEn ? 'Categories' : 'Danh mục chi phí'}
              </span>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <span
                    key={c}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] px-2.5 py-1 text-xs font-medium"
                  >
                    {c}
                    {categories.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setCategories(categories.filter((x) => x !== c))}
                        className="text-[var(--sf-muted)] hover:text-[var(--sf-neg)]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value)}
                  placeholder={isEn ? 'Add category' : 'Thêm danh mục'}
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm"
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
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  {isEn ? 'Add' : 'Thêm'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5 pt-2">
              <button
                type="button"
                disabled={isOffline}
                onClick={handleSaveInfo}
                className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold disabled:opacity-50"
              >
                {isEn ? 'Save Settings' : 'Lưu cài đặt'}
              </button>
              <button
                type="button"
                disabled={isOffline}
                onClick={onCloneProject}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-2"
              >
                <Copy className="w-4 h-4" />
                {isEn ? 'Clone Project' : 'Nhân bản dự án'}
              </button>
            </div>
          </>
        )}

        {tab === 'status' && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-ink)]">
              {isEn
                ? 'Choose the current lifecycle status for this project. Ending a project locks all expenses and fund transactions and blocks new members, while settlement confirmations and reminders remain available.'
                : 'Chọn trạng thái hiện tại cho dự án. Khi kết thúc dự án: khóa thêm/sửa/xóa khoản chi và giao dịch quỹ, không nhận thêm thành viên; vẫn xem được báo cáo, xác nhận thanh toán và gửi nhắc quyết toán.'}
            </p>

            {project.status === 'ended' && settlementPayments.length > 0 && (
              <p className="text-xs text-[var(--sf-warn)]">
                {isEn
                  ? `Note: ${settlementPayments.length} member(s) already have confirmed settlement payments.`
                  : `Lưu ý: Đã có ${settlementPayments.length} thành viên được xác nhận thanh toán quyết toán.`}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    key: 'preparing' as const,
                    label: isEn ? 'Preparing' : 'Chuẩn bị',
                    desc: isEn
                      ? 'Planning & inviting members before the trip'
                      : 'Lên kế hoạch & mời thành viên trước chuyến đi',
                  },
                  {
                    key: 'active' as const,
                    label: isEn ? 'Active' : 'Đang hoạt động',
                    desc: isEn
                      ? 'Recording expenses, advances, and splits'
                      : 'Ghi nhận khoản chi, quỹ tạm ứng và chia tiền',
                  },
                  {
                    key: 'ended' as const,
                    label: isEn ? 'Ended' : 'Đã kết thúc',
                    desc: isEn
                      ? 'Locks expenses; settle final balances'
                      : 'Khóa khoản chi để đối chiếu và quyết toán',
                  },
                ] as const
              ).map((item) => {
                const isCurrent = project.status === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    disabled={isOffline || isCurrent}
                    aria-pressed={isCurrent}
                    onClick={() => {
                      if (item.key === 'ended') {
                        setEndModal(true);
                      } else {
                        handleChangeStatus(item.key);
                      }
                    }}
                    className={`text-left rounded-xl border p-4 transition-colors ${
                      isCurrent
                        ? 'border-[var(--sf-primary)] bg-[var(--sf-primary-soft)]'
                        : 'border-[var(--sf-border)] hover:bg-[var(--sf-surface-subtle)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--sf-ink)]">{item.label}</span>
                      {isCurrent && (
                        <span className="text-[11px] font-semibold text-[var(--sf-primary)]">
                          {isEn ? 'Current' : 'Hiện tại'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--sf-muted)] mt-1">{item.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'backup' && (
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn
                ? 'Manual financial backups only (expenses, fund transactions, settlement status). Max 5 backups; creating a 6th removes the oldest.'
                : 'Chỉ sao lưu dữ liệu tài chính (khoản chi, giao dịch quỹ, trạng thái quyết toán). Tối đa 5 bản; bản thứ 6 tự xóa bản cũ nhất.'}
            </p>

            {backups.length === 0 ? (
              <p className="text-sm text-[var(--sf-muted)] py-3">
                {isEn ? 'No backups yet.' : 'Chưa có bản sao lưu nào.'}
              </p>
            ) : (
              <div className="divide-y divide-[var(--sf-border)] border-t border-b border-[var(--sf-border)]">
                {backups.map((bk) => (
                  <div key={bk.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[var(--sf-ink)]">{bk.label}</div>
                      <div className="text-xs text-[var(--sf-muted)]">
                        {formatDateTime(bk.createdAt, locale)} · {bk.payload.expenses.length}{' '}
                        {isEn ? 'expenses' : 'khoản chi'}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isOffline}
                      onClick={() => setRestoreStep({ backupId: bk.id, step: 1 })}
                      className="min-h-[44px] px-3.5 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-4 h-4" />
                      {isEn ? 'Restore' : 'Khôi phục'}
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={isOffline}
              onClick={handleCreateBackup}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
            >
              {isEn
                ? `Create Backup${backups.length >= 5 ? ' (replaces oldest)' : ''}`
                : `Tạo bản sao lưu${backups.length >= 5 ? ' (xóa bản cũ nhất)' : ''}`}
            </button>
          </div>
        )}

        {tab === 'delete' && (
          <div className="space-y-4">
            {project.deleteRequestedAt ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-[var(--sf-neg-soft)] p-3.5 text-sm text-[var(--sf-neg)]">
                  {isEn
                    ? 'Project is pending deletion and will be permanently erased after 7 days.'
                    : 'Dự án đang ở trạng thái chờ xóa 7 ngày trước khi bị xóa vĩnh viễn.'}
                </div>
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={async () => {
                    await api.restoreDeleteProject(project.id);
                    onToast(isEn ? 'Project restored' : 'Đã khôi phục dự án');
                    onRefresh();
                  }}
                  className="min-h-[44px] px-5 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
                >
                  {isEn ? 'Restore Project' : 'Khôi phục dự án'}
                </button>
              </div>
            ) : (
              <>
                <p className="text-sm text-[var(--sf-muted)]">
                  {isEn
                    ? 'Deleting a project places it in a 7-day pending state before permanent removal.'
                    : 'Yêu cầu xóa sẽ chuyển dự án sang trạng thái chờ xóa trong 7 ngày (có thể khôi phục trong thời gian này).'}
                </p>
                <button
                  type="button"
                  disabled={isOffline}
                  onClick={() => setDeleteStep(1)}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)] hover:bg-[var(--sf-neg-soft)] inline-flex items-center gap-2"
                >
                  <Trash2 className="w-4 h-4" />
                  {isEn ? 'Request Project Deletion' : 'Yêu cầu xóa dự án'}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* End Project Modal */}
      {endModal && (
        <Modal
          title={isEn ? 'End Project?' : 'Kết thúc dự án?'}
          onClose={() => setEndModal(false)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-muted)]">
              {isEn
                ? `All ${expenses.length} expenses will be locked automatically. You can still confirm settlements or reopen the project later.`
                : `Toàn bộ ${expenses.length} khoản chi và quỹ sẽ bị khóa. Bạn vẫn có thể xác nhận quyết toán hoặc mở lại dự án sau này.`}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEndModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                onClick={() => handleChangeStatus('ended')}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
              >
                {isEn ? 'Confirm End' : 'Kết thúc'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* 2-Step Restore Backup Modal */}
      {restoreStep && (
        <Modal
          title={
            restoreStep.step === 1
              ? isEn
                ? 'Restore Backup (1/2)'
                : 'Khôi phục bản sao lưu (1/2)'
              : isEn
              ? 'Final Confirmation (2/2)'
              : 'Xác nhận lần 2 (2/2)'
          }
          onClose={() => setRestoreStep(null)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-ink)]">
              {restoreStep.step === 1
                ? isEn
                  ? 'This will overwrite ALL current expenses, fund transactions, and settlement confirmations. Members, receipts, Activity Logs, and settings are unaffected.'
                  : 'Thao tác này sẽ GHI ĐÈ toàn bộ khoản chi, tạm ứng/nộp/hoàn tiền và xác nhận quyết toán hiện tại. Thành viên, chứng từ, Activity Log và cấu hình dự án không bị ảnh hưởng.'
                : isEn
                ? 'This overwrite cannot be undone. Proceed with restoring?'
                : 'Thao tác ghi đè không thể hoàn tác. Bạn chắc chắn muốn khôi phục?'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestoreStep(null)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                onClick={() =>
                  restoreStep.step === 1
                    ? setRestoreStep({ ...restoreStep, step: 2 })
                    : handleRestoreBackup()
                }
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
              >
                {restoreStep.step === 1
                  ? isEn
                    ? 'Continue'
                    : 'Tiếp tục'
                  : isEn
                  ? 'Overwrite Data'
                  : 'Ghi đè dữ liệu'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* 2-Step Delete Project Modal */}
      {deleteStep > 0 && (
        <Modal
          title={
            deleteStep === 1
              ? isEn
                ? 'Delete Project (1/2)'
                : 'Xóa dự án (1/2)'
              : isEn
              ? 'Confirm Project Name (2/2)'
              : 'Xác nhận tên dự án (2/2)'
          }
          onClose={() => {
            setDeleteStep(0);
            setDeleteChecked(false);
            setDeleteConfirmName('');
          }}
        >
          <div className="space-y-4">
            {deleteStep === 1 ? (
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={deleteChecked}
                  onChange={(e) => setDeleteChecked(e.target.checked)}
                  className="w-5 h-5 mt-0.5 accent-[var(--sf-primary)]"
                />
                <span>
                  {isEn
                    ? 'I understand the project will enter a 7-day pending deletion window and then be permanently erased.'
                    : 'Tôi hiểu dự án sẽ vào trạng thái chờ xóa 7 ngày rồi bị xóa vĩnh viễn.'}
                </span>
              </label>
            ) : (
              <div>
                <label htmlFor="del-confirm-name" className="block text-sm font-semibold mb-1">
                  {isEn
                    ? `Type "${project.name}" to confirm`
                    : `Nhập chính xác “${project.name}” để xác nhận`}
                </label>
                <input
                  id="del-confirm-name"
                  type="text"
                  value={deleteConfirmName}
                  onChange={(e) => setDeleteConfirmName(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)]"
                />
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteStep(0);
                  setDeleteChecked(false);
                  setDeleteConfirmName('');
                }}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                disabled={
                  deleteStep === 1 ? !deleteChecked : deleteConfirmName !== project.name
                }
                onClick={async () => {
                  if (deleteStep === 1) {
                    setDeleteStep(2);
                  } else {
                    await api.requestDeleteProject(project.id);
                    setDeleteStep(0);
                    onToast(isEn ? 'Project scheduled for deletion (7 days)' : 'Dự án chuyển sang chờ xóa 7 ngày');
                    onRefresh();
                  }
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-neg)] text-white text-sm font-semibold disabled:opacity-45"
              >
                {deleteStep === 1
                  ? isEn
                    ? 'Continue'
                    : 'Tiếp tục'
                  : isEn
                  ? 'Confirm Delete'
                  : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
