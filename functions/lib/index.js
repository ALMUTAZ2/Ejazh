"use strict";
/**
 * Firebase Cloud Functions (Production Blaze Deployment Package)
 * بوابة إجازاتي | الشركة السعودية للطاقة
 *
 * Deploy with:
 *   cd functions && npm install && npm run build && cd ..
 *   firebase deploy --only functions
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.adminResetEmployeePassword = exports.FUNCTIONS_MANIFEST = exports.DEFAULT_TEMP_PASSWORD = exports.CORPORATE_AUTH_DOMAIN_SUFFIX = void 0;
exports.deriveServerAuthPassword = deriveServerAuthPassword;
exports.employeeNumberToCorporateEmail = employeeNumberToCorporateEmail;
const crypto = __importStar(require("node:crypto"));
const app_1 = require("firebase-admin/app");
const auth_1 = require("firebase-admin/auth");
const firestore_1 = require("firebase-admin/firestore");
const https_1 = require("firebase-functions/v2/https");
(0, app_1.initializeApp)();
const FIRESTORE_DATABASE_ID = 'ai-studio-57a52108-d9e2-42c7-93c3-d2654a58645a';
const db = (0, firestore_1.getFirestore)(FIRESTORE_DATABASE_ID);
exports.CORPORATE_AUTH_DOMAIN_SUFFIX = '@ejazati.sec.sa';
exports.DEFAULT_TEMP_PASSWORD = '112233';
const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
    'motazz2020@gmail.com',
    'emp.100889@ejazati.sec.sa',
]);
function deriveServerAuthPassword(employeeNumber, rawPassword) {
    const cleanedEmp = employeeNumber.trim();
    const payload = `SEC-EJAZATI-V1:${cleanedEmp}:${rawPassword}`;
    const hashHex = crypto.createHash('sha256').update(payload).digest('hex');
    return `Sec#${hashHex.slice(0, 28)}`;
}
function employeeNumberToCorporateEmail(employeeNumber) {
    return `emp.${employeeNumber.trim()}${exports.CORPORATE_AUTH_DOMAIN_SUFFIX}`;
}
exports.FUNCTIONS_MANIFEST = {
    region: 'me-central1',
    runtime: 'nodejs22',
    functions: ['adminResetEmployeePassword'],
};
/**
 * Resets any employee's Firebase Auth password to DEFAULT_TEMP_PASSWORD ('123456')
 * and flags mustChangePassword = true. Callable only by Direct Manager / Admin.
 */
exports.adminResetEmployeePassword = (0, https_1.onCall)({ region: 'me-central1', cors: true }, async (request) => {
    if (!request.auth) {
        throw new https_1.HttpsError('unauthenticated', 'يجب تسجيل الدخول لتنفيذ هذا الإجراء.');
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
        throw new https_1.HttpsError('permission-denied', 'هذه العملية متاحة للرئيس المباشر فقط.');
    }
    const targetEmployeeId = String(request.data?.employeeId || '').trim();
    if (!targetEmployeeId || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetEmployeeId)) {
        throw new https_1.HttpsError('invalid-argument', 'معرّف الموظف غير صالح.');
    }
    const requestedPassword = String(request.data?.newPassword || exports.DEFAULT_TEMP_PASSWORD).trim();
    if (requestedPassword.length < 4 || requestedPassword.length > 64) {
        throw new https_1.HttpsError('invalid-argument', 'كلمة المرور يجب أن تكون 4 أرقام/أحرف على الأقل.');
    }
    const empRef = db.collection('employees').doc(targetEmployeeId);
    const empSnap = await empRef.get();
    if (!empSnap.exists) {
        throw new https_1.HttpsError('not-found', 'ملف الموظف غير موجود.');
    }
    const emp = empSnap.data();
    const employeeNumber = String(emp.employeeNumber || '').trim();
    if (!employeeNumber) {
        throw new https_1.HttpsError('failed-precondition', 'الرقم الوظيفي للموظف غير مسجل.');
    }
    const auth = (0, auth_1.getAuth)();
    const derivedPassword = deriveServerAuthPassword(employeeNumber, requestedPassword);
    const corporateEmail = employeeNumberToCorporateEmail(employeeNumber);
    let targetUid = String(emp.authUid || '').trim();
    if (targetUid) {
        await auth.updateUser(targetUid, { password: derivedPassword });
    }
    else {
        try {
            const userRecord = await auth.getUserByEmail(corporateEmail);
            targetUid = userRecord.uid;
            await auth.updateUser(targetUid, { password: derivedPassword });
        }
        catch {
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
        updatedAt: firestore_1.FieldValue.serverTimestamp(),
    });
    return {
        ok: true,
        employeeId: targetEmployeeId,
        employeeNumber,
        tempPassword: requestedPassword,
    };
});
//# sourceMappingURL=index.js.map