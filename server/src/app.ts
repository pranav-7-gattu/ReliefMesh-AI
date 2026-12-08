import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import type { HealthResponse } from '@reliefmesh/shared';
import type { DatabaseContext } from './db/init.js';

export function createApp(dbContext: DatabaseContext, clientOrigin: string) {
  const app = express();

  app.use(cors({ origin: clientOrigin }));
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const simRow = dbContext.db
      .prepare('SELECT COUNT(*) AS count FROM simulations')
      .get() as { count: number };

    const payload: HealthResponse = {
      status: 'ok',
      service: 'reliefmesh-server',
      runtime: `Node ${process.version} (${process.platform}/${process.arch})`,
      database: {
        engine: 'node:sqlite',
        walMode: dbContext.walMode,
        foreignKeys: dbContext.foreignKeys,
        migrationsApplied: dbContext.migrationsApplied,
        simulationCount: Number(simRow.count),
      },
      simulationLabel: 'SIMULATED_ENVIRONMENT',
      timestamp: new Date().toISOString(),
    };

    res.json(payload);
  });

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'Requested endpoint does not exist.',
      },
    });
  });

  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[server-error]', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error.',
      },
    });
  });

  return app;
}
