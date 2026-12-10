import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import nodemailer from 'nodemailer';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const FIRESTORE_DATABASE_ID = 'ai-studio-57a52108-d9e2-42c7-93c3-d2654a58645a';
const CORPORATE_AUTH_DOMAIN_SUFFIX = '@ejazati.sec.sa';
const DEFAULT_TEMP_PASSWORD = '112233';
const MANAGER_EMAIL = process.env.MANAGER_EMAIL || 'motazz2020@gmail.com';
const GMAIL_USER = process.env.GMAIL_USER || MANAGER_EMAIL;
const GMAIL_APP_PASSWORD = (process.env.GMAIL_APP_PASSWORD || '').trim();

let lastWeeklyReportDate = '';
let adminAuthInstance = null;
let adminDbInstance = null;
let firebaseInitError = '';

const OTP_DOC_REF = () => getAdminDb().collection('systemSettings').doc('managerRecoveryOtp');

async function sendManagerEmail({ subject, html }) {
  if (!GMAIL_APP_PASSWORD) {
    console.warn('[Email] GMAIL_APP_PASSWORD is not configured in .env; skipping email:', subject);
    return { sent: false, reason: 'GMAIL_APP_PASSWORD_MISSING' };
  }
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: GMAIL_USER,
      pass: GMAIL_APP_PASSWORD,
    },
  });
  await transporter.sendMail({
    from: `"بوابة إجازاتي" <${GMAIL_USER}>`,
    to: MANAGER_EMAIL,
    subject,
    html,
  });
  return { sent: true };
}

function getRiyadhDateParts(date = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Riyadh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    isoDate: `${parts.year}-${parts.month}-${parts.day}`,
    weekday: parts.weekday, // e.g. 'Sat'
    hour: parts.hour,       // '18' at 6 PM
    minute: parts.minute,
  };
}

function addDaysIso(isoDate, days) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

async function sendWeeklyLeaveReportIfAny(force = false) {
  const { isoDate } = getRiyadhDateParts();
  const weekStart = addDaysIso(isoDate, 1); // Upcoming week (Sun..Sat)
  const weekEnd = addDaysIso(isoDate, 7);

  const snap = await getAdminDb()
    .collection('leaveRequests')
    .where('status', '==', 'approved')
    .get();

  const upcoming = snap.docs
    .map((d) => d.data())
    .filter((r) => r.startDate <= weekEnd && r.endDate >= weekStart)
    .sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));

  if (upcoming.length === 0) {
    return { sent: false, count: 0, weekStart, weekEnd };
  }

  const rowsHtml = upcoming
    .map(
      (r) => `
      <tr>
        <td style="padding:8px 10px;border:1px solid #dce5f2;">${r.employeeName} (${r.employeeNumber})</td>
        <td style="padding:8px 10px;border:1px solid #dce5f2;">${r.leaveTypeName}</td>
        <td style="padding:8px 10px;border:1px solid #dce5f2;">${r.startDate}</td>
        <td style="padding:8px 10px;border:1px solid #dce5f2;">${r.endDate}</td>
        <td style="padding:8px 10px;border:1px solid #dce5f2;">${r.totalCalendarDays} أيام</td>
      </tr>`
    )
    .join('');

  const html = `
    <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#001F5E;line-height:1.7;">
      <h2 style="margin-bottom:6px;">التقرير الأسبوعي للإجازات المعتمدة — قسم استلام الاصول</h2>
      <p style="color:#526484;font-size:13px;margin-top:0;">
        الإجازات المعتمدة للأسبوع القادم من <strong>${weekStart}</strong> إلى <strong>${weekEnd}</strong> (عدد الموظفين: ${upcoming.length}):
      </p>
      <table style="border-collapse:collapse;width:100%;font-size:13px;text-align:right;">
        <thead>
          <tr style="background:#001542;color:#ffffff;">
            <th style="padding:8px 10px;border:1px solid #001542;">الموظف</th>
            <th style="padding:8px 10px;border:1px solid #001542;">نوع الإجازة</th>
            <th style="padding:8px 10px;border:1px solid #001542;">من</th>
            <th style="padding:8px 10px;border:1px solid #001542;">إلى</th>
            <th style="padding:8px 10px;border:1px solid #001542;">المدة</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
      <p style="font-size:11px;color:#63769B;margin-top:16px;">بوابة إجازاتي · الشركة السعودية للطاقة</p>
    </div>
  `;

  const mailRes = await sendManagerEmail({
    subject: `التقرير الأسبوعي للإجازات المعتمدة (${weekStart} - ${weekEnd})`,
    html,
  });
  return { sent: mailRes.sent, reason: mailRes.reason, count: upcoming.length, weekStart, weekEnd, forced: force };
}

