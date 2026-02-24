import { Router, Request, Response } from 'express';
import pool from '../db/pool';
import { requireUUID } from '../utils/validate';

const router = Router();

// DELETE /api/webhooks/:id
router.delete('/:id', async (req: Request, res: Response) => {
  const id = requireUUID(req.params.id, 'id');
  
  const result = await pool.query(
    'DELETE FROM webhooks WHERE id = $1 RETURNING id',
    [id]
  );

  if (result.rowCount === 0) {
    res.status(404).json({ error: 'Webhook not found' });
    return;
  }

  res.json({ message: 'Webhook deleted' });
});

export default router;
