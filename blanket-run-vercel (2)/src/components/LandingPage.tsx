import { useState } from 'react';
import { ArrowRight, Package, ShieldCheck, Layers, Truck } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import type { ThemeMode } from '../hooks/useTheme';

interface LandingPageProps {
  onSignIn: () => Promise<void>;
  signingIn: boolean;
  authError: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const HERO_IMG = '/src/assets/images/hero_blanket_drive_1797689077451.jpg';
const HUB_IMG = '/src/assets/images/hub_community_hall_1797689078373.jpg';
const SHELTER_IMG = '/src/assets/images/shelter_evening_drop_1797689078396.jpg';

function SafePhoto({
  src,
  alt,
  className,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  className?: string;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-600 p-6 ${className || ''}`}
      >
        <Package className="w-8 h-8 mb-2 text-[#232F3E]/60" />
        <span className="text-sm font-medium text-center">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function LandingPage({ onSignIn, signingIn, authError, theme, onToggleTheme }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-[#F0F2F2] text-[#0F1111] flex flex-col">
      {/* Top Bar Contract: exactly 3 zones in squid-ink operations chrome */}
      <header className="sticky top-0 z-20 bg-[#131921] text-white border-b border-[#232F3E]">
        <div className="max-w-[1220px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            Blanket Run
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-200">
            <a href="#workflow" className="hover:text-[#FF9900] transition-colors whitespace-nowrap shrink-0">
              Fulfillment flow
            </a>
            <a href="#coordination" className="hover:text-[#FF9900] transition-colors whitespace-nowrap shrink-0">
              Concurrency safety
            </a>
            <a href="#field-views" className="hover:text-[#FF9900] transition-colors whitespace-nowrap shrink-0">
              Hubs &amp; shelters
            </a>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} variant="chrome" />
            <button
              onClick={() => void onSignIn()}
              disabled={signingIn}
              className="px-4 py-2 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {signingIn ? 'Signing in…' : 'Sign in with Google'}
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* High-Contrast Dark Operations Hero Banner */}
        <section className="bg-[#232F3E] text-white border-b border-[#131921]">
          <div className="max-w-[1220px] mx-auto px-6 py-12 lg:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-6 flex flex-col justify-between py-1">
                <div>
                  <p className="text-xs font-semibold tracking-wide text-[#FF9900] mb-4">
                    Winter relief fulfillment &amp; dispatch
                  </p>
                  <h1 className="font-display text-[clamp(2.15rem,3.8vw,3.35rem)] font-bold leading-[1.08] tracking-[-0.025em] text-white text-balance mb-5">
                    Every donated blanket and jacket delivered without double-claims
                  </h1>
                  <p className="text-[15.5px] leading-[1.65] text-slate-200 max-w-[54ch] mb-8">
                    A fulfillment-grade workspace for volunteer networks. See exact shelf stock at every collection hub, match shifting shelter demand, and lock pickups atomically when two drivers tap Claim at the same moment.
                  </p>

                  {authError && (
                    <p className="text-sm text-red-100 bg-red-900/50 border border-red-400/50 rounded-md px-4 py-3 mb-6">
                      {authError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-4">
                    <button
                      onClick={() => void onSignIn()}
                      disabled={signingIn}
                      className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-[#0F1111] bg-[#FF9900] hover:bg-[#F08804] disabled:opacity-60 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {signingIn ? 'Opening Google Sign-In…' : 'Open Dispatch Console'}
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <a
                      href="#coordination"
                      className="px-4 py-3 text-sm font-medium text-slate-100 border border-slate-500 hover:border-white rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      How locking works
                    </a>
                  </div>
                </div>

                <div className="pt-8 mt-8 border-t border-white/15 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-300">
                  <span>Atomic version locks</span>
                  <span aria-hidden="true">·</span>
                  <span>Real-time shelter sync</span>
                  <span aria-hidden="true">·</span>
                  <span>First-click-wins demo included</span>
                </div>
              </div>

              <div className="lg:col-span-6">
                <div className="h-full min-h-[320px] lg:min-h-[410px] rounded-lg overflow-hidden border border-white/15 bg-[#131921]">
                  <SafePhoto
                    src={HERO_IMG}
                    alt="Volunteers sorting folded wool blankets and insulated winter jackets into labeled canvas totes"
                    fallbackTitle="Community Blanket & Jacket Sorting Hall"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture KPI Row */}
        <section className="max-w-[1220px] mx-auto px-6 -mt-6 relative z-10">
          <div className="bg-white border border-[#D5D9D9] rounded-lg grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[#D5D9D9]">
            <div className="p-5 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-md bg-[#F0F2F2] text-[#232F3E] flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-[#0F1111]">Optimistic version control</p>
                <p className="text-xs text-[#565959] mt-0.5 leading-relaxed">
                  Every bundle increments <span className="font-mono">v1 → v2</span> inside a single atomic write so stale claims fail safely.
                </p>
              </div>
            </div>
            <div className="p-5 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-md bg-[#F0F2F2] text-[#232F3E] flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-[#0F1111]">End-to-end route tracking</p>
                <p className="text-xs text-[#565959] mt-0.5 leading-relaxed">
                  Track every tote across Claimed, Picked up, and Delivered with instant stock recalculation at both hub and shelter.
                </p>
              </div>
            </div>
            <div className="p-5 flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-md bg-[#F0F2F2] text-[#232F3E] flex items-center justify-center shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div>
                <p className="font-display text-sm font-semibold text-[#0F1111]">Mid-route change protection</p>
                <p className="text-xs text-[#565959] mt-0.5 leading-relaxed">
                  Shelter revisions automatically flag active drivers to reroute or return surplus totes without losing count accuracy.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Workflow Overview */}
        <section id="workflow" className="max-w-[1220px] mx-auto px-6 py-14">
          <div className="max-w-2xl mb-8">
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F1111] mb-2">
              Operational clarity from drop-off shelf to shelter door
            </h2>
            <p className="text-sm text-[#565959] leading-relaxed">
              Structured like a modern fulfillment network so coordinators and first-time volunteers always see the same truth.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="bg-white border border-[#D5D9D9] rounded-lg p-6">
              <p className="font-mono text-xs font-semibold text-[#007185] tabular-nums mb-2">STAGE 01</p>
              <h3 className="font-display text-base font-semibold text-[#0F1111] mb-2">
                Collection points
              </h3>
              <p className="text-sm text-[#565959] leading-relaxed">
                Separate available shelf totes from reserved units promised to active drivers so nobody drives across town for an empty bin.
              </p>
            </div>
            <div className="bg-white border border-[#D5D9D9] rounded-lg p-6">
              <p className="font-mono text-xs font-semibold text-[#007185] tabular-nums mb-2">STAGE 02</p>
              <h3 className="font-display text-base font-semibold text-[#0F1111] mb-2">
                Shelter requests
              </h3>
              <p className="text-sm text-[#565959] leading-relaxed">
                Monitor open gaps, units en route, and completed deliveries with priority sorting and automatic revision numbers.
              </p>
            </div>
            <div className="bg-white border border-[#D5D9D9] rounded-lg p-6">
              <p className="font-mono text-xs font-semibold text-[#007185] tabular-nums mb-2">STAGE 03</p>
              <h3 className="font-display text-base font-semibold text-[#0F1111] mb-2">
                First-click claims
              </h3>
              <p className="text-sm text-[#565959] leading-relaxed">
                Test two accounts racing for the same demo order side-by-side or across separate browser windows with millisecond proof.
              </p>
            </div>
          </div>
        </section>

        {/* Conflict Safety Section */}
        <section id="coordination" className="bg-white border-y border-[#D5D9D9]">
          <div className="max-w-[1220px] mx-auto px-6 py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold text-[#007185] mb-2">Distributed inventory accuracy</p>
              <h2 className="font-display text-2xl font-bold tracking-tight text-[#0F1111] text-balance mb-3">
                Built for the split second two volunteers claim the same order
              </h2>
              <p className="text-sm text-[#565959] leading-relaxed">
                When two accounts click Claim simultaneously, only the first transaction commits. The second receives an immediate conflict rejection naming who claimed it first, and every blocked attempt is written to the immutable activity log.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-[#F7F8F8] border border-[#D5D9D9] rounded-lg p-5">
                <p className="font-mono text-xs font-semibold text-emerald-700 mb-1.5">First transaction · Commit</p>
                <p className="text-sm font-medium text-[#0F1111] mb-1">Order locked atomically</p>
                <p className="text-xs text-[#565959] leading-relaxed">
                  Bundle moves from Available (v1) to Claimed (v2), hub available count decrements, reserved count increments, and shelter en-route units update together.
                </p>
              </div>
              <div className="bg-[#F7F8F8] border border-[#D5D9D9] rounded-lg p-5">
                <p className="font-mono text-xs font-semibold text-red-700 mb-1.5">Second transaction · Rejected</p>
                <p className="text-sm font-medium text-[#0F1111] mb-1">Zero double-booking</p>
                <p className="text-xs text-[#565959] leading-relaxed">
                  Stale version fails validation immediately. No stock is double-counted, no duplicate pickup record is created, and the driver sees who won the order.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Field Photo Pair */}
        <section id="field-views" className="max-w-[1220px] mx-auto px-6 py-14">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <article className="bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
              <div className="aspect-[16/10] overflow-hidden bg-slate-100">
                <SafePhoto
                  src={HUB_IMG}
                  alt="Organized neighborhood donation hub shelves with sorted winter coats and folded blankets"
                  fallbackTitle="Neighborhood Collection Point"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5">
                <p className="text-xs text-[#565959] mb-1">Collection hubs · Northside, Westgate, Midtown</p>
                <h3 className="font-display text-base font-semibold text-[#0F1111] mb-1">
                  Shelf-accurate inventory at every pickup station
                </h3>
                <p className="text-xs text-[#565959] leading-relaxed">
                  Every packed tote carries a unique ID, contents summary, and live assignment status visible to the entire group.
                </p>
              </div>
            </article>

            <article className="bg-white border border-[#D5D9D9] rounded-lg overflow-hidden">
              <div className="aspect-[16/10] overflow-hidden bg-slate-100">
                <SafePhoto
                  src={SHELTER_IMG}
                  alt="Evening drop-off of neatly stacked donation crates outside a brick community shelter"
                  fallbackTitle="Evening Shelter Drop-off"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5">
                <p className="text-xs text-[#565959] mb-1">Shelter network · Live priority fulfillment</p>
                <h3 className="font-display text-base font-semibold text-[#0F1111] mb-1">
                  Re-route mid-delivery when priorities shift
                </h3>
                <p className="text-xs text-[#565959] leading-relaxed">
                  Revised shelter counts immediately alert drivers already carrying supplies so bundles reach the highest-need door.
                </p>
              </div>
            </article>
          </div>
        </section>
      </main>

      <footer className="bg-[#131921] text-slate-300 border-t border-[#232F3E]">
        <div className="max-w-[1220px] mx-auto px-6 py-6 flex flex-wrap items-center justify-between gap-4 text-xs">
          <span className="font-display font-semibold text-white">Blanket Run</span>
          <span>Live multi-user dispatch backed by atomic Firestore transactions</span>
        </div>
      </footer>
    </div>
  );
}
