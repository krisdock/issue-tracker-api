import { Router, Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { query } from '../utils/db';
import { authenticate } from '../middleware/auth';
import { validateBody, validateUUID } from '../middleware/validate';
import { AppError } from '../middleware/errors';

const router = Router();

const VALID_EVENTS = ['issue.created', 'issue.updated', 'issue.state_changed', 'issue.assigned'];

// POST /api/projects/:projectId/webhooks - Create webhook
router.post(
  '/projects/:projectId/webhooks',
  authenticate,
  validateUUID('projectId'),
  validateBody({
    url: { type: 'string', required: true, maxLength: 2000 },
    events: { type: 'array', required: true },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { projectId } = req.params;
      const { url, events } = req.body;

      // Verify project exists
      const projectCheck = await query('SELECT id FROM projects WHERE id = $1', [projectId]);
      if (projectCheck.rows.length === 0) {
        throw new AppError('Project not found', 404);
      }

      // Validate events
      for (const event of events) {
        if (!VALID_EVENTS.includes(event)) {
          throw new AppError(`Invalid event type: ${event}. Valid types: ${VALID_EVENTS.join(', ')}`, 400);
        }
      }

      // Generate a secret for signing
      const secret = crypto.randomBytes(32).toString('hex');

      const result = await query(
        `INSERT INTO webhooks (url, secret, events, project_id, active)
         VALUES ($1, $2, $3, $4, true)
         RETURNING id, url, events, project_id, active, created_at`,
        [url, secret, events, projectId]
      );

      res.status(201).json({
        data: {
          ...result.rows[0],
          secret, // Return secret only on creation
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/projects/:projectId/webhooks - List webhooks
router.get(
  '/projects/:projectId/webhooks',
  authenticate,
  validateUUID('projectId'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await query(
        `SELECT id, url, events, project_id, active, created_at
         FROM webhooks
         WHERE project_id = $1
         ORDER BY created_at DESC`,
        [req.params.projectId]
      );
      res.json({ data: result.rows });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/webhooks/:id - Delete webhook
router.delete(
  '/webhooks/:id',
  authenticate,
  validateUUID('id'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await query(
        'DELETE FROM webhooks WHERE id = $1 RETURNING id',
        [req.params.id]
      );
      if (result.rows.length === 0) {
        throw new AppError('Webhook not found', 404);
      }
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  }
);

export default router;
