import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileSearch,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  CandidateRecord,
  InterviewSlot,
  StaffRole,
  STATUS_META,
  WORKFLOW_STAGES,
} from '../types/ats';
import {
  computeDashboardKPIs,
  formatTimestamp,
  getMissingMandatoryDocs,
  hasPendingDocs,
} from '../lib/atsHelpers';

interface DashboardViewProps {
  candidates: CandidateRecord[];
  slots: InterviewSlot[];
  role: StaffRole;
  onOpenIntake: () => void;
  onSelectCandidate: (candidate: CandidateRecord) => void;
  onNavigateToDatabase: (presetFilter?: { stage?: number; status?: string }) => void;
  onSendBatchDocReminders: (targets: CandidateRecord[]) => Promise<void>;
  sendingBatchReminders: boolean;
}

interface FunnelPhaseConfig {
  id: string;
  index: string;
  title: string;
  rangeLabel: string;
  stages: number[];
}

const FUNNEL_PHASES: FunnelPhaseConfig[] = [
  {
    id: 'sourcing',
    index: '01',
    title: 'Sourcing & Screening',
    rangeLabel: 'Stages 1–4',
    stages: [1, 2, 3, 4],
  },
  {
    id: 'forms',
    index: '02',
    title: 'Forms & Assessments',
    rangeLabel: 'Stages 5–6',
    stages: [5, 6],
  },
  {
    id: 'qualification',
    index: '03',
    title: 'Qualification & Review',
    rangeLabel: 'Stages 7–8',
    stages: [7, 8],
  },
  {
    id: 'interview',
    index: '04',
    title: 'Interview & Evaluation',
    rangeLabel: 'Stages 9–12',
    stages: [9, 10, 11, 12],
  },
  {
    id: 'offer',
    index: '05',
    title: 'Offer & Onboarding',
    rangeLabel: 'Stages 13–15',
    stages: [13, 14, 15],
  },
];

const STAGE_TONE_STYLES: Record<'neutral' | 'teal' | 'amber' | 'green' | 'red', string> = {
  neutral: 'bg-slate-100 text-slate-600',
  teal: 'bg-[#C8102E]/10 text-[#C8102E]',
  amber: 'bg-amber-50 text-amber-700',
  green: 'bg-emerald-50 text-emerald-700',
  red: 'bg-rose-50 text-rose-700',
};

