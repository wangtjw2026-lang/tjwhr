import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
  XCircle,
} from 'lucide-react';
import {
  fetchPortalData,
  getProtectedFileUrl,
  portalBookInterviewSlot,
  portalRespondToOffer,
  portalSubmitDiscAssessment,
  portalSubmitVakadAssessment,
  portalUpdateFormSubmissions,
  portalUploadDocument,
} from '../lib/apiService';
import { formatMYR, getDoc } from '../lib/atsHelpers';
import {
  calculateDiscAssessment,
  DISC_QUESTIONS,
  DISC_TRAIT_META,
  type DiscAssessmentResult,
  type DiscTrait,
} from '../lib/discAssessment';
import {
  calculateVakadAssessment,
  VAKAD_MODALITY_META,
  VAKAD_QUESTIONS,
  type VakadAssessmentResult,
  type VakadModality,
} from '../lib/vakadAssessment';
import {
  CandidateRecord,
  DocType,
  InterviewSlot,
  ONLINE_FORM_URLS,
  STATUS_META,
} from '../types/ats';

interface CandidatePortalViewProps {
  /** Standalone public mode triggered from /?portal=<token> */
  publicToken?: string;
  /** HR Workspace Preview mode */
  candidates?: CandidateRecord[];
  initialCandidateId?: number | null;
  readOnly?: boolean;
  onRefreshWorkspace?: () => Promise<void> | void;
  onNotify?: (message: string) => void;
}

const ACADEMIC_DOCS: Array<{
  type: DocType;
  label: string;
  subtitle: string;
}> = [
  {
    type: 'SPM',
    label: 'SPM Examination Results',
    subtitle: 'Mandatory · Sijil Pelajaran Malaysia slip or certificate (PDF, PNG, JPG, WEBP, DOCX)',
  },
  {
    type: 'UEC',
    label: 'UEC Examination Results',
    subtitle: 'If Applicable · Unified Examination Certificate (Independent Schools)',
  },
  {
    type: 'DEGREE',
    label: 'University Degree Certificate',
    subtitle: 'Mandatory · Official scroll / convocation certificate',
  },
  {
    type: 'TRANSCRIPT',
    label: 'University Academic Transcript',
    subtitle: 'Mandatory · Full semester-by-semester official academic transcript',
  },
];

