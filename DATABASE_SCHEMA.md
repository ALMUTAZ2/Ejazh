# توثيق قاعدة البيانات — بوابة إجازاتي (Cloud Firestore)

تعتمد المنصة على 10 مجموعات رئيسية في **Cloud Firestore** موثقة بالكامل في `firebase-blueprint.json` ومحمية عبر `firestore.rules`.

---

## 1. المجموعات (Collections)

### `departments/{departmentId}`
بيانات الأقسام والإدارات القابلة للتوسع مستقبلاً.
- `nameAr`, `nameEn`, `code`, `managerEmployeeId`, `isActive`, `createdAt`, `updatedAt`.

### `employees/{employeeId}`
السجل الرئيسي للموظفين (يُمنع تخزين أي كلمة مرور في هذه الوثيقة).
- `employeeNumber` (فريد، 4–20 رقماً)
- `fullName`, `departmentId`, `jobTitle`, `managerId`, `role` (`employee | manager | admin`)
- `hireDate`, `authUid`, `email`, `phone`, `profileUpdateRequest`
- `isActive`, `mustChangePassword`, `createdAt`, `updatedAt`

### `userMappings/{uid}`
المرجع الموثوق في قواعد الأمان لربط `request.auth.uid` بملف الموظف وصلاحيته وحالة تفعيله.
- `employeeId`, `employeeNumber`, `departmentId`, `managerId`, `role`, `isActive`, `updatedAt`.

### `leaveBalances/{employeeId_year}`
رصيد سنوي مستقل لكل موظف ولكل سنة ميلادية (مثال: `emp-1077825980_2026`).
- `employeeId`, `employeeNumber`, `departmentId`, `managerId`, `year`
- `annualEntitlement` (افتراضي 30), `carriedOverDays`, `usedDays`, `pendingDays`, `remainingDays`
- قاعدة حسابية ملزمة في قواعد الأمان: `remainingDays == annualEntitlement + carriedOverDays - usedDays`.

### `leaveRequests/{requestId}`
طلبات الإجازات وسير الموافقات.
- `requestNumber` (مثال: `LR-2026-4812`)
- `employeeId`, `employeeNumber`, `employeeName`, `departmentId`, `managerId`
- `leaveTypeId`, `leaveTypeName`, `year`, `startDate`, `endDate`
- `totalCalendarDays`, `deductedDays`, `overlappingHolidayDays`
- `balanceBefore`, `balanceAfter`, `notes`, `attachmentName`
- `status` (`pending | approved | rejected | returned | cancelled`)
- `submittedAt`, `updatedAt`, `decidedBy`, `decidedByName`, `decidedAt`, `rejectionReason`.

### `leaveTypes/{leaveTypeId}`
أنواع الإجازات القابلة للإدارة من لوحة مسؤول النظام (السنوية مفعلة افتراضياً).

### `holidays/{holidayId}`
العطلات الرسمية المعتمدة (يوم التأسيس، عيد الفطر، عيد الأضحى، اليوم الوطني).

### `notifications/{notificationId}`
إشعارات المستخدمين المربوطة بأحداث الطلبات والموافقات والرفض والإعادة والإلغاء.

### `auditLogs/{logId}`
سجل تدقيق غير قابل للتعديل أو الحذف (`allow update, delete: if false`) يوثق المنفذ والعملية والقيم السابقة والجديدة والوقت الخادمي `request.time`.

### `systemSettings/global`
إعدادات السياسة العامة (الرصيد الافتراضي، السنة الفعالة، أيام الراحة الأسبوعية، سياسة الترحيل، العطلات، وحد التزامن).

---

## 2. الفهارس المركبة (`firestore.indexes.json`)
تتضمن الفهارس المركبة للاستعلامات المتقدمة حسب `employeeId` و `managerId` و `status` و `year` و `submittedAt` و `createdAt`.
