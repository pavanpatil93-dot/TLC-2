import React, { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { useTlcStore } from '../store/useTlcStore';
import { canApprovePublish } from '../utils/permissions';
import { compressImageFileToDataUrl } from '../utils/propertyIntake';
import { PROJECT_MEDIA_CATEGORIES, UNIT_MEDIA_CATEGORIES } from '../utils/projectMedia';
import type { DirectoryProject, PropertyItem, MediaCategory } from '../types/tlc';

export function CardPhotos({ property, project }: {property?: PropertyItem; project?: DirectoryProject}) {
  const { isAuthenticated, isStaffSession, activeAccount, centralMediaLibrary, upsertCentralMedia } = useTlcStore();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const name = project?.officialName || property?.projectName || '';
  const label = property ? name + ' · ' + property.propertyCode : name;
  if (!isAuthenticated || !isStaffSession || !canApprovePublish(activeAccount.role) ||
      (!name && !property?.projectId)) return null;
  const categories = project ? PROJECT_MEDIA_CATEGORIES : UNIT_MEDIA_CATEGORIES;
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const files = data.getAll('photos').filter((v): v is File => v instanceof File && v.size > 0);
    if (busy || !files.length) return;
    setBusy(true);
    const seen = new Set(centralMediaLibrary.flatMap(m => [m.url,m.checksum]));
    let added = 0, skipped = 0;
    let cover = !!project && !centralMediaLibrary.some(m => m.projectId === project.id && m.isProjectCover);
    try {
      for (const file of files) {
        try {
          if (!['image/jpeg','image/webp','image/png'].includes(file.type) || file.size > 15*1024*1024) continue;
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
          if (!ok) continue;
          seen.add(img.url); seen.add(img.checksum); cover = false; added++;
        } catch { /* continue with the other files */ }
      }
      const failed = files.length - added - skipped;
      setMessage(added+' saved · '+skipped+' duplicates · '+failed+' failed');
      form.reset();
      if (added === files.length) dialog.current?.close();
    } finally { setBusy(false); }
  }
  return <>
    <button type="button" aria-label={'Add photos to '+label} title="Add photos"
      className="absolute top-2 left-2 z-10 flex h-11 w-11 items-center justify-center rounded-xl bg-black/75 text-white shadow hover:bg-emerald-700 focus-visible:ring-2"
      onClick={e=>{e.stopPropagation();setMessage('');dialog.current?.showModal();}}>
      <ImagePlus size={22} aria-hidden="true"/>
    </button>
    <dialog ref={dialog} aria-label={'Add photos to '+label} onCancel={e=>{if(busy)e.preventDefault()}}
      className="m-auto w-[92vw] max-w-md rounded-2xl bg-white p-5 text-left text-slate-900 shadow-xl backdrop:bg-black/50">
      <form onSubmit={save} className="space-y-4 text-sm">
        <h2 className="text-lg font-bold">Add photos · {label}</h2>
        <p>{project ? 'Shared across this project. Use only common areas and building photos.' : 'Only this listing. Use photos of the actual unit.'}</p>
        <label className="block">Photo type<select name="category" disabled={busy} className="block w-full rounded-lg border p-2">
          {categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label className="block">JPEG, PNG or WebP · up to 15 MB each
          <input className="mt-2 block w-full" name="photos" type="file" required multiple disabled={busy} accept="image/jpeg,image/png,image/webp"/>
        </label>
        <p role="status">{message}</p>
        <div className="flex justify-end gap-4">
          <button type="button" disabled={busy} onClick={()=>{dialog.current?.querySelector('form')?.reset();dialog.current?.close()}}>Cancel</button>
          <button type="submit" disabled={busy} className="rounded-lg bg-emerald-800 px-4 py-3 font-semibold text-white">{busy?'Saving…':'Publish photos'}</button>
        </div>
      </form>
    </dialog>
  </>;
}
