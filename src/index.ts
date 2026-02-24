import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import pool from './db/pool';
import { authMiddleware } from './middleware/auth';
import { errorHandler } from './middleware/errorHandler';
import { authRouter } from './routes/auth';
import { issuesRouter } from './routes/issues';
import { projectsRouter } from './routes/projects';
import { teamsRouter } from './routes/teams';
import { usersRouter } from './routes/users';
import { apiKeysRouter } from './routes/apiKeys';
import { webhooksRouter } from './routes/webhooks';

const app = express();
const PORT = process.env.PORT || 3000;

// Body parsing
app.use(express.json());

// Session setup
const PgSession = connectPgSimple(session);
app.use(
  session({
    store: new PgSession({
      pool: pool,
      tableName: 'session',
      createTableIfMissing: false,
    }),
    secret: process.env.SESSION_SECRET || 'dev-secret-change-in-production',
    resave: false,
    saveUninitialized: false,
    cookie: {
      maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
    },
  })
);

// Health check (no auth required)
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Auth routes (no auth required)
app.use('/auth', authRouter);

// Protected API routes
app.use('/api/issues', authMiddleware, issuesRouter);
app.use('/api/projects', authMiddleware, projectsRouter);
app.use('/api/teams', authMiddleware, teamsRouter);
app.use('/api/users', authMiddleware, usersRouter);
app.use('/api/keys', authMiddleware, apiKeysRouter);

// Webhooks routes are nested under projects but also have a top-level delete
app.use('/api/projects', authMiddleware, webhooksRouter);
app.use('/api/webhooks', authMiddleware, webhooksRouter);

// Error handling
app.use(errorHandler);

// Only start server if not in test mode
if (process.env.NODE_ENV !== 'test') {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export { app };
