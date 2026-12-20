import { useState, type FormEvent, type ReactNode } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import type { Bundle, Claim, CollectionPoint, Shelter, ShelterPriority, UserProfile } from '../types';

function ModalFrame({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#131921]/55 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-white border border-[#D5D9D9] rounded-lg overflow-hidden animate-panel-fade max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-6 py-4 bg-[#F7F8F8] border-b border-[#D5D9D9] shrink-0">
          <div>
            <h2 className="font-display text-base font-bold text-[#0F1111]">{title}</h2>
            {subtitle && <p className="text-xs text-[#565959] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="p-1.5 text-[#565959] hover:text-[#0F1111] hover:bg-[#E3E6E6] rounded-md transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

const inputCls =
  'w-full px-3 py-2 text-sm text-[#0F1111] bg-white border border-[#D5D9D9] rounded-md focus:outline-none focus:ring-2 focus:ring-[#007185]/25 focus:border-[#007185]';
const labelCls = 'block text-xs font-semibold text-[#0F1111] mb-1.5';

export function AddHubModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    neighborhood: string;
    address: string;
    hours: string;
    contactName: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState('09:00 - 19:00');
  const [contactName, setContactName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !neighborhood.trim() || !address.trim() || !contactName.trim()) {
      setError('Please fill in all required hub fields.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ name, neighborhood, address, hours, contactName });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create collection point.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Add collection point"
      subtitle="Register a neighborhood drop-off hub for donations."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div>
          <label className={labelCls}>Hub name</label>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="St. Marks Parish Hall" maxLength={80} required />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Neighborhood</label>
            <input className={inputCls} value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} placeholder="Oakridge" maxLength={60} required />
          </div>
          <div>
            <label className={labelCls}>Pickup hours</label>
            <input className={inputCls} value={hours} onChange={(e) => setHours(e.target.value)} placeholder="09:00 - 19:00" maxLength={60} required />
          </div>
        </div>
        <div>
          <label className={labelCls}>Street address</label>
          <input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="320 Maple St" maxLength={140} required />
        </div>
        <div>
          <label className={labelCls}>On-site contact</label>
          <input className={inputCls} value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="Samira Patel" maxLength={60} required />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
            {submitting ? 'Saving…' : 'Save hub'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function LogBundleModal({
  points,
  defaultPointId,
  onClose,
  onSubmit,
}: {
  points: CollectionPoint[];
  defaultPointId?: string;
  onClose: () => void;
  onSubmit: (data: {
    collectionPointId: string;
    label: string;
    blanketCount: number;
    jacketCount: number;
    sizeNote: string;
  }) => Promise<void>;
}) {
  const [collectionPointId, setCollectionPointId] = useState(defaultPointId || points[0]?.id || '');
  const [label, setLabel] = useState('');
  const [blanketCount, setBlanketCount] = useState(8);
  const [jacketCount, setJacketCount] = useState(4);
  const [sizeNote, setSizeNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!collectionPointId) {
      setError('Select a collection point.');
      return;
    }
    if (blanketCount + jacketCount <= 0) {
      setError('Add at least 1 blanket or jacket.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        collectionPointId,
        label: label.trim() || `Bundle ${Math.floor(100 + Math.random() * 900)}`,
        blanketCount,
        jacketCount,
        sizeNote,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to log bundle.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Log donation bundle"
      subtitle="Adds a sealed, claimable tote and updates hub stock atomically."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div>
          <label className={labelCls}>Collection point</label>
          <select className={inputCls} value={collectionPointId} onChange={(e) => setCollectionPointId(e.target.value)} required>
            {points.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.neighborhood})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Bundle label</label>
          <input className={inputCls} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Bundle N-104" maxLength={60} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Blankets</label>
            <input
              type="number"
              min={0}
              max={1000}
              className={`${inputCls} font-mono tabular-nums`}
              value={blanketCount}
              onChange={(e) => setBlanketCount(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
            />
          </div>
          <div>
            <label className={labelCls}>Winter jackets</label>
            <input
              type="number"
              min={0}
              max={1000}
              className={`${inputCls} font-mono tabular-nums`}
              value={jacketCount}
              onChange={(e) => setJacketCount(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
            />
          </div>
        </div>
        <div>
          <label className={labelCls}>Contents &amp; sizing note</label>
          <input className={inputCls} value={sizeNote} onChange={(e) => setSizeNote(e.target.value)} placeholder="Adult L/XL parkas, washed wool" maxLength={60} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
            {submitting ? 'Logging…' : 'Log bundle'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function AddShelterModal({
  onClose,
  onSubmit,
}: {
  onClose: () => void;
  onSubmit: (data: {
    name: string;
    neighborhood: string;
    address: string;
    hours: string;
    priority: ShelterPriority;
    blanketsNeeded: number;
    jacketsNeeded: number;
    lastNeedChangeNote: string;
  }) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [address, setAddress] = useState('');
  const [hours, setHours] = useState('Drop-off until 21:00');
  const [priority, setPriority] = useState<ShelterPriority>('urgent');
  const [blanketsNeeded, setBlanketsNeeded] = useState(12);
  const [jacketsNeeded, setJacketsNeeded] = useState(6);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !neighborhood.trim() || !address.trim()) {
      setError('Name, neighborhood, and address are required.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        name,
        neighborhood,
        address,
        hours,
        priority,
        blanketsNeeded,
        jacketsNeeded,
        lastNeedChangeNote: note,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add shelter.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Add shelter request"
      subtitle="Share live blanket and jacket demand so volunteers can claim matching bundles."
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div>
          <label className={labelCls}>Shelter name</label>
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Harborview Overnight Shelter" maxLength={80} required />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Neighborhood</label>
            <input className={inputCls} value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)} placeholder="Southside" maxLength={60} required />
          </div>
          <div>
            <label className={labelCls}>Priority</label>
            <select className={inputCls} value={priority} onChange={(e) => setPriority(e.target.value as ShelterPriority)}>
              <option value="critical">Critical</option>
              <option value="urgent">Urgent</option>
              <option value="standard">Standard</option>
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls}>Address</label>
          <input className={inputCls} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="44 Wharf St" maxLength={140} required />
        </div>
        <div>
          <label className={labelCls}>Receiving hours</label>
          <input className={inputCls} value={hours} onChange={(e) => setHours(e.target.value)} maxLength={60} required />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Blankets requested</label>
            <input
              type="number"
              min={0}
              max={100000}
              className={`${inputCls} font-mono tabular-nums`}
              value={blanketsNeeded}
              onChange={(e) => setBlanketsNeeded(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
            />
          </div>
          <div>
            <label className={labelCls}>Jackets requested</label>
            <input
              type="number"
              min={0}
              max={100000}
              className={`${inputCls} font-mono tabular-nums`}
              value={jacketsNeeded}
              onChange={(e) => setJacketsNeeded(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
            />
          </div>
        </div>
        <div>
          <label className={labelCls}>Note for drivers</label>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ring side bell at loading bay" maxLength={160} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
            {submitting ? 'Adding…' : 'Add shelter'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function ClaimBundleModal({
  bundle,
  shelters,
  onClose,
  onConfirm,
}: {
  bundle: Bundle;
  shelters: Shelter[];
  onClose: () => void;
  onConfirm: (shelterId: string, note: string) => Promise<void>;
}) {
  const [shelterId, setShelterId] = useState(shelters[0]?.id || '');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedShelter = shelters.find((s) => s.id === shelterId);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!shelterId) {
      setError('Select a destination shelter.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(shelterId, note);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim bundle.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={`Claim ${bundle.label}`}
      subtitle={`From ${bundle.collectionPointName} · Version v${bundle.version}`}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="bg-[#F7F8F8] border border-[#D5D9D9] rounded-md px-4 py-3 text-sm text-[#0F1111] flex items-center justify-between">
          <span className="text-[#565959]">Bundle contents</span>
          <span className="font-mono font-semibold tabular-nums">
            {bundle.blanketCount} blankets · {bundle.jacketCount} jackets
          </span>
        </div>

        {error && (
          <div className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-md px-3.5 py-2.5 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label className={labelCls}>Destination shelter</label>
          <select className={inputCls} value={shelterId} onChange={(e) => setShelterId(e.target.value)} required>
            {shelters.map((s) => {
              const gapB = Math.max(0, s.blanketsNeeded - s.blanketsFulfilled - s.blanketsEnRoute);
              const gapJ = Math.max(0, s.jacketsNeeded - s.jacketsFulfilled - s.jacketsEnRoute);
              return (
                <option key={s.id} value={s.id}>
                  {s.name} — needs {gapB}B / {gapJ}J ({s.priority})
                </option>
              );
            })}
          </select>
          {selectedShelter && (
            <p className="text-xs text-[#565959] mt-1.5">
              {selectedShelter.address} · {selectedShelter.hours} · Request rev {selectedShelter.needRevision}
            </p>
          )}
        </div>

        <div>
          <label className={labelCls}>Pickup note (optional)</label>
          <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Heading over at 18:15 in blue wagon" maxLength={160} />
        </div>

        <p className="text-xs text-[#565959] leading-relaxed">
          This reservation uses an atomic version check. If another volunteer claims {bundle.label} first, this request will be blocked automatically.
        </p>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
            {submitting ? 'Claiming…' : 'Confirm atomic claim'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function EditShelterNeedModal({
  shelter,
  activeClaimCount,
  onClose,
  onSubmit,
}: {
  shelter: Shelter;
  activeClaimCount: number;
  onClose: () => void;
  onSubmit: (data: {
    blanketsNeeded: number;
    jacketsNeeded: number;
    priority: ShelterPriority;
    changeNote: string;
  }) => Promise<void>;
}) {
  const [blanketsNeeded, setBlanketsNeeded] = useState(shelter.blanketsNeeded);
  const [jacketsNeeded, setJacketsNeeded] = useState(shelter.jacketsNeeded);
  const [priority, setPriority] = useState<ShelterPriority>(shelter.priority);
  const [changeNote, setChangeNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({ blanketsNeeded, jacketsNeeded, priority, changeNote });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revise shelter needs.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={`Revise needs: ${shelter.name}`}
      subtitle={`Current revision rev ${shelter.needRevision} → rev ${shelter.needRevision + 1}`}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {activeClaimCount > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <span>
              <strong className="font-semibold">{activeClaimCount} active volunteer claim{activeClaimCount === 1 ? '' : 's'}</strong> are currently assigned to this shelter. Saving this revision will flag them for review so drivers can reroute or release surplus stock.
            </span>
          </div>
        )}

        {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className={labelCls}>Updated blankets needed</label>
            <input
              type="number"
              min={0}
              max={100000}
              className={`${inputCls} font-mono tabular-nums`}
              value={blanketsNeeded}
              onChange={(e) => setBlanketsNeeded(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
            />
          </div>
          <div>
            <label className={labelCls}>Updated jackets needed</label>
            <input
              type="number"
              min={0}
              max={100000}
              className={`${inputCls} font-mono tabular-nums`}
              value={jacketsNeeded}
              onChange={(e) => setJacketsNeeded(Math.max(0, Number.parseInt(e.target.value || '0', 10)))}
            />
          </div>
        </div>

        <div>
          <label className={labelCls}>Priority</label>
          <select className={inputCls} value={priority} onChange={(e) => setPriority(e.target.value as ShelterPriority)}>
            <option value="critical">Critical</option>
            <option value="urgent">Urgent</option>
            <option value="standard">Standard</option>
          </select>
        </div>

        <div>
          <label className={labelCls}>Reason for change</label>
          <input
            className={inputCls}
            value={changeNote}
            onChange={(e) => setChangeNote(e.target.value)}
            placeholder="Received walk-in blanket donation; now need jackets instead"
            maxLength={160}
            required
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
            {submitting ? 'Updating…' : 'Save revision & flag claims'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

export function RerouteClaimModal({
  claim,
  shelters,
  onClose,
  onConfirm,
}: {
  claim: Claim;
  shelters: Shelter[];
  onClose: () => void;
  onConfirm: (newShelterId: string) => Promise<void>;
}) {
  const alternatives = shelters.filter((s) => s.id !== claim.shelterId);
  const [newShelterId, setNewShelterId] = useState(alternatives[0]?.id || '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!newShelterId) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(newShelterId);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reroute claim.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title={`Reroute ${claim.bundleLabel}`}
      subtitle={`Currently headed to ${claim.shelterName}`}
      onClose={onClose}
    >
      {alternatives.length === 0 ? (
        <div className="space-y-4">
          <p className="text-sm text-[#565959]">Add another shelter before rerouting this delivery.</p>
          <div className="flex justify-end">
            <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
              Close
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {error && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-md px-3 py-2">{error}</p>}
          <p className="text-sm text-[#565959]">
            Atomically transfers <span className="font-mono tabular-nums font-semibold text-[#0F1111]">{claim.blanketCount} blankets · {claim.jacketCount} jackets</span> en route from {claim.shelterName} to your new destination and clears the review flag.
          </p>
          <div>
            <label className={labelCls}>New shelter destination</label>
            <select className={inputCls} value={newShelterId} onChange={(e) => setNewShelterId(e.target.value)}>
              {alternatives.map((s) => {
                const gapB = Math.max(0, s.blanketsNeeded - s.blanketsFulfilled - s.blanketsEnRoute);
                const gapJ = Math.max(0, s.jacketsNeeded - s.jacketsFulfilled - s.jacketsEnRoute);
                return (
                  <option key={s.id} value={s.id}>
                    {s.name} — needs {gapB}B / {gapJ}J ({s.priority})
                  </option>
                );
              })}
            </select>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
              Cancel
            </button>
            <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
              {submitting ? 'Rerouting…' : 'Confirm reroute'}
            </button>
          </div>
        </form>
      )}
    </ModalFrame>
  );
}

export function ProfileModal({
  profile,
  onClose,
  onSubmit,
}: {
  profile: UserProfile;
  onClose: () => void;
  onSubmit: (displayName: string, vehicleNote: string) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [vehicleNote, setVehicleNote] = useState(profile.vehicleNote);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(displayName, vehicleNote);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalFrame
      title="Volunteer profile"
      subtitle={`${profile.email} · ${profile.role === 'coordinator' ? 'Coordinator' : 'Volunteer'}`}
      onClose={onClose}
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>}
        <div>
          <label className={labelCls}>Display name</label>
          <input className={inputCls} value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80} required />
        </div>
        <div>
          <label className={labelCls}>Vehicle / capacity note</label>
          <input className={inputCls} value={vehicleNote} onChange={(e) => setVehicleNote(e.target.value)} placeholder="Hatchback — fits up to 3 bundles" maxLength={80} />
        </div>
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md cursor-pointer">
            Cancel
          </button>
          <button type="submit" disabled={submitting} className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md cursor-pointer">
            {submitting ? 'Saving…' : 'Save profile'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}
