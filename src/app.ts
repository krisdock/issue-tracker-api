import express from 'express';
import session from 'express-session';
import ConnectPgSimple from 'connect-pg-simple';
import pool from './db/pool';
import authRoutes from './routes/auth';
import issueRoutes from './routes/issues';
import projectRoutes from './routes/projects';
import teamRoutes from './routes/teams';
import userRoutes from './routes/users';
import apiKeyRoutes from './routes/apiKeys';
import webhookRoutes from './routes/webhooks';
import webhookDeleteRoutes from './routes/webhookDelete';
import { authenticate } from './middleware/authenticate';
import { errorHandler } from './middleware/errorHandler';

declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}

const PgSession = ConnectPgSimple(session);

const app = express();

app.use(session({
  store: new PgSession({
    pool: pool,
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
}));

app.use(express.json());

// Auth routes (no auth required)
app.use('/auth', authRoutes);

// API routes (auth required)
app.use('/api/issues', authenticate, issueRoutes);
app.use('/api/projects', authenticate, projectRoutes);
app.use('/api/teams', authenticate, teamRoutes);
app.use('/api/users', authenticate, userRoutes);
app.use('/api/keys', authenticate, apiKeyRoutes);
// Webhook management routes under projects
app.use('/api/projects', authenticate, webhookRoutes);
// Webhook deletion route
app.use('/api/webhooks', authenticate, webhookDeleteRoutes);

// Error handler
app.use(errorHandler);

export default app;
