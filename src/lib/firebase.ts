import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import firebaseConfig from '../../firebase-applet-config.json';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'motazz2020@gmail.com';
export const DEFAULT_TEMP_PASSWORD = '112233';
export const CORPORATE_AUTH_DOMAIN_SUFFIX = '@ejazati.sec.sa';
export const HOSTED_API_ORIGIN = 'https://leavehub-git-main-motazz2020-2657s-projects.vercel.app';

export function apiUrl(path: string): string {
  if (typeof window !== 'undefined' && window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
    return `${HOSTED_API_ORIGIN}${path}`;
  }
  return path;
}

const app: FirebaseApp = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const functions = getFunctions(app, 'me-central1');
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export { firebaseConfig };

/**
 * Secondary Firebase App instance used strictly by Admin to provision
 * employee Email/Password Auth accounts without disrupting the Admin session.
 */
export function getSecondaryAuth() {
  const secondaryName = 'sec-ejazati-provisioner';
  const existing = getApps().find((a) => a.name === secondaryName);
  const secondaryApp = existing ?? initializeApp(firebaseConfig, secondaryName);
  return getAuth(secondaryApp);
}

/**
 * Maps an employee number (e.g., "1077825980") to its deterministic internal
 * Firebase Authentication email identifier.
 */
export function employeeNumberToAuthEmail(employeeNumber: string): string {
  const cleaned = employeeNumber.trim().replace(/\s+/g, '');
  return `emp.${cleaned}${CORPORATE_AUTH_DOMAIN_SUFFIX}`;
}

/**
 * Derives a strong Firebase Auth credential from employeeNumber + password using
 * Web Crypto SHA-256 so even the initial temporary password "1234" satisfies
 * Firebase Auth's 6+ character policy without ever storing passwords in Firestore.
 */
export async function deriveAuthPassword(employeeNumber: string, rawPassword: string): Promise<string> {
  const cleanedEmp = employeeNumber.trim();
  const payload = `SEC-EJAZATI-V1:${cleanedEmp}:${rawPassword}`;
  const encoder = new TextEncoder();
  const hashBuffer = await crypto.subtle.digest('SHA-256', encoder.encode(payload));
  const hashHex = Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `Sec#${hashHex.slice(0, 28)}`;
}

export async function applyAuthPersistence(rememberMe: boolean): Promise<void> {
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function parseFirestoreErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('Quota exceeded')) {
    return 'تم تجاوز حصة الاستخدام اليومية لقاعدة البيانات. يتم تجديد الحصة تلقائياً في اليوم التالي.';
  }
  if (raw.includes('Missing or insufficient permissions') || raw.includes('permission-denied')) {
    return 'لا تملك الصلاحية الكافية لتنفيذ هذه العملية وفق قواعد الأمان المعتمدة.';
  }
  if (raw.includes('the client is offline')) {
    return 'تعذر الاتصال بخادم Firebase. يرجى التحقق من اتصال الإنترنت وإعدادات المشروع.';
  }
  try {
    const parsed = JSON.parse(raw) as Partial<FirestoreErrorInfo>;
    if (parsed.error) {
      return parseFirestoreErrorMessage(parsed.error);
    }
  } catch {
    // Plain Arabic or standard error message
  }
  return raw;
}

export async function testFirestoreConnection(): Promise<{ online: boolean; message?: string }> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { online: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return { online: false, message: 'تعذر الاتصال بخادم Firestore.' };
    }
    // Permission-denied on test/connection confirms live server reachability
    return { online: true };
  }
}
