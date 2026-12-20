import type { Timestamp } from 'firebase/firestore';

export type UserRole = 'volunteer' | 'coordinator';
export type BundleItemType = 'blankets' | 'jackets' | 'mixed';
export type BundleStatus = 'available' | 'claimed' | 'in_transit' | 'delivered';
export type ShelterPriority = 'critical' | 'urgent' | 'standard';
export type ClaimStatus = 'claimed' | 'picked_up' | 'delivered' | 'released';

export type ActivityEventType =
  | 'claim'
  | 'release'
  | 'pickup'
  | 'deliver'
  | 'conflict_blocked'
  | 'need_changed'
  | 'reroute'
  | 'restock'
  | 'bundle_created'
  | 'seed';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  vehicleNote: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CollectionPoint {
  id: string;
  orgScope: 'blanket-run';
  name: string;
  neighborhood: string;
  address: string;
  hours: string;
  contactName: string;
  blanketsAvailable: number;
  jacketsAvailable: number;
  blanketsReserved: number;
  jacketsReserved: number;
  version: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Bundle {
  id: string;
  orgScope: 'blanket-run';
  collectionPointId: string;
  collectionPointName: string;
  label: string;
  itemType: BundleItemType;
  blanketCount: number;
  jacketCount: number;
  sizeNote: string;
  status: BundleStatus;
  claimedByUid: string;
  claimedByName: string;
  claimId: string;
  shelterId: string;
  shelterName: string;
  version: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Shelter {
  id: string;
  orgScope: 'blanket-run';
  name: string;
  neighborhood: string;
  address: string;
  hours: string;
  priority: ShelterPriority;
  blanketsNeeded: number;
  jacketsNeeded: number;
  blanketsEnRoute: number;
  jacketsEnRoute: number;
  blanketsFulfilled: number;
  jacketsFulfilled: number;
  lastNeedChangeNote: string;
  needRevision: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface Claim {
  id: string;
  orgScope: 'blanket-run';
  bundleId: string;
  bundleLabel: string;
  collectionPointId: string;
  collectionPointName: string;
  shelterId: string;
  shelterName: string;
  volunteerUid: string;
  volunteerName: string;
  blanketCount: number;
  jacketCount: number;
  shelterNeedRevisionAtClaim: number;
  status: ClaimStatus;
  needsReview: boolean;
  note: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface ActivityLog {
  id: string;
  orgScope: 'blanket-run';
  eventType: ActivityEventType;
  summary: string;
  actorUid: string;
  actorName: string;
  collectionPointId: string;
  shelterId: string;
  bundleId: string;
  createdAt?: Timestamp | null;
}

export type AppView = 'overview' | 'demo' | 'points' | 'shelters' | 'claims' | 'activity';

export interface ToastNotice {
  id: string;
  kind: 'success' | 'warning' | 'error';
  title: string;
  detail?: string;
}

export interface RaceTestResult {
  bundleLabel: string;
  winnerAttempt: string;
  blockedAttempt: string;
  finalVersion: number;
  message: string;
  ranAt: string;
}

export interface TimedClaimOutcome {
  side: 'A' | 'B';
  accountLabel: string;
  status: 'won' | 'blocked';
  clickedAtMs: number;
  settledAtMs: number;
  durationMs: number;
  clickedAtClock: string;
  message: string;
  newVersion?: number;
}
