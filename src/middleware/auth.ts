import { Request, Response, NextFunction } from 'express';
import { query } from '../utils/db';
import crypto from 'crypto';

// Extend express Request to include user
declare global {
  namespace Express {
    interface Request {
      userId?: string;
    }
  }
}

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  // Check session first
  if (req.session && (req.session as any).userId) {
    req.userId = (req.session as any).userId;
    return next();
  }

  // Check API key
  const apiKey = req.headers['x-api-key'] as string | undefined;
  if (apiKey) {
    const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
    try {
      const result = await query(
        'UPDATE api_keys SET last_used_at = NOW() WHERE key_hash = $1 RETURNING user_id',
        [keyHash]
      );
      if (result.rows.length > 0) {
        req.userId = result.rows[0].user_id;
        return next();
      }
    } catch (err) {
      return next(err);
    }
  }

  res.status(401).json({ error: 'Authentication required' });
}
