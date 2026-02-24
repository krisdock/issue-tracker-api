import { createHmac } from 'crypto';
import pool from './db/pool';

interface WebhookPayload {
  [key: string]: unknown;
}

interface WebhookRow {
  id: string;
  url: string;
  secret: string;
  events: string[];
  active: boolean;
}

export function fireWebhook(projectId: string, event: string, payload: WebhookPayload): void {
  // Fire and forget — don't block the request
  setImmediate(async () => {
    try {
      const result = await pool.query(
        'SELECT * FROM webhooks WHERE project_id = $1 AND active = true',
        [projectId]
      );

      const webhooks: WebhookRow[] = result.rows;

      for (const webhook of webhooks) {
        if (!webhook.events.includes(event)) continue;

        const body = JSON.stringify({
          event,
          payload,
          timestamp: new Date().toISOString(),
        });

        const signature = createHmac('sha256', webhook.secret)
          .update(body)
          .digest('hex');

        try {
          await fetch(webhook.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Signature': signature,
            },
            body,
            signal: AbortSignal.timeout(10000), // 10s timeout
          });
        } catch (err) {
          console.error(`Webhook delivery failed for ${webhook.id}:`, err);
        }
      }
    } catch (err) {
      console.error('Failed to fire webhooks:', err);
    }
  });
}
