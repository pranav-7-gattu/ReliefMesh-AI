import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { initializeDatabase } from './db/init.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const port = Number(process.env.PORT ?? 4000);
const clientOrigin = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';

const dbContext = initializeDatabase();
const { app, engine, sseHub } = createApp(dbContext, clientOrigin);

const server = app.listen(port, () => {
  console.log(
    `[ReliefMesh Server] Listening on http://localhost:${port} | node:sqlite WAL=${dbContext.walMode} FK=${dbContext.foreignKeys}`
  );
});

function shutdown(signal: string) {
  console.log(`[ReliefMesh Server] Received ${signal}, shutting down cleanly...`);
  engine.stopAll();
  sseHub.closeAll();
  server.close(() => {
    dbContext.db.close();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
