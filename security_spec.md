# Security Specification — بوابة إجازاتي (Saudi Energy Leave Portal)

## 1. Data Invariants
1. **Zero Plaintext Passwords**: `employees` documents NEVER contain password fields. Authentication secrets live exclusively in Firebase Authentication.
2. **Authoritative Identity Mapping**: Every active user's role (`employee | manager | admin`), `employeeId`, `managerId`, and `isActive` status are verified via server-trusted `userMappings/{request.auth.uid}` or verified admin email (`email_verified == true`).
3. **Self-Balance Immutability**: Regular employees can NEVER create, update, or delete any `leaveBalances` document.
4. **No Self-Approval**: An employee or manager can NEVER approve or reject their own leave request (`existing().employeeId != currentEmpId()`).
5. **Manager Scope Containment**: A manager can ONLY read/decide leave requests and view balances where `resource.data.managerId == currentEmpId()`.
6. **Terminal State Locking**: Once a leave request reaches `approved`, `rejected`, or `cancelled`, non-admins cannot alter it. Managers cannot rewrite historical decisions.
7. **PII Isolation**: Regular employees can ONLY read their own `employees` document and own `leaveBalances`; they cannot read colleagues' PII or balances.
8. **Immutable Audit Trail**: `auditLogs` are append-only (`create` only for authenticated actor matching `actorId == request.auth.uid`), readable strictly by Admins, and NEVER updatable or deletable.
9. **Temporal & Schema Integrity**: Every document enforces strict `hasAll` / `hasOnly` keys, string `.size()` bounds, regex patterns, bounded arrays, and `request.time` server timestamps.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Privilege Escalation on Employee Update**: Employee attempts `update` on own `employees/{id}` with `{ role: "admin", updatedAt: serverTimestamp() }`.
2. **Balance Tampering by Employee**: Employee attempts `update` on own `leaveBalances/{id}` with `{ remainingDays: 99, usedDays: 0 }`.
3. **Self-Approval Injection on Create**: Employee submits `leaveRequests/{id}` with `{ status: "approved", deductedDays: 0 }`.
4. **Manager Approving Own Leave**: Manager attempts `update` on own `leaveRequests/{id}` to `{ status: "approved" }`.
5. **Manager Cross-Team Approval**: Manager A attempts `update` on Manager B's subordinate leave request.
6. **Double-Approval / Rewriting Terminal State**: Manager attempts `update` on an already `approved` leave request to change `deductedDays` or `status`.
7. **Peer PII Scraping**: Employee A attempts `get` or `list` on Employee B's `employees/{id}` or `leaveBalances/{id}`.
8. **Ghost Field / Shadow Update**: Authenticated user attempts to inject `{ isVerified: true, shadowFlag: 1 }` into `leaveRequests`.
9. **Email Spoofing Admin Bypass**: Unverified token (`email_verified: false`) matching admin email attempts Admin write on `systemSettings/global`.
10. **Audit Log Tampering / Deletion**: Admin or Employee attempts `update` or `delete` on `auditLogs/{logId}`.
11. **ID Poisoning / Oversized Payload**: User attempts `create` with a 1500-character document ID or `notes` string exceeding 1000 chars.
12. **Client-Forged Timestamp**: User attempts `create` on `leaveRequests` with a backdated `submittedAt` timestamp instead of `request.time`.
