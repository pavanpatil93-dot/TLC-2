import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { openModal } from '../utils/modalLifecycle';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Home,
  KeyRound,
  Lock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { isInternalStaffRole, rolePermissionsList } from '../utils/permissions';
import { TlcLogo } from './TlcLogo';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_PHONE_RE = /^[6-9]\d{9}$/;

function getMailProviderUrl(email: string): { label: string; href: string; external: boolean } {
  const domain = (email.split('@')[1] || '').toLowerCase();
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return { label: 'Open Gmail', href: 'https://mail.google.com', external: true };
  }
  if (
    domain === 'outlook.com' ||
    domain === 'hotmail.com' ||
    domain === 'live.com' ||
    domain === 'msn.com'
  ) {
    return { label: 'Open Outlook', href: 'https://outlook.live.com', external: true };
  }
  if (domain === 'yahoo.com' || domain === 'yahoo.in' || domain === 'ymail.com') {
    return { label: 'Open Yahoo Mail', href: 'https://mail.yahoo.com', external: true };
  }
  return { label: 'Open email app', href: 'mailto:', external: false };
}

const ONBOARDING_ROLES = [
  {
    role: UserRole.CLIENT,
    label: 'Client / Investor',
    subtitle: 'Search, shortlist & book visits',
    Icon: Users,
  },
  {
    role: UserRole.OWNER,
    label: 'Property Owner',
    subtitle: 'List owned properties',
    Icon: Home,
  },
  {
    role: UserRole.BROKER,
    label: 'Broker / Channel Partner',
    subtitle: 'Share inventory & requirements',
    Icon: UserCheck,
  },
  {
    role: UserRole.DEVELOPER,
    label: 'Builder / Developer',
    subtitle: 'Manage projects & stock',
    Icon: Building2,
  },
] as const;

const INPUT_CLASS =
  'w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] min-h-12 px-3.5 py-2.5 text-base placeholder:text-[#7A8287] focus:outline-none focus-visible:outline-none focus:ring-2 focus:ring-[#E96932] focus:border-[#E96932]';

const PRIMARY_BUTTON_CLASS =
  'w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-sm font-semibold px-4 py-3 transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

const SECONDARY_BUTTON_CLASS =
  'w-full min-h-11 inline-flex items-center justify-center gap-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] text-sm font-medium px-4 py-2.5 hover:bg-[#F8F7F4] dark:hover:bg-[#20272C] transition-colors disabled:opacity-60 disabled:cursor-not-allowed';

export const AuthModal: React.FC = () => {
  const { authModalOpen, activeAccount, isAuthenticated } = useTlcStore();
  // Keep an in-flight action's busy state across UI remounts, but never retain
  // credentials or feedback from a closed dialog or a different account.
  const [submitting, setSubmitting] = useState(false);
  if (!authModalOpen) return null;
  const scope = JSON.stringify([
    activeAccount.id,
    activeAccount.role,
    activeAccount.status,
    Boolean(activeAccount.needsOnboarding),
    isAuthenticated,
  ]);
  return <AuthDialog key={scope} submitting={submitting} setSubmitting={setSubmitting} />;
};

