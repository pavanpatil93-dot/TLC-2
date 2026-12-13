import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish } from '../utils/permissions';
import { compressImageFileToDataUrl } from '../utils/propertyIntake';
import { PROJECT_MEDIA_CATEGORIES, UNIT_MEDIA_CATEGORIES } from '../utils/projectMedia';
import type { DirectoryProject, PropertyItem, MediaCategory } from '../types/tlc';

export function CardPhotos({ property, project }: {property?: PropertyItem; project?: DirectoryProject}) {
  const { isAuthenticated, isStaffSession, activeAccount, centralMediaLibrary, upsertCentralMedia, portalView } = useTlcStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [processed, setProcessed] = useState(0);
  useEffect(() => {
    const urls = files.map(file => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach(url => URL.revokeObjectURL(url));
  }, [files]);
  const name = project?.officialName || property?.projectName || '';
  const label = property ? name + ' · ' + property.propertyCode : name;
  if (!isAuthenticated || !isStaffSession || !canApprovePublish(activeAccount.role) ||
      (project && portalView !== 'admin') || (!name && !property?.projectId)) return null;
  const categories = project ? PROJECT_MEDIA_CATEGORIES : UNIT_MEDIA_CATEGORIES;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (busy || !files.length) return;
    setBusy(true);
    setProcessed(0);
    setMessage('');
    const failedFiles: File[] = [];
    const seen = new Set(centralMediaLibrary.flatMap(m => [m.url,m.checksum]));
    let added = 0, skipped = 0;
    let cover = !!project && !centralMediaLibrary.some(m => m.projectId === project.id && m.isProjectCover);
    try {
      for (const file of files) {
        try {
          if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size > 15*1024*1024) {
            failedFiles.push(file);
            continue;
          }
          const img = await compressImageFileToDataUrl(file,1280,0.8);
          if (seen.has(img.url) || (img.checksum && seen.has(img.checksum))) { skipped++; continue; }
          const ok = await upsertCentralMedia({
            id: crypto.randomUUID(), url: img.url, checksum: img.checksum, sizeBytes: img.sizeBytes,
            category: data.get('category') as MediaCategory, scope: project ? 'PROJECT' : 'UNIT',
            projectId: project?.id || property?.projectId, projectName: name,
            propertyId: property?.id, propertyCode: property?.propertyCode,
            isProjectCover: cover, displayOrder: 1000 + added, approvedForPublic: true,
            approvalStatus: 'Approved', watermarked: false, addedAt: new Date().toISOString()
          });
          if (!ok) { failedFiles.push(file); continue; }
          seen.add(img.url); seen.add(img.checksum); cover = false; added++;
        } catch { failedFiles.push(file); }
        finally { setProcessed(count => count + 1); }
      }
      const failed = files.length - added - skipped;
      setMessage(added+' saved · '+skipped+' duplicates · '+failed+' failed');
      setFiles(failedFiles);
    } finally { setBusy(false); }
  }
  return <>
    <button type="button" aria-label={'Add photos to '+label} title="Add photos"
      className={`absolute top-2 left-2 z-10 flex h-11 ${project ? 'px-3' : 'w-11'} items-center justify-center gap-2 rounded-xl bg-black/75 text-white shadow hover:bg-emerald-700 focus-visible:ring-2`}
      onClick={e=>{e.stopPropagation();setMessage('');dialog.current?.showModal();}}>
      <ImagePlus size={18} aria-hidden="true"/>{project && <span className="text-xs font-semibold">Photos</span>}
    </button>
    <dialog ref={dialog} aria-label={'Add photos to '+label}
      onCancel={e => { if (busy) e.preventDefault(); }}
      onClose={() => { setFiles([]); setMessage(''); }}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white text-left text-slate-900 shadow-xl backdrop:bg-black/60 dark:bg-[#171C20] dark:text-slate-100">
      <form onSubmit={save} className="flex max-h-[85dvh] flex-col text-sm">
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
          <div><h2 className="text-lg font-bold">{project ? 'Add project photos' : 'Add unit photos'}</h2>
            <p className="mt-1 break-words text-sm opacity-75">{label}</p></div>
          <button type="button" aria-label="Close photo uploader" disabled={busy}
            className="rounded-lg p-2 hover:bg-slate-500/10" onClick={() => dialog.current?.close()}><X size={18}/></button>
        </header>
        <div className="space-y-4 overflow-y-auto p-5">
          <p className="text-sm opacity-80">{project ? 'Add building exteriors and common areas. Published photos can appear across listings for this project.' : 'Use photos of this unit.'}</p>
          <label className="block font-medium">Photo category
            <select name="category" disabled={busy} className="mt-1 block w-full rounded-lg border border-slate-300 bg-transparent p-2.5 dark:border-slate-600">
              {categories.map(c => <option className="dark:bg-[#171C20]" key={c}>{c}</option>)}
            </select>
          </label>
          <label className="flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed border-slate-400 p-5 text-center focus-within:ring-2 focus-within:ring-orange-500">
            <ImagePlus size={24} aria-hidden="true"/>
            <span className="font-semibold">{files.length ? 'Choose more photos' : 'Choose photos'}</span>
            <span className="text-xs opacity-75">JPEG, PNG or WebP · up to 15 MB each</span>
            <input className="sr-only" type="file" multiple disabled={busy} accept="image/jpeg,image/png,image/webp"
              onChange={e => {
                const selected = Array.from(e.currentTarget.files ?? []);
                const valid = selected.filter(file => ['image/jpeg','image/png','image/webp'].includes(file.type) && file.size <= 15*1024*1024);
                setFiles(previous => [...previous, ...valid]);
                setMessage(valid.length < selected.length ? 'Some files were skipped because of their size or format.' : '');
                e.currentTarget.value = '';
              }}/>
          </label>
          {files.length > 0 && <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {files.map((file, index) => <li className="relative min-w-0 overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700" key={index}>
              {previews[index] && <img src={previews[index]} alt="" className="aspect-video w-full object-cover"/>}
              <p title={file.name} className="truncate p-2 text-xs">{file.name}</p>
              <button type="button" disabled={busy} aria-label={`Remove ${file.name}`}
                className="absolute right-1 top-1 rounded-md bg-black/80 p-1.5 text-white"
                onClick={() => setFiles(current => current.filter((_, i) => i !== index))}><X size={14}/></button>
            </li>)}
          </ul>}
          {message && <p role="status">{message}</p>}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 p-4 dark:border-slate-700">
          <p role="status" className="text-xs opacity-75">{busy ? `Processed ${processed} of ${files.length}` : `${files.length} selected`}</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} className="rounded-lg px-4 py-2.5 hover:bg-slate-500/10" onClick={() => dialog.current?.close()}>Close</button>
            <button type="submit" disabled={busy || !files.length} className="rounded-lg bg-orange-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? 'Publishing…' : 'Publish photos'}</button>
          </div>
        </footer>
      </form>
    </dialog>
  </>;
}