interface ActionItem {
  candidate: CandidateRecord;
  category: 'docs' | 'review' | 'evaluation' | 'screening' | 'offer';
  priority: number;
  tag: string;
  detail: string;
  tone: 'amber' | 'crimson';
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  candidates,
  slots,
  role,
  onOpenIntake,
  onSelectCandidate,
  onNavigateToDatabase,
  onSendBatchDocReminders,
  sendingBatchReminders,
}) => {
  const isAdmin = role === 'administrator';
  const [departmentFilter, setDepartmentFilter] = useState<string>('');
  const [showAllStages, setShowAllStages] = useState<boolean>(false);
  const [rightPanelMode, setRightPanelMode] = useState<'interviews' | 'activity' | null>(null);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const c of candidates) {
      if (c.department) set.add(c.department);
    }
    return Array.from(set).sort();
  }, [candidates]);

  const filteredCandidates = useMemo(() => {
    if (!departmentFilter) return candidates;
    return candidates.filter((c) => c.department === departmentFilter);
  }, [candidates, departmentFilter]);

  const kpis = useMemo(() => computeDashboardKPIs(filteredCandidates), [filteredCandidates]);

  const activeCandidateCount = useMemo(
    () =>
      filteredCandidates.filter(
        (c) =>
          c.status !== 'rejected_screening' &&
          c.status !== 'not_qualified' &&
          c.status !== 'rejected_post_interview' &&
          c.status !== 'offer_rejected' &&
          c.status !== 'offer_expired'
      ).length,
    [filteredCandidates]
  );

  const stageCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const c of filteredCandidates) {
      map.set(c.stage, (map.get(c.stage) ?? 0) + 1);
    }
    return WORKFLOW_STAGES.map((s) => ({
      ...s,
      count: map.get(s.stage) ?? 0,
    }));
  }, [filteredCandidates]);

  const phaseSummaries = useMemo(() => {
    const stageMap = new Map<number, number>();
    for (const s of stageCounts) {
      stageMap.set(s.stage, s.count);
    }

    const total = Math.max(1, filteredCandidates.length);
    return FUNNEL_PHASES.map((phase) => {
      let count = 0;
      let leadStage = phase.stages[0];
      let leadStageCount = -1;

      for (const st of phase.stages) {
        const c = stageMap.get(st) ?? 0;
        count += c;
        if (c > leadStageCount) {
          leadStageCount = c;
          leadStage = st;
        }
      }

      return {
        ...phase,
        count,
        sharePct: filteredCandidates.length > 0 ? Math.round((count / total) * 100) : 0,
        targetStage: leadStage,
      };
    });
  }, [stageCounts, filteredCandidates.length]);

  const maxPhaseCount = useMemo(
    () => Math.max(1, ...phaseSummaries.map((p) => p.count)),
    [phaseSummaries]
  );

  const maxStageCount = useMemo(
    () => Math.max(1, ...stageCounts.map((s) => s.count)),
    [stageCounts]
  );

  const pendingDocsQueue = useMemo(
    () => filteredCandidates.filter((c) => hasPendingDocs(c)),
    [filteredCandidates]
  );

  const actionItems = useMemo<ActionItem[]>(() => {
    const items: ActionItem[] = [];

    for (const c of filteredCandidates) {
      if (hasPendingDocs(c)) {
        const missing = getMissingMandatoryDocs(c);
        items.push({
          candidate: c,
          category: 'docs',
          priority: 1,
          tag: 'Missing Docs',
          detail: `${missing.length} required ${missing.length === 1 ? 'item' : 'items'} outstanding`,
          tone: 'amber',
        });
      } else if (c.status === 'docs_under_review') {
        items.push({
          candidate: c,
          category: 'review',
          priority: 2,
          tag: 'Review Docs',
          detail: 'Submitted forms & certificates awaiting verification',
          tone: 'amber',
        });
      } else if (
        (c.status === 'interview_completed' || c.status === 'interview_confirmed') &&
        c.post_interview_decision === 'pending' &&
        c.stage >= 11
      ) {
        items.push({
          candidate: c,
          category: 'evaluation',
          priority: 3,
          tag: 'Panel Evaluation',
          detail: 'Interview complete — awaiting hiring decision',
          tone: 'amber',
        });
      } else if (c.status === 'new' || c.status === 'pending_screening') {
        items.push({
          candidate: c,
          category: 'screening',
          priority: 4,
          tag: 'Initial Screening',
          detail: `${c.source} · ${c.ai_score}% AI fit`,
          tone: 'crimson',
        });
      } else if (c.offer?.status === 'Offer Sent' || c.offer?.status === 'Pending Response') {
        items.push({
          candidate: c,
          category: 'offer',
          priority: 5,
          tag: 'Offer Pending',
          detail: c.offer.deadline_date
            ? `Awaiting response · due ${c.offer.deadline_date}`
            : 'Awaiting candidate offer response',
          tone: 'crimson',
        });
      }
    }

    return items.sort((a, b) => {
      if (a.priority !== b.priority) return a.priority - b.priority;
      return (b.candidate.updated_at || '').localeCompare(a.candidate.updated_at || '');
    });
  }, [filteredCandidates]);

  const upcomingBookedSlots = useMemo(() => {
    return slots
      .filter((s) => s.booked_count > 0 && s.status === 'ACTIVE')
      .filter((s) => {
        if (!departmentFilter) return true;
        const activeBooking = s.bookings.find(
          (b) => b.status === 'CONFIRMED' || b.status === 'COMPLETED'
        );
        const cand = activeBooking
          ? candidates.find((c) => c.id === activeBooking.candidate_id)
          : undefined;
        return s.department === departmentFilter || cand?.department === departmentFilter;
      })
      .slice(0, 6);
  }, [slots, departmentFilter, candidates]);

  const recentCandidates = useMemo(() => {
    return [...filteredCandidates]
      .sort((a, b) =>
        (b.updated_at || b.created_at || '').localeCompare(a.updated_at || a.created_at || '')
      )
      .slice(0, 6);
  }, [filteredCandidates]);

  const activeRightTab =
    rightPanelMode ?? (upcomingBookedSlots.length > 0 ? 'interviews' : 'activity');

  const handleNavigateScreening = () => {
    const hasPending = filteredCandidates.some((c) => c.status === 'pending_screening');
    const hasNew = filteredCandidates.some((c) => c.status === 'new');
    if (hasPending) {
      onNavigateToDatabase({ status: 'pending_screening' });
    } else if (hasNew) {
      onNavigateToDatabase({ status: 'new' });
    } else {
      onNavigateToDatabase();
    }
  };

  const handleNavigateInterviews = () => {
    const hasConfirmed = filteredCandidates.some((c) => c.status === 'interview_confirmed');
    if (hasConfirmed) {
      onNavigateToDatabase({ status: 'interview_confirmed' });
    } else {
      onNavigateToDatabase();
    }
  };

  const handleNavigateOffers = () => {
    const hasAccepted = filteredCandidates.some((c) => c.status === 'offer_accepted');
    const hasSent = filteredCandidates.some((c) => c.status === 'offer_sent');
    const hasPending = filteredCandidates.some((c) => c.status === 'offer_pending');
    if (hasPending) {
      onNavigateToDatabase({ status: 'offer_pending' });
    } else if (hasSent) {
      onNavigateToDatabase({ status: 'offer_sent' });
    } else if (hasAccepted) {
      onNavigateToDatabase({ status: 'offer_accepted' });
    } else {
      onNavigateToDatabase();
    }
  };

  const handleFocusActionQueue = () => {
    const el = document.getElementById('dashboard-action-required');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      onNavigateToDatabase();
    }
  };

  if (candidates.length === 0) {
    return (
      <div className="bg-white border border-slate-200/70 rounded-2xl shadow-sm p-10 max-w-3xl mx-auto mt-6">
        <h2 className="font-display text-2xl font-semibold tracking-tight text-[#111827] [text-wrap:balance]">
          Welcome to TJW HR Recruitment
        </h2>
        <p className="text-sm text-slate-500 mt-2.5 leading-relaxed max-w-2xl">
          Your recruitment workspace is ready. Register your first candidate to begin screening,
          academic document verification, interview scheduling, and MYR offer management.
        </p>

        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-3 mt-7">
            <button
              type="button"
              onClick={onOpenIntake}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#C8102E] hover:bg-[#A00D24] rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              Register First Candidate
            </button>
          </div>
        ) : (
          <div className="mt-6 rounded-xl bg-slate-50 px-4 py-3 text-xs text-slate-600">
            You are signed in with <strong>Manager (View Only)</strong> access. Once an
            Administrator registers candidates, live metrics and pipeline progress will appear here
            automatically.
          </div>
        )}

        <div className="grid sm:grid-cols-3 gap-6 mt-8 pt-6 border-t border-slate-100 text-xs text-slate-500">
          <div>
            <p className="font-semibold text-[#111827]">01. Sourcing &amp; Screening</p>
            <p className="mt-1 leading-relaxed">
              JobStreet and Email intake with AI match scoring and duplicate contact detection.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#111827]">02. Forms &amp; Verification</p>
            <p className="mt-1 leading-relaxed">
              Candidate self-service portal for online forms, assessments, and academic certificates.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#111827]">03. Interviews &amp; Offers</p>
            <p className="mt-1 leading-relaxed">
              Slot scheduling, panel evaluations, and MYR employment offer tracking.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const kpiCards = [
    {
      label: 'Active Candidates',
      value: activeCandidateCount,
      icon: Users,
      iconTone: 'bg-[#C8102E]/10 text-[#C8102E]',
      valueTone: 'text-[#111827]',
      onClick: () => onNavigateToDatabase(),
    },
    {
      label: 'Pending Screening',
      value: kpis.pendingResumeScreening,
      icon: FileSearch,
      iconTone:
        kpis.pendingResumeScreening > 0
          ? 'bg-amber-50 text-amber-700'
          : 'bg-slate-100 text-slate-500',
      valueTone: kpis.pendingResumeScreening > 0 ? 'text-[#111827]' : 'text-slate-700',
      onClick: handleNavigateScreening,
    },
    {
      label: 'Interviews Scheduled',
      value: kpis.confirmedInterviews,
      icon: Calendar,
      iconTone: 'bg-slate-100 text-slate-700',
      valueTone: 'text-[#111827]',
      onClick: handleNavigateInterviews,
    },
    {
      label: 'Offers & Hired',
      value: kpis.employmentOffersSent,
      icon: CheckCircle2,
      iconTone:
        kpis.offersAccepted > 0
          ? 'bg-emerald-50 text-emerald-700'
          : 'bg-slate-100 text-slate-700',
      valueTone: kpis.offersAccepted > 0 ? 'text-emerald-700' : 'text-[#111827]',
      onClick: handleNavigateOffers,
    },
    {
      label: 'Needs Action',
      value: actionItems.length,
      icon: AlertCircle,
      iconTone:
        actionItems.length > 0
          ? 'bg-amber-50 text-amber-700'
          : 'bg-slate-100 text-slate-500',
      valueTone: actionItems.length > 0 ? 'text-amber-700' : 'text-slate-700',
      onClick: handleFocusActionQueue,
    },
  ];

  return (
    <div className="space-y-7">
      {/* Row 1 — Minimal Executive Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Pipeline Dashboard
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Recruitment overview
            {departmentFilter ? ` · ${departmentFilter}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {departments.length > 1 && (
            <select
              aria-label="Filter dashboard by department"
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-xs font-medium text-slate-700 shadow-2xs focus:border-[#C8102E] focus:outline-none cursor-pointer"
            >
              <option value="">All Departments</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => onNavigateToDatabase()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-[#111827] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>View Candidates</span>
            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={onOpenIntake}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] hover:bg-[#A00D24] px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Candidate</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2 — Key KPI Strip */}
      <section
        aria-label="Key recruitment metrics"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4"
      >
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="group bg-white border border-slate-200/70 rounded-2xl shadow-sm p-5 text-left hover:border-[#C8102E]/35 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/25"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500 truncate">
                  {card.label}
                </span>
                <span
                  className={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 ${card.iconTone}`}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </div>
              <div
                className={`font-display tabular-nums text-3xl font-semibold tracking-tight mt-3 ${card.valueTone}`}
              >
                {card.value}
              </div>
            </button>
          );
        })}
      </section>

      {/* Row 3 — Streamlined Stage Funnel (5 Grouped Phases + On-Demand 15-Stage Breakdown) */}
      <section className="bg-white border border-slate-200/70 rounded-2xl shadow-sm p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div>
            <h3 className="font-display text-base font-semibold text-[#111827]">
              Hiring Funnel
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {filteredCandidates.length}{' '}
              {filteredCandidates.length === 1 ? 'candidate' : 'candidates'} across 5 recruitment
              phases
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAllStages((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white hover:bg-slate-50 px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:text-[#111827] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{showAllStages ? 'Hide 15-stage detail' : 'Expand all 15 stages'}</span>
            {showAllStages ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>
        </div>

        {/* 5 Clean Horizontal Phases */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-5">
          {phaseSummaries.map((phase) => {
            const barWidth =
              phase.count > 0 ? Math.max(10, Math.round((phase.count / maxPhaseCount) * 100)) : 0;

            return (
              <button
                key={phase.id}
                type="button"
                onClick={() => onNavigateToDatabase({ stage: phase.targetStage })}
                className="group rounded-xl p-4 text-left hover:bg-slate-50/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C8102E]/25"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                  <span>{phase.index}</span>
                  <span>{phase.rangeLabel}</span>
                </div>

                <div className="text-sm font-medium text-slate-800 group-hover:text-[#C8102E] transition-colors mt-1.5 truncate">
                  {phase.title}
                </div>

                <div className="flex items-baseline justify-between gap-2 mt-3.5">
                  <span className="font-display tabular-nums text-2xl font-semibold text-[#111827]">
                    {phase.count}
                  </span>
                  <span className="font-mono tabular-nums text-xs text-slate-400">
                    {phase.sharePct}%
                  </span>
                </div>

                <div className="mt-3 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#C8102E] transition-all duration-300"
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>

        {/* Optional Expandable 15-Stage Granular Breakdown */}
        {showAllStages && (
          <div className="mt-6 pt-6 border-t border-slate-100">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-slate-500">
                15-stage breakdown — click any stage to filter candidates
              </span>
              <span className="font-mono tabular-nums text-xs text-slate-400">
                {filteredCandidates.length} total
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-1">
              {stageCounts.map((s) => {
                const pct =
                  s.count > 0 ? Math.max(10, Math.round((s.count / maxStageCount) * 100)) : 0;

                return (
                  <button
                    key={s.stage}
                    type="button"
                    onClick={() => onNavigateToDatabase({ stage: s.stage })}
                    className="flex items-center gap-3 py-2 px-2.5 -mx-2.5 rounded-lg text-left hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <span className="font-mono tabular-nums text-[11px] text-slate-400 w-5 shrink-0">
                      {String(s.stage).padStart(2, '0')}
                    </span>
                    <span className="text-xs font-medium text-slate-700 truncate flex-1">
                      {s.title}
                    </span>
                    <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden shrink-0">
                      <div
                        className="h-full rounded-full bg-[#C8102E]/85"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="font-mono tabular-nums text-xs font-semibold text-[#111827] w-6 text-right shrink-0">
                      {s.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Row 4 — Actionable Focus (2-Column Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Action Required / Pending Tasks */}
        <section
          id="dashboard-action-required"
          className="bg-white border border-slate-200/70 rounded-2xl shadow-sm p-6 flex flex-col"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111827]">
                Action Required
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {actionItems.length === 0
                  ? 'No candidates waiting on immediate follow-up'
                  : `${actionItems.length} ${actionItems.length === 1 ? 'candidate' : 'candidates'} needing attention`}
              </p>
            </div>

            {isAdmin && pendingDocsQueue.length > 0 && (
              <button
                type="button"
                disabled={sendingBatchReminders}
                onClick={() => onSendBatchDocReminders(pendingDocsQueue)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E]/10 hover:bg-[#C8102E]/15 disabled:opacity-50 px-3 py-1.5 text-xs font-medium text-[#C8102E] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>
                  {sendingBatchReminders
                    ? 'Sending...'
                    : `Remind Docs (${pendingDocsQueue.length})`}
                </span>
              </button>
            )}
          </div>

          {actionItems.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-600/80 mb-2.5" />
              <p className="text-sm font-medium text-slate-700">All caught up</p>
              <p className="text-xs text-slate-400 mt-1 max-w-xs">
                Screening, document checks, and interview evaluations are up to date.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 mt-1 flex-1">
              {actionItems.slice(0, 6).map((item) => (
                <button
                  key={item.candidate.id}
                  type="button"
                  onClick={() => onSelectCandidate(item.candidate)}
                  className="group w-full py-3.5 px-3 -mx-3 flex items-center justify-between gap-4 text-left rounded-xl hover:bg-slate-50/80 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#111827] group-hover:text-[#C8102E] transition-colors truncate">
                      {item.candidate.full_name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {item.candidate.position} · {item.detail}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-medium whitespace-nowrap ${
                        item.tone === 'amber' ? 'text-amber-700' : 'text-[#C8102E]'
                      }`}
                    >
                      {item.tag}
                    </span>
                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-[#C8102E] transition-colors" />
                  </div>
                </button>
              ))}
            </div>
          )}

          {actionItems.length > 6 && (
            <div className="pt-4 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => onNavigateToDatabase()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8102E] hover:text-[#A00D24] cursor-pointer"
              >
                <span>View all {actionItems.length} candidates needing action</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>

        {/* Right: Upcoming Interviews & Recent Activity */}
        <section className="bg-white border border-slate-200/70 rounded-2xl shadow-sm p-6 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div>
              <h3 className="font-display text-base font-semibold text-[#111827]">
                {activeRightTab === 'interviews' ? 'Upcoming Interviews' : 'Recent Activity'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {activeRightTab === 'interviews'
                  ? `${upcomingBookedSlots.length} confirmed ${upcomingBookedSlots.length === 1 ? 'session' : 'sessions'}`
                  : 'Latest candidate updates across the pipeline'}
              </p>
            </div>

            <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100/90 shrink-0">
              <button
                type="button"
                onClick={() => setRightPanelMode('interviews')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activeRightTab === 'interviews'
                    ? 'bg-white text-[#111827] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Interviews
              </button>
              <button
                type="button"
                onClick={() => setRightPanelMode('activity')}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activeRightTab === 'activity'
                    ? 'bg-white text-[#111827] shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                Recent
              </button>
            </div>
          </div>

          {activeRightTab === 'interviews' ? (
            upcomingBookedSlots.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-10 text-center">
                <Calendar className="w-7 h-7 text-slate-300 mb-2.5" />
                <p className="text-sm font-medium text-slate-700">No upcoming interviews</p>
                <p className="text-xs text-slate-400 mt-1 max-w-xs">
                  Confirmed interview slots booked by candidates will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 mt-1 flex-1">
                {upcomingBookedSlots.map((slot) => {
                  const activeBooking = slot.bookings.find(
                    (b) => b.status === 'CONFIRMED' || b.status === 'COMPLETED'
                  );
                  const cand = activeBooking
                    ? candidates.find((c) => c.id === activeBooking.candidate_id)
                    : undefined;
                  const meta = cand ? STATUS_META[cand.status] : null;

                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => cand && onSelectCandidate(cand)}
                      className="group w-full py-3.5 px-3 -mx-3 flex items-center justify-between gap-4 text-left rounded-xl hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#111827] group-hover:text-[#C8102E] transition-colors truncate">
                          {activeBooking?.candidate_name ||
                            `${slot.booked_count}/${slot.capacity} Booked`}
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {cand?.position || slot.department} · {slot.mode} ·{' '}
                          {slot.interviewer_name}
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end gap-1">
                        {meta && (
                          <span
                            className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${STAGE_TONE_STYLES[meta.tone]}`}
                          >
                            {meta.label}
                          </span>
                        )}
                        <span className="font-mono tabular-nums text-[11px] text-slate-500 whitespace-nowrap">
                          {slot.date} · {slot.start_time}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="divide-y divide-slate-100 mt-1 flex-1">
              {recentCandidates.map((c) => {
                const meta = STATUS_META[c.status];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onSelectCandidate(c)}
                    className="group w-full py-3.5 px-3 -mx-3 flex items-center justify-between gap-4 text-left rounded-xl hover:bg-slate-50/80 transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#111827] group-hover:text-[#C8102E] transition-colors truncate">
                        {c.full_name}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 truncate">
                        {c.position} · {c.department}
                      </div>
                    </div>

                    <div className="text-right shrink-0 flex flex-col items-end gap-1">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap ${STAGE_TONE_STYLES[meta.tone]}`}
                      >
                        {meta.label}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap">
                        {formatTimestamp(c.updated_at || c.created_at)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