const BOOTSTRAPPED_ADMIN_EMAILS = new Set([
  'motazz2020@gmail.com',
  'emp.100889@ejazati.sec.sa',
]);

function loadServiceAccount() {
  const rawEnv = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawEnv) {
    try {
      const parsed = JSON.parse(rawEnv);
      if (parsed.private_key && typeof parsed.private_key === 'string') {
        parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
      }
      return parsed;
    } catch {
      try {
        const decoded = Buffer.from(rawEnv, 'base64').toString('utf8');
        const parsed = JSON.parse(decoded);
        if (parsed.private_key && typeof parsed.private_key === 'string') {
          parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
        }
        return parsed;
      } catch {
        throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is invalid JSON.');
      }
    }
  }
  const files = fs.readdirSync(__dirname);
  const candidate = files.find(
    (f) => f === 'serviceAccountKey.json' || /^.*-firebase-adminsdk-.*\.json$/.test(f)
  );
  if (!candidate) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON environment variable is missing.');
  }
  return JSON.parse(fs.readFileSync(path.join(__dirname, candidate), 'utf8'));
}

function deriveServerAuthPassword(employeeNumber, rawPassword) {
  const cleanedEmp = String(employeeNumber).trim();
  const payload = `SEC-EJAZATI-V1:${cleanedEmp}:${rawPassword}`;
  const hashHex = crypto.createHash('sha256').update(payload).digest('hex');
  return `Sec#${hashHex.slice(0, 28)}`;
}

function ensureFirebaseAdmin() {
  if (adminAuthInstance && adminDbInstance) {
    return { adminAuth: adminAuthInstance, adminDb: adminDbInstance };
  }
  if (!getApps().length) {
    const serviceAccount = loadServiceAccount();
    initializeApp({ credential: cert(serviceAccount) });
  }
  adminAuthInstance = getAuth();
  adminDbInstance = getFirestore(FIRESTORE_DATABASE_ID);
  firebaseInitError = '';
  return { adminAuth: adminAuthInstance, adminDb: adminDbInstance };
}

function getAdminAuth() {
  return ensureFirebaseAdmin().adminAuth;
}

function getAdminDb() {
  return ensureFirebaseAdmin().adminDb;
}

try {
  ensureFirebaseAdmin();
} catch (err) {
  firebaseInitError = err instanceof Error ? err.message : String(err);
  console.warn('[Firebase Admin Init]', firebaseInitError);
}

const app = express();
app.use(express.json({ limit: '100kb' }));

app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

app.use('/api', (req, res, next) => {
  if (req.path === '/health') return next();
  try {
    ensureFirebaseAdmin();
    return next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return res.status(503).json({
      error: `خادم Firebase Admin غير مهيأ على Vercel: ${msg}. تأكد من إضافة FIREBASE_SERVICE_ACCOUNT_JSON في Environment Variables ثم أعد النشر.`,
    });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    firebaseAdminReady: Boolean(adminAuthInstance && adminDbInstance),
    firebaseInitError: firebaseInitError || undefined,
    emailConfigured: Boolean(GMAIL_APP_PASSWORD),
  });
});

