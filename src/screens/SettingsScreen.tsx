import React, { useRef, useState } from 'react';
import { Download, RotateCcw, Upload } from 'lucide-react';
import { UserRole } from '../types/tlc';
import { useTlcStore } from '../store/useTlcStore';
import { canManageAccounts } from '../utils/permissions';

export const SettingsScreen: React.FC = () => {
  const {
    settings,
    updateSettings,
    accounts,
    activeAccount,
    switchAccount,
    updateAccountStatus,
    updateAccountRole,
    openAuthModal,
    exportInventoryCsv,
    exportWorkspaceJson,
    importWorkspaceJson,
    resetToStarterData,
    properties,
    leads,
  } = useTlcStore();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        importWorkspaceJson(reader.result);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Workspace Governance */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
        <div className="pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <h2 className="text-base font-semibold">Workspace &amp; Verification Policy</h2>
          <p className="text-[#646D72] dark:text-[#9AA3A8]">
            Manage division branding, 60-day re-verification threshold, and contact masking
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-medium mb-1">Commercial Division Name</label>
            <input
              type="text"
              value={settings.companyNameCommercial}
              onChange={(e) => updateSettings({ companyNameCommercial: e.target.value })}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Residential Division Name</label>
            <input
              type="text"
              value={settings.companyNameResidential}
              onChange={(e) => updateSettings({ companyNameResidential: e.target.value })}
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium mb-1">Verification Validity Window (Days)</label>
            <input
              type="number"
              min="15"
              max="180"
              value={settings.verificationValidityDays}
              onChange={(e) =>
                updateSettings({ verificationValidityDays: Number(e.target.value) || 60 })
              }
              className="w-full rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-3 py-2 font-mono-num"
            />
          </div>
          <div className="flex items-end">
            <label className="inline-flex items-center gap-2 cursor-pointer py-2">
              <input
                type="checkbox"
                checked={settings.revealConfidentialPhones}
                onChange={(e) =>
                  updateSettings({ revealConfidentialPhones: e.target.checked })
                }
                className="accent-[#E96932]"
              />
              <span className="font-medium">Reveal full owner &amp; client phone numbers</span>
            </label>
          </div>
        </div>
      </section>

      {/* Accounts, Approvals & Roles */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
        <div className="pb-3 border-b border-[#F0EDE7] dark:border-[#232A30] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">User Accounts, Approvals &amp; Roles</h2>
            <p className="text-[#646D72] dark:text-[#9AA3A8]">
              Manage staff, brokers, owners, developers, and clients; approve pending registrations or switch session
            </p>
          </div>
          <button
            type="button"
            onClick={() => openAuthModal('register')}
            className="px-3 py-1.5 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
          >
            + Register / Sign In
          </button>
        </div>

        <div className="divide-y divide-[#F0EDE7] dark:divide-[#232A30]">
          {accounts.map((acc) => {
            const active = acc.id === activeAccount.id;
            const adminCanManage = canManageAccounts(activeAccount.role);
            return (
              <div
                key={acc.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-sm">{acc.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                        acc.status === 'Active'
                          ? 'bg-[#DCFCE7] text-[#166534] dark:bg-[#142D1E] dark:text-[#86EFAC]'
                          : acc.status === 'Pending Approval'
                            ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-[#2D2412] dark:text-[#FCD34D]'
                            : 'bg-[#FEE2E2] text-[#991B1B] dark:bg-[#2F1515] dark:text-[#FCA5A5]'
                      }`}
                    >
                      {acc.status}
                    </span>
                  </div>
                  <div className="text-[#646D72] dark:text-[#9AA3A8]">
                    {acc.role} · {acc.company || acc.division} · {acc.email}
                    {acc.reraNumber ? ` · RERA ${acc.reraNumber}` : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {adminCanManage && !active && (
                    <>
                      <select
                        value={acc.role}
                        onChange={(e) => updateAccountRole(acc.id, e.target.value as UserRole)}
                        aria-label={`Role for ${acc.name}`}
                        className="rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-[#F8F7F4] dark:bg-[#121619] px-2 py-1 text-[11px]"
                      >
                        {Object.values(UserRole)
                          .filter((r) => r !== UserRole.GUEST)
                          .map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                      </select>

                      {acc.status !== 'Active' && (
                        <button
                          type="button"
                          onClick={() => updateAccountStatus(acc.id, 'Active')}
                          className="px-2.5 py-1 rounded-lg bg-[#16A34A] text-white font-semibold"
                        >
                          Approve
                        </button>
                      )}
                      {acc.status === 'Active' ? (
                        <button
                          type="button"
                          onClick={() => updateAccountStatus(acc.id, 'Suspended')}
                          className="px-2.5 py-1 rounded-lg border border-[#FCA5A5] text-[#DC2626] font-medium"
                        >
                          Suspend
                        </button>
                      ) : (
                        acc.status === 'Suspended' && (
                          <button
                            type="button"
                            onClick={() => updateAccountStatus(acc.id, 'Active')}
                            className="px-2.5 py-1 rounded-lg border border-[#86EFAC] text-[#16A34A] font-medium"
                          >
                            Reactivate
                          </button>
                        )
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => switchAccount(acc.id)}
                    className={`px-3 py-1.5 rounded-lg font-medium border ${
                      active
                        ? 'border-[#E96932] bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
                        : 'border-[#DCD8D0] dark:border-[#2F373D]'
                    }`}
                  >
                    {active ? 'Active Session' : 'Switch Session'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Export, Backup & Reset */}
      <section className="rounded-xl border border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] p-5 space-y-4 text-xs">
        <div className="pb-3 border-b border-[#F0EDE7] dark:border-[#232A30]">
          <h2 className="text-base font-semibold">Data Portability &amp; Local Backup</h2>
          <p className="text-[#646D72] dark:text-[#9AA3A8] font-mono-num">
            {properties.length} properties · {leads.length} CRM leads stored locally in browser
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={exportInventoryCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#E96932] text-[#121619] font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Inventory CSV</span>
          </button>

          <button
            type="button"
            onClick={exportWorkspaceJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup Full Workspace JSON</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] font-medium"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Restore JSON Backup</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#FCA5A5] text-[#DC2626] font-medium ml-auto"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Starter Data</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 ml-auto">
              <span className="text-[#DC2626] font-semibold">Confirm reset?</span>
              <button
                type="button"
                onClick={() => {
                  resetToStarterData();
                  setConfirmReset(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#DC2626] text-white font-semibold"
              >
                Yes, Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3 py-1.5 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
