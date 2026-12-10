import express from 'express';
import { isDatabaseConfigured } from '../db/index.ts';
import coreRouter from './routes/core.ts';
import studentsRouter from './routes/students.ts';
import horsesRouter from './routes/horses.ts';
import scheduleRouter from './routes/schedule.ts';
import financeRouter from './routes/finance.ts';
import evaluationsRouter from './routes/evaluations.ts';
import settingsRouter from './routes/settings.ts';
import qrAttendanceRouter from './routes/qrAttendance.ts';
import backupsRouter from './routes/backups.ts';

const app = express();

// Security headers (preserving iframe compatibility for AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(express.json({ limit: '2mb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'equus-api',
    databaseConfigured: isDatabaseConfigured(),
  });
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
app.use('/api', backupsRouter);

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

export default app;
