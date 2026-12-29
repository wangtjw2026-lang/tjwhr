import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Database,
  Eye,
  Globe,
  KeyRound,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { CandidateDetailDrawer } from './components/CandidateDetailDrawer';
import { CandidateIntakeModal } from './components/CandidateIntakeModal';
import { CandidatePortalView } from './components/CandidatePortalView';
import { CandidateTableView } from './components/CandidateTableView';
import { CommunicationsAndAuditView } from './components/CommunicationsAndAuditView';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InterviewSchedulerView } from './components/InterviewSchedulerView';
import {
  fetchAuditLogs,
  fetchCandidates,
  fetchCurrentUser,
  fetchEmailLogs,
  fetchInterviewSlots,
  fetchStaffUsers,
  getStoredToken,
  keepSessionAlive,
  logCsvExport,
  logPageVisit,
  logoutStaffSession,
  registerSessionExpiredHandler,
  requestMyTwoFaChange,
  sendBatchDocReminders,
  setCurrentAuditPage,
  setStoredToken,
} from './lib/apiService';
import { exportCandidatesToExcelCsv } from './lib/atsHelpers';
import {
  AuditLogRecord,
  CandidateFilters,
  CandidateRecord,
  CandidateStatus,
  EmailLogRecord,
  InterviewSlot,
  ROLE_META,
  StaffUser,
  TwoFaRequestedAction,
} from './types/ats';

type NavTab = 'dashboard' | 'candidates' | 'interviews' | 'portal' | 'emails' | 'team' | 'audit';

const TAB_PAGE_NAMES: Record<NavTab, string> = {
  dashboard: 'Pipeline Dashboard',
  candidates: 'Candidate Database',
  interviews: 'Interview Calendar',
  portal: 'Candidate Self-Service Portal',
  emails: 'Email Automation & Audit Trail',
  team: 'Team & Access Management',
  audit: 'Email Automation & Audit Trail',
};

const IDLE_WARNING_MS = 9 * 60 * 1000; // 9 minutes -> show 60s countdown warning
const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes -> automatic PDPA logout
const ACTIVITY_SYNC_INTERVAL_MS = 4 * 60 * 1000; // Sync server last_active_at every 4 min while user is actively interacting

const EMPTY_FILTERS: CandidateFilters = {
  search: '',
  dateFrom: '',
  dateTo: '',
  position: '',
  department: '',
  source: '',
  stage: '',
  status: '',
  interviewDate: '',
  offerStatus: '',
};

function getPublicPortalTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const token = new URLSearchParams(window.location.search).get('portal');
  return token && token.trim().length > 0 ? token.trim() : null;
}

function formatApprovalDateShort(ts?: string): string {
  const raw = String(ts || '').trim();
  if (!raw) return '—';
  const parenIdx = raw.indexOf(' (');
  return parenIdx > 0 ? raw.slice(0, parenIdx) : raw;
}

