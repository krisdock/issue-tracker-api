import { Request, Response, NextFunction } from 'express';
import pool from '../db/pool';
import { createHash } from 'crypto';

// Extend Express Request to include userId
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Check session first
  if (req.session && req.session.userId) {
    req.userId = req.session.userId;
    return next();
  }

  // Check API key
  const apiKey = req.headers['x-api-key'] as string | undefined;
  if (apiKey) {
    const keyHash = createHash('sha256').update(apiKey).digest('hex');
    const result = await pool.query(
      'SELECT user_id FROM api_keys WHERE key_hash = $1',
      [keyHash]
    );
    if (result.rows.length > 0) {
      req.userId = result.rows[0].user_id;
      // Update last_used_at (fire and forget)
      pool.query('UPDATE api_keys SET last_used_at = NOW() WHERE key_hash = $1', [keyHash]).catch(() => {});
      return next();
    }
  }

  res.status(401).json({ error: 'Authentication required' });
}
