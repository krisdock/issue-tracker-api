import { Router, Response, NextFunction } from 'express';
import pool from '../db/pool';
import { AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../middleware/errorHandler';
import { validateBody, validateUUID } from '../middleware/validate';
import { fireWebhook } from '../webhooks';

const router = Router();

// GET /api/issues - List issues with filters
router.get('/', async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const { project, assignee, state, team } = req.query;

    let query = 'SELECT i.* FROM issues i';
    const params: (string | undefined)[] = [];
    const conditions: string[] = [];
    let paramIndex = 1;

    // Team filter: all issues assigned to team members
    if (team && typeof team === 'string') {
      query += ' INNER JOIN team_memberships tm ON i.assignee_id = tm.user_id';
      conditions.push(`tm.team_id = $${paramIndex++}`);
      params.push(team);
    }

    if (project && typeof project === 'string') {
      conditions.push(`i.project_id = $${paramIndex++}`);
      params.push(project);
    }

    if (assignee && typeof assignee === 'string') {
      conditions.push(`i.assignee_id = $${paramIndex++}`);
      params.push(assignee);
    }

    if (state && typeof state === 'string') {
      conditions.push(`i.state = $${paramIndex++}`);
      params.push(state);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY i.created_at DESC';

    const result = await pool.query(query, params);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// POST /api/issues - Create an issue
router.post(
  '/',
  validateBody([
    { field: 'title', required: true, type: 'string', maxLength: 500 },
    { field: 'description', type: 'string' },
    { field: 'state', type: 'string', enum: ['backlog', 'todo', 'in_progress', 'done', 'cancelled'] },
    { field: 'priority', type: 'string', enum: ['none', 'urgent', 'high', 'medium', 'low'] },
    { field: 'assignee_id', type: 'string' },
    { field: 'project_id', required: true, type: 'string' },
  ]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      const { title, description, state, priority, assignee_id, project_id } = req.body;

      // Verify project exists
      const projectCheck = await pool.query('SELECT id FROM projects WHERE id = $1', [project_id]);
      if (projectCheck.rows.length === 0) {
        throw new AppError('Project not found', 404);
      }

      const result = await pool.query(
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

      // Fire webhook async
      fireWebhook(project_id, 'issue.created', { issue });

      res.status(201).json(issue);
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/issues/:id
router.get('/:id', validateUUID('id'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('SELECT * FROM issues WHERE id = $1', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Issue not found', 404);
    }
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /api/issues/:id - Update an issue
router.patch(
  '/:id',
  validateUUID('id'),
  validateBody([
    { field: 'title', type: 'string', maxLength: 500 },
    { field: 'description', type: 'string' },
    { field: 'state', type: 'string', enum: ['backlog', 'todo', 'in_progress', 'done', 'cancelled'] },
    { field: 'priority', type: 'string', enum: ['none', 'urgent', 'high', 'medium', 'low'] },
    { field: 'assignee_id', type: 'string' },
  ]),
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      // Get current issue
      const current = await pool.query('SELECT * FROM issues WHERE id = $1', [req.params.id]);
      if (current.rows.length === 0) {
        throw new AppError('Issue not found', 404);
      }

      const oldIssue = current.rows[0];
      const updates: string[] = [];
      const values: unknown[] = [];
      let paramIndex = 1;

      const fields = ['title', 'description', 'state', 'priority', 'assignee_id'];
      for (const field of fields) {
        if (req.body[field] !== undefined) {
          updates.push(`${field} = $${paramIndex++}`);
          values.push(req.body[field]);
        }
      }

      if (updates.length === 0) {
        throw new AppError('No fields to update', 400);
      }

      updates.push(`updated_at = NOW()`);
      values.push(req.params.id);

      const result = await pool.query(
        `UPDATE issues SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
        values
      );

      const issue = result.rows[0];

      // Fire appropriate webhooks
      fireWebhook(issue.project_id, 'issue.updated', { issue, previous: oldIssue });

      if (req.body.state && req.body.state !== oldIssue.state) {
        fireWebhook(issue.project_id, 'issue.state_changed', {
          issue,
          previous_state: oldIssue.state,
          new_state: req.body.state,
        });
      }

      if (req.body.assignee_id !== undefined && req.body.assignee_id !== oldIssue.assignee_id) {
        fireWebhook(issue.project_id, 'issue.assigned', {
          issue,
          previous_assignee_id: oldIssue.assignee_id,
          new_assignee_id: req.body.assignee_id,
        });
      }

      res.json(issue);
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/issues/:id
router.delete('/:id', validateUUID('id'), async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
  try {
    const result = await pool.query('DELETE FROM issues WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) {
      throw new AppError('Issue not found', 404);
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export { router as issuesRouter };
