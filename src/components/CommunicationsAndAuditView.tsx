import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BellRing,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  RotateCcw,
  Search,
  Server,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { DangerZoneGovernancePanel } from './DangerZoneGovernancePanel';
import {
  approveStaffUser,
  createStaffUser,
  deleteStaffUser,
  downloadAuditLogCsv,
  fetchAuditLogsWithMeta,
  fetchEmailLogsWithStatus,
  rejectStaffUser,
  resendEmailLog,
  sendBatchDocReminders,
  updateStaffUser,
  verifySmtpConnection,
} from '../lib/apiService';
import { formatTimestamp, hasPendingDocs } from '../lib/atsHelpers';
import {
  AuditActorRole,
  AuditLogFilters,
  AuditLogRecord,
  CandidateRecord,
  DEPARTMENTS,
  EmailLogRecord,
  PublicPortalUrlStatus,
  ROLE_META,
  SmtpConfigStatus,
  StaffRole,
  StaffUser,
} from '../types/ats';

const EMPTY_AUDIT_FILTERS: AuditLogFilters = {
  search: '',
  actor: '',
  role: '',
  page_visited: '',
  action_taken: '',
  date_from: '',
  date_to: '',
};

const AUDIT_ROLE_LABELS: Record<AuditActorRole, string> = {
  administrator: 'Administrator',
  manager: 'Manager (View Only)',
  candidate_portal: 'Candidate Portal',
  system: 'System',
};

function formatAuditMytDisplay(timestamp: string): { display: string; iso: string } {
  const raw = String(timestamp || '').trim();
  const parenIdx = raw.indexOf(' (');
  if (parenIdx > 0 && raw.endsWith(')')) {
    return {
      display: raw.slice(0, parenIdx),
      iso: raw.slice(parenIdx + 2, -1),
    };
  }
  return { display: raw || '—', iso: raw };
}

