export default function handler(req, res) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(
    JSON.stringify({
      ok: true,
      standalone: true,
      hasFirebaseEnv: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
      hasGmailEnv: Boolean(process.env.GMAIL_APP_PASSWORD),
      managerEmail: process.env.MANAGER_EMAIL || 'motazz2020@gmail.com',
    })
  );
}
