import React, { useEffect, useState } from 'react';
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
  const {
    authModalOpen,
    authModalTab,
    closeAuthModal,
    openAuthModal,
    accounts,
    activeAccount,
    isAuthenticated,
    isStaffSession,
    signInWithEmail,
    sendMobileOtp,
    verifyMobileOtp,
    signInWithGoogleDemo,
    registerAccount,
    resetPassword,
    switchAccount,
    signOut,
  } = useTlcStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [teamEmail, setTeamEmail] = useState('');
  const [teamPin, setTeamPin] = useState('');

  const [otpPhone, setOtpPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSentCode, setOtpSentCode] = useState<string | null>(null);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regRole, setRegRole] = useState<UserRole>(UserRole.CLIENT);
  const [regCompany, setRegCompany] = useState('');
  const [regRera, setRegRera] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  useEffect(() => {
    if (authModalOpen) {
      setFeedback(null);
    }
  }, [authModalOpen, authModalTab]);

  if (!authModalOpen) return null;

  const isTeamTab = authModalTab === 'team';

  const handlePublicEmailSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = signInWithEmail(email, password, false);
    if (!res.ok) setFeedback({ type: 'error', text: res.message });
  };

  const handleTeamLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = signInWithEmail(teamEmail, teamPin, true);
    if (!res.ok) setFeedback({ type: 'error', text: res.message });
  };

  const handleSendOtp = () => {
    const res = sendMobileOtp(otpPhone);
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.message });
      return;
    }
    setOtpSentCode(res.demoCode ?? null);
    setFeedback({ type: 'success', text: res.message });
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    const res = verifyMobileOtp(otpPhone, otpCode);
    if (!res.ok) setFeedback({ type: 'error', text: res.message });
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const res = registerAccount({
      name: regName,
      email: regEmail,
      phone: regPhone,
      role: regRole,
      company: regCompany,
      reraNumber: regRera,
      passwordOrPin: regPassword,
    });
    if (!res.ok) setFeedback({ type: 'error', text: res.message });
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    const res = resetPassword(resetIdentifier, resetNewPass);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    if (res.ok) {
      setResetNewPass('');
    }
  };

  const staffAccounts = accounts.filter((a) => isInternalStaffRole(a.role) && a.status === 'Active');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/50" onClick={closeAuthModal} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <TlcLogo className="w-36 mb-2" />
            <div className="text-xs font-semibold text-[#E96932]">
              {isTeamTab
                ? 'The Leasing Company · Internal Team & Admin Portal'
                : 'theleasingcompany.in · Account Access'}
            </div>
            <h2 className="mt-0.5 text-lg font-bold text-[#202629] dark:text-[#F5F5F2]">
              {isTeamTab
                ? 'TLC Team & Admin Sign In'
                : authModalTab === 'register'
                  ? 'Create Your Account'
                  : authModalTab === 'reset'
                    ? 'Reset Account Password'
                    : 'Sign In to The Leasing Company'}
            </h2>
            <p className="mt-0.5 text-xs text-[#646D72] dark:text-[#9AA3A8]">
              {isTeamTab
                ? 'Restricted management portal for TLC Admins, Managers, and Sales Executives.'
                : 'Save shortlists, schedule visits, or list properties as an Owner, Broker, or Developer.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            aria-label="Close sign in dialog"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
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

        {/* Public Mode Switcher (hidden on Team Portal tab) */}
        {!isTeamTab && (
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
                className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md font-medium transition-colors ${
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
                <label className="block font-medium mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  placeholder="name@company.in"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-medium">Password</label>
                  <button
                    type="button"
                    onClick={() => openAuthModal('reset')}
                    className="text-[11px] text-[#B84514] dark:text-[#F48A5D] hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                >
                  Sign In
                </button>
                {import.meta.env.DEV && (
                  <button
                    type="button"
                    onClick={() => signInWithGoogleDemo('ananya.mehta@fintech.in', 'Ananya Mehta')}
                    className="px-4 py-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    Continue with Google (Dev)
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAuthModal('otp')}
                  className="px-4 py-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                >
                  Use Mobile OTP
                </button>
              </div>
            </form>

            {/* Quick Role Portal Access — Development Mode Only */}
            {import.meta.env.DEV && (
              <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32] space-y-2">
                <div className="text-[11px] font-semibold text-[#646D72] dark:text-[#9AA3A8]">
                  Development Mode Only · Quick Role Preview
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  {(
                    [
                      ['USR-CLI-01', 'Client', 'Ananya Mehta'],
                      ['USR-BRK-01', 'Broker', 'Alpesh Shah'],
                      ['USR-OWN-01', 'Owner', 'TLC Owner Preview'],
                      ['EMP-01', 'Admin', 'Pavan Patil'],
                    ] as const
                  ).map(([accId, roleLabel, personName]) => {
                    const isCurrent = activeAccount.id === accId;
                    return (
                      <button
                        key={accId}
                        type="button"
                        onClick={() => {
                          switchAccount(accId);
                          closeAuthModal();
                        }}
                        className={`text-left px-2.5 py-2 rounded-lg border transition-colors ${
                          isCurrent
                            ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                            : 'border-[#E6E3DD] dark:border-[#272E34] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C]'
                        }`}
                      >
                        <div className="font-semibold">{roleLabel}</div>
                        <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                          {personName}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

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
                  <label className="block font-medium mb-1">10-Digit Mobile Number</label>
                  <input
                    type="tel"
                    required
                    placeholder="10-digit mobile number"
                    value={otpPhone}
                    onChange={(e) => setOtpPhone(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="px-4 py-2 rounded-lg border border-[#E96932] text-[#B84514] dark:text-[#F48A5D] font-semibold hover:bg-[#FFF1EB] dark:hover:bg-[#2B201B]"
                >
                  Send OTP
                </button>
              </div>

              {import.meta.env.DEV && otpSentCode && (
                <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#282112] p-3 flex items-center justify-between gap-2">
                  <span>
                    Dev verification code:{' '}
                    <strong className="font-mono-num text-sm">{otpSentCode}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setOtpCode(otpSentCode)}
                    className="text-xs font-semibold text-[#E96932] hover:underline"
                  >
                    Auto-fill
                  </button>
                </div>
              )}

              <div>
                <label className="block font-medium mb-1">Enter 6-Digit OTP</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="6-digit OTP"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>

              <button
                type="submit"
                className="px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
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
                    onClick={() => setRegRole(roleVal)}
                    className={`px-3 py-2 rounded-lg border text-left font-medium transition-colors ${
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
                <label className="block font-medium mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Rajesh Kulkarni"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={regPhone}
                  onChange={(e) => setRegPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="name@company.in"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Create Password *</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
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
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>

              {(regRole === UserRole.BROKER || regRole === UserRole.DEVELOPER) && (
                <div>
                  <label className="block font-medium mb-1">MahaRERA Registration No.</label>
                  <input
                    type="text"
                    value={regRera}
                    onChange={(e) => setRegRera(e.target.value)}
                    placeholder="e.g. A52100012345"
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
              )}
            </div>

            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 flex items-start gap-2 text-[11px] text-[#646D72] dark:text-[#9AA3A8]">
              <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" />
              <span>
                {regRole === UserRole.CLIENT
                  ? 'Buyer & tenant accounts activate immediately with saved shortlists, comparison, and requirement matching.'
                  : `${regRole} accounts can upload property listings right away; submissions go to TLC Admin verification before going live.`}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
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

        {/* Public Tab 4: Reset Password */}
        {authModalTab === 'reset' && (
          <form onSubmit={handleReset} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Registered Email or 10-Digit Mobile</label>
                <input
                  type="text"
                  required
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  placeholder="name@company.in or 10-digit mobile"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">New Password</label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={resetNewPass}
                  onChange={(e) => setResetNewPass(e.target.value)}
                  placeholder="Minimum 4 characters"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              Update Password
            </button>
          </form>
        )}

        {/* Dedicated Tab 5: TLC Team & Admin Portal */}
        {authModalTab === 'team' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-[#E96932]/30 bg-[#FFF1EB]/60 dark:bg-[#2B201B]/60 p-3 flex items-start gap-2.5 text-xs">
              <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" />
              <div className="text-[#444D52] dark:text-[#D5DADC]">
                Sign in with your <strong>@theleasingcompany.in</strong> email and staff PIN to open
                the Admin Portal (Inventory Approval, CRM Leads, Calls, Pipeline, Tenants &amp; User Management).
              </div>
            </div>

            <form onSubmit={handleTeamLoginSubmit} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1">TLC Work Email</label>
                  <input
                    type="email"
                    required
                    placeholder="pavan@theleasingcompany.in"
                    value={teamEmail}
                    onChange={(e) => setTeamEmail(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Team PIN / Password</label>
                  <input
                    type="password"
                    required
                    placeholder="Enter staff PIN"
                    value={teamPin}
                    onChange={(e) => setTeamPin(e.target.value)}
                    className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Enter Admin Portal</span>
                </button>
                {import.meta.env.DEV && (
                  <button
                    type="button"
                    onClick={() => {
                      switchAccount('EMP-01');
                      closeAuthModal();
                    }}
                    className="px-3.5 py-2.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
                  >
                    Dev Only: Preview Admin Session
                  </button>
                )}
              </div>
            </form>

            {import.meta.env.DEV && isStaffSession && (
              <div className="pt-3 border-t border-[#ECE9E3] dark:border-[#252C32]">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[#646D72] dark:text-[#9AA3A8] mb-2">
                  Switch Authorized Team Session
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {staffAccounts.map((acc) => (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => {
                        switchAccount(acc.id);
                        closeAuthModal();
                      }}
                      className={`text-left p-2.5 rounded-lg border text-xs transition-colors ${
                        acc.id === activeAccount.id
                          ? 'border-[#E96932] bg-[#FFF1EB] dark:bg-[#2B201B]'
                          : 'border-[#E6E3DD] dark:border-[#272E34] hover:bg-[#F8F7F4] dark:hover:bg-[#20272C]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{acc.name}</span>
                        <span className="text-[11px] font-medium text-[#E96932] shrink-0">
                          {acc.role}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate mt-0.5">
                        {acc.email}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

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
      </div>
    </div>
  );
};
