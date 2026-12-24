import React, { useEffect } from 'react';
import { AlertCircle, ArrowLeft, CheckCircle2 } from 'lucide-react';

export interface MissingFieldItem {
  id: string;
  label: string;
  section?: string;
}

export interface FullScreenEditorShellProps {
  title: string;
  subtitle?: string;
  currentStep?: number;
  totalSteps?: number;
  completionPercent: number;
  publicationEligible: boolean;
  publicationNote?: string;
  isDirty?: boolean;
  missingFields?: MissingFieldItem[];
  onJumpToField?: (fieldId: string) => void;
  onBack: () => void;
  onSaveDraft?: () => void;
  onSaveContinue?: () => void;
  onSaveChanges?: () => void;
  onPublish?: () => void;
  primaryActionLabel?: string;
  busy?: boolean;
  children: React.ReactNode;
}

/**
 * Full-screen mobile-first editor shell for Property & Project Add/Edit flows.
 * Covers the viewport cleanly with a compact header, optional missing-fields jump summary,
 * and ONE sticky safe-area bottom action bar.
 */
export const FullScreenEditorShell: React.FC<FullScreenEditorShellProps> = ({
  title,
  subtitle,
  currentStep,
  totalSteps,
  completionPercent,
  publicationEligible,
  publicationNote,
  isDirty = false,
  missingFields = [],
  onJumpToField,
  onBack,
  onSaveDraft,
  onSaveContinue,
  onSaveChanges,
  onPublish,
  primaryActionLabel,
  busy = false,
  children,
}) => {
  useEffect(() => {
    if (!isDirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [isDirty]);

  const handleBack = () => {
    if (isDirty && typeof window !== 'undefined') {
      const ok = window.confirm('You have unsaved changes. Discard and go back?');
      if (!ok) return;
    }
    onBack();
  };

  const clampedPct = Math.max(0, Math.min(100, Math.round(completionPercent)));
  const primaryHandler = onPublish || onSaveContinue || onSaveChanges;
  const resolvedPrimaryLabel =
    primaryActionLabel ||
    (onPublish ? 'Publish' : onSaveContinue ? 'Save & Continue' : 'Save Changes');

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-[#121619] text-[#202629] dark:text-[#F5F5F2]">
      {/* Compact Header */}
      <header className="shrink-0 border-b border-[#E6E3DD] dark:border-[#272E34] bg-white dark:bg-[#171C20] px-4 py-2.5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleBack}
              aria-label="Back"
              className="min-h-11 min-w-11 -ml-2 inline-flex items-center justify-center rounded-lg hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold truncate">{title}</h1>
              {(subtitle || (currentStep && totalSteps)) && (
                <div className="text-[11px] text-[#646D72] dark:text-[#9AA3A8] truncate">
                  {currentStep && totalSteps ? `Step ${currentStep} of ${totalSteps}` : ''}
                  {currentStep && totalSteps && subtitle ? ' · ' : ''}
                  {subtitle || ''}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[11px] font-mono-num font-semibold text-[#646D72] dark:text-[#9AA3A8]">
              {clampedPct}%
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
                publicationEligible
                  ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#142D1E] dark:text-[#4ADE80]'
                  : 'bg-[#FFF1EB] text-[#B84514] dark:bg-[#2B201B] dark:text-[#F48A5D]'
              }`}
            >
              {publicationEligible ? (
                <CheckCircle2 className="w-3 h-3" />
              ) : (
                <AlertCircle className="w-3 h-3" />
              )}
              <span>{publicationEligible ? 'Ready to publish' : 'Not publishable'}</span>
            </span>
          </div>
        </div>
        {/* Completion progress bar (separate from publication eligibility) */}
        <div className="max-w-3xl mx-auto mt-2 h-1 rounded-full bg-[#ECE9E3] dark:bg-[#252C32] overflow-hidden">
          <div
            className="h-full bg-[#E96932] transition-all duration-200"
            style={{ width: `${clampedPct}%` }}
          />
        </div>
      </header>

      {/* Scrollable Body */}
      <main className="flex-1 overflow-y-auto px-4 py-4 pb-28">
        <div className="max-w-3xl mx-auto space-y-4">
          {missingFields.length > 0 && (
            <section
              aria-label="Missing mandatory fields"
              className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] dark:bg-[#2A2112] p-3 space-y-2"
            >
              <div className="text-xs font-semibold text-[#92400E] dark:text-[#FCD34D]">
                {missingFields.length} required {missingFields.length === 1 ? 'field' : 'fields'} missing
                {publicationNote ? ` · ${publicationNote}` : ''}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {missingFields.map((field) => (
                  <button
                    key={field.id}
                    type="button"
                    onClick={() => onJumpToField?.(field.id)}
                    className="min-h-9 px-2.5 rounded-lg border border-[#F59E0B]/40 bg-white dark:bg-[#171C20] text-[11px] font-medium text-[#202629] dark:text-[#F5F5F2] hover:border-[#E96932]"
                  >
                    {field.section ? `${field.section}: ` : ''}
                    {field.label}
                  </button>
                ))}
              </div>
            </section>
          )}
          {children}
        </div>
      </main>

      {/* Single Sticky Bottom Action Bar (safe-area aware) */}
      <footer className="shrink-0 fixed bottom-0 inset-x-0 z-50 border-t border-[#E6E3DD] dark:border-[#272E34] bg-white/95 dark:bg-[#171C20]/95 backdrop-blur px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom,0px))]">
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          {onSaveDraft && (
            <button
              type="button"
              disabled={busy}
              onClick={onSaveDraft}
              className="min-h-11 px-4 rounded-lg border border-[#DCD8D0] dark:border-[#2F373D] bg-white dark:bg-[#171C20] hover:bg-[#F4F2EE] dark:hover:bg-[#20272C] text-xs font-semibold text-[#202629] dark:text-[#F5F5F2] whitespace-nowrap disabled:opacity-50"
            >
              Save Draft
            </button>
          )}
          {primaryHandler && (
            <button
              type="button"
              disabled={busy || (Boolean(onPublish) && !publicationEligible)}
              onClick={primaryHandler}
              className="flex-1 min-h-11 px-4 rounded-lg bg-[#E96932] hover:bg-[#D85A24] text-[#121619] text-xs font-semibold whitespace-nowrap disabled:opacity-50"
            >
              {busy ? 'Saving…' : resolvedPrimaryLabel}
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
