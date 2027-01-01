# Security Specification: Relay Firestore Rules

## 1. Data Invariants

1. Every user document at `/users/{userId}` is private to `request.auth.uid == userId` with verified email on writes.
2. Every `/runs/{runId}`, `/ideas/{ideaId}`, `/decisions/{decisionId}`, and `/chats/{messageId}` belongs to an explicit `ownerId` equal to `request.auth.uid`. No cross-user reads or list queries are permitted.
3. Every `/runs/{runId}/checkpoints/{checkpointId}` verifies its parent `/runs/{runId}` exists and is owned by `request.auth.uid` (Master Gate pattern).
4. All document IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` chars.
5. Every string field enforces strict `.size()` upper bounds; no shadow fields are allowed (`hasOnly`).
6. All `createdAt` / `updatedAt` fields are validated strictly against `request.time`.
7. `ownerId` and `createdAt` are immutable on updates.

## 2. The "Dirty Dozen" Payloads

1. Unauthenticated read of `/runs/run-1` -> PERMISSION_DENIED.
2. Cross-user read of `/users/other-uid` -> PERMISSION_DENIED.
3. Unverified email user creating `/runs/run-1` -> PERMISSION_DENIED.
4. Spoofed `ownerId` creating `/runs/run-1` with `ownerId: "victim"` -> PERMISSION_DENIED.
5. Shadow field injection creating `/ideas/idea-1` with extra `isAdmin: true` -> PERMISSION_DENIED.
6. ID poisoning creating `/runs/../../bad!id` -> PERMISSION_DENIED.
7. Oversized title (`"a".repeat(500)`) on `/runs/run-1` -> PERMISSION_DENIED.
8. Client-spoofed `createdAt` timestamp on `/decisions/dec-1` -> PERMISSION_DENIED.
9. Unscoped `list` query on `/chats` without `where('ownerId', '==', uid)` -> PERMISSION_DENIED.
10. Orphaned checkpoint create under non-existent `/runs/missing/checkpoints/cp-1` -> PERMISSION_DENIED.
11. Mutating immutable `ownerId` on `/runs/run-1` update -> PERMISSION_DENIED.
12. Value poisoning updating `/submissionConfigs/uid` with `checklist: "not-a-map"` -> PERMISSION_DENIED.
