import { Building2, MapPin } from 'lucide-react';

type Office = {
  unitId: string;
  priceInr: number;
  carpetArea: number;
  builtUpArea?: number;
  condition?: string;
};

type Props = {
  offices: Office[];
  loading: boolean;
  whatsappNumber: string;
  visitUrl: (office: Office) => string;
  photoFor: (office: Office) => { url: string; alt: string } | undefined;
};

const formatNumber = new Intl.NumberFormat('en-IN');

export function GeraImperiumAlphaGuide({ offices, loading, whatsappNumber, visitUrl, photoFor }: Props) {
  const buildingEnquiry = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
    'Hello The Leasing Company, please share currently available offices for lease at Gera Imperium Alpha, Grant Road, Kharadi.'
  )}`;

  return (
    <section id="gera-imperium-alpha-guide" aria-labelledby="gera-guide-title"
      className="scroll-mt-24 rounded-2xl border border-[#DEDAD2] bg-white p-5 sm:p-8">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#4B5563]">
        <MapPin className="h-4 w-4" aria-hidden="true" /> Grant Road, Kharadi, Pune
      </p>
      <h2 id="gera-guide-title" className="mt-2 text-2xl font-extrabold tracking-tight text-[#111827] sm:text-3xl">
        Gera Imperium Alpha offices for lease
      </h2>
      <p className="mt-2 text-sm text-[#4B5563]">
        Compare asking rent, carpet area and fit-out. Ask TLC to confirm current availability and total monthly cost before your visit.
      </p>

      {offices.length > 0 ? (
        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {offices.map((office) => {
            const photo = photoFor(office);
            return (
              <article key={office.unitId} className="overflow-hidden rounded-xl border border-[#DEDAD2]">
                {photo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photo.url} alt={photo.alt} loading="lazy" className="aspect-video w-full object-cover" />
                )}
                <div className="p-4">
                  <h3 className="text-sm font-semibold text-[#4B5563]">Office · {office.unitId}</h3>
                  <p className="mt-1 text-xl font-extrabold text-[#111827]">
                    ₹{formatNumber.format(office.priceInr)} <span className="text-sm font-medium">/ month</span>
                  </p>
                  <dl className="mt-3 space-y-1 text-sm text-[#374151]">
                    <div><dt className="inline font-semibold">Carpet area </dt><dd className="inline">{formatNumber.format(office.carpetArea)} sq.ft.</dd></div>
                    {Boolean(office.builtUpArea) && (
                      <div><dt className="inline font-semibold">Built-up area </dt><dd className="inline">{formatNumber.format(office.builtUpArea!)} sq.ft.</dd></div>
                    )}
                    <div><dt className="inline font-semibold">Fit-out </dt><dd className="inline">{office.condition || 'To be confirmed'}</dd></div>
                  </dl>
                  {!photo && <p className="mt-2 text-xs text-[#4B5563]">Unit photos on request</p>}
                  <a href={visitUrl(office)} target="_blank" rel="noopener noreferrer"
                    aria-label={`Request a visit on WhatsApp for office ${office.unitId}`}
                    className="mt-3 inline-flex min-h-11 items-center rounded-lg bg-[#111827] px-3 text-sm font-semibold text-white hover:bg-[#374151]">
                    Request a Visit on WhatsApp
                  </a>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <p role="status" className="mt-4 flex items-center gap-2 text-sm text-[#4B5563]">
          <Building2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          {loading ? 'Checking office inventory…' : 'No offices are listed in this guide right now. Ask TLC for current options.'}
        </p>
      )}
      <a href={buildingEnquiry} target="_blank" rel="noopener noreferrer"
        className="mt-4 inline-flex min-h-11 items-center text-sm font-bold text-[#9A3412] underline underline-offset-4">
        Ask TLC for a shortlist at this building
      </a>
    </section>
  );
}
