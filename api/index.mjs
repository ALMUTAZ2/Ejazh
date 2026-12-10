let cachedApp = null;

export default async function handler(req, res) {
  try {
    if (!cachedApp) {
      const mod = await import('../server.mjs');
      cachedApp = mod.default;
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('Vercel API handler error:', err);
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
