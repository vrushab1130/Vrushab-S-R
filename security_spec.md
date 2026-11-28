# Security Specification — TRAVELGURU AI

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read or written by the authenticated owner (`request.auth.uid == userId`) or a verified admin. Users cannot assign admin roles inside their profile.
2. A `Trip` document at `/trips/{tripId}` must have `userId == request.auth.uid`, valid bounded arrays (`interests.size() <= 15`, `days.size() <= 30`), and immutable `userId` and `createdAt` after creation.
3. An `ExpenseGroup` document at `/expenseGroups/{groupId}` must have `ownerId == request.auth.uid`, bounded `members` (`<= 20`) and `expenses` (`<= 100`), and immutable `ownerId` and `createdAt`.
4. `SavedDestination`, `TrustedContact`, and `PartnerRequest` documents must enforce `userId == request.auth.uid` on creation, read, list, update, and delete.
5. `Announcement` documents at `/announcements/{announcementId}` can only be created, updated, or deleted by a verified admin (`isAdmin()` checking `email_verified == true` or `/admins/{uid}`).
6. All `createdAt` and `updatedAt` timestamps must match server `request.time`.
7. `SavedBookingOption` (`/savedBookings/{bookingId}`) and `BookingSearchHistoryEntry` (`/bookingSearches/{searchId}`) documents are strictly owner-scoped (`userId == request.auth.uid`), require `bookingUrl` over `https://` for saved options, and remain immutable once created (delete and recreate to replace).
8. `TravelPartnerProfile` (`/travelPartnerProfiles/{profileId}`) omits private PII (`email`, `phone`, `dietaryNotes`), restricts public discovery strictly to `isDiscoverable == true`, and restricts create/update/delete to `userId == request.auth.uid`.
9. `PartnerConnection` (`/partnerConnections/{connectionId}`) uses deterministic IDs (`conn_<uidA>_<uidB>`), restricts reads to `participantUids`, and enforces valid status transitions (`pending` -> `accepted`/`rejected` by recipient; `pending` -> `cancelled` by sender).
10. `TravelPartnerGroup` (`/travelGroups/{groupId}`) enforces `memberUids.size() <= maxGroupSize` (2–20) on creation and update so joining a full group is rejected at the database layer.
11. `PartnerChatThread` (`/partnerThreads/{threadId}`) and `PartnerChatMessage` (`/partnerMessages/{messageId}`) gate all reads/writes through `isAcceptedPartnerConnection(connectionId)`, restricting messaging strictly to accepted connections.

## 2. The "Dirty Dozen" Payloads (All Must Fail with PERMISSION_DENIED)
1. **Unauthenticated read on `/users/{uid}`**: `auth = null` -> `getDoc('/users/u1')` -> DENIED.
2. **Cross-user PII read on `/users/u2`**: `auth = u1` -> `getDoc('/users/u2')` -> DENIED.
3. **Unauthenticated list on `/trips`**: `auth = null` -> `getDocs('/trips')` -> DENIED.
4. **Broad list without userId filter on `/trips`**: `auth = u1` -> `getDocs(collection(db, 'trips'))` without `where('userId', '==', 'u1')` -> DENIED by `resource.data.userId == request.auth.uid`.
5. **Identity spoofing on `/trips` create**: `auth = u1` -> `{ userId: 'u2', ... }` -> DENIED.
6. **Shadow field injection on `/trips` create**: `auth = u1` -> `{ userId: 'u1', ..., isVerified: true }` -> DENIED by `hasOnly(...)`.
7. **Owner reassignment on `/trips` update**: `auth = u1` -> `updateDoc({ userId: 'u2', ... })` -> DENIED.
8. **Client-forged timestamp on `/trips` create**: `auth = u1` -> `{ ..., createdAt: Timestamp(2020-01-01) }` -> DENIED by `createdAt == request.time`.
9. **ID poisoning with 1KB junk document ID**: `auth = u1` -> `setDoc('/trips/' + 'a'.repeat(500), ...)` -> DENIED by `isValidId()`.
10. **Unbounded array DoS on `/expenseGroups` create**: `auth = u1` -> `{ ..., members: Array(50).fill('x') }` -> DENIED by `members.size() <= 20`.
11. **Non-admin write on `/announcements`**: `auth = u1 (not admin)` -> `setDoc('/announcements/a1', ...)` -> DENIED.
12. **Unverified email spoofing admin email**: `auth = { email: 'vrushab1130@gmail.com', email_verified: false }` -> `setDoc('/announcements/a1', ...)` -> DENIED by `email_verified == true`.
