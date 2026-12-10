import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
} from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_TEMP_PASSWORD,
  applyAuthPersistence,
  deriveAuthPassword,
  employeeNumberToAuthEmail,
  testFirestoreConnection,
} from '../lib/firebase';
import { Employee, UserRole } from '../types';
import { fetchEmployeeByAuthUid, writeAuditLog } from '../services/firestoreService';

interface AuthContextValue {
  firebaseUser: User | null;
  employee: Employee | null;
  authReady: boolean;
  firestoreOnline: boolean;
  isBootstrappedAdmin: boolean;
  effectiveRole: UserRole;
  mustChangePassword: boolean;
  signInWithEmployeeNumber: (
    employeeNumber: string,
    password: string,
    rememberMe: boolean
  ) => Promise<{ ok: boolean; providerDisabled?: boolean; error?: string }>;
  signInWithGoogleAdmin: (rememberMe: boolean) => Promise<{ ok: boolean; error?: string }>;
  changeOwnPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshEmployeeProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreOnline, setFirestoreOnline] = useState(true);

  const isBootstrappedAdmin = Boolean(
    firebaseUser?.email === BOOTSTRAPPED_ADMIN_EMAIL && firebaseUser?.emailVerified
  );

  const effectiveRole: UserRole = isBootstrappedAdmin
    ? 'admin'
    : employee?.role ?? 'employee';

  const mustChangePassword = Boolean(!isBootstrappedAdmin && employee?.mustChangePassword);

  const loadLinkedEmployee = useCallback(async (user: User | null) => {
    if (!user) {
      setEmployee(null);
      return;
    }
    const found = await fetchEmployeeByAuthUid(user.uid);
    if (found && !found.isActive && !(user.email === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified)) {
      await firebaseSignOut(auth);
      setEmployee(null);
      throw new Error('تم إيقاف هذا الحساب الوظيفي. يرجى مراجعة مسؤول النظام.');
    }
    setEmployee(found);
  }, []);

  useEffect(() => {
    testFirestoreConnection().then((res) => setFirestoreOnline(res.online));

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      try {
        await loadLinkedEmployee(user);
      } catch (err) {
        console.error('Error loading employee profile:', err);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, [loadLinkedEmployee]);

  const refreshEmployeeProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadLinkedEmployee(firebaseUser);
    }
  }, [firebaseUser, loadLinkedEmployee]);

  const signInWithEmployeeNumber = useCallback(
    async (employeeNumber: string, password: string, rememberMe: boolean) => {
      const cleanedEmp = employeeNumber.trim().replace(/\s+/g, '');
      if (!/^\d{4,20}$/.test(cleanedEmp)) {
        return { ok: false, error: 'الرجاء إدخال رقم وظيفي صحيح مكوّن من أرقام فقط.' };
      }
      if (!password) {
        return { ok: false, error: 'الرجاء إدخال كلمة المرور.' };
      }

      try {
        await applyAuthPersistence(rememberMe);
        const email = employeeNumberToAuthEmail(cleanedEmp);
        const derivedPassword = await deriveAuthPassword(cleanedEmp, password);
        const cred = await signInWithEmailAndPassword(auth, email, derivedPassword);
        const emp = await fetchEmployeeByAuthUid(cred.user.uid);

        if (!emp) {
          await firebaseSignOut(auth);
          return {
            ok: false,
            error: 'لم يتم ربط هذا الحساب بملف موظف نشط. يرجى مراجعة مسؤول النظام.',
          };
        }
        if (!emp.isActive) {
          await firebaseSignOut(auth);
          return {
            ok: false,
            error: 'تم إيقاف حسابك الوظيفي مؤقتاً. يرجى التواصل مع مسؤول النظام.',
          };
        }

        setEmployee(emp);

        await writeAuditLog({
          actor: {
            uid: cred.user.uid,
            employeeId: emp.id,
            name: emp.fullName,
            role: emp.role,
          },
          action: 'login',
          targetCollection: 'employees',
          targetId: emp.id,
          summary: `تسجيل دخول ناجح للموظف ${emp.fullName} (${emp.employeeNumber})`,
          previousValue: '',
          newValue: 'method=employee_number',
        });

        return { ok: true };
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code ?? '';
        if (code === 'auth/operation-not-allowed' || code === 'auth/configuration-not-found') {
          return {
            ok: false,
            providerDisabled: true,
            error: 'مزود الدخول بالرقم الوظيفي (Email/Password) غير مفعّل بعد في Firebase Console.',
          };
        }
        if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          return {
            ok: false,
            error: 'الرقم الوظيفي أو كلمة المرور غير صحيحة. تأكد من تفعيل الحساب من مسؤول النظام.',
          };
        }
        if (code === 'auth/too-many-requests') {
          return {
            ok: false,
            error: 'تم تجاوز عدد محاولات الدخول المسموحة. يرجى الانتظار قليلاً ثم المحاولة مجدداً.',
          };
        }
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'تعذر إتمام تسجيل الدخول.',
        };
      }
    },
    []
  );

  const signInWithGoogleAdmin = useCallback(async (rememberMe: boolean) => {
    try {
      await applyAuthPersistence(rememberMe);
      const cred = await signInWithPopup(auth, googleProvider);
      const isAdminEmail =
        cred.user.email === BOOTSTRAPPED_ADMIN_EMAIL && cred.user.emailVerified;
      const emp = await fetchEmployeeByAuthUid(cred.user.uid);

      if (!isAdminEmail && !emp) {
        await firebaseSignOut(auth);
        return {
          ok: false,
          error: 'هذا الحساب غير مصرح له بالدخول الإداري ولم يتم ربطه بملف موظف.',
        };
      }

      setEmployee(emp);

      await writeAuditLog({
        actor: {
          uid: cred.user.uid,
          employeeId: emp?.id,
          name: emp?.fullName || cred.user.displayName || cred.user.email || 'مسؤول النظام',
          role: isAdminEmail ? 'admin' : emp?.role || 'employee',
        },
        action: 'login',
        targetCollection: 'employees',
        targetId: emp?.id || cred.user.uid,
        summary: `تسجيل دخول إداري ناجح عبر Google (${cred.user.email})`,
        previousValue: '',
        newValue: 'method=google_sso',
      });

      return { ok: true };
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user') {
        return { ok: false, error: 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.' };
      }
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تسجيل الدخول عبر Google.',
      };
    }
  }, []);

  const changeOwnPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!firebaseUser || !employee) {
        throw new Error('يجب تسجيل الدخول بحساب وظيفي لتغيير كلمة المرور.');
      }
      if (newPassword.trim() === DEFAULT_TEMP_PASSWORD) {
        throw new Error('لا يُسمح باستخدام كلمة المرور الافتراضية (1234) بعد التغيير.');
      }
      if (newPassword.length < 6) {
        throw new Error('يجب أن تتكون كلمة المرور الجديدة من 6 خانات على الأقل (يُسمح بـ 10 أرقام فقط أو حروف وأرقام).');
      }
      if (currentPassword === newPassword) {
        throw new Error('كلمة المرور الجديدة يجب أن تختلف عن كلمة المرور الحالية.');
      }

      const email = employeeNumberToAuthEmail(employee.employeeNumber);
      const oldDerived = await deriveAuthPassword(employee.employeeNumber, currentPassword);
      const newDerived = await deriveAuthPassword(employee.employeeNumber, newPassword);

      const credential = EmailAuthProvider.credential(email, oldDerived);
      await reauthenticateWithCredential(firebaseUser, credential);
      await updatePassword(firebaseUser, newDerived);

      if (employee.mustChangePassword) {
        await updateDoc(doc(db, 'employees', employee.id), {
          mustChangePassword: false,
          updatedAt: serverTimestamp(),
        });
      }

      await writeAuditLog({
        actor: {
          uid: firebaseUser.uid,
          employeeId: employee.id,
          name: employee.fullName,
          role: employee.role,
        },
        action: 'change_password',
        targetCollection: 'employees',
        targetId: employee.id,
        summary: `تغيير كلمة المرور بنجاح للموظف ${employee.fullName} (${employee.employeeNumber})`,
        previousValue: `mustChangePassword=${employee.mustChangePassword}`,
        newValue: 'mustChangePassword=false',
      });

      await loadLinkedEmployee(firebaseUser);
    },
    [firebaseUser, employee, loadLinkedEmployee]
  );

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setEmployee(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        employee,
        authReady,
        firestoreOnline,
        isBootstrappedAdmin,
        effectiveRole,
        mustChangePassword,
        signInWithEmployeeNumber,
        signInWithGoogleAdmin,
        changeOwnPassword,
        signOut,
        refreshEmployeeProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
