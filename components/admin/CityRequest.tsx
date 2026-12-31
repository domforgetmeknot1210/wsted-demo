'use client';
// Drafting a 311 request for one spot: check the details, read the words, file it by hand, save the number.
// Nothing is sent from here. This build has sample data only, so it doesn't open 311 either.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS } from '@/components/resident/ui';
import { COMMON_ERRORS, errorText } from '@/components/admin/helpers';
import { LoadFailed } from '@/components/admin/LoadFailed';
import type { DataStore } from '@/lib/data/DataStore';
import type { CityFacts, CityRequestKind, Tag } from '@/lib/data/types';
import {
  CITY_KINDS, cityTime, cleanCityNumber, kindsFor, missingFrom, PLACES, startingKind, writeCityRequest, type CityForm, type Place,
} from '@/lib/rules/cityRequest';
import { ratingWords } from '@/lib/ui/status';

type Step = 'details' | 'words' | 'file';
const FIELD = `block w-full rounded-[18px] border border-quiet bg-card px-4 py-3 text-base ${FOCUS}`;
const CHIP = (on: boolean) => `h-11 rounded-full border px-4 text-[15px] font-semibold tracking-tight ${FOCUS} ${on ? 'border-ink bg-ink text-card' : 'border-quiet bg-card'}`;
const HELP = 'mt-1.5 text-sm text-quiet';
const PROBLEM = {
  seen: 'Say if it’s still there.', address: 'Add an address or cross streets.', place: 'Pick the kind of place.', times: 'Add the days and times it happens.',
};
const SAMPLE_NUMBER = '311-00000002';

const Problem = ({ children }: { children: ReactNode }) => <p role="alert" className="mt-1.5 text-sm font-semibold">{children}</p>;

