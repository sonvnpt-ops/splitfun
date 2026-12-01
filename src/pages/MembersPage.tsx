import React, { useState } from 'react';
import {
  Check,
  Copy,
  LogOut,
  QrCode,
  RefreshCw,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { PersonalQrModal, QrMatrixSvg } from '../components/QrCodeSvg';
import { UserAvatar } from '../components/UserAvatar';
import { api } from '../lib/api';
import { formatDateTime } from '../lib/format';
import type { Locale, ProjectDetailDTO } from '../shared/types';

interface MembersPageProps {
  detail: ProjectDetailDTO;
  currentUserId: string;
  locale: Locale;
  isOffline: boolean;
  onRefresh: () => void;
  onLeftProject: () => void;
  onToast: (msg: string) => void;
}

export const MembersPage: React.FC<MembersPageProps> = ({
  detail,
  currentUserId,
  locale,
  isOffline,
  onRefresh,
  onLeftProject,
  onToast,
}) => {
  const [tab, setTab] = useState<'members' | 'requests'>('members');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [newOwnerId, setNewOwnerId] = useState('');
  const [qrView, setQrView] = useState<{
    displayName: string;
    qrDataUrl: string | null;
    qrUpdatedAt: string | null;
  } | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const isEn = locale === 'en';
  const { project, members, joinRequests, balances } = detail;
  const isOwner = detail.myRole === 'owner';
  const canReviewJoin = detail.myRole === 'owner' || detail.myRole === 'admin';
  const activeMembers = members.filter((m) => m.status === 'active');

  const handleRoleChange = async (memberId: string, role: 'admin' | 'member') => {
    setErrMsg(null);
    try {
      await api.setMemberRole(project.id, memberId, role);
      onToast(isEn ? 'Updated member role' : 'Đã cập nhật vai trò');
      onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Lỗi phân quyền');
    }
  };

  const handleRemoveOrLeave = async (memberId: string, isSelf: boolean) => {
    setErrMsg(null);
    try {
      await api.removeMember(project.id, memberId);
      onToast(
        isSelf
          ? isEn
            ? 'Left project'
            : 'Bạn đã rời dự án'
          : isEn
          ? 'Removed member'
          : 'Đã xóa thành viên'
      );
      if (isSelf) onLeftProject();
      else onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Không thể thực hiện');
    }
  };

  const handleReview = async (reqId: string, decision: 'approve' | 'reject') => {
    setErrMsg(null);
    try {
      await api.reviewJoinRequest(project.id, reqId, decision);
      onToast(
        decision === 'approve'
          ? isEn
            ? 'Member approved'
            : 'Đã duyệt thành viên'
          : isEn
          ? 'Request rejected'
          : 'Đã từ chối yêu cầu'
      );
      onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Không thể xử lý yêu cầu');
    }
  };

  const handleOpenQr = async (memberId: string) => {
    try {
      const res = await api.getMemberQr(project.id, memberId);
      setQrView(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không tải được QR');
    }
  };

  const handleTransferOwnership = async () => {
    if (!newOwnerId) return;
    try {
      const res = await api.transferOwnership(project.id, newOwnerId);
      setShowTransferModal(false);
      onToast(
        res.stillTreasurer
          ? isEn
            ? 'Ownership transferred. Note: you are still Treasurer.'
            : 'Đã chuyển quyền sở hữu. Lưu ý: bạn vẫn đang là Thủ quỹ.'
          : isEn
          ? 'Ownership transferred'
          : 'Đã chuyển quyền sở hữu dự án'
      );
      onRefresh();
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Lỗi chuyển quyền');
    }
  };

  const inviteUrl = `${window.location.origin}/?join=${project.inviteToken}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[var(--sf-ink)]">
            {isEn ? 'Members' : 'Thành viên'}
          </h1>
          <p className="text-sm text-[var(--sf-muted)]">
            {activeMembers.length} {isEn ? 'active members' : 'thành viên đang hoạt động'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isOwner && !isOffline && (
            <button
              type="button"
              onClick={() => setShowInviteModal(true)}
              className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <QrCode className="w-4 h-4" />
              {isEn ? 'Invite via QR' : 'Mời bằng QR'}
            </button>
          )}
          {detail.myStatus === 'active' && !isOwner && !isOffline && (
            <button
              type="button"
              onClick={() => handleRemoveOrLeave(currentUserId, true)}
              className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)] hover:bg-[var(--sf-neg-soft)] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              {isEn ? 'Leave Project' : 'Rời dự án'}
            </button>
          )}
        </div>
      </div>

      {errMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-300 dark:border-red-800 bg-[var(--sf-neg-soft)] p-3.5 text-sm text-[var(--sf-neg)]"
        >
          {errMsg}
        </div>
      )}

      {canReviewJoin && (
        <div
          role="group"
          aria-label="Tab thành viên"
          className="inline-flex rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] p-1"
        >
          <button
            type="button"
            aria-pressed={tab === 'members'}
            onClick={() => setTab('members')}
            className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
              tab === 'members'
                ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                : 'text-[var(--sf-muted)]'
            }`}
          >
            {isEn ? `Members (${members.length})` : `Thành viên (${members.length})`}
          </button>
          <button
            type="button"
            aria-pressed={tab === 'requests'}
            onClick={() => setTab('requests')}
            className={`min-h-[38px] px-4 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 ${
              tab === 'requests'
                ? 'bg-[var(--sf-primary)] text-[var(--sf-on-primary)]'
                : 'text-[var(--sf-muted)]'
            }`}
          >
            {isEn
              ? `Requests (${joinRequests.length})`
              : `Yêu cầu (${joinRequests.length})`}
          </button>
        </div>
      )}

      {tab === 'members' || !canReviewJoin ? (
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)]">
          {members.map((m) => {
            const isM_Treasurer = m.userId === project.treasurerId;
            const bal = balances.find((b) => b.userId === m.userId);
            const hasObligation =
              bal && bal.netFinalMinor !== 0 && bal.status !== 'settled';
            const canRemove =
              isOwner &&
              m.status === 'active' &&
              m.role !== 'owner' &&
              !isM_Treasurer &&
              !hasObligation;

            const roleText =
              m.role === 'owner'
                ? isEn
                  ? 'Project Owner'
                  : 'Chủ dự án'
                : m.role === 'admin'
                ? isEn
                  ? 'Admin'
                  : 'Quản trị viên'
                : isEn
                ? 'Member'
                : 'Thành viên';

            return (
              <div key={m.userId} className="p-4 sm:px-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar name={m.displayName} avatarUrl={m.avatarUrl} />
                    <div className="min-w-0">
                      <div className="font-semibold text-[var(--sf-ink)] truncate">
                        {m.displayName}
                      </div>
                      <div className="text-xs text-[var(--sf-muted)]">
                        {roleText}
                        {isM_Treasurer
                          ? isEn
                            ? ' · Treasurer'
                            : ' · Thủ quỹ'
                          : ''}
                        {m.status !== 'active'
                          ? isEn
                            ? ' · Left project'
                            : ' · Đã rời dự án'
                          : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleOpenQr(m.userId)}
                      aria-label={`Xem QR của ${m.displayName}`}
                      className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] text-xs font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <QrCode className="w-4 h-4" />
                      {m.hasQr ? 'QR' : isEn ? 'No QR' : 'Chưa có QR'}
                    </button>

                    {isOwner && m.status === 'active' && m.role !== 'owner' && !isOffline && (
                      <>
                        <select
                          aria-label={`Vai trò của ${m.displayName}`}
                          value={m.role}
                          onChange={(e) =>
                            handleRoleChange(m.userId, e.target.value as 'admin' | 'member')
                          }
                          className="min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm text-[var(--sf-ink)]"
                        >
                          <option value="admin">
                            {isEn ? 'Admin' : 'Quản trị viên'}
                          </option>
                          <option value="member">
                            {isEn ? 'Member' : 'Thành viên'}
                          </option>
                        </select>
                        <button
                          type="button"
                          disabled={!canRemove}
                          onClick={() => handleRemoveOrLeave(m.userId, false)}
                          aria-label={`Xóa ${m.displayName}`}
                          className="min-h-[44px] min-w-[44px] rounded-xl border border-[var(--sf-border)] text-[var(--sf-neg)] hover:bg-[var(--sf-neg-soft)] disabled:opacity-40 inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isOwner && m.status === 'active' && m.role !== 'owner' && !canRemove && (
                  <p className="text-xs text-[var(--sf-muted)]">
                    {isM_Treasurer
                      ? isEn
                        ? 'Cannot remove: currently Treasurer (handover required first).'
                        : 'Chưa thể xóa: đang là Thủ quỹ (cần bàn giao trước).'
                      : hasObligation
                      ? isEn
                        ? 'Cannot remove: unsettled financial obligations remain.'
                        : 'Chưa thể xóa: còn nghĩa vụ tài chính chưa quyết toán.'
                      : null}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--sf-border)] bg-[var(--sf-surface)] divide-y divide-[var(--sf-border)]">
          {joinRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--sf-muted)]">
              {isEn ? 'No pending join requests.' : 'Không có yêu cầu tham gia nào.'}
            </div>
          ) : (
            joinRequests.map((jr) => (
              <div
                key={jr.id}
                className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatar name={jr.displayName} avatarUrl={jr.avatarUrl} />
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--sf-ink)] truncate">{jr.displayName}</div>
                    <div className="text-xs text-[var(--sf-muted)] truncate">
                      {jr.email} · {formatDateTime(jr.createdAt, locale)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => handleReview(jr.id, 'reject')}
                    className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-1.5"
                  >
                    <X className="w-4 h-4" />
                    {isEn ? 'Reject' : 'Từ chối'}
                  </button>
                  <button
                    type="button"
                    disabled={isOffline}
                    onClick={() => handleReview(jr.id, 'approve')}
                    className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <Check className="w-4 h-4" />
                    {isEn ? 'Approve' : 'Duyệt'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {isOwner && activeMembers.length > 1 && !isOffline && (
        <button
          type="button"
          onClick={() => {
            const other = activeMembers.find((m) => m.userId !== currentUserId);
            setNewOwnerId(other?.userId ?? '');
            setShowTransferModal(true);
          }}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-sm font-semibold text-[var(--sf-ink)] hover:bg-[var(--sf-surface-subtle)] inline-flex items-center gap-2"
        >
          <UserCheck className="w-4 h-4" />
          {isEn ? 'Transfer Project Ownership' : 'Chuyển quyền sở hữu dự án'}
        </button>
      )}

      {/* Invite QR Modal */}
      {showInviteModal && (
        <Modal
          title={isEn ? 'Invite via QR Code' : 'QR mời tham gia dự án'}
          onClose={() => setShowInviteModal(false)}
        >
          <div className="space-y-4 text-center">
            {project.inviteRevokedAt ? (
              <p className="text-sm text-[var(--sf-neg)]">
                {isEn
                  ? 'Current invite QR is revoked. Generate a new code below.'
                  : 'Mã QR hiện tại đã bị thu hồi. Hãy tạo mã mới bên dưới.'}
              </p>
            ) : (
              <>
                <QrMatrixSvg seed={inviteUrl} />
                <div className="flex gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteUrl}
                    aria-label="Invite URL"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface-subtle)] text-xs text-[var(--sf-ink)]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteUrl);
                      onToast(isEn ? 'Invite link copied' : 'Đã sao chép liên kết mời');
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl border border-[var(--sf-border)] text-sm font-semibold inline-flex items-center gap-1.5"
                  >
                    <Copy className="w-4 h-4" />
                    {isEn ? 'Copy' : 'Chép'}
                  </button>
                </div>
              </>
            )}

            <div className="flex justify-center gap-2.5 pt-2">
              {!project.inviteRevokedAt && (
                <button
                  type="button"
                  onClick={async () => {
                    await api.revokeInvite(project.id);
                    onToast(isEn ? 'Invite QR revoked' : 'Đã thu hồi mã QR');
                    onRefresh();
                  }}
                  className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold text-[var(--sf-neg)]"
                >
                  {isEn ? 'Revoke QR' : 'Thu hồi'}
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await api.regenerateInvite(project.id);
                  onToast(isEn ? 'Generated new invite QR' : 'Đã tạo mã QR mới');
                  onRefresh();
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                {isEn ? 'Generate New Code' : 'Tạo mã mới'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Transfer Ownership Modal */}
      {showTransferModal && (
        <Modal
          title={isEn ? 'Transfer Project Ownership' : 'Chuyển quyền sở hữu dự án'}
          onClose={() => setShowTransferModal(false)}
        >
          <div className="space-y-4">
            <p className="text-sm text-[var(--sf-muted)]">
              {detail.isTreasurer
                ? isEn
                  ? 'Note: Transferring ownership does not automatically hand over the Treasurer role.'
                  : 'Lưu ý: Chuyển quyền sở hữu không tự động bàn giao vai trò Thủ quỹ.'
                : isEn
                ? 'Select an active member to become the new Project Owner.'
                : 'Chọn một thành viên đang hoạt động để làm Chủ dự án mới.'}
            </p>
            <select
              value={newOwnerId}
              onChange={(e) => setNewOwnerId(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-[var(--sf-border)] bg-[var(--sf-surface)] text-[var(--sf-ink)]"
            >
              {activeMembers
                .filter((m) => m.userId !== currentUserId)
                .map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.displayName}
                  </option>
                ))}
            </select>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                className="min-h-[44px] px-4 rounded-xl border border-[var(--sf-border)] text-sm font-semibold"
              >
                {isEn ? 'Cancel' : 'Hủy'}
              </button>
              <button
                type="button"
                onClick={handleTransferOwnership}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--sf-primary)] text-[var(--sf-on-primary)] text-sm font-semibold"
              >
                {isEn ? 'Confirm Transfer' : 'Xác nhận chuyển'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {qrView && (
        <PersonalQrModal
          displayName={qrView.displayName}
          qrDataUrl={qrView.qrDataUrl}
          qrUpdatedAt={qrView.qrUpdatedAt}
          locale={locale}
          onClose={() => setQrView(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
};
