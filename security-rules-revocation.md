# Server-enforced "Sign out other devices": what changed in your rules

Files to publish (they replace your current ones):
- `firestore.rules`  (your file, with the changes below)
- `database.rules.json`  (your file, with the changes below)

## What I changed

**Firestore (`firestore.rules`)**
1. Added `notRevoked()` and `signedIn()` helpers at the top. `signedIn()` is `request.auth != null && notRevoked()`.
2. Replaced every `request.auth != null` (102 places) with `signedIn()`.
3. Added `&& notRevoked()` to `isAdmin()`, `isAdminByUID()`, `isAdvancedAdmin()` and `isTeacher()`, because some rules use those on their own with no sign-in check.
4. Added a `revocations/{uid}` block. A person can read their own marker, and can only write it as their own current sign-in time, never backwards. It deliberately does not use `signedIn()`, so a cut-off device can still discover it was cut off.

**Realtime Database (`database.rules.json`)**
1. Added a `revocations/$uid` node with the same self-only, current-sign-in-time-only write rule.
2. On all 242 `.read` / `.write` expressions that mention `auth`, appended a check that refuses a sign-in older than the person's marker. Public `true` rules and your `false` rules are untouched.
   Signed-out visitors are not affected by the new check, so anything that was public stays public.

Nothing else was edited: no existing condition was removed or loosened.

## Deploy order

1. **Back up** your current rules (copy them from the console or keep your old files).
2. Publish the two rule files (console > Firestore > Rules, console > Realtime Database > Rules, or `firebase deploy --only firestore:rules,database`).
3. Then publish the new `Results-portal.html`.
   Rules first is safe: with no markers saved, nothing changes for anyone.

## Test in the Rules Playground before you rely on it

Firestore:
1. Authenticated read of something a teacher normally reads, `auth_time` = now: **allowed**.
2. Create `revocations/<uid>` with `after` equal to the caller's `auth_time`: **allowed**.
3. Same create with a different `after`: **denied**.
4. With that marker in place, read the same record with `auth_time` an hour earlier: **denied**.

Realtime Database:
1. Run a read of `/students` with a normal signed-in user: **allowed**.

Real-world test: sign in on a laptop and a phone, press "Sign out other devices" on the laptop, and confirm the phone is signed out and cannot load data.

## Costs and limits

- Each protected Firestore request now also reads `revocations/{uid}` inside the rules. Repeated checks on the same document in one request count once. Expect a small rise in your read count.
- Firestore allows 10 document lookups in rules per request. The most any single request needs now is about 5, so there is room.
- A cut-off device is refused by the server immediately; its page notices and signs out within about 3 minutes, or as soon as the tab is shown again.
