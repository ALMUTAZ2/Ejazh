let cachedApp = null;
let loadError = null;

export default async function handler(req, res) {
  if (!cachedApp && !loadError) {
    try {
      const mod = await import('../server.mjs');
      cachedApp = mod.default;
    } catch (err) {
      loadError = err;
      console.error('Failed to load server.mjs:', err);
    }
  }
  if (loadError) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: 'SERVER_BOOT_FAILED',
        message: loadError?.message || String(loadError),
        code: loadError?.code || null,
      })
    );
    return;
  }
  return cachedApp(req, res);
}
