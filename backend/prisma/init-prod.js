"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureProductionBootstrap = ensureProductionBootstrap;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const prisma_1 = require("../src/config/prisma");
/**
 * Production bootstrap: creates default BusinessSettings and an initial SUPER_ADMIN
 * user ONLY if no users exist yet. Never inserts sample/demo business records.
 */
async function ensureProductionBootstrap() {
    const settings = await prisma_1.prisma.businessSettings.findUnique({ where: { id: 'default' } });
    if (!settings) {
        await prisma_1.prisma.businessSettings.create({ data: { id: 'default' } });
    }
    const userCount = await prisma_1.prisma.user.count();
    if (userCount === 0) {
        const passwordHash = await bcryptjs_1.default.hash('admin123', 10);
        await prisma_1.prisma.user.create({
            data: {
                email: 'owner@omniverselogix.com',
                passwordHash,
                fullName: 'Omniverse Owner',
                role: 'SUPER_ADMIN',
                mustChangePassword: true,
            },
        });
        console.log('Initialized default Owner account: owner@omniverselogix.com / admin123');
    }
}
if (require.main === module) {
    ensureProductionBootstrap()
        .then(() => {
        console.log('Production bootstrap complete.');
        process.exit(0);
    })
        .catch((err) => {
        console.error(err);
        process.exit(1);
    });
}
