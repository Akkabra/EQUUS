let cachedHandler = null;

export default async function vercelHandler(req, res) {
  try {
    if (!cachedHandler) {
      const mod = await import('./_bundle.mjs');
      cachedHandler = mod.default;
    }
    return await cachedHandler(req, res);
  } catch (err) {
    console.error('Vercel /api bootstrap or runtime error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      const detail = err instanceof Error ? err.message : String(err);
      res.end(
        JSON.stringify({
          error: `Error interno del servidor al iniciar la API: ${detail}`,
        })
      );
    }
  }
}
