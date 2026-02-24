import { Router, Response, NextFunction } from 'express';
import { randomBytes, createHash } from 'crypto';
import pool from '../db/pool';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateBody, validateUUID } from '../middleware/validate';

const router = Router();

function generateApiKey(): string {
  return 'tk_' + randomBytes(32).toString('hex');
}

function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

// POST /api/keys - Create API key (returns full key once)
router.post(
  '/',
  validateBody([{ field: 'name', required: true, type: 'string', maxLength: 255 }]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { name } = req.body;
      const rawKey = generateApiKey();
      const keyHash = hashApiKey(rawKey);
      const prefix = rawKey.substring(0, 8);

      const result = await pool.query(
        `INSERT INTO api_keys (name, key_hash, prefix, user_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, prefix, created_at`,
        [name, keyHash, prefix, req.userId]
      );

      // Return the full key only this one time
      res.status(201).json({
        ...result.rows[0],
        key: rawKey,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/keys - List API keys (prefix only)
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query(
      'SELECT id, name, prefix, last_used_at, created_at FROM api_keys WHERE user_id = $1 ORDER BY created_at DESC',
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/keys/:id
router.delete('/:id', validateUUID('id'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query(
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

export { router as apiKeysRouter };
