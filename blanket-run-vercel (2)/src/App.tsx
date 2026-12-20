import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import {
  Activity,
  Building2,
  ClipboardList,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Plus,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { auth, db, googleProvider, handleFirestoreError, OperationType, ORG_SCOPE } from './lib/firebase';
import {
  checkSeeded,
  claimBundleAtomic,
  createBundleAndRestock,
  createCollectionPoint,
  createDemoOrdersBatch,
  createShelter,
  ensureUserProfile,
  markClaimDelivered,
  markClaimPickedUp,
  releaseClaimAtomic,
  rerouteClaimAtomic,
  runConcurrentClaimRaceTest,
  seedStarterData,
  updateShelterNeedsAtomic,
  updateUserVehicle,
} from './lib/operations';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import {
  AddHubModal,
  AddShelterModal,
  ClaimBundleModal,
  EditShelterNeedModal,
  LogBundleModal,
  ProfileModal,
  RerouteClaimModal,
} from './components/DashboardWidgets';
import {
  ActivityView,
  ClaimsView,
  CollectionPointsView,
  OverviewView,
  SheltersView,
} from './components/WorkspaceViews';
import { FirstClickDemoView } from './components/FirstClickDemoView';
import { ThemeToggle } from './components/ThemeToggle';
import { useTheme } from './hooks/useTheme';
import type {
  ActivityLog,
  AppView,
  Bundle,
  Claim,
  CollectionPoint,
  RaceTestResult,
  Shelter,
  ToastNotice,
  UserProfile,
} from './types';

const NAV_ITEMS: { id: AppView; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'demo', label: 'First-click demo', icon: Zap },
  { id: 'points', label: 'Collection points', icon: Package },
  { id: 'shelters', label: 'Shelter requests', icon: Building2 },
  { id: 'claims', label: 'Volunteer claims', icon: ClipboardList },
  { id: 'activity', label: 'Activity log', icon: Activity },
];

