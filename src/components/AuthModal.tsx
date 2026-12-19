import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { openModal } from '../utils/modalLifecycle';
import {
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  Smartphone,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { isInternalStaffRole, rolePermissionsList } from '../utils/permissions';
import { TlcLogo } from './TlcLogo';

export const AuthModal: React.FC = () => {
  const { authModalOpen, activeAccount, isAuthenticated } = useTlcStore();
  // Keep an in-flight action's busy state across UI remounts, but never retain
  // credentials or feedback from a closed dialog or a different account.
  const [submitting, setSubmitting] = useState(false);
  if (!authModalOpen) return null;
  const scope = JSON.stringify([activeAccount.id, activeAccount.role, activeAccount.status, isAuthenticated]);
  return <AuthDialog key={scope} submitting={submitting} setSubmitting={setSubmitting} />;
};

const AuthDialog: React.FC<{
  submitting: boolean;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}> = ({ submitting, setSubmitting }) => {
  const {
    authModalOpen,
    authModalTab,
    closeAuthModal,
    openAuthModal,
    passwordRecoverySession,
    clearPasswordRecoverySession,
    accounts,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    signInWithEmail,
    sendMobileOtp,
    verifyMobileOtp,
    registerAccount,
    resetPassword,
    confirmPasswordReset,
    signOut,
  } = useTlcStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);

  const [teamEmail, setTeamEmail] = useState('');
  const [teamPin, setTeamPin] = useState('');

  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regRole, setRegRole] = useState<UserRole>(UserRole.CLIENT);
  const [regCompany, setRegCompany] = useState('');
  const [regRera, setRegRera] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [resetIdentifier, setResetIdentifier] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetCompleted, setResetCompleted] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (authModalOpen) {
      setFeedback(null);
      setShowPassword(false);
      setShowRegPassword(false);
      if (authModalTab === 'reset-confirm') {
        setResetCompleted(false);
        setNewPassword('');
        setConfirmNewPassword('');
      }
    }
  }, [authModalOpen, authModalTab]);

  const loginLock = useRef(false);
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const controllerRef = useRef<ReturnType<typeof openModal> | null>(null);
  const closeRef = useRef(closeAuthModal);
  useLayoutEffect(() => { closeRef.current = closeAuthModal; }, [closeAuthModal]);
  useLayoutEffect(() => {
    if (!authModalOpen || !dialogRef.current) return;
    const dialog = dialogRef.current;
    // Lock the root independently of AppShell's body scroll lock during handoff.
    const root = dialog.ownerDocument.documentElement;
    const previousOverflow = root.style.overflow;
    const controller = openModal(dialog, {
      initialFocus: closeButtonRef.current ?? undefined,
      onDismiss: () => closeRef.current(),
    });
    controllerRef.current = controller;
    root.style.overflow = 'hidden';
    return () => {
      controller.dispose();
      controllerRef.current = null;
      root.style.overflow = previousOverflow;
    };
  }, [authModalOpen]);

  if (!authModalOpen) return null;

  const isTeamTab = authModalTab === 'team';
  const isResetConfirmTab = authModalTab === 'reset-confirm';

  const submitLogin = async (event: React.FormEvent, staff: boolean) => {
    event.preventDefault();
    if (submitting || loginLock.current) return;
    loginLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const result = await signInWithEmail(
        (staff ? teamEmail : email).trim(),
        staff ? teamPin : password,
        staff
      );
      if (!result.ok) setFeedback({ type: 'error', text: result.message });
    } catch {
      setFeedback({ type: 'error', text: 'Sign-in could not be confirmed. Check your connection and try again.' });
    } finally {
      loginLock.current = false;
      setSubmitting(false);
    }
  };

  const handlePublicEmailSubmit = (e: React.FormEvent) => submitLogin(e, false);
  const handleTeamLoginSubmit = (e: React.FormEvent) => submitLogin(e, true);

  const handleSendOtp = async () => {
    setSubmitting(true);
    const res = await sendMobileOtp(otpPhone);
    setSubmitting(false);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await verifyMobileOtp(otpPhone, otpCode);
    setSubmitting(false);
    if (!res.ok) setFeedback({ type: 'error', text: res.message });
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await registerAccount({
      name: regName,
      email: regEmail,
      phone: regPhone,
      role: regRole,
      company: regCompany,
      reraNumber: regRera,
      passwordOrPin: regPassword,
    });
    setSubmitting(false);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const res = await resetPassword(resetIdentifier);
    setSubmitting(false);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setFeedback({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    setSubmitting(true);
    const res = await confirmPasswordReset(newPassword);
    setSubmitting(false);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    if (res.ok) {
      setResetCompleted(true);
      setNewPassword('');
      setConfirmNewPassword('');
    }
  };

  const staffAccounts = accounts.filter((a) => isInternalStaffRole(a.role) && a.status === 'Active');

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="fixed inset-0 m-auto w-[92vw] max-w-xl max-h-[92dvh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] p-3 sm:p-6 space-y-3 sm:space-y-5 backdrop:bg-black/50 no-print"
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right ||
            event.clientY < bounds.top || event.clientY > bounds.bottom) {
          controllerRef.current?.requestDismiss('backdrop');
        }
      }}
    >
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-3 sm:pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <TlcLogo className="w-28 sm:w-36 mb-2" />
            <div className="text-xs font-semibold text-[#E96932]">
              {isTeamTab
                ? 'The Leasing Company · Internal Team & Admin Portal'
                : 'theleasingcompany.in · Account Access'}
            </div>
            <h2 id={titleId} className="mt-0.5 text-xl sm:text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
              {isTeamTab
                ? 'TLC Team & Admin Sign In'
                : isResetConfirmTab
                  ? 'Set Your New Password'
                  : authModalTab === 'register'
                    ? 'Create Your Account'
                    : authModalTab === 'reset'
                      ? 'Reset Account Password'
                      : 'Sign In to The Leasing Company'}
            </h2>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {isTeamTab
                ? 'Restricted management portal for TLC Admins, Managers, and Sales Executives.'
                : isResetConfirmTab
                  ? 'Complete your verified TLC Supabase password recovery below.'
                  : 'Save shortlists, schedule visits, or list properties as an Owner, Broker, or Developer.'}
            </p>
          </div>
          <button
            type="button"
            ref={closeButtonRef}
            onClick={() => controllerRef.current?.requestDismiss('button')}
            aria-label="Close sign in dialog"
            className="min-h-11 min-w-11 grid place-items-center p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Active Session Banner (only when signed in) */}
        {isAuthenticated && (
          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <UserCheck className="w-4 h-4 text-[#E96932]" />
                <span>Signed in as {activeAccount.name}</span>
                <span className="px-2 py-0.5 rounded bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D] text-[11px]">
                  {activeAccount.role}
                </span>
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
                {rolePermissionsList(activeAccount.role).slice(0, 3).join(' · ')}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                signOut();
                closeAuthModal();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-white dark:hover:bg-[#1C2226]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        )}

        {/* Public Mode Switcher (hidden on Team Portal & Recovery Callback tabs) */}
        {!isTeamTab && !isResetConfirmTab && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-lg bg-[#F4F2EE] dark:bg-[#121619] text-xs">
            {(
              [
                ['signin', 'Sign In', Mail],
                ['register', 'Create Account', UserPlus],
                ['otp', 'Mobile OTP', Smartphone],
                ['reset', 'Forgot Password', KeyRound],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => openAuthModal(id)}
                aria-pressed={authModalTab === id}
                className={`min-h-11 flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md font-medium transition-colors ${
                  authModalTab === id
                    ? 'bg-white dark:bg-[#20272C] text-[#202629] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}

        {feedback && (
          <div
            role={feedback.type === "error" ? "alert" : "status"}
            className={`rounded-lg px-3.5 py-2.5 text-xs font-medium border ${
              feedback.type === 'error'
                ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#2B1616] dark:border-[#7F1D1D] dark:text-[#FCA5A5]'
                : 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:bg-[#132A1B] dark:border-[#166534] dark:text-[#86EFAC]'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {/* Public Tab 1: Standard Email Sign In */}
        {authModalTab === 'signin' && (
          <div className="space-y-4">
            <form onSubmit={handlePublicEmailSubmit} className="space-y-3 text-xs">
              <div>
                <label htmlFor={titleId + '-email'} className="block font-medium mb-1">Email Address</label>
                <input id={titleId + '-email'} autoComplete="username" name="email"
                  type="email"
                  required
                  placeholder="name@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor={titleId + '-password'} className="font-medium">Password</label>
                  <button
                    type="button"
                    onClick={() => openAuthModal('reset')}
                    className="text-[11px] text-[#B84514] dark:text-[#F48A5D] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input id={titleId + '-password'} autoComplete="current-password" name="password"
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                />
                <button type="button" aria-pressed={showPassword} onClick={()=>setShowPassword(v=>!v)} className="min-h-11 px-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">{showPassword ? "Hide password" : "Show password"}</button>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-11 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-60"
                >
                  {submitting ? 'Signing In...' : 'Sign In'}
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal('otp')}
                  className="px-4 py-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  Use Mobile OTP
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#646D72] dark:text-[#9AA3A8]">
                New to The Leasing Company?{' '}
                <button
                  type="button"
                  onClick={() => openAuthModal('register')}
                  className="font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Create an account
                </button>
              </span>

              <button
                type="button"
                onClick={() => openAuthModal('team')}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#646D72] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
              >
                <Lock className="w-3 h-3" />
                <span>TLC Team &amp; Admin Portal →</span>
              </button>
            </div>
          </div>
        )}

        {/* Public Tab 2: Mobile OTP */}
        {authModalTab === 'otp' && (
          <div className="space-y-4">
            <form onSubmit={handleVerifyOtp} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label htmlFor={titleId+"-otpPhone"} className="block font-medium mb-1">10-Digit Mobile Number</label>
                  <input id={titleId+"-otpPhone"} autoComplete="tel"
                    type="tel"
                    required
                    placeholder="10-digit mobile number"
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
                  />
                </div>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSendOtp}
                  className="px-4 py-2 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-semibold hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B] disabled:opacity-60"
                >
                  Send OTP
                </button>
              </div>

              <div>
                <label htmlFor={titleId+"-otpCode"} className="block font-medium mb-1">Enter 6-Digit OTP</label>
                <input id={titleId+"-otpCode"} autoComplete="one-time-code"
                  type="text"
                  required
                  maxLength={6}
                  placeholder="6-digit OTP"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
              >
                Verify OTP &amp; Sign In
              </button>
            </form>
          </div>
        )}

        {/* Public Tab 3: Create Account */}
        {authModalTab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-3 text-xs">
            <div>
              <label className="block font-medium mb-1.5">I am joining as a</label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    [UserRole.CLIENT, 'Buyer / Tenant'],
                    [UserRole.OWNER, 'Property Owner'],
                    [UserRole.BROKER, 'Channel Broker'],
                    [UserRole.DEVELOPER, 'Builder / Developer'],
                  ] as const
                ).map(([roleVal, roleLabel]) => (
                  <button
                    key={roleVal}
                    type="button"
                    onClick={() => {setRegRole(roleVal); if(roleVal !== UserRole.BROKER && roleVal !== UserRole.DEVELOPER) setRegRera("");}}
                    aria-pressed={regRole===roleVal}
                    className={`min-h-12 px-2.5 sm:px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
                      regRole === roleVal
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D]'
                    }`}
                  >
                    {roleLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor={titleId+"-regName"} className="block font-medium mb-1">Full Name *</label>
                <input id={titleId+"-regName"} autoComplete="name"
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Rajesh Kulkarni"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor={titleId+"-regPhone"} className="block font-medium mb-1">Mobile Number *</label>
                <input id={titleId+"-regPhone"} autoComplete="tel"
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
                />
              </div>
              <div>
                <label htmlFor={titleId+"-regEmail"} className="block font-medium mb-1">Email Address *</label>
                <input id={titleId+"-regEmail"} autoComplete="email"
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="name@company.in"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor={titleId+"-regPassword"} className="block font-medium mb-1">Create Password *</label>
                <input id={titleId+"-regPassword"} 
                  type={showRegPassword ? "text" : "password"}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                />
                <button type="button" aria-pressed={showRegPassword} onClick={()=>setShowRegPassword(v=>!v)} className="min-h-11 px-1 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">{showRegPassword?"Hide password":"Show password"}</button>
              </div>

              <div>
                <label className="block font-medium mb-1">
                  {regRole === UserRole.CLIENT ? 'Company Name (Optional)' : 'Firm / Organization'}
                </label>
                <input
                  type="text"
                  value={regCompany}
                  onChange={(e) => setRegCompany(e.target.value)}
                  placeholder="e.g. Pune Prime Realty"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                />
              </div>

              {(regRole === UserRole.BROKER || regRole === UserRole.DEVELOPER) && (
                <div>
                  <label htmlFor={titleId+"-regRera"} className="block font-medium mb-1">MahaRERA Registration No.</label>
                  <input id={titleId+"-regRera"} autoComplete="off"
                    type="text"
                    value={regRera}
                    onChange={(e) => setRegRera(e.target.value)}
                    placeholder="e.g. A52100012345"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm font-mono-num"
                  />
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 flex items-start gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" />
              <span>
                {regRole === UserRole.CLIENT
                  ? 'Confirm your email if requested, then save shortlists, compare properties and arrange visits.'
                  : `${regRole} accounts can submit listings after authentication. Publication follows TLC verification rules.`}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Create Account</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="text-xs text-[#646D72] hover:underline"
              >
                Already have an account? Sign In
              </button>
            </div>
          </form>
        )}

        {/* Public Tab 4: Reset Password (Server-Verified Email Link) */}
        {authModalTab === 'reset' && (
          <form onSubmit={handleReset} className="space-y-3 text-xs">
            <div>
              <label htmlFor={titleId+"-resetIdentifier"} className="block font-medium mb-1">Registered Email Address</label>
              <input id={titleId+"-resetIdentifier"} autoComplete="email"
                type="email"
                required
                value={resetIdentifier}
                onChange={(e) => setResetIdentifier(e.target.value)}
                placeholder="name@company.in"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
              />
            </div>
            <p className="text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              A verified password reset link will be sent to your registered email via TLC Supabase Auth.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-11 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-60"
            >
              Send Verified Reset Link
            </button>
          </form>
        )}

        {/* Password Recovery Callback Tab (/auth/reset-callback) */}
        {authModalTab === 'reset-confirm' && (
          <div className="space-y-4 text-xs">
            {resetCompleted ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-[#86EFAC] bg-[#F0FDF4] dark:bg-[#132A1B] dark:border-[#166534] p-3.5 text-[#166534] dark:text-[#86EFAC]">
                  Your password has been updated in TLC Supabase Auth. Sign in with your new password below.
                </div>
                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="min-h-11 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                >
                  Continue to Sign In
                </button>
              </div>
            ) : passwordRecoverySession?.errorDescription ||
              (!passwordRecoverySession?.accessToken && !passwordRecoverySession?.tokenHash) ? (
              <div className="space-y-3">
                <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1616] dark:border-[#7F1D1D] p-3.5 text-[#B91C1C] dark:text-[#FCA5A5]">
                  {passwordRecoverySession?.errorDescription
                    ? `Password recovery link error: ${passwordRecoverySession.errorDescription}`
                    : 'This password reset link is missing or has expired. Please request a fresh recovery link.'}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      clearPasswordRecoverySession();
                      openAuthModal('reset');
                    }}
                    className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                  >
                    Request New Reset Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPasswordRecoverySession();
                      openAuthModal('signin');
                    }}
                    className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                  >
                    Back to Sign In
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmPasswordReset} className="space-y-3">
                <div>
                  <label className="block font-medium mb-1">New Password *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Confirm New Password *</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter your new password"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-11 items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{submitting ? 'Updating Password...' : 'Update Password'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPasswordRecoverySession();
                      openAuthModal('signin');
                    }}
                    className="px-4 py-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Dedicated Tab 5: TLC Team & Admin Portal */}
        {authModalTab === 'team' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[#E96932]/30 bg-[#FFF1EB]/60 dark:bg-[#2B201B]/60 p-3 flex items-start gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" />
              <div className="text-[#444D52] dark:text-[#D5DADC]">
                Sign in with your <strong>TLC work email or approved Gmail address</strong> and password to open
                the Admin Portal (Inventory Approval, CRM Leads, Calls, Pipeline, Tenants &amp; User Management).
              </div>
            </div>

            <form onSubmit={handleTeamLoginSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor={titleId + '-teamEmail'} className="block font-medium mb-1">TLC Work Email</label>
                  <input id={titleId + '-teamEmail'} autoComplete="username" name="teamEmail"
                    type="email"
                    required
                    placeholder="pavan@theleasingcompany.in"
                    value={teamEmail}
                    onChange={(e) => setTeamEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                  />
                </div>
                <div>
                  <label htmlFor={titleId + '-teamPin'} className="block font-medium mb-1">Team Password</label>
                  <input id={titleId + '-teamPin'} autoComplete="current-password" name="teamPin"
                    type="password"
                    required
                    placeholder="Enter TLC staff password"
                    value={teamPin}
                    onChange={(e) => setTeamPin(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] min-h-11 px-3 py-2 text-base sm:text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex min-h-11 items-center justify-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Enter Admin Portal</span>
                </button>
              </div>
            </form>

            <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center gap-1 font-medium text-[#646D72] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Public Website Sign In</span>
              </button>
            </div>
          </div>
        )}
    </dialog>
  );
};
