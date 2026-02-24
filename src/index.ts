import express from 'express';
import session from 'express-session';
import connectPgSimple from 'connect-pg-simple';
import pool from './db';
import authRouter from './routes/auth';
import issuesRouter from './routes/issues';
import projectsRouter from './routes/projects';
import teamsRouter from './routes/teams';
import usersRouter from './routes/users';
import apiKeysRouter from './routes/apikeys';
import webhooksRouter from './routes/webhooks';
import { errorHandler } from './middleware/errors';

const app = express();
const PORT = process.env.PORT || 3000;

// Body parsing
app.use(express.json());

// Session setup
const PgSession = connectPgSimple(session);
app.use(
  session({
    store: new PgSession({
      pool: pool as any,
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

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Routes
app.use('/auth', authRouter);
app.use('/api/issues', issuesRouter);
app.use('/api/projects', projectsRouter);
app.use('/api/teams', teamsRouter);
app.use('/api/users', usersRouter);
app.use('/api/keys', apiKeysRouter);
app.use('/api', webhooksRouter);

// Error handling
app.use(errorHandler);

// Start server
const server = app.listen(PORT, () => {
  console.log(`Server listening on port ${PORT}`);
});

export { app, server };
