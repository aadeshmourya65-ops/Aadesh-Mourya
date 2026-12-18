# OPM Mart Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity & Role Integrity**: Users may only create or edit their own `/users/{userId}` document with `role` in `['customer', 'retailer']`. Self-assigning `'admin'` is forbidden. Admin privileges are strictly verified via `email_verified == true && email == 'aadeshmourya65@gmail.com'` or an existing `/admins/{uid}` document.
2. **PII Isolation**: User profiles (`/users/{userId}`), projects (`/projects/{projectId}`), and wallet transactions (`/walletTransactions/{txId}`) are readable and listable only by their owner or a verified admin.
3. **Shop Master Gate**: Authenticated non-anonymous retailers can create their own `/shops/{shopId}` document only with `ownerUid == request.auth.uid`, `verified == false`, and `kycStatus == 'pending'`. Only the shop's `ownerUid` (or admin) may update permitted shop details or create/update/delete `/shops/{shopId}/materials/{materialId}`. Only admin may approve (`verified: true, kycStatus: 'verified'`) or reject (`verified: false, kycStatus: 'rejected'`) shops.
4. **Order Integrity & 15 KM Boundary**: Orders require an existing verified shop matching `retailerUid`, `shopDistanceKm <= 15`, non-negative pricing (`subtotal`, `gstAmount`, `deliveryCharge`, `totalAmount`), `customerUid == request.auth.uid`, and initial status `'Pending Acceptance'`.
5. **Terminal State Locking**: Once an order reaches `'Delivered'` or `'Rejected'`, non-admin clients cannot mutate the order.
6. **Live GPS Tracking Ownership**: Only the order's `retailerUid` (or admin) can update `liveDeliveryLat`, `liveDeliveryLng`, `liveLocationUpdatedAt`, and order progression stages (`Accepted by Retailer`, `Material Ready`, `Out for Delivery`, `Delivered`, `Rejected`).
7. **Strict Timestamps**: All `createdAt` and `updatedAt` fields must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Privilege Escalation on Signup**: `CREATE /users/u1` with `{ uid: "u1", role: "admin", ... }` -> **DENIED**.
2. **Spoofed Unverified Admin Email**: `LIST /users` with token `{ email: "aadeshmourya65@gmail.com", email_verified: false }` -> **DENIED**.
3. **Cross-User PII Read**: `GET /users/victimUid` as `attackerUid` -> **DENIED**.
4. **Shadow Field Injection on Shop**: `CREATE /shops/s1` with extra ghost field `{ isFeaturedGold: true }` -> **DENIED**.
5. **Unauthenticated Blanket List**: `LIST /orders` without `request.auth` -> **DENIED**.
6. **Resource Exhaustion ID Poisoning**: `CREATE /orders/<200-char-junk-id>` or special characters `../admin` -> **DENIED**.
7. **Non-Owner Material Tampering**: `CREATE /shops/s1/materials/m1` where `s1.ownerUid != request.auth.uid` -> **DENIED**.
8. **Out-of-Range Order Bypass**: `CREATE /orders/o1` with `shopDistanceKm: 24.5` (> 15 KM) -> **DENIED**.
9. **Terminal State Mutation**: `UPDATE /orders/o1` from `status: "Delivered"` back to `"Pending Acceptance"` by non-admin -> **DENIED**.
10. **Customer Self-Accepting Order**: `UPDATE /orders/o1` setting `status: "Accepted by Retailer"` authenticated as `customerUid` -> **DENIED**.
11. **Fake Client Timestamp Injection**: `CREATE /orders/o1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> **DENIED**.
12. **Payer Spoofing / Unbounded Items Array**: `CREATE /orders/o1` with `customerUid: "otherUser"` or `items: []` -> **DENIED**.
