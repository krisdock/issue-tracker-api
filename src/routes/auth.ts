import { Router, Request, Response } from 'express';
import * as crypto from 'crypto';
import pool from '../db';

const router = Router();

const GITHUB_CLIENT_ID = process.env.GITHUB_CLIENT_ID || '';
const GITHUB_CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || '';
const GITHUB_CALLBACK_URL = process.env.GITHUB_CALLBACK_URL || 'http://localhost:3000/auth/github/callback';

// GET /auth/github - Redirect to GitHub OAuth
router.get('/github', (_req: Request, res: Response) => {
  const state = crypto.randomBytes(16).toString('hex');
  const params = new URLSearchParams({
    client_id: GITHUB_CLIENT_ID,
    redirect_uri: GITHUB_CALLBACK_URL,
    scope: 'user:email',
    state,
  });
  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// GET /auth/github/callback - Handle GitHub OAuth callback
router.get('/github/callback', async (req: Request, res: Response) => {
  const { code } = req.query;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Missing authorization code' });
    return;
  }

  try {
    // Exchange code for access token
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        client_id: GITHUB_CLIENT_ID,
        client_secret: GITHUB_CLIENT_SECRET,
        code,
      }),
    });
    const tokenData = await tokenRes.json() as { access_token?: string; error?: string };

    if (!tokenData.access_token) {
      res.status(400).json({ error: 'Failed to obtain access token' });
      return;
    }

    // Fetch user info from GitHub
    const userRes = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const githubUser = await userRes.json() as {
      id: number;
      email: string | null;
      name: string | null;
      login: string;
      avatar_url: string;
    };

    // If no public email, fetch from emails endpoint
    let email = githubUser.email;
    if (!email) {
      const emailsRes = await fetch('https://api.github.com/user/emails', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const emails = await emailsRes.json() as { email: string; primary: boolean }[];
      const primaryEmail = emails.find(e => e.primary);
      email = primaryEmail?.email || emails[0]?.email || `${githubUser.id}@github.local`;
    }

    // Upsert user
    const { rows } = await pool.query(
      `INSERT INTO users (email, name, avatar_url, github_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (github_id) DO UPDATE SET
         email = EXCLUDED.email,
         name = EXCLUDED.name,
         avatar_url = EXCLUDED.avatar_url,
         updated_at = NOW()
       RETURNING id, email, name`,
      [email, githubUser.name || githubUser.login, githubUser.avatar_url, String(githubUser.id)]
    );

    // Set session
    (req.session as any).userId = rows[0].id;

    res.json({ user: rows[0], message: 'Logged in successfully' });
  } catch (err) {
    console.error('OAuth error:', err);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

export default router;
