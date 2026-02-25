import { Router, Request, Response, NextFunction } from 'express';
import { query } from '../utils/db';
import { authenticate } from '../middleware/auth';
import { validateBody, validateUUID } from '../middleware/validate';
import { AppError } from '../middleware/errors';
import { fireWebhooks } from '../utils/webhooks';

const router = Router();

const VALID_STATES = ['backlog', 'todo', 'in_progress', 'done', 'cancelled'];
const VALID_PRIORITIES = ['none', 'urgent', 'high', 'medium', 'low'];

// GET /api/issues - List issues with filters
router.get('/', authenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { project, assignee, state, team } = req.query;
    const conditions: string[] = [];
    const params: unknown[] = [];
    let paramIdx = 1;

    let baseQuery = `
      SELECT i.id, i.title, i.description, i.state, i.priority,
             i.assignee_id, i.project_id, i.creator_id,
             i.created_at, i.updated_at
      FROM issues i
    `;

    if (team) {
      baseQuery += ` JOIN team_memberships tm ON i.assignee_id = tm.user_id `;
      conditions.push(`tm.team_id = $${paramIdx++}`);
      params.push(team);
    }

    if (project) {
      conditions.push(`i.project_id = $${paramIdx++}`);
      params.push(project);
    }
    if (assignee) {
      conditions.push(`i.assignee_id = $${paramIdx++}`);
      params.push(assignee);
    }
    if (state) {
      if (!VALID_STATES.includes(state as string)) {
        res.status(400).json({ error: `Invalid state. Must be one of: ${VALID_STATES.join(', ')}` });
        return;
      }
      conditions.push(`i.state = $${paramIdx++}`);
      params.push(state);
    }

    if (conditions.length > 0) {
      baseQuery += ` WHERE ${conditions.join(' AND ')}`;
    }

    baseQuery += ` ORDER BY i.created_at DESC`;

    const result = await query(baseQuery, params);
    res.json({ data: result.rows });
  } catch (err) {
    next(err);
  }
});

// POST /api/issues - Create issue
router.post(
  '/',
  authenticate,
  validateBody({
    title: { type: 'string', required: true, maxLength: 500 },
    description: { type: 'string', maxLength: 10000 },
    state: { type: 'string', enum: VALID_STATES },
    priority: { type: 'string', enum: VALID_PRIORITIES },
    assignee_id: { type: 'string' },
    project_id: { type: 'string', required: true },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { title, description, state, priority, assignee_id, project_id } = req.body;

      // Verify project exists
      const projectCheck = await query('SELECT id FROM projects WHERE id = $1', [project_id]);
      if (projectCheck.rows.length === 0) {
        throw new AppError('Project not found', 404);
      }

      const result = await query(
        `INSERT INTO issues (title, description, state, priority, assignee_id, project_id, creator_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING *`,
        [
          title,
          description || null,
          state || 'backlog',
          priority || 'none',
          assignee_id || null,
          project_id,
          req.userId,
        ]
      );

      const issue = result.rows[0];

      // Fire webhooks
      fireWebhooks(project_id, 'issue.created', { issue });
      if (assignee_id) {
        fireWebhooks(project_id, 'issue.assigned', { issue, assignee_id });
      }

      res.status(201).json({ data: issue });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/issues/:id - Get single issue
router.get('/:id', authenticate, validateUUID('id'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query('SELECT * FROM issues WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Issue not found', 404);
    }
    res.json({ data: result.rows[0] });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/issues/:id - Update issue
router.patch(
  '/:id',
  authenticate,
  validateUUID('id'),
  validateBody({
    title: { type: 'string', maxLength: 500 },
    description: { type: 'string', maxLength: 10000 },
    state: { type: 'string', enum: VALID_STATES },
    priority: { type: 'string', enum: VALID_PRIORITIES },
    assignee_id: { type: 'string' },
  }),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      // Get current issue first
      const current = await query('SELECT * FROM issues WHERE id = $1', [req.params.id]);
      if (current.rows.length === 0) {
        throw new AppError('Issue not found', 404);
      }
      const oldIssue = current.rows[0];

      const fields: string[] = [];
      const values: unknown[] = [];
      let idx = 1;

      const allowedFields = ['title', 'description', 'state', 'priority', 'assignee_id'];
      for (const field of allowedFields) {
        if (req.body[field] !== undefined) {
          fields.push(`${field} = $${idx++}`);
          values.push(req.body[field]);
        }
      }

      if (fields.length === 0) {
        res.status(400).json({ error: 'No fields to update' });
        return;
      }

      fields.push(`updated_at = NOW()`);
      values.push(req.params.id);

      const result = await query(
        `UPDATE issues SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
        values
      );

      const issue = result.rows[0];

      // Fire webhooks
      fireWebhooks(oldIssue.project_id, 'issue.updated', { issue, changes: req.body });
      if (req.body.state && req.body.state !== oldIssue.state) {
        fireWebhooks(oldIssue.project_id, 'issue.state_changed', {
          issue,
          old_state: oldIssue.state,
          new_state: req.body.state,
        });
      }
      if (req.body.assignee_id && req.body.assignee_id !== oldIssue.assignee_id) {
        fireWebhooks(oldIssue.project_id, 'issue.assigned', {
          issue,
          assignee_id: req.body.assignee_id,
        });
      }

      res.json({ data: issue });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/issues/:id - Delete issue
router.delete('/:id', authenticate, validateUUID('id'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await query('DELETE FROM issues WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Issue not found', 404);
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
