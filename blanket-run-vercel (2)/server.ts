import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';

const ORG_SCOPE = 'blanket-run';
const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const IS_PROD = process.env.NODE_ENV === 'production';
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const ALLOWED_BUNDLE_STATUSES = new Set(['available', 'claimed', 'in_transit', 'delivered']);
const ALLOWED_CLAIM_STATUSES = new Set(['claimed', 'picked_up', 'delivered', 'released']);
const ALLOWED_PRIORITIES = new Set(['critical', 'urgent', 'standard']);

interface FirebaseAppletConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

interface VerifiedCaller {
  uid: string;
  displayName: string;
  idToken: string;
}

type AuthedRequest = Request & { caller?: VerifiedCaller };

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig: FirebaseAppletConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
  firebaseConfig.projectId
)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents`;

const DOC_PATH_PREFIX = `projects/${firebaseConfig.projectId}/databases/${firebaseConfig.firestoreDatabaseId}/documents`;
const AUTH_LOOKUP_URL = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
  firebaseConfig.apiKey
)}`;

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, maxLen);
}

function clampInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Math.trunc(value);
  if (rounded < min || rounded > max) return null;
  return rounded;
}

function makeSafeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Firestore REST value converters
function fromFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val) return null;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number.parseInt(String(val.integerValue), 10);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const arr = (val.arrayValue as { values?: Record<string, unknown>[] }).values || [];
    return arr.map((item) => fromFirestoreValue(item));
  }
  if ('mapValue' in val) {
    const fields = (val.mapValue as { fields?: Record<string, Record<string, unknown>> }).fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function toFirestoreValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    if (Number.isInteger(value)) return { integerValue: String(value) };
    return { doubleValue: value };
  }
  if (typeof value === 'string') return { stringValue: value };
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof value === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      fields[k] = toFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function toFirestoreFields(obj: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(obj)) {
    fields[k] = toFirestoreValue(v);
  }
  return fields;
}

function docToObject(doc: { name?: string; fields?: Record<string, Record<string, unknown>>; updateTime?: string }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (doc.fields) {
    for (const [k, v] of Object.entries(doc.fields)) {
      out[k] = fromFirestoreValue(v);
    }
  }
  if (!out.id && doc.name) {
    out.id = doc.name.split('/').pop() || '';
  }
  return out;
}

async function firestoreFetch(
  url: string,
  idToken: string,
  init: RequestInit = {}
): Promise<globalThis.Response> {
  return fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
      ...(init.headers || {}),
    },
  });
}

