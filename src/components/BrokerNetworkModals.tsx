import React, { useEffect, useState } from 'react';
import { Check, Copy, Lock, ShieldCheck, X } from 'lucide-react';
import {
  BrokerDirectorySheet,
  BrokerProfile,
  BrokerRequirement,
  BrokerSegment,
  BrokerVerificationEvidenceType,
} from '../types/tlc';
import {
  formatRequirementForWhatsApp,
  normalizeIndianPhone,
  sanitizePublicRequirementBrief,
  SUPPORTED_BROKER_SEGMENTS,
} from '../utils/brokerNetwork';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { redactWhatsAppShareText } from './WhatsAppShareModal';
import { useTlcStore } from '../store/useTlcStore';
import { WhatsAppIcon } from './WhatsAppIcon';

// ---------------------------------------------------------------------------
// 1. Create / Edit Broker Profile Modal (with OTP verification for new brokers)
// ---------------------------------------------------------------------------
interface BrokerProfileFormModalProps {
  open: boolean;
  editing: BrokerProfile | null;
  isAdmin: boolean;
  onClose: () => void;
}

export const BrokerProfileFormModal: React.FC<BrokerProfileFormModalProps> = ({
  open,
  editing,
  isAdmin,
  onClose,
}) => {
  const { activeAccount, createBrokerProfile, updateBrokerProfile, notify } = useTlcStore();

  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [email, setEmail] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [segments, setSegments] = useState<BrokerSegment[]>(['Commercial']);
  const [directorySheet, setDirectorySheet] = useState<BrokerDirectorySheet>('Commercial Brokers');
  const [locationsText, setLocationsText] = useState('');
  const [specializationsText, setSpecializationsText] = useState('');
  const [projectsText, setProjectsText] = useState('');
  const [bio, setBio] = useState('');
  const [contactSharingEnabled, setContactSharingEnabled] = useState(false);

  // OTP verification state for self-created broker profile
  const [otpIssued, setOtpIssued] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setOtpIssued(null);
    setOtpInput('');
    setOtpVerified(Boolean(editing || isAdmin));

    if (editing) {
      setName(editing.name);
      setCompany(editing.company);
      setPhone(editing.phone || '');
      setWhatsappPhone(editing.whatsappPhone || editing.phone || '');
      setEmail(editing.email || '');
      setReraNumber(editing.reraNumber || '');
      setSegments(editing.segments.length ? editing.segments : ['Commercial']);
      setDirectorySheet(editing.directorySheet);
      setLocationsText(editing.workingLocations.join(', '));
      setSpecializationsText(editing.specializations.join(', '));
      setProjectsText(editing.associatedProjects.join(', '));
      setBio(editing.bio || '');
      setContactSharingEnabled(editing.contactSharingEnabled);
    } else {
      setName(isAdmin ? '' : activeAccount.name);
      setCompany(isAdmin ? '' : activeAccount.company || '');
      setPhone(isAdmin ? '' : activeAccount.phone || '');
      setWhatsappPhone(isAdmin ? '' : activeAccount.phone || '');
      setEmail(isAdmin ? '' : activeAccount.email || '');
      setReraNumber(isAdmin ? '' : activeAccount.reraNumber || '');
      setSegments(['Commercial']);
      setDirectorySheet('Commercial Brokers');
      setLocationsText('');
      setSpecializationsText('');
      setProjectsText('');
      setBio('');
      setContactSharingEnabled(false);
    }
  }, [open, editing, isAdmin, activeAccount]);

  if (!open) return null;

  const toggleSegment = (seg: BrokerSegment) => {
    setSegments((prev) =>
      prev.includes(seg) ? (prev.length > 1 ? prev.filter((s) => s !== seg) : prev) : [...prev, seg]
    );
  };

  const handleSendVerificationOtp = async () => {
    const digits = normalizeIndianPhone(phone);
    if (digits.length !== 10) {
      setError('Enter a valid 10-digit Indian mobile number to receive a verification code.');
      return;
    }
    const { tlcApi } = await import('../lib/apiClient');
    const res = await tlcApi.sendPhoneOtp(digits);
    if (!res.ok) {
      setError(res.message || 'Unable to send SMS OTP via server.');
      return;
    }
    setOtpIssued('sent');
    setOtpInput('');
    setOtpVerified(false);
    setError('');
    notify(`Verification OTP sent via SMS to +91 ${digits}`, 'info');
  };

  const handleVerifyOtp = async () => {
    const digits = normalizeIndianPhone(phone);
    if (!otpIssued || !/^\d{6}$/.test(otpInput.trim())) {
      setError('Enter the 6-digit SMS verification code sent to your mobile.');
      return;
    }
    const { tlcApi } = await import('../lib/apiClient');
    const res = await tlcApi.verifyPhoneOtp(digits, otpInput.trim());
    if (!res.ok) {
      setError(res.message || 'Invalid or expired 6-digit verification code.');
      return;
    }
    setOtpVerified(true);
    setError('');
    notify('Mobile number verified for profile submission', 'success');
  };

  const parseList = (raw: string) =>
    Array.from(
      new Set(
        raw
          .split(/[,;/\n]+/g)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!name.trim()) {
      setError('Broker full name is required.');
      return;
    }
    if (!editing && !isAdmin && !otpVerified) {
      setError('Complete mobile OTP verification before submitting your broker profile.');
      return;
    }

    const workingLocations = parseList(locationsText);
    const specializations = parseList(specializationsText);
    const associatedProjects = parseList(projectsText);

    if (editing) {
      const res = await updateBrokerProfile(editing.id, {
        name: name.trim(),
        company: company.trim(),
        phone: normalizeIndianPhone(phone) || undefined,
        whatsappPhone: normalizeIndianPhone(whatsappPhone || phone) || undefined,
        email: email.trim() || undefined,
        reraNumber: reraNumber.trim() || undefined,
        segments,
        directorySheet,
        workingLocations,
        specializations,
        associatedProjects,
        bio: bio.trim() || undefined,
        contactSharingEnabled,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onClose();
      return;
    }

    const res = await createBrokerProfile({
      name: name.trim(),
      company: company.trim(),
      phone: normalizeIndianPhone(phone) || undefined,
      whatsappPhone: normalizeIndianPhone(whatsappPhone || phone) || undefined,
      email: email.trim() || undefined,
      reraNumber: reraNumber.trim() || undefined,
      segments,
      directorySheet,
      workingLocations,
      specializations,
      associatedProjects,
      bio: bio.trim() || undefined,
      contactSharingEnabled,
    });
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <h3 className="text-base font-bold text-[#202629] dark:text-[#F5F5F2]">
              {editing
                ? `Update Broker Profile · ${editing.name}`
                : isAdmin
                  ? 'Add Verified Broker Profile'
                  : 'Create Your TLC CONNECT Broker Profile'}
            </h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
              {isAdmin
                ? 'Admin-created profiles are immediately verified in the broker directory.'
                : 'New broker profiles require mobile verification and TLC Admin approval before displaying as Verified.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close broker profile modal"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Broker Full Name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rajesh Deshmukh"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Company / Advisory Firm</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Pune Prime Realty Advisory"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium mb-1">Mobile Number (10 digits)</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="98XXXXXXXX"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">WhatsApp Number</label>
              <input
                type="tel"
                value={whatsappPhone}
                onChange={(e) => setWhatsappPhone(e.target.value)}
                placeholder="Same as mobile"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">MahaRERA Number (Optional)</label>
              <input
                type="text"
                value={reraNumber}
                onChange={(e) => setReraNumber(e.target.value)}
                placeholder="A52100XXXXXX"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          {/* Mobile OTP Verification Step for Self-Registration */}
          {!editing && !isAdmin && (
            <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-[#202629] dark:text-[#F5F5F2]">
                  <ShieldCheck className={`w-4 h-4 ${otpVerified ? 'text-[#16A34A]' : 'text-[#E96932]'}`} />
                  <span>
                    {otpVerified
                      ? 'Mobile Number Verified'
                      : 'Step 1: Verify Mobile Number via 6-Digit Code'}
                  </span>
                </div>
                {!otpVerified && (
                  <button
                    type="button"
                    onClick={handleSendVerificationOtp}
                    className="px-3 py-1.5 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold whitespace-nowrap"
                  >
                    {otpIssued ? 'Resend Code' : 'Send Verification Code'}
                  </button>
                )}
              </div>
              {otpIssued && !otpVerified && (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={otpInput}
                    onChange={(e) => setOtpInput(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="w-40 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 py-1.5 font-mono-num"
                  />
                  <button
                    type="button"
                    onClick={handleVerifyOtp}
                    className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold"
                  >
                    Verify Code
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Segments & Directory Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1.5">Active Brokerage Segments *</label>
              <div className="flex flex-wrap gap-1.5">
                {SUPPORTED_BROKER_SEGMENTS.map((seg) => {
                  const active = segments.includes(seg);
                  return (
                    <button
                      key={seg}
                      type="button"
                      onClick={() => toggleSegment(seg)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                          : 'border-[#DCD8D0] dark:border-[#2F373D] text-[#525A5F] dark:text-[#9AA3A8]'
                      }`}
                    >
                      {seg}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1.5">Primary Master Sheet Directory</label>
              <select
                value={directorySheet}
                onChange={(e) => setDirectorySheet(e.target.value as BrokerDirectorySheet)}
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              >
                <option value="Commercial Brokers">Commercial Brokers Directory</option>
                <option value="Residential Brokers">Residential Brokers Directory</option>
                <option value="Land & Multi-Segment">Land &amp; Multi-Segment Directory</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Working Locations (comma-separated)</label>
              <input
                type="text"
                value={locationsText}
                onChange={(e) => setLocationsText(e.target.value)}
                placeholder="e.g. Kharadi, Viman Nagar, Baner, Koregaon Park"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Property Specializations (comma-separated)</label>
              <input
                type="text"
                value={specializationsText}
                onChange={(e) => setSpecializationsText(e.target.value)}
                placeholder="e.g. Office Leasing, Pre-Leased Retail, 3-4 BHK Luxury"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Associated Projects (comma-separated)</label>
              <input
                type="text"
                value={projectsText}
                onChange={(e) => setProjectsText(e.target.value)}
                placeholder="e.g. World Trade Centre, Gera Imperium Alpha, Panchshil Towers"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Business Email (Optional)</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@firm.in"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1">Professional Summary (Public to Registered Brokers)</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Core focus areas, mandate strengths, or co-brokerage preferences (never include confidential owner or client phone numbers)."
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>

          {/* Explicit Contact-Sharing Permission Toggle */}
          <label className="flex items-start gap-2.5 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={contactSharingEnabled}
              onChange={(e) => setContactSharingEnabled(e.target.checked)}
              className="mt-0.5 rounded border-[#DCD8D0]"
            />
            <div>
              <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
                Enable Broker-to-Broker Calling &amp; WhatsApp Permission
              </div>
              <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] mt-0.5">
                When enabled on a Verified profile, other registered brokers on TLC CONNECT can call or WhatsApp your business number directly. When unchecked, your number stays hidden and introductions route through TLC Desk.
              </div>
            </div>
          </label>

          {error && (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1618] dark:border-[#991B1B] px-3 py-2 text-[#B91C1C] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              {editing
                ? 'Save Profile Updates'
                : isAdmin
                  ? 'Add & Verify Broker'
                  : 'Submit for TLC Verification'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Claim Existing Master Sheet Broker Profile Modal (Secure 2-Step Verification)
// ---------------------------------------------------------------------------
interface ClaimBrokerProfileModalProps {
  profile: BrokerProfile | null;
  onClose: () => void;
}

export const ClaimBrokerProfileModal: React.FC<ClaimBrokerProfileModalProps> = ({
  profile,
  onClose,
}) => {
  const { activeAccount, submitBrokerClaimRequest, notify } = useTlcStore();

  const [phone, setPhone] = useState('');
  const [company, setCompany] = useState('');
  const [reraNumber, setReraNumber] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [evidenceType, setEvidenceType] = useState<BrokerVerificationEvidenceType>('MahaRERA Certificate');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [documentName, setDocumentName] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [note, setNote] = useState('');
  const [otpIssued, setOtpIssued] = useState<string | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpVerified, setOtpVerified] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!profile) return;
    const acctPhone = normalizeIndianPhone(activeAccount.phone || '');
    const defaultRera = activeAccount.reraNumber || profile.reraNumber || '';
    setPhone(acctPhone || activeAccount.phone || '');
    setCompany(activeAccount.company || profile.company || '');
    setReraNumber(defaultRera);
    setGstNumber(profile.gstNumber || '');
    setEvidenceType(defaultRera ? 'MahaRERA Certificate' : 'Visiting Card');
    setEvidenceReference(defaultRera);
    setDocumentName('');
    setDocumentUrl('');
    setNote('');
    setOtpIssued(null);
    setOtpInput('');
    setOtpVerified(Boolean(acctPhone));
    setError('');
  }, [profile, activeAccount]);

  if (!profile) return null;

  const accountVerifiedPhone = normalizeIndianPhone(activeAccount.phone || '');
  const matchesAccountPhone =
    Boolean(accountVerifiedPhone) && normalizeIndianPhone(phone) === accountVerifiedPhone;

  const handleEvidenceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_000_000) {
      setError('Verification document must be 1 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDocumentUrl(reader.result);
        setDocumentName(file.name);
        setError('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendOtp = async () => {
    const digits = normalizeIndianPhone(phone);
    if (digits.length !== 10) {
      setError('Enter your valid 10-digit registered mobile number.');
      return;
    }
    const { tlcApi } = await import('../lib/apiClient');
    const res = await tlcApi.sendPhoneOtp(digits);
    if (!res.ok) {
      setError(res.message || 'Unable to send SMS OTP via server.');
      return;
    }
    setOtpIssued('sent');
    setOtpInput('');
    setOtpVerified(false);
    setError('');
    notify(`Claim verification OTP sent via SMS to +91 ${digits}`, 'info');
  };

  const handleVerifyOtp = async () => {
    const digits = normalizeIndianPhone(phone);
    if (otpIssued || !/^\d{6}$/.test(otpInput.trim())) {
      if (!otpIssued || !/^\d{6}$/.test(otpInput.trim())) {
        setError('Enter the 6-digit SMS verification code sent to your mobile.');
        return;
      }
    }
    const { tlcApi } = await import('../lib/apiClient');
    const res = await tlcApi.verifyPhoneOtp(digits, otpInput.trim());
    if (!res.ok) {
      setError(res.message || 'Incorrect or expired 6-digit verification code.');
      return;
    }
    setOtpVerified(true);
    setError('');
    notify('Mobile verified — ready to submit profile claim for TLC Admin review', 'success');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const digits = normalizeIndianPhone(phone);
    if (digits.length !== 10) {
      setError('Valid 10-digit mobile number is required.');
      return;
    }
    if (!otpVerified && !matchesAccountPhone) {
      setError('Please complete mobile OTP verification before submitting your claim.');
      return;
    }
    const cleanRef = evidenceReference.trim() || reraNumber.trim() || gstNumber.trim();
    if (cleanRef.length < 2) {
      setError('Provide professional verification evidence reference (RERA, GST, visiting card, or empanelment ID).');
      return;
    }
    const res = await submitBrokerClaimRequest(profile.id, {
      requesterName: activeAccount.name,
      requesterPhone: digits,
      requesterEmail: activeAccount.email,
      company: company.trim() || undefined,
      reraNumber: reraNumber.trim() || undefined,
      gstNumber: gstNumber.trim().toUpperCase() || undefined,
      note: note.trim() || undefined,
      verificationEvidence: {
        evidenceType,
        evidenceReference: cleanRef,
        ...(gstNumber.trim() ? { gstNumber: gstNumber.trim().toUpperCase() } : {}),
        ...(documentName.trim() ? { documentName: documentName.trim() } : {}),
        ...(documentUrl.trim() ? { documentUrl: documentUrl.trim() } : {}),
        submittedAt: new Date().toISOString(),
      },
      otpVerified: Boolean(otpVerified || matchesAccountPhone),
    });
    if (!res.ok) {
      setError(res.message);
      return;
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <div className="text-xs font-semibold text-[#B84514] dark:text-[#F48A5D]">
              Secure Profile Ownership Verification
            </div>
            <h3 className="text-base font-bold mt-0.5">Claim Profile · {profile.name}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close claim dialog"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-lg border border-[#ECE9E3] dark:border-[#252C32] bg-[#F8F7F4] dark:bg-[#121619] p-3 text-xs space-y-1">
          <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
            {profile.name}
            {profile.company ? ` · ${profile.company}` : ''}
          </div>
          <div className="text-[#646D72] dark:text-[#9AA3A8]">
            {profile.directorySheet} · Locations: {profile.workingLocations.join(', ') || 'Pune'}
          </div>
          {profile.associatedProjects.length > 0 && (
            <div className="text-[#646D72] dark:text-[#9AA3A8]">
              Associated Projects: {profile.associatedProjects.join(', ')}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Your Registered Mobile *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setOtpVerified(false);
                }}
                placeholder="10-digit mobile"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Company / Firm Name</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Your advisory firm"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">MahaRERA Registration Number</label>
              <input
                type="text"
                value={reraNumber}
                onChange={(e) => setReraNumber(e.target.value)}
                placeholder="e.g. A52100028491"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">GSTIN (Optional)</label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                placeholder="e.g. 27AABCU9603R1ZM"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num uppercase"
              />
            </div>
          </div>

          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2.5">
            <div className="font-semibold text-[#202629] dark:text-[#F5F5F2]">
              Professional Verification Evidence (Rule 11) *
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium mb-1">Evidence Type</label>
                <select
                  value={evidenceType}
                  onChange={(e) => setEvidenceType(e.target.value as BrokerVerificationEvidenceType)}
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-2"
                >
                  <option value="MahaRERA Certificate">MahaRERA Certificate</option>
                  <option value="Visiting Card">Visiting Card</option>
                  <option value="GST Registration">GST Registration</option>
                  <option value="Developer Empanelment">Developer Empanelment</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Document / Registration Reference *</label>
                <input
                  type="text"
                  required
                  value={evidenceReference}
                  onChange={(e) => setEvidenceReference(e.target.value)}
                  placeholder="RERA ID, GSTIN, visiting card or CP code"
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 py-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
              <div>
                <label className="block font-medium mb-1">Attach File (PNG/JPG/PDF, max 1 MB)</label>
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.webp,.pdf"
                  onChange={handleEvidenceFile}
                  className="w-full text-[11px] text-[#646D72] dark:text-[#9AA3A8]"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Or Secure Document URL (https://)</label>
                <input
                  type="url"
                  value={documentUrl.startsWith('data:') ? '' : documentUrl}
                  onChange={(e) => {
                    setDocumentUrl(e.target.value);
                    setDocumentName(e.target.value ? 'External Document Link' : '');
                  }}
                  placeholder="https://..."
                  className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-3 py-2"
                />
              </div>
            </div>
            {documentName && (
              <div className="text-[11px] text-[#15803D] dark:text-[#4ADE80]">
                Attached: {documentName}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold flex items-center gap-1.5">
                <Lock className={`w-3.5 h-3.5 ${otpVerified || matchesAccountPhone ? 'text-[#16A34A]' : 'text-[#E96932]'}`} />
                {otpVerified || matchesAccountPhone
                  ? 'Authenticated Account Mobile Matched'
                  : 'Mobile OTP Verification Required'}
              </span>
              {!otpVerified && !matchesAccountPhone && (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  className="px-3 py-1 rounded-lg bg-[#202629] dark:bg-[#F5F5F2] text-white dark:text-[#121619] font-semibold"
                >
                  {otpIssued ? 'Resend OTP' : 'Send OTP'}
                </button>
              )}
            </div>
            {otpIssued && !otpVerified && (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="6-digit OTP"
                  className="w-36 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] px-2.5 py-1.5 font-mono-num"
                />
                <button
                  type="button"
                  onClick={handleVerifyOtp}
                  className="px-3 py-1.5 rounded-lg bg-[#16A34A] text-white font-semibold"
                >
                  Verify OTP
                </button>
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium mb-1">Verification Note for TLC Admin (Optional)</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Mention past TLC projects/deals or visiting card details for fast verification..."
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1618] dark:border-[#991B1B] px-3 py-2 text-[#B91C1C] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              Submit Claim for Admin Review
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 3. Post Active Client Requirement Modal (Client Identity Protected)
// ---------------------------------------------------------------------------
interface PostRequirementModalProps {
  open: boolean;
  onClose: () => void;
}

export const PostRequirementModal: React.FC<PostRequirementModalProps> = ({ open, onClose }) => {
  const { addBrokerRequirement } = useTlcStore();

  const [title, setTitle] = useState('');
  const [segment, setSegment] = useState<BrokerSegment>('Commercial');
  const [transactionType, setTransactionType] = useState<'Lease' | 'Sale' | 'Pre-Leased'>('Lease');
  const [propertyType, setPropertyType] = useState('Office');
  const [locationsText, setLocationsText] = useState('');
  const [projectsText, setProjectsText] = useState('');
  const [minArea, setMinArea] = useState('');
  const [maxArea, setMaxArea] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [furnishingPreference, setFurnishingPreference] = useState('Furnished / Warm Shell');
  const [possessionTimeline, setPossessionTimeline] = useState('Immediate – 30 Days');
  const [publicBrief, setPublicBrief] = useState('');
  const [contactSharingAllowed, setContactSharingAllowed] = useState(true);
  const [error, setError] = useState('');

  if (!open) return null;

  const parseList = (raw: string) =>
    Array.from(
      new Set(
        raw
          .split(/[,;/\n]+/g)
          .map((s) => s.trim())
          .filter(Boolean)
      )
    );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!title.trim()) {
      setError('Requirement headline is required.');
      return;
    }
    const locations = parseList(locationsText);
    if (locations.length === 0) {
      setError('Enter at least one target Pune location.');
      return;
    }

    const res = await addBrokerRequirement({
      title: title.trim(),
      segment,
      transactionType,
      propertyType: propertyType.trim() || 'Office',
      locations,
      preferredProjects: parseList(projectsText),
      minAreaSqFt: Number(minArea) > 0 ? Number(minArea) : null,
      maxAreaSqFt: Number(maxArea) > 0 ? Number(maxArea) : null,
      budgetMin: Number(budgetMin) > 0 ? Number(budgetMin) : null,
      budgetMax: Number(budgetMax) > 0 ? Number(budgetMax) : null,
      furnishingPreference: furnishingPreference.trim() || undefined,
      possessionTimeline: possessionTimeline.trim() || undefined,
      publicBrief: sanitizePublicRequirementBrief(publicBrief),
      contactSharingAllowed,
    });

    if (!res.ok) {
      setError(res.message);
      return;
    }

    setTitle('');
    setLocationsText('');
    setProjectsText('');
    setMinArea('');
    setMaxArea('');
    setBudgetMin('');
    setBudgetMax('');
    setPublicBrief('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <h3 className="text-base font-bold">Post Active Client Requirement</h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
              Client identity stays protected — phone numbers and emails are stripped automatically
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close requirement modal"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-medium mb-1">Requirement Headline *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. 2,500 sq.ft Furnished IT Office in Kharadi / WTC"
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>

          <div className="space-y-3">
            <div>
              <label className="block font-medium mb-1">Transaction *</label>
              <div role="group" aria-label="Requirement transaction type" className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['Lease', 'Lease / Rent'],
                    ['Sale', 'Buy / Outright'],
                    ['Pre-Leased', 'Pre-Leased Investment'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={transactionType === val}
                    onClick={() => setTransactionType(val)}
                    className={`min-h-10 px-3 rounded-lg border text-xs font-semibold ${
                      transactionType === val
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block font-medium mb-1">Commercial Asset Type *</label>
              <div role="group" aria-label="Requirement property type" className="flex flex-wrap gap-1.5 mb-2">
                {['Office', 'Retail', 'Showroom', 'Warehouse', 'Industrial', 'Commercial Land', 'Coworking'].map((pt) => (
                  <button
                    key={pt}
                    type="button"
                    aria-pressed={propertyType === pt}
                    onClick={() => setPropertyType(pt)}
                    className={`min-h-9 px-2.5 rounded-md border text-[11px] font-semibold ${
                      propertyType === pt
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619]'
                    }`}
                  >
                    {pt}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
                placeholder="Or enter specific commercial category"
                className="w-full min-h-10 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-1.5"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Target Locations * (comma-separated)</label>
              <input
                type="text"
                required
                value={locationsText}
                onChange={(e) => setLocationsText(e.target.value)}
                placeholder="e.g. Kharadi, Viman Nagar, Kalyani Nagar"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Preferred Projects (Optional)</label>
              <input
                type="text"
                value={projectsText}
                onChange={(e) => setProjectsText(e.target.value)}
                placeholder="e.g. World Trade Centre, Gera Imperium Alpha"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium mb-1">Min Carpet (sq.ft)</label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={minArea}
                onChange={(e) => setMinArea(e.target.value)}
                placeholder="1000"
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Max Carpet (sq.ft)</label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={maxArea}
                onChange={(e) => setMaxArea(e.target.value)}
                placeholder="3000"
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                Min Budget ({transactionType === 'Lease' ? '₹/mo' : '₹'})
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={budgetMin}
                onChange={(e) => setBudgetMin(e.target.value)}
                placeholder={transactionType === 'Lease' ? '100000' : '15000000'}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">
                Max Budget ({transactionType === 'Lease' ? '₹/mo' : '₹'})
              </label>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={budgetMax}
                onChange={(e) => setBudgetMax(e.target.value)}
                placeholder={transactionType === 'Lease' ? '250000' : '30000000'}
                className="w-full min-h-11 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium mb-1">Furnishing / Condition</label>
              <input
                type="text"
                value={furnishingPreference}
                onChange={(e) => setFurnishingPreference(e.target.value)}
                placeholder="Furnished / Warm Shell / Bare Shell"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium mb-1">Possession Timeline</label>
              <input
                type="text"
                value={possessionTimeline}
                onChange={(e) => setPossessionTimeline(e.target.value)}
                placeholder="Immediate / Within 60 days"
                className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium mb-1">
              Requirement Specifications (Do NOT enter client name or mobile)
            </label>
            <textarea
              rows={3}
              value={publicBrief}
              onChange={(e) => setPublicBrief(e.target.value)}
              placeholder="e.g. 25 workstations, 2 cabins, 1 conference room, 4 covered car parks, metro connectivity preferred..."
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>

          <label className="flex items-start gap-2 rounded-lg border border-[#E6E3DD] dark:border-[#272E34] bg-[#F8F7F4] dark:bg-[#121619] p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={contactSharingAllowed}
              onChange={(e) => setContactSharingAllowed(e.target.checked)}
              className="mt-0.5 rounded border-[#DCD8D0]"
            />
            <span>
              <strong>Allow verified brokers to call/WhatsApp me directly</strong> on this requirement
              (otherwise responses route confidentially through TLC Desk).
            </span>
          </label>

          {error && (
            <div className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2B1618] dark:border-[#991B1B] px-3 py-2 text-[#B91C1C] dark:text-[#FCA5A5]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#ECE9E3] dark:border-[#252C32]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] font-semibold"
            >
              Publish Active Requirement
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 4. WhatsApp Share Modal for Active Requirement (with TLC Website Link)
// ---------------------------------------------------------------------------
interface ShareRequirementWhatsAppModalProps {
  requirement: BrokerRequirement | null;
  onClose: () => void;
}

export const ShareRequirementWhatsAppModal: React.FC<ShareRequirementWhatsAppModalProps> = ({
  requirement,
  onClose,
}) => {
  const { activeAccount, isAuthenticated, notify } = useTlcStore();
  const [text, setText] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!requirement) return;
    const sender = isAuthenticated
      ? {
          accountId: activeAccount.id,
          name: activeAccount.name,
          phone: activeAccount.phone,
          company: activeAccount.company,
          reraNumber: activeAccount.reraNumber,
          role: activeAccount.role,
        }
      : undefined;
    setText(redactWhatsAppShareText(formatRequirementForWhatsApp(requirement, sender), [activeAccount.phone || '']));
    setRecipientPhone('');
    setCopied(false);
  }, [requirement, isAuthenticated, activeAccount]);

  if (!requirement) return null;

  const safeReqText = redactWhatsAppShareText(text, [activeAccount.phone || '']);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(safeReqText);
      setCopied(true);
      notify('Requirement WhatsApp share message copied', 'success');
    } catch {
      notify('Unable to copy automatically — please select and copy text.', 'warning');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#ECE9E3] dark:border-[#252C32]">
          <div>
            <h3 className="text-base font-bold">Share Requirement on WhatsApp</h3>
            <p className="text-xs text-[#646D72] dark:text-[#9AA3A8] flex items-center gap-1 mt-0.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
              Includes TLC website link · Client identity protected
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share dialog"
            className="p-1.5 rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="text-xs">
          <label className="block font-medium mb-1">Target Broker WhatsApp Number (Optional)</label>
          <input
            type="tel"
            value={recipientPhone}
            onChange={(e) => setRecipientPhone(e.target.value)}
            placeholder="Leave blank to choose contact in WhatsApp"
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
          />
        </div>

        <div className="text-xs">
          <label className="block font-medium mb-1">WhatsApp Message Preview</label>
          <textarea
            rows={10}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] p-3 font-mono text-[11px] leading-relaxed"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] text-xs font-medium hover:bg-[#F4F2EE] dark:hover:bg-[#20272C]"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#16A34A]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Message'}</span>
          </button>
          <a
            href={buildWhatsAppUrl(text, recipientPhone)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#25D366] hover:bg-[#1FB855] text-white text-xs font-semibold"
          >
            <WhatsAppIcon className="w-4 h-4" />
            <span>Share on WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  );
};
