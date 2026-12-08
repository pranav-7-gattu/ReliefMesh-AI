import type { Response } from 'express';
import type { StreamEventType } from '@reliefmesh/shared';

interface SseClient {
  id: string;
  simulationId: string | null;
  res: Response;
  heartbeat: NodeJS.Timeout;
}

/**
 * Manages Server-Sent Events (SSE) subscriptions, heartbeats, and clean teardown.
 */
export class SseHub {
  private clients = new Map<string, SseClient>();
  private seq = 0;

  subscribe(res: Response, simulationId: string | null): () => void {
    const id = `sse-${++this.seq}`;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15000);

    this.clients.set(id, { id, simulationId, res, heartbeat });

    this.sendToClient(res, 'connected', {
      clientId: id,
      simulationId,
      isSimulated: true,
      timestamp: new Date().toISOString(),
    });

    return () => {
      const existing = this.clients.get(id);
      if (existing) {
        clearInterval(existing.heartbeat);
        this.clients.delete(id);
      }
      if (!res.writableEnded) {
        res.end();
      }
    };
  }

  broadcast(simulationId: string, eventType: StreamEventType, data: Record<string, unknown>): void {
    const payload = {
      ...data,
      simulationId,
      isSimulated: true,
      timestamp: new Date().toISOString(),
    };

    for (const [id, client] of this.clients.entries()) {
      if (client.res.writableEnded) {
        clearInterval(client.heartbeat);
        this.clients.delete(id);
        continue;
      }
      if (client.simulationId === null || client.simulationId === simulationId) {
        this.sendToClient(client.res, eventType, payload);
      }
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }

  closeAll(): void {
    for (const [id, client] of this.clients.entries()) {
      clearInterval(client.heartbeat);
      if (!client.res.writableEnded) {
        client.res.end();
      }
      this.clients.delete(id);
    }
  }

  private sendToClient(res: Response, eventType: StreamEventType, payload: Record<string, unknown>): void {
    res.write(`event: ${eventType}\n`);
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
}
