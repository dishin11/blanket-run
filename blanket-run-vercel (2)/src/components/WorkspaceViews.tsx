import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import { formatRelativeTime } from '../lib/validation';
import type {
  ActivityEventType,
  ActivityLog,
  AppView,
  Bundle,
  Claim,
  CollectionPoint,
  RaceTestResult,
  Shelter,
} from '../types';

function priorityLabelClass(priority: Shelter['priority']): string {
  if (priority === 'critical') return 'text-[#B12704] font-semibold';
  if (priority === 'urgent') return 'text-[#C45500] font-semibold';
  return 'text-[#565959] font-medium';
}

function statusLabelClass(status: string): string {
  if (status === 'available' || status === 'delivered') return 'text-emerald-700 font-semibold';
  if (status === 'claimed' || status === 'picked_up' || status === 'in_transit') {
    return 'text-[#007185] font-semibold';
  }
  if (status === 'released') return 'text-[#565959] font-medium';
  return 'text-[#0F1111] font-medium';
}

function formatStatus(status: string): string {
  if (status === 'in_transit') return 'In transit';
  if (status === 'picked_up') return 'Picked up';
  return status.charAt(0).toUpperCase() + status.slice(1);
}

function eventLabel(eventType: ActivityEventType): string {
  switch (eventType) {
    case 'claim':
      return 'Claimed';
    case 'release':
      return 'Released';
    case 'pickup':
      return 'Picked up';
    case 'deliver':
      return 'Delivered';
    case 'conflict_blocked':
      return 'Blocked';
    case 'need_changed':
      return 'Revised';
    case 'reroute':
      return 'Rerouted';
    case 'restock':
      return 'Hub added';
    case 'bundle_created':
      return 'Logged';
    case 'seed':
      return 'Initialized';
  }
}

function eventColorClass(eventType: ActivityEventType): string {
  if (eventType === 'conflict_blocked') return 'text-[#B12704] font-semibold';
  if (eventType === 'need_changed' || eventType === 'reroute') return 'text-[#C45500] font-semibold';
  if (eventType === 'deliver' || eventType === 'claim') return 'text-emerald-700 font-semibold';
  return 'text-[#565959] font-semibold';
}

function FulfillmentStage({ status }: { status: Claim['status'] }) {
  if (status === 'released') {
    return <span className="text-xs text-[#565959] font-medium">Returned to hub</span>;
  }
  const step = status === 'claimed' ? 1 : status === 'picked_up' ? 2 : 3;
  return (
    <div className="flex items-center gap-1 min-w-[108px]" aria-label={`Fulfillment stage ${step} of 3`}>
      <span className={`h-1.5 flex-1 rounded-full ${step >= 1 ? 'bg-[#007185]' : 'bg-slate-200'}`} />
      <span className={`h-1.5 flex-1 rounded-full ${step >= 2 ? 'bg-[#FF9900]' : 'bg-slate-200'}`} />
      <span className={`h-1.5 flex-1 rounded-full ${step >= 3 ? 'bg-emerald-600' : 'bg-slate-200'}`} />
    </div>
  );
}

