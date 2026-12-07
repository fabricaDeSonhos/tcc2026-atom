import path from 'node:path'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Destino do proxy de dev. No host o backend está em localhost:3000; no compose
// de dev (backend/docker/docker-compose.dev.yml) o container usa http://backend:3000.
const apiProxyTarget = process.env.CUBS_DEV_API_PROXY_TARGET?.trim() || 'http://localhost:3000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    // tanstackRouter must come before react()
    tanstackRouter({
      target: 'react',
      routesDirectory: './src/routes',
      generatedRouteTree: './src/routeTree.gen.ts',
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@components': path.resolve(import.meta.dirname, './src/components'),
      '@contexts': path.resolve(import.meta.dirname, './src/contexts'),
      '@locales': path.resolve(import.meta.dirname, './src/locales'),
      // Libs autorais: a FONTE é src/shared/<nome> (edite lá); packages/<nome>
      // é o snapshot versionável. O alias garante que o app consome a fonte,
      // não o node_modules.
      'cubs-database': path.resolve(import.meta.dirname, './src/shared/cubs-database'),
      'cubs-components': path.resolve(import.meta.dirname, './src/shared/cubs-components'),
    },
  },
  server: {
    // O dev server recusa requisições cujo Host ele não conhece (defesa contra
    // DNS rebinding). Um túnel serve o app num hostname aleatório
    // (`*.trycloudflare.com`), então ele precisa ser liberado — só o sufixo,
    // nunca `true`, que aceitaria qualquer host.
    allowedHosts: ['.trycloudflare.com'],
    proxy: {
      // Sem VITE_CUBS_API_URL, a base HTTP é /api/v1 e o Vite preserva esse
      // caminho ao encaminhá-lo para o backend Express.
      '/api/v1': {
        target: apiProxyTarget,
        changeOrigin: true,
      },
      // WebSocket do socket.io: MESMO backend da API, com upgrade de
      // protocolo (ws) — não é um servidor separado.
      '/socket.io': {
        target: apiProxyTarget,
        changeOrigin: true,
        ws: true,
      },
    },
  },
})
