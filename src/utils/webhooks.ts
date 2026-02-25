import crypto from 'crypto';
import { query } from './db';

interface WebhookPayload {
  event: string;
  data: Record<string, unknown>;
  timestamp: string;
}

export async function fireWebhooks(projectId: string, event: string, data: Record<string, unknown>): Promise<void> {
  // Fire and forget - don't await this in route handlers
  setImmediate(async () => {
    try {
      const result = await query(
        'SELECT id, url, secret, events FROM webhooks WHERE project_id = $1 AND active = true',
        [projectId]
      );

      const payload: WebhookPayload = {
        event,
        data,
        timestamp: new Date().toISOString(),
      };
      const body = JSON.stringify(payload);

      for (const webhook of result.rows) {
        if (!webhook.events.includes(event)) continue;

        const signature = crypto
          .createHmac('sha256', webhook.secret)
          .update(body)
          .digest('hex');

        try {
          await fetch(webhook.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Signature': signature,
              'X-Webhook-Event': event,
            },
            body,
            signal: AbortSignal.timeout(10000),
          });
        } catch (err) {
          console.error(`Webhook delivery failed for ${webhook.id}:`, (err as Error).message);
        }
      }
    } catch (err) {
      console.error('Failed to fire webhooks:', (err as Error).message);
    }
  });
}
