import { Router, Request, Response } from 'express';
import pool from '../db';
import { authenticate } from '../middleware/auth';
import { validateUUID } from '../lib/validation';

const router = Router();

// GET /api/users/me - Get current user
router.get('/me', authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, email, name, avatar_url, github_id, created_at, updated_at FROM users WHERE id = $1',
      [req.user!.id]
    );

    if (rows.length === 0) { res.status(404).json({ error: 'User not found' }); return; }
    res.json({ user: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

// GET /api/users/:id - Get user by ID
router.get('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rows } = await pool.query(
      'SELECT id, email, name, avatar_url, created_at FROM users WHERE id = $1',
      [req.params.id]
    );

    if (rows.length === 0) { res.status(404).json({ error: 'User not found' }); return; }
    res.json({ user: rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

export default router;