export const CandidatePortalView: React.FC<CandidatePortalViewProps> = ({
  publicToken,
  candidates = [],
  initialCandidateId = null,
  readOnly = false,
  onRefreshWorkspace,
  onNotify,
}) => {
  const isStandalone = Boolean(publicToken);
  const canInteract = isStandalone || !readOnly;

  const [selectedToken, setSelectedToken] = useState<string>(() => {
    if (publicToken) return publicToken;
    if (initialCandidateId) {
      const match = candidates.find((c) => c.id === initialCandidateId);
      if (match) return match.portal_token;
    }
    return candidates[0]?.portal_token || '';
  });

  const [portalCandidate, setPortalCandidate] = useState<CandidateRecord | null>(null);
  const [availableSlots, setAvailableSlots] = useState<InterviewSlot[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingType, setUploadingType] = useState<DocType | null>(null);
  const [savingFormKey, setSavingFormKey] = useState<'application_form_submitted' | 'disc_submitted' | 'vakad_submitted' | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  const [offerNote, setOfferNote] = useState('');

  // Built-in Interactive DISC Assessment state
  const [discTestOpen, setDiscTestOpen] = useState(false);
  const [discStepIndex, setDiscStepIndex] = useState(0);
  const [discAnswers, setDiscAnswers] = useState<Record<number, DiscTrait>>({});
  const [submittingDisc, setSubmittingDisc] = useState(false);
  const [lastDiscResult, setLastDiscResult] = useState<DiscAssessmentResult | null>(null);

  // Built-in Interactive VAKAD Assessment state
  const [vakadTestOpen, setVakadTestOpen] = useState(false);
  const [vakadStepIndex, setVakadStepIndex] = useState(0);
  const [vakadAnswers, setVakadAnswers] = useState<Record<number, VakadModality>>({});
  const [submittingVakad, setSubmittingVakad] = useState(false);
  const [lastVakadResult, setLastVakadResult] = useState<VakadAssessmentResult | null>(null);

  // External form fallback result entry (for candidates who completed an external Google Form or ticked the checkbox directly)
  const [manualDiscInput, setManualDiscInput] = useState('');
  const [manualVakadInput, setManualVakadInput] = useState('');
  const [savingManualResult, setSavingManualResult] = useState<'disc' | 'vakad' | null>(null);

  useEffect(() => {
    if (!isStandalone || typeof document === 'undefined') return;
    const prevTitle = document.title;
    document.title = 'TJW HR - Recruitment · Candidate Portal';
    return () => {
      document.title = prevTitle;
    };
  }, [isStandalone]);

  useEffect(() => {
    if (publicToken) {
      setSelectedToken(publicToken);
      return;
    }
    if (initialCandidateId) {
      const match = candidates.find((c) => c.id === initialCandidateId);
      if (match) {
        setSelectedToken(match.portal_token);
        return;
      }
    }
    if (!selectedToken && candidates.length > 0) {
      setSelectedToken(candidates[0].portal_token);
    }
  }, [publicToken, initialCandidateId, candidates, selectedToken]);

  const loadPortal = async (token: string) => {
    if (!token) {
      setPortalCandidate(null);
      setAvailableSlots([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchPortalData(token);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate portal.');
      setPortalCandidate(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setDiscTestOpen(false);
    setDiscStepIndex(0);
    setDiscAnswers({});
    setLastDiscResult(null);
    setVakadTestOpen(false);
    setVakadStepIndex(0);
    setVakadAnswers({});
    setLastVakadResult(null);
    setManualDiscInput('');
    setManualVakadInput('');
    void loadPortal(selectedToken);
  }, [selectedToken]);

  const notify = (msg: string) => {
    setSuccessMsg(msg);
    onNotify?.(msg);
  };

  const handleUploadDoc = async (docType: DocType, file: File) => {
    if (!selectedToken) return;
    setUploadingType(docType);
    setError('');
    setSuccessMsg('');
    try {
      const data = await portalUploadDocument(selectedToken, docType, file);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      await onRefreshWorkspace?.();
      const scannedDoc = data.candidate.documents.find((d) => d.doc_type === docType);
      if (scannedDoc?.ai_verified_status === 'NAME_MISMATCH') {
        notify(
          `Uploaded ${file.name} (${docType}). Please double-check that the name on the document matches your application.`
        );
      } else if (scannedDoc?.ai_extracted?.document_detected) {
        notify(
          `Uploaded ${file.name} — detected as ${scannedDoc.ai_extracted.document_detected} and submitted for HR review.`
        );
      } else {
        notify(`Uploaded ${file.name} for ${docType}.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploadingType(null);
    }
  };

  const answeredDiscCount = DISC_QUESTIONS.filter((q) => Boolean(discAnswers[q.id])).length;
  const allDiscAnswered = answeredDiscCount === DISC_QUESTIONS.length;

  const handleSelectDiscAnswer = (questionId: number, trait: DiscTrait) => {
    setDiscAnswers((prev) => ({ ...prev, [questionId]: trait }));
    if (error) setError('');
  };

  const handleSubmitDiscTest = async () => {
    if (!selectedToken || !canInteract) return;
    if (!allDiscAnswered) {
      const firstUnansweredIdx = DISC_QUESTIONS.findIndex((q) => !discAnswers[q.id]);
      if (firstUnansweredIdx >= 0) {
        setDiscStepIndex(firstUnansweredIdx);
      }
      setError('Please answer all 12 DISC assessment questions before submitting.');
      return;
    }

    setSubmittingDisc(true);
    setError('');
    setSuccessMsg('');
    try {
      const calculated = calculateDiscAssessment(discAnswers);
      const data = await portalSubmitDiscAssessment(selectedToken, discAnswers);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      setLastDiscResult(calculated);
      setDiscTestOpen(false);
      await onRefreshWorkspace?.();
      const recordedSummary = data.candidate.disc_profile || calculated.summary;
      notify(
        `DISC Assessment completed! Your profile (${recordedSummary}) has been saved and marked as completed.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit DISC assessment.');
    } finally {
      setSubmittingDisc(false);
    }
  };

  const answeredVakadCount = VAKAD_QUESTIONS.filter((q) => Boolean(vakadAnswers[q.id])).length;
  const allVakadAnswered = answeredVakadCount === VAKAD_QUESTIONS.length;

  const handleSelectVakadAnswer = (questionId: number, modality: VakadModality) => {
    setVakadAnswers((prev) => ({ ...prev, [questionId]: modality }));
    if (error) setError('');
  };

  const handleSubmitVakadTest = async () => {
    if (!selectedToken || !canInteract) return;
    if (!allVakadAnswered) {
      const firstUnansweredIdx = VAKAD_QUESTIONS.findIndex((q) => !vakadAnswers[q.id]);
      if (firstUnansweredIdx >= 0) {
        setVakadStepIndex(firstUnansweredIdx);
      }
      setError('Please answer all 10 VAKAD assessment questions before submitting.');
      return;
    }

    setSubmittingVakad(true);
    setError('');
    setSuccessMsg('');
    try {
      const calculated = calculateVakadAssessment(vakadAnswers);
      const data = await portalSubmitVakadAssessment(selectedToken, vakadAnswers);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      setLastVakadResult(calculated);
      setVakadTestOpen(false);
      await onRefreshWorkspace?.();
      const recordedSummary = data.candidate.vakad_result || calculated.summary;
      notify(
        `VAKAD Assessment completed! Your profile (${recordedSummary}) has been saved and marked as completed.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit VAKAD assessment.');
    } finally {
      setSubmittingVakad(false);
    }
  };

  const handleToggleFormSubmitted = async (
    field: 'application_form_submitted' | 'disc_submitted' | 'vakad_submitted',
    checked: boolean,
    label: string
  ) => {
    if (!selectedToken || !canInteract) return;
    // If candidate already answered all built-in questions and ticks the checkbox, compute & submit their answers directly!
    if (field === 'disc_submitted' && checked && allDiscAnswered) {
      await handleSubmitDiscTest();
      return;
    }
    if (field === 'vakad_submitted' && checked && allVakadAnswered) {
      await handleSubmitVakadTest();
      return;
    }

    setSavingFormKey(field);
    setError('');
    setSuccessMsg('');
    try {
      const payload: {
        application_form_submitted?: boolean;
        disc_submitted?: boolean;
        vakad_submitted?: boolean;
        disc_profile?: string;
        vakad_result?: string;
      } = { [field]: checked };

      if (field === 'disc_submitted' && checked && manualDiscInput.trim()) {
        payload.disc_profile = manualDiscInput.trim();
      }
      if (field === 'vakad_submitted' && checked && manualVakadInput.trim()) {
        payload.vakad_result = manualVakadInput.trim();
      }

      const data = await portalUpdateFormSubmissions(selectedToken, payload);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      await onRefreshWorkspace?.();
      notify(
        checked
          ? `Confirmed completion of ${label}.`
          : `Marked ${label} as pending.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to save ${label} status.`);
    } finally {
      setSavingFormKey(null);
    }
  };

  const handleSaveManualAssessmentResult = async (kind: 'disc' | 'vakad') => {
    if (!selectedToken || !canInteract) return;
    const rawValue = kind === 'disc' ? manualDiscInput.trim() : manualVakadInput.trim();
    if (!rawValue) {
      setError(
        kind === 'disc'
          ? 'Please enter your DISC profile result or take the built-in DISC test above.'
          : 'Please enter your VAKAD assessment result or take the built-in VAKAD test above.'
      );
      return;
    }

    setSavingManualResult(kind);
    setError('');
    setSuccessMsg('');
    try {
      const data = await portalUpdateFormSubmissions(
        selectedToken,
        kind === 'disc'
          ? { disc_submitted: true, disc_profile: rawValue }
          : { vakad_submitted: true, vakad_result: rawValue }
      );
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      if (kind === 'disc') setManualDiscInput('');
      else setManualVakadInput('');
      await onRefreshWorkspace?.();
      notify(
        kind === 'disc'
          ? `Saved your DISC Personality Profile (${data.candidate.disc_profile || rawValue}) to your application record.`
          : `Saved your VAKAD Assessment Result (${data.candidate.vakad_result || rawValue}) to your application record.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Failed to save ${kind === 'disc' ? 'DISC' : 'VAKAD'} result.`
      );
    } finally {
      setSavingManualResult(null);
    }
  };

  const handleBookSlot = async (slotId: number) => {
    if (!selectedToken) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const data = await portalBookInterviewSlot(selectedToken, slotId);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      await onRefreshWorkspace?.();
      notify('Interview slot confirmed! A confirmation email has been sent to your inbox.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'This slot is no longer available.');
    } finally {
      setBusy(false);
    }
  };

  const handleOfferDecision = async (accepted: boolean) => {
    if (!selectedToken) return;
    setBusy(true);
    setError('');
    setSuccessMsg('');
    try {
      const data = await portalRespondToOffer(selectedToken, accepted, offerNote);
      setPortalCandidate(data.candidate);
      setAvailableSlots(data.availableSlots);
      await onRefreshWorkspace?.();
      notify(
        accepted
          ? 'Employment offer accepted! Our HR team will reach out with onboarding instructions.'
          : 'Your response declining the offer has been recorded.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record offer response.');
    } finally {
      setBusy(false);
    }
  };

  const shareUrl =
    portalCandidate?.portal_url ||
    (typeof window !== 'undefined' && selectedToken
      ? `${window.location.origin}/?portal=${selectedToken}`
      : '');

  const copyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      onNotify?.('Copied public candidate portal URL.');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      onNotify?.(`Portal URL: ${shareUrl}`);
    }
  };

  const wrapperClass = isStandalone
    ? 'min-h-screen bg-[#F8FAFC] py-8 px-4 sm:px-6'
    : 'space-y-6';

  return (
    <div className={wrapperClass}>
      <div className={isStandalone ? 'mx-auto max-w-4xl space-y-6' : 'space-y-6'}>
        {/* Top bar */}
        {isStandalone ? (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
            <div className="flex items-center gap-3.5">
              <img
                src="/tjw-logo.png"
                alt="TJW HR - Recruitment"
                className="h-12 w-auto object-contain shrink-0"
              />
              <div>
                <div className="text-base font-bold text-[#0F172A]">TJW HR - Recruitment · Candidate Portal</div>
                <div className="text-xs text-[#64748B]">
                  Secure Token-Authenticated Self-Service Recruitment Portal
                </div>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs text-[#0F766E] font-medium">
              <ShieldCheck className="h-4 w-4" />
              Encrypted Token Session
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#E2E8F0] pb-4">
            <div className="flex items-center gap-3">
              <img
                src="/tjw-logo.png"
                alt="TJW HR - Recruitment"
                className="h-11 w-auto object-contain shrink-0"
              />
              <div>
                <h1 className="text-xl font-bold text-[#0F172A]">TJW HR - Recruitment · Candidate Portal</h1>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Live preview powered by the public `/api/portal/:token` endpoint — candidates access their own URL directly without an HR login.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedToken}
                onChange={(e) => setSelectedToken(e.target.value)}
                className="rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#0F172A] min-w-[260px]"
              >
                {candidates.length === 0 && <option value="">No candidates registered yet</option>}
                {candidates.map((c) => (
                  <option key={c.id} value={c.portal_token}>
                    {c.candidate_code} · {c.full_name} (Stage {c.stage})
                  </option>
                ))}
              </select>
              {shareUrl && (
                <button
                  type="button"
                  onClick={copyShareUrl}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5 text-[#15803D]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? 'Copied URL' : 'Copy Public Link'}
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2 rounded-md border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-center gap-2 rounded-md border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs text-[#15803D]">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 text-xs text-[#64748B] gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#0F766E]" />
            Loading candidate portal...
          </div>
        ) : !portalCandidate ? (
          <div className="rounded-lg border border-dashed border-[#CBD5E1] bg-white p-12 text-center text-xs text-[#64748B]">
            {isStandalone
              ? 'This portal link is invalid or expired. Please contact HR for an updated link.'
              : 'Select a candidate above to preview or test their live self-service portal.'}
          </div>
        ) : (
          <div className="space-y-6">
            {/* Candidate Identity Summary */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#64748B]">
                  <span className="font-mono font-semibold text-[#0F172A]">{portalCandidate.candidate_code}</span>
                  <span>·</span>
                  <span>Stage {portalCandidate.stage} of 15</span>
                </div>
                <h2 className="mt-1 text-lg font-bold text-[#0F172A]">{portalCandidate.full_name}</h2>
                <div className="flex items-center gap-2 text-xs text-[#475569] mt-0.5">
                  <Briefcase className="h-3.5 w-3.5 text-[#0F766E]" />
                  <span>
                    {portalCandidate.position} — {portalCandidate.department}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[11px] uppercase tracking-wider text-[#64748B]">Application Status</div>
                <div className="mt-0.5 text-sm font-bold text-[#0F766E]">
                  {STATUS_META[portalCandidate.status]?.label || portalCandidate.status}
                </div>
              </div>
            </div>

            {/* Section 1: Online Forms & Assessments (Links + Completion Checkboxes) */}
            {(() => {
              const appFormUrl =
                portalCandidate.form_links?.application_form_url || ONLINE_FORM_URLS.APPLICATION_FORM;
              const discUrl = portalCandidate.form_links?.disc_url || ONLINE_FORM_URLS.DISC;
              const vakadUrl = portalCandidate.form_links?.vakad_url || '';

              const appFormDoc = getDoc(portalCandidate, 'APPLICATION_FORM');
              const discDoc = getDoc(portalCandidate, 'DISC');
              const vakadDoc = getDoc(portalCandidate, 'VAKAD');

              const appFormSubmitted = Boolean(
                portalCandidate.application_form_submitted || appFormDoc?.completed || appFormDoc?.verified
              );
              const discSubmitted = Boolean(
                portalCandidate.disc_submitted || discDoc?.completed || discDoc?.verified
              );
              const vakadSubmitted = Boolean(
                portalCandidate.vakad_submitted || vakadDoc?.completed || vakadDoc?.verified
              );

              return (
                <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-4">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">
                      Step 1 · Employment Application Form, DISC &amp; VAKAD Assessments
                    </h3>
                    <p className="text-xs text-[#64748B] mt-0.5">
                      Complete each required online form in a new tab, then tick the confirmation checkbox below so HR can verify your submission.
                    </p>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-md">
                    {/* 1. Employment Application Form */}
                    <div className="px-4 py-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#0F172A]">
                              1. Employment Application Form
                            </span>
                            {appFormDoc?.verified ? (
                              <span className="text-[11px] font-semibold text-[#15803D]">Verified by HR</span>
                            ) : appFormSubmitted ? (
                              <span className="text-[11px] font-semibold text-[#0F766E]">Submitted</span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#B45309]">Mandatory · Pending</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-0.5">
                            Mandatory · Complete and submit our official online Employment Application Form.
                          </div>
                        </div>

                        <a
                          href={appFormUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] transition-colors whitespace-nowrap shrink-0"
                        >
                          Open Application Form ↗
                        </a>
                      </div>

                      <label className="flex items-center gap-2.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={appFormSubmitted}
                          disabled={!canInteract || savingFormKey === 'application_form_submitted'}
                          onChange={(e) =>
                            void handleToggleFormSubmitted(
                              'application_form_submitted',
                              e.target.checked,
                              'Employment Application Form'
                            )
                          }
                          className="h-4 w-4 accent-[#0F766E] disabled:opacity-60"
                        />
                        <span className="font-medium">I have submitted the Employment Application Form</span>
                        {savingFormKey === 'application_form_submitted' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E] ml-auto" />
                        )}
                      </label>
                    </div>

                    {/* 2. DISC Assessment */}
                    <div className="px-4 py-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-[#0F172A]">2. DISC Assessment</span>
                            {discDoc?.verified ? (
                              <span className="text-[11px] font-semibold text-[#15803D]">Verified by HR</span>
                            ) : discSubmitted ? (
                              <span className="text-[11px] font-semibold text-[#0F766E]">Completed</span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#B45309]">Mandatory · Pending</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-0.5">
                            Mandatory · Complete the 12-question DISC Personality Assessment directly below (approx. 2 minutes).
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {canInteract && (
                            <button
                              type="button"
                              onClick={() => {
                                setError('');
                                if (!discTestOpen) {
                                  setDiscStepIndex(0);
                                }
                                setDiscTestOpen((prev) => !prev);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              {discTestOpen
                                ? 'Hide DISC Test'
                                : discSubmitted && portalCandidate.disc_profile
                                  ? 'Retake DISC Test'
                                  : 'Start DISC Test'}
                            </button>
                          )}
                          {discUrl && (
                            <a
                              href={discUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
                            >
                              External Form ↗
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Recorded DISC Profile Summary */}
                      {portalCandidate.disc_profile ? (() => {
                        const savedScores =
                          lastDiscResult?.percentages ||
                          (discDoc?.ai_extracted?.disc_scores as Record<DiscTrait, number> | undefined);
                        const savedStrengths =
                          lastDiscResult?.strengths || discDoc?.ai_extracted?.key_traits_summary;

                        return (
                          <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
                                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                <span>Calculated DISC Profile:</span>
                                <span className="font-bold text-[#0F172A]">{portalCandidate.disc_profile}</span>
                              </div>
                              <span className="text-[11px] font-medium text-[#0F766E]">
                                Saved to your recruitment record
                              </span>
                            </div>
                            {(savedStrengths || savedScores) && (
                              <div className="space-y-1.5 pt-1 border-t border-[#CCFBF1]">
                                {savedStrengths && (
                                  <p className="text-[11px] text-[#334155] leading-relaxed">
                                    {savedStrengths}
                                  </p>
                                )}
                                {savedScores && (
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                                    {(['D', 'I', 'S', 'C'] as DiscTrait[]).map((trait) => (
                                      <div
                                        key={trait}
                                        className="rounded border border-[#CCFBF1] bg-white px-2.5 py-1.5 text-[11px]"
                                      >
                                        <div className="font-semibold text-[#0F172A]">
                                          {DISC_TRAIT_META[trait].shortLabel}
                                        </div>
                                        <div className="font-mono text-xs font-bold text-[#0F766E]">
                                          {savedScores[trait] ?? 0}%
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })() : discSubmitted && canInteract && !discTestOpen ? (
                        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 space-y-2">
                          <div className="text-[11px] text-[#92400E] leading-relaxed">
                            <strong className="font-semibold">Profile result not recorded yet.</strong> Click{' '}
                            <strong className="font-semibold">Start DISC Test</strong> above to calculate and auto-save your DISC profile, or record your external DISC result below:
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={manualDiscInput}
                              onChange={(e) => setManualDiscInput(e.target.value)}
                              placeholder="e.g., High D / C — Analytical Driver"
                              className="flex-1 min-w-[200px] rounded-md border border-[#FCD34D] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingManualResult === 'disc' || !manualDiscInput.trim()}
                              onClick={() => void handleSaveManualAssessmentResult('disc')}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
                            >
                              {savingManualResult === 'disc' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              Save DISC Result
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {/* Interactive Built-In DISC Assessment Panel */}
                      {discTestOpen && canInteract && (() => {
                        const currentQ = DISC_QUESTIONS[discStepIndex] || DISC_QUESTIONS[0];
                        const selectedChoice = discAnswers[currentQ.id];
                        const progressPct = Math.round((answeredDiscCount / DISC_QUESTIONS.length) * 100);

                        return (
                          <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                              <div>
                                <div className="text-xs font-bold text-[#0F172A]">
                                  DISC Workplace Personality Assessment
                                </div>
                                <div className="text-[11px] text-[#64748B]">
                                  Choose the statement that best describes how you naturally work.
                                </div>
                              </div>
                              <div className="text-[11px] font-mono font-semibold text-[#0F766E]">
                                {answeredDiscCount} / {DISC_QUESTIONS.length} answered ({progressPct}%)
                              </div>
                            </div>

                            {/* Progress Bar */}
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>

                            {/* Step Dots */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {DISC_QUESTIONS.map((q, idx) => {
                                const answered = Boolean(discAnswers[q.id]);
                                const isCurrent = idx === discStepIndex;
                                return (
                                  <button
                                    key={q.id}
                                    type="button"
                                    onClick={() => setDiscStepIndex(idx)}
                                    className={`h-6 w-6 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                                      isCurrent
                                        ? 'bg-[#0F172A] text-white'
                                        : answered
                                          ? 'bg-[#0F766E]/15 text-[#0F766E] border border-[#0F766E]/30'
                                          : 'bg-white text-[#64748B] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
                                    }`}
                                    title={`Question ${q.id}`}
                                  >
                                    {q.id}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Current Question */}
                            <div className="space-y-2.5">
                              <div className="text-xs font-semibold text-[#0F172A]">
                                Question {currentQ.id} of {DISC_QUESTIONS.length}: {currentQ.prompt}
                              </div>
                              <div className="grid grid-cols-1 gap-2">
                                {currentQ.options.map((opt) => {
                                  const active = selectedChoice === opt.trait;
                                  return (
                                    <button
                                      key={opt.trait}
                                      type="button"
                                      onClick={() => handleSelectDiscAnswer(currentQ.id, opt.trait)}
                                      className={`flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                                        active
                                          ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F172A] font-medium ring-1 ring-[#0F766E]'
                                          : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#94A3B8] hover:bg-[#FAFBFC]'
                                      }`}
                                    >
                                      <span
                                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                          active
                                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                                            : 'border-[#CBD5E1] bg-white'
                                        }`}
                                      >
                                        {active && <Check className="h-2.5 w-2.5" />}
                                      </span>
                                      <span className="leading-relaxed">{opt.text}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Navigation & Submit */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                              <button
                                type="button"
                                disabled={discStepIndex === 0 || submittingDisc}
                                onClick={() => setDiscStepIndex((prev) => Math.max(0, prev - 1))}
                                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                                Previous
                              </button>

                              <div className="flex items-center gap-2">
                                {discStepIndex < DISC_QUESTIONS.length - 1 && (
                                  <button
                                    type="button"
                                    disabled={submittingDisc}
                                    onClick={() =>
                                      setDiscStepIndex((prev) =>
                                        Math.min(DISC_QUESTIONS.length - 1, prev + 1)
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-[#0F766E] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-40 cursor-pointer"
                                  >
                                    Next
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {(discStepIndex === DISC_QUESTIONS.length - 1 || allDiscAnswered) && (
                                  <button
                                    type="button"
                                    disabled={!allDiscAnswered || submittingDisc}
                                    onClick={() => void handleSubmitDiscTest()}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
                                  >
                                    {submittingDisc ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                    )}
                                    {submittingDisc ? 'Calculating & Saving...' : 'Submit DISC Assessment'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      <label className="flex items-center gap-2.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={discSubmitted}
                          disabled={!canInteract || savingFormKey === 'disc_submitted' || submittingDisc}
                          onChange={(e) =>
                            void handleToggleFormSubmitted(
                              'disc_submitted',
                              e.target.checked,
                              'DISC Assessment'
                            )
                          }
                          className="h-4 w-4 accent-[#0F766E] disabled:opacity-60"
                        />
                        <span className="font-medium">I have completed the DISC Assessment</span>
                        {savingFormKey === 'disc_submitted' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E] ml-auto" />
                        )}
                      </label>
                    </div>

                    {/* 3. VAKAD Assessment */}
                    <div className="px-4 py-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-[#0F172A]">3. VAKAD Assessment</span>
                            {vakadDoc?.verified ? (
                              <span className="text-[11px] font-semibold text-[#15803D]">Verified by HR</span>
                            ) : vakadSubmitted ? (
                              <span className="text-[11px] font-semibold text-[#0F766E]">Completed</span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#B45309]">Pending</span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#64748B] mt-0.5">
                            Complete the 10-question VAKAD Learning &amp; Communication Style Assessment directly below (approx. 2 minutes).
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {canInteract && (
                            <button
                              type="button"
                              onClick={() => {
                                setError('');
                                if (!vakadTestOpen) {
                                  setVakadStepIndex(0);
                                }
                                setVakadTestOpen((prev) => !prev);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#115E59] transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              {vakadTestOpen
                                ? 'Hide VAKAD Test'
                                : vakadSubmitted && portalCandidate.vakad_result
                                  ? 'Retake VAKAD Test'
                                  : 'Start VAKAD Test'}
                            </button>
                          )}
                          {vakadUrl && (
                            <a
                              href={vakadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-2 text-xs font-medium text-[#334155] hover:bg-[#F8FAFC] transition-colors whitespace-nowrap"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              External Form ↗
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Recorded VAKAD Profile Summary */}
                      {portalCandidate.vakad_result ? (() => {
                        const savedScores =
                          lastVakadResult?.percentages ||
                          (vakadDoc?.ai_extracted?.vakad_scores as Record<VakadModality, number> | undefined);
                        const savedStrengths =
                          lastVakadResult?.strengths || vakadDoc?.ai_extracted?.key_traits_summary;

                        return (
                          <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] px-3.5 py-2.5 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E]">
                                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                                <span>Calculated VAKAD Profile:</span>
                                <span className="font-bold text-[#0F172A]">{portalCandidate.vakad_result}</span>
                              </div>
                              <span className="text-[11px] font-medium text-[#0F766E]">
                                Saved to your recruitment record
                              </span>
                            </div>
                            {(savedStrengths || savedScores) && (
                              <div className="space-y-1.5 pt-1 border-t border-[#CCFBF1]">
                                {savedStrengths && (
                                  <p className="text-[11px] text-[#334155] leading-relaxed">
                                    {savedStrengths}
                                  </p>
                                )}
                                {savedScores && (
                                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-0.5">
                                    {(['V', 'A', 'K', 'Ad'] as VakadModality[]).map((mod) => (
                                      <div
                                        key={mod}
                                        className="rounded border border-[#CCFBF1] bg-white px-2.5 py-1.5 text-[11px]"
                                      >
                                        <div className="font-semibold text-[#0F172A]">
                                          {VAKAD_MODALITY_META[mod].shortLabel}
                                        </div>
                                        <div className="font-mono text-xs font-bold text-[#0F766E]">
                                          {savedScores[mod] ?? 0}%
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })() : vakadSubmitted && canInteract && !vakadTestOpen ? (
                        <div className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5 space-y-2">
                          <div className="text-[11px] text-[#92400E] leading-relaxed">
                            <strong className="font-semibold">VAKAD result not recorded yet.</strong> Click{' '}
                            <strong className="font-semibold">Start VAKAD Test</strong> above to calculate and auto-save your VAKAD profile, or enter your result below:
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="text"
                              value={manualVakadInput}
                              onChange={(e) => setManualVakadInput(e.target.value)}
                              placeholder="e.g., Visual / Kinesthetic — Hands-on Learner"
                              className="flex-1 min-w-[200px] rounded-md border border-[#FCD34D] bg-white px-3 py-1.5 text-xs text-[#0F172A] focus:border-[#0F766E] focus:outline-none"
                            />
                            <button
                              type="button"
                              disabled={savingManualResult === 'vakad' || !manualVakadInput.trim()}
                              onClick={() => void handleSaveManualAssessmentResult('vakad')}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
                            >
                              {savingManualResult === 'vakad' ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Check className="h-3.5 w-3.5" />
                              )}
                              Save VAKAD Result
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {/* Interactive Built-In VAKAD Assessment Panel */}
                      {vakadTestOpen && canInteract && (() => {
                        const currentQ = VAKAD_QUESTIONS[vakadStepIndex] || VAKAD_QUESTIONS[0];
                        const selectedChoice = vakadAnswers[currentQ.id];
                        const progressPct = Math.round((answeredVakadCount / VAKAD_QUESTIONS.length) * 100);

                        return (
                          <div className="rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-4 space-y-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                              <div>
                                <div className="text-xs font-bold text-[#0F172A]">
                                  VAKAD Learning &amp; Communication Assessment
                                </div>
                                <div className="text-[11px] text-[#64748B]">
                                  Select the option that best matches how you naturally learn and process information.
                                </div>
                              </div>
                              <div className="text-[11px] font-mono font-semibold text-[#0F766E]">
                                {answeredVakadCount} / {VAKAD_QUESTIONS.length} answered ({progressPct}%)
                              </div>
                            </div>

                            {/* Progress Bar */}
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                              <div
                                className="h-full rounded-full bg-[#0F766E] transition-all duration-200"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>

                            {/* Step Dots */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              {VAKAD_QUESTIONS.map((q, idx) => {
                                const answered = Boolean(vakadAnswers[q.id]);
                                const isCurrent = idx === vakadStepIndex;
                                return (
                                  <button
                                    key={q.id}
                                    type="button"
                                    onClick={() => setVakadStepIndex(idx)}
                                    className={`h-6 w-6 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer ${
                                      isCurrent
                                        ? 'bg-[#0F172A] text-white'
                                        : answered
                                          ? 'bg-[#0F766E]/15 text-[#0F766E] border border-[#0F766E]/30'
                                          : 'bg-white text-[#64748B] border border-[#CBD5E1] hover:bg-[#F1F5F9]'
                                    }`}
                                    title={`Question ${q.id}`}
                                  >
                                    {q.id}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Current Question */}
                            <div className="space-y-2.5">
                              <div className="text-xs font-semibold text-[#0F172A]">
                                Question {currentQ.id} of {VAKAD_QUESTIONS.length}: {currentQ.prompt}
                              </div>
                              <div className="grid grid-cols-1 gap-2">
                                {currentQ.options.map((opt) => {
                                  const active = selectedChoice === opt.modality;
                                  return (
                                    <button
                                      key={opt.modality}
                                      type="button"
                                      onClick={() => handleSelectVakadAnswer(currentQ.id, opt.modality)}
                                      className={`flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                                        active
                                          ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F172A] font-medium ring-1 ring-[#0F766E]'
                                          : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#94A3B8] hover:bg-[#FAFBFC]'
                                      }`}
                                    >
                                      <span
                                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                          active
                                            ? 'border-[#0F766E] bg-[#0F766E] text-white'
                                            : 'border-[#CBD5E1] bg-white'
                                        }`}
                                      >
                                        {active && <Check className="h-2.5 w-2.5" />}
                                      </span>
                                      <span className="leading-relaxed">{opt.text}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {/* Navigation & Submit */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3">
                              <button
                                type="button"
                                disabled={vakadStepIndex === 0 || submittingVakad}
                                onClick={() => setVakadStepIndex((prev) => Math.max(0, prev - 1))}
                                className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                                Previous
                              </button>

                              <div className="flex items-center gap-2">
                                {vakadStepIndex < VAKAD_QUESTIONS.length - 1 && (
                                  <button
                                    type="button"
                                    disabled={submittingVakad}
                                    onClick={() =>
                                      setVakadStepIndex((prev) =>
                                        Math.min(VAKAD_QUESTIONS.length - 1, prev + 1)
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-md border border-[#0F766E] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-40 cursor-pointer"
                                  >
                                    Next
                                    <ChevronRight className="h-3.5 w-3.5" />
                                  </button>
                                )}

                                {(vakadStepIndex === VAKAD_QUESTIONS.length - 1 || allVakadAnswered) && (
                                  <button
                                    type="button"
                                    disabled={!allVakadAnswered || submittingVakad}
                                    onClick={() => void handleSubmitVakadTest()}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0F766E] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50 cursor-pointer"
                                  >
                                    {submittingVakad ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <CheckCircle2 className="h-3.5 w-3.5" />
                                    )}
                                    {submittingVakad ? 'Calculating & Saving...' : 'Submit VAKAD Assessment'}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      <label className="flex items-center gap-2.5 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs text-[#0F172A] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={vakadSubmitted}
                          disabled={!canInteract || savingFormKey === 'vakad_submitted' || submittingVakad}
                          onChange={(e) =>
                            void handleToggleFormSubmitted(
                              'vakad_submitted',
                              e.target.checked,
                              'VAKAD Assessment'
                            )
                          }
                          className="h-4 w-4 accent-[#0F766E] disabled:opacity-60"
                        />
                        <span className="font-medium">I have completed the VAKAD Assessment</span>
                        {savingFormKey === 'vakad_submitted' && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E] ml-auto" />
                        )}
                      </label>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Section 2: Academic Documents Upload */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">
                  Step 2 · Required Malaysian Academic Documents
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Upload clear PDF, image, or DOCX copies of your SPM, UEC (if applicable), University Degree Certificate, and Academic Transcript.
                </p>
              </div>

              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-md">
                {ACADEMIC_DOCS.map((item) => {
                  const doc = getDoc(portalCandidate, item.type);
                  return (
                    <div
                      key={item.type}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#0F172A]">{item.label}</span>
                          {doc?.verified ? (
                            <span className="text-[11px] font-semibold text-[#15803D]">Verified by HR</span>
                          ) : doc?.completed ? (
                            <span className="text-[11px] font-semibold text-[#0F766E]">Uploaded</span>
                          ) : doc?.not_applicable ? (
                            <span className="text-[11px] font-medium text-[#64748B]">Not Applicable</span>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#B45309]">Pending Upload</span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">{item.subtitle}</div>
                        {doc?.file_name && (
                          <div className="mt-1 flex items-center gap-2 text-[11px] font-mono text-[#0F766E]">
                            <FileText className="h-3 w-3" />
                            <span>{doc.file_name}</span>
                            {doc.file_path && (
                              <a
                                href={getProtectedFileUrl(doc.file_path, selectedToken)}
                                target="_blank"
                                rel="noreferrer"
                                className="underline"
                              >
                                View File
                              </a>
                            )}
                          </div>
                        )}
                        {doc?.file_path && doc.ai_verified_status && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            {doc.ai_verified_status === 'VERIFIED_MATCH' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#15803D]">
                                <Sparkles className="h-3 w-3" />
                                Detected: {doc.ai_extracted?.document_detected || item.label} · Name matched
                              </span>
                            ) : doc.ai_verified_status === 'NAME_MISMATCH' ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#DC2626]">
                                <AlertTriangle className="h-3 w-3 shrink-0" />
                                Detected: {doc.ai_extracted?.document_detected || item.label} · Name on document
                                {doc.ai_extracted?.candidate_name_on_doc
                                  ? ` ("${doc.ai_extracted.candidate_name_on_doc}")`
                                  : ''}{' '}
                                does not match your profile. Please verify or replace if incorrect.
                              </span>
                            ) : doc.ai_verified_status === 'AI_FAILED' ? (
                              <span className="inline-flex items-center gap-1 text-[#64748B]">
                                <AlertCircle className="h-3 w-3 shrink-0" />
                                File received · Queued for manual HR verification.
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 font-medium text-[#B45309]">
                                <Sparkles className="h-3 w-3 shrink-0" />
                                Detected: {doc.ai_extracted?.document_detected || 'Uploaded document'} · Pending HR
                                verification
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {canInteract && !doc?.not_applicable && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] whitespace-nowrap shrink-0">
                          {uploadingType === item.type ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#0F766E]" />
                          ) : (
                            <Upload className="h-3.5 w-3.5 text-[#0F766E]" />
                          )}
                          {uploadingType === item.type
                            ? 'Uploading & Scanning...'
                            : doc?.completed
                              ? 'Replace File'
                              : 'Upload File'}
                          <input
                            type="file"
                            accept=".pdf,.jpg,.jpeg,.png,.webp,.docx"
                            className="hidden"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleUploadDoc(item.type, f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section 3: Interview Slot Booking */}
            <div className="rounded-lg border border-[#E2E8F0] bg-white p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[#0F172A]">Step 3 · Interview Slot Selection</h3>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Once HR marks your application Qualified, choose an available interview slot below.
                </p>
              </div>

              {portalCandidate.active_booking ? (
                <div className="rounded-md border border-[#99F6E4] bg-[#F0FDFA] p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#0F766E]">
                    <CheckCircle2 className="h-4 w-4" />
                    Interview Confirmed ({portalCandidate.active_booking.status})
                  </div>
                  <div className="text-sm font-bold text-[#0F172A] font-mono">
                    {portalCandidate.active_booking.date} · {portalCandidate.active_booking.start_time} –{' '}
                    {portalCandidate.active_booking.end_time} (MYT)
                  </div>
                  <div className="text-xs text-[#334155]">
                    Panelist: <strong>{portalCandidate.active_booking.interviewer_name}</strong> ·{' '}
                    {portalCandidate.active_booking.mode}
                  </div>
                  <div className="text-xs text-[#475569] break-all">
                    Location / Meeting Link: {portalCandidate.active_booking.location_or_link}
                  </div>
                </div>
              ) : portalCandidate.qualification_status !== 'qualified' && portalCandidate.stage < 9 ? (
                <div className="rounded-md bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-xs text-[#64748B]">
                  Interview slot selection unlocks once HR completes document verification and marks your application <strong>Qualified</strong>.
                </div>
              ) : availableSlots.length === 0 ? (
                <div className="rounded-md bg-[#FFFBEB] border border-[#FDE68A] p-4 text-xs text-[#B45309]">
                  All published interview slots are currently full. HR will release additional dates shortly.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {availableSlots.map((slot) => (
                    <div
                      key={slot.id}
                      className="rounded-md border border-[#E2E8F0] p-4 flex flex-col justify-between gap-3 hover:border-[#0F766E]/60 transition-colors"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold text-[#0F172A]">
                          <span className="inline-flex items-center gap-1.5 font-mono">
                            <Calendar className="h-3.5 w-3.5 text-[#0F766E]" />
                            {slot.date}
                          </span>
                          <span className="text-[#15803D] font-semibold">
                            {slot.capacity - slot.booked_count} seat(s) left
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-mono text-[#334155]">
                          <Clock className="h-3.5 w-3.5 text-[#64748B]" />
                          {slot.start_time} – {slot.end_time} MYT
                        </div>
                        <div className="text-xs text-[#475569]">
                          Panel: {slot.interviewer_name} ({slot.department})
                        </div>
                        <div className="inline-flex items-center gap-1 text-[11px] text-[#64748B]">
                          {slot.mode.startsWith('On-site') ? (
                            <MapPin className="h-3 w-3" />
                          ) : (
                            <Video className="h-3 w-3" />
                          )}
                          {slot.mode}
                        </div>
                      </div>
                      {canInteract && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleBookSlot(slot.id)}
                          className="w-full rounded-md bg-[#0F766E] py-2 text-xs font-semibold text-white hover:bg-[#115E59] disabled:opacity-50"
                        >
                          Select &amp; Confirm This Slot
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Section 4: Employment Offer */}
            {portalCandidate.offer && (
              <div className="rounded-lg border border-[#0F766E]/40 bg-white p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#0F172A]">Step 4 · Official Employment Offer</h3>
                    <p className="text-xs text-[#64748B]">
                      Issued {portalCandidate.offer.issue_date} · Respond by {portalCandidate.offer.deadline_date}
                    </p>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#0F766E]">
                    Status: {portalCandidate.offer.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="text-[#64748B]">Monthly Basic Salary</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#0F172A]">
                      {formatMYR(portalCandidate.offer.salary_myr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748B]">Monthly Allowance</div>
                    <div className="mt-0.5 font-mono text-base font-bold text-[#0F172A]">
                      {formatMYR(portalCandidate.offer.allowance_myr)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[#64748B]">Commencement &amp; Probation</div>
                    <div className="mt-0.5 font-semibold text-[#0F172A]">
                      {portalCandidate.offer.start_date} ({portalCandidate.offer.probation_months} mos)
                    </div>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-[#334155]">
                  {portalCandidate.offer.offer_terms_summary}
                </p>

                {portalCandidate.offer.offer_letter_path && (
                  <div>
                    <a
                      href={getProtectedFileUrl(portalCandidate.offer.offer_letter_path, selectedToken)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F766E] hover:underline"
                    >
                      <FileText className="h-4 w-4" />
                      Download Official Offer Letter PDF
                    </a>
                  </div>
                )}

                {canInteract &&
                  (portalCandidate.offer.status === 'Offer Sent' ||
                    portalCandidate.offer.status === 'Pending Response') && (
                  <div className="space-y-3 border-t border-[#E2E8F0] pt-3">
                    <input
                      type="text"
                      value={offerNote}
                      onChange={(e) => setOfferNote(e.target.value)}
                      placeholder="Optional note to HR (e.g., notice period confirmation or questions)..."
                      className="w-full rounded-md border border-[#CBD5E1] px-3 py-2 text-xs text-[#0F172A]"
                    />
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOfferDecision(true)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#15803D] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        Accept Employment Offer
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleOfferDecision(false)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#FECACA] bg-white px-4 py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-50"
                      >
                        <XCircle className="h-4 w-4" />
                        Decline Offer
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
