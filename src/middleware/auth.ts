import { Request, Response, NextFunction } from 'express';
import { createHash } from 'crypto';
import pool from '../db/pool';

// Extend express-session types
declare module 'express-session' {
  interface SessionData {
    userId?: string;
  }
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
}

function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Check session first
  if (req.session?.userId) {
    req.userId = req.session.userId;
    return next();
  }

  // Check API key header
  const apiKey = req.headers['x-api-key'] as string | undefined;
  if (apiKey) {
    try {
      const keyHash = hashApiKey(apiKey);
      const result = await pool.query(
        'SELECT user_id FROM api_keys WHERE key_hash = $1',
        [keyHash]
      );

      if (result.rows.length > 0) {
        req.userId = result.rows[0].user_id;

        // Update last_used_at asynchronously (don't block)
        pool.query(
          'UPDATE api_keys SET last_used_at = NOW() WHERE key_hash = $1',
          [keyHash]
        ).catch(() => {});

        return next();
      }
    } catch (err) {
      // Fall through to unauthorized
    }
  }

  res.status(401).json({ error: 'Authentication required' });
}