async function runOrgQuery(
  collectionId: string,
  idToken: string,
  options: {
    limit?: number;
    extraFilters?: Array<{ field: string; value: string }>;
  } = {}
): Promise<Array<Record<string, unknown>>> {
  const filters: Array<Record<string, unknown>> = [
    {
      fieldFilter: {
        field: { fieldPath: 'orgScope' },
        op: 'EQUAL',
        value: { stringValue: ORG_SCOPE },
      },
    },
  ];
  for (const f of options.extraFilters || []) {
    filters.push({
      fieldFilter: {
        field: { fieldPath: f.field },
        op: 'EQUAL',
        value: { stringValue: f.value },
      },
    });
  }

  const whereClause =
    filters.length === 1
      ? filters[0]
      : { compositeFilter: { op: 'AND', filters } };

  const resp = await firestoreFetch(`${FIRESTORE_BASE}:runQuery`, idToken, {
    method: 'POST',
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: whereClause,
        limit: options.limit ?? 120,
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw Object.assign(new Error(`Database query failed (${resp.status}).`), {
      status: resp.status === 403 ? 403 : 502,
      detail: errText,
    });
  }

  const rows = (await resp.json()) as Array<{ document?: { name?: string; fields?: Record<string, Record<string, unknown>> } }>;
  return rows.filter((r) => Boolean(r.document)).map((r) => docToObject(r.document!));
}

async function getDocumentById(
  collectionId: string,
  docId: string,
  idToken: string,
  transaction?: string
): Promise<{ data: Record<string, unknown>; name: string } | null> {
  const txQuery = transaction ? `?transaction=${encodeURIComponent(transaction)}` : '';
  const resp = await firestoreFetch(
    `${FIRESTORE_BASE}/${encodeURIComponent(collectionId)}/${encodeURIComponent(docId)}${txQuery}`,
    idToken
  );
  if (resp.status === 404) return null;
  if (!resp.ok) {
    throw Object.assign(new Error(`Database read failed (${resp.status}).`), {
      status: resp.status === 403 ? 403 : 502,
    });
  }
  const doc = (await resp.json()) as { name: string; fields?: Record<string, Record<string, unknown>> };
  return { data: docToObject(doc), name: doc.name };
}

async function rollbackTx(transaction: string, idToken: string): Promise<void> {
  try {
    await firestoreFetch(`${FIRESTORE_BASE}:rollback`, idToken, {
      method: 'POST',
      body: JSON.stringify({ transaction }),
    });
  } catch {
    // Best-effort cleanup
  }
}

async function requireFirebaseAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization: Bearer <firebase_id_token> header.' });
    return;
  }
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 4096) {
    res.status(401).json({ error: 'Invalid Bearer token format.' });
    return;
  }

  try {
    const resp = await fetch(AUTH_LOOKUP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!resp.ok) {
      res.status(401).json({ error: 'Token verification failed. Sign in again to obtain a fresh ID token.' });
      return;
    }
    const payload = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        displayName?: string;
        email?: string;
        emailVerified?: boolean;
      }>;
    };
    const user = payload.users?.[0];
    if (!user || !user.localId) {
      res.status(401).json({ error: 'Invalid user session.' });
      return;
    }
    if (!user.emailVerified) {
      res.status(403).json({ error: 'Verified email required to access Blanket Run API.' });
      return;
    }

    const fallbackName = typeof user.email === 'string' ? user.email.split('@')[0] : 'Volunteer';
    req.caller = {
      uid: user.localId,
      displayName: sanitizeText(user.displayName || fallbackName, 80) || 'Volunteer',
      idToken,
    };
    next();
  } catch {
    res.status(502).json({ error: 'Unable to verify authentication token right now.' });
  }
}

const API_DOCS = {
  service: 'Blanket Run Dispatch API',
  version: '1.0.0',
  authentication: 'Pass a verified Firebase ID token via Authorization: Bearer <idToken> for all operational endpoints.',
  endpoints: [
    {
      method: 'GET',
      path: '/api/health',
      auth: 'Public',
      description: 'Check server status and uptime timestamp.',
    },
    {
      method: 'GET',
      path: '/api/docs',
      auth: 'Public',
      description: 'List all available REST endpoints and payload formats.',
    },
    {
      method: 'GET',
      path: '/api/summary',
      auth: 'Bearer token',
      description: 'Aggregated stock availability, shelter gaps, active pickups, and delivered units.',
    },
    {
      method: 'GET',
      path: '/api/points',
      auth: 'Bearer token',
      description: 'List all neighborhood collection points and live reserved vs. available totals.',
    },
    {
      method: 'GET',
      path: '/api/bundles',
      auth: 'Bearer token',
      description: 'List donation bundles. Supports ?status=available|claimed|in_transit|delivered.',
    },
    {
      method: 'GET',
      path: '/api/bundles/:id',
      auth: 'Bearer token',
      description: 'Fetch a single bundle by ID including current optimistic lock version.',
    },
    {
      method: 'POST',
      path: '/api/bundles/:id/claim',
      auth: 'Bearer token',
      description: 'Atomically claim a bundle inside a Firestore transaction. Returns 409 Conflict if another volunteer claimed it first or version changed.',
      body: {
        shelterId: 'shl_harborview',
        expectedVersion: 1,
        note: 'Picking up at 18:15',
      },
    },
    {
      method: 'GET',
      path: '/api/shelters',
      auth: 'Bearer token',
      description: 'List shelter requests sorted by priority (critical, urgent, standard).',
    },
    {
      method: 'PATCH',
      path: '/api/shelters/:id/needs',
      auth: 'Bearer token',
      description: 'Revise a shelter request mid-route, bump needRevision, and flag active claims for review.',
      body: {
        blanketsNeeded: 18,
        jacketsNeeded: 10,
        priority: 'critical',
        changeNote: 'Walk-in donations shifted jacket need higher.',
      },
    },
    {
      method: 'GET',
      path: '/api/claims',
      auth: 'Bearer token',
      description: 'List volunteer claims. Supports ?status=claimed|picked_up|delivered|released.',
    },
    {
      method: 'GET',
      path: '/api/activity',
      auth: 'Bearer token',
      description: 'List recent audit events. Supports ?limit=1..60.',
    },
  ],
};

