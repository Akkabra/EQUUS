import type { IncomingMessage, ServerResponse } from 'http';
import app from '../src/server/app.ts';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  try {
    if (req.url && !req.url.startsWith('/api')) {
      req.url = `/api${req.url.startsWith('/') ? req.url : `/${req.url}`}`;
    }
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
