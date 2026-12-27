import type { Response } from 'express';
import type { OrderRecord } from './types.ts';

interface ClientListener {
  id: string;
  userId: string;
  orderId?: string;
  res: Response;
}

class EventBroker {
  private listeners = new Map<string, ClientListener>();
  private counter = 0;

  subscribe(userId: string, res: Response, orderId?: string): () => void {
    const id = `sse_${++this.counter}`;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const listener: ClientListener = { id, userId, orderId, res };
    this.listeners.set(id, listener);

    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, id })}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        cleanup();
      }
    }, 20000);

    const cleanup = () => {
      clearInterval(keepAlive);
      this.listeners.delete(id);
    };

    res.on('close', cleanup);
    return cleanup;
  }

  emitOrderUpdate(order: OrderRecord): void {
    const payload = JSON.stringify({
      type: 'order_update',
      order,
      timestamp: new Date().toISOString(),
    });
    for (const listener of this.listeners.values()) {
      if (listener.userId !== order.user_id) continue;
      if (listener.orderId && listener.orderId !== order.id) continue;
      try {
        listener.res.write(`event: order_update\ndata: ${payload}\n\n`);
      } catch {
        this.listeners.delete(listener.id);
      }
    }
  }
}

export const eventBroker = new EventBroker();
