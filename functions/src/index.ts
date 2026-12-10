/**
 * Firebase Cloud Functions (Production Blaze Deployment Package)
 * بوابة إجازاتي | الشركة السعودية للطاقة
 *
 * Deploy with:
 *   cd functions && npm install && npm run build && cd ..
 *   firebase deploy --only functions
 */

import * as crypto from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();

const FIRESTORE_DATABASE_ID = 'ai-studio-57a52108-d9e2-42c7-93c3-d2654a58645a';
const db = getFirestore(FIRESTORE_DATABASE_ID);

export const CORPORATE_AUTH_DOMAIN_SUFFIX = '@ejazati.sec.sa';
export const DEFAULT_TEMP_PASSWORD = '112233';

const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  'motazz2020@gmail.com',
  'emp.100889@ejazati.sec.sa',
]);

export function deriveServerAuthPassword(employeeNumber: string, rawPassword: string): string {
  const cleanedEmp = employeeNumber.trim();
  const payload = `SEC-EJAZATI-V1:${cleanedEmp}:${rawPassword}`;
  const hashHex = crypto.createHash('sha256').update(payload).digest('hex');
  return `Sec#${hashHex.slice(0, 28)}`;
}

export function employeeNumberToCorporateEmail(employeeNumber: string): string {
  return `emp.${employeeNumber.trim()}${CORPORATE_AUTH_DOMAIN_SUFFIX}`;
}

export interface CloudFunctionDeploymentManifest {
  region: string;
  runtime: string;
  functions: string[];
}

export const FUNCTIONS_MANIFEST: CloudFunctionDeploymentManifest = {
  region: 'me-central1',
  runtime: 'nodejs22',
  functions: ['adminResetEmployeePassword'],
};

/**
 * Resets any employee's Firebase Auth password to DEFAULT_TEMP_PASSWORD ('123456')
 * and flags mustChangePassword = true. Callable only by Direct Manager / Admin.
 */
export const adminResetEmployeePassword = onCall(
  { region: 'me-central1', cors: true },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError('unauthenticated', 'يجب تسجيل الدخول لتنفيذ هذا الإجراء.');
    }

    const callerUid = request.auth.uid;
    const callerEmail = (request.auth.token.email || '').toLowerCase();

    let isAuthorized = BOOTSTRAPPED_ADMIN_EMAILS.has(callerEmail);
    if (!isAuthorized) {
      const mappingSnap = await db.collection('userMappings').doc(callerUid).get();
      if (mappingSnap.exists) {
        const data = mappingSnap.data();
        if (data?.isActive === true && (data?.role === 'admin' || data?.role === 'manager')) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      throw new HttpsError(
        'permission-denied',
        'هذه العملية متاحة للرئيس المباشر فقط.'
      );
    }

    const targetEmployeeId = String(request.data?.employeeId || '').trim();
    if (!targetEmployeeId || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetEmployeeId)) {
      throw new HttpsError('invalid-argument', 'معرّف الموظف غير صالح.');
    }

    const requestedPassword = String(request.data?.newPassword || DEFAULT_TEMP_PASSWORD).trim();
    if (requestedPassword.length < 4 || requestedPassword.length > 64) {
      throw new HttpsError('invalid-argument', 'كلمة المرور يجب أن تكون 4 أرقام/أحرف على الأقل.');
    }

    const empRef = db.collection('employees').doc(targetEmployeeId);
    const empSnap = await empRef.get();
    if (!empSnap.exists) {
      throw new HttpsError('not-found', 'ملف الموظف غير موجود.');
    }

    const emp = empSnap.data() as {
      employeeNumber?: string;
      authUid?: string;
      fullName?: string;
    };

    const employeeNumber = String(emp.employeeNumber || '').trim();
    if (!employeeNumber) {
      throw new HttpsError('failed-precondition', 'الرقم الوظيفي للموظف غير مسجل.');
    }

    const auth = getAuth();
    const derivedPassword = deriveServerAuthPassword(employeeNumber, requestedPassword);
    const corporateEmail = employeeNumberToCorporateEmail(employeeNumber);

    let targetUid = String(emp.authUid || '').trim();
    if (targetUid) {
      await auth.updateUser(targetUid, { password: derivedPassword });
    } else {
      try {
        const userRecord = await auth.getUserByEmail(corporateEmail);
        targetUid = userRecord.uid;
        await auth.updateUser(targetUid, { password: derivedPassword });
      } catch {
        const created = await auth.createUser({
          email: corporateEmail,
          password: derivedPassword,
          displayName: emp.fullName || employeeNumber,
        });
        targetUid = created.uid;
      }
    }

    await empRef.update({
      authUid: targetUid,
      mustChangePassword: true,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      ok: true,
      employeeId: targetEmployeeId,
      employeeNumber,
      tempPassword: requestedPassword,
    };
  }
);
