import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Package,
  Plus,
  RotateCcw,
  ShieldCheck,
  Users,
  Zap,
} from 'lucide-react';
import { claimOrderTimed, formatClockMs } from '../lib/operations';
import { formatRelativeTime } from '../lib/validation';
import type {
  ActivityLog,
  Bundle,
  Claim,
  CollectionPoint,
  Shelter,
  TimedClaimOutcome,
} from '../types';

export function FirstClickDemoView({
  bundles,
  claims,
  shelters,
  points,
  activityLogs,
  currentActor,
  onCreateDemoOrders,
  onReleaseClaim,
  onNotify,
}: {
  bundles: Bundle[];
  claims: Claim[];
  shelters: Shelter[];
  points: CollectionPoint[];
  activityLogs: ActivityLog[];
  currentActor: { uid: string; displayName: string };
  onCreateDemoOrders: () => Promise<void>;
  onReleaseClaim: (claim: Claim) => Promise<void>;
  onNotify: (kind: 'success' | 'warning' | 'error', title: string, detail?: string) => void;
}) {
  const [accountAName, setAccountAName] = useState(`${currentActor.displayName} (Account A)`);
  const [accountBName, setAccountBName] = useState('Jordan Park (Account B)');
  const [selectedBundleId, setSelectedBundleId] = useState<string>('');
  const [selectedShelterId, setSelectedShelterId] = useState<string>('');
  const [outcomeA, setOutcomeA] = useState<TimedClaimOutcome | null>(null);
  const [outcomeB, setOutcomeB] = useState<TimedClaimOutcome | null>(null);
  const [clickMetaA, setClickMetaA] = useState<{ epochMs: number; perfMs: number; clock: string } | null>(null);
  const [clickMetaB, setClickMetaB] = useState<{ epochMs: number; perfMs: number; clock: string } | null>(null);
  const [nowPerfMs, setNowPerfMs] = useState<number>(() => performance.now());
  const [busyA, setBusyA] = useState(false);
  const [busyB, setBusyB] = useState(false);
  const [busyBoth, setBusyBoth] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [resetting, setResetting] = useState(false);

  const lockedSnapshotRef = useRef<{ bundleId: string; version: number } | null>(null);

  const orderedBundles = useMemo(() => {
    return [...bundles].sort((a, b) => {
      const aDemo = a.label.toLowerCase().includes('demo order') ? 0 : 1;
      const bDemo = b.label.toLowerCase().includes('demo order') ? 0 : 1;
      if (aDemo !== bDemo) return aDemo - bDemo;
      const aAvail = a.status === 'available' ? 0 : 1;
      const bAvail = b.status === 'available' ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return b.label.localeCompare(a.label);
    });
  }, [bundles]);

  const selectedBundle =
    orderedBundles.find((b) => b.id === selectedBundleId) || orderedBundles[0] || null;
  const selectedShelter =
    shelters.find((s) => s.id === selectedShelterId) || shelters[0] || null;

  useEffect(() => {
    if (!selectedBundle) return;
    if (selectedBundle.id !== selectedBundleId) {
      setSelectedBundleId(selectedBundle.id);
    }
    if (
      !lockedSnapshotRef.current ||
      lockedSnapshotRef.current.bundleId !== selectedBundle.id ||
      selectedBundle.status === 'available'
    ) {
      if (selectedBundle.status === 'available') {
        lockedSnapshotRef.current = { bundleId: selectedBundle.id, version: selectedBundle.version };
      }
    }
  }, [selectedBundle, selectedBundleId]);

  useEffect(() => {
    if (selectedShelter && selectedShelter.id !== selectedShelterId) {
      setSelectedShelterId(selectedShelter.id);
    }
  }, [selectedShelter, selectedShelterId]);

  const activeClaimForSelected = useMemo(() => {
    if (!selectedBundle || !selectedBundle.claimId) return null;
    return claims.find((c) => c.id === selectedBundle.claimId) || null;
  }, [claims, selectedBundle]);

  const raceLogs = useMemo(() => {
    return activityLogs
      .filter((l) => l.eventType === 'claim' || l.eventType === 'conflict_blocked' || l.eventType === 'release')
      .slice(0, 8);
  }, [activityLogs]);

  const clickGapMs = useMemo(() => {
    if (clickMetaA && clickMetaB) {
      return Math.max(0, Math.round(Math.abs(clickMetaB.perfMs - clickMetaA.perfMs)));
    }
    if (outcomeA && outcomeB) {
      return Math.max(0, Math.round(Math.abs(outcomeB.clickedAtMs - outcomeA.clickedAtMs)));
    }
    return null;
  }, [clickMetaA, clickMetaB, outcomeA, outcomeB]);

  const crossAccountGapMs = useMemo(() => {
    if (clickGapMs !== null) return null;
    const onlyOutcome = outcomeA || outcomeB;
    if (!onlyOutcome || onlyOutcome.status !== 'blocked') return null;
    const winnerTimeMs = activeClaimForSelected?.createdAt?.toMillis?.() ?? selectedBundle?.updatedAt?.toMillis?.() ?? null;
    if (!winnerTimeMs) return null;
    const delta = onlyOutcome.clickedAtMs - winnerTimeMs;
    return delta >= 0 ? Math.round(delta) : null;
  }, [clickGapMs, outcomeA, outcomeB, activeClaimForSelected, selectedBundle]);

  // Live ticking timer between the first click and second click
  useEffect(() => {
    const waitingForSecond = Boolean(clickMetaA) !== Boolean(clickMetaB) && crossAccountGapMs === null;
    if (!waitingForSecond) return;
    setNowPerfMs(performance.now());
    const id = window.setInterval(() => {
      setNowPerfMs(performance.now());
    }, 33);
    return () => window.clearInterval(id);
  }, [clickMetaA, clickMetaB, crossAccountGapMs]);

  const liveElapsedMs = useMemo(() => {
    if (crossAccountGapMs !== null) return null;
    if (clickMetaA && !clickMetaB) {
      return Math.max(0, Math.round(nowPerfMs - clickMetaA.perfMs));
    }
    if (clickMetaB && !clickMetaA) {
      return Math.max(0, Math.round(nowPerfMs - clickMetaB.perfMs));
    }
    return null;
  }, [clickMetaA, clickMetaB, nowPerfMs, crossAccountGapMs]);

  const settleGapMs = useMemo(() => {
    if (!outcomeA || !outcomeB) return null;
    return Math.max(0, Math.round(Math.abs(outcomeB.settledAtMs - outcomeA.settledAtMs)));
  }, [outcomeA, outcomeB]);

  const firstClickSide = useMemo<'A' | 'B' | 'tie' | null>(() => {
    if (clickMetaA && clickMetaB) {
      const diff = clickMetaB.perfMs - clickMetaA.perfMs;
      if (Math.abs(diff) < 1) return 'tie';
      return diff > 0 ? 'A' : 'B';
    }
    if (clickMetaA) return 'A';
    if (clickMetaB) return 'B';
    return null;
  }, [clickMetaA, clickMetaB]);

  const maxLatencyMs = useMemo(() => {
    return Math.max(outcomeA?.durationMs || 1, outcomeB?.durationMs || 1, 1);
  }, [outcomeA, outcomeB]);

  const timelineMetrics = useMemo(() => {
    if (!clickMetaA || !clickMetaB) return null;
    const basePerf = Math.min(clickMetaA.perfMs, clickMetaB.perfMs);
    const baseEpoch = Math.min(clickMetaA.epochMs, clickMetaB.epochMs);
    const startOffsetA = Math.max(0, clickMetaA.perfMs - basePerf);
    const startOffsetB = Math.max(0, clickMetaB.perfMs - basePerf);
    const endOffsetA = outcomeA ? Math.max(startOffsetA + 1, outcomeA.settledAtMs - baseEpoch) : startOffsetA;
    const endOffsetB = outcomeB ? Math.max(startOffsetB + 1, outcomeB.settledAtMs - baseEpoch) : startOffsetB;
    const totalSpan = Math.max(endOffsetA, endOffsetB, startOffsetA, startOffsetB, 1);
    return { startOffsetA, startOffsetB, endOffsetA, endOffsetB, totalSpan };
  }, [clickMetaA, clickMetaB, outcomeA, outcomeB]);

  function formatGap(ms: number): string {
    if (ms < 1000) return `${ms.toLocaleString()} ms`;
    return `${(ms / 1000).toFixed(2)} s`;
  }

  function resetTiming() {
    setOutcomeA(null);
    setOutcomeB(null);
    setClickMetaA(null);
    setClickMetaB(null);
  }

  function handleSelectOrder(bundle: Bundle) {
    setSelectedBundleId(bundle.id);
    resetTiming();
    lockedSnapshotRef.current = { bundleId: bundle.id, version: bundle.version };
  }

  async function handleSingleAttempt(side: 'A' | 'B') {
    if (!selectedBundle || !selectedShelter) return;
    const label = side === 'A' ? accountAName.trim() || 'Account A' : accountBName.trim() || 'Account B';

    const raceVersion =
      lockedSnapshotRef.current && lockedSnapshotRef.current.bundleId === selectedBundle.id
        ? lockedSnapshotRef.current.version
        : selectedBundle.version;

    const targetSnapshot: Bundle = {
      ...selectedBundle,
      version: raceVersion,
    };

    const epochMs = Date.now();
    const perfMs = performance.now();
    const meta = { epochMs, perfMs, clock: formatClockMs(epochMs) };

    if (side === 'A') {
      setClickMetaA(meta);
      setOutcomeA(null);
      setBusyA(true);
    } else {
      setClickMetaB(meta);
      setOutcomeB(null);
      setBusyB(true);
    }

    try {
      const outcome = await claimOrderTimed(currentActor, side, label, targetSnapshot, selectedShelter.id);
      if (side === 'A') setOutcomeA(outcome);
      else setOutcomeB(outcome);

      if (outcome.status === 'won') {
        onNotify('success', `${label} claimed ${selectedBundle.label}`, `Committed first at ${outcome.clickedAtClock} (v${outcome.newVersion}).`);
      } else {
        onNotify('warning', `${label} blocked`, `${selectedBundle.label} was already claimed first.`);
      }
    } finally {
      if (side === 'A') setBusyA(false);
      else setBusyB(false);
    }
  }

  async function handleFireBothAtOnce() {
    if (!selectedBundle || !selectedShelter) return;
    if (selectedBundle.status !== 'available') {
      onNotify('warning', 'Order already locked', 'Reset this order or choose another available demo order.');
      return;
    }

    setBusyBoth(true);
    setBusyA(true);
    setBusyB(true);
    resetTiming();

    const snapshot: Bundle = { ...selectedBundle };
    const labelA = accountAName.trim() || 'Account A';
    const labelB = accountBName.trim() || 'Account B';
    const burstEpoch = Date.now();
    const burstPerf = performance.now();
    const burstClock = formatClockMs(burstEpoch);
    setClickMetaA({ epochMs: burstEpoch, perfMs: burstPerf, clock: burstClock });
    setClickMetaB({ epochMs: burstEpoch, perfMs: burstPerf, clock: burstClock });

    try {
      const [resA, resB] = await Promise.all([
        claimOrderTimed(currentActor, 'A', labelA, snapshot, selectedShelter.id),
        claimOrderTimed(currentActor, 'B', labelB, snapshot, selectedShelter.id),
      ]);
      setOutcomeA(resA);
      setOutcomeB(resB);

      const winner = resA.status === 'won' ? resA : resB.status === 'won' ? resB : null;
      const loser = resA.status === 'blocked' ? resA : resB.status === 'blocked' ? resB : null;

      if (winner && loser) {
        onNotify(
          'success',
          `${winner.accountLabel} won the order`,
          `${loser.accountLabel} was rejected atomically — zero double-claims.`
        );
      }
    } finally {
      setBusyA(false);
      setBusyB(false);
      setBusyBoth(false);
    }
  }

  async function handleResetOrder() {
    if (!activeClaimForSelected) return;
    setResetting(true);
    try {
      await onReleaseClaim(activeClaimForSelected);
      resetTiming();
      if (selectedBundle) {
        lockedSnapshotRef.current = {
          bundleId: selectedBundle.id,
          version: selectedBundle.version + 1,
        };
      }
    } finally {
      setResetting(false);
    }
  }

  async function handleCreateDemos() {
    setLoadingDemo(true);
    try {
      await onCreateDemoOrders();
      resetTiming();
    } finally {
      setLoadingDemo(false);
    }
  }

  const canReset =
    selectedBundle &&
    selectedBundle.status !== 'available' &&
    selectedBundle.status !== 'delivered' &&
    activeClaimForSelected &&
    activeClaimForSelected.volunteerUid === currentActor.uid;

  return (
    <div className="space-y-5 animate-panel-fade">
      {/* Command Header */}
      <section className="bg-white border border-[#D5D9D9] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0F1111]">
            First-click wins transaction monitor
          </h2>
          <p className="text-xs text-[#565959] mt-1 max-w-2xl leading-relaxed">
            Test two volunteer accounts racing for the same demo order. Whichever transaction commits first locks the order version; the second request is blocked immediately with zero double-allocation.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => void handleCreateDemos()}
            disabled={loadingDemo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {loadingDemo ? 'Creating…' : 'Create 3 demo orders'}
          </button>
          <button
            onClick={() => void handleFireBothAtOnce()}
            disabled={!selectedBundle || !selectedShelter || selectedBundle.status !== 'available' || busyBoth}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-50 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" />
            {busyBoth ? 'Racing both…' : 'Fire both at once'}
          </button>
        </div>
      </section>

      {orderedBundles.length === 0 || points.length === 0 ? (
        <div className="bg-white border border-[#D5D9D9] rounded-lg p-12 text-center">
          <Package className="w-8 h-8 text-slate-300 mx-auto mb-3" />
          <p className="text-base font-semibold text-[#0F1111]">No demo orders available</p>
          <p className="text-sm text-[#565959] mt-1 mb-5">
            Create 3 live Firestore demo orders to test concurrent claiming.
          </p>
          <button
            onClick={() => void handleCreateDemos()}
            disabled={loadingDemo}
            className="px-4 py-2.5 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-50 rounded-md cursor-pointer"
          >
            {loadingDemo ? 'Creating…' : 'Create 3 demo orders'}
          </button>
        </div>
      ) : (
        <>
          {/* Order Selection Grid */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-[#0F1111]">1. Select order to test</h3>
              {shelters.length > 0 && (
                <div className="flex items-center gap-2 text-xs text-[#565959]">
                  <span>Destination shelter:</span>
                  <select
                    value={selectedShelter?.id || ''}
                    onChange={(e) => setSelectedShelterId(e.target.value)}
                    className="px-2.5 py-1 text-xs text-[#0F1111] bg-white border border-[#D5D9D9] rounded-md focus:outline-none focus:border-[#007185]"
                  >
                    {shelters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.priority})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {orderedBundles.slice(0, 6).map((bundle) => {
                const isSelected = selectedBundle?.id === bundle.id;
                const isAvail = bundle.status === 'available';
                return (
                  <button
                    key={bundle.id}
                    type="button"
                    onClick={() => handleSelectOrder(bundle)}
                    className={`text-left p-4 rounded-lg border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white border-[#007185] ring-1 ring-[#007185]'
                        : 'bg-white border-[#D5D9D9] hover:border-[#888C8C]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-display text-sm font-semibold text-[#0F1111]">
                        {bundle.label}
                      </span>
                      <span className="font-mono text-xs text-[#565959] tabular-nums">
                        v{bundle.version}
                      </span>
                    </div>
                    <p className="text-xs text-[#565959] mt-1 truncate">
                      {bundle.collectionPointName}
                    </p>
                    <div className="mt-3 pt-2.5 border-t border-[#EAEDED] flex items-center justify-between text-xs">
                      <span className="font-mono tabular-nums text-[#0F1111]">
                        {bundle.blanketCount}B · {bundle.jacketCount}J
                      </span>
                      <span
                        className={
                          isAvail
                            ? 'text-emerald-700 font-semibold'
                            : 'text-[#B12704] font-medium truncate max-w-[145px]'
                        }
                      >
                        {isAvail ? 'Available' : `Claimed · ${bundle.claimedByName || 'Locked'}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Side-by-side Race Console */}
          {selectedBundle && (
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xs font-semibold text-[#0F1111]">
                  2. Trigger claims from both accounts
                </h3>
                <div className="flex items-center gap-3 text-xs">
                  {clickGapMs !== null ? (
                    <span className="font-mono font-semibold text-[#007185] tabular-nums">
                      Time between clicks: {formatGap(clickGapMs)}
                    </span>
                  ) : crossAccountGapMs !== null ? (
                    <span className="font-mono font-semibold text-[#007185] tabular-nums">
                      After prior claim: {formatGap(crossAccountGapMs)}
                    </span>
                  ) : liveElapsedMs !== null ? (
                    <span className="font-mono font-semibold text-[#C45500] tabular-nums">
                      Since first click: {formatGap(liveElapsedMs)}
                    </span>
                  ) : null}
                  {canReset && (
                    <button
                      onClick={() => void handleResetOrder()}
                      disabled={resetting}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {resetting ? 'Resetting…' : 'Reset order'}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Account A */}
                <div
                  className={`rounded-lg border overflow-hidden ${
                    outcomeA?.status === 'won'
                      ? 'bg-emerald-50/60 border-emerald-500'
                      : outcomeA?.status === 'blocked'
                      ? 'bg-red-50/50 border-red-400'
                      : 'bg-white border-[#D5D9D9]'
                  }`}
                >
                  <div className="px-5 py-3 bg-[#232F3E] text-white flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold">Account A</span>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {selectedBundle.label} · v{selectedBundle.version}
                    </span>
                  </div>
                  <div className="p-5">
                    <label className="block text-xs font-medium text-[#565959] mb-1">Volunteer label</label>
                    <input
                      value={accountAName}
                      onChange={(e) => setAccountAName(e.target.value)}
                      maxLength={80}
                      className="w-full px-3 py-2 text-sm text-[#0F1111] bg-white border border-[#D5D9D9] rounded-md mb-4 focus:outline-none focus:border-[#007185]"
                    />

                    <button
                      onClick={() => void handleSingleAttempt('A')}
                      disabled={busyA || busyBoth || !selectedShelter}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                    >
                      {busyA ? 'Committing transaction…' : `Claim ${selectedBundle.label} (Account A)`}
                    </button>

                    {outcomeA && (
                      <div className="mt-4 pt-4 border-t border-[#D5D9D9] space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              outcomeA.status === 'won' ? 'text-emerald-800' : 'text-red-800'
                            }`}
                          >
                            {outcomeA.status === 'won' ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <AlertTriangle className="w-4 h-4" />
                            )}
                            {outcomeA.status === 'won' ? 'Winner — Committed first' : 'Blocked — Lost race'}
                          </span>
                          <span className="font-mono text-[#0F1111] font-medium tabular-nums">
                            {outcomeA.durationMs} ms
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={outcomeA.status === 'won' ? 'h-full bg-emerald-600' : 'h-full bg-red-600'}
                            style={{ width: `${Math.max(12, Math.round((outcomeA.durationMs / maxLatencyMs) * 100))}%` }}
                          />
                        </div>
                        <p className="font-mono text-[11px] text-[#565959] tabular-nums">
                          Clicked {outcomeA.clickedAtClock} · Settled {formatClockMs(outcomeA.settledAtMs)}
                        </p>
                        <p className="text-[#0F1111] leading-relaxed">{outcomeA.message}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* Account B */}
                <div
                  className={`rounded-lg border overflow-hidden ${
                    outcomeB?.status === 'won'
                      ? 'bg-emerald-50/60 border-emerald-500'
                      : outcomeB?.status === 'blocked'
                      ? 'bg-red-50/50 border-red-400'
                      : 'bg-white border-[#D5D9D9]'
                  }`}
                >
                  <div className="px-5 py-3 bg-[#131921] text-white flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold">Account B</span>
                    <span className="font-mono text-xs text-slate-300 tabular-nums">
                      {selectedBundle.label} · v{selectedBundle.version}
                    </span>
                  </div>
                  <div className="p-5">
                    <label className="block text-xs font-medium text-[#565959] mb-1">Second volunteer label</label>
                    <input
                      value={accountBName}
                      onChange={(e) => setAccountBName(e.target.value)}
                      maxLength={80}
                      className="w-full px-3 py-2 text-sm text-[#0F1111] bg-white border border-[#D5D9D9] rounded-md mb-4 focus:outline-none focus:border-[#007185]"
                    />

                    <button
                      onClick={() => void handleSingleAttempt('B')}
                      disabled={busyB || busyBoth || !selectedShelter}
                      className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#232F3E] hover:bg-[#131921] disabled:opacity-50 rounded-md transition-colors cursor-pointer"
                    >
                      {busyB ? 'Committing transaction…' : `Claim ${selectedBundle.label} (Account B)`}
                    </button>

                    {outcomeB && (
                      <div className="mt-4 pt-4 border-t border-[#D5D9D9] space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1.5 font-semibold ${
                              outcomeB.status === 'won' ? 'text-emerald-800' : 'text-red-800'
                            }`}
                          >
                            {outcomeB.status === 'won' ? (
                              <CheckCircle2 className="w-4 h-4" />
                            ) : (
                              <AlertTriangle className="w-4 h-4" />
                            )}
                            {outcomeB.status === 'won' ? 'Winner — Committed first' : 'Blocked — Lost race'}
                          </span>
                          <span className="font-mono text-[#0F1111] font-medium tabular-nums">
                            {outcomeB.durationMs} ms
                          </span>
                        </div>
                        <div className="h-1.5 bg-slate-200 rounded-full overflow-hidden">
                          <div
                            className={outcomeB.status === 'won' ? 'h-full bg-emerald-600' : 'h-full bg-red-600'}
                            style={{ width: `${Math.max(12, Math.round((outcomeB.durationMs / maxLatencyMs) * 100))}%` }}
                          />
                        </div>
                        <p className="font-mono text-[11px] text-[#565959] tabular-nums">
                          Clicked {outcomeB.clickedAtClock} · Settled {formatClockMs(outcomeB.settledAtMs)}
                        </p>
                        <p className="text-[#0F1111] leading-relaxed">{outcomeB.message}</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Dedicated Time Between Clicks Comparison Panel */}
              <div className="bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
                <div className="px-5 py-3 bg-[#F7F8F8] border-b border-[#D5D9D9] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#007185]" />
                    <h4 className="font-display text-xs font-bold text-[#0F1111]">
                      Time between both clicks
                    </h4>
                  </div>
                  <span className="font-mono text-[11px] text-[#565959] tabular-nums">
                    {clickGapMs !== null
                      ? firstClickSide === 'tie'
                        ? 'Simultaneous dispatch'
                        : `Account ${firstClickSide} clicked first`
                      : crossAccountGapMs !== null
                      ? 'Compared against prior winner'
                      : liveElapsedMs !== null
                      ? `Waiting for Account ${clickMetaA ? 'B' : 'A'} click`
                      : 'Ready to measure'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#EAEDED]">
                  <div className="p-4 sm:px-5">
                    <p className="text-[11px] font-medium text-[#565959]">Click-to-click gap</p>
                    <p
                      className={`font-mono text-2xl font-bold mt-1 tabular-nums ${
                        clickGapMs !== null || crossAccountGapMs !== null
                          ? 'text-[#0F1111]'
                          : liveElapsedMs !== null
                          ? 'text-[#C45500]'
                          : 'text-[#888C8C]'
                      }`}
                    >
                      {clickGapMs !== null
                        ? formatGap(clickGapMs)
                        : crossAccountGapMs !== null
                        ? formatGap(crossAccountGapMs)
                        : liveElapsedMs !== null
                        ? formatGap(liveElapsedMs)
                        : '—'}
                    </p>
                    <p className="text-[11px] text-[#565959] mt-1 font-mono tabular-nums">
                      {clickGapMs !== null
                        ? clickGapMs >= 1000
                          ? `${clickGapMs.toLocaleString()} ms total gap`
                          : firstClickSide === 'tie'
                          ? 'Both fired in same ms'
                          : `Account ${firstClickSide === 'A' ? 'B' : 'A'} clicked ${clickGapMs.toLocaleString()} ms later`
                        : crossAccountGapMs !== null
                        ? `${crossAccountGapMs.toLocaleString()} ms after prior winner`
                        : liveElapsedMs !== null
                        ? 'Live timer running…'
                        : 'Click Account A & B to time'}
                    </p>
                  </div>

                  <div className="p-4 sm:px-5">
                    <p className="text-[11px] font-medium text-[#565959]">Commit-to-commit gap</p>
                    <p className="font-mono text-2xl font-bold text-[#0F1111] mt-1 tabular-nums">
                      {settleGapMs !== null ? formatGap(settleGapMs) : '—'}
                    </p>
                    <p className="text-[11px] text-[#565959] mt-1 font-mono tabular-nums">
                      {outcomeA && outcomeB
                        ? `A: ${outcomeA.durationMs} ms · B: ${outcomeB.durationMs} ms`
                        : outcomeA
                        ? `A settled in ${outcomeA.durationMs} ms`
                        : outcomeB
                        ? `B settled in ${outcomeB.durationMs} ms`
                        : 'Transaction settlement delta'}
                    </p>
                  </div>

                  <div className="p-4 sm:px-5 space-y-1.5">
                    <p className="text-[11px] font-medium text-[#565959]">Exact click clocks</p>
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-[#565959]">Account A</span>
                      <span className="font-mono font-semibold text-[#0F1111] tabular-nums">
                        {clickMetaA ? clickMetaA.clock : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="text-[#565959]">Account B</span>
                      <span className="font-mono font-semibold text-[#0F1111] tabular-nums">
                        {clickMetaB ? clickMetaB.clock : '—'}
                      </span>
                    </div>
                  </div>
                </div>

                {timelineMetrics && (
                  <div className="px-5 py-4 border-t border-[#EAEDED] bg-[#FAFAFA] space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-[#565959] font-mono tabular-nums">
                      <span>0 ms (first click)</span>
                      <span>
                        Window: {formatGap(Math.round(timelineMetrics.totalSpan))}
                      </span>
                    </div>
                    {([
                      {
                        label: 'Account A',
                        start: timelineMetrics.startOffsetA,
                        end: timelineMetrics.endOffsetA,
                        outcome: outcomeA,
                      },
                      {
                        label: 'Account B',
                        start: timelineMetrics.startOffsetB,
                        end: timelineMetrics.endOffsetB,
                        outcome: outcomeB,
                      },
                    ] as const).map((row) => {
                      const leftPct = Math.min(96, (row.start / timelineMetrics.totalSpan) * 100);
                      const widthPct = Math.max(
                        3,
                        Math.min(100 - leftPct, ((row.end - row.start) / timelineMetrics.totalSpan) * 100)
                      );
                      const barCls =
                        row.outcome?.status === 'won'
                          ? 'bg-emerald-600'
                          : row.outcome?.status === 'blocked'
                          ? 'bg-red-600'
                          : 'bg-[#FF9900]';
                      return (
                        <div key={row.label} className="grid grid-cols-[74px_1fr_76px] items-center gap-3 text-[11px]">
                          <span className="font-semibold text-[#0F1111] whitespace-nowrap">{row.label}</span>
                          <div className="relative h-2.5 bg-[#E3E6E6] rounded-full overflow-hidden">
                            <div
                              className={`absolute top-0 bottom-0 rounded-full ${barCls}`}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            />
                          </div>
                          <span className="font-mono text-right text-[#565959] tabular-nums whitespace-nowrap">
                            +{formatGap(Math.round(row.start))}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedBundle.status !== 'available' && !outcomeA && !outcomeB && (
                <div className="bg-amber-50 border border-amber-300 rounded-lg px-4 py-3 text-xs text-amber-950">
                  <strong className="font-semibold">{selectedBundle.label}</strong> is currently locked by{' '}
                  <strong className="font-semibold">{selectedBundle.claimedByName}</strong> (v{selectedBundle.version}). Clicking Claim triggers a live conflict rejection.
                </div>
              )}
            </section>
          )}

          {/* Bottom Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-5 bg-white border border-[#D5D9D9] rounded-lg p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#232F3E]">
                <Users className="w-4 h-4" />
                <h3 className="font-display text-sm font-semibold text-[#0F1111]">
                  Test across two real Google accounts
                </h3>
              </div>
              <ol className="space-y-2 text-xs text-[#565959] leading-relaxed list-decimal list-inside">
                <li>Open this URL in an incognito window or second browser profile.</li>
                <li>Sign in with a different Google account and open <strong className="font-semibold text-[#0F1111]">First-click demo</strong>.</li>
                <li>Select the same available demo order in both windows.</li>
                <li>Click Claim quickly—only the first commit succeeds, and the second window immediately receives the blocked conflict message.</li>
              </ol>
              <div className="pt-2 border-t border-[#EAEDED] flex items-center gap-2 text-xs text-[#565959]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#007185] shrink-0" />
                <span>Optimistic locking enforced inside atomic Firestore transactions.</span>
              </div>
            </section>

            <section className="lg:col-span-7 bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D5D9D9] bg-[#F7F8F8] flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-[#0F1111]">
                  Live race &amp; conflict ledger
                </h3>
                <span className="font-mono text-xs text-[#565959] tabular-nums">
                  {raceLogs.length} events
                </span>
              </div>
              <div className="divide-y divide-[#EAEDED]">
                {raceLogs.map((log) => (
                  <div key={log.id} className="px-5 py-3 text-xs flex items-start justify-between gap-4 hover:bg-[#F7F8F8]/70">
                    <div className="min-w-0">
                      <span
                        className={
                          log.eventType === 'conflict_blocked'
                            ? 'text-red-700 font-semibold'
                            : log.eventType === 'claim'
                            ? 'text-emerald-700 font-semibold'
                            : 'text-[#565959] font-semibold'
                        }
                      >
                        {log.eventType === 'conflict_blocked'
                          ? 'Blocked'
                          : log.eventType === 'claim'
                          ? 'Committed'
                          : 'Reset'}
                      </span>
                      <span className="text-slate-300 mx-1.5">·</span>
                      <span className="text-[#0F1111]">{log.summary}</span>
                    </div>
                    <span className="font-mono text-[#565959] whitespace-nowrap shrink-0 tabular-nums">
                      {formatRelativeTime(log.createdAt?.toDate?.() || null)}
                    </span>
                  </div>
                ))}
                {raceLogs.length === 0 && (
                  <p className="px-5 py-8 text-center text-xs text-[#565959]">
                    No race events recorded yet.
                  </p>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