// 1. Direct Manager (100889) forgot-password OTP request -> sends 6-digit code to motazz2020@gmail.com
app.post('/api/manager/forgot-password', async (_req, res) => {
  try {
    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    await OTP_DOC_REF().set({
      codeHash,
      expiresAt: Date.now() + 10 * 60 * 1000,
      attempts: 0,
      updatedAt: FieldValue.serverTimestamp(),
    });

    const mailRes = await sendManagerEmail({
      subject: 'كود استعادة كلمة مرور الرئيس المباشر — بوابة إجازاتي',
      html: `
        <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#001F5E;line-height:1.8;">
          <h2>كود التحقق لاستعادة كلمة مرور الرئيس المباشر (100889)</h2>
          <p><strong>تنبيه:</strong> هذا هو <strong>كود التحقق</strong> (وليس كلمة المرور الجديدة). أدخل هذا الكود في خانة «كود التحقق» داخل المنصة واضغط «تأكيد وإرسال كلمة السر» لتصلك كلمة المرور الجديدة:</p>
          <div style="margin:16px 0;padding:14px 20px;background:#f4f8fd;border:1px solid #dce5f2;border-radius:10px;font-size:26px;font-weight:bold;letter-spacing:6px;text-align:center;color:#0070F3;">
            ${code}
          </div>
          <p style="font-size:12px;color:#526484;">صلاحية الكود 10 دقائق فقط. إذا لم تطلب هذا الكود، تجاهل هذه الرسالة.</p>
        </div>
      `,
    });

    if (!mailRes.sent) {
      return res.status(503).json({
        error: 'لم يتم إعداد كلمة مرور تطبيق Gmail (GMAIL_APP_PASSWORD) في ملف .env بعد.',
      });
    }

    return res.json({
      ok: true,
      message: `تم إرسال كود التحقق إلى البريد الإلكتروني (${MANAGER_EMAIL}).`,
    });
  } catch (err) {
    console.error('Manager OTP send error:', err);
    return res.status(500).json({ error: 'تعذر إرسال كود التحقق إلى البريد الإلكتروني.' });
  }
});

// 2. Verify OTP code for 100889 -> sets new password in Firebase Auth & emails it to motazz2020@gmail.com
app.post('/api/manager/verify-otp-reset', async (req, res) => {
  try {
    const code = String(req.body?.code || '').trim();
    const otpSnap = await OTP_DOC_REF().get();
    const otpState = otpSnap.exists ? otpSnap.data() : null;
    if (!otpState || Date.now() > Number(otpState.expiresAt || 0)) {
      return res.status(400).json({ error: 'انتهت صلاحية كود التحقق أو لم يتم طلبه. اطلب كوداً جديداً.' });
    }
    if (Number(otpState.attempts || 0) >= 5) {
      await OTP_DOC_REF().delete();
      return res.status(429).json({ error: 'تم تجاوز عدد المحاولات المسموحة للكود. اطلب كوداً جديداً.' });
    }
    await OTP_DOC_REF().update({ attempts: Number(otpState.attempts || 0) + 1 });

    const codeHash = crypto.createHash('sha256').update(code).digest('hex');
    if (codeHash !== otpState.codeHash) {
      return res.status(400).json({ error: 'كود التحقق غير صحيح.' });
    }

    await OTP_DOC_REF().delete();

    // Generate a new 8-digit numeric password and update Firebase Auth for 100889
    const newPassword = String(crypto.randomInt(10000000, 99999999));
    const derivedPassword = deriveServerAuthPassword('100889', newPassword);
    const corporateEmail = `emp.100889${CORPORATE_AUTH_DOMAIN_SUFFIX}`;

    const empSnap = await getAdminDb().collection('employees').doc('emp-100889').get();
    let targetUid = empSnap.exists ? String(empSnap.data()?.authUid || '').trim() : '';
    if (!targetUid) {
      const userRecord = await getAdminAuth().getUserByEmail(corporateEmail);
      targetUid = userRecord.uid;
    }

    await getAdminAuth().updateUser(targetUid, { password: derivedPassword });
    console.log('[Manager OTP] Password updated in Firebase Auth for 100889');
    if (empSnap.exists) {
      await getAdminDb().collection('employees').doc('emp-100889').update({
        mustChangePassword: false,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await sendManagerEmail({
      subject: 'كلمة المرور الجديدة لحساب الرئيس المباشر (100889) — بوابة إجازاتي',
      html: `
        <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#001F5E;line-height:1.8;">
          <h2>تمت استعادة كلمة مرور حسابك بنجاح</h2>
          <p>كلمة المرور الجديدة لحساب الرئيس المباشر (الرقم الوظيفي <strong>100889</strong>) هي:</p>
          <div style="margin:16px 0;padding:14px 20px;background:#f4f8fd;border:1px solid #dce5f2;border-radius:10px;font-size:24px;font-weight:bold;letter-spacing:4px;text-align:center;color:#0070F3;">
            ${newPassword}
          </div>
          <p style="font-size:12px;color:#526484;">يمكنك تسجيل الدخول بها مباشرة الآن، وتغييرها من صفحة ملفك الشخصي في أي وقت.</p>
        </div>
      `,
    });

    return res.json({
      ok: true,
      message: `تم التحقق بنجاح وإرسال كلمة المرور الجديدة إلى بريدك الإلكتروني (${MANAGER_EMAIL}).`,
    });
  } catch (err) {
    console.error('Manager OTP verify error:', err);
    return res.status(500).json({ error: 'تعذر إتمام استعادة كلمة المرور.' });
  }
});

// 3. Send email notification to Direct Manager when an employee submits a leave request
app.post('/api/notify/leave-submitted', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return res.status(401).json({ error: 'غير مصرح.' });
    }
    await getAdminAuth().verifyIdToken(idToken);

    const {
      employeeName,
      employeeNumber,
      leaveTypeName,
      startDate,
      endDate,
      totalCalendarDays,
      requestNumber,
    } = req.body || {};

    const mailRes = await sendManagerEmail({
      subject: `طلب إجازة جديد (${requestNumber || ''}) — ${employeeName || ''}`,
      html: `
        <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;color:#001F5E;line-height:1.8;">
          <h2>طلب إجازة جديد بانتظار المراجعة</h2>
          <p>قام الموظف <strong>${employeeName || ''}</strong> (الرقم الوظيفي: <strong>${employeeNumber || ''}</strong>) بتقديم طلب إجازة جديد:</p>
          <ul style="background:#f4f8fd;border:1px solid #dce5f2;border-radius:10px;padding:14px 24px;list-style:none;">
            <li><strong>رقم الطلب:</strong> ${requestNumber || '—'}</li>
            <li><strong>نوع الإجازة:</strong> ${leaveTypeName || '—'}</li>
            <li><strong>من تاريخ:</strong> ${startDate || '—'}</li>
            <li><strong>إلى تاريخ:</strong> ${endDate || '—'}</li>
            <li><strong>المدة:</strong> ${totalCalendarDays || 0} أيام</li>
          </ul>
          <p style="font-size:12px;color:#526484;">يرجى الدخول إلى بوابة إجازاتي لاعتماد الطلب أو رفضه.</p>
        </div>
      `,
    });

    return res.json({ ok: true, sent: mailRes.sent });
  } catch (err) {
    console.error('Leave submitted email error:', err);
    return res.status(500).json({ error: 'تعذر إرسال إشعار البريد.' });
  }
});

