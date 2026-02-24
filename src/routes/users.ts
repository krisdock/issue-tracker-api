import { Router, Request, Response } from 'express';
import pool from '../db/pool';

const router = Router();

// GET /api/users/me
router.get('/me', async (req: Request, res: Response) => {
  const result = await pool.query(
    'SELECT id, email, name, avatar_url, github_id, created_at, updated_at FROM users WHERE id = $1',
    [req.userId]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json(result.rows[0]);
});

// GET /api/users/:id
router.get('/:id', async (req: Request, res: Response) => {
  const result = await pool.query(
    'SELECT id, email, name, avatar_url, github_id, created_at, updated_at FROM users WHERE id = $1',
    [req.params.id]
  );

  if (result.rows.length === 0) {
    res.status(404).json({ error: 'User not found' });
    return;
  }

  res.json(result.rows[0]);
});

export default router;
