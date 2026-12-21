import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import {db} from './store';
// Tenant records use explicit transactions with session-local PostgreSQL RLS context.
export const directory=new PrismaClient({adapter:new PrismaPg(db)});