export function makeServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '64kb' }));

  // Public metadata routes
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'blanket-run-api',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/docs', (_req, res) => {
    res.json(API_DOCS);
  });

  // Protected summary
  app.get('/api/summary', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const idToken = req.caller!.idToken;
      const [points, bundles, shelters, claims] = await Promise.all([
        runOrgQuery('collectionPoints', idToken, { limit: 50 }),
        runOrgQuery('bundles', idToken, { limit: 120 }),
        runOrgQuery('shelters', idToken, { limit: 50 }),
        runOrgQuery('claims', idToken, { limit: 120 }),
      ]);

      const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
      const blanketsAvailable = points.reduce((s, p) => s + num(p.blanketsAvailable), 0);
      const jacketsAvailable = points.reduce((s, p) => s + num(p.jacketsAvailable), 0);
      const blanketsReserved = points.reduce((s, p) => s + num(p.blanketsReserved), 0);
      const jacketsReserved = points.reduce((s, p) => s + num(p.jacketsReserved), 0);
      const blanketsGap = shelters.reduce(
        (s, sh) => s + Math.max(0, num(sh.blanketsNeeded) - num(sh.blanketsFulfilled) - num(sh.blanketsEnRoute)),
        0
      );
      const jacketsGap = shelters.reduce(
        (s, sh) => s + Math.max(0, num(sh.jacketsNeeded) - num(sh.jacketsFulfilled) - num(sh.jacketsEnRoute)),
        0
      );
      const blanketsDelivered = shelters.reduce((s, sh) => s + num(sh.blanketsFulfilled), 0);
      const jacketsDelivered = shelters.reduce((s, sh) => s + num(sh.jacketsFulfilled), 0);
      const activeClaims = claims.filter((c) => c.status === 'claimed' || c.status === 'picked_up');
      const flaggedClaims = activeClaims.filter((c) => c.needsReview === true);

      res.json({
        orgScope: ORG_SCOPE,
        counts: {
          collectionPoints: points.length,
          bundlesTotal: bundles.length,
          bundlesAvailable: bundles.filter((b) => b.status === 'available').length,
          shelters: shelters.length,
          activeClaims: activeClaims.length,
          flaggedClaims: flaggedClaims.length,
        },
        inventory: {
          blanketsAvailable,
          jacketsAvailable,
          blanketsReserved,
          jacketsReserved,
          blanketsGap,
          jacketsGap,
          blanketsDelivered,
          jacketsDelivered,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/points', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const points = await runOrgQuery('collectionPoints', req.caller!.idToken, { limit: 50 });
      points.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
      res.json({ items: points, count: points.length });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/bundles', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const statusParam = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      if (statusParam && !ALLOWED_BUNDLE_STATUSES.has(statusParam)) {
        res.status(400).json({ error: 'Invalid status filter. Use available, claimed, in_transit, or delivered.' });
        return;
      }
      const extraFilters = statusParam ? [{ field: 'status', value: statusParam }] : [];
      const bundles = await runOrgQuery('bundles', req.caller!.idToken, { limit: 120, extraFilters });
      bundles.sort((a, b) => String(a.label || '').localeCompare(String(b.label || '')));
      res.json({ items: bundles, count: bundles.length });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/bundles/:id', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const bundleId = req.params.id;
      if (!SAFE_ID_RE.test(bundleId)) {
        res.status(400).json({ error: 'Invalid bundle ID.' });
        return;
      }
      const found = await getDocumentById('bundles', bundleId, req.caller!.idToken);
      if (!found || found.data.orgScope !== ORG_SCOPE) {
        res.status(404).json({ error: 'Bundle not found.' });
        return;
      }
      res.json(found.data);
    } catch (err) {
      next(err);
    }
  });

  // Atomic claim endpoint with optimistic lock check
  app.post('/api/bundles/:id/claim', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const bundleId = req.params.id;
      if (!SAFE_ID_RE.test(bundleId)) {
        res.status(400).json({ error: 'Invalid bundle ID.' });
        return;
      }
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Request body must be a JSON object.' });
        return;
      }

      const shelterId = typeof req.body.shelterId === 'string' ? req.body.shelterId.trim() : '';
      if (!SAFE_ID_RE.test(shelterId)) {
        res.status(400).json({ error: 'Valid shelterId is required.' });
        return;
      }

      const expectedVersion = clampInt(req.body.expectedVersion, 1, 1_000_000);
      if (expectedVersion === null) {
        res.status(400).json({ error: 'expectedVersion must be a positive integer.' });
        return;
      }

      const note = sanitizeText(req.body.note, 160);
      const caller = req.caller!;
      const nowIso = new Date().toISOString();

      // Begin real Firestore transaction
      const beginResp = await firestoreFetch(`${FIRESTORE_BASE}:beginTransaction`, caller.idToken, {
        method: 'POST',
        body: JSON.stringify({ options: { readWrite: {} } }),
      });
      if (!beginResp.ok) {
        throw Object.assign(new Error('Could not start database transaction.'), { status: 502 });
      }
      const { transaction } = (await beginResp.json()) as { transaction: string };

      const bundleEntry = await getDocumentById('bundles', bundleId, caller.idToken, transaction);
      if (!bundleEntry || bundleEntry.data.orgScope !== ORG_SCOPE) {
        await rollbackTx(transaction, caller.idToken);
        res.status(404).json({ error: 'Bundle not found.' });
        return;
      }
      const bundle = bundleEntry.data;
      if (bundle.status !== 'available') {
        await rollbackTx(transaction, caller.idToken);
        res.status(409).json({
          error: 'ALREADY_CLAIMED',
          message: `${String(bundle.label)} was already claimed by ${String(bundle.claimedByName || 'another volunteer')}.`,
          currentVersion: bundle.version,
        });
        return;
      }
      if (Number(bundle.version) !== expectedVersion) {
        await rollbackTx(transaction, caller.idToken);
        res.status(409).json({
          error: 'VERSION_MISMATCH',
          message: `${String(bundle.label)} changed while you were viewing it (expected v${expectedVersion}, found v${String(bundle.version)}).`,
          currentVersion: bundle.version,
        });
        return;
      }

      const pointId = String(bundle.collectionPointId || '');
      const [pointEntry, shelterEntry] = await Promise.all([
        getDocumentById('collectionPoints', pointId, caller.idToken, transaction),
        getDocumentById('shelters', shelterId, caller.idToken, transaction),
      ]);
      if (!pointEntry || !shelterEntry) {
        await rollbackTx(transaction, caller.idToken);
        res.status(404).json({ error: 'Linked collection point or shelter not found.' });
        return;
      }

      const point = pointEntry.data;
      const shelter = shelterEntry.data;
      const blanketCount = Number(bundle.blanketCount || 0);
      const jacketCount = Number(bundle.jacketCount || 0);
      const nextVersion = Number(bundle.version) + 1;
      const claimId = makeSafeId('clm');
      const logId = makeSafeId('log');

      const writes = [
        {
          update: {
            name: `${DOC_PATH_PREFIX}/bundles/${bundleId}`,
            fields: toFirestoreFields({
              status: 'claimed',
              claimedByUid: caller.uid,
              claimedByName: caller.displayName,
              claimId,
              shelterId,
              shelterName: String(shelter.name || ''),
              version: nextVersion,
            }),
          },
          updateMask: {
            fieldPaths: [
              'status',
              'claimedByUid',
              'claimedByName',
              'claimId',
              'shelterId',
              'shelterName',
              'version',
            ],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
        {
          update: {
            name: `${DOC_PATH_PREFIX}/collectionPoints/${pointId}`,
            fields: toFirestoreFields({
              blanketsAvailable: Math.max(0, Number(point.blanketsAvailable || 0) - blanketCount),
              jacketsAvailable: Math.max(0, Number(point.jacketsAvailable || 0) - jacketCount),
              blanketsReserved: Number(point.blanketsReserved || 0) + blanketCount,
              jacketsReserved: Number(point.jacketsReserved || 0) + jacketCount,
              version: Number(point.version || 1) + 1,
            }),
          },
          updateMask: {
            fieldPaths: [
              'blanketsAvailable',
              'jacketsAvailable',
              'blanketsReserved',
              'jacketsReserved',
              'version',
            ],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
        {
          update: {
            name: `${DOC_PATH_PREFIX}/shelters/${shelterId}`,
            fields: toFirestoreFields({
              blanketsEnRoute: Number(shelter.blanketsEnRoute || 0) + blanketCount,
              jacketsEnRoute: Number(shelter.jacketsEnRoute || 0) + jacketCount,
            }),
          },
          updateMask: { fieldPaths: ['blanketsEnRoute', 'jacketsEnRoute'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
        {
          update: {
            name: `${DOC_PATH_PREFIX}/claims/${claimId}`,
            fields: toFirestoreFields({
              id: claimId,
              orgScope: ORG_SCOPE,
              bundleId,
              bundleLabel: String(bundle.label || ''),
              collectionPointId: pointId,
              collectionPointName: String(point.name || ''),
              shelterId,
              shelterName: String(shelter.name || ''),
              volunteerUid: caller.uid,
              volunteerName: caller.displayName,
              blanketCount,
              jacketCount,
              shelterNeedRevisionAtClaim: Number(shelter.needRevision || 1),
              status: 'claimed',
              needsReview: false,
              note,
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [
            { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        },
        {
          update: {
            name: `${DOC_PATH_PREFIX}/activityLogs/${logId}`,
            fields: toFirestoreFields({
              id: logId,
              orgScope: ORG_SCOPE,
              eventType: 'claim',
              summary: `${caller.displayName} claimed ${String(bundle.label)} via API (v${expectedVersion}→v${nextVersion}) for ${String(shelter.name)}.`,
              actorUid: caller.uid,
              actorName: caller.displayName,
              collectionPointId: pointId,
              shelterId,
              bundleId,
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ];

      const commitResp = await firestoreFetch(`${FIRESTORE_BASE}:commit`, caller.idToken, {
        method: 'POST',
        body: JSON.stringify({ transaction, writes }),
      });

      if (!commitResp.ok) {
        if (commitResp.status === 409 || commitResp.status === 403 || commitResp.status === 400) {
          res.status(409).json({
            error: 'CONFLICT',
            message: 'Another volunteer claimed or modified this bundle first. Refresh and retry.',
          });
          return;
        }
        throw Object.assign(new Error('Transaction commit failed.'), { status: 502 });
      }

      res.status(200).json({
        claimId,
        bundleId,
        shelterId,
        newVersion: nextVersion,
        claimedAt: nowIso,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/shelters', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const shelters = await runOrgQuery('shelters', req.caller!.idToken, { limit: 50 });
      const priorityRank: Record<string, number> = { critical: 0, urgent: 1, standard: 2 };
      shelters.sort(
        (a, b) =>
          (priorityRank[String(a.priority)] ?? 3) - (priorityRank[String(b.priority)] ?? 3) ||
          String(a.name || '').localeCompare(String(b.name || ''))
      );
      res.json({ items: shelters, count: shelters.length });
    } catch (err) {
      next(err);
    }
  });

  app.patch('/api/shelters/:id/needs', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const shelterId = req.params.id;
      if (!SAFE_ID_RE.test(shelterId)) {
        res.status(400).json({ error: 'Invalid shelter ID.' });
        return;
      }
      if (!isPlainObject(req.body)) {
        res.status(400).json({ error: 'Request body must be a JSON object.' });
        return;
      }

      const blanketsNeeded = clampInt(req.body.blanketsNeeded, 0, 100_000);
      const jacketsNeeded = clampInt(req.body.jacketsNeeded, 0, 100_000);
      const priority = typeof req.body.priority === 'string' ? req.body.priority.trim() : '';
      const changeNote = sanitizeText(req.body.changeNote, 160) || 'Revised via API.';

      if (blanketsNeeded === null || jacketsNeeded === null) {
        res.status(400).json({ error: 'blanketsNeeded and jacketsNeeded must be integers between 0 and 100000.' });
        return;
      }
      if (!ALLOWED_PRIORITIES.has(priority)) {
        res.status(400).json({ error: 'priority must be critical, urgent, or standard.' });
        return;
      }

      const caller = req.caller!;
      const activeClaims = (
        await runOrgQuery('claims', caller.idToken, {
          limit: 50,
          extraFilters: [{ field: 'shelterId', value: shelterId }],
        })
      ).filter((c) => c.status === 'claimed' || c.status === 'picked_up');

      const beginResp = await firestoreFetch(`${FIRESTORE_BASE}:beginTransaction`, caller.idToken, {
        method: 'POST',
        body: JSON.stringify({ options: { readWrite: {} } }),
      });
      if (!beginResp.ok) {
        throw Object.assign(new Error('Could not start database transaction.'), { status: 502 });
      }
      const { transaction } = (await beginResp.json()) as { transaction: string };

      const shelterEntry = await getDocumentById('shelters', shelterId, caller.idToken, transaction);
      if (!shelterEntry || shelterEntry.data.orgScope !== ORG_SCOPE) {
        await rollbackTx(transaction, caller.idToken);
        res.status(404).json({ error: 'Shelter not found.' });
        return;
      }
      const nextRev = Number(shelterEntry.data.needRevision || 1) + 1;
      const logId = makeSafeId('log');

      const writes: Array<Record<string, unknown>> = [
        {
          update: {
            name: `${DOC_PATH_PREFIX}/shelters/${shelterId}`,
            fields: toFirestoreFields({
              blanketsNeeded,
              jacketsNeeded,
              priority,
              lastNeedChangeNote: changeNote,
              needRevision: nextRev,
            }),
          },
          updateMask: {
            fieldPaths: ['blanketsNeeded', 'jacketsNeeded', 'priority', 'lastNeedChangeNote', 'needRevision'],
          },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        },
        ...activeClaims.map((claim) => ({
          update: {
            name: `${DOC_PATH_PREFIX}/claims/${String(claim.id)}`,
            fields: toFirestoreFields({
              needsReview: true,
              note: sanitizeText(`Shelter updated to ${blanketsNeeded}B / ${jacketsNeeded}J (${changeNote})`, 160),
            }),
          },
          updateMask: { fieldPaths: ['needsReview', 'note'] },
          updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
        })),
        {
          update: {
            name: `${DOC_PATH_PREFIX}/activityLogs/${logId}`,
            fields: toFirestoreFields({
              id: logId,
              orgScope: ORG_SCOPE,
              eventType: 'need_changed',
              summary: `${String(shelterEntry.data.name)} revised via API to ${blanketsNeeded}B / ${jacketsNeeded}J (rev ${nextRev}). ${activeClaims.length} active claim${activeClaims.length === 1 ? '' : 's'} flagged.`,
              actorUid: caller.uid,
              actorName: caller.displayName,
              collectionPointId: '',
              shelterId,
              bundleId: '',
            }),
          },
          currentDocument: { exists: false },
          updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        },
      ];

      const commitResp = await firestoreFetch(`${FIRESTORE_BASE}:commit`, caller.idToken, {
        method: 'POST',
        body: JSON.stringify({ transaction, writes }),
      });
      if (!commitResp.ok) {
        throw Object.assign(new Error('Failed to commit shelter revision.'), {
          status: commitResp.status === 403 ? 403 : 502,
        });
      }

      res.json({
        shelterId,
        newRevision: nextRev,
        flaggedClaims: activeClaims.length,
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/claims', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const statusParam = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      if (statusParam && !ALLOWED_CLAIM_STATUSES.has(statusParam)) {
        res.status(400).json({ error: 'Invalid status filter. Use claimed, picked_up, delivered, or released.' });
        return;
      }
      const extraFilters = statusParam ? [{ field: 'status', value: statusParam }] : [];
      const claims = await runOrgQuery('claims', req.caller!.idToken, { limit: 120, extraFilters });
      claims.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      res.json({ items: claims, count: claims.length });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/activity', requireFirebaseAuth, async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const rawLimit = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 40;
      const limitCount = Number.isFinite(rawLimit) ? Math.min(60, Math.max(1, rawLimit)) : 40;
      const logs = await runOrgQuery('activityLogs', req.caller!.idToken, { limit: limitCount });
      logs.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      res.json({ items: logs.slice(0, limitCount), count: Math.min(logs.length, limitCount) });
    } catch (err) {
      next(err);
    }
  });

  // Unknown API routes return clean JSON 404
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found. Visit GET /api/docs for available routes.' });
  });

  // Centralized error handler (no stack traces leaked)
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const status = typeof err.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    const message = status >= 500 ? 'Internal server error.' : err.message || 'Request failed.';
    res.status(status).json({ error: message });
  });

  return app;
}

async function start() {
  const app = makeServer();

  if (IS_PROD) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Blanket Run server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  void start();
}
