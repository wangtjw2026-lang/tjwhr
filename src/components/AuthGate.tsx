import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { DEPARTMENTS, ROLE_META, StaffRole, StaffUser } from '../types/ats';
import {
  confirmPasswordReset,
  fetchAuthSetupStatus,
  loginStaff,
  requestPasswordReset,
  requestStaffAccess,
  setupInitialHrAdmin,
} from '../lib/apiService';

interface AuthGateProps {
  onAuthenticated: (user: StaffUser) => void;
  sessionNotice?: string | null;
  onDismissNotice?: () => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  onAuthenticated,
  sessionNotice,
  onDismissNotice,
}) => {
  const [checkingSetup, setCheckingSetup] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'request' | 'forgot'>('login');

  // Initial Setup & Access Request fields
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState<string>('HR');
  const [requestedRole, setRequestedRole] = useState<StaffRole>('manager');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Forgot Password fields
  const [forgotStep, setForgotStep] = useState<'email' | 'verify'>('email');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [forgotInfoMsg, setForgotInfoMsg] = useState<string | null>(null);
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Shared email/password fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requestSubmittedMsg, setRequestSubmittedMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAuthSetupStatus()
      .then((res) => {
        if (active) setNeedsSetup(Boolean(res.needsSetup));
      })
      .catch(() => {
        if (active) setNeedsSetup(false);
      })
      .finally(() => {
        if (active) setCheckingSetup(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResetSuccessMsg(null);
    onDismissNotice?.();
    try {
      const { user } = await loginStaff(email, password);
      onAuthenticated(user);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotInfoMsg(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Please enter a valid work email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await requestPasswordReset(trimmedEmail);
      setForgotInfoMsg(
        res.message ||
          'If an approved staff account matches that work email, a 6-digit password reset code has been sent.'
      );
      setForgotStep('verify');
      setResendCooldown(60);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to request password reset code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (resendCooldown > 0 || loading) return;
    setError(null);
    setForgotInfoMsg(null);
    setLoading(true);
    try {
      const res = await requestPasswordReset(email.trim());
      setForgotInfoMsg(
        res.message || 'A new 6-digit password reset code has been sent if an approved account matches.'
      );
      setResendCooldown(60);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to resend verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanedCode = resetCode.replace(/\s+/g, '').trim();
    if (!/^\d{6}$/.test(cleanedCode)) {
      setError('Please enter the 6-digit verification code sent to your email.');
      return;
    }
    if (newPassword.length < 8 || newPassword.length > 72) {
      setError('New password must be between 8 and 72 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await confirmPasswordReset({
        email: email.trim(),
        code: cleanedCode,
        newPassword,
      });
      setResetSuccessMsg(
        res.message || 'Your password has been reset successfully. Please sign in with your new password.'
      );
      setAuthMode('login');
      setForgotStep('email');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPassword('');
      setForgotInfoMsg(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setLoading(false);
    }
  };

  const handleInitialSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const { user } = await setupInitialHrAdmin({
        name: fullName,
        email,
        password,
        department,
      });
      onAuthenticated(user);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create initial Administrator account.';
      setError(msg);
      if (msg.toLowerCase().includes('already exists')) {
        setNeedsSetup(false);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAccessRequestSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setRequestSubmittedMsg(null);

    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await requestStaffAccess({
        name: fullName,
        email,
        password,
        role: requestedRole,
        department,
      });
      setRequestSubmittedMsg(
        res.message ||
          'Your staff access request has been submitted and is pending approval by a System Administrator.'
      );
      setFullName('');
      setEmail('');
      setPassword('');
      setConfirmPassword('');
      setRequestedRole('manager');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to submit access request.');
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: 'login' | 'request' | 'forgot') => {
    setAuthMode(next);
    setError(null);
    setRequestSubmittedMsg(null);
    setForgotInfoMsg(null);
    if (next !== 'login') {
      setResetSuccessMsg(null);
    }
    if (next === 'forgot') {
      setForgotStep('email');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
    }
    setPassword('');
    setConfirmPassword('');
  };

  const inputClass =
    'w-full px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E] transition-colors';

  const compactInputClass =
    'w-full px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E] transition-colors';

  const primaryButtonClass =
    'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#C8102E] hover:bg-[#A00D24] disabled:opacity-60 rounded-xl transition-colors cursor-pointer';

  return (
    <div className="min-h-screen bg-white flex flex-col lg:flex-row">
      {/* Left Executive Corporate Branding Panel */}
      <aside className="lg:w-6/12 xl:w-7/12 bg-gradient-to-br from-[#141824] via-[#111520] to-[#231018] text-white flex flex-col justify-between relative overflow-hidden">
        {/* Top Crimson Brand Accent Bar */}
        <div
          className="h-1 w-full bg-gradient-to-r from-[#C8102E] via-[#E11D48] to-[#881337] relative z-10"
          aria-hidden="true"
        />

        {/* Subtle Architectural Background Geometry */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-100"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="tjw-subtle-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="rgba(255,255,255,0.035)"
                strokeWidth="1"
              />
            </pattern>
            <radialGradient id="tjw-crimson-glow" cx="85%" cy="90%" r="65%">
              <stop offset="0%" stopColor="rgba(200,16,46,0.22)" />
              <stop offset="55%" stopColor="rgba(200,16,46,0.06)" />
              <stop offset="100%" stopColor="rgba(200,16,46,0)" />
            </radialGradient>
            <radialGradient id="tjw-top-glow" cx="15%" cy="12%" r="45%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.05)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </radialGradient>
          </defs>
          <rect width="100%" height="100%" fill="url(#tjw-subtle-grid)" />
          <rect width="100%" height="100%" fill="url(#tjw-crimson-glow)" />
          <rect width="100%" height="100%" fill="url(#tjw-top-glow)" />
          <circle
            cx="88%"
            cy="88%"
            r="260"
            fill="none"
            stroke="rgba(200,16,46,0.16)"
            strokeWidth="1"
          />
          <circle
            cx="88%"
            cy="88%"
            r="360"
            fill="none"
            stroke="rgba(255,255,255,0.045)"
            strokeWidth="1"
          />
        </svg>

        {/* Main Brand Content */}
        <div className="relative z-10 flex-1 flex flex-col justify-between px-8 py-10 sm:px-14 lg:px-16 xl:px-20 lg:py-14">
          {/* Top Brand Lockup */}
          <div className="flex items-center gap-4">
            <div className="bg-white rounded-2xl p-2.5 shadow-lg shadow-black/25 ring-1 ring-white/15 shrink-0">
              <img
                src="/tjw-logo.png"
                alt="TJW Logo"
                referrerPolicy="no-referrer"
                className="h-12 w-auto object-contain"
              />
            </div>
            <div>
              <div className="font-display text-base font-semibold tracking-tight text-white">
                TJW
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                Since 1974 · People &amp; Talent
              </div>
            </div>
          </div>

          {/* Center Hero Statement & Plain-Language Overview */}
          <div className="my-12 lg:my-14 max-w-xl">
            <p className="text-xs font-medium tracking-wide text-rose-300/90">
              Human Resources Portal
            </p>

            <h1 className="font-display text-3xl sm:text-4xl xl:text-[42px] font-semibold tracking-tight text-white mt-3 leading-[1.14] [text-wrap:balance]">
              TJW HR - Recruitment
            </h1>

            <p className="text-base text-slate-300/90 mt-4 max-w-md leading-relaxed">
              Internal recruitment workspace for hiring managers and HR.
            </p>

            <div className="w-12 h-0.5 bg-[#C8102E] mt-8" aria-hidden="true" />

            <div className="grid sm:grid-cols-3 gap-6 mt-8">
              <div>
                <div className="font-mono tabular-nums text-xs font-medium text-rose-400">
                  01
                </div>
                <div className="text-sm font-medium text-white mt-1.5">
                  Candidate Review
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Review applications, resumes, and shortlists across departments.
                </p>
              </div>

              <div>
                <div className="font-mono tabular-nums text-xs font-medium text-rose-400">
                  02
                </div>
                <div className="text-sm font-medium text-white mt-1.5">
                  Interviews
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Coordinate candidate forms, documents, and panel schedules.
                </p>
              </div>

              <div>
                <div className="font-mono tabular-nums text-xs font-medium text-rose-400">
                  03
                </div>
                <div className="text-sm font-medium text-white mt-1.5">
                  Hiring &amp; Offers
                </div>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  Record panel feedback, issue offers, and track onboarding.
                </p>
              </div>
            </div>
          </div>

          {/* Minimal Corporate Footer */}
          <footer className="pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <span>© 2026 TJW. All rights reserved.</span>
            <span className="text-slate-500">Malaysia</span>
          </footer>
        </div>
      </aside>

      {/* Right Authentication / First-Run Setup / Staff Access Request Column */}
      <main className="lg:w-6/12 xl:w-5/12 bg-white flex items-center justify-center p-8 sm:p-12 lg:p-16">
        <div className="w-full max-w-sm space-y-6">
          {checkingSetup ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin text-[#C8102E]" />
              <span>Preparing workspace...</span>
            </div>
          ) : needsSetup ? (
            <>
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8102E] mb-2">
                  <UserCheck className="w-4 h-4" />
                  <span>First-Time Workspace Setup</span>
                </div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
                  Create Administrator Account
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  Register your primary administrator account to set up the workspace and manage staff access.
                </p>
              </div>

              {error && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200/80 rounded-xl">
                  {error}
                </div>
              )}

              <form onSubmit={handleInitialSetupSubmit} className="space-y-4">
                <div>
                  <label htmlFor="setup-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="setup-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="setup-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Work Email
                  </label>
                  <input
                    id="setup-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@tjwang.com.my"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="setup-department" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Department
                  </label>
                  <select
                    id="setup-department"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className={inputClass}
                  >
                    {DEPARTMENTS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="setup-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Password (min. 8 characters)
                  </label>
                  <input
                    id="setup-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a strong password"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label htmlFor="setup-confirm-password" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    id="setup-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={inputClass}
                  />
                </div>

                <button type="submit" disabled={loading} className={primaryButtonClass}>
                  <span>{loading ? 'Creating Account...' : 'Create Administrator Account'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : authMode === 'request' ? (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to sign in</span>
                </button>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
                  Request Staff Access
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  Submit your details for administrator approval.
                </p>
              </div>

              {requestSubmittedMsg && (
                <div className="p-3.5 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200/80 rounded-xl space-y-2">
                  <div className="flex items-start gap-2 font-medium">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <span>{requestSubmittedMsg}</span>
                  </div>
                  <p className="text-emerald-800 pl-6">
                    Once approved by an Administrator, you will be able to sign in with the email and password you submitted.
                  </p>
                  <div className="pl-6 pt-1">
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="text-xs font-semibold text-[#C8102E] hover:text-[#A00D24] hover:underline cursor-pointer"
                    >
                      Return to sign in
                    </button>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200/80 rounded-xl">
                  {error}
                </div>
              )}

              <form onSubmit={handleAccessRequestSubmit} className="space-y-3.5">
                <div>
                  <label htmlFor="req-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    id="req-name"
                    type="text"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className={compactInputClass}
                  />
                </div>

                <div>
                  <label htmlFor="req-email" className="block text-xs font-medium text-slate-700 mb-1">
                    Work Email
                  </label>
                  <input
                    id="req-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@tjwang.com.my"
                    className={compactInputClass}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="req-department" className="block text-xs font-medium text-slate-700 mb-1">
                      Department
                    </label>
                    <select
                      id="req-department"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full px-3 py-2 text-xs text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E]"
                    >
                      {DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="req-role" className="block text-xs font-medium text-slate-700 mb-1">
                      Requested Role
                    </label>
                    <select
                      id="req-role"
                      value={requestedRole}
                      onChange={(e) => setRequestedRole(e.target.value as StaffRole)}
                      className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E]"
                    >
                      <option value="manager">Hiring Manager (View Only)</option>
                      <option value="administrator">System Administrator</option>
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[11px] text-slate-600 leading-relaxed space-y-1">
                  <div>
                    <span className="font-semibold text-slate-800">{ROLE_META[requestedRole].title}:</span>{' '}
                    {ROLE_META[requestedRole].accessLimits}.
                  </div>
                  <div className="flex items-center gap-1.5 text-slate-500 pt-1 border-t border-slate-200/60">
                    <Lock className="w-3 h-3 text-[#C8102E] shrink-0" />
                    <span>Protected with 2FA. Contact IT/Admin for access changes.</span>
                  </div>
                </div>

                <div>
                  <label htmlFor="req-password" className="block text-xs font-medium text-slate-700 mb-1">
                    Password (min. 8 characters)
                  </label>
                  <input
                    id="req-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create a secure password"
                    className={compactInputClass}
                  />
                </div>

                <div>
                  <label htmlFor="req-confirm-password" className="block text-xs font-medium text-slate-700 mb-1">
                    Confirm Password
                  </label>
                  <input
                    id="req-confirm-password"
                    type="password"
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className={compactInputClass}
                  />
                </div>

                <button type="submit" disabled={loading} className={primaryButtonClass}>
                  <span>{loading ? 'Submitting Request...' : 'Submit Access Request'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </>
          ) : authMode === 'forgot' ? (
            <>
              <div>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-4 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to sign in</span>
                </button>
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C8102E] mb-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Account recovery</span>
                </div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
                  Reset your password
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  {forgotStep === 'email'
                    ? 'Enter your TJW work email to receive a 6-digit verification code.'
                    : 'Enter the 6-digit code sent to your inbox and choose a new password.'}
                </p>
              </div>

              {forgotInfoMsg && (
                <div className="p-3.5 text-xs text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl flex items-start gap-2">
                  <Mail className="w-4 h-4 text-[#C8102E] shrink-0 mt-0.5" />
                  <span>{forgotInfoMsg}</span>
                </div>
              )}

              {error && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200/80 rounded-xl">
                  {error}
                </div>
              )}

              {forgotStep === 'email' ? (
                <form onSubmit={handleForgotEmailSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                      Work Email
                    </label>
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@tjwang.com.my"
                      className={inputClass}
                    />
                  </div>

                  <button type="submit" disabled={loading} className={primaryButtonClass}>
                    <span>{loading ? 'Sending Reset Code...' : 'Send 6-Digit Reset Code'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setForgotStep('verify');
                      }}
                      className="text-xs font-medium text-slate-500 hover:text-[#C8102E] transition-colors cursor-pointer"
                    >
                      Already have a 6-digit code? Enter it now
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleResetPasswordSubmit} className="space-y-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="reset-email" className="block text-xs font-medium text-slate-700">
                        Work Email
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setForgotInfoMsg(null);
                          setForgotStep('email');
                        }}
                        className="text-[11px] font-medium text-[#C8102E] hover:text-[#A00D24] cursor-pointer"
                      >
                        Change email
                      </button>
                    </div>
                    <input
                      id="reset-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@tjwang.com.my"
                      className={compactInputClass}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label htmlFor="reset-code" className="block text-xs font-medium text-slate-700">
                        6-Digit Verification Code
                      </label>
                      <button
                        type="button"
                        disabled={resendCooldown > 0 || loading}
                        onClick={handleResendCode}
                        className="text-[11px] font-medium text-[#C8102E] hover:text-[#A00D24] disabled:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                      >
                        {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : 'Resend code'}
                      </button>
                    </div>
                    <input
                      id="reset-code"
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      autoComplete="one-time-code"
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="000000"
                      className="w-full px-3.5 py-2 text-base font-mono tracking-[0.35em] text-center text-slate-900 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#C8102E]/15 focus:border-[#C8102E]"
                    />
                  </div>

                  <div>
                    <label htmlFor="reset-new-password" className="block text-xs font-medium text-slate-700 mb-1">
                      New Password (min. 8 characters)
                    </label>
                    <input
                      id="reset-new-password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={72}
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a new strong password"
                      className={compactInputClass}
                    />
                  </div>

                  <div>
                    <label htmlFor="reset-confirm-password" className="block text-xs font-medium text-slate-700 mb-1">
                      Confirm New Password
                    </label>
                    <input
                      id="reset-confirm-password"
                      type="password"
                      required
                      minLength={8}
                      maxLength={72}
                      autoComplete="new-password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className={compactInputClass}
                    />
                  </div>

                  <button type="submit" disabled={loading} className={primaryButtonClass}>
                    <span>{loading ? 'Updating Password...' : 'Reset Password'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              )}

              <div className="pt-4 border-t border-slate-100 text-[11px] text-slate-500 leading-relaxed">
                Codes expire after 15 minutes and can only be used once. Resetting your password signs out all active sessions.
              </div>
            </>
          ) : (
            <>
              <div>
                <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-900">
                  Sign in
                </h2>
                <p className="text-sm text-slate-500 mt-1.5">
                  Use your TJW work account to continue.
                </p>
              </div>

              {resetSuccessMsg && (
                <div className="flex items-start gap-2.5 p-3 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200/80 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>{resetSuccessMsg}</span>
                </div>
              )}

              {sessionNotice && (
                <div className="flex items-start gap-2.5 p-3 text-xs text-amber-900 bg-amber-50 border border-amber-200/80 rounded-xl">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <span>{sessionNotice}</span>
                </div>
              )}

              {error && (
                <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200/80 rounded-xl">
                  {error}
                </div>
              )}

              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                    Work Email
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@tjwang.com.my"
                    className={inputClass}
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="block text-xs font-medium text-slate-700">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-[#C8102E] hover:text-[#A00D24] transition-colors cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className={inputClass}
                  />
                </div>

                <button type="submit" disabled={loading} className={primaryButtonClass}>
                  <span>{loading ? 'Signing in...' : 'Sign In'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="pt-5 border-t border-slate-100 space-y-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Need access?</span>
                  <button
                    type="button"
                    onClick={() => switchMode('request')}
                    className="inline-flex items-center gap-1.5 font-medium text-[#C8102E] hover:text-[#A00D24] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Request Staff Access</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Protected with 2FA. Contact IT/Admin for access changes.</span>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
