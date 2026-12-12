// Generates a Postgres copy of the Prisma schema for cloud deployment.
// Local development keeps using SQLite (prisma/schema.prisma).
import { readFileSync, writeFileSync } from 'fs';

const src = readFileSync('prisma/schema.prisma', 'utf8');
const out = src.replace('provider = "sqlite"', 'provider = "postgresql"');
writeFileSync('prisma/schema.postgres.prisma', out);
console.log('Generated prisma/schema.postgres.prisma (provider = postgresql)');
