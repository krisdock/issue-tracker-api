import { Router, Request, Response } from 'express';

const router = Router();

// GET /auth/github - Redirect to GitHub OAuth
router.get('/github', (_req: Request, res: Response) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  if (!clientId) {
    res.status(500).json({ error: 'GitHub OAuth not configured' });
    return;
  }

  const redirectUri = process.env.GITHUB_CALLBACK_URL || 'http://localhost:3000/auth/github/callback';
  const scope = 'user:email';
  const url = `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${scope}`;

  res.redirect(url);
});

// GET /auth/github/callback - Handle OAuth callback
router.get('/github/callback', async (req: Request, res: Response) => {
  const { code } = req.query;
  if (!code || typeof code !== 'string') {
    res.status(400).json({ error: 'Missing authorization code' });
    return;
  }

  try {
    // Exchange code for access token
    const tokenResponse = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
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
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/json',
      },
    });

    const githubUser = await userResponse.json() as {
      id: number;
      email: string | null;
      name: string | null;
      login: string;
      avatar_url: string;
    };

    // Get user email if not public
    let email = githubUser.email;
    if (!email) {
      const emailsResponse = await fetch('https://api.github.com/user/emails', {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: 'application/json',
        },
      });
      const emails = await emailsResponse.json() as Array<{ email: string; primary: boolean }>;
      const primaryEmail = emails.find(e => e.primary);
      email = primaryEmail?.email || emails[0]?.email || `${githubUser.id}@github.users.noreply`;
    }

    // Upsert user in database
    const pool = (await import('../db/pool')).default;
    const result = await pool.query(
      `INSERT INTO users (email, name, avatar_url, github_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (github_id) DO UPDATE SET
         email = EXCLUDED.email,
         name = EXCLUDED.name,
         avatar_url = EXCLUDED.avatar_url,
         updated_at = NOW()
       RETURNING id`,
      [email, githubUser.name || githubUser.login, githubUser.avatar_url, String(githubUser.id)]
    );

    // Set session
    req.session.userId = result.rows[0].id;
    req.session.save((err) => {
      if (err) {
        console.error('Session save error:', err);
        res.status(500).json({ error: 'Failed to create session' });
        return;
      }
      res.json({ message: 'Authenticated successfully', userId: result.rows[0].id });
    });
  } catch (err) {
    console.error('OAuth error:', err);
    res.status(500).json({ error: 'Authentication failed' });
  }
});

export { router as authRouter };