// 4. Vercel Cron endpoint (every Saturday 15:00 UTC = 18:00 / 6:00 PM Saudi Time)
app.get('/api/cron/weekly-report', async (req, res) => {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (cronSecret && req.headers.authorization !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const result = await sendWeeklyLeaveReportIfAny(false);
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Cron weekly report error:', err);
    return res.status(500).json({ error: 'Failed to run weekly report.' });
  }
});

// 5. Manual trigger for Weekly Report (Direct Manager only)
app.post('/api/admin/send-weekly-report', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) return res.status(401).json({ error: 'غير مصرح.' });
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    if (!BOOTSTRAPPED_ADMIN_EMAILS.has(String(decoded.email || '').toLowerCase())) {
      const mapSnap = await getAdminDb().collection('userMappings').doc(decoded.uid).get();
      const role = mapSnap.exists ? mapSnap.data()?.role : '';
      if (role !== 'admin' && role !== 'manager') {
        return res.status(403).json({ error: 'غير مصرح.' });
      }
    }
    const result = await sendWeeklyLeaveReportIfAny(true);
    return res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Weekly report trigger error:', err);
    return res.status(500).json({ error: 'تعذر إرسال التقرير الأسبوعي.' });
  }
});

app.post('/api/employee/clear-must-change-password', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return res.status(401).json({ error: 'يجب تسجيل الدخول.' });
    }
    const decoded = await getAdminAuth().verifyIdToken(idToken);
    const mapSnap = await getAdminDb().collection('userMappings').doc(decoded.uid).get();
    let employeeId = mapSnap.exists ? String(mapSnap.data()?.employeeId || '').trim() : '';
    if (!employeeId) {
      const empQuery = await getAdminDb()
        .collection('employees')
        .where('authUid', '==', decoded.uid)
        .limit(1)
        .get();
      if (!empQuery.empty) employeeId = empQuery.docs[0].id;
    }
    if (!employeeId) {
      return res.status(404).json({ error: 'ملف الموظف غير موجود.' });
    }
    await getAdminDb().collection('employees').doc(employeeId).update({
      mustChangePassword: false,
      updatedAt: FieldValue.serverTimestamp(),
    });
    return res.json({ ok: true });
  } catch (err) {
    console.error('Clear mustChangePassword error:', err);
    return res.status(500).json({ error: 'تعذر تحديث حالة كلمة المرور.' });
  }
});

