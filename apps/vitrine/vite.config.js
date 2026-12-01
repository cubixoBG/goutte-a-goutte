import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const siteUrl = loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL?.replace(/\/$/, '');
  return {
    base: './', // marche aussi dans un sous-dossier
    build: { rolldownOptions: { input: ['index.html', 'versions.html'] } },
    plugins: [
      {
        // Ces balises exigent une adresse complète : elles ne sont ajoutées qu'une fois l'adresse du site connue.
        name: 'balises-url',
        transformIndexHtml(html, { path }) {
          if (!siteUrl) return html;
          const url = siteUrl + path.replace('index.html', '');
          const meta = (property, content) => ({ tag: 'meta', attrs: { property, content } });
          return [
            { tag: 'link', attrs: { rel: 'canonical', href: url } },
            meta('og:url', url),
            meta('og:image', `${siteUrl}/og.png`),
            meta('og:image:width', '1200'),
            meta('og:image:height', '630'),
            meta('og:image:alt', 'Goutte à Goutte, le potager qui sait quand il a soif'),
          ];
        },
      },
    ],
  };
});
