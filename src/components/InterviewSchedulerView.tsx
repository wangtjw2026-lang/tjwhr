import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  Plus,
  Trash2,
  UserPlus,
  Users,
  Video,
  X,
  XCircle,
} from 'lucide-react';
import {
  bookInterviewSlotAtomically,
  createInterviewSlot,
  deleteInterviewSlot,
  updateBookingStatus,
  updateInterviewSlot,
} from '../lib/apiService';
import {
  CandidateRecord,
  DEPARTMENTS,
  InterviewMode,
  InterviewSlot,
  StaffUser,
} from '../types/ats';

interface InterviewSchedulerViewProps {
  slots: InterviewSlot[];
  candidates: CandidateRecord[];
  staffUser: StaffUser;
  onRefresh: () => Promise<void> | void;
  onSelectCandidate: (candidate: CandidateRecord) => void;
  onNotify: (message: string) => void;
}

const INTERVIEW_MODES: InterviewMode[] = [
  'Google Meet',
  'Microsoft Teams',
  'On-site (KL HQ)',
  'On-site (Penang)',
];

export const InterviewSchedulerView: React.FC<InterviewSchedulerViewProps> = ({
  slots,
  candidates,
  staffUser,
  onRefresh,
  onSelectCandidate,
  onNotify,
}) => {
  const isAdmin = staffUser.role === 'administrator';
  const [date, setDate] = useState(() =>
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  );
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:00');
  const [capacity, setCapacity] = useState(2);
  const [interviewerName, setInterviewerName] = useState(staffUser.name);
  const [department, setDepartment] = useState<string>(DEPARTMENTS[0]);
  const [mode, setMode] = useState<InterviewMode>('Google Meet');
  const [locationOrLink, setLocationOrLink] = useState('https://meet.google.com/tfmy-interview');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Assign candidate state per slot
  const [assignMap, setAssignMap] = useState<Record<number, number | ''>>({});

  // Edit slot modal state
  const [editingSlot, setEditingSlot] = useState<InterviewSlot | null>(null);
  const [editDate, setEditDate] = useState('');
  const [editStart, setEditStart] = useState('');
  const [editEnd, setEditEnd] = useState('');
  const [editCapacity, setEditCapacity] = useState(1);
  const [editLocation, setEditLocation] = useState('');
  const [editInterviewer, setEditInterviewer] = useState('');

  const qualifiedUnbooked = useMemo(
    () =>
      candidates.filter(
        (c) =>
          (c.qualification_status === 'qualified' || c.stage === 8 || c.stage === 9) &&
          !c.active_booking
      ),
    [candidates]
  );

  const stats = useMemo(() => {
    const activeSlots = slots.filter((s) => s.status === 'ACTIVE');
    const totalCapacity = activeSlots.reduce((sum, s) => sum + s.capacity, 0);
    const totalBooked = activeSlots.reduce((sum, s) => sum + s.booked_count, 0);
    const openSeats = Math.max(0, totalCapacity - totalBooked);
    return { activeCount: activeSlots.length, totalCapacity, totalBooked, openSeats };
  }, [slots]);

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await createInterviewSlot({
        date,
        start_time: startTime,
        end_time: endTime,
        capacity,
        location_or_link: locationOrLink,
        interviewer_name: interviewerName,
        department,
        mode,
      });
      await onRefresh();
      onNotify(`Published interview slot on ${date} (${startTime}–${endTime}, capacity ${capacity}).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create interview slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignCandidate = async (slotId: number) => {
    const candId = assignMap[slotId];
    if (!candId) return;
    setBusy(true);
    setError('');
    try {
      await bookInterviewSlotAtomically(slotId, Number(candId));
      setAssignMap((prev) => ({ ...prev, [slotId]: '' }));
      await onRefresh();
      onNotify('Interview slot reserved atomically and confirmation email dispatched.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to book slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCancelSlot = async (slot: InterviewSlot) => {
    setBusy(true);
    setError('');
    try {
      const nextStatus = slot.status === 'ACTIVE' ? 'CANCELLED' : 'ACTIVE';
      await updateInterviewSlot(slot.id, { status: nextStatus });
      await onRefresh();
      onNotify(`Interview slot ${nextStatus === 'CANCELLED' ? 'cancelled' : 're-activated'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSlot = async (slotId: number) => {
    setBusy(true);
    setError('');
    try {
      await deleteInterviewSlot(slotId);
      await onRefresh();
      onNotify('Deleted interview slot.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete slot.');
    } finally {
      setBusy(false);
    }
  };

  const openEditModal = (slot: InterviewSlot) => {
    setEditingSlot(slot);
    setEditDate(slot.date);
    setEditStart(slot.start_time);
    setEditEnd(slot.end_time);
    setEditCapacity(slot.capacity);
    setEditLocation(slot.location_or_link);
    setEditInterviewer(slot.interviewer_name);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;
    setBusy(true);
    setError('');
    try {
      await updateInterviewSlot(editingSlot.id, {
        date: editDate,
        start_time: editStart,
        end_time: editEnd,
        capacity: editCapacity,
        location_or_link: editLocation,
        interviewer_name: editInterviewer,
      });
      setEditingSlot(null);
      await onRefresh();
      onNotify('Updated interview slot schedule & capacity.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleBookingTransition = async (
    bookingId: number,
    status: 'COMPLETED' | 'RESCHEDULED' | 'CANCELLED'
  ) => {
    setBusy(true);
    setError('');
    try {
      await updateBookingStatus(bookingId, status);
      await onRefresh();
      onNotify(`Booking marked as ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update booking.');
    } finally {
      setBusy(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#111827] focus:border-[#C8102E] focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 transition-colors';

  return (
    <div className="space-y-6">
      {/* Header summary strip */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-semibold tracking-tight text-[#111827]">
            Interview Schedule
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Publish time slots, manage panelist capacity, and assign qualified candidates.
          </p>
        </div>
        <div className="flex items-center gap-6 bg-white border border-slate-200/70 rounded-2xl shadow-sm px-5 py-3 text-xs">
          <div>
            <div className="text-slate-500">Active Slots</div>
            <div className="font-display text-lg font-semibold text-[#111827] tabular-nums mt-0.5">
              {stats.activeCount}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-100" aria-hidden="true" />
          <div>
            <div className="text-slate-500">Booked Seats</div>
            <div className="font-display text-lg font-semibold text-[#C8102E] tabular-nums mt-0.5">
              {stats.totalBooked} / {stats.totalCapacity}
            </div>
          </div>
          <div className="h-8 w-px bg-slate-100" aria-hidden="true" />
          <div>
            <div className="text-slate-500">Awaiting Booking</div>
            <div className="font-display text-lg font-semibold text-amber-700 tabular-nums mt-0.5">
              {qualifiedUnbooked.length}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Create Interview Slot Form (Administrator Only) */}
      {isAdmin ? (
        <form
          onSubmit={handleCreateSlot}
          className="rounded-2xl border border-slate-200/70 bg-white shadow-sm p-6 space-y-5"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="font-display text-base font-semibold text-[#111827]">
              Publish New Interview Slot
            </h3>
            <span className="text-xs font-mono text-slate-400">MYT (UTC+8)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Interview Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Start Time</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">End Time</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Capacity Limit (Candidates)
              </label>
              <input
                type="number"
                required
                min={1}
                max={20}
                value={capacity}
                onChange={(e) => setCapacity(Math.max(1, Number(e.target.value)))}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Panelist / Interviewer</label>
              <input
                type="text"
                required
                value={interviewerName}
                onChange={(e) => setInterviewerName(e.target.value)}
                placeholder="Enter interviewer full name"
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Department</label>
              <select
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className={inputClass}
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Interview Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as InterviewMode)}
                className={inputClass}
              >
                {INTERVIEW_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">Meeting Link / Room</label>
              <input
                type="text"
                required
                value={locationOrLink}
                onChange={(e) => setLocationOrLink(e.target.value)}
                placeholder="Meet URL or KL HQ Room"
                className={inputClass}
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Create Interview Slot
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl border border-slate-200/70 bg-white shadow-sm px-5 py-4 text-xs text-slate-600">
          <strong className="text-[#111827]">Manager (View Only):</strong> You can inspect published interview slots, capacity counts, and booked candidates below. Slot creation, rescheduling, and cancellations require Administrator access.
        </div>
      )}

      {/* Slots List */}
      <div className="space-y-4">
        {slots.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-xs text-slate-500">
            No interview slots configured yet. Publish a slot above so qualified candidates can book via their self-service portal.
          </div>
        ) : (
          slots.map((slot) => {
            const isFull = slot.booked_count >= slot.capacity;
            const remaining = Math.max(0, slot.capacity - slot.booked_count);
            const activeBookings = slot.bookings.filter((b) => b.status === 'CONFIRMED');

            return (
              <div
                key={slot.id}
                className={`rounded-2xl border border-slate-200/70 bg-white shadow-sm p-5 space-y-4 ${
                  slot.status === 'CANCELLED' ? 'opacity-65' : ''
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold text-[#111827]">
                      <span className="inline-flex items-center gap-1.5 font-mono">
                        <Calendar className="h-4 w-4 text-[#C8102E]" />
                        {slot.date}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                        <Clock className="h-3.5 w-3.5 text-slate-400" />
                        {slot.start_time} – {slot.end_time}
                      </span>
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          slot.status === 'CANCELLED'
                            ? 'bg-rose-50 text-rose-700'
                            : isFull
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {slot.status === 'CANCELLED'
                          ? 'Cancelled'
                          : isFull
                            ? 'Full Capacity'
                            : `${remaining} of ${slot.capacity} Open`}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-3.5 w-3.5 text-slate-400" />
                        Panelist: <strong className="font-medium text-[#111827]">{slot.interviewer_name}</strong>
                      </span>
                      <span>{slot.department}</span>
                      <span className="inline-flex items-center gap-1.5">
                        {slot.mode.startsWith('On-site') ? (
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                        ) : (
                          <Video className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        {slot.mode} · <span className="font-mono text-[11px]">{slot.location_or_link}</span>
                      </span>
                    </div>
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(slot)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <Edit3 className="h-3 w-3 text-slate-400" />
                        Reschedule / Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleToggleCancelSlot(slot)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <XCircle className="h-3 w-3 text-slate-400" />
                        {slot.status === 'ACTIVE' ? 'Cancel Slot' : 'Re-activate'}
                      </button>
                      {slot.booked_count === 0 && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteSlot(slot.id)}
                          className="rounded-lg border border-rose-200 p-1.5 text-[#C8102E] hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Delete empty slot"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Booked candidates table */}
                {slot.bookings.length > 0 && (
                  <div className="border-t border-slate-100 pt-3 space-y-2">
                    {slot.bookings.map((b) => {
                      const cand = candidates.find((c) => c.id === b.candidate_id);
                      return (
                        <div
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50/80 px-3.5 py-2.5 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <button
                              type="button"
                              onClick={() => cand && onSelectCandidate(cand)}
                              className="font-semibold text-[#C8102E] hover:underline cursor-pointer"
                            >
                              {b.candidate_name || `Candidate #${b.candidate_id}`}
                            </button>
                            <span className="text-slate-500">{b.candidate_position}</span>
                            <span className="rounded-full bg-white border border-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              {b.status}
                            </span>
                          </div>
                          {isAdmin && b.status === 'CONFIRMED' && (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleBookingTransition(b.id, 'COMPLETED')}
                                className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Mark Conducted
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleBookingTransition(b.id, 'RESCHEDULED')}
                                className="font-medium text-amber-700 hover:underline cursor-pointer"
                              >
                                Reschedule
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleBookingTransition(b.id, 'CANCELLED')}
                                className="font-medium text-[#C8102E] hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Quick Assign Qualified Candidate (Administrator Only) */}
                {isAdmin && slot.status === 'ACTIVE' && !isFull && qualifiedUnbooked.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-100 pt-3">
                    <select
                      value={assignMap[slot.id] ?? ''}
                      onChange={(e) =>
                        setAssignMap((prev) => ({
                          ...prev,
                          [slot.id]: e.target.value ? Number(e.target.value) : '',
                        }))
                      }
                      className="flex-1 min-w-[220px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-[#111827] focus:border-[#C8102E] focus:outline-none"
                    >
                      <option value="">Assign a qualified candidate to this slot...</option>
                      {qualifiedUnbooked.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.candidate_code} · {c.full_name} ({c.position})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busy || !assignMap[slot.id]}
                      onClick={() => handleAssignCandidate(slot.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#C8102E] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Book Slot ({activeBookings.length}/{slot.capacity})
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Edit Slot Modal */}
      {editingSlot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveEdit}
            className="w-full max-w-md rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <h3 className="font-display text-sm font-semibold text-[#111827]">
                Reschedule / Edit Interview Slot
              </h3>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3.5">
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Date</label>
                <input
                  type="date"
                  required
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Start Time</label>
                <input
                  type="time"
                  required
                  value={editStart}
                  onChange={(e) => setEditStart(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">End Time</label>
                <input
                  type="time"
                  required
                  value={editEnd}
                  onChange={(e) => setEditEnd(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Capacity</label>
                <input
                  type="number"
                  required
                  min={Math.max(1, editingSlot.booked_count)}
                  value={editCapacity}
                  onChange={(e) => setEditCapacity(Number(e.target.value))}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Panelist</label>
                <input
                  type="text"
                  required
                  value={editInterviewer}
                  onChange={(e) => setEditInterviewer(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-medium text-slate-600 mb-1">Location / Meeting Link</label>
                <input
                  type="text"
                  required
                  value={editLocation}
                  onChange={(e) => setEditLocation(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-[#C8102E] px-4 py-2 text-xs font-semibold text-white hover:bg-[#A00D24] disabled:opacity-50 cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