app.post('/api/leave/check-group-conflict', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return res.status(401).json({ error: 'غير مصرح.' });
    }
    await getAdminAuth().verifyIdToken(idToken);

    const employeeId = String(req.body?.employeeId || '').trim();
    const startDate = String(req.body?.startDate || '').trim();
    const endDate = String(req.body?.endDate || '').trim();
    const excludeRequestId = String(req.body?.excludeRequestId || '').trim();

    if (!employeeId || !startDate || !endDate) {
      return res.json({ conflict: false });
    }

    const empSnap = await getAdminDb().collection('employees').doc(employeeId).get();
    if (!empSnap.exists) return res.json({ conflict: false });
    const workGroup = String(empSnap.data()?.workGroup || '').trim();
    if (!workGroup) return res.json({ conflict: false });

    const groupEmpsSnap = await getAdminDb()
      .collection('employees')
      .where('workGroup', '==', workGroup)
      .get();
    const peerIds = groupEmpsSnap.docs
      .map((d) => d.id)
      .filter((id) => id !== employeeId);

    if (peerIds.length === 0) return res.json({ conflict: false });

    for (let i = 0; i < peerIds.length; i += 10) {
      const chunk = peerIds.slice(i, i + 10);
      const reqsSnap = await getAdminDb()
        .collection('leaveRequests')
        .where('employeeId', 'in', chunk)
        .get();

      for (const docSnap of reqsSnap.docs) {
        if (docSnap.id === excludeRequestId) continue;
        const r = docSnap.data();
        if (r.status !== 'pending' && r.status !== 'approved') continue;
        if (startDate <= r.endDate && r.startDate <= endDate) {
          return res.json({
            conflict: true,
            workGroup,
            employeeName: r.employeeName,
            startDate: r.startDate,
            endDate: r.endDate,
            requestNumber: r.requestNumber,
          });
        }
      }
    }

    return res.json({ conflict: false, workGroup });
  } catch (err) {
    console.error('Group conflict check error:', err);
    return res.status(500).json({ error: 'تعذر التحقق من تعارض المجموعة.' });
  }
});

app.post('/api/forgot-password', async (req, res) => {
  try {
    const cleaned = String(req.body?.employeeNumber || '').trim().replace(/\s+/g, '');
    if (!/^\d{4,20}$/.test(cleaned)) {
      return res.status(400).json({ error: 'يرجى إدخال رقم وظيفي صحيح مكوّن من أرقام فقط.' });
    }
    const reqId = `pwd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const db = getAdminDb();
    await db.collection('passwordResetRequests').doc(reqId).set({
      employeeNumber: cleaned,
      note: String(req.body?.note || '').trim().slice(0, 300),
      status: 'pending',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    // Notify Direct Manager (emp-100889) in-app so it appears in Notification Center immediately
    try {
      const empQuery = await db.collection('employees').where('employeeNumber', '==', cleaned).limit(1).get();
      const empName = !empQuery.empty ? String(empQuery.docs[0].data()?.fullName || '') : '';
      const notifId = `notif-pwd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      await db.collection('notifications').doc(notifId).set({
        recipientEmployeeId: 'emp-100889',
        title: 'طلب إعادة تعيين كلمة مرور',
        body: empName
          ? `طلب الموظف ${empName} (${cleaned}) إعادة تعيين كلمة المرور من شاشة الدخول.`
          : `طلب الموظف رقم (${cleaned}) إعادة تعيين كلمة المرور من شاشة الدخول.`,
        type: 'warning',
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
      });
    } catch (notifErr) {
      console.warn('Password reset notification warning:', notifErr);
    }

    return res.json({ ok: true, id: reqId });
  } catch (err) {
    console.error('Forgot password request error:', err);
    return res.status(500).json({ error: 'تعذر إرسال الطلب.' });
  }
});