export function OverviewView({
  points,
  bundles,
  shelters,
  claims,
  activityLogs,
  currentUid,
  raceResult,
  raceRunning,
  onNavigate,
  onOpenClaimBundle,
  onOpenEditShelter,
  onOpenLogBundle,
  onRunRaceTest,
  onOpenReroute,
  onReleaseClaim,
}: {
  points: CollectionPoint[];
  bundles: Bundle[];
  shelters: Shelter[];
  claims: Claim[];
  activityLogs: ActivityLog[];
  currentUid: string;
  raceResult: RaceTestResult | null;
  raceRunning: boolean;
  onNavigate: (view: AppView) => void;
  onOpenClaimBundle: (bundle: Bundle) => void;
  onOpenEditShelter: (shelter: Shelter) => void;
  onOpenLogBundle: (pointId?: string) => void;
  onRunRaceTest: (bundle: Bundle, shelterId: string) => Promise<void>;
  onOpenReroute: (claim: Claim) => void;
  onReleaseClaim: (claim: Claim) => Promise<void>;
}) {
  const availableBundles = useMemo(
    () => bundles.filter((b) => b.status === 'available'),
    [bundles]
  );

  const flaggedClaims = useMemo(
    () => claims.filter((c) => c.needsReview && (c.status === 'claimed' || c.status === 'picked_up')),
    [claims]
  );

  const activeClaimsCount = useMemo(
    () => claims.filter((c) => c.status === 'claimed' || c.status === 'picked_up').length,
    [claims]
  );

  const totals = useMemo(() => {
    const blanketsAvail = points.reduce((sum, p) => sum + p.blanketsAvailable, 0);
    const jacketsAvail = points.reduce((sum, p) => sum + p.jacketsAvailable, 0);
    const blanketsNeeded = shelters.reduce((sum, s) => sum + s.blanketsNeeded, 0);
    const jacketsNeeded = shelters.reduce((sum, s) => sum + s.jacketsNeeded, 0);
    const blanketsGap = shelters.reduce(
      (sum, s) => sum + Math.max(0, s.blanketsNeeded - s.blanketsFulfilled - s.blanketsEnRoute),
      0
    );
    const jacketsGap = shelters.reduce(
      (sum, s) => sum + Math.max(0, s.jacketsNeeded - s.jacketsFulfilled - s.jacketsEnRoute),
      0
    );
    const deliveredItems = shelters.reduce(
      (sum, s) => sum + s.blanketsFulfilled + s.jacketsFulfilled,
      0
    );
    const totalNeeded = Math.max(1, blanketsNeeded + jacketsNeeded);
    const fillRate = Math.min(100, Math.round((deliveredItems / totalNeeded) * 100));
    const stockCover = Math.min(100, Math.round(((blanketsAvail + jacketsAvail) / totalNeeded) * 100));
    const gapPct = Math.min(100, Math.round(((blanketsGap + jacketsGap) / totalNeeded) * 100));
    return {
      blanketsAvail,
      jacketsAvail,
      blanketsGap,
      jacketsGap,
      deliveredItems,
      fillRate,
      stockCover,
      gapPct,
    };
  }, [points, shelters]);

  const [selectedRaceBundleId, setSelectedRaceBundleId] = useState<string>('');
  const raceBundle =
    availableBundles.find((b) => b.id === selectedRaceBundleId) || availableBundles[0] || null;
  const raceShelterId = shelters[0]?.id || '';

  return (
    <div className="space-y-5 animate-panel-fade">
      {/* Fulfillment KPI Strip with inline proportion bars */}
      <div className="bg-white border border-[#D5D9D9] rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#D5D9D9]">
        <div className="p-5">
          <p className="text-xs font-medium text-[#565959] mb-1">Shelf stock available</p>
          <p className="font-mono text-2xl font-bold text-[#0F1111] tabular-nums">
            {totals.blanketsAvail + totals.jacketsAvail}
          </p>
          <div className="mt-2 h-1.5 bg-[#EAEDED] rounded-full overflow-hidden">
            <div className="h-full bg-[#232F3E]" style={{ width: `${Math.max(6, totals.stockCover)}%` }} />
          </div>
          <p className="text-[11px] text-[#565959] mt-1.5 tabular-nums">
            {totals.blanketsAvail} blankets · {totals.jacketsAvail} jackets
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#565959] mb-1">Open demand gap</p>
          <p className="font-mono text-2xl font-bold text-[#B12704] tabular-nums">
            {totals.blanketsGap + totals.jacketsGap}
          </p>
          <div className="mt-2 h-1.5 bg-[#EAEDED] rounded-full overflow-hidden">
            <div className="h-full bg-[#C45500]" style={{ width: `${totals.gapPct}%` }} />
          </div>
          <p className="text-[11px] text-[#565959] mt-1.5 tabular-nums">
            {totals.blanketsGap} blankets · {totals.jacketsGap} jackets
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#565959] mb-1">Active pickups</p>
          <p className="font-mono text-2xl font-bold text-[#007185] tabular-nums">
            {activeClaimsCount}
          </p>
          <div className="mt-2 h-1.5 bg-[#EAEDED] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#007185]"
              style={{ width: `${Math.min(100, activeClaimsCount * 20)}%` }}
            />
          </div>
          <p className="text-[11px] text-[#565959] mt-1.5 tabular-nums">
            {flaggedClaims.length > 0 ? `${flaggedClaims.length} flagged for review` : 'All routes aligned'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[#565959] mb-1">Delivered units</p>
          <p className="font-mono text-2xl font-bold text-emerald-700 tabular-nums">
            {totals.deliveredItems}
          </p>
          <div className="mt-2 h-1.5 bg-[#EAEDED] rounded-full overflow-hidden">
            <div className="h-full bg-emerald-600" style={{ width: `${totals.fillRate}%` }} />
          </div>
          <p className="text-[11px] text-[#565959] mt-1.5 tabular-nums">
            {totals.fillRate}% fulfilled · {points.length} hubs · {shelters.length} shelters
          </p>
        </div>
      </div>

      {/* Mid-route Alert Banner */}
      {flaggedClaims.length > 0 && (
        <section className="bg-amber-50 border border-amber-300 rounded-lg p-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#C45500] shrink-0 mt-0.5" />
              <div>
                <h2 className="font-display text-sm font-bold text-amber-950">
                  {flaggedClaims.length} active {flaggedClaims.length === 1 ? 'route requires' : 'routes require'} review
                </h2>
                <p className="text-xs text-amber-900 mt-0.5">
                  A destination shelter revised its request after claiming. Reroute to another shelter or release units back to the hub.
                </p>
              </div>
            </div>
            <button
              onClick={() => onNavigate('claims')}
              className="px-3 py-1.5 text-xs font-semibold text-[#0F1111] bg-white border border-amber-400 hover:bg-amber-100 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              Review claims
            </button>
          </div>
          <div className="mt-3 pt-3 border-t border-amber-200 space-y-2">
            {flaggedClaims.slice(0, 3).map((claim) => (
              <div key={claim.id} className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="text-amber-950">
                  <span className="font-semibold">{claim.bundleLabel}</span>
                  <span className="text-amber-900"> · {claim.shelterName} · {claim.note}</span>
                </div>
                {claim.volunteerUid === currentUid && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => onOpenReroute(claim)}
                      className="px-2.5 py-1 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] rounded-md cursor-pointer"
                    >
                      Reroute
                    </button>
                    <button
                      onClick={() => void onReleaseClaim(claim)}
                      className="px-2.5 py-1 text-xs font-medium text-amber-950 bg-white border border-amber-300 hover:bg-amber-100 rounded-md cursor-pointer"
                    >
                      Release
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Primary Two-Column Dispatch Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-7 bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#D5D9D9] bg-[#F7F8F8]">
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F1111]">
                Dispatch queue — Available bundles
              </h2>
              <p className="text-xs text-[#565959]">
                Version-locked totes ready for volunteer pickup
              </p>
            </div>
            <button
              onClick={() => onOpenLogBundle()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#EAEDED] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log bundle
            </button>
          </div>

          {availableBundles.length === 0 ? (
            <div className="p-10 text-center">
              <Package className="w-7 h-7 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-[#0F1111]">No unclaimed bundles in queue</p>
              <p className="text-xs text-[#565959] mt-1 mb-4">
                Log a packed tote at any hub to make it available for claiming.
              </p>
              <button
                onClick={() => onOpenLogBundle()}
                className="px-4 py-2 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] rounded-md cursor-pointer"
              >
                Log bundle
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#D5D9D9] text-left text-[11px] font-semibold text-[#565959] bg-white">
                    <th className="py-2.5 px-5 font-semibold">Bundle</th>
                    <th className="py-2.5 px-3 font-semibold">Hub</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Blankets</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Jackets</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Lock</th>
                    <th className="py-2.5 px-5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAEDED]">
                  {availableBundles.slice(0, 8).map((bundle) => (
                    <tr key={bundle.id} className="hover:bg-[#F7F8F8] transition-colors">
                      <td className="py-2.5 px-5">
                        <div className="font-semibold text-[#0F1111] whitespace-nowrap text-xs">{bundle.label}</div>
                        <div className="text-[11px] text-[#565959] truncate max-w-[175px]">{bundle.sizeNote || bundle.itemType}</div>
                      </td>
                      <td className="py-2.5 px-3 text-xs text-[#565959] whitespace-nowrap">
                        {bundle.collectionPointName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-[#0F1111] tabular-nums">
                        {bundle.blanketCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-xs text-[#0F1111] tabular-nums">
                        {bundle.jacketCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[#565959] tabular-nums">
                        v{bundle.version}
                      </td>
                      <td className="py-2.5 px-5 text-right">
                        <button
                          onClick={() => onOpenClaimBundle(bundle)}
                          disabled={shelters.length === 0}
                          className="px-3 py-1.5 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Claim
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Shelter Priority Queue */}
        <section className="lg:col-span-5 bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#D5D9D9] bg-[#F7F8F8]">
            <div>
              <h2 className="font-display text-sm font-bold text-[#0F1111]">
                Shelter demand queue
              </h2>
              <p className="text-xs text-[#565959]">Sorted by urgency</p>
            </div>
            <button
              onClick={() => onNavigate('shelters')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007185] hover:text-[#005A6B] whitespace-nowrap shrink-0 cursor-pointer"
            >
              View all
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-[#EAEDED]">
            {shelters.slice(0, 5).map((shelter) => {
              const openB = Math.max(0, shelter.blanketsNeeded - shelter.blanketsFulfilled - shelter.blanketsEnRoute);
              const openJ = Math.max(0, shelter.jacketsNeeded - shelter.jacketsFulfilled - shelter.jacketsEnRoute);
              return (
                <div key={shelter.id} className="px-5 py-3 hover:bg-[#F7F8F8] transition-colors">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0F1111] truncate">{shelter.name}</p>
                      <p className="text-[11px] text-[#565959] mt-0.5">
                        <span className={priorityLabelClass(shelter.priority)}>{formatStatus(shelter.priority)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{shelter.neighborhood}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">rev {shelter.needRevision}</span>
                      </p>
                    </div>
                    <button
                      onClick={() => onOpenEditShelter(shelter)}
                      className="text-xs font-semibold text-[#007185] hover:text-[#005A6B] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Revise
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center gap-4 text-[11px] font-mono tabular-nums text-[#565959]">
                    <span className="text-[#0F1111]">Open: {openB}B / {openJ}J</span>
                    <span className="text-[#007185]">En route: {shelter.blanketsEnRoute}B / {shelter.jacketsEnRoute}J</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom Row: Race Test + Audit Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <section className="lg:col-span-6 bg-white border border-[#D5D9D9] rounded-lg p-5">
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <div className="flex items-center gap-2 text-[#232F3E] mb-1">
                <ShieldCheck className="w-4 h-4 text-[#007185]" />
                <h2 className="font-display text-sm font-bold text-[#0F1111]">
                  First-click concurrency test
                </h2>
              </div>
              <p className="text-xs text-[#565959] leading-relaxed">
                Fire two real Firestore transactions simultaneously on one bundle. Only one wins; the second is blocked safely.
              </p>
            </div>
            <button
              onClick={() => onNavigate('demo')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#007185] hover:text-[#005A6B] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open arena
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={raceBundle?.id || ''}
              onChange={(e) => setSelectedRaceBundleId(e.target.value)}
              disabled={availableBundles.length === 0 || raceRunning}
              className="flex-1 min-w-[200px] px-3 py-2 text-xs text-[#0F1111] bg-white border border-[#D5D9D9] rounded-md focus:outline-none focus:border-[#007185]"
            >
              {availableBundles.length === 0 ? (
                <option value="">Log an available bundle to test</option>
              ) : (
                availableBundles.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.label} ({b.blanketCount}B / {b.jacketCount}J · v{b.version})
                  </option>
                ))
              )}
            </select>
            <button
              onClick={() => raceBundle && raceShelterId && void onRunRaceTest(raceBundle, raceShelterId)}
              disabled={!raceBundle || !raceShelterId || raceRunning}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#232F3E] hover:bg-[#131921] disabled:opacity-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${raceRunning ? 'animate-spin' : ''}`} />
              {raceRunning ? 'Racing…' : 'Simulate race'}
            </button>
          </div>

          {raceResult && (
            <div className="mt-4 pt-3 border-t border-[#EAEDED] text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-[#0F1111]">
                  {raceResult.bundleLabel} ({raceResult.ranAt})
                </span>
                <span className="font-mono text-[#565959] tabular-nums">Final v{raceResult.finalVersion}</span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="text-emerald-700 font-semibold inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {raceResult.winnerAttempt}
                </span>
                <span className="text-[#B12704] font-semibold inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  {raceResult.blockedAttempt}
                </span>
              </div>
              <p className="text-[#565959]">{raceResult.message}</p>
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
          <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#D5D9D9] bg-[#F7F8F8]">
            <h2 className="font-display text-sm font-bold text-[#0F1111]">Audit activity</h2>
            <button
              onClick={() => onNavigate('activity')}
              className="text-xs font-semibold text-[#007185] hover:text-[#005A6B] whitespace-nowrap cursor-pointer"
            >
              Full ledger
            </button>
          </div>
          <div className="divide-y divide-[#EAEDED]">
            {activityLogs.slice(0, 5).map((entry) => (
              <div key={entry.id} className="px-5 py-2.5 text-xs flex items-start justify-between gap-4 hover:bg-[#F7F8F8]">
                <div className="min-w-0">
                  <span className={eventColorClass(entry.eventType)}>{eventLabel(entry.eventType)}</span>
                  <span className="text-slate-300 mx-1.5">·</span>
                  <span className="text-[#0F1111]">{entry.summary}</span>
                </div>
                <span className="font-mono text-[#565959] whitespace-nowrap shrink-0 tabular-nums">
                  {formatRelativeTime(entry.createdAt?.toDate?.() || null)}
                </span>
              </div>
            ))}
            {activityLogs.length === 0 && (
              <p className="px-5 py-8 text-center text-xs text-[#565959]">No events logged yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export function CollectionPointsView({
  points,
  bundles,
  shelters,
  onOpenAddHub,
  onOpenLogBundle,
  onOpenClaimBundle,
}: {
  points: CollectionPoint[];
  bundles: Bundle[];
  shelters: Shelter[];
  onOpenAddHub: () => void;
  onOpenLogBundle: (pointId?: string) => void;
  onOpenClaimBundle: (bundle: Bundle) => void;
}) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return points;
    return points.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.neighborhood.toLowerCase().includes(q) ||
        p.address.toLowerCase().includes(q)
    );
  }, [points, search]);

  return (
    <div className="space-y-5 animate-panel-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[#565959] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter hubs or neighborhoods…"
            className="w-full pl-9 pr-3 py-2 text-xs text-[#0F1111] bg-white border border-[#D5D9D9] rounded-md focus:outline-none focus:border-[#007185]"
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onOpenAddHub}
            className="px-3.5 py-2 text-xs font-semibold text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add hub
          </button>
          <button
            onClick={() => onOpenLogBundle()}
            disabled={points.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Log bundle
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#D5D9D9] rounded-lg p-12 text-center">
          <p className="text-sm font-semibold text-[#0F1111]">No matching collection points</p>
          <p className="text-xs text-[#565959] mt-1">Add a hub to start tracking donated totes.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filtered.map((point) => {
            const pointBundles = bundles.filter((b) => b.collectionPointId === point.id);
            return (
              <section key={point.id} className="bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
                <div className="px-5 py-4 border-b border-[#D5D9D9] bg-[#F7F8F8] flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0F1111]">{point.name}</h2>
                    <p className="text-xs text-[#565959] mt-0.5">
                      {point.neighborhood} · {point.address} · {point.hours} · Contact: {point.contactName}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-6">
                    <div className="text-right">
                      <p className="text-[11px] text-[#565959]">Available</p>
                      <p className="font-mono text-xs font-bold text-[#0F1111] tabular-nums">
                        {point.blanketsAvailable}B · {point.jacketsAvailable}J
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-[#565959]">Reserved</p>
                      <p className="font-mono text-xs font-bold text-[#007185] tabular-nums">
                        {point.blanketsReserved}B · {point.jacketsReserved}J
                      </p>
                    </div>
                    <button
                      onClick={() => onOpenLogBundle(point.id)}
                      className="px-3 py-1.5 text-xs font-semibold text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#EAEDED] rounded-md whitespace-nowrap cursor-pointer"
                    >
                      + Bundle
                    </button>
                  </div>
                </div>

                {pointBundles.length === 0 ? (
                  <p className="px-5 py-5 text-xs text-[#565959]">No bundles logged at this hub yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-[#EAEDED] text-left text-[11px] font-semibold text-[#565959] bg-white">
                          <th className="py-2 px-5 font-semibold">Bundle</th>
                          <th className="py-2 px-3 font-semibold">Contents</th>
                          <th className="py-2 px-3 font-semibold">Status</th>
                          <th className="py-2 px-3 font-semibold">Assignment</th>
                          <th className="py-2 px-3 font-semibold text-right">Blankets</th>
                          <th className="py-2 px-3 font-semibold text-right">Jackets</th>
                          <th className="py-2 px-3 font-semibold text-right">Lock</th>
                          <th className="py-2 px-5 font-semibold text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAEDED]">
                        {pointBundles.map((bundle) => (
                          <tr key={bundle.id} className="hover:bg-[#F7F8F8]">
                            <td className="py-2.5 px-5 font-semibold text-[#0F1111] whitespace-nowrap">{bundle.label}</td>
                            <td className="py-2.5 px-3 text-[#565959]">{bundle.sizeNote || bundle.itemType}</td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className={statusLabelClass(bundle.status)}>{formatStatus(bundle.status)}</span>
                            </td>
                            <td className="py-2.5 px-3 text-[#565959]">
                              {bundle.status === 'available'
                                ? 'Unassigned'
                                : `${bundle.claimedByName} → ${bundle.shelterName}`}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#0F1111] tabular-nums">{bundle.blanketCount}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[#0F1111] tabular-nums">{bundle.jacketCount}</td>
                            <td className="py-2.5 px-3 text-right font-mono text-[11px] text-[#565959] tabular-nums">
                              v{bundle.version}
                            </td>
                            <td className="py-2.5 px-5 text-right">
                              {bundle.status === 'available' ? (
                                <button
                                  onClick={() => onOpenClaimBundle(bundle)}
                                  disabled={shelters.length === 0}
                                  className="px-3 py-1 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-40 rounded-md whitespace-nowrap cursor-pointer"
                                >
                                  Claim
                                </button>
                              ) : (
                                <span className="text-[#565959]">Locked</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SheltersView({
  shelters,
  claims,
  onOpenAddShelter,
  onOpenEditShelter,
}: {
  shelters: Shelter[];
  claims: Claim[];
  onOpenAddShelter: () => void;
  onOpenEditShelter: (shelter: Shelter) => void;
}) {
  const [priorityFilter, setPriorityFilter] = useState<'all' | Shelter['priority']>('all');

  const filtered = useMemo(() => {
    if (priorityFilter === 'all') return shelters;
    return shelters.filter((s) => s.priority === priorityFilter);
  }, [shelters, priorityFilter]);

  return (
    <div className="space-y-5 animate-panel-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#E3E6E6] rounded-md">
          {(['all', 'critical', 'urgent', 'standard'] as const).map((level) => (
            <button
              key={level}
              onClick={() => setPriorityFilter(level)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                priorityFilter === level
                  ? 'bg-white text-[#0F1111] shadow-xs'
                  : 'text-[#565959] hover:text-[#0F1111]'
              }`}
            >
              {level === 'all' ? 'All priorities' : formatStatus(level)}
            </button>
          ))}
        </div>
        <button
          onClick={onOpenAddShelter}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add shelter
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {filtered.map((shelter) => {
          const openB = Math.max(0, shelter.blanketsNeeded - shelter.blanketsFulfilled - shelter.blanketsEnRoute);
          const openJ = Math.max(0, shelter.jacketsNeeded - shelter.jacketsFulfilled - shelter.jacketsEnRoute);
          const totalReq = Math.max(1, shelter.blanketsNeeded + shelter.jacketsNeeded);
          const fulfilledPct = Math.min(100, Math.round(((shelter.blanketsFulfilled + shelter.jacketsFulfilled) / totalReq) * 100));
          const enRoutePct = Math.min(100 - fulfilledPct, Math.round(((shelter.blanketsEnRoute + shelter.jacketsEnRoute) / totalReq) * 100));
          const activeClaims = claims.filter(
            (c) => c.shelterId === shelter.id && (c.status === 'claimed' || c.status === 'picked_up')
          );

          return (
            <section key={shelter.id} className="bg-white border border-[#D5D9D9] rounded-lg p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#0F1111]">{shelter.name}</h2>
                    <p className="text-xs text-[#565959] mt-0.5">
                      <span className={priorityLabelClass(shelter.priority)}>{formatStatus(shelter.priority)}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{shelter.neighborhood}</span>
                      <span aria-hidden="true"> · </span>
                      <span className="font-mono tabular-nums">rev {shelter.needRevision}</span>
                    </p>
                  </div>
                  <button
                    onClick={() => onOpenEditShelter(shelter)}
                    className="px-3 py-1.5 text-xs font-semibold text-[#007185] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Revise needs
                  </button>
                </div>

                <p className="text-xs text-[#565959] mt-2.5">{shelter.address} · {shelter.hours}</p>

                {shelter.lastNeedChangeNote && (
                  <p className="text-xs text-[#0F1111] bg-[#F7F8F8] border border-[#EAEDED] rounded-md px-3 py-2 mt-3">
                    {shelter.lastNeedChangeNote}
                  </p>
                )}

                <div className="mt-4">
                  <div className="flex justify-between text-[11px] text-[#565959] mb-1.5 font-mono tabular-nums">
                    <span>{fulfilledPct}% delivered · {enRoutePct}% en route</span>
                    <span>{activeClaims.length} active claims</span>
                  </div>
                  <div className="h-2 bg-[#EAEDED] rounded-full overflow-hidden flex">
                    <div className="bg-emerald-600 h-full" style={{ width: `${fulfilledPct}%` }} />
                    <div className="bg-[#007185] h-full" style={{ width: `${enRoutePct}%` }} />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-3 border-t border-[#EAEDED] text-xs">
                <div>
                  <p className="text-[#565959] text-[11px]">Open gap</p>
                  <p className="font-mono font-bold text-[#B12704] tabular-nums">
                    {openB}B · {openJ}J
                  </p>
                </div>
                <div>
                  <p className="text-[#565959] text-[11px]">En route</p>
                  <p className="font-mono font-bold text-[#007185] tabular-nums">
                    {shelter.blanketsEnRoute}B · {shelter.jacketsEnRoute}J
                  </p>
                </div>
                <div>
                  <p className="text-[#565959] text-[11px]">Delivered</p>
                  <p className="font-mono font-bold text-emerald-700 tabular-nums">
                    {shelter.blanketsFulfilled}B · {shelter.jacketsFulfilled}J
                  </p>
                </div>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function ClaimsView({
  claims,
  currentUid,
  onMarkPickedUp,
  onMarkDelivered,
  onOpenReroute,
  onReleaseClaim,
}: {
  claims: Claim[];
  currentUid: string;
  onMarkPickedUp: (claim: Claim) => Promise<void>;
  onMarkDelivered: (claim: Claim) => Promise<void>;
  onOpenReroute: (claim: Claim) => void;
  onReleaseClaim: (claim: Claim) => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'active' | 'review' | 'delivered' | 'released'>('all');

  const filtered = useMemo(() => {
    return claims.filter((c) => {
      if (filter === 'active') return c.status === 'claimed' || c.status === 'picked_up';
      if (filter === 'review') return c.needsReview && (c.status === 'claimed' || c.status === 'picked_up');
      if (filter === 'delivered') return c.status === 'delivered';
      if (filter === 'released') return c.status === 'released';
      return true;
    });
  }, [claims, filter]);

  return (
    <div className="space-y-5 animate-panel-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E3E6E6] rounded-md">
          {([
            ['all', 'All claims'],
            ['active', 'Active'],
            ['review', 'Needs review'],
            ['delivered', 'Delivered'],
            ['released', 'Released'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-white text-[#0F1111] shadow-xs'
                  : 'text-[#565959] hover:text-[#0F1111]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#565959] font-mono tabular-nums">{filtered.length} records</span>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-[#D5D9D9] rounded-lg p-12 text-center">
          <Truck className="w-7 h-7 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#0F1111]">No claims in this view</p>
          <p className="text-xs text-[#565959] mt-1">Claim any bundle from Overview or run the First-click demo.</p>
        </div>
      ) : (
        <div className="bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#D5D9D9] text-left text-[11px] font-semibold text-[#565959] bg-[#F7F8F8]">
                  <th className="py-2.5 px-5 font-semibold">Bundle</th>
                  <th className="py-2.5 px-3 font-semibold">Route</th>
                  <th className="py-2.5 px-3 font-semibold">Volunteer</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Units</th>
                  <th className="py-2.5 px-3 font-semibold">Progress</th>
                  <th className="py-2.5 px-3 font-semibold">Status</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEDED]">
                {filtered.map((claim) => {
                  const isMine = claim.volunteerUid === currentUid;
                  const isOpen = claim.status === 'claimed' || claim.status === 'picked_up';
                  return (
                    <tr key={claim.id} className={claim.needsReview && isOpen ? 'bg-amber-50/60' : 'hover:bg-[#F7F8F8]'}>
                      <td className="py-3 px-5">
                        <p className="font-semibold text-[#0F1111] whitespace-nowrap">{claim.bundleLabel}</p>
                        <p className="text-[11px] font-mono text-[#565959] tabular-nums">
                          rev {claim.shelterNeedRevisionAtClaim}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="text-[#0F1111] whitespace-nowrap">
                          {claim.collectionPointName} → {claim.shelterName}
                        </p>
                        {claim.note && <p className="text-[11px] text-[#565959] mt-0.5 max-w-[280px]">{claim.note}</p>}
                      </td>
                      <td className="py-3 px-3 text-[#565959] whitespace-nowrap">{claim.volunteerName}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F1111] whitespace-nowrap">
                        {claim.blanketCount}B · {claim.jacketCount}J
                      </td>
                      <td className="py-3 px-3">
                        <FulfillmentStage status={claim.status} />
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span className={claim.needsReview && isOpen ? 'text-[#C45500] font-semibold' : statusLabelClass(claim.status)}>
                          {claim.needsReview && isOpen ? 'Needs review' : formatStatus(claim.status)}
                        </span>
                      </td>
                      <td className="py-3 px-5 text-right">
                        {isOpen && isMine ? (
                          <div className="inline-flex items-center gap-1.5">
                            {claim.status === 'claimed' && (
                              <button
                                onClick={() => void onMarkPickedUp(claim)}
                                className="px-2.5 py-1 text-xs font-semibold text-[#007185] border border-[#D5D9D9] bg-white hover:bg-[#F7F8F8] rounded-md whitespace-nowrap cursor-pointer"
                              >
                                Picked up
                              </button>
                            )}
                            <button
                              onClick={() => void onMarkDelivered(claim)}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap cursor-pointer"
                            >
                              Deliver
                            </button>
                            <button
                              onClick={() => onOpenReroute(claim)}
                              className="px-2.5 py-1 text-xs font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md whitespace-nowrap cursor-pointer"
                            >
                              Reroute
                            </button>
                            <button
                              onClick={() => void onReleaseClaim(claim)}
                              className="px-2.5 py-1 text-xs font-medium text-[#B12704] bg-white border border-red-200 hover:bg-red-50 rounded-md whitespace-nowrap cursor-pointer"
                            >
                              Release
                            </button>
                          </div>
                        ) : (
                          <span className="text-[#565959]">
                            {isOpen ? 'Assigned' : 'Closed'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActivityView({ logs }: { logs: ActivityLog[] }) {
  const [filter, setFilter] = useState<'all' | 'conflicts' | 'claims' | 'revisions'>('all');

  const filtered = useMemo(() => {
    return logs.filter((entry) => {
      if (filter === 'conflicts') return entry.eventType === 'conflict_blocked';
      if (filter === 'claims') {
        return ['claim', 'pickup', 'deliver', 'release', 'reroute'].includes(entry.eventType);
      }
      if (filter === 'revisions') return entry.eventType === 'need_changed';
      return true;
    });
  }, [logs, filter]);

  return (
    <div className="space-y-5 animate-panel-fade">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E3E6E6] rounded-md">
          {([
            ['all', 'All events'],
            ['claims', 'Claims & deliveries'],
            ['conflicts', 'Blocked conflicts'],
            ['revisions', 'Shelter revisions'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-white text-[#0F1111] shadow-xs'
                  : 'text-[#565959] hover:text-[#0F1111]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#565959] font-mono tabular-nums">{filtered.length} entries</span>
      </div>

      <div className="bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <p className="p-10 text-center text-sm text-[#565959]">No events match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#D5D9D9] text-left text-[11px] font-semibold text-[#565959] bg-[#F7F8F8]">
                  <th className="py-2.5 px-5 font-semibold">Event</th>
                  <th className="py-2.5 px-3 font-semibold">Details</th>
                  <th className="py-2.5 px-3 font-semibold">Recorded by</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEDED]">
                {filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F7F8F8]">
                    <td className="py-2.5 px-5 whitespace-nowrap">
                      <span className={eventColorClass(entry.eventType)}>{eventLabel(entry.eventType)}</span>
                    </td>
                    <td className="py-2.5 px-3 text-[#0F1111]">{entry.summary}</td>
                    <td className="py-2.5 px-3 text-[#565959] whitespace-nowrap">{entry.actorName}</td>
                    <td className="py-2.5 px-5 text-right font-mono text-[#565959] whitespace-nowrap tabular-nums">
                      {formatRelativeTime(entry.createdAt?.toDate?.() || null)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
