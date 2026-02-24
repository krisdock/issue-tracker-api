import { Router, Response, NextFunction } from 'express';
import { randomBytes } from 'crypto';
import pool from '../db/pool';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateBody, validateUUID } from '../middleware/validate';

const VALID_EVENTS = ['issue.created', 'issue.updated', 'issue.state_changed', 'issue.assigned'];

const router = Router();

// POST /api/projects/:projectId/webhooks
router.post(
  '/:projectId/webhooks',
  validateUUID('projectId'),
  validateBody([
    { field: 'url', required: true, type: 'string' },
    { field: 'events', required: true, type: 'array' },
  ]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { projectId } = req.params;
      const { url, events } = req.body;

      // Verify project exists
      const projectCheck = await pool.query('SELECT id FROM projects WHERE id = $1', [projectId]);
      if (projectCheck.rows.length === 0) {
        throw new AppError('Project not found', 404);
      }

      // Validate events
      for (const event of events) {
        if (!VALID_EVENTS.includes(event)) {
          throw new AppError(`Invalid event type: ${event}. Valid types: ${VALID_EVENTS.join(', ')}`, 400);
        }
      }

      const secret = randomBytes(32).toString('hex');

      const result = await pool.query(
        `INSERT INTO webhooks (url, secret, events, project_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, url, events, project_id, active, created_at`,
        [url, secret, events, projectId]
      );

      // Return secret only on creation
      res.status(201).json({
        ...result.rows[0],
        secret,
      });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/projects/:projectId/webhooks
router.get(
  '/:projectId/webhooks',
  validateUUID('projectId'),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const result = await pool.query(
        'SELECT id, url, events, project_id, active, created_at FROM webhooks WHERE project_id = $1 ORDER BY created_at DESC',
        [req.params.projectId]
      );
      res.json(result.rows);
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/webhooks/:id
router.delete('/:id', validateUUID('id'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('DELETE FROM webhooks WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Webhook not found', 404);
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export { router as webhooksRouter };