app.post('/api/admin/reset-password', async (req, res) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return res.status(401).json({ error: 'يجب تسجيل الدخول لتنفيذ هذا الإجراء.' });
    }

    const decoded = await getAdminAuth().verifyIdToken(idToken);
    const callerEmail = String(decoded.email || '').toLowerCase();

    let isAuthorized = BOOTSTRAPPED_ADMIN_EMAILS.has(callerEmail);
    if (!isAuthorized) {
      const mappingSnap = await getAdminDb().collection('userMappings').doc(decoded.uid).get();
      if (mappingSnap.exists) {
        const data = mappingSnap.data();
        if (data?.isActive === true && (data?.role === 'admin' || data?.role === 'manager')) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({ error: 'هذه العملية متاحة للرئيس المباشر فقط.' });
    }

    const employeeId = String(req.body?.employeeId || '').trim();
    if (!employeeId || !/^[a-zA-Z0-9_-]{1,128}$/.test(employeeId)) {
      return res.status(400).json({ error: 'معرّف الموظف غير صالح.' });
    }

    const requestedPassword = String(req.body?.newPassword || DEFAULT_TEMP_PASSWORD).trim();
    if (requestedPassword.length < 4 || requestedPassword.length > 64) {
      return res.status(400).json({ error: 'كلمة المرور يجب أن تكون 4 أرقام/أحرف على الأقل.' });
    }

    const empRef = getAdminDb().collection('employees').doc(employeeId);
    const empSnap = await empRef.get();
    if (!empSnap.exists) {
      return res.status(404).json({ error: 'ملف الموظف غير موجود.' });
    }

    const emp = empSnap.data() || {};
    const employeeNumber = String(emp.employeeNumber || '').trim();
    if (!employeeNumber) {
      return res.status(400).json({ error: 'الرقم الوظيفي للموظف غير مسجل.' });
    }

    const derivedPassword = deriveServerAuthPassword(employeeNumber, requestedPassword);
    const corporateEmail = `emp.${employeeNumber}${CORPORATE_AUTH_DOMAIN_SUFFIX}`;

    let targetUid = String(emp.authUid || '').trim();
    if (targetUid) {
      await getAdminAuth().updateUser(targetUid, { password: derivedPassword });
    } else {
      try {
        const userRecord = await getAdminAuth().getUserByEmail(corporateEmail);
        targetUid = userRecord.uid;
        await getAdminAuth().updateUser(targetUid, { password: derivedPassword });
      } catch {
        const created = await getAdminAuth().createUser({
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

    const resetRequestId = String(req.body?.requestId || '').trim();
    if (resetRequestId && /^[a-zA-Z0-9_-]{1,128}$/.test(resetRequestId)) {
      await getAdminDb().collection('passwordResetRequests').doc(resetRequestId).set(
        {
          status: 'completed',
          resolvedBy: String(decoded.email || decoded.uid),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    return res.json({
      ok: true,
      employeeId,
      employeeNumber,
      tempPassword: requestedPassword,
    });
  } catch (err) {
    console.error('Admin password reset error:', err);
    return res.status(500).json({ error: 'تعذر تحديث كلمة المرور في الخادم.' });
  }
});

// Serve built frontend in production (e.g. Render / Railway, not Vercel)
const distDir = path.join(__dirname, 'dist');
if (!process.env.VERCEL && process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

if (!process.env.VERCEL) {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ejazati Admin API server listening on http://localhost:${PORT}`);
  });

  // Weekly scheduler: every Saturday at 18:00 (6:00 PM) Saudi Arabia time (Asia/Riyadh)
  setInterval(async () => {
    try {
      const { isoDate, weekday, hour } = getRiyadhDateParts();
      if (weekday === 'Sat' && hour === '18' && lastWeeklyReportDate !== isoDate) {
        lastWeeklyReportDate = isoDate;
        const res = await sendWeeklyLeaveReportIfAny(false);
        console.log('[WeeklyReport Saturday 18:00 KSA]', res);
      }
    } catch (err) {
      console.error('[WeeklyReport Scheduler Error]', err);
    }
  }, 60 * 1000);
}

export default app;