function summarizeUserAgent(ua: string): string {
  const raw = String(ua || '').trim();
  if (!raw) return '';
  if (/Edg\//i.test(raw)) return 'Edge';
  if (/Chrome\//i.test(raw) && !/Chromium/i.test(raw)) return 'Chrome';
  if (/Firefox\//i.test(raw)) return 'Firefox';
  if (/Safari\//i.test(raw) && !/Chrome\//i.test(raw)) return 'Safari';
  if (/curl\//i.test(raw)) return 'cURL';
  return raw.slice(0, 32);
}

function getActionToneClass(action: string): string {
  const upper = String(action || '').toUpperCase();
  if (
    upper.includes('FAILED') ||
    upper.includes('DELETE') ||
    upper.includes('CANCEL') ||
    upper.includes('REJECT') ||
    upper.includes('AUTO_LOGOUT_IDLE') ||
    upper.includes('BLOCKED') ||
    upper.includes('DENY_') ||
    upper.startsWith('DANGER_')
  ) {
    return 'text-[#B91C1C]';
  }
  if (upper === 'WHATSAPP_OUTREACH') {
    return 'text-[#15803D]';
  }
  if (
    upper.includes('CREATE') ||
    upper.includes('APPROVE') ||
    upper.includes('REGISTER_ACCESS') ||
    upper.includes('REQUEST_2FA') ||
    upper.includes('ISSUE_OFFER') ||
    upper.includes('AI_RESUME') ||
    upper.includes('EXPORT')
  ) {
    return 'text-[#C8102E]';
  }
  if (upper === 'PAGE_VIEW' || upper === 'LOGIN_SUCCESS') {
    return 'text-[#1D4ED8]';
  }
  return 'text-slate-700';
}

function getEmailDeliveryMeta(status: string): {
  label: string;
  tone: 'green' | 'red' | 'amber';
} {
  const upper = String(status || '').toUpperCase();
  if (upper === 'SENT_SMTP') {
    return { label: 'Sent via SMTP', tone: 'green' };
  }
  if (upper === 'SMTP_FAILED' || upper === 'SMTP_FAILED_LOGGED') {
    return { label: 'SMTP Failed', tone: 'red' };
  }
  return { label: 'Logged Local', tone: 'amber' };
}

interface CommunicationsAndAuditViewProps {
  mode: 'emails' | 'team' | 'audit';
  emailLogs: EmailLogRecord[];
  auditLogs: AuditLogRecord[];
  staffUsers: StaffUser[];
  candidates: CandidateRecord[];
  currentUser: StaffUser;
  onRefresh: () => Promise<void> | void;
  onNotify: (message: string) => void;
  onForceGlobalLogout?: (notice: string) => void;
}

export const CommunicationsAndAuditView: React.FC<CommunicationsAndAuditViewProps> = ({
  mode,
  emailLogs,
  auditLogs,
  staffUsers,
  candidates,
  currentUser,
  onRefresh,
  onNotify,
  onForceGlobalLogout,
}) => {
  const isAdmin = currentUser.role === 'administrator';

  const [selectedEmailId, setSelectedEmailId] = useState<number | null>(emailLogs[0]?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [smtpStatus, setSmtpStatus] = useState<SmtpConfigStatus | null>(null);
  const [portalUrlStatus, setPortalUrlStatus] = useState<PublicPortalUrlStatus | null>(null);
  const [verifyingSmtp, setVerifyingSmtp] = useState(false);
  const [smtpCheckBanner, setSmtpCheckBanner] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [resendingEmailId, setResendingEmailId] = useState<number | null>(null);

  // Create new staff user form (administrator only)
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<StaffRole>('manager');
  const [newDept, setNewDept] = useState<string>('HR');
  const [confirmDeleteUserId, setConfirmDeleteUserId] = useState<number | null>(null);
  const [pendingRoleDrafts, setPendingRoleDrafts] = useState<Record<number, StaffRole>>({});

  // Tamper-evident Audit Trail filter & query state
  const [auditFilters, setAuditFilters] = useState<AuditLogFilters>(EMPTY_AUDIT_FILTERS);
  const [filteredAuditLogs, setFilteredAuditLogs] = useState<AuditLogRecord[]>(auditLogs);
  const [auditTotalCount, setAuditTotalCount] = useState<number>(auditLogs.length);
  const [auditFacets, setAuditFacets] = useState<{
    actors: string[];
    pages: string[];
    actions: string[];
  }>({ actors: [], pages: [], actions: [] });
  const [loadingAudit, setLoadingAudit] = useState(false);
  const [downloadingAuditCsv, setDownloadingAuditCsv] = useState(false);
  const [auditError, setAuditError] = useState('');

  const hasActiveAuditFilters = useMemo(
    () => Object.values(auditFilters).some((v) => String(v).trim().length > 0),
    [auditFilters]
  );

  const loadAuditTrail = useCallback(async (activeFilters: AuditLogFilters) => {
    setLoadingAudit(true);
    setAuditError('');
    try {
      const result = await fetchAuditLogsWithMeta(activeFilters, 500);
      setFilteredAuditLogs(result.auditLogs);
      setAuditTotalCount(result.totalCount);
      setAuditFacets(result.facets);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Failed to load audit trail records.');
    } finally {
      setLoadingAudit(false);
    }
  }, []);

  useEffect(() => {
    if (mode !== 'audit') return;
    const timer = window.setTimeout(() => {
      void loadAuditTrail(auditFilters);
    }, auditFilters.search ? 220 : 0);
    return () => window.clearTimeout(timer);
  }, [mode, auditFilters, auditLogs, loadAuditTrail]);

  const handleDownloadAuditCsv = async () => {
    if (!isAdmin) return;
    setDownloadingAuditCsv(true);
    setAuditError('');
    try {
      const filename = await downloadAuditLogCsv(auditFilters);
      onNotify(`Downloaded ${filename}.`);
      await loadAuditTrail(auditFilters);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Failed to download audit log CSV.');
    } finally {
      setDownloadingAuditCsv(false);
    }
  };

  const pendingDocCandidates = useMemo(
    () => candidates.filter((c) => hasPendingDocs(c)),
    [candidates]
  );

  const selectedEmail =
    emailLogs.find((e) => e.id === selectedEmailId) || emailLogs[0] || null;

  useEffect(() => {
    if (mode !== 'emails') return;
    let active = true;
    void fetchEmailLogsWithStatus()
      .then((res) => {
        if (active) {
          setSmtpStatus(res.smtpStatus);
          setPortalUrlStatus(res.portalUrlStatus);
        }
      })
      .catch(() => {
        // Ignore non-critical status load error
      });
    return () => {
      active = false;
    };
  }, [mode, emailLogs]);

  const handleVerifySmtp = async () => {
    if (!isAdmin) return;
    setVerifyingSmtp(true);
    setSmtpCheckBanner(null);
    setError('');
    try {
      const res = await verifySmtpConnection();
      setSmtpStatus(res.smtpStatus);
      if (res.ok) {
        const msg = `Live SMTP verified: ${res.smtpStatus.host}:${res.smtpStatus.port} (${res.smtpStatus.from})`;
        setSmtpCheckBanner({ ok: true, message: msg });
        onNotify(msg);
      } else {
        setSmtpCheckBanner({ ok: false, message: res.error || 'SMTP verification failed.' });
      }
    } catch (err) {
      setSmtpCheckBanner({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to test SMTP connection.',
      });
    } finally {
      setVerifyingSmtp(false);
    }
  };

  const handleResendEmail = async (log: EmailLogRecord) => {
    if (!isAdmin) return;
    setResendingEmailId(log.id);
    setSmtpCheckBanner(null);
    setError('');
    try {
      const res = await resendEmailLog(log.id, 'Email Automation & Audit Trail');
      await onRefresh();
      setSelectedEmailId(res.emailDelivery.id);
      if (res.emailDelivery.delivery_status === 'SENT_SMTP') {
        const msg = `Resent email via SMTP to ${res.emailDelivery.recipient_email}${
          res.emailDelivery.message_id ? ` (Message-ID: ${res.emailDelivery.message_id})` : ''
        }.`;
        setSmtpCheckBanner({ ok: true, message: msg });
        onNotify(msg);
      } else {
        const errText = res.emailDelivery.smtp_error || 'SMTP delivery failed.';
        setSmtpCheckBanner({
          ok: false,
          message: `Resend to ${res.emailDelivery.recipient_email} failed: ${errText}`,
        });
        onNotify(`SMTP resend failed for ${res.emailDelivery.recipient_email}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend email.');
    } finally {
      setResendingEmailId(null);
    }
  };

  const handleBatchReminder = async () => {
    if (!isAdmin || pendingDocCandidates.length === 0) return;
    setBusy(true);
    setError('');
    setSmtpCheckBanner(null);
    try {
      const result = await sendBatchDocReminders(pendingDocCandidates.map((c) => c.id));
      await onRefresh();
      if (result.failedCount === 0 && result.deliveredCount > 0) {
        const msg = `Sent ${result.deliveredCount} document reminder email(s) via live SMTP.`;
        setSmtpCheckBanner({ ok: true, message: msg });
        onNotify(msg);
      } else if (result.failedCount > 0) {
        const msg = `Batch reminders processed: ${result.deliveredCount} sent via SMTP, ${result.failedCount} failed.${
          result.lastError ? ` Error: ${result.lastError}` : ''
        }`;
        setSmtpCheckBanner({ ok: false, message: msg });
        onNotify(msg);
      } else {
        onNotify('No pending-document candidates required a reminder.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send batch reminders.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setBusy(true);
    setError('');
    try {
      await createStaffUser({
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
        department: newDept,
      });
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole('manager');
      await onRefresh();
      onNotify(`Created ${ROLE_META[newRole].label} account for ${newEmail}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user account.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (user: StaffUser, role: StaffRole) => {
    if (!isAdmin) return;
    if (user.status === 'pending') {
      setPendingRoleDrafts((prev) => ({ ...prev, [user.id]: role }));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await updateStaffUser(user.id, role, user.department);
      await onRefresh();
      onNotify(`Updated ${user.email} role to ${ROLE_META[role].badgeLabel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveUser = async (user: StaffUser) => {
    if (!isAdmin) return;
    const assignedRole = pendingRoleDrafts[user.id] || user.role;
    setBusy(true);
    setError('');
    try {
      await approveStaffUser(user.id, assignedRole, user.department);
      setPendingRoleDrafts((prev) => {
        const next = { ...prev };
        delete next[user.id];
        return next;
      });
      await onRefresh();
      onNotify(
        `Approved ${user.name} (${user.email}) as ${ROLE_META[assignedRole].label}. Approved by ${currentUser.name}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve user account.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectUser = async (user: StaffUser) => {
    if (!isAdmin) return;
    setBusy(true);
    setError('');
    try {
      await rejectStaffUser(user.id);
      await onRefresh();
      onNotify(
        user.status === 'pending'
          ? `Rejected staff access request for ${user.email}.`
          : `Suspended workspace access for ${user.email}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject user account.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (user: StaffUser) => {
    if (!isAdmin) return;
    setBusy(true);
    setError('');
    try {
      await deleteStaffUser(user.id);
      setConfirmDeleteUserId(null);
      await onRefresh();
      onNotify(`Removed ${user.email} from workspace access.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove user.');
    } finally {
      setBusy(false);
    }
  };

  // EMAIL AUTOMATION LOG VIEW
  if (mode === 'emails') {
    const selectedDeliveryMeta = selectedEmail
      ? getEmailDeliveryMeta(selectedEmail.delivery_status)
      : null;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
              Communications
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Live SMTP dispatches for shortlist portals, reminders, interview invitations, confirmations, and offers.
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={verifyingSmtp}
                onClick={() => void handleVerifySmtp()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              >
                {verifyingSmtp ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8102E]" />
                ) : (
                  <Server className="h-3.5 w-3.5 text-slate-500" />
                )}
                {verifyingSmtp ? 'Testing SMTP...' : 'Test SMTP Connection'}
              </button>
              <button
                type="button"
                disabled={busy || pendingDocCandidates.length === 0}
                onClick={handleBatchReminder}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
              >
                <BellRing className="h-3.5 w-3.5" />
                Send Batch Doc Reminders ({pendingDocCandidates.length})
              </button>
            </div>
          )}
        </div>

        {/* Live Gmail SMTP Runtime Transport Status */}
        {smtpStatus && (
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
              smtpStatus.configured
                ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800'
                : 'border-amber-200/80 bg-amber-50/70 text-amber-800'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {smtpStatus.configured ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              )}
              <div className="min-w-0">
                {smtpStatus.configured ? (
                  <span>
                    <strong>Live SMTP Active:</strong>{' '}
                    <span className="font-mono">
                      {smtpStatus.host}:{smtpStatus.port}
                    </span>{' '}
                    ({smtpStatus.secure ? 'SSL/TLS' : 'STARTTLS'}) · Sender:{' '}
                    <span className="font-mono">{smtpStatus.from}</span>
                    {smtpStatus.userMasked ? ` · Auth: ${smtpStatus.userMasked}` : ''}
                  </span>
                ) : (
                  <span>
                    <strong>SMTP Not Configured:</strong> {smtpStatus.reason}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Outbound Candidate Portal URL Warning Banner (PUBLIC_APP_URL unset or private ais-dev- preview) */}
        {portalUrlStatus &&
          (!portalUrlStatus.configured ||
            portalUrlStatus.isPrivatePreview ||
            /ais-dev-/i.test(portalUrlStatus.publicAppUrl || portalUrlStatus.effectiveBaseUrl)) && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200/90 bg-amber-50/80 px-4 py-3.5 text-xs text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold text-amber-950">
                  {!portalUrlStatus.configured
                    ? 'PUBLIC_APP_URL is not configured — external candidates cannot open private AI Studio preview links'
                    : 'PUBLIC_APP_URL points to a private AI Studio preview host (ais-dev-) — external candidates cannot open it'}
                </p>
                <p className="leading-relaxed text-amber-900/90">
                  Outbound Candidate Self-Service Portal links in emails and WhatsApp messages currently resolve to{' '}
                  <span className="rounded-md bg-amber-100/90 px-1.5 py-0.5 font-mono text-[11px] font-medium text-amber-950">
                    {portalUrlStatus.effectiveBaseUrl}
                  </span>
                  . Private AI Studio preview links (<span className="font-mono">ais-dev-</span>) require your Google
                  session and cannot be opened by external candidates. Set{' '}
                  <span className="font-mono font-semibold">PUBLIC_APP_URL</span> in your environment configuration to
                  your publicly shared app URL before sending candidate invitations.
                </p>
              </div>
            </div>
          )}

        {smtpCheckBanner && (
          <div
            className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 text-xs ${
              smtpCheckBanner.ok
                ? 'border-emerald-200/80 bg-emerald-50/70 text-emerald-800'
                : 'border-rose-200/80 bg-rose-50/70 text-rose-800'
            }`}
          >
            {smtpCheckBanner.ok ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
            )}
            <span className="break-words">{smtpCheckBanner.message}</span>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Email list */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-200/70 bg-white shadow-sm overflow-hidden">
            <div className="border-b border-slate-200/70 bg-slate-50/80 px-5 py-3.5 text-xs font-semibold text-[#111827]">
              Dispatched Messages ({emailLogs.length})
            </div>
            <div className="divide-y divide-slate-100 max-h-[620px] overflow-y-auto">
              {emailLogs.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-500">
                  No automated emails recorded yet. Shortlist or qualify a candidate to trigger email automation.
                </div>
              ) : (
                emailLogs.map((log) => {
                  const active = selectedEmail?.id === log.id;
                  const meta = getEmailDeliveryMeta(log.delivery_status);
                  return (
                    <button
                      key={log.id}
                      type="button"
                      onClick={() => setSelectedEmailId(log.id)}
                      className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#C8102E]/[0.06] border-l-2 border-l-[#C8102E]'
                          : 'hover:bg-slate-50/80 border-l-2 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="font-mono font-semibold text-[#C8102E]">
                          Stage {log.stage_triggered} · {log.template_type}
                        </span>
                        <span>{formatTimestamp(log.created_at)}</span>
                      </div>
                      <div className="mt-1 text-xs font-semibold text-[#111827] truncate">
                        {log.subject}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">
                          To: {log.candidate_name} ({log.recipient_email})
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium shrink-0 ml-2 ${
                            meta.tone === 'green'
                              ? 'bg-emerald-50 text-emerald-700'
                              : meta.tone === 'red'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {meta.tone === 'green' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" />
                          )}
                          {meta.label}
                        </span>
                      </div>
                      {log.smtp_error && (
                        <div className="mt-1 text-[10px] text-rose-700 truncate">
                          {log.smtp_error}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Email preview */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-200/70 bg-white shadow-sm p-6">
            {selectedEmail && selectedDeliveryMeta ? (
              <div className="space-y-4">
                <div className="border-b border-slate-200/70 pb-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8102E]">
                      <Mail className="h-4 w-4" />
                      {selectedEmail.template_type}
                    </span>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          selectedDeliveryMeta.tone === 'green'
                            ? 'bg-emerald-50 text-emerald-700'
                            : selectedDeliveryMeta.tone === 'red'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {selectedDeliveryMeta.tone === 'green' ? (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        ) : (
                          <AlertTriangle className="h-3.5 w-3.5" />
                        )}
                        {selectedDeliveryMeta.label} ({selectedEmail.delivery_status})
                      </span>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={resendingEmailId === selectedEmail.id}
                          onClick={() => void handleResendEmail(selectedEmail)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 transition-colors disabled:opacity-50 cursor-pointer"
                        >
                          {resendingEmailId === selectedEmail.id ? (
                            <Loader2 className="h-3 w-3 animate-spin text-[#C8102E]" />
                          ) : (
                            <RefreshCw className="h-3 w-3 text-[#C8102E]" />
                          )}
                          {resendingEmailId === selectedEmail.id ? 'Resending...' : 'Resend via SMTP'}
                        </button>
                      )}
                    </div>
                  </div>
                  <h2 className="text-base font-semibold text-[#111827]">{selectedEmail.subject}</h2>
                  <div className="text-xs text-slate-600">
                    Recipient: <strong className="text-[#111827]">{selectedEmail.candidate_name}</strong> &lt;{selectedEmail.recipient_email}&gt;
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Triggered by {selectedEmail.triggered_by} · {formatTimestamp(selectedEmail.created_at)}
                    {selectedEmail.message_id && (
                      <span className="font-mono ml-2 text-[#C8102E]">
                        · Message-ID: {selectedEmail.message_id}
                      </span>
                    )}
                  </div>
                </div>

                {selectedEmail.smtp_error && (
                  <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-rose-800">
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                    <div className="min-w-0">
                      <div className="font-semibold">SMTP Delivery Error</div>
                      <div className="mt-0.5 font-mono text-[11px] break-words">
                        {selectedEmail.smtp_error}
                      </div>
                    </div>
                  </div>
                )}

                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700 bg-slate-50/80 border border-slate-200/70 rounded-xl p-5">
                  {selectedEmail.body_preview}
                </pre>
              </div>
            ) : (
              <div className="py-16 text-center text-xs text-slate-500">
                Select an email log entry to inspect its real SMTP delivery status, error diagnostics, and full dispatch body.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // TEAM & ACCESS VIEW (ADMINISTRATOR ONLY)
  if (mode === 'team') {
    if (!isAdmin) {
      return (
        <div className="rounded-2xl border border-slate-200/70 bg-white shadow-sm p-10 text-center text-sm text-slate-500">
          Team &amp; Access management is restricted to System Administrator accounts.
        </div>
      );
    }

    const pendingUsersCount = staffUsers.filter((u) => u.status === 'pending').length;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
              Team &amp; Access
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              Review staff access requests, manage role boundaries, and maintain workspace accounts.
            </p>
          </div>
          {pendingUsersCount > 0 && (
            <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3.5 py-1.5 text-xs font-medium text-amber-800 border border-amber-200/70">
              <Clock className="h-3.5 w-3.5 text-amber-600" />
              <span className="font-mono tabular-nums font-semibold">{pendingUsersCount}</span>
              <span>Pending Access Request{pendingUsersCount > 1 ? 's' : ''}</span>
            </div>
          )}
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Role Definition & Access Permissions Reference Card */}
        <section className="rounded-2xl border border-slate-200/70 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200/70 bg-slate-50/80 px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827]">
              <Shield className="h-4 w-4 text-[#C8102E]" />
              <span>Role Definition &amp; Access Permissions</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Enforced across every API route and UI control
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/70">
            {(['administrator', 'manager'] as StaffRole[]).map((roleKey) => {
              const meta = ROLE_META[roleKey];
              return (
                <div key={roleKey} className="p-6 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#111827]">
                      {roleKey === 'administrator' ? (
                        <Shield className="h-4 w-4 text-[#C8102E] shrink-0" />
                      ) : (
                        <Eye className="h-4 w-4 text-slate-500 shrink-0" />
                      )}
                      <span>{meta.title}</span>
                    </div>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                      {roleKey}
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{meta.summary}</p>

                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-semibold text-emerald-700">
                      Allowed Permissions
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-700">
                      {meta.allowed.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-1.5 pt-2.5 border-t border-slate-100">
                    <div className="text-[11px] font-semibold text-rose-700">
                      Access Limits &amp; Restrictions
                    </div>
                    <ul className="space-y-1.5 text-xs text-slate-600">
                      {meta.restricted.map((item) => (
                        <li key={item} className="flex items-start gap-2">
                          <Lock className="h-3.5 w-3.5 text-rose-600 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Create User Form (Directly Approved by Current Administrator) */}
        <form
          onSubmit={handleCreateUser}
          className="rounded-2xl border border-slate-200/70 bg-white shadow-sm p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#111827]">
              <UserPlus className="h-4 w-4 text-[#C8102E]" />
              <span>Create Directly Approved Staff Account</span>
            </div>
            <span className="text-[11px] text-slate-500">
              Automatically records{' '}
              <span className="font-mono text-slate-700">
                Approved By: {currentUser.name} ({currentUser.email})
              </span>
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Enter full name"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#111827] placeholder:text-slate-400 focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Work Email</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@tjwang.com.my"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#111827] placeholder:text-slate-400 focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Password (min 6 chars)</label>
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Set login password"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#111827] placeholder:text-slate-400 focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Department</label>
              <select
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">Access Role</label>
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as StaffRole)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              >
                <option value="manager">Hiring Manager (View Only)</option>
                <option value="administrator">System Administrator (Full Access)</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create &amp; Approve Account
            </button>
          </div>
        </form>

        {/* Staff Accounts & Approval Table */}
        <div className="rounded-2xl border border-slate-200/70 bg-white shadow-sm overflow-hidden">
          <div className="border-b border-slate-200/70 bg-slate-50/80 px-6 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827]">
              <Users className="h-4 w-4 text-[#C8102E]" />
              <span>Registered Workspace Users ({staffUsers.length})</span>
            </div>
            <div className="text-[11px] text-slate-500 font-mono tabular-nums">
              {staffUsers.filter((u) => u.status === 'approved').length} Approved ·{' '}
              {pendingUsersCount} Pending ·{' '}
              {staffUsers.filter((u) => u.status === 'rejected').length} Rejected
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200/70 bg-slate-50/60 text-[11px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-semibold whitespace-nowrap">Name &amp; Email</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Role</th>
                  <th className="px-4 py-3 font-semibold">Access Limits</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Status</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Approved By</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Approved Date</th>
                  <th className="px-5 py-3 font-semibold text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffUsers.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  const effectiveRole: StaffRole =
                    u.status === 'pending' ? pendingRoleDrafts[u.id] || u.role : u.role;
                  const approvedDateDisplay = u.approved_at
                    ? formatAuditMytDisplay(u.approved_at).display
                    : '—';

                  return (
                    <tr
                      key={u.id}
                      className={
                        u.status === 'pending'
                          ? 'bg-amber-50/40 hover:bg-amber-50/70 transition-colors'
                          : 'hover:bg-slate-50/80 transition-colors'
                      }
                    >
                      <td className="px-5 py-3.5 align-top">
                        <div className="font-semibold text-[#111827]">
                          {u.name}{' '}
                          {isSelf && (
                            <span className="text-[11px] font-mono text-[#C8102E]">(You)</span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 mt-0.5">{u.email}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{u.department}</div>
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        <select
                          value={effectiveRole}
                          disabled={busy || u.status === 'rejected'}
                          onChange={(e) => handleRoleChange(u, e.target.value as StaffRole)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-[#111827] focus:border-[#C8102E] focus:outline-none disabled:opacity-60"
                        >
                          <option value="administrator">System Administrator</option>
                          <option value="manager">Hiring Manager (View Only)</option>
                        </select>
                        {u.status === 'pending' && (
                          <div className="text-[10px] text-amber-800 mt-1">
                            Confirm role before approving
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top text-[11px] text-slate-600 max-w-[230px] leading-snug">
                        {ROLE_META[effectiveRole].accessLimits}
                      </td>

                      <td className="px-4 py-3.5 align-top whitespace-nowrap space-y-1.5">
                        <div>
                          {u.status === 'approved' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-700">
                              <CheckCircle2 className="h-3 w-3 shrink-0" />
                              <span>Approved</span>
                            </span>
                          ) : u.status === 'pending' ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-700">
                              <Clock className="h-3 w-3 shrink-0" />
                              <span>Pending</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 font-medium text-rose-700">
                              <XCircle className="h-3 w-3 shrink-0" />
                              <span>Rejected</span>
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[10px]">
                          {u.two_fa_change_status === 'pending_admin_approval' ? (
                            <span className="text-amber-700 font-semibold">
                              2FA Change Pending
                            </span>
                          ) : (
                            <span className="text-slate-500">
                              2FA {u.two_fa_enabled ? `Locked · ${u.two_fa_method}` : 'Disabled (Locked)'}
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3.5 align-top text-[11px] text-slate-700">
                        {u.status === 'pending' ? (
                          <span className="text-slate-400">Awaiting Admin</span>
                        ) : (
                          <span className="font-medium">{u.approved_by || 'Initial System Setup'}</span>
                        )}
                        {u.two_fa_approved_by && (
                          <div className="text-[10px] text-slate-500 mt-0.5">
                            2FA: {u.two_fa_approved_by}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 align-top font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                        {u.status === 'pending' ? '—' : approvedDateDisplay}
                      </td>

                      <td className="px-5 py-3.5 align-top text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="text-[11px] text-slate-400">Current Session</span>
                        ) : confirmDeleteUserId === u.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteUser(u)}
                              className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 cursor-pointer"
                            >
                              Confirm Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteUserId(null)}
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : u.status === 'pending' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApproveUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg bg-[#C8102E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#A00D24] disabled:opacity-50 cursor-pointer"
                            >
                              <UserCheck className="h-3 w-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRejectUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                            >
                              <XCircle className="h-3 w-3" />
                              <span>Reject</span>
                            </button>
                          </div>
                        ) : u.status === 'rejected' ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleApproveUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#C8102E]/30 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#C8102E] hover:bg-[#C8102E]/5 disabled:opacity-50 cursor-pointer"
                            >
                              <UserCheck className="h-3 w-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRejectUser(u)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                            >
                              Suspend
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setConfirmDeleteUserId(u.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Dedicated High-Security Danger Zone & 2FA Governance (Administrator ONLY) */}
        {isAdmin && (
          <DangerZoneGovernancePanel
            currentUser={currentUser}
            staffUsers={staffUsers}
            onRefreshWorkspace={onRefresh}
            onNotify={onNotify}
            onForceGlobalLogout={(notice) => {
              onForceGlobalLogout?.(notice);
            }}
          />
        )}
      </div>
    );
  }

  // TAMPER-EVIDENT IMMUTABLE AUDIT TRAIL VIEW (BOTH ROLES; CSV DOWNLOAD FOR ADMINISTRATOR ONLY)
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
              Audit Trail
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-0.5 text-[11px] font-medium text-slate-600 shadow-xs">
              <Lock className="h-3 w-3 text-[#C8102E]" />
              Tamper-Proof Audit Trail • Deletion Disabled
            </span>
          </div>
          <p className="text-sm text-slate-500">
            Immutable activity ledger recording logins, candidate lifecycle updates, documents, interviews, offers, emails, and exports.
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            disabled={downloadingAuditCsv}
            onClick={handleDownloadAuditCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] transition-colors disabled:opacity-50 cursor-pointer shrink-0 shadow-xs"
          >
            {downloadingAuditCsv ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download Audit Log (CSV)
          </button>
        )}
      </div>

      {auditError && (
        <div className="flex items-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{auditError}</span>
        </div>
      )}

      {/* Multi-Filter Toolbar */}
      <div className="rounded-2xl border border-slate-200/70 bg-white shadow-sm p-5 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Search Activity
            </label>
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={auditFilters.search}
                onChange={(e) => setAuditFilters((prev) => ({ ...prev, search: e.target.value }))}
                placeholder="User, target, details, or IP..."
                className="w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-2 text-xs text-[#111827] placeholder:text-slate-400 focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Role</label>
            <select
              value={auditFilters.role}
              onChange={(e) => setAuditFilters((prev) => ({ ...prev, role: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
            >
              <option value="">All Roles</option>
              <option value="administrator">Administrator</option>
              <option value="manager">Manager (View Only)</option>
              <option value="candidate_portal">Candidate Portal</option>
              <option value="system">System</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Page Visited
            </label>
            <select
              value={auditFilters.page_visited}
              onChange={(e) =>
                setAuditFilters((prev) => ({ ...prev, page_visited: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
            >
              <option value="">All Pages</option>
              {auditFacets.pages.map((page) => (
                <option key={page} value={page}>
                  {page}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              Action Taken
            </label>
            <select
              value={auditFilters.action_taken}
              onChange={(e) =>
                setAuditFilters((prev) => ({ ...prev, action_taken: e.target.value }))
              }
              className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-mono text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
            >
              <option value="">All Actions</option>
              {auditFacets.actions.map((action) => (
                <option key={action} value={action}>
                  {action}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">From</label>
              <input
                type="date"
                value={auditFilters.date_from}
                onChange={(e) =>
                  setAuditFilters((prev) => ({ ...prev, date_from: e.target.value }))
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-mono text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">To</label>
              <input
                type="date"
                value={auditFilters.date_to}
                onChange={(e) => setAuditFilters((prev) => ({ ...prev, date_to: e.target.value }))}
                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-mono text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-[11px] text-slate-500">
          <div className="flex items-center gap-2 font-mono tabular-nums">
            {loadingAudit && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#C8102E]" />}
            <span>
              Showing <strong className="text-[#111827]">{filteredAuditLogs.length}</strong> of{' '}
              <strong className="text-[#111827]">{auditTotalCount}</strong> immutable event(s)
            </span>
          </div>

          {hasActiveAuditFilters && (
            <button
              type="button"
              onClick={() => setAuditFilters(EMPTY_AUDIT_FILTERS)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {/* Immutable 7-Column Activity Table (Zero Delete/Edit/Clear Controls) */}
      <div className="rounded-2xl border border-slate-200/70 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200/70 bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold whitespace-nowrap">Timestamp</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">User &amp; Role</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Page Visited</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Action Taken</th>
                <th className="px-4 py-3 font-semibold whitespace-nowrap">Target</th>
                <th className="px-4 py-3 font-semibold">Details</th>
                <th className="px-5 py-3 font-semibold whitespace-nowrap">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredAuditLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-xs text-slate-500">
                    {loadingAudit
                      ? 'Loading audit trail records...'
                      : hasActiveAuditFilters
                        ? 'No audit events match the active filters.'
                        : 'No user activity events recorded yet.'}
                  </td>
                </tr>
              ) : (
                filteredAuditLogs.map((log) => {
                  const ts = formatAuditMytDisplay(log.timestamp);
                  const browserSummary = summarizeUserAgent(log.user_agent);
                  const roleLabel =
                    AUDIT_ROLE_LABELS[log.actor_role] || log.actor_role;

                  return (
                    <tr key={log.id} className="hover:bg-slate-50/80 transition-colors align-top">
                      <td
                        className="px-5 py-3 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums"
                        title={ts.iso}
                      >
                        <div className="font-medium text-[#111827]">{ts.display}</div>
                        <div className="text-[10px] text-slate-400">#{log.id}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-[#111827]">{log.actor_name}</div>
                        <div
                          className={`text-[10px] font-mono ${
                            log.actor_role === 'administrator'
                              ? 'text-[#C8102E]'
                              : log.actor_role === 'candidate_portal'
                                ? 'text-blue-700'
                                : 'text-slate-500'
                          }`}
                        >
                          {roleLabel}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-700 whitespace-nowrap">
                        {log.page_visited}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-mono text-[11px] font-semibold ${getActionToneClass(
                            log.action_taken
                          )}`}
                        >
                          {log.action_taken}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700 max-w-[200px]">
                        <div className="truncate font-medium" title={log.target_entity || undefined}>
                          {log.target_entity || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 min-w-[240px]">
                        <div className="leading-relaxed">{log.details}</div>
                        {browserSummary && (
                          <div
                            className="mt-0.5 text-[10px] font-mono text-slate-400 truncate max-w-[320px]"
                            title={log.user_agent}
                          >
                            Client: {browserSummary}
                          </div>
                        )}
                      </td>
                      <td
                        className="px-5 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap tabular-nums"
                        title={log.user_agent || undefined}
                      >
                        {log.ip_address || '—'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
