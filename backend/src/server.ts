import app from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { ensureProductionBootstrap } from './config/bootstrap';

async function start() {
  try {
    await prisma.$connect();
    await ensureProductionBootstrap();

    app.listen(env.port, () => {
      console.log(`Omniverse Logix API running on http://localhost:${env.port}`);
    });
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();
