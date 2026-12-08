import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { HealthResponse } from '@reliefmesh/shared';
import type { DatabaseContext } from './db/init.js';
import { createApiRouter, HttpError } from './routes/apiRouter.js';
import { SseHub } from './services/sseHub.js';
import { SimulationEngine } from './simulation/engine.js';

export interface AppInstance {
  app: express.Express;
  engine: SimulationEngine;
  sseHub: SseHub;
}

export function createApp(
  dbContext: DatabaseContext,
  clientOrigin: string,
  options: { baseTickMs?: number } = {}
): AppInstance {
  const app = express();
  const sseHub = new SseHub();
  const engine = new SimulationEngine(dbContext.db, sseHub, options.baseTickMs ?? 2000);

  app.use(cors({ origin: clientOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', async (_req: Request, res: Response, next: NextFunction) => {
    try {
    const simRow = await dbContext.db
      .prepare('SELECT COUNT(*) AS count FROM simulations')
      .get() as { count: number };

    const payload: HealthResponse = {
      status: 'ok',
      service: 'reliefmesh-server',
      runtime: `Node ${process.version} (${process.platform}/${process.arch})`,
      database: {
        engine: dbContext.db.engine === 'sqlite' ? 'node:sqlite' : 'postgres',
        walMode: dbContext.walMode,
        foreignKeys: dbContext.foreignKeys,
        migrationsApplied: dbContext.migrationsApplied,
        simulationCount: Number(simRow.count),
      },
      simulationLabel: 'SIMULATED_ENVIRONMENT',
      timestamp: new Date().toISOString(),
    };

    res.json(payload);
    } catch (error) {
      next(error);
    }
  });

  app.use('/api', createApiRouter(dbContext.db, engine, sseHub));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Requested endpoint does not exist.',
      },
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
      return;
    }

    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'Malformed JSON request body.',
        },
      });
      return;
    }

    console.error('[server-error]', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error.',
      },
    });
  });

  return { app, engine, sseHub };
}
