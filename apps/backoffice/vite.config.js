import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// En local, le navigateur ne parle qu'à ce serveur, qui transmet à l'API : ni CORS ni adresse IP à régler.
const proxy = {
  '/api': { target: 'http://localhost:3000', ws: true, rewrite: (path) => path.replace(/^\/api/, '') },
};

export default defineConfig(({ mode, command }) => {
  // Les mots de passe passent par cette adresse : jamais de HTTP simple dans la version finale.
  if (command === 'build' && loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL?.startsWith('http://')) {
    throw new Error('VITE_API_URL doit commencer par https://');
  }
  return {
    plugins: [react()],
    base: './',
    server: { port: 5174, strictPort: true, proxy },
    preview: { port: 4174, strictPort: true, proxy },
  };
});
