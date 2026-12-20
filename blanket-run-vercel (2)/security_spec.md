# Blanket Run Security Specification

## 1. Data Invariants
1. **PII Isolation**: User email addresses live strictly in `/users/{userId}` and can only be read by the document owner or a verified admin. Shared operational collections (`/collectionPoints`, `/bundles`, `/shelters`, `/claims`, `/activityLogs`) store display names only and never expose emails or phone numbers.
2. **Verified Volunteer Writes**: All write operations require an authenticated account with `request.auth.token.email_verified == true`.
3. **No Self-Assigned Coordinator/Admin Role**: On `/users/{userId}` creation, a caller may only set `role == 'volunteer'` unless they are already an admin. Users cannot mutate `role`, `uid`, or `createdAt` on update.
4. **Strict Single-Claim Integrity**: A bundle can only transition from `available` to `claimed` when `claimedByUid == request.auth.uid`, `version == existing().version + 1`, and a valid `claimId` and `shelterId` exist.
5. **Terminal State Locking**: Once a `bundle` is `delivered` or a `claim` is `delivered` or `released`, non-admin users cannot revert or modify the record.
6. **Parent Existence & Org Scope**: Bundles require an existing `collectionPointId`. Claims require existing `bundleId`, `collectionPointId`, and `shelterId`. Every shared operational doc must carry `orgScope == 'blanket-run'`.
7. **Temporal & Numeric Bounds**: All `createdAt` / `updatedAt` timestamps must equal `request.time`. All stock counts (`blanketsAvailable`, `jacketsAvailable`, `blanketsNeeded`, `jacketsNeeded`, etc.) must be integers in `[0, 100000]`.
8. **Immutable Audit Trail**: `/activityLogs/{logId}` documents are append-only (`update` and `delete` denied for non-admins).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoof (User Profile)**: Non-admin creates `/users/victim_uid` with `uid: "victim_uid"`.
2. **Role Escalation**: Volunteer creates `/users/self_uid` with `role: "coordinator"`.
3. **PII Blanket Read**: Volunteer A reads `/users/volunteer_b` or lists `/users`.
4. **Shadow Field Injection**: Volunteer creates a `bundle` with extra field `isAdminApproved: true`.
5. **Unverified Email Write**: Auth token has `email_verified: false` creating a `collectionPoint`.
6. **ID Poisoning**: Creating `/bundles/<200-char-invalid-id!@#>`.
7. **Negative Stock Manipulation**: Updating `collectionPoint.blanketsAvailable` to `-5`.
8. **Hijacking Another Volunteer's Bundle**: Volunteer B marks Volunteer A's `claimed` bundle as `delivered` or swaps `claimedByUid`.
9. **Terminal State Tampering**: Changing a `delivered` claim back to `claimed`.
10. **Version Skip / Stale Write**: Updating a bundle without incrementing `version` by exactly `+1`.
11. **Timestamp Forgery**: Creating a `claim` with a hardcoded past ISO timestamp instead of `request.time`.
12. **Audit Log Deletion**: Volunteer attempts to delete or edit an entry in `/activityLogs/{logId}`.
