import { defineConfig } from 'vitest/config';

// Chaque fichier de test a sa propre base SQLite en mémoire.
export default defineConfig({ test: { env: { DATABASE_PATH: ':memory:' } } });
