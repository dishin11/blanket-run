import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  ORG_SCOPE,
} from './firebase';
import { clampInt, LIMITS, makeSafeId, sanitizeText } from './validation';
import type {
  ActivityEventType,
  Bundle,
  BundleItemType,
  Claim,
  CollectionPoint,
  RaceTestResult,
  Shelter,
  ShelterPriority,
  TimedClaimOutcome,
  UserProfile,
} from '../types';

export class ConflictError extends Error {
  code: 'ALREADY_CLAIMED' | 'VERSION_MISMATCH' | 'NOT_OWNER' | 'INVALID_STATE';
  constructor(
    code: 'ALREADY_CLAIMED' | 'VERSION_MISMATCH' | 'NOT_OWNER' | 'INVALID_STATE',
    message: string
  ) {
    super(message);
    this.name = 'ConflictError';
    this.code = code;
  }
}

export function isPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient');
}

function deriveItemType(blanketCount: number, jacketCount: number): BundleItemType {
  if (blanketCount > 0 && jacketCount > 0) return 'mixed';
  if (jacketCount > 0) return 'jackets';
  return 'blankets';
}

export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const displayName =
      sanitizeText(user.displayName || user.email?.split('@')[0] || 'Volunteer', LIMITS.displayName) ||
      'Volunteer';
    const isBootstrapAdmin =
      user.emailVerified && user.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const profile: UserProfile = {
      uid: user.uid,
      displayName,
      email: sanitizeText(user.email || 'unknown@example.com', LIMITS.email),
      role: isBootstrapAdmin ? 'coordinator' : 'volunteer',
      vehicleNote: '',
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
    throw err;
  }
}

export async function updateUserVehicle(
  uid: string,
  displayName: string,
  vehicleNote: string
): Promise<void> {
  const ref = doc(db, 'users', uid);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Profile not found.');
      tx.update(ref, {
        displayName: sanitizeText(displayName, LIMITS.displayName) || 'Volunteer',
        vehicleNote: sanitizeText(vehicleNote, LIMITS.vehicleNote),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
    throw err;
  }
}

async function appendLog(
  user: { uid: string; displayName: string },
  eventType: ActivityEventType,
  summary: string,
  refs?: { collectionPointId?: string; shelterId?: string; bundleId?: string }
): Promise<void> {
  const id = makeSafeId('log');
  await setDoc(doc(db, 'activityLogs', id), {
    id,
    orgScope: ORG_SCOPE,
    eventType,
    summary: sanitizeText(summary, LIMITS.logSummary),
    actorUid: user.uid,
    actorName: sanitizeText(user.displayName, LIMITS.displayName) || 'Volunteer',
    collectionPointId: refs?.collectionPointId || '',
    shelterId: refs?.shelterId || '',
    bundleId: refs?.bundleId || '',
    createdAt: serverTimestamp(),
  });
}

export async function checkSeeded(): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'meta', 'seedState'));
    return snap.exists() && snap.data()?.seeded === true;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, 'meta/seedState');
    }
    return false;
  }
}

