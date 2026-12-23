import React, { useMemo } from 'react';
import { Download, RotateCcw, Search, Lock, MessageCircle } from 'lucide-react';
import {
  CandidateFilters,
  CandidateRecord,
  DEPARTMENTS,
  OfferStatus,
  POSITIONS,
  ROLE_META,
  StaffRole,
  STATUS_META,
  WORKFLOW_STAGES,
} from '../types/ats';
import {
  buildWhatsAppMessage,
  filterCandidates,
  formatMalaysiaWhatsAppUrl,
  getDefaultWhatsAppTemplateKey,
  getStageTitle,
  getWhatsAppTemplateLabel,
  normalizeMalaysiaMobile,
  openExternalWhatsAppUrl,
} from '../lib/atsHelpers';
import { logWhatsAppOutreach } from '../lib/apiService';

interface CandidateTableViewProps {
  candidates: CandidateRecord[];
  filters: CandidateFilters;
  onChangeFilters: (next: CandidateFilters) => void;
  onResetFilters: () => void;
  onSelectCandidate: (candidate: CandidateRecord) => void;
  onExportCsv: (filtered: CandidateRecord[]) => Promise<void>;
  exportingCsv: boolean;
  role: StaffRole;
  onNotify?: (message: string) => void;
  onWhatsAppLogged?: () => void;
}

const STATUS_PILL_CLASS: Record<'neutral' | 'teal' | 'amber' | 'green' | 'red', string> = {
  neutral: 'bg-slate-100 text-slate-600',
  teal: 'bg-[#C8102E]/10 text-[#C8102E]',
  amber: 'bg-amber-50 text-amber-700',
  green: 'bg-emerald-50 text-emerald-700',
  red: 'bg-rose-50 text-rose-700',
};