export default function App() {
  const publicPortalToken = useMemo(() => getPublicPortalTokenFromUrl(), []);

  const [staffUser, setStaffUser] = useState<StaffUser | null>(null);
  const [authChecking, setAuthChecking] = useState(!publicPortalToken);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [candidates, setCandidates] = useState<CandidateRecord[]>([]);
  const [slots, setSlots] = useState<InterviewSlot[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLogRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [staffUsers, setStaffUsers] = useState<StaffUser[]>([]);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [sendingBatchReminders, setSendingBatchReminders] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  const [filters, setFilters] = useState<CandidateFilters>(EMPTY_FILTERS);
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [selectedCandidateId, setSelectedCandidateId] = useState<number | null>(null);
  const [portalPreviewCandidateId, setPortalPreviewCandidateId] = useState<number | null>(null);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // User Profile 2FA Change Request state (for non-admin & staff users under 2FA Lock)
  const [showTwoFaRequestForm, setShowTwoFaRequestForm] = useState(false);
  const [twoFaReqAction, setTwoFaReqAction] = useState<TwoFaRequestedAction>('RESET_2FA');
  const [twoFaReqReason, setTwoFaReqReason] = useState('');
  const [submittingTwoFaReq, setSubmittingTwoFaReq] = useState(false);
  const [twoFaReqFeedback, setTwoFaReqFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // 10-minute PDPA inactivity auto-logout state
  const [idleWarningSecondsLeft, setIdleWarningSecondsLeft] = useState<number | null>(null);
  const [keepingAlive, setKeepingAlive] = useState(false);

  const lastTabVisitKeyRef = useRef<string>('');
  const lastModalVisitKeyRef = useRef<string>('');
  const lastDrawerVisitKeyRef = useRef<string>('');
  const lastActivityAtRef = useRef<number>(Date.now());
  const lastServerKeepAliveRef = useRef<number>(Date.now());
  const idleWarningOpenRef = useRef<boolean>(false);
  const idleLogoutInFlightRef = useRef<boolean>(false);
  const activeTabRef = useRef<NavTab>('dashboard');
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const refreshSeqRef = useRef<number>(0);
  const loadedForUserRef = useRef<number | null>(null);

  const isAdmin = staffUser?.role === 'administrator';
  const pendingApprovalCount = useMemo(
    () =>
      isAdmin
        ? staffUsers.filter(
            (u) => u.status === 'pending' || u.two_fa_change_status === 'pending_admin_approval'
          ).length
        : 0,
    [isAdmin, staffUsers]
  );

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 4500);
  }, []);

  const clearWorkspaceState = useCallback(() => {
    refreshSeqRef.current += 1;
    loadedForUserRef.current = null;
    setLoadingWorkspace(false);
    setStaffUser(null);
    setCandidates([]);
    setSlots([]);
    setEmailLogs([]);
    setAuditLogs([]);
    setStaffUsers([]);
    setSelectedCandidateId(null);
    setShowIntakeModal(false);
    setProfileMenuOpen(false);
    setIdleWarningSecondsLeft(null);
    idleWarningOpenRef.current = false;
    setActiveTab('dashboard');
  }, []);

  const performLogout = useCallback(
    async (reason: 'manual' | 'idle_timeout', notice?: string) => {
      const pageVisited = TAB_PAGE_NAMES[activeTabRef.current] || 'Pipeline Dashboard';
      await logoutStaffSession({ reason, page_visited: pageVisited });
      clearWorkspaceState();
      if (notice) {
        setSessionNotice(notice);
      }
    },
    [clearWorkspaceState]
  );

  const handleForceGlobalLogout = useCallback(
    (notice: string) => {
      setStoredToken(null);
      clearWorkspaceState();
      setSessionNotice(notice);
    },
    [clearWorkspaceState]
  );

  // Sync active page name for backend audit headers
  useEffect(() => {
    activeTabRef.current = activeTab;
    setCurrentAuditPage(TAB_PAGE_NAMES[activeTab]);
  }, [activeTab]);

  // Global listener for backend 401 / IDLE_TIMEOUT enforcement
  useEffect(() => {
    if (publicPortalToken) return;
    registerSessionExpiredHandler(({ code, message }) => {
      if (idleLogoutInFlightRef.current) return;
      const isIdle = code === 'IDLE_TIMEOUT' || /10 minutes of inactivity/i.test(message);
      clearWorkspaceState();
      if (isIdle) {
        setSessionNotice('Session expired after 10 minutes of inactivity.');
      } else if (message) {
        setSessionNotice(message);
      }
    });
    return () => {
      registerSessionExpiredHandler(null);
    };
  }, [publicPortalToken, clearWorkspaceState]);

  // Close user profile popover on outside click or Escape
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [profileMenuOpen]);

  const staffUserId = staffUser?.id ?? null;
  const staffUserRole = staffUser?.role ?? null;

  // Frontend 10-minute inactivity tracker (9-min warning + 10-min auto-logout + active keep-alive sync)
  useEffect(() => {
    if (!staffUserId || publicPortalToken) {
      idleWarningOpenRef.current = false;
      idleLogoutInFlightRef.current = false;
      setIdleWarningSecondsLeft(null);
      return;
    }

    const now = Date.now();
    lastActivityAtRef.current = now;
    lastServerKeepAliveRef.current = now;
    idleWarningOpenRef.current = false;
    idleLogoutInFlightRef.current = false;
    setIdleWarningSecondsLeft(null);

    const recordLocalActivity = () => {
      // Once the 9-minute PDPA warning is visible, user must click "Stay Signed In" explicitly
      if (idleWarningOpenRef.current) return;
      lastActivityAtRef.current = Date.now();
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];

    for (const evt of activityEvents) {
      window.addEventListener(evt, recordLocalActivity, { passive: true });
    }

    const intervalId = window.setInterval(() => {
      const currentNow = Date.now();
      const idleMs = currentNow - lastActivityAtRef.current;

      if (idleMs >= IDLE_TIMEOUT_MS) {
        if (!idleLogoutInFlightRef.current) {
          idleLogoutInFlightRef.current = true;
          void performLogout(
            'idle_timeout',
            'Session expired after 10 minutes of inactivity.'
          ).finally(() => {
            idleLogoutInFlightRef.current = false;
          });
        }
        return;
      }

      if (idleMs >= IDLE_WARNING_MS) {
        idleWarningOpenRef.current = true;
        const remainingSec = Math.max(1, Math.ceil((IDLE_TIMEOUT_MS - idleMs) / 1000));
        setIdleWarningSecondsLeft(remainingSec);
        return;
      }

      // While genuinely active (not idle), periodically refresh server-side last_active_at
      if (
        currentNow - lastServerKeepAliveRef.current >= ACTIVITY_SYNC_INTERVAL_MS &&
        lastActivityAtRef.current > lastServerKeepAliveRef.current
      ) {
        lastServerKeepAliveRef.current = currentNow;
        void keepSessionAlive().catch(() => {
          // 401 handled globally by registerSessionExpiredHandler
        });
      }
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
      for (const evt of activityEvents) {
        window.removeEventListener(evt, recordLocalActivity);
      }
    };
  }, [staffUserId, publicPortalToken, performLogout]);

  const handleStaySignedIn = async () => {
    setKeepingAlive(true);
    try {
      await keepSessionAlive();
      const now = Date.now();
      lastActivityAtRef.current = now;
      lastServerKeepAliveRef.current = now;
      idleWarningOpenRef.current = false;
      setIdleWarningSecondsLeft(null);
      notify('Session extended. Inactivity timer reset to 10 minutes.');
    } catch {
      // If server already expired the session, global 401 handler will redirect to Login Gate
    } finally {
      setKeepingAlive(false);
    }
  };

  const refreshWorkspace = useCallback(
    async (options?: { showSpinner?: boolean }) => {
      if (!staffUserId || !staffUserRole) return;
      const showSpinner = Boolean(options?.showSpinner);
      const seq = ++refreshSeqRef.current;
      if (showSpinner) {
        setLoadingWorkspace(true);
      }
      try {
        const [cands, fetchedSlots, emails, audits, users] = await Promise.all([
          fetchCandidates(),
          fetchInterviewSlots(),
          fetchEmailLogs(),
          fetchAuditLogs(),
          staffUserRole === 'administrator' ? fetchStaffUsers() : Promise.resolve([]),
        ]);
        // Ignore stale response if a newer refresh was triggered or user signed out
        if (seq !== refreshSeqRef.current) return;
        setCandidates(cands);
        setSlots(fetchedSlots);
        setEmailLogs(emails);
        setAuditLogs(audits);
        setStaffUsers(users);
        if (users.length > 0) {
          const refreshedSelf = users.find((u) => u.id === staffUserId);
          if (refreshedSelf) {
            setStaffUser((prev) => {
              if (!prev) return prev;
              if (
                prev.two_fa_enabled === refreshedSelf.two_fa_enabled &&
                prev.two_fa_method === refreshedSelf.two_fa_method &&
                prev.two_fa_change_status === refreshedSelf.two_fa_change_status &&
                prev.two_fa_requested_state === refreshedSelf.two_fa_requested_state &&
                prev.two_fa_approved_by === refreshedSelf.two_fa_approved_by
              ) {
                return prev;
              }
              return {
                ...prev,
                two_fa_enabled: refreshedSelf.two_fa_enabled,
                two_fa_method: refreshedSelf.two_fa_method,
                two_fa_change_status: refreshedSelf.two_fa_change_status,
                two_fa_requested_state: refreshedSelf.two_fa_requested_state,
                two_fa_approved_by: refreshedSelf.two_fa_approved_by,
              };
            });
          }
        }
      } catch (err) {
        if (seq !== refreshSeqRef.current) return;
        const msg = err instanceof Error ? err.message : 'Failed to load workspace data.';
        if (msg.toLowerCase().includes('inactivity')) {
          clearWorkspaceState();
          setSessionNotice('Session expired after 10 minutes of inactivity.');
        } else if (msg.toLowerCase().includes('expired') || msg.toLowerCase().includes('unauthorized')) {
          clearWorkspaceState();
        } else {
          notify(msg);
        }
      } finally {
        if (seq === refreshSeqRef.current) {
          setLoadingWorkspace(false);
        }
      }
    },
    [staffUserId, staffUserRole, notify, clearWorkspaceState]
  );

  useEffect(() => {
    if (publicPortalToken) return;
    let active = true;
    const token = getStoredToken();
    if (!token) {
      setAuthChecking(false);
      return;
    }
    fetchCurrentUser()
      .then((user) => {
        if (active) setStaffUser(user);
      })
      .catch(() => {
        if (active) setStaffUser(null);
      })
      .finally(() => {
        if (active) setAuthChecking(false);
      });
    return () => {
      active = false;
    };
  }, [publicPortalToken]);

  // Guard non-admin users from accessing Team & Access tab
  useEffect(() => {
    if (staffUserId && staffUserRole !== 'administrator' && activeTab === 'team') {
      setActiveTab('dashboard');
    }
  }, [staffUserId, staffUserRole, activeTab]);

  // Initial workspace data load once per authenticated user session (never looped on tab switches or state updates)
  useEffect(() => {
    if (!staffUserId || publicPortalToken) {
      loadedForUserRef.current = null;
      return;
    }
    if (loadedForUserRef.current === staffUserId) return;
    loadedForUserRef.current = staffUserId;
    void refreshWorkspace({ showSpinner: true });
  }, [staffUserId, publicPortalToken, refreshWorkspace]);

  // Automatic page-view audit logging when authenticated staff navigates views
  useEffect(() => {
    if (!staffUser || publicPortalToken) {
      lastTabVisitKeyRef.current = '';
      return;
    }
    if (staffUser.role !== 'administrator' && activeTab === 'team') return;

    const visitKey = `${staffUser.id}:${activeTab}`;
    if (lastTabVisitKeyRef.current === visitKey) return;
    lastTabVisitKeyRef.current = visitKey;

    const pageVisited = TAB_PAGE_NAMES[activeTab];
    const subView =
      activeTab === 'emails'
        ? 'Email Automation Log'
        : activeTab === 'audit'
          ? 'User Activity Audit Trail'
          : pageVisited;

    void logPageVisit({
      page_visited: pageVisited,
      target_entity: subView,
      details: `Navigated to ${subView}.`,
    });
  }, [staffUser, publicPortalToken, activeTab]);

  // Automatic audit logging when Candidate Intake Modal is opened
  useEffect(() => {
    if (!staffUser || !showIntakeModal) {
      lastModalVisitKeyRef.current = '';
      return;
    }
    const key = `${staffUser.id}:intake-open`;
    if (lastModalVisitKeyRef.current === key) return;
    lastModalVisitKeyRef.current = key;

    void logPageVisit({
      page_visited: 'Candidate Intake Modal',
      target_entity: 'New Candidate Intake',
      details: 'Opened Candidate Intake Modal for resume screening and registration.',
    });
  }, [staffUser, showIntakeModal]);

  // Automatic audit logging when a Candidate Detail Drawer is opened
  useEffect(() => {
    if (!staffUser || selectedCandidateId === null) {
      lastDrawerVisitKeyRef.current = '';
      return;
    }
    const cand = candidates.find((c) => c.id === selectedCandidateId);
    if (!cand) return;

    const key = `${staffUser.id}:candidate:${cand.id}`;
    if (lastDrawerVisitKeyRef.current === key) return;
    lastDrawerVisitKeyRef.current = key;

    void logPageVisit({
      page_visited: 'Candidate Detail Drawer',
      target_entity: `${cand.full_name} (${cand.candidate_code})`,
      details: `Viewed candidate profile for ${cand.full_name} (${cand.candidate_code}, Stage ${cand.stage}).`,
    });
  }, [staffUser, selectedCandidateId, candidates]);

  // Public self-service candidate portal (no HR login required)
  if (publicPortalToken) {
    return (
      <ErrorBoundary>
        <CandidatePortalView publicToken={publicPortalToken} />
      </ErrorBoundary>
    );
  }

  if (authChecking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-xs text-[#64748B] gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" />
        Verifying session...
      </div>
    );
  }

  if (!staffUser) {
    return (
      <ErrorBoundary>
        <AuthGate
          sessionNotice={sessionNotice}
          onDismissNotice={() => setSessionNotice(null)}
          onAuthenticated={(user) => {
            setSessionNotice(null);
            setStaffUser(user);
          }}
        />
      </ErrorBoundary>
    );
  }

  const selectedCandidate =
    selectedCandidateId !== null
      ? candidates.find((c) => c.id === selectedCandidateId) || null
      : null;

  const handleLogout = () => {
    void performLogout('manual');
  };

  const handleSubmitTwoFaRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTwoFaReqFeedback(null);
    if (twoFaReqReason.trim().length < 5) {
      setTwoFaReqFeedback({
        ok: false,
        text: 'Please provide at least 5 characters explaining why you need a 2FA change.',
      });
      return;
    }
    setSubmittingTwoFaReq(true);
    try {
      const res = await requestMyTwoFaChange({
        requested_action: twoFaReqAction,
        reason: twoFaReqReason.trim(),
      });
      setStaffUser(res.user);
      setTwoFaReqReason('');
      setShowTwoFaRequestForm(false);
      setTwoFaReqFeedback({ ok: true, text: res.message });
      notify('Submitted 2FA change request for System Administrator approval.');
      await refreshWorkspace();
    } catch (err) {
      setTwoFaReqFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'Failed to submit 2FA change request.',
      });
    } finally {
      setSubmittingTwoFaReq(false);
    }
  };

  const handleBatchDocReminders = async (targets: CandidateRecord[]) => {
    if (!isAdmin || targets.length === 0) return;
    setSendingBatchReminders(true);
    try {
      const result = await sendBatchDocReminders(targets.map((c) => c.id));
      await refreshWorkspace();
      if (result.failedCount > 0) {
        notify(
          `Batch reminders: ${result.deliveredCount} sent via SMTP, ${result.failedCount} failed.${
            result.lastError ? ` ${result.lastError}` : ''
          }`
        );
      } else {
        notify(`Dispatched ${result.deliveredCount} document reminder email(s) via SMTP.`);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to send batch reminders.');
    } finally {
      setSendingBatchReminders(false);
    }
  };

  const handleExportCsv = async (filtered: CandidateRecord[]) => {
    if (!isAdmin) {
      notify('Excel report exports require System Administrator privileges.');
      return;
    }
    setExportingCsv(true);
    try {
      exportCandidatesToExcelCsv(filtered, staffUser.role);
      const activeFilters = [
        filters.search ? `search="${filters.search}"` : '',
        filters.department ? `dept=${filters.department}` : '',
        filters.position ? `position=${filters.position}` : '',
        filters.source ? `source=${filters.source}` : '',
        filters.stage ? `stage=${filters.stage}` : '',
        filters.status ? `status=${filters.status}` : '',
        filters.offerStatus ? `offer=${filters.offerStatus}` : '',
        filters.dateFrom ? `from=${filters.dateFrom}` : '',
        filters.dateTo ? `to=${filters.dateTo}` : '',
      ].filter(Boolean);
      await logCsvExport(filtered.length, activeFilters.join(', '));
      await refreshWorkspace();
      notify(`Exported ${filtered.length} candidate record(s) to Excel CSV.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'CSV export failed.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleNavigateToDatabase = (preset?: { stage?: number; status?: string }) => {
    setFilters({
      ...EMPTY_FILTERS,
      stage: preset?.stage ?? '',
      status: (preset?.status as CandidateStatus) || '',
    });
    setActiveTab('candidates');
  };

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: 'Pipeline Dashboard', icon: LayoutDashboard },
    { id: 'candidates', label: 'Candidates', icon: Database },
    { id: 'interviews', label: 'Interviews', icon: Calendar },
    { id: 'portal', label: 'Candidate Portal', icon: Globe },
    { id: 'emails', label: 'Communications', icon: Mail },
    ...(isAdmin ? [{ id: 'team' as NavTab, label: 'Team & Access', icon: Users }] : []),
    { id: 'audit', label: 'Audit Trail', icon: Shield },
  ];

  const roleMeta = ROLE_META[staffUser.role];

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#F8FAFC] text-[#111827] flex flex-col lg:flex-row">
        {/* Left Sidebar */}
        <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200/80 bg-white flex flex-col">
          <div className="px-6 py-5 border-b border-slate-200/80 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src="/tjw-logo.png"
                alt="TJW Logo"
                referrerPolicy="no-referrer"
                className="h-10 w-auto object-contain shrink-0"
              />
              <div>
                <div className="font-display text-sm font-semibold text-[#111827] leading-tight">
                  TJW HR
                </div>
                <div className="text-xs text-slate-400 mt-0.5">Recruitment</div>
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="px-4 pt-4 pb-2">
              <button
                type="button"
                onClick={() => setShowIntakeModal(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#C8102E] px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-[#A00D24] shadow-2xs transition-colors cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                New Candidate
              </button>
            </div>
          )}

          <nav className="flex-1 px-4 py-3 space-y-1 overflow-x-auto lg:overflow-visible flex lg:flex-col gap-1 lg:gap-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#C8102E]/10 text-[#C8102E] font-medium'
                      : 'text-slate-600 font-normal hover:bg-slate-50 hover:text-[#111827]'
                  }`}
                >
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#C8102E]' : 'text-slate-400'
                    }`}
                  />
                  <span>{item.label}</span>
                  {item.id === 'candidates' && candidates.length > 0 && (
                    <span
                      className={`ml-auto font-mono text-[11px] tabular-nums ${
                        active ? 'text-[#C8102E]/80' : 'text-slate-400'
                      }`}
                    >
                      {candidates.length}
                    </span>
                  )}
                  {item.id === 'team' && pendingApprovalCount > 0 && (
                    <span
                      title={`${pendingApprovalCount} pending staff access request(s)`}
                      className="ml-auto font-mono text-[11px] font-semibold text-amber-700 tabular-nums"
                    >
                      {pendingApprovalCount} pending
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Staff Profile Footer */}
          <div className="border-t border-slate-200/80 px-5 py-4 bg-slate-50/60">
            <div className="flex items-start justify-between gap-2">
              <button
                type="button"
                onClick={() => setProfileMenuOpen(true)}
                className="min-w-0 text-left group cursor-pointer"
                title="View Role Definition & Access Permissions"
              >
                <div className="text-xs font-semibold text-[#111827] truncate group-hover:text-[#C8102E] transition-colors">
                  {staffUser.name}
                </div>
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  {staffUser.email}
                </div>
                <div
                  className={`mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium ${
                    isAdmin ? 'text-[#C8102E]' : 'text-slate-500'
                  }`}
                >
                  {isAdmin ? <Shield className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  <span>{roleMeta.badgeLabel}</span>
                </div>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Sign out"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/60 hover:text-[#C8102E] transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Top Utility Bar with Interactive Role Permissions Profile Menu */}
          <header className="h-16 sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur px-6 lg:px-8 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <h1 className="font-display text-base font-semibold tracking-tight text-[#111827] truncate">
                {navItems.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {/* Interactive User Profile & Role Permissions Menu */}
              <div className="relative" ref={profileMenuRef}>
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((prev) => !prev)}
                  aria-expanded={profileMenuOpen}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isAdmin
                      ? 'border-[#C8102E]/20 bg-[#C8102E]/[0.06] text-[#C8102E] hover:bg-[#C8102E]/10'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {isAdmin ? <Shield className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>{roleMeta.badgeLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform ${profileMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {profileMenuOpen && (
                  <div className="absolute right-0 mt-2 w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200/80 bg-white shadow-lg z-40 overflow-hidden">
                    <div className="px-4 py-3.5 border-b border-slate-200/80 bg-slate-50/80 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#111827] truncate">
                          {staffUser.name}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 truncate mt-0.5">
                          {staffUser.email}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {staffUser.department}
                          {staffUser.approved_by && (
                            <>
                              {' '}
                              · Approved by{' '}
                              <span className="text-slate-700 font-medium">
                                {staffUser.approved_by}
                              </span>
                            </>
                          )}
                        </div>
                        {staffUser.approved_at && (
                          <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                            Approved: {formatApprovalDateShort(staffUser.approved_at)}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setProfileMenuOpen(false)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700 cursor-pointer"
                        aria-label="Close profile menu"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {/* Role Definition & Access Permissions Reference Card */}
                    <div className="p-4 space-y-3 max-h-[65vh] overflow-y-auto">
                      <div>
                        <div className="text-[11px] font-semibold text-[#111827]">
                          Role Definition &amp; Access Permissions
                        </div>
                        <div className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8102E]">
                          {isAdmin ? <Shield className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          <span>{roleMeta.title}</span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold text-emerald-700">
                          Permitted Actions
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-600 leading-snug">
                          {roleMeta.allowed.map((item) => (
                            <li key={item} className="flex items-start gap-1.5">
                              <Check className="h-3 w-3 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="space-y-1 pt-2 border-t border-slate-100">
                        <div className="text-[11px] font-semibold text-[#C8102E]">
                          Access Restrictions
                        </div>
                        <ul className="space-y-1 text-[11px] text-slate-500 leading-snug">
                          {roleMeta.restricted.map((item) => (
                            <li key={item} className="flex items-start gap-1.5">
                              <Lock className="h-3 w-3 text-[#C8102E] shrink-0 mt-0.5" />
                              <span>{item}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* 2FA Authentication Lock Status & Formal Change Request */}
                      <div className="pt-2.5 border-t border-slate-200/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#111827]">
                            <KeyRound className="h-3.5 w-3.5 text-[#C8102E]" />
                            <span>2FA Authentication Lock</span>
                          </div>
                          <span className="font-mono text-[10px] font-semibold text-slate-700">
                            {staffUser.two_fa_enabled
                              ? `Enabled · ${staffUser.two_fa_method || 'EMAIL_OTP'}`
                              : 'Disabled'}
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-500 leading-snug">
                          {staffUser.two_fa_change_status === 'pending_admin_approval' ? (
                            <span className="font-semibold text-amber-700">
                              Pending System Administrator approval. Current 2FA lock remains enforced.
                            </span>
                          ) : (
                            <span>
                              Locked by security policy — cannot be disabled or modified without System Administrator approval.
                            </span>
                          )}
                        </div>

                        {staffUser.two_fa_approved_by && (
                          <div className="text-[10px] text-slate-400">
                            Last 2FA approval: <span className="font-medium text-slate-700">{staffUser.two_fa_approved_by}</span>
                          </div>
                        )}

                        {twoFaReqFeedback && (
                          <div
                            className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${
                              twoFaReqFeedback.ok
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                : 'border-rose-200 bg-rose-50 text-rose-800'
                            }`}
                          >
                            {twoFaReqFeedback.text}
                          </div>
                        )}

                        {!showTwoFaRequestForm ? (
                          <button
                            type="button"
                            onClick={() => {
                              setTwoFaReqFeedback(null);
                              setShowTwoFaRequestForm(true);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#C8102E] hover:text-[#A00D24] hover:underline cursor-pointer"
                          >
                            <Lock className="h-3 w-3" />
                            <span>
                              {staffUser.two_fa_change_status === 'pending_admin_approval'
                                ? 'Update Pending 2FA Change Request'
                                : 'Request 2FA Change / Reset'}
                            </span>
                          </button>
                        ) : (
                          <form onSubmit={handleSubmitTwoFaRequest} className="space-y-2 pt-1">
                            <select
                              value={twoFaReqAction}
                              onChange={(e) => setTwoFaReqAction(e.target.value as TwoFaRequestedAction)}
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-[#111827] focus:border-[#C8102E] focus:outline-none"
                            >
                              <option value="RESET_2FA">Reset 2FA Enrollment (Email OTP)</option>
                              <option value="SWITCH_TO_AUTHENTICATOR_APP">Switch to Authenticator App</option>
                              <option value="SWITCH_TO_EMAIL_OTP">Switch to Email OTP</option>
                              <option value="DISABLE_2FA">Request Temporary 2FA Disable</option>
                              <option value="ENABLE_2FA">Enable 2FA Protection</option>
                            </select>
                            <textarea
                              rows={2}
                              required
                              minLength={5}
                              value={twoFaReqReason}
                              onChange={(e) => setTwoFaReqReason(e.target.value)}
                              placeholder="Reason for 2FA change (reviewed by System Administrator)..."
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-[#111827] focus:border-[#C8102E] focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setShowTwoFaRequestForm(false)}
                                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={submittingTwoFaReq}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#C8102E] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#A00D24] disabled:opacity-50 cursor-pointer"
                              >
                                {submittingTwoFaReq && <Loader2 className="h-3 w-3 animate-spin" />}
                                <span>Submit to Admin</span>
                              </button>
                            </div>
                          </form>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span>Session lock: auto-logout after 10 minutes of inactivity.</span>
                      </div>
                    </div>

                    <div className="px-4 py-3 border-t border-slate-200/80 bg-slate-50/70 flex items-center justify-between gap-2">
                      {isAdmin ? (
                        <button
                          type="button"
                          onClick={() => {
                            setProfileMenuOpen(false);
                            setActiveTab('team');
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8102E] hover:text-[#A00D24] hover:underline cursor-pointer"
                        >
                          <Users className="h-3.5 w-3.5" />
                          <span>Manage Team &amp; Approvals</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-500">View &amp; Review Only</span>
                      )}

                      <button
                        type="button"
                        onClick={handleLogout}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-xs font-medium text-[#C8102E] hover:bg-rose-50 cursor-pointer"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>Sign Out</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => void refreshWorkspace({ showSpinner: true })}
                disabled={loadingWorkspace}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#111827] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${loadingWorkspace ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </header>

          {/* View Body */}
          <main className="flex-1 p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
            {activeTab === 'dashboard' && (
              <DashboardView
                candidates={candidates}
                slots={slots}
                role={staffUser.role}
                onOpenIntake={() => setShowIntakeModal(true)}
                onSelectCandidate={(c) => setSelectedCandidateId(c.id)}
                onNavigateToDatabase={handleNavigateToDatabase}
                onSendBatchDocReminders={handleBatchDocReminders}
                sendingBatchReminders={sendingBatchReminders}
              />
            )}

            {activeTab === 'candidates' && (
              <CandidateTableView
                candidates={candidates}
                filters={filters}
                onChangeFilters={setFilters}
                onResetFilters={() => setFilters(EMPTY_FILTERS)}
                onSelectCandidate={(c) => setSelectedCandidateId(c.id)}
                onExportCsv={handleExportCsv}
                exportingCsv={exportingCsv}
                role={staffUser.role}
                onNotify={notify}
                onWhatsAppLogged={() => void refreshWorkspace()}
              />
            )}

            {activeTab === 'interviews' && (
              <InterviewSchedulerView
                slots={slots}
                candidates={candidates}
                staffUser={staffUser}
                onRefresh={refreshWorkspace}
                onSelectCandidate={(c) => setSelectedCandidateId(c.id)}
                onNotify={notify}
              />
            )}

            {activeTab === 'portal' && (
              <CandidatePortalView
                candidates={candidates}
                initialCandidateId={portalPreviewCandidateId}
                readOnly={!isAdmin}
                onRefreshWorkspace={refreshWorkspace}
                onNotify={notify}
              />
            )}

            {activeTab === 'emails' && (
              <CommunicationsAndAuditView
                mode="emails"
                emailLogs={emailLogs}
                auditLogs={auditLogs}
                staffUsers={staffUsers}
                candidates={candidates}
                currentUser={staffUser}
                onRefresh={refreshWorkspace}
                onNotify={notify}
              />
            )}

            {activeTab === 'team' && isAdmin && (
              <CommunicationsAndAuditView
                mode="team"
                emailLogs={emailLogs}
                auditLogs={auditLogs}
                staffUsers={staffUsers}
                candidates={candidates}
                currentUser={staffUser}
                onRefresh={refreshWorkspace}
                onNotify={notify}
                onForceGlobalLogout={handleForceGlobalLogout}
              />
            )}

            {activeTab === 'audit' && (
              <CommunicationsAndAuditView
                mode="audit"
                emailLogs={emailLogs}
                auditLogs={auditLogs}
                staffUsers={staffUsers}
                candidates={candidates}
                currentUser={staffUser}
                onRefresh={refreshWorkspace}
                onNotify={notify}
              />
            )}
          </main>
        </div>

        {/* Modals & Drawers */}
        {isAdmin && showIntakeModal && (
          <CandidateIntakeModal
            existingCandidates={candidates}
            onClose={() => setShowIntakeModal(false)}
            onRegistered={async (cand) => {
              setShowIntakeModal(false);
              await refreshWorkspace();
              setSelectedCandidateId(cand.id);
              notify(`Registered ${cand.full_name} (${cand.candidate_code}).`);
            }}
          />
        )}

        {selectedCandidate && (
          <CandidateDetailDrawer
            key={selectedCandidate.id}
            candidate={selectedCandidate}
            slots={slots}
            staffUser={staffUser}
            onClose={() => setSelectedCandidateId(null)}
            onCandidateSynced={(freshCandidate) => {
              setCandidates((prev) =>
                prev.map((c) => (c.id === freshCandidate.id ? freshCandidate : c))
              );
            }}
            onUpdated={async (updatedCandidate) => {
              if (updatedCandidate) {
                setCandidates((prev) =>
                  prev.map((c) => (c.id === updatedCandidate.id ? updatedCandidate : c))
                );
              }
              await refreshWorkspace();
            }}
            onNotify={notify}
            onOpenPortalPreview={(cand) => {
              setSelectedCandidateId(null);
              setPortalPreviewCandidateId(cand.id);
              setActiveTab('portal');
            }}
          />
        )}

        {/* 9-Minute PDPA Inactivity Auto-Logout Countdown Warning Modal */}
        {idleWarningSecondsLeft !== null && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="idle-warning-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          >
            <div className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white shadow-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-amber-100 bg-amber-50/80 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
                  <h2 id="idle-warning-title" className="text-sm font-semibold text-amber-900">
                    Inactivity Timeout Warning
                  </h2>
                </div>
                <span className="font-mono text-sm font-bold text-[#C8102E] tabular-nums">
                  {idleWarningSecondsLeft}s
                </span>
              </div>

              <div className="p-5 space-y-4">
                <p className="text-xs leading-relaxed text-slate-600">
                  You have been idle for 9 minutes. You will be automatically logged out in{' '}
                  <strong className="font-mono text-[#C8102E] tabular-nums">
                    {idleWarningSecondsLeft} second{idleWarningSecondsLeft === 1 ? '' : 's'}
                  </strong>{' '}
                  for data security unless you click <strong>Stay Signed In</strong>.
                </p>

                <div className="flex items-center justify-end gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out Now</span>
                  </button>
                  <button
                    type="button"
                    disabled={keepingAlive}
                    onClick={() => void handleStaySignedIn()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] disabled:opacity-60 cursor-pointer"
                  >
                    {keepingAlive ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Shield className="h-3.5 w-3.5" />
                    )}
                    <span>{keepingAlive ? 'Extending Session...' : 'Stay Signed In'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Toast Notification */}
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-[#111827] px-4 py-2.5 text-xs font-medium text-white shadow-lg">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}
      </div>
    </ErrorBoundary>
  );
}
