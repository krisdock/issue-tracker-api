import { Request, Response, NextFunction } from 'express';
import * as crypto from 'crypto';
import pool from '../db';

// Extend Express Request to include user
declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
      };
    }
  }
}

export async function authenticate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  // Check session first
  if (req.session && (req.session as any).userId) {
    try {
      const { rows } = await pool.query(
        'SELECT id, email, name FROM users WHERE id = $1',
        [(req.session as any).userId]
      );
      if (rows.length > 0) {
        req.user = rows[0];
        next();
        return;
      }
    } catch (err) {
      // fall through to API key check
    }
  }

  // Check API key
  const apiKey = req.headers['x-api-key'] as string | undefined;
  if (apiKey) {
    try {
      const keyHash = crypto.createHash('sha256').update(apiKey).digest('hex');
      const prefix = apiKey.substring(0, 8);

      const { rows } = await pool.query(
        `SELECT ak.id as key_id, ak.user_id, u.id, u.email, u.name
         FROM api_keys ak
         JOIN users u ON u.id = ak.user_id
         WHERE ak.prefix = $1 AND ak.key_hash = $2`,
        [prefix, keyHash]
      );

      if (rows.length > 0) {
        req.user = {
          id: rows[0].user_id,
          email: rows[0].email,
          name: rows[0].name,
        };

        // Update last_used_at (don't block)
        pool.query(
          'UPDATE api_keys SET last_used_at = NOW() WHERE id = $1',
          [rows[0].key_id]
        ).catch(() => {});

        next();
        return;
      }
    } catch (err) {
      // fall through to unauthorized
    }
  }

  res.status(401).json({ error: 'Unauthorized. Provide a valid session or API key.' });
}
