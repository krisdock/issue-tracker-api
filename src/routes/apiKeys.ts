import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { createHash, randomBytes } from 'crypto';
import { requireString } from '../utils/validate';

const router = Router();

// POST /api/keys - Create new API key (returns full key once)
router.post('/', async (req: Request, res: Response) => {
  const name = requireString(req.body.name, 'name', 255);
  
  // Generate a random API key
  const rawKey = `tk_${randomBytes(32).toString('hex')}`;
  const prefix = rawKey.substring(0, 8);
  const keyHash = createHash('sha256').update(rawKey).digest('hex');

  const result = await pool.query(
    `INSERT INTO api_keys (name, key_hash, prefix, user_id)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, prefix, created_at`,
    [name, keyHash, prefix, req.userId]
  );

  // Return the full key only this once
  res.status(201).json({
    ...result.rows[0],
    key: rawKey,
  });
});

// GET /api/keys - List API keys (prefix only)
router.get('/', async (req: Request, res: Response) => {
  const result = await pool.query(
    `SELECT id, name, prefix, last_used_at, created_at 
     FROM api_keys 
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [req.userId]
  );
  res.json(result.rows);
});

// DELETE /api/keys/:id
router.delete('/:id', async (req: Request, res: Response) => {
  const result = await pool.query(
    'DELETE FROM api_keys WHERE id = $1 AND user_id = $2 RETURNING id',
    [req.params.id, req.userId]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'API key not found' });
    return;
  }

  res.json({ message: 'API key deleted' });
});

export default router;