const AuthDialog: React.FC<{
  submitting: boolean;
  setSubmitting: React.Dispatch<React.SetStateAction<boolean>>;
}> = ({ submitting, setSubmitting }) => {
  const {
    authModalOpen,
    authModalTab,
    authModalNotice,
    closeAuthModal,
    openAuthModal,
    passwordRecoverySession,
    clearPasswordRecoverySession,
    activeAccount,
    isAuthenticated,
    signInWithEmail,
    registerAccount,
    resendVerificationEmail,
    completeOnboarding,
    resetPassword,
    confirmPasswordReset,
    signOut,
  } = useTlcStore();

  const needsOnboarding = isAuthenticated && Boolean(activeAccount.needsOnboarding);

  const [step, setStep] = useState<'email' | 'password'>(() => 'email');
  const [authIntent, setAuthIntent] = useState<'signin' | 'signup'>(() =>
    authModalTab === 'register' ? 'signup' : 'signin'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [verifyInfo, setVerifyInfo] = useState<{ email: string; purpose: 'verify' | 'reset' } | null>(
    null
  );
  const [resendCooldown, setResendCooldown] = useState(0);

  const [onbRole, setOnbRole] = useState<UserRole>(UserRole.CLIENT);
  const [onbName, setOnbName] = useState('');
  const [onbPhone, setOnbPhone] = useState('');
  const [onbCompany, setOnbCompany] = useState('');
  const [onbRera, setOnbRera] = useState('');

  const [teamEmail, setTeamEmail] = useState('');
  const [teamPin, setTeamPin] = useState('');
  const [showTeamPassword, setShowTeamPassword] = useState(false);

  const [resetIdentifier, setResetIdentifier] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetCompleted, setResetCompleted] = useState(false);

  const [legalView, setLegalView] = useState<'terms' | 'privacy' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  const actionLock = useRef(false);
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const emailInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<ReturnType<typeof openModal> | null>(null);
  const closeRef = useRef(closeAuthModal);

  useLayoutEffect(() => {
    closeRef.current = closeAuthModal;
  }, [closeAuthModal]);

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

  // Reset transient feedback when switching top-level tabs.
  useEffect(() => {
    setFeedback(null);
    setLegalView(null);
    setShowPassword(false);
    setShowTeamPassword(false);
    setShowNewPassword(false);
    if (authModalTab === 'register') {
      setAuthIntent('signup');
    } else if (authModalTab === 'signin') {
      setAuthIntent('signin');
    } else if (authModalTab === 'reset') {
      setResetIdentifier((prev) => prev || email.trim());
    } else if (authModalTab === 'reset-confirm') {
      setResetCompleted(false);
      setNewPassword('');
      setConfirmNewPassword('');
    }
    dialogRef.current?.scrollTo({ top: 0 });
  }, [authModalTab]);

  // Countdown timer for resend email button.
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setResendCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  if (!authModalOpen) return null;

  const isOnboardingView = needsOnboarding || authModalTab === 'onboarding';
  const isVerifyView = !isOnboardingView && authModalTab === 'verify' && Boolean(verifyInfo);
  const isTeamView = !isOnboardingView && authModalTab === 'team';
  const isResetConfirmView = !isOnboardingView && authModalTab === 'reset-confirm';
  const isResetView = !isOnboardingView && authModalTab === 'reset';
  const isPublicEntryView =
    !isOnboardingView && !isVerifyView && !isTeamView && !isResetConfirmView && !isResetView;

  const scrollTop = () => {
    dialogRef.current?.scrollTo({ top: 0 });
  };

  const goToEmailStep = (nextEmail?: string) => {
    if (typeof nextEmail === 'string') setEmail(nextEmail);
    setPassword('');
    setShowPassword(false);
    setFeedback(null);
    setVerifyInfo(null);
    setStep('email');
    openAuthModal('signin');
    scrollTop();
    window.setTimeout(() => emailInputRef.current?.focus(), 0);
  };

  const handleContinueWithEmail = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleaned)) {
      setFeedback({ type: 'error', text: 'Enter a valid email address to continue.' });
      emailInputRef.current?.focus();
      return;
    }
    setEmail(cleaned);
    setFeedback(null);
    setPassword('');
    setShowPassword(false);
    setStep('password');
    scrollTop();
    window.setTimeout(() => passwordInputRef.current?.focus(), 0);
  };

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || actionLock.current) return;
    const cleanedEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanedEmail)) {
      setFeedback({ type: 'error', text: 'Enter a valid email address.' });
      setStep('email');
      return;
    }
    if (!password) {
      setFeedback({ type: 'error', text: 'Enter your password to continue.' });
      passwordInputRef.current?.focus();
      return;
    }
    if (authIntent === 'signup' && password.length < 8) {
      setFeedback({ type: 'error', text: 'Create a password with at least 8 characters.' });
      passwordInputRef.current?.focus();
      return;
    }

    actionLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (authIntent === 'signup') {
        const res = await registerAccount({
          email: cleanedEmail,
          passwordOrPin: password,
          deferredOnboarding: true,
        });
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.message || 'Unable to create your account.' });
          return;
        }
        setPassword('');
        setShowPassword(false);
        if (res.needsEmailVerification) {
          setVerifyInfo({ email: cleanedEmail, purpose: 'verify' });
          setResendCooldown(60);
          openAuthModal('verify');
          scrollTop();
        }
      } else {
        const res = await signInWithEmail(cleanedEmail, password, false);
        if (!res.ok) {
          setFeedback({ type: 'error', text: res.message || 'Invalid email or password.' });
        }
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Request could not be confirmed. Check your connection and try again.',
      });
    } finally {
      actionLock.current = false;
      setSubmitting(false);
    }
  };

  const handleTeamLoginSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || actionLock.current) return;
    actionLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await signInWithEmail(teamEmail.trim(), teamPin, true);
      if (!res.ok) setFeedback({ type: 'error', text: res.message });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Sign-in could not be confirmed. Check your connection and try again.',
      });
    } finally {
      actionLock.current = false;
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || actionLock.current) return;
    const cleaned = resetIdentifier.trim().toLowerCase();
    if (!EMAIL_RE.test(cleaned)) {
      setFeedback({ type: 'error', text: 'Enter a valid email address.' });
      return;
    }
    actionLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await resetPassword(cleaned);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.message || 'Unable to send password reset email.' });
        return;
      }
      setEmail(cleaned);
      setVerifyInfo({ email: cleaned, purpose: 'reset' });
      setResendCooldown(60);
      openAuthModal('verify');
      scrollTop();
    } catch {
      setFeedback({
        type: 'error',
        text: 'Request could not be confirmed. Check your connection and try again.',
      });
    } finally {
      actionLock.current = false;
      setSubmitting(false);
    }
  };

  const handleResendEmail = async () => {
    if (!verifyInfo || submitting || resendCooldown > 0 || actionLock.current) return;
    actionLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res =
        verifyInfo.purpose === 'reset'
          ? await resetPassword(verifyInfo.email)
          : await resendVerificationEmail(verifyInfo.email);
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.message || 'Could not resend email right now.' });
        if ('retryAfterSeconds' in res && typeof res.retryAfterSeconds === 'number' && res.retryAfterSeconds > 0) {
          setResendCooldown(res.retryAfterSeconds);
        }
        return;
      }
      setResendCooldown(60);
      setFeedback({ type: 'success', text: res.message || 'Email sent. Please check your inbox.' });
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not resend email right now. Check your connection and try again.',
      });
    } finally {
      actionLock.current = false;
      setSubmitting(false);
    }
  };

  const handleOnboardingSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || actionLock.current) return;
    const cleanName = onbName.trim();
    const phoneDigits = onbPhone.replace(/\D/g, '').slice(-10);
    const needsCompany = onbRole === UserRole.BROKER || onbRole === UserRole.DEVELOPER;
    const cleanCompany = onbCompany.trim();

    if (cleanName.length < 2) {
      setFeedback({ type: 'error', text: 'Enter your full name to continue.' });
      return;
    }
    if (!INDIAN_PHONE_RE.test(phoneDigits)) {
      setFeedback({ type: 'error', text: 'Enter a valid 10-digit Indian mobile number.' });
      return;
    }
    if (needsCompany && cleanCompany.length < 2) {
      setFeedback({
        type: 'error',
        text: `Enter your ${onbRole === UserRole.DEVELOPER ? 'company or developer' : 'firm or brokerage'} name.`,
      });
      return;
    }

    actionLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await completeOnboarding({
        role: onbRole,
        name: cleanName,
        phone: phoneDigits,
        company: cleanCompany || undefined,
        reraNumber: needsCompany && onbRera.trim() ? onbRera.trim() : undefined,
      });
      if (!res.ok) {
        setFeedback({ type: 'error', text: res.message || 'Could not complete account setup.' });
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not save your profile right now. Check your connection and try again.',
      });
    } finally {
      actionLock.current = false;
      setSubmitting(false);
    }
  };

  const handleConfirmPasswordReset = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || actionLock.current) return;
    if (newPassword.length < 8) {
      setFeedback({ type: 'error', text: 'New password must be at least 8 characters.' });
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setFeedback({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }
    actionLock.current = true;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await confirmPasswordReset(newPassword);
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) {
        setResetCompleted(true);
        setNewPassword('');
        setConfirmNewPassword('');
      }
    } catch {
      setFeedback({
        type: 'error',
        text: 'Could not update your password. Check your connection and try again.',
      });
    } finally {
      actionLock.current = false;
      setSubmitting(false);
    }
  };

  const headingText = legalView === 'terms'
    ? 'Terms of Use'
    : legalView === 'privacy'
      ? 'Privacy Policy'
      : isOnboardingView
        ? 'Set up your profile'
        : isVerifyView
          ? 'Check your email'
          : isTeamView
            ? 'TLC Team Sign In'
            : isResetConfirmView
              ? 'Set a new password'
              : isResetView
                ? 'Reset password'
                : step === 'password'
                  ? authIntent === 'signup'
                    ? 'Create your password'
                    : 'Enter your password'
                  : 'Welcome to TLC';

  const subtitleText = legalView
    ? 'The Leasing Company · theleasingcompany.in'
    : isOnboardingView
      ? 'Choose how you will use TLC and add your contact details.'
      : isVerifyView
        ? null
        : isTeamView
          ? 'Authorized TLC staff and administrators only.'
          : isResetConfirmView
            ? 'Enter a strong new password for your TLC account.'
            : isResetView
              ? 'We will send a verified reset link to your email.'
              : step === 'password'
                ? authIntent === 'signup'
                  ? 'Choose an 8+ character password. We will verify your email next.'
                  : 'Enter your password to sign in.'
                : 'Enter your email to sign in or create an account.';

  const mailApp = verifyInfo ? getMailProviderUrl(verifyInfo.email) : null;
  const needsCompanyField = onbRole === UserRole.BROKER || onbRole === UserRole.DEVELOPER;
  const showsApprovalNotice =
    onbRole === UserRole.OWNER || onbRole === UserRole.BROKER || onbRole === UserRole.DEVELOPER;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className={`fixed inset-0 m-auto w-[calc(100vw-1rem)] ${isOnboardingView ? 'max-w-[480px] sm:p-5 space-y-3' : 'max-w-[420px] sm:p-6 space-y-4'} max-h-[calc(100dvh-1rem)] overflow-y-auto overflow-x-hidden overscroll-contain rounded-2xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] text-[#202629] dark:text-[#F5F5F2] p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] backdrop:bg-black/50 shadow-xl no-print`}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left ||
          event.clientX > bounds.right ||
          event.clientY < bounds.top ||
          event.clientY > bounds.bottom
        ) {
          controllerRef.current?.requestDismiss('backdrop');
        }
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
          <TlcLogo className="w-24 sm:w-32" />
          <p className="text-[11px] font-semibold tracking-wide text-[#C84E1B] dark:text-[#F48A5D]">
            India&apos;s First &amp; Only Commercial Property Portal
          </p>
          <div>
            <h2
              id={titleId}
              className="text-xl sm:text-2xl font-bold tracking-tight text-[#202629] dark:text-[#F5F5F2]"
            >
              {headingText}
            </h2>
            {authModalNotice && (
              <p className="mt-2 rounded-lg border border-[#E96932]/30 bg-[#E96932]/10 px-3 py-1.5 text-xs font-semibold text-[#C84E1B] dark:text-[#F48A5D]">
                {authModalNotice}
              </p>
            )}
            {subtitleText && (
              <p className="mt-0.5 sm:mt-1 text-xs sm:text-sm text-[#5A6368] dark:text-[#9AA3A8]">{subtitleText}</p>
            )}
          </div>
        </div>
        <button
          type="button"
          ref={closeButtonRef}
          onClick={() => controllerRef.current?.requestDismiss('button')}
          aria-label="Close sign in dialog"
          className="min-h-11 min-w-11 shrink-0 grid place-items-center rounded-lg text-[#5A6368] dark:text-[#9AA3A8] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Inline Legal View (Terms / Privacy Policy) */}
      {legalView && (
        <div className="space-y-4 text-sm text-[#444D52] dark:text-[#C4CCD0]">
          {legalView === 'terms' ? (
            <div className="space-y-2.5 leading-relaxed">
              <p>
                By using The Leasing Company (theleasingcompany.in), you agree to provide accurate
                contact and listing details and not attempt unauthorized access to restricted
                accounts or confidential property records.
              </p>
              <p>
                Property Owner, Broker / Channel Partner, and Builder / Developer accounts require
                TLC review before listings can be published publicly.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 leading-relaxed">
              <p>
                We collect your email address, name, mobile number, and optional company details
                solely to verify your account, manage enquiries, and coordinate site visits.
              </p>
              <p>
                Authentication tokens are handled securely via Supabase Auth with HttpOnly refresh
                cookies. We do not sell your personal contact information.
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setLegalView(null)}
            className={SECONDARY_BUTTON_CLASS}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
        </div>
      )}

      {!legalView && (
        <>
          {/* Active Session Summary (when already signed in and onboarded) */}
          {isAuthenticated && !isOnboardingView && !isResetConfirmView && (
            <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                  <UserCheck className="w-4 h-4 text-[#E96932] shrink-0" />
                  <span className="truncate">{activeAccount.name}</span>
                </div>
                <div className="text-xs text-[#5A6368] dark:text-[#9AA3A8] truncate">
                  {activeAccount.role} · {rolePermissionsList(activeAccount.role)[0] || activeAccount.status}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  void signOut();
                  closeAuthModal();
                }}
                className="min-h-11 shrink-0 inline-flex items-center gap-1.5 px-3 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] text-xs font-semibold hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}

          {/* Inline Feedback Alert (sticky on mobile so errors & verification stay visible) */}
          {feedback && (
            <div
              role={feedback.type === 'error' ? 'alert' : 'status'}
              className={`sticky top-0 z-10 shadow-xs rounded-xl px-3.5 py-2.5 sm:py-3 text-xs sm:text-sm font-medium border ${
                feedback.type === 'error'
                  ? 'border-[#FCA5A5] bg-[#FEF2F2] text-[#B91C1C] dark:bg-[#2B1616] dark:border-[#7F1D1D] dark:text-[#FCA5A5]'
                  : 'border-[#86EFAC] bg-[#F0FDF4] text-[#166534] dark:bg-[#132A1B] dark:border-[#166534] dark:text-[#86EFAC]'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* SCREEN 01 — Unified Email Entry */}
          {isPublicEntryView && step === 'email' && (
            <form onSubmit={handleContinueWithEmail} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor={titleId + '-email'}
                  className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1.5"
                >
                  Email address
                </label>
                <input
                  ref={emailInputRef}
                  id={titleId + '-email'}
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  required
                  placeholder="name@company.in"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (feedback) setFeedback(null);
                  }}
                  className={INPUT_CLASS}
                />
              </div>

              <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
                <span>Continue with email</span>
              </button>

              <div className="pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6368] dark:text-[#9AA3A8]">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setLegalView('terms')}
                    className="min-h-11 inline-flex items-center underline hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                  >
                    Terms
                  </button>
                  <button
                    type="button"
                    onClick={() => setLegalView('privacy')}
                    className="min-h-11 inline-flex items-center underline hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                  >
                    Privacy Policy
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => openAuthModal('team')}
                  className="min-h-11 inline-flex items-center gap-1 font-medium hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>TLC Team</span>
                </button>
              </div>
            </form>
          )}

          {/* SCREEN 01b — Password Step (Sign In / Create Account) */}
          {isPublicEntryView && step === 'password' && (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2">
                <span className="text-sm font-medium text-[#202629] dark:text-[#F5F5F2] break-all min-w-0">
                  {email}
                </span>
                <button
                  type="button"
                  onClick={() => goToEmailStep(email)}
                  className="min-h-11 px-2 shrink-0 text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Change
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor={titleId + '-password'}
                    className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2]"
                  >
                    {authIntent === 'signup' ? 'Create password' : 'Password'}
                  </label>
                  {authIntent === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setResetIdentifier(email);
                        openAuthModal('reset');
                      }}
                      className="min-h-11 -my-2 inline-flex items-center text-xs font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    ref={passwordInputRef}
                    id={titleId + '-password'}
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authIntent === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={authIntent === 'signup' ? 8 : undefined}
                    placeholder={
                      authIntent === 'signup' ? 'Minimum 8 characters' : 'Enter your password'
                    }
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (feedback) setFeedback(null);
                    }}
                    className={`${INPUT_CLASS} pr-12`}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-h-11 min-w-11 grid place-items-center rounded-md text-[#5A6368] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                  >
                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
                <span>
                  {submitting
                    ? authIntent === 'signup'
                      ? 'Creating account...'
                      : 'Signing in...'
                    : authIntent === 'signup'
                      ? 'Create account'
                      : 'Sign in'}
                </span>
              </button>

              <div className="pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs">
                {authIntent === 'signin' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setAuthIntent('signup');
                    }}
                    className="min-h-11 inline-flex items-center font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                  >
                    New to TLC? Create account
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setAuthIntent('signin');
                    }}
                    className="min-h-11 inline-flex items-center font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                  >
                    Already have an account? Sign in
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAuthModal('team')}
                  className="min-h-11 inline-flex items-center gap-1 text-[#5A6368] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>TLC Team</span>
                </button>
              </div>
            </form>
          )}

          {/* SCREEN 02 — Email Verification / Reset Confirmation */}
          {isVerifyView && verifyInfo && mailApp && (
            <div className="space-y-3 sm:space-y-4">
              <div className="flex items-center gap-3 rounded-xl bg-[#FFF4EF] dark:bg-[#2B201B] border border-[#F8D0BE] dark:border-[#5C3422] p-3 sm:p-4">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#E96932]/15 text-[#E96932] grid place-items-center shrink-0">
                  <MailCheck className="w-5 h-5 sm:w-6 sm:h-6" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[#5A6368] dark:text-[#B4BDC2]">
                    {verifyInfo.purpose === 'reset'
                      ? 'Password reset link sent to'
                      : 'Verification link sent to'}
                  </p>
                  <p className="text-sm font-bold text-[#202629] dark:text-[#F5F5F2] break-all">
                    {verifyInfo.email}
                  </p>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-[#444D52] dark:text-[#C4CCD0] leading-relaxed">
                {verifyInfo.purpose === 'reset'
                  ? 'Open the link in your email to choose a new password.'
                  : 'Tap the confirmation link in your email to activate your account and complete setup.'}{' '}
                Check your spam or junk folder if you do not see it within a minute.
              </p>

              <div className="space-y-2.5">
                <a
                  href={mailApp.href}
                  target={mailApp.external ? '_blank' : undefined}
                  rel={mailApp.external ? 'noopener noreferrer' : undefined}
                  className={PRIMARY_BUTTON_CLASS}
                >
                  <span>{mailApp.label}</span>
                  {mailApp.external && <ExternalLink className="w-4 h-4" />}
                </a>

                <button
                  type="button"
                  disabled={submitting || resendCooldown > 0}
                  onClick={handleResendEmail}
                  className={SECONDARY_BUTTON_CLASS}
                >
                  <RefreshCw className={`w-4 h-4 ${submitting ? 'animate-spin' : ''}`} />
                  <span>
                    {resendCooldown > 0
                      ? `Resend email (${resendCooldown}s)`
                      : 'Resend email'}
                  </span>
                </button>
              </div>

              <div className="pt-2 border-t border-[#ECE9E3] dark:border-[#252C32] flex flex-wrap items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => goToEmailStep(verifyInfo.email)}
                  className="min-h-11 inline-flex items-center font-semibold text-[#5A6368] dark:text-[#9AA3A8] hover:text-[#202629] dark:hover:text-[#F5F5F2]"
                >
                  Change email address
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthIntent('signin');
                    setStep('password');
                    setVerifyInfo(null);
                    setFeedback(null);
                    openAuthModal('signin');
                    scrollTop();
                  }}
                  className="min-h-11 inline-flex items-center font-semibold text-[#B84514] dark:text-[#F48A5D] hover:underline"
                >
                  Back to sign in
                </button>
              </div>
            </div>
          )}

          {/* SCREEN 03 — New User Onboarding (post email verification) */}
          {isOnboardingView && (
            <form onSubmit={handleOnboardingSubmit} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5" role="group" aria-label="Account role">
                {ONBOARDING_ROLES.map(({ role, label, subtitle, Icon }) => {
                  const selected = onbRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => {
                        setOnbRole(role);
                        if (role !== UserRole.BROKER && role !== UserRole.DEVELOPER) {
                          setOnbRera('');
                        }
                        if (role === UserRole.CLIENT) {
                          setOnbCompany('');
                        }
                        if (feedback) setFeedback(null);
                      }}
                      className={`min-h-14 w-full rounded-xl border px-3 py-2.5 text-left flex items-start gap-2.5 transition-colors ${
                        selected
                          ? 'border-[#E96932] bg-[#FFF4EF] text-[#202629] dark:bg-[#2B201B] dark:text-[#F5F5F2] ring-1 ring-[#E96932]'
                          : 'border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2] hover:bg-[#F8F7F4] dark:hover:bg-[#1D2328]'
                      }`}
                    >
                      <Icon
                        className={`w-5 h-5 shrink-0 mt-0.5 ${
                          selected ? 'text-[#E96932]' : 'text-[#5A6368] dark:text-[#9AA3A8]'
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold leading-snug">{label}</span>
                        <span className="block text-xs text-[#5A6368] dark:text-[#9AA3A8] mt-0.5">
                          {subtitle}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor={titleId + '-onbName'}
                    className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1"
                  >
                    Full name *
                  </label>
                  <input
                    id={titleId + '-onbName'}
                    name="name"
                    type="text"
                    autoComplete="name"
                    required
                    placeholder="Your full name"
                    value={onbName}
                    onChange={(e) => setOnbName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label
                    htmlFor={titleId + '-onbPhone'}
                    className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1"
                  >
                    Mobile number *
                  </label>
                  <input
                    id={titleId + '-onbPhone'}
                    name="phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    required
                    placeholder="10-digit mobile"
                    value={onbPhone}
                    onChange={(e) => setOnbPhone(e.target.value)}
                    className={`${INPUT_CLASS} font-mono-num`}
                  />
                </div>

                {onbRole !== UserRole.CLIENT && (
                  <div>
                    <label
                      htmlFor={titleId + '-onbCompany'}
                      className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1"
                    >
                      {needsCompanyField ? 'Company / Firm name *' : 'Company name (Optional)'}
                    </label>
                    <input
                      id={titleId + '-onbCompany'}
                      name="company"
                      type="text"
                      autoComplete="organization"
                      required={needsCompanyField}
                      placeholder={
                        onbRole === UserRole.DEVELOPER
                          ? 'Developer name'
                          : 'Firm or brokerage name'
                      }
                      value={onbCompany}
                      onChange={(e) => setOnbCompany(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                {needsCompanyField && (
                  <div>
                    <label
                      htmlFor={titleId + '-onbRera'}
                      className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1"
                    >
                      MahaRERA No. (Optional)
                    </label>
                    <input
                      id={titleId + '-onbRera'}
                      name="reraNumber"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. A52100012345"
                      value={onbRera}
                      onChange={(e) => setOnbRera(e.target.value)}
                      className={`${INPUT_CLASS} font-mono-num`}
                    />
                  </div>
                )}
              </div>

              {showsApprovalNotice && (
                <div className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 flex items-start gap-2 text-xs text-[#5A6368] dark:text-[#9AA3A8]">
                  <ShieldCheck className="w-4 h-4 text-[#E96932] shrink-0 mt-0.5" />
                  <span>
                    {onbRole} accounts require TLC verification before publishing. Selecting a role
                    does not grant admin permissions.
                  </span>
                </div>
              )}

              <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Saving profile...' : 'Complete setup'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void signOut();
                  closeAuthModal();
                }}
                className="w-full min-h-11 text-xs font-medium text-[#5A6368] dark:text-[#9AA3A8] hover:underline"
              >
                Use a different account
              </button>
            </form>
          )}

          {/* Reset Password Form */}
          {isResetView && (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor={titleId + '-resetEmail'}
                  className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1.5"
                >
                  Email address
                </label>
                <input
                  id={titleId + '-resetEmail'}
                  name="resetEmail"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  placeholder="name@company.in"
                  value={resetIdentifier}
                  onChange={(e) => setResetIdentifier(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
                <KeyRound className="w-4 h-4" />
                <span>{submitting ? 'Sending link...' : 'Send reset link'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  openAuthModal('signin');
                }}
                className={SECONDARY_BUTTON_CLASS}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to sign in</span>
              </button>
            </form>
          )}

          {/* Password Recovery Callback (/auth/reset-callback) */}
          {isResetConfirmView && (
            <div className="space-y-4 text-sm">
              {resetCompleted ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#86EFAC] bg-[#F0FDF4] dark:bg-[#132A1B] dark:border-[#166534] p-3.5 text-[#166534] dark:text-[#86EFAC]">
                    Your password has been updated. Sign in with your new password to continue.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email');
                      setAuthIntent('signin');
                      openAuthModal('signin');
                    }}
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    Continue to sign in
                  </button>
                </div>
              ) : passwordRecoverySession?.errorDescription ||
                (!passwordRecoverySession?.accessToken && !passwordRecoverySession?.tokenHash) ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1616] dark:border-[#7F1D1D] p-3.5 text-[#B91C1C] dark:text-[#FCA5A5]">
                    {passwordRecoverySession?.errorDescription
                      ? `Password recovery link error: ${passwordRecoverySession.errorDescription}`
                      : 'This password reset link is missing or has expired. Request a new link.'}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      clearPasswordRecoverySession();
                      openAuthModal('reset');
                    }}
                    className={PRIMARY_BUTTON_CLASS}
                  >
                    Request new reset link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPasswordRecoverySession();
                      openAuthModal('signin');
                    }}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    Back to sign in
                  </button>
                </div>
              ) : (
                <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
                  <div>
                    <label
                      htmlFor={titleId + '-newPassword'}
                      className="block text-sm font-medium mb-1"
                    >
                      New password *
                    </label>
                    <div className="relative">
                      <input
                        id={titleId + '-newPassword'}
                        type={showNewPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        maxLength={128}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimum 8 characters"
                        className={`${INPUT_CLASS} pr-12`}
                      />
                      <button
                        type="button"
                        aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showNewPassword}
                        onClick={() => setShowNewPassword((v) => !v)}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 min-h-11 min-w-11 grid place-items-center rounded-md text-[#5A6368] dark:text-[#9AA3A8]"
                      >
                        {showNewPassword ? (
                          <EyeOff className="w-5 h-5" />
                        ) : (
                          <Eye className="w-5 h-5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor={titleId + '-confirmNewPassword'}
                      className="block text-sm font-medium mb-1"
                    >
                      Confirm new password *
                    </label>
                    <input
                      id={titleId + '-confirmNewPassword'}
                      type={showNewPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
                    <KeyRound className="w-4 h-4" />
                    <span>{submitting ? 'Updating password...' : 'Update password'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      clearPasswordRecoverySession();
                      openAuthModal('signin');
                    }}
                    className={SECONDARY_BUTTON_CLASS}
                  >
                    Cancel
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TLC Team & Admin Portal */}
          {isTeamView && (
            <form onSubmit={handleTeamLoginSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor={titleId + '-teamEmail'}
                  className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1"
                >
                  TLC Work Email
                </label>
                <input
                  id={titleId + '-teamEmail'}
                  name="teamEmail"
                  type="email"
                  inputMode="email"
                  autoComplete="username"
                  required
                  placeholder="name@theleasingcompany.in"
                  value={teamEmail}
                  onChange={(e) => setTeamEmail(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>

              <div>
                <label
                  htmlFor={titleId + '-teamPin'}
                  className="block text-sm font-medium text-[#202629] dark:text-[#F5F5F2] mb-1"
                >
                  Team Password
                </label>
                <div className="relative">
                  <input
                    id={titleId + '-teamPin'}
                    name="teamPin"
                    type={showTeamPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    placeholder="Enter staff password"
                    value={teamPin}
                    onChange={(e) => setTeamPin(e.target.value)}
                    className={`${INPUT_CLASS} pr-12`}
                  />
                  <button
                    type="button"
                    aria-label={showTeamPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showTeamPassword}
                    onClick={() => setShowTeamPassword((v) => !v)}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 min-h-11 min-w-11 grid place-items-center rounded-md text-[#5A6368] dark:text-[#9AA3A8]"
                  >
                    {showTeamPassword ? (
                      <EyeOff className="w-5 h-5" />
                    ) : (
                      <Eye className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>

              <button type="submit" disabled={submitting} className={PRIMARY_BUTTON_CLASS}>
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Signing in...' : 'Enter Admin Portal'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setStep('email');
                  openAuthModal('signin');
                }}
                className={SECONDARY_BUTTON_CLASS}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to TLC sign in</span>
              </button>
            </form>
          )}
        </>
      )}
    </dialog>
  );
};
