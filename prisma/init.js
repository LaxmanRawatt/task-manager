import 'dotenv/config';
import { ensureDatabase, prisma } from '../server/database.js';

await ensureDatabase();
await prisma.$disconnect();
console.log('Database is ready.');
