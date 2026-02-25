import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../utils/db';

const router = Router();

// GitHub OAuth: redirect to GitHub
router.get('/github', (_req: Request, res: Response) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const callbackUrl = process.env.GITHUB_CALLBACK_URL;
  const url = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(callbackUrl || '')}&scope=user:email`;
  res.redirect(url);
});

// GitHub OAuth: callback
router.get('/github/callback', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { code } = req.query;
    if (!code || typeof code !== 'string') {
      res.status(400).json({ error: 'Missing authorization code' });
      return;
    }

    // Exchange code for access token
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
      }),
    });

    const tokenData = await tokenResponse.json() as { access_token?: string; error?: string };
    if (!tokenData.access_token) {
      res.status(400).json({ error: 'Failed to get access token' });
      return;
    }

    // Get user info from GitHub
    const userResponse = await fetch('https://api.github.com/user', {
      headers: {
        'Authorization': `Bearer ${tokenData.access_token}`,
        'Accept': 'application/json',
      },
    });

    const userData = await userResponse.json() as {
      id: number;
      email: string | null;
      name: string | null;
      login: string;
      avatar_url: string;
    };

    // If no public email, fetch from emails API
    let email = userData.email;
    if (!email) {
      const emailsResponse = await fetch('https://api.github.com/user/emails', {
        headers: {
          'Authorization': `Bearer ${tokenData.access_token}`,
          'Accept': 'application/json',
        },
      });
      const emails = await emailsResponse.json() as Array<{ email: string; primary: boolean }>;
      const primary = emails.find(e => e.primary);
      email = primary ? primary.email : emails[0]?.email || `${userData.id}@github.user`;
    }

    const name = userData.name || userData.login;
    const githubId = String(userData.id);

    // Upsert user
    const result = await query(
      `INSERT INTO users (email, name, avatar_url, github_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (github_id) DO UPDATE SET
         email = EXCLUDED.email,
         name = EXCLUDED.name,
         avatar_url = EXCLUDED.avatar_url,
         updated_at = NOW()
       RETURNING id`,
      [email, name, userData.avatar_url, githubId]
    );

    // Set session
    (req.session as any).userId = result.rows[0].id;
    res.json({ message: 'Authenticated successfully', userId: result.rows[0].id });
  } catch (err) {
    next(err);
  }
});

// Logout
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