export async function seedStarterData(actor: { uid: string; displayName: string }): Promise<boolean> {
  try {
    const seedRef = doc(db, 'meta', 'seedState');
    const existingSeed = await getDoc(seedRef);
    if (existingSeed.exists()) {
      return false;
    }

    // Batch 1: Parent hubs, shelters, and seed sentinel
    const batch1 = writeBatch(db);

    const hubs = [
      {
        id: 'hub_northside_hall',
        name: 'Northside Civic Hall',
        neighborhood: 'Northside',
        address: '412 Cedar Ave',
        hours: '08:00 - 20:00',
        contactName: 'Hannah Ortiz',
        blanketsAvailable: 26,
        jacketsAvailable: 14,
      },
      {
        id: 'hub_westgate_library',
        name: 'Westgate Branch Library',
        neighborhood: 'Westgate',
        address: '890 Harbor Rd',
        hours: '10:00 - 18:30',
        contactName: 'Marcus Chen',
        blanketsAvailable: 18,
        jacketsAvailable: 16,
      },
      {
        id: 'hub_elm_depot',
        name: 'Elm Street Firehouse Annex',
        neighborhood: 'Midtown',
        address: '155 Elm St',
        hours: '07:00 - 21:00',
        contactName: 'Devon Brooks',
        blanketsAvailable: 12,
        jacketsAvailable: 10,
      },
    ];

    for (const h of hubs) {
      batch1.set(doc(db, 'collectionPoints', h.id), {
        id: h.id,
        orgScope: ORG_SCOPE,
        name: h.name,
        neighborhood: h.neighborhood,
        address: h.address,
        hours: h.hours,
        contactName: h.contactName,
        blanketsAvailable: h.blanketsAvailable,
        jacketsAvailable: h.jacketsAvailable,
        blanketsReserved: 0,
        jacketsReserved: 0,
        version: 1,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const shelters = [
      {
        id: 'shelter_haven_house',
        name: 'The Haven Community Shelter',
        neighborhood: 'Downtown',
        address: '214 Pine St',
        hours: 'Open nightly, drop-off until 22:00',
        priority: 'critical' as ShelterPriority,
        blanketsNeeded: 24,
        jacketsNeeded: 12,
        lastNeedChangeNote: 'Added 6 beds after tonight’s cold-weather advisory.',
      },
      {
        id: 'shelter_st_jude',
        name: 'Mercy Bay Family Center',
        neighborhood: 'Westgate',
        address: '605 Lighthouse Way',
        hours: 'Drop-off 09:00 - 21:00',
        priority: 'urgent' as ShelterPriority,
        blanketsNeeded: 16,
        jacketsNeeded: 14,
        lastNeedChangeNote: 'Need adult M/L insulated jackets for new arrivals.',
      },
      {
        id: 'shelter_riverbend',
        name: 'Riverbend Warming Room',
        neighborhood: 'Eastside',
        address: '78 Bridge St',
        hours: 'Open 17:00 - 07:00',
        priority: 'standard' as ShelterPriority,
        blanketsNeeded: 12,
        jacketsNeeded: 8,
        lastNeedChangeNote: 'Regular weekend replenishment.',
      },
    ];

    for (const s of shelters) {
      batch1.set(doc(db, 'shelters', s.id), {
        id: s.id,
        orgScope: ORG_SCOPE,
        name: s.name,
        neighborhood: s.neighborhood,
        address: s.address,
        hours: s.hours,
        priority: s.priority,
        blanketsNeeded: s.blanketsNeeded,
        jacketsNeeded: s.jacketsNeeded,
        blanketsEnRoute: 0,
        jacketsEnRoute: 0,
        blanketsFulfilled: 0,
        jacketsFulfilled: 0,
        lastNeedChangeNote: s.lastNeedChangeNote,
        needRevision: 1,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch1.set(seedRef, {
      seeded: true,
      seededBy: actor.uid,
      seededAt: serverTimestamp(),
    });

    await batch1.commit();

    // Batch 2: Bundles referencing existing collectionPoints + initial log
    const batch2 = writeBatch(db);

    const bundles = [
      {
        id: 'bundle_n101',
        collectionPointId: 'hub_northside_hall',
        collectionPointName: 'Northside Civic Hall',
        label: 'Bundle N-101',
        blanketCount: 14,
        jacketCount: 0,
        sizeNote: 'Heavy wool, washed',
      },
      {
        id: 'bundle_n102',
        collectionPointId: 'hub_northside_hall',
        collectionPointName: 'Northside Civic Hall',
        label: 'Bundle N-102',
        blanketCount: 12,
        jacketCount: 14,
        sizeNote: 'Mixed fleece + adult L/XL coats',
      },
      {
        id: 'bundle_w201',
        collectionPointId: 'hub_westgate_library',
        collectionPointName: 'Westgate Branch Library',
        label: 'Bundle W-201',
        blanketCount: 10,
        jacketCount: 8,
        sizeNote: 'Waterproof parkas M/L',
      },
      {
        id: 'bundle_w202',
        collectionPointId: 'hub_westgate_library',
        collectionPointName: 'Westgate Branch Library',
        label: 'Bundle W-202',
        blanketCount: 8,
        jacketCount: 8,
        sizeNote: 'Family pack + youth coats',
      },
      {
        id: 'bundle_e301',
        collectionPointId: 'hub_elm_depot',
        collectionPointName: 'Elm Street Firehouse Annex',
        label: 'Bundle E-301',
        blanketCount: 12,
        jacketCount: 10,
        sizeNote: 'Thermal blankets + dark parkas',
      },
    ];

    for (const b of bundles) {
      batch2.set(doc(db, 'bundles', b.id), {
        id: b.id,
        orgScope: ORG_SCOPE,
        collectionPointId: b.collectionPointId,
        collectionPointName: b.collectionPointName,
        label: b.label,
        itemType: deriveItemType(b.blanketCount, b.jacketCount),
        blanketCount: b.blanketCount,
        jacketCount: b.jacketCount,
        sizeNote: b.sizeNote,
        status: 'available',
        claimedByUid: '',
        claimedByName: '',
        claimId: '',
        shelterId: '',
        shelterName: '',
        version: 1,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const logId = makeSafeId('log');
    batch2.set(doc(db, 'activityLogs', logId), {
      id: logId,
      orgScope: ORG_SCOPE,
      eventType: 'seed',
      summary: 'Initialized 3 neighborhood collection points, 5 sealed bundles, and 3 shelter requests.',
      actorUid: actor.uid,
      actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Coordinator',
      collectionPointId: '',
      shelterId: '',
      bundleId: '',
      createdAt: serverTimestamp(),
    });

    await batch2.commit();
    return true;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, 'meta/seedState');
    }
    throw err;
  }
}

export async function createCollectionPoint(
  actor: { uid: string; displayName: string },
  input: {
    name: string;
    neighborhood: string;
    address: string;
    hours: string;
    contactName: string;
  }
): Promise<string> {
  const id = makeSafeId('hub');
  try {
    await setDoc(doc(db, 'collectionPoints', id), {
      id,
      orgScope: ORG_SCOPE,
      name: sanitizeText(input.name, LIMITS.name),
      neighborhood: sanitizeText(input.neighborhood, LIMITS.neighborhood),
      address: sanitizeText(input.address, LIMITS.address),
      hours: sanitizeText(input.hours, LIMITS.hours),
      contactName: sanitizeText(input.contactName, LIMITS.contactName),
      blanketsAvailable: 0,
      jacketsAvailable: 0,
      blanketsReserved: 0,
      jacketsReserved: 0,
      version: 1,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendLog(
      actor,
      'restock',
      `Added collection point ${sanitizeText(input.name, LIMITS.name)} (${sanitizeText(input.neighborhood, LIMITS.neighborhood)}).`,
      { collectionPointId: id }
    );
    return id;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, `collectionPoints/${id}`);
    }
    throw err;
  }
}

export async function createBundleAndRestock(
  actor: { uid: string; displayName: string },
  input: {
    collectionPointId: string;
    label: string;
    blanketCount: number;
    jacketCount: number;
    sizeNote: string;
  }
): Promise<string> {
  const blanketCount = clampInt(input.blanketCount, 0, LIMITS.maxBundleItems);
  const jacketCount = clampInt(input.jacketCount, 0, LIMITS.maxBundleItems);
  if (blanketCount + jacketCount <= 0) {
    throw new Error('Add at least 1 blanket or jacket to create a bundle.');
  }

  const bundleId = makeSafeId('bnd');
  const pointRef = doc(db, 'collectionPoints', input.collectionPointId);
  const bundleRef = doc(db, 'bundles', bundleId);
  const logId = makeSafeId('log');

  try {
    await runTransaction(db, async (tx) => {
      const pointSnap = await tx.get(pointRef);
      if (!pointSnap.exists()) {
        throw new Error('Selected collection point no longer exists.');
      }
      const point = pointSnap.data() as CollectionPoint;
      const label = sanitizeText(input.label, LIMITS.label) || `Bundle ${bundleId.slice(-4).toUpperCase()}`;

      tx.update(pointRef, {
        blanketsAvailable: point.blanketsAvailable + blanketCount,
        jacketsAvailable: point.jacketsAvailable + jacketCount,
        version: point.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(bundleRef, {
        id: bundleId,
        orgScope: ORG_SCOPE,
        collectionPointId: point.id,
        collectionPointName: point.name,
        label,
        itemType: deriveItemType(blanketCount, jacketCount),
        blanketCount,
        jacketCount,
        sizeNote: sanitizeText(input.sizeNote, LIMITS.sizeNote),
        status: 'available',
        claimedByUid: '',
        claimedByName: '',
        claimId: '',
        shelterId: '',
        shelterName: '',
        version: 1,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'bundle_created',
        summary: `Logged ${label} at ${point.name}: ${blanketCount} blankets, ${jacketCount} jackets.`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        collectionPointId: point.id,
        shelterId: '',
        bundleId,
        createdAt: serverTimestamp(),
      });
    });
    return bundleId;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `bundles/${bundleId}`);
    }
    throw err;
  }
}

export async function createShelter(
  actor: { uid: string; displayName: string },
  input: {
    name: string;
    neighborhood: string;
    address: string;
    hours: string;
    priority: ShelterPriority;
    blanketsNeeded: number;
    jacketsNeeded: number;
    lastNeedChangeNote: string;
  }
): Promise<string> {
  const id = makeSafeId('shl');
  try {
    await setDoc(doc(db, 'shelters', id), {
      id,
      orgScope: ORG_SCOPE,
      name: sanitizeText(input.name, LIMITS.name),
      neighborhood: sanitizeText(input.neighborhood, LIMITS.neighborhood),
      address: sanitizeText(input.address, LIMITS.address),
      hours: sanitizeText(input.hours, LIMITS.hours),
      priority: input.priority,
      blanketsNeeded: clampInt(input.blanketsNeeded, 0, LIMITS.maxStock),
      jacketsNeeded: clampInt(input.jacketsNeeded, 0, LIMITS.maxStock),
      blanketsEnRoute: 0,
      jacketsEnRoute: 0,
      blanketsFulfilled: 0,
      jacketsFulfilled: 0,
      lastNeedChangeNote: sanitizeText(input.lastNeedChangeNote, LIMITS.needChangeNote),
      needRevision: 1,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await appendLog(
      actor,
      'need_changed',
      `Added shelter request for ${sanitizeText(input.name, LIMITS.name)} (${clampInt(input.blanketsNeeded, 0, LIMITS.maxStock)} blankets, ${clampInt(input.jacketsNeeded, 0, LIMITS.maxStock)} jackets).`,
      { shelterId: id }
    );
    return id;
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, `shelters/${id}`);
    }
    throw err;
  }
}

/**
 * Atomic volunteer claim with strict optimistic version lock.
 * Guarantees two volunteers racing for the same bundle can never double-claim it.
 */
export async function claimBundleAtomic(
  actor: { uid: string; displayName: string },
  bundleId: string,
  expectedVersion: number,
  shelterId: string,
  note = ''
): Promise<{ claimId: string; newVersion: number }> {
  const bundleRef = doc(db, 'bundles', bundleId);
  const shelterRef = doc(db, 'shelters', shelterId);
  const claimId = makeSafeId('clm');
  const claimRef = doc(db, 'claims', claimId);
  const logId = makeSafeId('log');

  try {
    const newVersion = await runTransaction(db, async (tx) => {
      const bundleSnap = await tx.get(bundleRef);
      if (!bundleSnap.exists()) {
        throw new ConflictError('INVALID_STATE', 'This bundle no longer exists.');
      }
      const bundle = bundleSnap.data() as Bundle;

      if (bundle.status !== 'available') {
        throw new ConflictError(
          'ALREADY_CLAIMED',
          `${bundle.label} was already claimed by ${bundle.claimedByName || 'another volunteer'}.`
        );
      }

      if (bundle.version !== expectedVersion) {
        throw new ConflictError(
          'VERSION_MISMATCH',
          `${bundle.label} changed while you were viewing it (expected v${expectedVersion}, found v${bundle.version}). Refresh and try again.`
        );
      }

      const pointRef = doc(db, 'collectionPoints', bundle.collectionPointId);
      const [pointSnap, shelterSnap] = await Promise.all([tx.get(pointRef), tx.get(shelterRef)]);
      if (!pointSnap.exists()) {
        throw new ConflictError('INVALID_STATE', 'Origin collection point not found.');
      }
      if (!shelterSnap.exists()) {
        throw new ConflictError('INVALID_STATE', 'Destination shelter not found.');
      }

      const point = pointSnap.data() as CollectionPoint;
      const shelter = shelterSnap.data() as Shelter;
      const nextVersion = bundle.version + 1;

      tx.update(bundleRef, {
        status: 'claimed',
        claimedByUid: actor.uid,
        claimedByName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        claimId,
        shelterId: shelter.id,
        shelterName: shelter.name,
        version: nextVersion,
        updatedAt: serverTimestamp(),
      });

      tx.update(pointRef, {
        blanketsAvailable: Math.max(0, point.blanketsAvailable - bundle.blanketCount),
        jacketsAvailable: Math.max(0, point.jacketsAvailable - bundle.jacketCount),
        blanketsReserved: point.blanketsReserved + bundle.blanketCount,
        jacketsReserved: point.jacketsReserved + bundle.jacketCount,
        version: point.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(shelterRef, {
        blanketsEnRoute: shelter.blanketsEnRoute + bundle.blanketCount,
        jacketsEnRoute: shelter.jacketsEnRoute + bundle.jacketCount,
        updatedAt: serverTimestamp(),
      });

      tx.set(claimRef, {
        id: claimId,
        orgScope: ORG_SCOPE,
        bundleId: bundle.id,
        bundleLabel: bundle.label,
        collectionPointId: point.id,
        collectionPointName: point.name,
        shelterId: shelter.id,
        shelterName: shelter.name,
        volunteerUid: actor.uid,
        volunteerName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        blanketCount: bundle.blanketCount,
        jacketCount: bundle.jacketCount,
        shelterNeedRevisionAtClaim: shelter.needRevision,
        status: 'claimed',
        needsReview: false,
        note: sanitizeText(note, LIMITS.claimNote),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'claim',
        summary: `${sanitizeText(actor.displayName, LIMITS.displayName)} claimed ${bundle.label} (v${bundle.version}→v${nextVersion}) for ${shelter.name}.`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        collectionPointId: point.id,
        shelterId: shelter.id,
        bundleId: bundle.id,
        createdAt: serverTimestamp(),
      });

      return nextVersion;
    });

    return { claimId, newVersion };
  } catch (err) {
    if (err instanceof ConflictError) {
      // Record blocked conflict in audit log (best-effort)
      try {
        await appendLog(actor, 'conflict_blocked', `Conflict prevented: ${err.message}`, {
          bundleId,
          shelterId,
        });
      } catch {
        // Do not mask original conflict
      }
      throw err;
    }
    if (isPermissionError(err)) {
      // In a real two-account race, Firestore can reject the losing commit during rule evaluation
      // once the winner changes bundle.status to 'claimed' or increments bundle.version.
      try {
        const latestSnap = await getDoc(bundleRef);
        if (latestSnap.exists()) {
          const latest = latestSnap.data() as Bundle;
          if (latest.status !== 'available') {
            const conflict = new ConflictError(
              'ALREADY_CLAIMED',
              `${latest.label} was claimed first by ${latest.claimedByName || 'another volunteer'} (now v${latest.version}).`
            );
            try {
              await appendLog(actor, 'conflict_blocked', `Conflict prevented: ${conflict.message}`, {
                bundleId,
                shelterId,
              });
            } catch {
              // Do not mask original conflict
            }
            throw conflict;
          }
          if (latest.version !== expectedVersion) {
            const conflict = new ConflictError(
              'VERSION_MISMATCH',
              `${latest.label} changed while you were viewing it (expected v${expectedVersion}, found v${latest.version}).`
            );
            try {
              await appendLog(actor, 'conflict_blocked', `Conflict prevented: ${conflict.message}`, {
                bundleId,
                shelterId,
              });
            } catch {
              // Do not mask original conflict
            }
            throw conflict;
          }
        }
      } catch (recheckErr) {
        if (recheckErr instanceof ConflictError) {
          throw recheckErr;
        }
      }
      handleFirestoreError(err, OperationType.WRITE, `bundles/${bundleId}`);
    }
    throw err;
  }
}

export async function markClaimPickedUp(
  actor: { uid: string; displayName: string },
  claim: Claim
): Promise<void> {
  const claimRef = doc(db, 'claims', claim.id);
  const bundleRef = doc(db, 'bundles', claim.bundleId);
  const logId = makeSafeId('log');

  try {
    await runTransaction(db, async (tx) => {
      const [claimSnap, bundleSnap] = await Promise.all([tx.get(claimRef), tx.get(bundleRef)]);
      if (!claimSnap.exists() || !bundleSnap.exists()) {
        throw new Error('Claim or bundle not found.');
      }
      const curClaim = claimSnap.data() as Claim;
      const curBundle = bundleSnap.data() as Bundle;

      if (curClaim.volunteerUid !== actor.uid) {
        throw new ConflictError('NOT_OWNER', 'Only the volunteer who claimed this pickup can mark it picked up.');
      }
      if (curClaim.status !== 'claimed') {
        throw new ConflictError('INVALID_STATE', `Pickup is already ${curClaim.status.replace('_', ' ')}.`);
      }

      tx.update(bundleRef, {
        status: 'in_transit',
        version: curBundle.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(claimRef, {
        status: 'picked_up',
        note: curClaim.note,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'pickup',
        summary: `${actor.displayName} picked up ${curClaim.bundleLabel} from ${curClaim.collectionPointName}.`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        collectionPointId: curClaim.collectionPointId,
        shelterId: curClaim.shelterId,
        bundleId: curClaim.bundleId,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `claims/${claim.id}`);
    }
    throw err;
  }
}

export async function markClaimDelivered(
  actor: { uid: string; displayName: string },
  claim: Claim
): Promise<void> {
  const claimRef = doc(db, 'claims', claim.id);
  const bundleRef = doc(db, 'bundles', claim.bundleId);
  const pointRef = doc(db, 'collectionPoints', claim.collectionPointId);
  const shelterRef = doc(db, 'shelters', claim.shelterId);
  const logId = makeSafeId('log');

  try {
    await runTransaction(db, async (tx) => {
      const [claimSnap, bundleSnap, pointSnap, shelterSnap] = await Promise.all([
        tx.get(claimRef),
        tx.get(bundleRef),
        tx.get(pointRef),
        tx.get(shelterRef),
      ]);
      if (!claimSnap.exists() || !bundleSnap.exists() || !pointSnap.exists() || !shelterSnap.exists()) {
        throw new Error('Linked delivery record is missing.');
      }
      const curClaim = claimSnap.data() as Claim;
      const curBundle = bundleSnap.data() as Bundle;
      const point = pointSnap.data() as CollectionPoint;
      const shelter = shelterSnap.data() as Shelter;

      if (curClaim.volunteerUid !== actor.uid) {
        throw new ConflictError('NOT_OWNER', 'Only the assigned volunteer can complete this delivery.');
      }
      if (curClaim.status === 'delivered' || curClaim.status === 'released') {
        throw new ConflictError('INVALID_STATE', 'This claim is already closed.');
      }

      tx.update(bundleRef, {
        status: 'delivered',
        version: curBundle.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(pointRef, {
        blanketsReserved: Math.max(0, point.blanketsReserved - curBundle.blanketCount),
        jacketsReserved: Math.max(0, point.jacketsReserved - curBundle.jacketCount),
        version: point.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(shelterRef, {
        blanketsEnRoute: Math.max(0, shelter.blanketsEnRoute - curBundle.blanketCount),
        jacketsEnRoute: Math.max(0, shelter.jacketsEnRoute - curBundle.jacketCount),
        blanketsFulfilled: shelter.blanketsFulfilled + curBundle.blanketCount,
        jacketsFulfilled: shelter.jacketsFulfilled + curBundle.jacketCount,
        updatedAt: serverTimestamp(),
      });

      tx.update(claimRef, {
        status: 'delivered',
        needsReview: false,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'deliver',
        summary: `Delivered ${curClaim.bundleLabel} (${curBundle.blanketCount}B / ${curBundle.jacketCount}J) to ${shelter.name}.`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        collectionPointId: point.id,
        shelterId: shelter.id,
        bundleId: curBundle.id,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `claims/${claim.id}`);
    }
    throw err;
  }
}

export async function releaseClaimAtomic(
  actor: { uid: string; displayName: string },
  claim: Claim,
  reason = 'Released back to collection point'
): Promise<void> {
  const claimRef = doc(db, 'claims', claim.id);
  const bundleRef = doc(db, 'bundles', claim.bundleId);
  const pointRef = doc(db, 'collectionPoints', claim.collectionPointId);
  const shelterRef = doc(db, 'shelters', claim.shelterId);
  const logId = makeSafeId('log');

  try {
    await runTransaction(db, async (tx) => {
      const [claimSnap, bundleSnap, pointSnap, shelterSnap] = await Promise.all([
        tx.get(claimRef),
        tx.get(bundleRef),
        tx.get(pointRef),
        tx.get(shelterRef),
      ]);
      if (!claimSnap.exists() || !bundleSnap.exists() || !pointSnap.exists() || !shelterSnap.exists()) {
        throw new Error('Linked record is missing.');
      }
      const curClaim = claimSnap.data() as Claim;
      const curBundle = bundleSnap.data() as Bundle;
      const point = pointSnap.data() as CollectionPoint;
      const shelter = shelterSnap.data() as Shelter;

      if (curClaim.volunteerUid !== actor.uid) {
        throw new ConflictError('NOT_OWNER', 'Only the claim owner can release this bundle.');
      }
      if (curClaim.status === 'delivered' || curClaim.status === 'released') {
        throw new ConflictError('INVALID_STATE', 'This claim is already closed.');
      }

      tx.update(bundleRef, {
        status: 'available',
        claimedByUid: '',
        claimedByName: '',
        claimId: '',
        shelterId: '',
        shelterName: '',
        version: curBundle.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(pointRef, {
        blanketsAvailable: point.blanketsAvailable + curBundle.blanketCount,
        jacketsAvailable: point.jacketsAvailable + curBundle.jacketCount,
        blanketsReserved: Math.max(0, point.blanketsReserved - curBundle.blanketCount),
        jacketsReserved: Math.max(0, point.jacketsReserved - curBundle.jacketCount),
        version: point.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(shelterRef, {
        blanketsEnRoute: Math.max(0, shelter.blanketsEnRoute - curBundle.blanketCount),
        jacketsEnRoute: Math.max(0, shelter.jacketsEnRoute - curBundle.jacketCount),
        updatedAt: serverTimestamp(),
      });

      tx.update(claimRef, {
        status: 'released',
        needsReview: false,
        note: sanitizeText(reason, LIMITS.claimNote),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'release',
        summary: `Released ${curClaim.bundleLabel} back to ${point.name} (${sanitizeText(reason, 80)}).`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        collectionPointId: point.id,
        shelterId: shelter.id,
        bundleId: curBundle.id,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `claims/${claim.id}`);
    }
    throw err;
  }
}

export async function rerouteClaimAtomic(
  actor: { uid: string; displayName: string },
  claim: Claim,
  newShelterId: string
): Promise<void> {
  if (newShelterId === claim.shelterId) return;
  const claimRef = doc(db, 'claims', claim.id);
  const bundleRef = doc(db, 'bundles', claim.bundleId);
  const oldShelterRef = doc(db, 'shelters', claim.shelterId);
  const newShelterRef = doc(db, 'shelters', newShelterId);
  const logId = makeSafeId('log');

  try {
    await runTransaction(db, async (tx) => {
      const [claimSnap, bundleSnap, oldSnap, newSnap] = await Promise.all([
        tx.get(claimRef),
        tx.get(bundleRef),
        tx.get(oldShelterRef),
        tx.get(newShelterRef),
      ]);
      if (!claimSnap.exists() || !bundleSnap.exists() || !oldSnap.exists() || !newSnap.exists()) {
        throw new Error('Linked record missing for reroute.');
      }
      const curClaim = claimSnap.data() as Claim;
      const curBundle = bundleSnap.data() as Bundle;
      const oldShelter = oldSnap.data() as Shelter;
      const newShelter = newSnap.data() as Shelter;

      if (curClaim.volunteerUid !== actor.uid) {
        throw new ConflictError('NOT_OWNER', 'Only the claim owner can reroute this delivery.');
      }
      if (curClaim.status === 'delivered' || curClaim.status === 'released') {
        throw new ConflictError('INVALID_STATE', 'Cannot reroute a closed claim.');
      }

      tx.update(oldShelterRef, {
        blanketsEnRoute: Math.max(0, oldShelter.blanketsEnRoute - curBundle.blanketCount),
        jacketsEnRoute: Math.max(0, oldShelter.jacketsEnRoute - curBundle.jacketCount),
        updatedAt: serverTimestamp(),
      });

      tx.update(newShelterRef, {
        blanketsEnRoute: newShelter.blanketsEnRoute + curBundle.blanketCount,
        jacketsEnRoute: newShelter.jacketsEnRoute + curBundle.jacketCount,
        updatedAt: serverTimestamp(),
      });

      tx.update(bundleRef, {
        shelterId: newShelter.id,
        shelterName: newShelter.name,
        version: curBundle.version + 1,
        updatedAt: serverTimestamp(),
      });

      tx.update(claimRef, {
        shelterId: newShelter.id,
        shelterName: newShelter.name,
        shelterNeedRevisionAtClaim: newShelter.needRevision,
        needsReview: false,
        note: sanitizeText(`Rerouted from ${oldShelter.name} to ${newShelter.name}.`, LIMITS.claimNote),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'reroute',
        summary: `Rerouted ${curClaim.bundleLabel} from ${oldShelter.name} to ${newShelter.name}.`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Volunteer',
        collectionPointId: curClaim.collectionPointId,
        shelterId: newShelter.id,
        bundleId: curBundle.id,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `claims/${claim.id}`);
    }
    throw err;
  }
}

/**
 * Updates a shelter's requested counts mid-route, bumps needRevision,
 * and flags every active claim heading to that shelter for volunteer review.
 */
export async function updateShelterNeedsAtomic(
  actor: { uid: string; displayName: string },
  shelterId: string,
  input: {
    blanketsNeeded: number;
    jacketsNeeded: number;
    priority: ShelterPriority;
    changeNote: string;
  }
): Promise<{ flaggedClaims: number; newRevision: number }> {
  const shelterRef = doc(db, 'shelters', shelterId);
  const blanketsNeeded = clampInt(input.blanketsNeeded, 0, LIMITS.maxStock);
  const jacketsNeeded = clampInt(input.jacketsNeeded, 0, LIMITS.maxStock);
  const changeNote = sanitizeText(input.changeNote, LIMITS.needChangeNote) || 'Updated mid-route demand.';

  try {
    // Query active claims pointing to this shelter first
    const claimsQuery = query(
      collection(db, 'claims'),
      where('orgScope', '==', ORG_SCOPE),
      where('shelterId', '==', shelterId),
      limit(50)
    );
    const activeClaimsSnap = await getDocs(claimsQuery);
    const activeClaimDocs = activeClaimsSnap.docs.filter((d) => {
      const status = d.data()?.status;
      return status === 'claimed' || status === 'picked_up';
    });

    const newRevision = await runTransaction(db, async (tx) => {
      const shelterSnap = await tx.get(shelterRef);
      if (!shelterSnap.exists()) throw new Error('Shelter not found.');
      const shelter = shelterSnap.data() as Shelter;
      const nextRev = shelter.needRevision + 1;

      tx.update(shelterRef, {
        blanketsNeeded,
        jacketsNeeded,
        priority: input.priority,
        lastNeedChangeNote: changeNote,
        needRevision: nextRev,
        updatedAt: serverTimestamp(),
      });

      for (const claimDoc of activeClaimDocs) {
        tx.update(doc(db, 'claims', claimDoc.id), {
          needsReview: true,
          note: sanitizeText(`Shelter updated to ${blanketsNeeded}B / ${jacketsNeeded}J (${changeNote})`, LIMITS.claimNote),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = makeSafeId('log');
      tx.set(doc(db, 'activityLogs', logId), {
        id: logId,
        orgScope: ORG_SCOPE,
        eventType: 'need_changed',
        summary: `${shelter.name} revised needs to ${blanketsNeeded}B / ${jacketsNeeded}J (rev ${nextRev}). ${activeClaimDocs.length} active claim${activeClaimDocs.length === 1 ? '' : 's'} flagged.`,
        actorUid: actor.uid,
        actorName: sanitizeText(actor.displayName, LIMITS.displayName) || 'Coordinator',
        collectionPointId: '',
        shelterId: shelter.id,
        bundleId: '',
        createdAt: serverTimestamp(),
      });

      return nextRev;
    });

    return { flaggedClaims: activeClaimDocs.length, newRevision };
  } catch (err) {
    if (isPermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, `shelters/${shelterId}`);
    }
    throw err;
  }
}

/**
 * Fires two real concurrent Firestore transactions against the exact same available bundle
 * to prove that optimistic locking allows exactly one claim and safely blocks the second.
 */
export async function runConcurrentClaimRaceTest(
  actor: { uid: string; displayName: string },
  bundle: Bundle,
  shelterId: string
): Promise<RaceTestResult> {
  const attemptA = claimBundleAtomic(
    { uid: actor.uid, displayName: `${actor.displayName} (Device A)` },
    bundle.id,
    bundle.version,
    shelterId,
    'Concurrent race test — Device A'
  );
  const attemptB = claimBundleAtomic(
    { uid: actor.uid, displayName: `${actor.displayName} (Device B)` },
    bundle.id,
    bundle.version,
    shelterId,
    'Concurrent race test — Device B'
  );

  const [resA, resB] = await Promise.allSettled([attemptA, attemptB]);

  let winnerAttempt = 'None';
  let blockedAttempt = 'None';
  let finalVersion = bundle.version;
  let message = 'Neither request succeeded.';

  if (resA.status === 'fulfilled' && resB.status === 'rejected') {
    winnerAttempt = 'Device A claimed';
    blockedAttempt = 'Device B blocked';
    finalVersion = resA.value.newVersion;
    message = resB.reason instanceof Error ? resB.reason.message : 'Version conflict detected.';
  } else if (resB.status === 'fulfilled' && resA.status === 'rejected') {
    winnerAttempt = 'Device B claimed';
    blockedAttempt = 'Device A blocked';
    finalVersion = resB.value.newVersion;
    message = resA.reason instanceof Error ? resA.reason.message : 'Version conflict detected.';
  } else if (resA.status === 'rejected' && resB.status === 'rejected') {
    winnerAttempt = 'Both blocked';
    blockedAttempt = 'Stale version';
    message = resA.reason instanceof Error ? resA.reason.message : 'Both attempts rejected.';
  }

  return {
    bundleLabel: bundle.label,
    winnerAttempt,
    blockedAttempt,
    finalVersion,
    message,
    ranAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  };
}

export function formatClockMs(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number, len = 2) => String(n).padStart(len, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
}

/**
 * Executes a real Firestore atomic claim while recording exact click and settlement timestamps
 * so the UI can prove which account clicked first and why the second account was blocked.
 */
export async function claimOrderTimed(
  actor: { uid: string; displayName: string },
  side: 'A' | 'B',
  accountLabel: string,
  bundle: Bundle,
  shelterId: string
): Promise<TimedClaimOutcome> {
  const clickedAtMs = Date.now();
  const clickedAtClock = formatClockMs(clickedAtMs);
  const perfStart = performance.now();

  try {
    const res = await claimBundleAtomic(
      { uid: actor.uid, displayName: sanitizeText(accountLabel, LIMITS.displayName) || actor.displayName },
      bundle.id,
      bundle.version,
      shelterId,
      `First-click demo (${accountLabel})`
    );
    const settledAtMs = Date.now();
    return {
      side,
      accountLabel,
      status: 'won',
      clickedAtMs,
      settledAtMs,
      durationMs: Math.max(1, Math.round(performance.now() - perfStart)),
      clickedAtClock,
      message: `Committed first and locked ${bundle.label} at v${res.newVersion}.`,
      newVersion: res.newVersion,
    };
  } catch (err) {
    const settledAtMs = Date.now();
    return {
      side,
      accountLabel,
      status: 'blocked',
      clickedAtMs,
      settledAtMs,
      durationMs: Math.max(1, Math.round(performance.now() - perfStart)),
      clickedAtClock,
      message: err instanceof Error ? err.message : 'Claim rejected due to a concurrent update.',
    };
  }
}

/**
 * Creates 3 fresh real demo orders (bundles) in Firestore so users can test
 * "first click wins" races immediately—both side-by-side and across two browser windows.
 */
export async function createDemoOrdersBatch(
  actor: { uid: string; displayName: string },
  points: CollectionPoint[],
  shelters: Shelter[]
): Promise<number> {
  let workingPoints = points;
  if (workingPoints.length === 0 || shelters.length === 0) {
    await seedStarterData(actor);
    const ptsSnap = await getDocs(
      query(collection(db, 'collectionPoints'), where('orgScope', '==', ORG_SCOPE), limit(10))
    );
    workingPoints = ptsSnap.docs.map((d) => d.data() as CollectionPoint);
  }

  if (workingPoints.length === 0) {
    throw new Error('Could not find any collection points for demo orders.');
  }

  const stamp = Math.floor(100 + (Date.now() % 900));
  const templates = [
    {
      label: `Demo Order #${stamp}-A`,
      blanketCount: 10,
      jacketCount: 2,
      sizeNote: 'Demo race · Heavy wool blankets',
      pointIdx: 0,
    },
    {
      label: `Demo Order #${stamp}-B`,
      blanketCount: 2,
      jacketCount: 8,
      sizeNote: 'Demo race · Insulated parkas M/L',
      pointIdx: Math.min(1, workingPoints.length - 1),
    },
    {
      label: `Demo Order #${stamp}-C`,
      blanketCount: 6,
      jacketCount: 6,
      sizeNote: 'Demo race · Mixed family kit',
      pointIdx: Math.min(2, workingPoints.length - 1),
    },
  ];

  for (const tpl of templates) {
    const point = workingPoints[tpl.pointIdx];
    await createBundleAndRestock(actor, {
      collectionPointId: point.id,
      label: tpl.label,
      blanketCount: tpl.blanketCount,
      jacketCount: tpl.jacketCount,
      sizeNote: tpl.sizeNote,
    });
  }

  return templates.length;
}