/** `start`: 'file' opens on the number, for a request that is already filed. */
export function CityRequest({ store, tag, zone, start = 'details', onClose, onSaved }: {
  store: DataStore; tag: Tag; zone: string; start?: 'details' | 'file'; onClose: () => void; onSaved: (note: string) => void;
}) {
  const [facts, setFacts] = useState<CityFacts | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [step, setStep] = useState<Step>(start);
  const [form, setForm] = useState<CityForm>({ address: '', times: '' });
  const [problem, setProblem] = useState<keyof typeof PROBLEM | null>(null);
  const [words, setWords] = useState({ written: '', text: '' });
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const [number, setNumber] = useState(tag.cityRequest?.number ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    let alive = true;
    store.getCityFacts(tag.id).then((f) => {
      if (!alive) return;
      setFacts(f); setFailed(false);
      setForm((x) => ({ ...x, address: x.address || (f.address ?? ''), times: x.times || f.reportedAt.map(cityTime).join('; ') }));
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [store, tag.id, tries]);
  useEffect(() => { title.current?.focus({ preventScroll: true }); box.current?.scrollTo?.(0, 0); window.scrollTo(0, 0); }, [step]);

  const change = (patch: Partial<CityForm>) => { setForm((f) => ({ ...f, ...patch })); setProblem(null); };
  const reports = facts?.reportedAt.length ?? 0;
  const kinds = kindsFor(form.place);
  const go = (to: Step) => { setStep(to); setError(''); setProblem(null); };

  async function write() {
    const missing = missingFrom(form);
    if (missing) { setProblem(missing); document.getElementById(`city-${missing}`)?.scrollIntoView?.({ block: 'center' }); return; }
    setBusy(true); setError('');
    try {
      await store.markStillThere(tag.id); // the admin just said so
      const written = writeCityRequest(tag, reports, form, new Date().toISOString())!;
      // Edits are kept unless the details changed underneath them.
      if (written !== words.written) { setWords({ written, text: written }); setCopied(null); }
      go('words');
    } catch (e) { setError(errorText(e, { ...COMMON_ERRORS, bad_transition: 'Someone already closed this one.' }, 'Couldn’t save. Check your signal, then try again.')); }
    setBusy(false);
  }

  async function copy() {
    try { await navigator.clipboard.writeText(words.text); setCopied('yes'); } catch { text.current?.focus(); text.current?.select(); setCopied('no'); }
  }

  async function save(withNumber: boolean) {
    const clean = withNumber ? cleanCityNumber(number) : undefined;
    if (clean === null) { setError('That should be 311 and then 8 digits, like 311-12345678.'); return; }
    const kind = tag.cityRequest?.kind ?? form.kind;
    if (!kind) return;
    setBusy(true); setError('');
    try {
      await store.saveCityRequest(tag.id, { kind, ...(clean ? { number: clean } : {}) });
      onSaved(clean ? 'Saved with its 311 number.' : 'Saved. Add the 311 number when you have it.');
    } catch (e) {
      setError(errorText(e, { ...COMMON_ERRORS, bad_transition: 'Someone already closed this one.' }, 'Couldn’t save. Check your signal, then try again.'));
      setBusy(false);
    }
  }

  const back = step === 'details' || (step === 'file' && start === 'file') ? onClose : () => go(step === 'file' ? 'words' : 'details');
  const TITLES: Record<Step, string> = { details: 'Check the details', words: 'Read it first', file: start === 'file' ? 'Save the number' : 'File it on 311' };

  if (failed && !facts) return <div className="order-3 flex flex-col gap-4"><button type="button" onClick={onClose} className={CHIP(false)}>Back</button><LoadFailed onRetry={async () => setTries((n) => n + 1)} /></div>;

  return (
    <section ref={box} aria-labelledby="city-title" className="order-3 flex flex-col gap-4 lg:-mx-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-5 lg:pb-5">
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={back} className={CHIP(false)}>Back</button>
        <p className="text-right text-sm text-quiet">{zone}{ratingWords(tag) && <><br />{ratingWords(tag)}</>}</p>
      </div>
      <h2 id="city-title" ref={title} tabIndex={-1} className="text-[34px] font-bold leading-none tracking-[-0.045em] outline-none">{TITLES[step]}</h2>

      {step === 'details' && (
        <>
          <fieldset id="city-seen">
            <legend className="mb-2 font-semibold">Is it still there?</legend>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={form.seen === 'yes'} onClick={() => change({ seen: 'yes' })} className={CHIP(form.seen === 'yes')}>Yes, just now</button>
              <button type="button" aria-pressed={form.seen === 'no'} onClick={() => change({ seen: 'no' })} className={CHIP(form.seen === 'no')}>Haven’t looked</button>
            </div>
            {form.seen === 'no' && <p className={HELP}>Look first. A 311 request can’t be taken back.</p>}
            {problem === 'seen' && form.seen !== 'no' && <Problem>{PROBLEM.seen}</Problem>}
          </fieldset>
          <div id="city-address">
            <label htmlFor="city-address-field" className="mb-2 block font-semibold">Address or cross streets</label>
            <input id="city-address-field" value={form.address} maxLength={120} autoComplete="off" onChange={(e) => change({ address: e.target.value })} className={FIELD} />
            <p className={HELP}>{facts?.address ? 'A guess from the pin. Fix it if it’s off.' : 'WSTED only has a pin. Type the nearest corner.'}</p>
            {problem === 'address' && <Problem>{PROBLEM.address}</Problem>}
          </div>
          <fieldset id="city-place">
            <legend className="mb-2 font-semibold">What kind of place?</legend>
            <div className="flex flex-wrap gap-2">
              {PLACES.map((p) => <button key={p.value} type="button" aria-pressed={form.place === p.value} onClick={() => change({ place: p.value as Place, kind: startingKind(p.value, reports, form.kind) })} className={CHIP(form.place === p.value)}>{p.label}</button>)}
            </div>
            <p className={HELP}>This decides the type of request, so the photo check doesn’t guess it.</p>
            {problem === 'place' && <Problem>{PROBLEM.place}</Problem>}
          </fieldset>
          {form.place === 'private' && (
            <div className={`${CARD} p-[18px]`}>
              <p className="text-[17px] font-semibold tracking-tight">Not one to send</p>
              <p className="text-sm text-quiet">311 needs the owner’s name for private property, and WSTED doesn’t collect it.</p>
            </div>
          )}
          {kinds.length > 0 && (
            <fieldset>
              <legend className="mb-2 font-semibold">Type of 311 request</legend>
              <div className={`${CARD} divide-y divide-rule overflow-hidden`}>
                {kinds.map((k: CityRequestKind) => (
                  <label key={k} className="flex cursor-pointer items-start gap-3 px-[18px] py-3.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-4 has-focus-visible:outline-ink">
                    <input type="radio" name="city-kind" checked={form.kind === k} onChange={() => change({ kind: k })} className="mt-0.5 size-[22px] shrink-0 accent-ink outline-none" />
                    <span><span className="block font-semibold tracking-tight">{CITY_KINDS[k].label}</span><span className="block text-sm text-quiet">{CITY_KINDS[k].note}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {form.kind === 'walker' && (
            <div id="city-times">
              <label htmlFor="city-times-field" className="mb-2 block font-semibold">Days and times</label>
              <textarea id="city-times-field" value={form.times} rows={3} maxLength={300} onChange={(e) => change({ times: e.target.value })} className={FIELD} />
              <p className={HELP}>When people reported it, not when the dog was there.</p>
              {problem === 'times' && <Problem>{PROBLEM.times}</Problem>}
            </div>
          )}
          {error && <Problem>{error}</Problem>}
          {form.place === 'private' || form.seen === 'no'
            ? <button type="button" onClick={onClose} className={`${BTN_PRIMARY} ${FOCUS}`}>Back to spots</button>
            : <button type="button" disabled={busy || !facts} onClick={write} className={`${BTN_PRIMARY} ${FOCUS}`}>Draft it</button>}
        </>
      )}

      {step === 'words' && form.kind && (
        <>
          <p className="text-quiet">Type of request: <span className="font-semibold text-ink">{CITY_KINDS[form.kind].label}</span></p>
          <div>
            <label htmlFor="city-words" className="mb-2 block font-semibold">Draft</label>
            <textarea id="city-words" ref={text} value={words.text} rows={14} maxLength={2000} onChange={(e) => { setWords((w) => ({ ...w, text: e.target.value })); setCopied(null); }} className={FIELD} />
            <p className={HELP}>Written from what you confirmed, not from the photo check. The resident’s photo stays in WSTED.</p>
          </div>
          <p role="status" className="text-sm font-semibold empty:hidden">{copied === 'yes' ? 'Copied. Nothing was sent.' : copied === 'no' ? 'Couldn’t copy. The text is selected, so copy it yourself.' : ''}</p>
          <button type="button" disabled={!words.text.trim()} onClick={copy} className={`${copied === 'yes' ? BTN_SECONDARY : BTN_PRIMARY} ${FOCUS}`}>{copied === 'yes' ? 'Copy again' : 'Copy draft'}</button>
          <button type="button" onClick={() => go('file')} className={`${copied === 'yes' ? BTN_PRIMARY : BTN_SECONDARY} ${FOCUS}`}>Next: file it</button>
        </>
      )}

      {step === 'file' && (
        <>
          {start !== 'file' && form.kind && (
            <div className={`${CARD} p-[18px]`}>
              <p className="font-semibold tracking-tight">By hand, on the city’s site</p>
              <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm">
                <li>Choose “{CITY_KINDS[form.kind].label}”, or the closest match.</li>
                <li>Paste the draft.</li>
                <li>Add your own photo if you took one.</li>
                <li>Submit it with your own contact details.</li>
                <li>Copy the number 311 gives you.</li>
              </ol>
              <p className="mt-2.5 text-sm text-quiet">These spots are made up, so don’t file them. We haven’t seen the city’s form yet, so its steps may differ.</p>
            </div>
          )}
          <div>
            <label htmlFor="city-number" className="mb-2 block font-semibold">311 number</label>
            <input id="city-number" value={number} placeholder="311-12345678" autoComplete="off" maxLength={20} aria-invalid={!!error} onChange={(e) => { setNumber(e.target.value); setError(''); }} className={FIELD} />
            <button type="button" onClick={() => { setNumber(SAMPLE_NUMBER); setError(''); }} className={`min-h-11 text-sm font-semibold underline underline-offset-[3px] ${FOCUS}`}>Use a sample number</button>
            {error && <Problem>{error}</Problem>}
          </div>
          <button type="button" disabled={busy} onClick={() => save(true)} className={`${BTN_PRIMARY} ${FOCUS}`}>Save number</button>
          {start !== 'file' && <button type="button" disabled={busy} onClick={() => save(false)} className={`${BTN_SECONDARY} ${FOCUS}`}>I filed it, no number yet</button>}
          {start !== 'file' && <button type="button" disabled={busy} onClick={onClose} className={`min-h-11 font-semibold ${FOCUS}`}>I didn’t file it</button>}
        </>
      )}
    </section>
  );
}
