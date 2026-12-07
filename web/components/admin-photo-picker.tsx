'use client';

import { useEffect, useId, useState } from 'react';

type TokenClient = {
  requestAccessToken: () => void;
};

type DriveOAuth = {
  initTokenClient: (options: {
    client_id: string;
    scope: string;
    callback: (response: { access_token?: string }) => void;
    error_callback: () => void;
  }) => TokenClient;
};

function getDriveToken(clientId: string) {
  const oauth = (window as Window & { google?: { accounts?: { oauth2?: DriveOAuth } } })
    .google?.accounts?.oauth2;
  if (!oauth) return Promise.reject(new Error('Google sign-in is still loading. Try again.'));
  return new Promise<string>((resolve, reject) => {
    oauth.initTokenClient({
      client_id: clientId,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: ({ access_token }) => {
        if (access_token) resolve(access_token);
        else reject(new Error('Google Drive access was declined.'));
      },
      error_callback: () => reject(new Error('Google Drive sign-in could not be completed.'))
    }).requestAccessToken();
  });
}

async function uploadPublicCover(file: File, token: string) {
  const headers = { Authorization: `Bearer ${token}` };
  const boundary = crypto.randomUUID();
  const body = new Blob([
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify({ name: file.name }),
    `\r\n--${boundary}\r\nContent-Type: ${file.type}\r\n\r\n`,
    file,
    `\r\n--${boundary}--\r\n`
  ]);
  const upload = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body
  });
  if (!upload.ok) throw new Error('Google Drive could not upload this photo.');
  const { id } = await upload.json();
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw new Error('Google Drive did not return a photo ID.');
  const permission = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/permissions`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'anyone', role: 'reader', allowFileDiscovery: false })
  });
  if (!permission.ok) {
    throw new Error('The photo is in your Drive, but Google blocked public sharing. Check your Drive sharing settings.');
  }
  return `https://lh3.googleusercontent.com/d/${id}=w1400`;
}

type Props = {
  clientId: string;
  value: string;
  imageUrl: string;
  onChange: (value: string) => void;
  onBusyChange: (busy: boolean) => void;
  onPendingChange: (pending: boolean) => void;
  disabled: boolean;
};

export function AdminPhotoPicker({ clientId, value, imageUrl, onChange, onBusyChange, onPendingChange, disabled }: Props) {
  const id = useId();
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function clearSelection() {
    setFile(undefined);
    setPreview('');
    onPendingChange(false);
  }

  async function upload() {
    if (!file || busy || disabled) return;
    setBusy(true);
    onBusyChange(true);
    setMessage('');
    try {
      const token = await getDriveToken(clientId);
      onChange(await uploadPublicCover(file, token));
      clearSelection();
      setMessage('Cover attached. Save the property to update its listing.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not attach the photo.');
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-3 rounded-xl border border-[#DEDAD2] bg-[#FAF8F5] p-4">
      <h4 id={`${id}-title`} className="text-sm font-bold">Property cover photo</h4>
      {(preview || imageUrl) && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={preview || imageUrl} alt={file ? 'Selected cover preview' : 'Current cover preview'}
          className="aspect-video w-full max-w-md rounded-lg bg-white object-contain" />
      )}
      <label htmlFor={`${id}-file`} className="block text-sm font-semibold">Choose a photo from your device</label>
      <input id={`${id}-file`} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || busy}
        className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#111827] file:px-3 file:py-2.5 file:font-semibold file:text-white"
        onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = '';
          if (!selected) return;
          if (!['image/jpeg', 'image/png', 'image/webp'].includes(selected.type) || selected.size > 10 * 1024 * 1024 || !selected.size) {
            setMessage('Choose a JPEG, PNG or WebP photo up to 10 MB.');
            return;
          }
          setMessage('');
          setFile(selected);
          onPendingChange(true);
        }} />
      {file && (
        <div className="space-y-2">
          <p className="break-all text-xs text-[#4B5563]">{file.name}</p>
          <p className="text-xs text-[#4B5563]">
            Uploading shares this individual photo by link for use on the listing.
          </p>
          {!clientId && <p className="text-xs text-[#4B5563]">Configure Google sign-in in website settings to upload, or use an existing public Drive link below.</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void upload()} disabled={!clientId || busy || disabled}
              className="min-h-11 rounded-lg bg-[#111827] px-3 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? 'Uploading…' : 'Upload as cover'}
            </button>
            <button type="button" disabled={busy || disabled} onClick={clearSelection}
              className="min-h-11 px-3 text-sm font-semibold">Discard selection</button>
          </div>
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-sm font-semibold">Use an existing photo link</summary>
        <label htmlFor={`${id}-url`} className="mt-2 block text-xs">Public photo URL or Google Drive file ID</label>
        <input id={`${id}-url`} type="text" value={value} disabled={busy || disabled}
          onChange={(event) => { clearSelection(); setMessage(''); onChange(event.target.value); }}
          className="mt-1 w-full rounded-lg border border-[#DEDAD2] bg-white px-3 py-2 text-sm" />
      </details>
      {message && <p role="status" className="text-sm text-[#374151]">{message}</p>}
    </section>
  );
}
