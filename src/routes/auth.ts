import { Router, Request, Response } from 'express';
import pool from '../db/pool';

const router = Router();

// GET /auth/github - Redirect to GitHub OAuth
router.get('/github', (req: Request, res: Response) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const callbackUrl = process.env.GITHUB_CALLBACK_URL;
  const url = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(callbackUrl || '')}&scope=user:email`;
  res.redirect(url);
});

// GET /auth/github/callback - Handle OAuth callback
router.get('/github/callback', async (req: Request, res: Response) => {
  const { code } = req.query;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Missing authorization code' });
    return;
  }

  // Exchange code for access token
  const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
    }),
  });
  const tokenData = await tokenResponse.json() as any;

  if (!tokenData.access_token) {
    res.status(400).json({ error: 'Failed to obtain access token' });
    return;
  }

  // Get user info from GitHub
  const userResponse = await fetch('https://api.github.com/user', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  const githubUser = await userResponse.json() as any;

  // Upsert user
  const result = await pool.query(
    `INSERT INTO users (email, name, avatar_url, github_id)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (github_id) DO UPDATE SET
       email = EXCLUDED.email,
       name = EXCLUDED.name,
       avatar_url = EXCLUDED.avatar_url,
       updated_at = NOW()
     RETURNING id`,
    [githubUser.email || `${githubUser.id}@github.user`, githubUser.name || githubUser.login, githubUser.avatar_url, String(githubUser.id)]
  );

  // Set session
  req.session.userId = result.rows[0].id;
  res.json({ message: 'Authenticated successfully', userId: result.rows[0].id });
});

// POST /auth/logout
router.post('/logout', (req: Request, res: Response) => {
  req.session.destroy((err) => {
    if (err) {
      res.status(500).json({ error: 'Failed to logout' });
      return;
    }
    res.json({ message: 'Logged out successfully' });
  });
});

export default router;
