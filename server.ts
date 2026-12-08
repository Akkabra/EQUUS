import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import coreRouter from './src/server/routes/core.ts';
import studentsRouter from './src/server/routes/students.ts';
import horsesRouter from './src/server/routes/horses.ts';
import scheduleRouter from './src/server/routes/schedule.ts';
import financeRouter from './src/server/routes/finance.ts';
import evaluationsRouter from './src/server/routes/evaluations.ts';
import settingsRouter from './src/server/routes/settings.ts';
import qrAttendanceRouter from './src/server/routes/qrAttendance.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Security headers (preserving iframe compatibility for AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'equus-api' });
});

// Protected Domain API Routers
app.use('/api', coreRouter);
app.use('/api', studentsRouter);
app.use('/api', horsesRouter);
app.use('/api', scheduleRouter);
app.use('/api', qrAttendanceRouter);
app.use('/api', financeRouter);
app.use('/api', evaluationsRouter);
app.use('/api', settingsRouter);

// API 404 fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Ruta de API no encontrada.' });
});

app.use(
  '/api',
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error('Unhandled /api error:', err);
    const msg =
      err instanceof Error && typeof err.message === 'string' && err.message.trim()
        ? err.message
        : 'Error interno del servidor.';
    res.status(500).json({ error: msg });
  }
);

async function startServer() {
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`EQUUS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start EQUUS server:', err);
  process.exit(1);
});