function BlanketRunApp() {
  const { theme, toggleTheme } = useTheme();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [view, setView] = useState<AppView>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [points, setPoints] = useState<CollectionPoint[]>([]);
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [shelters, setShelters] = useState<Shelter[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [isSeeded, setIsSeeded] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [raceResult, setRaceResult] = useState<RaceTestResult | null>(null);
  const [raceRunning, setRaceRunning] = useState(false);

  // Modals
  const [showAddHub, setShowAddHub] = useState(false);
  const [logBundleDefaultPoint, setLogBundleDefaultPoint] = useState<string | undefined | null>(null);
  const [showAddShelter, setShowAddShelter] = useState(false);
  const [claimingBundle, setClaimingBundle] = useState<Bundle | null>(null);
  const [editingShelter, setEditingShelter] = useState<Shelter | null>(null);
  const [reroutingClaim, setReroutingClaim] = useState<Claim | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const pushToast = useCallback((kind: ToastNotice['kind'], title: string, detail?: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, title, detail }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5200);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const p = await ensureUserProfile(nextUser);
          setProfile(p);
          const seeded = await checkSeeded();
          setIsSeeded(seeded);
        } catch (err) {
          console.error('Failed to load user profile:', err);
        }
      } else {
        setProfile(null);
        setPoints([]);
        setBundles([]);
        setShelters([]);
        setClaims([]);
        setActivityLogs([]);
        setDataLoaded(false);
        setIsSeeded(true);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const uid = user?.uid;

  useEffect(() => {
    if (!authReady || !uid) return;

    const pointsQ = query(
      collection(db, 'collectionPoints'),
      where('orgScope', '==', ORG_SCOPE),
      limit(50)
    );
    const bundlesQ = query(
      collection(db, 'bundles'),
      where('orgScope', '==', ORG_SCOPE),
      limit(120)
    );
    const sheltersQ = query(
      collection(db, 'shelters'),
      where('orgScope', '==', ORG_SCOPE),
      limit(50)
    );
    const claimsQ = query(
      collection(db, 'claims'),
      where('orgScope', '==', ORG_SCOPE),
      limit(120)
    );
    const logsQ = query(
      collection(db, 'activityLogs'),
      where('orgScope', '==', ORG_SCOPE),
      orderBy('createdAt', 'desc'),
      limit(60)
    );

    const unsubPoints = onSnapshot(
      pointsQ,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CollectionPoint)
          .sort((a, b) => a.name.localeCompare(b.name));
        setPoints(list);
        setDataLoaded(true);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'collectionPoints')
    );

    const unsubBundles = onSnapshot(
      bundlesQ,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Bundle)
          .sort((a, b) => a.label.localeCompare(b.label));
        setBundles(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bundles')
    );

    const unsubShelters = onSnapshot(
      sheltersQ,
      (snap) => {
        const order = { critical: 0, urgent: 1, standard: 2 };
        const list = snap.docs
          .map((d) => d.data() as Shelter)
          .sort((a, b) => order[a.priority] - order[b.priority] || a.name.localeCompare(b.name));
        setShelters(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'shelters')
    );

    const unsubClaims = onSnapshot(
      claimsQ,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Claim)
          .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
        setClaims(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'claims')
    );

    let unsubLogsFallback: (() => void) | null = null;
    const unsubLogs = onSnapshot(
      logsQ,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ActivityLog);
        setActivityLogs(list);
      },
      () => {
        // Fallback query if composite index is still initializing
        const simpleLogsQ = query(
          collection(db, 'activityLogs'),
          where('orgScope', '==', ORG_SCOPE),
          limit(60)
        );
        unsubLogsFallback = onSnapshot(
          simpleLogsQ,
          (snap) => {
            const list = snap.docs
              .map((d) => d.data() as ActivityLog)
              .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
            setActivityLogs(list);
          },
          (fallbackErr) => handleFirestoreError(fallbackErr, OperationType.LIST, 'activityLogs')
        );
      }
    );

    return () => {
      unsubPoints();
      unsubBundles();
      unsubShelters();
      unsubClaims();
      unsubLogs();
      if (unsubLogsFallback) unsubLogsFallback();
    };
  }, [authReady, uid]);

  const actor = {
    uid: user?.uid || '',
    displayName: profile?.displayName || user?.displayName || user?.email?.split('@')[0] || 'Volunteer',
  };

  async function handleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked.');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  async function handleSeedStarter() {
    if (!actor.uid) return;
    setSeeding(true);
    try {
      const didSeed = await seedStarterData(actor);
      setIsSeeded(true);
      pushToast(
        'success',
        didSeed ? 'Starter inventory loaded' : 'Inventory already initialized',
        didSeed ? '3 hubs, 5 claimable bundles, and 3 shelter requests are live.' : undefined
      );
    } catch (err) {
      pushToast('error', 'Could not load starter data', err instanceof Error ? err.message : undefined);
    } finally {
      setSeeding(false);
    }
  }

  async function handleRunRaceTest(bundle: Bundle, shelterId: string) {
    setRaceRunning(true);
    try {
      const result = await runConcurrentClaimRaceTest(actor, bundle, shelterId);
      setRaceResult(result);
      pushToast(
        'warning',
        'Concurrent claim test complete',
        `${result.winnerAttempt} · ${result.blockedAttempt} (v${result.finalVersion}).`
      );
    } catch (err) {
      pushToast('error', 'Race test failed', err instanceof Error ? err.message : undefined);
    } finally {
      setRaceRunning(false);
    }
  }

  const flaggedClaimCount = claims.filter(
    (c) => c.needsReview && (c.status === 'claimed' || c.status === 'picked_up')
  ).length;

  const viewTitleMap: Record<AppView, string> = {
    overview: 'Overview',
    demo: 'First-click demo',
    points: 'Collection points',
    shelters: 'Shelter requests',
    claims: 'Volunteer claims',
    activity: 'Activity log',
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F0F2F2] flex items-center justify-center">
        <div className="text-sm text-[#565959]">Loading Blanket Run…</div>
      </div>
    );
  }

  if (!user) {
    return (
      <LandingPage
        onSignIn={handleSignIn}
        signingIn={signingIn}
        authError={authError}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  const showSeedBanner = dataLoaded && points.length === 0 && shelters.length === 0 && !isSeeded;

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#131921] text-slate-200 border-r border-[#232F3E]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
          Blanket Run
        </span>
        <button
          onClick={() => setMobileMenuOpen(false)}
          aria-label="Close menu"
          className="lg:hidden p-1.5 text-slate-300 hover:bg-white/10 rounded-md"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = view === id;
          return (
            <button
              key={id}
              onClick={() => {
                setView(id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#232F3E] text-[#FF9900]'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <span className="inline-flex items-center gap-2.5">
                <Icon className="w-4 h-4 shrink-0" />
                {label}
              </span>
              {id === 'claims' && flaggedClaimCount > 0 && (
                <span className="font-mono text-xs font-semibold text-[#FF9900] tabular-nums">
                  {flaggedClaimCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-white/10 space-y-1">
        <button
          onClick={() => setShowProfileModal(true)}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-left rounded-md hover:bg-white/5 transition-colors cursor-pointer"
        >
          <div className="w-8 h-8 rounded-full bg-[#232F3E] text-[#FF9900] flex items-center justify-center shrink-0">
            <UserIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{actor.displayName}</p>
            <p className="text-[11px] text-slate-400 truncate">
              {profile?.role === 'coordinator' ? 'Coordinator' : 'Volunteer'}
            </p>
          </div>
        </button>
        <button
          onClick={() => void handleSignOut()}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white hover:bg-white/5 rounded-md transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F0F2F2] text-[#0F1111] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[244px] shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-[260px] max-w-[82vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 h-16 bg-white border-b border-[#D5D9D9] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-2 text-[#0F1111] hover:bg-[#F0F2F2] rounded-md cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#565959]">Dispatch</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <h1 className="font-display text-base font-bold text-[#0F1111] truncate">
                {viewTitleMap[view]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle theme={theme} onToggle={toggleTheme} variant="surface" />
            {view !== 'demo' && (
              <button
                onClick={() => setView('demo')}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 text-[#C45500]" />
                First-click demo
              </button>
            )}
            {points.length > 0 && (
              <button
                onClick={() => setLogBundleDefaultPoint(points[0]?.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Log donation
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-[1260px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
          {showSeedBanner && (
            <section className="bg-white border border-[#D5D9D9] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-md bg-[#232F3E] text-[#FF9900] flex items-center justify-center shrink-0">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-[#0F1111]">
                    Start with sample neighborhood hubs and shelter requests
                  </h2>
                  <p className="text-sm text-[#565959] mt-0.5">
                    Load 3 collection points, 5 sealed blanket &amp; jacket bundles, and 3 nearby shelters—or add your own from scratch.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  onClick={() => setShowAddHub(true)}
                  className="px-3.5 py-2 text-sm font-medium text-[#0F1111] bg-white border border-[#D5D9D9] hover:bg-[#F7F8F8] rounded-md whitespace-nowrap cursor-pointer"
                >
                  Add blank hub
                </button>
                <button
                  onClick={() => void handleSeedStarter()}
                  disabled={seeding}
                  className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
                >
                  {seeding ? 'Loading…' : 'Load sample inventory'}
                </button>
              </div>
            </section>
          )}

          {!dataLoaded ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-[#D5D9D9] rounded-lg animate-pulse" />
              <div className="h-72 bg-white border border-[#D5D9D9] rounded-lg animate-pulse" />
            </div>
          ) : (
            <>
              {view === 'overview' && (
                <OverviewView
                  points={points}
                  bundles={bundles}
                  shelters={shelters}
                  claims={claims}
                  activityLogs={activityLogs}
                  currentUid={actor.uid}
                  raceResult={raceResult}
                  raceRunning={raceRunning}
                  onNavigate={setView}
                  onOpenClaimBundle={setClaimingBundle}
                  onOpenEditShelter={setEditingShelter}
                  onOpenLogBundle={(ptId) => setLogBundleDefaultPoint(ptId ?? points[0]?.id ?? '')}
                  onRunRaceTest={handleRunRaceTest}
                  onOpenReroute={setReroutingClaim}
                  onReleaseClaim={async (claim) => {
                    try {
                      await releaseClaimAtomic(actor, claim, 'Released from mid-route alert');
                      pushToast('success', `${claim.bundleLabel} released`, 'Stock returned to hub availability.');
                    } catch (err) {
                      pushToast('error', 'Release failed', err instanceof Error ? err.message : undefined);
                    }
                  }}
                />
              )}

              {view === 'demo' && (
                <FirstClickDemoView
                  bundles={bundles}
                  claims={claims}
                  shelters={shelters}
                  points={points}
                  activityLogs={activityLogs}
                  currentActor={actor}
                  onCreateDemoOrders={async () => {
                    try {
                      const count = await createDemoOrdersBatch(actor, points, shelters);
                      setIsSeeded(true);
                      pushToast('success', `Created ${count} fresh demo orders`, 'Click Account A and B quickly to watch first-click locking.');
                    } catch (err) {
                      pushToast('error', 'Could not create demo orders', err instanceof Error ? err.message : undefined);
                    }
                  }}
                  onReleaseClaim={async (claim) => {
                    try {
                      await releaseClaimAtomic(actor, claim, 'Reset for demo replay');
                      pushToast('success', `${claim.bundleLabel} is available again`, 'You can replay the race now.');
                    } catch (err) {
                      pushToast('error', 'Reset failed', err instanceof Error ? err.message : undefined);
                    }
                  }}
                  onNotify={pushToast}
                />
              )}

              {view === 'points' && (
                <CollectionPointsView
                  points={points}
                  bundles={bundles}
                  shelters={shelters}
                  onOpenAddHub={() => setShowAddHub(true)}
                  onOpenLogBundle={(ptId) => setLogBundleDefaultPoint(ptId ?? points[0]?.id ?? '')}
                  onOpenClaimBundle={setClaimingBundle}
                />
              )}

              {view === 'shelters' && (
                <SheltersView
                  shelters={shelters}
                  claims={claims}
                  onOpenAddShelter={() => setShowAddShelter(true)}
                  onOpenEditShelter={setEditingShelter}
                />
              )}

              {view === 'claims' && (
                <ClaimsView
                  claims={claims}
                  currentUid={actor.uid}
                  onMarkPickedUp={async (claim) => {
                    try {
                      await markClaimPickedUp(actor, claim);
                      pushToast('success', `${claim.bundleLabel} marked picked up`);
                    } catch (err) {
                      pushToast('error', 'Update failed', err instanceof Error ? err.message : undefined);
                    }
                  }}
                  onMarkDelivered={async (claim) => {
                    try {
                      await markClaimDelivered(actor, claim);
                      pushToast('success', `Delivered ${claim.bundleLabel}`, `${claim.shelterName} counters updated.`);
                    } catch (err) {
                      pushToast('error', 'Delivery update failed', err instanceof Error ? err.message : undefined);
                    }
                  }}
                  onOpenReroute={setReroutingClaim}
                  onReleaseClaim={async (claim) => {
                    try {
                      await releaseClaimAtomic(actor, claim);
                      pushToast('success', `${claim.bundleLabel} released back to ${claim.collectionPointName}`);
                    } catch (err) {
                      pushToast('error', 'Release failed', err instanceof Error ? err.message : undefined);
                    }
                  }}
                />
              )}

              {view === 'activity' && <ActivityView logs={activityLogs} />}
            </>
          )}
        </main>
      </div>

      {/* Modals */}
      {showAddHub && (
        <AddHubModal
          onClose={() => setShowAddHub(false)}
          onSubmit={async (data) => {
            await createCollectionPoint(actor, data);
            pushToast('success', 'Collection point added', data.name);
          }}
        />
      )}

      {logBundleDefaultPoint !== null && points.length > 0 && (
        <LogBundleModal
          points={points}
          defaultPointId={logBundleDefaultPoint || points[0].id}
          onClose={() => setLogBundleDefaultPoint(null)}
          onSubmit={async (data) => {
            await createBundleAndRestock(actor, data);
            pushToast('success', `${data.label} logged`, `${data.blanketCount} blankets · ${data.jacketCount} jackets`);
          }}
        />
      )}

      {showAddShelter && (
        <AddShelterModal
          onClose={() => setShowAddShelter(false)}
          onSubmit={async (data) => {
            await createShelter(actor, data);
            pushToast('success', 'Shelter request added', data.name);
          }}
        />
      )}

      {claimingBundle && (
        <ClaimBundleModal
          bundle={claimingBundle}
          shelters={shelters}
          onClose={() => setClaimingBundle(null)}
          onConfirm={async (shelterId, note) => {
            const res = await claimBundleAtomic(actor, claimingBundle.id, claimingBundle.version, shelterId, note);
            pushToast('success', `Claimed ${claimingBundle.label}`, `Locked atomically at v${res.newVersion}.`);
          }}
        />
      )}

      {editingShelter && (
        <EditShelterNeedModal
          shelter={editingShelter}
          activeClaimCount={
            claims.filter(
              (c) => c.shelterId === editingShelter.id && (c.status === 'claimed' || c.status === 'picked_up')
            ).length
          }
          onClose={() => setEditingShelter(null)}
          onSubmit={async (data) => {
            const res = await updateShelterNeedsAtomic(actor, editingShelter.id, data);
            pushToast(
              res.flaggedClaims > 0 ? 'warning' : 'success',
              `${editingShelter.name} updated (rev ${res.newRevision})`,
              res.flaggedClaims > 0
                ? `${res.flaggedClaims} active claim${res.flaggedClaims === 1 ? '' : 's'} flagged for review.`
                : 'Shelter request saved.'
            );
          }}
        />
      )}

      {reroutingClaim && (
        <RerouteClaimModal
          claim={reroutingClaim}
          shelters={shelters}
          onClose={() => setReroutingClaim(null)}
          onConfirm={async (newShelterId) => {
            await rerouteClaimAtomic(actor, reroutingClaim, newShelterId);
            pushToast('success', `${reroutingClaim.bundleLabel} rerouted`, 'En-route counts updated atomically.');
          }}
        />
      )}

      {showProfileModal && profile && (
        <ProfileModal
          profile={profile}
          onClose={() => setShowProfileModal(false)}
          onSubmit={async (displayName, vehicleNote) => {
            await updateUserVehicle(profile.uid, displayName, vehicleNote);
            setProfile({ ...profile, displayName, vehicleNote });
            pushToast('success', 'Profile saved');
          }}
        />
      )}

      {/* Toasts */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`px-4 py-3 rounded-md border text-sm shadow-sm bg-white animate-panel-fade ${
              toast.kind === 'error'
                ? 'border-red-300 text-red-900'
                : toast.kind === 'warning'
                ? 'border-[#FF9900] text-[#0F1111]'
                : 'border-[#D5D9D9] text-[#0F1111]'
            }`}
          >
            <p className="font-semibold text-xs">{toast.title}</p>
            {toast.detail && <p className="text-xs text-[#565959] mt-0.5">{toast.detail}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BlanketRunApp />
    </ErrorBoundary>
  );
}
