import bcrypt from 'bcryptjs';
import { prisma } from './prisma';
import { env } from './env';

/**
 * Production bootstrap: creates default BusinessSettings and an initial SUPER_ADMIN
 * user ONLY if no users exist yet. Never inserts sample/demo business records.
 */
export async function ensureProductionBootstrap() {
  const settings = await prisma.businessSettings.findUnique({ where: { id: 'default' } });
  if (!settings) {
    await prisma.businessSettings.create({ data: { id: 'default' } });
  }

  const userCount = await prisma.user.count();
  if (userCount === 0) {
    const passwordHash = await bcrypt.hash('admin123', 10);
    await prisma.user.create({
      data: {
        email: 'owner@omniverselogix.com',
        passwordHash,
        fullName: 'Omniverse Owner',
        role: 'SUPER_ADMIN',
        mustChangePassword: env.nodeEnv !== 'test',
      },
    });
  }
}

