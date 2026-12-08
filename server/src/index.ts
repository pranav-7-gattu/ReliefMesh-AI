import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { initializeDatabase } from './db/init.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const port = Number(process.env.PORT ?? 4000);
const clientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

const dbContext = await initializeDatabase();
const { app, engine, sseHub } = createApp(dbContext, clientOrigin);

const server = app.listen(port, () => {
  console.log(
    `[ReliefMesh Server] Listening on http://localhost:${port} | ${dbContext.db.engine} WAL=${dbContext.walMode} FK=${dbContext.foreignKeys}`
  );
});

async function shutdown(signal: string) {
  console.log(`[ReliefMesh Server] Received ${signal}, shutting down cleanly...`);
  engine.stopAll();
  sseHub.closeAll();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await dbContext.db.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
