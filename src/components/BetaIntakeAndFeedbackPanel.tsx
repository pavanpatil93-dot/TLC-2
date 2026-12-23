import React, { useEffect, useState } from 'react';
import { tlcApi } from '../lib/apiClient';
import { UserRole } from '../types/tlc';
import { buildWhatsAppUrl } from '../utils/whatsapp';

interface BetaIntakeAndFeedbackPanelProps {
  activeRole: UserRole;
  activeStatus: string;
  onPostProperty: () => void;
  onImportWhatsApp: () => void;
  showQuickActions?: boolean;
}

export const BetaIntakeAndFeedbackPanel: React.FC<BetaIntakeAndFeedbackPanelProps> = ({
  activeRole,
  activeStatus,
  onPostProperty,
  onImportWhatsApp,
  showQuickActions = true,
}) => {
  const isAdmin =
    (activeRole === UserRole.SUPER_ADMIN ||
      activeRole === UserRole.ADMIN ||
      activeRole === UserRole.COMMERCIAL_MANAGER) &&
    activeStatus === 'Active';

  // Intake submission state
  const [intakeType, setIntakeType] = useState<'Commercial Project' | 'Commercial Property' | 'Land'>('Commercial Project');
  const [intakeTitle, setIntakeTitle] = useState('');
  const [intakeLocality, setIntakeLocality] = useState('Kharadi');
  const [intakeDeveloper, setIntakeDeveloper] = useState('');
  const [intakeStockStatus, setIntakeStockStatus] = useState<'Active' | 'Sold Out'>('Active');
  const [intakeLandArea, setIntakeLandArea] = useState('');
  const [intakeLandUnit, setIntakeLandUnit] = useState<'Sq.Ft' | 'Sq.M' | 'Acres' | 'Guntha'>('Acres');
  const [intakePriceOrPor, setIntakePriceOrPor] = useState('POR');
  const [intakeNotes, setIntakeNotes] = useState('');
  const [intakeBusy, setIntakeBusy] = useState(false);
  const [intakeMsg, setIntakeMsg] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<Array<Record<string, unknown>>>([]);

  // Shareable invitation state
  const [inviteLabel, setInviteLabel] = useState('');
  const [inviteScope, setInviteScope] = useState<'All' | 'Commercial Project' | 'Commercial Property' | 'Land'>('All');
  const [latestInviteUrl, setLatestInviteUrl] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<Array<Record<string, unknown>>>([]);

  // Beta feedback state
  const [fbCategory, setFbCategory] = useState<'Bug' | 'UX / Mobile' | 'Data / Attribution' | 'Intake Flow' | 'Feature Request'>('Bug');
  const [fbScreen, setFbScreen] = useState('Broker Dashboard');
  const [fbDescription, setFbDescription] = useState('');
  const [fbContact, setFbContact] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const [fbMsg, setFbMsg] = useState<string | null>(null);
  const [feedbackList, setFeedbackList] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    let cancelled = false;
    tlcApi
      .listSourcingIntake()
      .then((res) => {
        if (!cancelled && res.ok && Array.isArray(res.data?.items)) setSubmissions(res.data.items);
      })
      .catch(() => {});
    tlcApi
      .listIntakeInvitations()
      .then((res) => {
        if (!cancelled && res.ok && Array.isArray(res.data?.items)) setInvitations(res.data.items);
      })
      .catch(() => {});
    tlcApi
      .listBetaFeedback()
      .then((res) => {
        if (!cancelled && res.ok && Array.isArray(res.data?.items)) setFeedbackList(res.data.items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-5">
      {/* P0.1 Broker Beta Quick Actions */}
      {showQuickActions && (
      <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-[#202629]">Broker Beta Intake &amp; Quick Actions</h3>
            <p className="text-xs text-[#646D72]">
              Post verified commercial inventory, import grouped WhatsApp messages, or generate revocable sourcing intake links.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onPostProperty}
              className="min-h-10 rounded-lg bg-[#E8622A] px-3.5 text-xs font-semibold text-white hover:bg-[#D45520]"
            >
              Post Property
            </button>
            <button
              type="button"
              onClick={onImportWhatsApp}
              className="min-h-10 rounded-lg border border-[#DCD8D0] px-3.5 text-xs font-semibold text-[#202629] hover:bg-[#F8F7F4]"
            >
              Import WhatsApp
            </button>
          </div>
        </div>
      </section>
      )}

      {/* P0.3 Shareable Builder / Sourcing Manager Intake */}
      <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-[#202629]">Builder &amp; Sourcing Manager Intake (Project / Property / Land)</h3>
          <p className="text-xs text-[#646D72]">
            All submissions enter a private staging queue with a reference code and audit timeline. Unverified records are never published publicly.
          </p>
        </div>

        {/* Invitation Generator */}
        <div className="rounded-lg border border-[#ECE9E3] bg-[#FBF9F5] p-3 space-y-2">
          <div className="text-xs font-semibold text-[#202629]">Create Revocable Shareable Intake Link</div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <select
              value={inviteScope}
              onChange={(e) => setInviteScope(e.target.value as typeof inviteScope)}
              className="min-h-9 rounded-lg border border-[#DCD8D0] bg-white px-2 text-xs"
            >
              <option value="All">All Intake Types</option>
              <option value="Commercial Project">Commercial Project Only</option>
              <option value="Commercial Property">Commercial Property Only</option>
              <option value="Land">Land Only</option>
            </select>
            <input
              type="text"
              placeholder="Recipient / Builder label (optional)"
              value={inviteLabel}
              onChange={(e) => setInviteLabel(e.target.value)}
              className="min-h-9 rounded-lg border border-[#DCD8D0] bg-white px-2 text-xs"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await tlcApi.createIntakeInvitation({
                  intakeScope: inviteScope,
                  label: inviteLabel.trim() || undefined,
                  expiresInHours: 72,
                });
                if (res.ok && res.data?.inviteToken) {
                  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.theleasingcompany.in';
                  const url = `${origin}/?intake=${encodeURIComponent(res.data.inviteToken)}&scope=${encodeURIComponent(inviteScope)}`;
                  setLatestInviteUrl(url);
                  setInvitations((prev) => [res.data!.invitation, ...prev]);
                }
              }}
              className="min-h-9 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520]"
            >
              Generate 72h Link
            </button>
            {latestInviteUrl && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigator.clipboard?.writeText(latestInviteUrl)}
                  className="min-h-9 rounded-lg border border-[#DCD8D0] bg-white px-2.5 text-xs font-semibold text-[#202629]"
                >
                  Copy Link
                </button>
                <a
                  href={buildWhatsAppUrl(`Please submit your commercial ${inviteScope} details securely via TLC: ${latestInviteUrl}`)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-9 inline-flex items-center rounded-lg border border-[#DCD8D0] bg-white px-2.5 text-xs font-semibold text-[#B84514]"
                >
                  WhatsApp
                </a>
              </div>
            )}
          </div>
          {invitations.length > 0 && (
            <div className="text-[11px] text-[#646D72] space-y-1 pt-1">
              {invitations.slice(0, 3).map((inv) => (
                <div key={String(inv.id)} className="flex items-center justify-between gap-2">
                  <span>
                    {String(inv.intakeScope)} {inv.label ? `· ${String(inv.label)}` : ''} · Expires {String(inv.expiresAt).slice(0, 10)}
                    {inv.revokedAt ? ' · REVOKED' : ''}
                  </span>
                  {!inv.revokedAt && (
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await tlcApi.revokeIntakeInvitation(String(inv.id));
                        if (r.ok) {
                          setInvitations((prev) =>
                            prev.map((x) => (x.id === inv.id ? { ...x, revokedAt: r.data?.revokedAt } : x)),
                          );
                        }
                      }}
                      className="text-[#B84514] font-semibold hover:underline"
                    >
                      Revoke
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Intake Submission Form */}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!intakeTitle.trim() || !intakeLocality.trim()) return;
            setIntakeBusy(true);
            setIntakeMsg(null);
            const payload: Record<string, unknown> =
              intakeType === 'Commercial Project'
                ? {
                    developerName: intakeDeveloper.trim() || undefined,
                    saleOrLeaseStatus: intakeStockStatus,
                    soldOutTlcRouting: intakeStockStatus === 'Sold Out',
                    notes: intakeNotes.trim() || undefined,
                  }
                : intakeType === 'Land'
                  ? {
                      areaValue: Number(intakeLandArea) || 1,
                      areaUnit: intakeLandUnit,
                      priceOrPor: intakePriceOrPor.trim() || 'POR',
                      declarationStatus: 'Declared (Unverified)',
                      notes: intakeNotes.trim() || undefined,
                    }
                  : {
                      priceOrPor: intakePriceOrPor.trim() || 'POR',
                      ownerAuthorizationDeclared: true,
                      notes: intakeNotes.trim() || undefined,
                    };

            const res = await tlcApi.submitSourcingIntake({
              intakeType,
              title: intakeTitle.trim(),
              locality: intakeLocality.trim(),
              payload,
            });
            setIntakeBusy(false);
            if (res.ok && res.data?.submission) {
              setSubmissions((prev) => [res.data!.submission, ...prev]);
              setIntakeTitle('');
              setIntakeNotes('');
              setIntakeMsg(`Submitted (${String(res.data.submission.referenceCode)}). Queued for TLC review.`);
            } else {
              setIntakeMsg(res.message || 'Could not submit intake record.');
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
        >
          <select
            value={intakeType}
            onChange={(e) => setIntakeType(e.target.value as typeof intakeType)}
            className="min-h-10 rounded-lg border border-[#DCD8D0] bg-white px-2.5 text-xs"
          >
            <option value="Commercial Project">Commercial Project</option>
            <option value="Commercial Property">Commercial Property</option>
            <option value="Land">Land (Lease / Sale / Dev)</option>
          </select>
          <input
            type="text"
            placeholder={intakeType === 'Land' ? 'Parcel / Location Title *' : 'Project or Building Name *'}
            value={intakeTitle}
            onChange={(e) => setIntakeTitle(e.target.value)}
            className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
          />
          <input
            type="text"
            placeholder="Locality (e.g. Kharadi, Baner) *"
            value={intakeLocality}
            onChange={(e) => setIntakeLocality(e.target.value)}
            className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
          />
          {intakeType === 'Commercial Project' ? (
            <select
              value={intakeStockStatus}
              onChange={(e) => setIntakeStockStatus(e.target.value as 'Active' | 'Sold Out')}
              className="min-h-10 rounded-lg border border-[#DCD8D0] bg-white px-2.5 text-xs"
            >
              <option value="Active">Active Developer Stock</option>
              <option value="Sold Out">Sold Out (Routes to TLC)</option>
            </select>
          ) : intakeType === 'Land' ? (
            <div className="flex gap-1">
              <input
                type="number"
                min="0.1"
                step="any"
                placeholder="Area *"
                value={intakeLandArea}
                onChange={(e) => setIntakeLandArea(e.target.value)}
                className="w-full min-h-10 rounded-lg border border-[#DCD8D0] px-2 text-xs"
              />
              <select
                value={intakeLandUnit}
                onChange={(e) => setIntakeLandUnit(e.target.value as typeof intakeLandUnit)}
                className="min-h-10 rounded-lg border border-[#DCD8D0] bg-white px-2 text-xs"
              >
                <option value="Acres">Acres</option>
                <option value="Sq.Ft">Sq.Ft</option>
                <option value="Sq.M">Sq.M</option>
                <option value="Guntha">Guntha</option>
              </select>
            </div>
          ) : (
            <input
              type="text"
              placeholder="Asking Price / Rent or POR"
              value={intakePriceOrPor}
              onChange={(e) => setIntakePriceOrPor(e.target.value)}
              className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
            />
          )}
          <input
            type="text"
            placeholder={
              intakeType === 'Commercial Project'
                ? 'Developer name / RERA / notes'
                : 'Notes, zoning, or authorization declaration (unverified until TLC review)'
            }
            value={intakeNotes}
            onChange={(e) => {
              setIntakeNotes(e.target.value);
              if (intakeType === 'Commercial Project') setIntakeDeveloper(e.target.value);
            }}
            className="sm:col-span-3 min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
          />
          <button
            type="submit"
            disabled={intakeBusy}
            className="min-h-10 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520] disabled:opacity-50"
          >
            {intakeBusy ? 'Submitting...' : 'Submit Intake'}
          </button>
        </form>

        {intakeMsg && (
          <div className="rounded-lg border border-[#DCD8D0] bg-[#F8F7F4] px-3 py-2 text-xs text-[#202629]">
            {intakeMsg}
          </div>
        )}

        {submissions.length > 0 && (
          <div className="divide-y divide-[#ECE9E3] rounded-lg border border-[#E6E3DD] text-xs">
            {submissions.slice(0, 6).map((sub) => (
              <div key={String(sub.id)} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <span className="font-semibold text-[#202629]">{String(sub.title)}</span>
                  <span className="text-[#646D72]">
                    {' '}
                    · {String(sub.intakeType)} · {String(sub.locality)} · Ref {String(sub.referenceCode)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded-full bg-[#FFF1EB] px-2 py-0.5 text-[11px] font-semibold text-[#B84514]">
                    {String(sub.status)}
                  </span>
                  {isAdmin && sub.status === 'Submitted' && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await tlcApi.reviewSourcingIntake(String(sub.id), {
                            status: 'Approved',
                            reason: 'Verified against TLC commercial taxonomy',
                          });
                          if (r.ok && r.data?.submission) {
                            setSubmissions((prev) => prev.map((x) => (x.id === sub.id ? r.data!.submission : x)));
                          }
                        }}
                        className="text-[11px] font-semibold text-[#15803D] hover:underline"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await tlcApi.reviewSourcingIntake(String(sub.id), {
                            status: 'Needs Revision',
                            reason: 'Provide documented area / authorization evidence',
                          });
                          if (r.ok && r.data?.submission) {
                            setSubmissions((prev) => prev.map((x) => (x.id === sub.id ? r.data!.submission : x)));
                          }
                        }}
                        className="text-[11px] font-semibold text-[#B84514] hover:underline"
                      >
                        Request Revision
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* P0.1 Broker Beta Feedback & Issue Report */}
      <section className="rounded-xl border border-[#E6E3DD] bg-white p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#202629]">Broker Beta Feedback &amp; Issue Report</h3>
          <p className="text-xs text-[#646D72]">
            Report UX issues, attribution bugs, or mobile layout problems directly to TLC Ops. Do not include passwords or client confidential data.
          </p>
        </div>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (fbDescription.trim().length < 5) return;
            setFbBusy(true);
            setFbMsg(null);
            const res = await tlcApi.submitBetaFeedback({
              category: fbCategory,
              screen: fbScreen.trim() || 'Broker Dashboard',
              description: fbDescription.trim(),
              consentedContact: fbContact.trim() || undefined,
            });
            setFbBusy(false);
            if (res.ok && res.data?.feedback) {
              setFeedbackList((prev) => [res.data!.feedback, ...prev]);
              setFbDescription('');
              setFbMsg(res.data.acknowledgment || 'Feedback submitted.');
            } else {
              setFbMsg(res.message || 'Could not submit feedback.');
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs"
        >
          <select
            value={fbCategory}
            onChange={(e) => setFbCategory(e.target.value as typeof fbCategory)}
            className="min-h-10 rounded-lg border border-[#DCD8D0] bg-white px-2.5 text-xs"
          >
            <option value="Bug">Bug</option>
            <option value="UX / Mobile">UX / Mobile</option>
            <option value="Data / Attribution">Data / Attribution</option>
            <option value="Intake Flow">Intake Flow</option>
            <option value="Feature Request">Feature Request</option>
          </select>
          <input
            type="text"
            placeholder="Screen (e.g. My Listings)"
            value={fbScreen}
            onChange={(e) => setFbScreen(e.target.value)}
            className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
          />
          <input
            type="text"
            placeholder="Optional consented phone/email"
            value={fbContact}
            onChange={(e) => setFbContact(e.target.value)}
            className="min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
          />
          <button
            type="submit"
            disabled={fbBusy}
            className="min-h-10 rounded-lg bg-[#E8622A] px-3 text-xs font-semibold text-white hover:bg-[#D45520] disabled:opacity-50"
          >
            {fbBusy ? 'Sending...' : 'Submit Feedback'}
          </button>
          <input
            type="text"
            placeholder="Describe the issue or suggestion (min 5 chars) *"
            value={fbDescription}
            onChange={(e) => setFbDescription(e.target.value)}
            className="sm:col-span-4 min-h-10 rounded-lg border border-[#DCD8D0] px-3 text-xs"
          />
        </form>
        {fbMsg && <p className="text-xs text-[#15803D]">{fbMsg}</p>}
        {feedbackList.length > 0 && (
          <div className="divide-y divide-[#ECE9E3] rounded-lg border border-[#E6E3DD] text-xs">
            {feedbackList.slice(0, 4).map((fb) => (
              <div key={String(fb.id)} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <div>
                  <span className="font-semibold text-[#202629]">{String(fb.category)}</span>
                  <span className="text-[#646D72]"> · {String(fb.screen)} · {String(fb.description)}</span>
                </div>
                <span className="rounded-full bg-[#F8F7F4] px-2 py-0.5 text-[11px] font-semibold text-[#202629]">
                  {String(fb.status)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
