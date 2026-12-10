import type { IncomingMessage, ServerResponse } from 'http';
import app from './app.ts';

function resolveOriginalApiUrl(req: IncomingMessage): string {
  const rawUrl = req.url || '/';

  try {
    const parsed = new URL(rawUrl, 'http://localhost');
    const rewrittenPath = parsed.searchParams.get('__equus_path');
    if (rewrittenPath !== null) {
      parsed.searchParams.delete('__equus_path');
      const qs = parsed.searchParams.toString();
      const cleanSubPath = rewrittenPath.replace(/^\/+/, '');
      const apiPath = cleanSubPath ? `/api/${cleanSubPath}` : '/api';
      return `${encodeURI(apiPath)}${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // Fall through to header/prefix inspection
  }

  const originalHeader = req.headers['x-vercel-original-url'];
  const originalUrl = Array.isArray(originalHeader) ? originalHeader[0] : originalHeader;
  if (typeof originalUrl === 'string' && originalUrl.startsWith('/api')) {
    return originalUrl;
  }

  if (!rawUrl.startsWith('/api')) {
    return `/api${rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`}`;
  }

  return rawUrl;
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    req.url = resolveOriginalApiUrl(req);
    return app(req as Parameters<typeof app>[0], res as Parameters<typeof app>[1]);
  } catch (err) {
    console.error('Fatal error in Vercel /api handler:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: 'Error interno en la función del servidor al procesar la solicitud.',
        })
      );
    }
  }
}