export const CandidateTableView: React.FC<CandidateTableViewProps> = ({
  candidates,
  filters,
  onChangeFilters,
  onResetFilters,
  onSelectCandidate,
  onExportCsv,
  exportingCsv,
  role,
  onNotify,
  onWhatsAppLogged,
}) => {
  const filtered = useMemo(() => filterCandidates(candidates, filters), [candidates, filters]);

  const dynamicPositions = useMemo(() => {
    const set = new Set<string>([...POSITIONS, ...candidates.map((c) => c.position)]);
    return Array.from(set).sort();
  }, [candidates]);

  const isAdmin = role === 'administrator';
  const canExport = ROLE_META[role].canExportCsv;

  const handleRowWhatsApp = (e: React.MouseEvent, candidate: CandidateRecord) => {
    e.stopPropagation();
    if (!isAdmin) return;
    const normalized = normalizeMalaysiaMobile(candidate.phone);
    const templateKey = getDefaultWhatsAppTemplateKey(candidate.stage);
    const message = buildWhatsAppMessage(candidate, templateKey);
    const waUrl = formatMalaysiaWhatsAppUrl(candidate.phone, message);
    if (!waUrl || !normalized) return;

    openExternalWhatsAppUrl(waUrl);
    const templateLabel = getWhatsAppTemplateLabel(templateKey);
    onNotify?.(`Opened WhatsApp for ${candidate.full_name} (+${normalized}) · ${templateLabel}`);

    void logWhatsAppOutreach(candidate.id, {
      phone: candidate.phone,
      normalizedPhone: normalized,
      templateName: templateLabel,
      pageVisited: 'Candidate Database',
    })
      .then(() => {
        onWhatsAppLogged?.();
      })
      .catch(() => {
        // Non-blocking audit log call
      });
  };

  const filterControlClass =
    'w-full px-2.5 py-2 text-xs text-[#111827] bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E] transition-colors';

  return (
    <div className="space-y-6">
      {/* Search & Filter Bar */}
      <section className="bg-white border border-slate-200/70 rounded-2xl shadow-sm p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => onChangeFilters({ ...filters, search: e.target.value })}
              placeholder="Search name, code, email, skill, or role..."
              className="w-full pl-10 pr-3.5 py-2 text-sm text-[#111827] placeholder:text-slate-400 bg-slate-50/70 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E] transition-colors"
            />
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-[#111827] border border-slate-200 rounded-xl bg-white hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
              <span>Reset Filters</span>
            </button>

            {canExport ? (
              <button
                type="button"
                disabled={exportingCsv || filtered.length === 0}
                onClick={() => onExportCsv(filtered)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C8102E] hover:bg-[#A00D24] disabled:opacity-50 rounded-xl transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exportingCsv ? 'Exporting...' : `Export CSV (${filtered.length})`}</span>
              </button>
            ) : (
              <div
                title="Excel/CSV exports require System Administrator privileges."
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-500 bg-slate-50 border border-slate-200 rounded-xl whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-slate-400" />
                <span>Export · Admin Only</span>
              </div>
            )}
          </div>
        </div>

        {/* All 8 Filter Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 pt-4 border-t border-slate-100">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">App Date From</label>
            <input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => onChangeFilters({ ...filters, dateFrom: e.target.value })}
              className={`${filterControlClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">App Date To</label>
            <input
              type="date"
              value={filters.dateTo}
              onChange={(e) => onChangeFilters({ ...filters, dateTo: e.target.value })}
              className={`${filterControlClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Position</label>
            <select
              value={filters.position}
              onChange={(e) => onChangeFilters({ ...filters, position: e.target.value })}
              className={filterControlClass}
            >
              <option value="">All Positions</option>
              {dynamicPositions.map((pos) => (
                <option key={pos} value={pos}>
                  {pos}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Department</label>
            <select
              value={filters.department}
              onChange={(e) => onChangeFilters({ ...filters, department: e.target.value })}
              className={filterControlClass}
            >
              <option value="">All Departments</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Source</label>
            <select
              value={filters.source}
              onChange={(e) =>
                onChangeFilters({ ...filters, source: e.target.value as CandidateFilters['source'] })
              }
              className={filterControlClass}
            >
              <option value="">All Sources</option>
              <option value="JobStreet">JobStreet</option>
              <option value="Email">Email</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Stage (1–15)</label>
            <select
              value={filters.stage}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  stage: e.target.value === '' ? '' : Number(e.target.value),
                })
              }
              className={filterControlClass}
            >
              <option value="">All Stages</option>
              {WORKFLOW_STAGES.map((s) => (
                <option key={s.stage} value={s.stage}>
                  {String(s.stage).padStart(2, '0')} · {s.shortTitle}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Interview Date</label>
            <input
              type="date"
              value={filters.interviewDate}
              onChange={(e) => onChangeFilters({ ...filters, interviewDate: e.target.value })}
              className={`${filterControlClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Offer Status</label>
            <select
              value={filters.offerStatus}
              onChange={(e) =>
                onChangeFilters({
                  ...filters,
                  offerStatus: e.target.value as '' | OfferStatus | 'NONE',
                })
              }
              className={filterControlClass}
            >
              <option value="">All Offers</option>
              <option value="Offer Sent">Offer Sent</option>
              <option value="Pending Response">Pending Response</option>
              <option value="Accepted">Accepted</option>
              <option value="Rejected">Rejected</option>
              <option value="Expired">Expired</option>
              <option value="NONE">No Offer Yet</option>
            </select>
          </div>
        </div>
      </section>

      {/* Candidate Data Table */}
      <section className="bg-white border border-slate-200/70 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-3.5 border-b border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong className="font-mono tabular-nums text-[#111827]">{filtered.length}</strong> of{' '}
            <span className="font-mono tabular-nums">{candidates.length}</span> candidates
          </span>
          <span className="text-slate-400">
            Click any row to open candidate details
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                <th className="py-3 px-5 whitespace-nowrap">Candidate</th>
                <th className="py-3 px-4 whitespace-nowrap">Position &amp; Department</th>
                <th className="py-3 px-4 whitespace-nowrap">Source · Applied</th>
                <th className="py-3 px-4 whitespace-nowrap text-right">AI Fit</th>
                <th className="py-3 px-4 whitespace-nowrap">Stage</th>
                <th className="py-3 px-4 whitespace-nowrap">Status</th>
                <th className="py-3 px-4 whitespace-nowrap">Interview / Offer</th>
                {isAdmin && <th className="py-3 px-5 whitespace-nowrap text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 8 : 7} className="py-12 px-5 text-center text-slate-500">
                    No candidates match the active filter criteria.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => {
                  const statusInfo = STATUS_META[c.status] || { label: c.status, tone: 'neutral' as const };
                  const normalizedPhone = normalizeMalaysiaMobile(c.phone);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => onSelectCandidate(c)}
                      className="group hover:bg-slate-50/80 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-5 align-middle">
                        <div className="font-medium text-[#111827] group-hover:text-[#C8102E] transition-colors text-[13px]">
                          {c.full_name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                          {c.candidate_code} · {c.email}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle">
                        <div className="font-medium text-slate-800">{c.position}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{c.department}</div>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <div className="text-slate-700 font-medium">{c.source}</div>
                        <div className="font-mono tabular-nums text-[11px] text-slate-400 mt-0.5">
                          {c.applied_date}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 align-middle text-right whitespace-nowrap">
                        <span
                          className={`font-mono tabular-nums font-semibold ${
                            c.ai_score >= 85
                              ? 'text-emerald-700'
                              : c.ai_score >= 70
                                ? 'text-[#111827]'
                                : 'text-amber-700'
                          }`}
                        >
                          {c.ai_score}%
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <span className="font-mono tabular-nums text-slate-400 mr-1.5">
                          {String(c.stage).padStart(2, '0')}
                        </span>
                        <span className="font-medium text-slate-700">{getStageTitle(c.stage)}</span>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATUS_PILL_CLASS[statusInfo.tone]}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 align-middle whitespace-nowrap text-slate-600">
                        {c.offer ? (
                          <span className="font-medium text-slate-800">Offer: {c.offer.status}</span>
                        ) : c.active_booking ? (
                          <span className="font-mono tabular-nums text-slate-600">
                            {c.active_booking.date} · {c.active_booking.start_time}
                          </span>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      {isAdmin && (
                        <td
                          className="py-3.5 px-5 align-middle whitespace-nowrap text-right"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={!normalizedPhone}
                            onClick={(e) => handleRowWhatsApp(e, c)}
                            title={
                              normalizedPhone
                                ? `WhatsApp ${c.full_name} (+${normalizedPhone})`
                                : 'Valid Malaysian mobile number required (01X-XXXXXXX or +601X-XXXXXXX)'
                            }
                            aria-label={`WhatsApp ${c.full_name}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100/80 disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            <span>WhatsApp</span>
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
