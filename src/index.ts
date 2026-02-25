import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import { pool } from './utils/db';
import { errorHandler, notFoundHandler } from './middleware/errors';

// Route imports
import authRoutes from './routes/auth';
import issueRoutes from './routes/issues';
import projectRoutes from './routes/projects';
import teamRoutes from './routes/teams';
import userRoutes from './routes/users';
import keyRoutes from './routes/keys';
import webhookRoutes from './routes/webhooks';

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

// Body parsing
app.use(express.json());

// Session setup
const PgSession = connectPgSimple(session);
app.use(
  session({
    store: new PgSession({
      pool,
      tableName: 'session',
      createTableIfMissing: false,
    }),
    secret: process.env.SESSION_SECRET || 'dev-secret',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
    },
  })
);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth routes (no /api prefix)
app.use('/auth', authRoutes);

// API routes
app.use('/api/issues', issueRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/teams', teamRoutes);
app.use('/api/users', userRoutes);
app.use('/api/keys', keyRoutes);

// Webhook routes are mounted at /api since they have mixed prefixes
app.use('/api', webhookRoutes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Only start listening if this file is run directly (not imported by tests)
if (require.main === module) {
  const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

  // Graceful shutdown
  process.on('SIGTERM', () => {
    console.log('SIGTERM received. Shutting down...');
    server.close(() => {
      pool.end().then(() => {
        process.exit(0);
      });
    });
  });

  process.on('SIGINT', () => {
    console.log('SIGINT received. Shutting down...');
    server.close(() => {
      pool.end().then(() => {
        process.exit(0);
      });
    });
  });
}

export { app };
