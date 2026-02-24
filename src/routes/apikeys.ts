import { Router, Request, Response } from 'express';
import * as crypto from 'crypto';
import pool from '../db';
import { authenticate } from '../middleware/auth';
import { validateRequired, validateUUID } from '../lib/validation';

const router = Router();

// POST /api/keys - Create API key (returns full key once)
router.post('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { name } = req.body;

    const reqErr = validateRequired(req.body, ['name']);
    if (reqErr) { res.status(400).json({ error: reqErr }); return; }

    const rawKey = `tk_${crypto.randomBytes(32).toString('hex')}`;
    const prefix = rawKey.substring(0, 8);
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

    const { rows } = await pool.query(
      `INSERT INTO api_keys (name, key_hash, prefix, user_id)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, prefix, created_at`,
      [name, keyHash, prefix, req.user!.id]
    );

    res.status(201).json({
      api_key: {
        ...rows[0],
        key: rawKey,
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create API key' });
  }
});

// GET /api/keys - List API keys (prefix only)
router.get('/', authenticate, async (req: Request, res: Response) => {
  try {
    const { rows } = await pool.query(
      `SELECT id, name, prefix, last_used_at, created_at
       FROM api_keys
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.user!.id]
    );

    res.json({ api_keys: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch API keys' });
  }
});

// DELETE /api/keys/:id - Delete API key
router.delete('/:id', authenticate, async (req: Request, res: Response) => {
  try {
    const err = validateUUID(req.params.id, 'id');
    if (err) { res.status(400).json({ error: err }); return; }

    const { rowCount } = await pool.query(
      'DELETE FROM api_keys WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user!.id]
    );

    if (rowCount === 0) { res.status(404).json({ error: 'API key not found' }); return; }
    res.status(204).send();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete API key' });
  }
});

export default router;
