import { defineConfig } from "prisma/config";
export default defineConfig({
  schema: "infrastructure/schema.prisma",
  migrations: { path: "infrastructure/migrations" },
  datasource: { url: process.env.DATABASE_URL }
});
