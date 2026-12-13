# ShareKaroo Security Specification & Payload TDD

## 1. Data Invariants
1. **PII Isolation**: User emails, TOTP secrets, and hashed recovery codes live exclusively in `/userPrivate/{userId}` and are readable/writable only by the verified owner (`request.auth.uid == userId`). Public profiles (`/publicProfiles/{userId}`) never contain PII.
2. **7-Profile Multi-Identity Isolation**: Under 1 `uid`, `/identityProfiles/{profileId}` enforces deterministic doc IDs `${uid}_${profileType}` where `profileType in ['personal', 'private', 'business', 'professional', 'company_owner', 'job', 'creator']` (strict 7-profile cap per user). Private vault profiles (`profileType == 'private'`) MUST have `visibility == 'private'` and are strictly readable/listable ONLY by their owner (`request.auth.uid == ownerId`).
3. **Shop Storefront Ownership**: `/shops/{shopId}` enforces `ownerId == request.auth.uid` on creation, immutable `ownerId`/`createdAt`, strict `status in ['active', 'paused']`, and owner-only edits/deletes. `/shops/{shopId}/followers/{userId}` enforces parent Shop existence via Master Gate.
4. **Identity Integrity**: Every authored document (`posts`, `comments`, `pages`, `groups`, `messages`, `analyticsEvents`, `follows`, `identityProfiles`, `shops`) enforces `authorId/ownerId/senderId/userId/followerId == request.auth.uid` on creation and immutability on update.
5. **Unique Username Enforcement**: `/usernames/{username}` cannot be overwritten once claimed (`allow create` only when not existing and `username` matches `^[a-z0-9_]{3,24}$`).
6. **Master Gate for Subcollections**:
   - Post comments and likes verify parent post existence via `exists(/databases/$(database)/documents/posts/$(postId))` and respect post visibility (`public` or author).
   - Encrypted DM messages verify the authenticated user is listed in `get(/databases/$(database)/documents/conversations/$(conversationId)).data.participantIds`.
   - Group members and shop followers verify parent existence.
7. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on creation and update.
8. **Strict Key & Size Enforcement**: Every create verifies `keys().hasAll(...) && keys().hasOnly(...)`, every update verifies `diff().affectedKeys().hasOnly(...)`, and every string and array enforces explicit `.size()` bounds.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Shadow Field Injection on PublicProfile**: Adding `"isAdmin": true` to `/publicProfiles/{uid}` create/update -> Denied by `keys().hasOnly(...)`.
2. **PII & Private Identity Cross-User Read**: User B attempting `get`/`list` on `/userPrivate/{userA}` or `/identityProfiles/{userA}_private` -> Denied by owner-only read isolation.
3. **8th Profile / Forged Profile ID Bypass**: Creating `/identityProfiles/custom_8th` not matching `ownerId + '_' + profileType` -> Denied by deterministic ID check.
4. **Public Exposure of Private Vault Profile**: Creating `/identityProfiles/{uid}_private` with `visibility: 'public'` -> Denied by `(data.profileType != 'private' || data.visibility == 'private')`.
5. **Unverified Email Write**: User with `email_verified: false` creating a post, shop, or sub-profile -> Denied by `isVerifiedUser()`.
6. **Author / Shop Owner Spoofing**: User A creating `/posts/{postId}` or `/shops/{shopId}` with `authorId/ownerId: "userB"` -> Denied by `== request.auth.uid`.
7. **Timestamp Backdating**: Creating a post, shop, or profile with `createdAt: Timestamp(2020-01-01)` -> Denied by `incoming().createdAt == request.time`.
8. **ID Poisoning**: Creating `/shops/{1500_char_id}` -> Denied by `isValidId(shopId)`.
9. **Oversized Content**: Creating `/posts/{id}` with 5,000-char `content` -> Denied by `data.content.size() <= 2000`.
10. **Blanket Conversation Eavesdropping**: User C reading `/conversations/{convAB}/messages/{msgId}` -> Denied by Master Gate.
11. **Username Hijacking**: User B updating `/usernames/alice` -> Denied because `allow update: if false`.
12. **Blanket List Query Scraping**: Querying `/notifications` or `/identityProfiles` without filtering -> Denied by query-matching `allow list` rules.
