import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { query } from '../utils/db';
import { authenticate } from '../middleware/auth';
import { validateBody, validateUUID } from '../middleware/validate';
import { AppError } from '../middleware/errors';

const router = Router();

// POST /api/keys - Create a new API key
router.post(
  '/',
  authenticate,
  validateBody({
    name: { type: 'string', required: true, maxLength: 200 },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name } = req.body;

      // Generate a random API key
      const rawKey = `tracker_${crypto.randomBytes(32).toString('hex')}`;
      const prefix = rawKey.substring(0, 8);
      const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');

      const result = await query(
        `INSERT INTO api_keys (name, key_hash, prefix, user_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, prefix, created_at`,
        [name, keyHash, prefix, req.userId]
      );

      // Return the full key only once
      res.status(201).json({
        data: {
          ...result.rows[0],
          key: rawKey,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/keys - List API keys (prefix only)
router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      `SELECT id, name, prefix, last_used_at, created_at
       FROM api_keys
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [req.userId]
    );
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/keys/:id - Delete an API key
router.delete('/:id', authenticate, validateUUID('id'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query(
      'DELETE FROM api_keys WHERE id = $1 AND user_id = $2 RETURNING id',
      [req.params.id, req.userId]
    );
    if (result.rows.length === 0) {
      throw new AppError('API key not found', 404);
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
