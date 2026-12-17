import React, { useEffect, useRef, useState } from 'react';
import { Phone, Pencil, CalendarClock, BadgeCheck, CircleCheck } from 'lucide-react';
import { WhatsAppIcon } from './WhatsAppIcon';
import { useVisible } from './PhotoSlider';
import { tlcApi, type ConfidentialVaultPayload } from '../lib/apiClient';
import { useTlcStore } from '../store/useTlcStore';
import {
  AvailabilityStatus as Status,
  FurnishingType,
  PropertyItem,
  VerificationStatus,
} from '../types/tlc';
import { isRentalTab, primaryAmountForProperty } from '../utils/calculations';

export function ownerNumber(value: string) {
  const digits = value.replace(/[\s().-]/g, '').replace(/^\+/, '');
  const local = digits.replace(/^(?:91|0)(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(local) ? '91' + local : '';
}

function localDate(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

const field =
  'mt-1 block w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm text-slate-900';
const action =
  'flex items-center justify-center gap-1 rounded-lg border border-slate-300 p-2 font-semibold disabled:opacity-50';
const iconAction =
  'inline-flex size-11 sm:size-9 shrink-0 items-center justify-center rounded-lg border border-slate-300 hover:bg-slate-200 focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50';

export function AdminCard({ property: p }: { property: PropertyItem }) {
  const { ref, visible } = useVisible<HTMLDivElement>();
  const { refreshLiveWorkspace, notify, activeAccount, canRevealPhones, startUploadProperty } = useTlcStore();
  const [vault, setVault] = useState<ConfidentialVaultPayload>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const follow = useRef<HTMLInputElement>(null);
  const rental = isRentalTab(p.tab);
  const closed = rental ? Status.LEASED : Status.SOLD;
  useEffect(() => {
    if (!visible || vault) return;
    let cancelled = false;
    setError('');
    tlcApi
      .getAdminCard(p.id)
      .then((r) => {
        if (cancelled) return;
        if (r.ok && r.data?.vault?.propertyId === p.id) setVault(r.data.vault);
        else setError('Private details unavailable');
      })
      .catch(() => {
        if (!cancelled) setError('Private lookup failed');
      });
    return () => {
      cancelled = true;
    };
  }, [visible, p.id, retry, vault]);
  if (!vault)
    return (
      <div ref={ref} className="text-xs">
        {error ? (
          <button onClick={() => setRetry((n) => n + 1)}>{error} · Retry</button>
        ) : (
          'Loading private details…'
        )}
      </div>
    );

  const name = vault.ownerName === 'TLC Protected Owner' ? '' : vault.ownerName;
  const brokerName = vault.brokerName?.trim() || '';
  const ownerPhone = ownerNumber(vault.ownerPhone || '');
  const brokerPhone = ownerNumber(vault.brokerPhone || '');
  const contacts = [
    { role: 'Broker / listing contact', name: brokerName, phone: brokerPhone },
    { role: 'Owner', name, phone: ownerPhone },
  ].filter(contact => contact.name || contact.phone);
  const date = localDate(vault.adminFollowUpAt);
  function show(schedule = false) {
    setError('');
    dialog.current?.showModal();
    if (schedule) follow.current?.focus();
  }
  async function save(patch: Partial<PropertyItem>) {
    if (busy) return;
    if (
      patch.availabilityStatus &&
      [Status.SOLD, Status.LEASED, Status.WITHDRAWN, Status.NOT_AVAILABLE].includes(
        patch.availabilityStatus,
      ) &&
      !confirm(
        'Mark ' +
          p.propertyCode +
          ' as ' +
          patch.availabilityStatus +
          ' and remove it from public listings?',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      const result = await tlcApi.saveAdminCard(p.id, patch);
      const item = result.data?.item;
      if (!result.ok || item?.id !== p.id) throw new Error(result.message || 'Save failed');
      setVault(
        (old) =>
          old && {
            ...old,
            unitNumber: item.unitNumber,
            ownerName: item.ownerName,
            ownerPhone: item.ownerPhone,
            brokerName: item.brokerName,
            brokerPhone: item.brokerPhone,
            source: item.source,
            adminFollowUpAt: item.adminFollowUpAt,
          },
      );
      dialog.current?.close();
      notify(p.propertyCode + ' saved', 'success');
      await refreshLiveWorkspace().catch(() => notify('Saved. Reload to refresh listings.', 'warning'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to save');
    } finally {
      setBusy(false);
    }
  }
  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const read = (key: string) => String(data.get(key) ?? '').trim();
    const patch: Partial<PropertyItem> = {};
    for (const [key, value] of Object.entries(values)) {
      const next = read(key);
      if (next === String(value ?? '')) continue;
      if ((key === 'ownerPhone' || key === 'brokerPhone') && next && !ownerNumber(next)) {
        setError('Enter one valid Indian mobile number.');
        return;
      }
      if (key === 'videoUrl' && next && !/^https:\/\//i.test(next)) {
        setError('Use an HTTPS video link.');
        return;
      }
      Object.assign(patch, { [key]: next });
    }
    if (read('follow') !== date)
      patch.adminFollowUpAt = read('follow') ? new Date(read('follow')).toISOString() : '';
    if (read('status') !== p.availabilityStatus) patch.availabilityStatus = read('status') as Status;
    if (read('furnishing') !== p.furnishing && read('furnishing'))
      patch.furnishing = read('furnishing') as FurnishingType;
    const price = Number(read('price'));
    if (price !== primaryAmountForProperty(p)) {
      patch.priceOrRent = price;
      if (rental) patch.rent = price;
      else patch.priceSale = price;
    }
    if (Number(read('carpet')) !== Number(p.carpetAreaSqFt ?? 0))
      patch.carpetAreaSqFt = Number(read('carpet'));
    if (Number(read('built')) !== Number(p.builtUpAreaSqFt ?? 0))
      patch.builtUpAreaSqFt = Number(read('built')) || null;
    if (Object.keys(patch).length) void save(patch);
    else dialog.current?.close();
  }
  const values = {
    unitNumber: vault.unitNumber,
    ownerName: name,
    ownerPhone: vault.ownerPhone,
    brokerName: vault.brokerName || '',
    brokerPhone: vault.brokerPhone || '',
    source: vault.source,
    floor: p.floor,
    parking: p.parking,
    location: p.location,
    videoUrl: p.videoUrl,
  };
  const labels = [
    'Unit no.',
    'Owner name',
    'Owner mobile',
    'Broker / listing contact name',
    'Broker / listing contact mobile',
    'Source',
    'Floor',
    'Parking',
    'Location',
    'Video URL',
  ];
  return (
    <div
      ref={ref}
      className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5"><strong>Unit {vault.unitNumber || '—'}</strong><span className="break-words text-slate-600 dark:text-slate-300">{vault.source || 'Source unknown'} · Verified {p.lastVerifiedDate || 'pending'}</span></div>
      {contacts.length ? contacts.map(contact => (
        <div key={contact.role} className="flex items-center gap-1.5" role="group" aria-label={contact.role + ' contact'}>
          <div className="min-w-0 flex-1">
            <span className="block text-[10px] text-slate-600 dark:text-slate-300">{contact.role}</span>
            <strong className="block break-words">{contact.name || 'Name not confirmed'}</strong>
            {canRevealPhones && contact.phone && <span className="block font-mono-num text-slate-700 dark:text-slate-200">+{contact.phone}</span>}
            {!contact.phone && <span className="block text-slate-600 dark:text-slate-300">Mobile not available</span>}
          </div>
          {contact.phone && <>
            <a className={iconAction + ' bg-emerald-700 text-white hover:bg-emerald-800'}
              target="_blank" rel="noopener noreferrer" href={'https://wa.me/' + contact.phone}
              aria-label={'WhatsApp ' + contact.role} title={'WhatsApp ' + contact.role}>
              <WhatsAppIcon className="size-4" />
            </a>
            <a className={iconAction} href={'tel:+' + contact.phone} aria-label={'Call ' + contact.role} title={'Call ' + contact.role}>
              <Phone size={16} />
            </a>
          </>}
        </div>
      )) : <p className="text-slate-600">No linked contact · edit property to add one</p>}
      <div role="group" aria-label="Property actions" className="flex flex-wrap items-center gap-1">
        <button type="button" className={iconAction} title="Mark verified" aria-label="Mark verified"
          disabled={busy}
          onClick={() => {
            if (confirm('Confirm verification of ' + p.propertyCode + '?'))
              void save({
                verificationStatus: VerificationStatus.VERIFIED,
                verifiedBy: activeAccount.name,
                lastVerifiedDate: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }),
              });
          }}>
          <BadgeCheck size={17} />
        </button>
        <button type="button" className={iconAction + (date ? ' bg-orange-100' : '')}
          title={date ? 'Follow-up · ' + date.replace('T', ' ') : 'Schedule follow-up'}
          aria-label={date ? 'Edit scheduled follow-up · ' + date.replace('T', ' ') : 'Schedule follow-up'}
          onClick={() => show(true)}>
          <CalendarClock size={16} />
        </button>
        <button type="button" className={iconAction} title="Edit property"
          aria-label={'Edit ' + p.propertyCode} onClick={() => show()}>
          <Pencil size={16} />
        </button>
        <button type="button" className={action} disabled={busy} onClick={()=>startUploadProperty(p)}>Full edit · photos &amp; terms</button>
        <button type="button" className={iconAction} title={'Mark ' + closed}
          aria-label={'Mark ' + closed} disabled={busy} onClick={() => save({ availabilityStatus: closed })}>
          <CircleCheck size={16} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <dialog
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => dialog.current?.querySelector('form')?.reset()}
        aria-label="Edit property"
        className="m-auto max-h-[90dvh] w-[94vw] max-w-lg overflow-y-auto rounded-2xl bg-white p-3 sm:p-5 text-slate-800 backdrop:bg-black/60"
      >
        <form
          onSubmit={submit}
          key={JSON.stringify([
            values,
            date,
            p.lastUpdated,
            p.availabilityStatus,
            primaryAmountForProperty(p),
          ])}
        >
          <h2 className="mb-4 text-lg font-bold">
            {p.projectName} · {p.propertyCode}
          </h2>
          <fieldset disabled={busy} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(values).map(([key, v], i) => (
              <label key={key}>
                {labels[i]}
                <input
                  className={field}
                  name={key}
                  type={key === 'videoUrl' ? 'url' : 'text'}
                  defaultValue={v || ''}
                />
              </label>
            ))}
            <label>
              {rental ? 'Rent/month' : 'Sale price'} (₹)
              <input
                required
                name="price"
                className={field}
                type="number"
                min={rental ? 1 : 501}
                step="any"
                defaultValue={primaryAmountForProperty(p)}
              />
            </label>
            <label>
              Availability
              <select className={field} name="status" defaultValue={p.availabilityStatus}>
                {Object.values(Status).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Carpet (sq ft)
              <input
                name="carpet"
                className={field}
                type="number"
                step="any"
                min="0"
                defaultValue={p.carpetAreaSqFt}
              />
            </label>
            <label>
              Built-up (sq ft)
              <input
                name="built"
                className={field}
                type="number"
                step="any"
                min="0"
                defaultValue={p.builtUpAreaSqFt ?? ''}
              />
            </label>
            <label>
              Furnishing
              <select name="furnishing" className={field} defaultValue={p.furnishing || ''}>
                <option value="">—</option>
                {Object.values(FurnishingType).map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="col-span-2">
              Follow-up · local time
              <input
                ref={follow}
                className={field}
                name="follow"
                type="datetime-local"
                defaultValue={date}
              />
            </label>
          </fieldset>
          {error && (
            <p role="alert" className="mt-2 text-red-700">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              className={action}
              disabled={busy}
              onClick={() => {
                dialog.current?.querySelector('form')?.reset();
                dialog.current?.close();
                setError('');
              }}
            >
              Cancel
            </button>
            <button className={action + ' bg-slate-900 text-white'} disabled={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
