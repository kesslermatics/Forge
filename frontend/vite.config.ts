import { defineConfig, loadEnv } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/** Same default as in src/api/api.ts. */
const DEFAULT_API = 'https://forge.kesslermatics.com/api'

/** Gives the small script in index.html the address of the API, so it can ask for Home before the app has loaded. */
const earlyHome = (api: string): Plugin => ({
  name: 'forge-early-home',
  transformIndexHtml: (html) => html.replaceAll('__FORGE_API__', api),
})

/** The two typefaces of nearly every page are asked for with the page itself: names never show in a stand-in and wrap differently for a moment. */
const FONTS = /(big-shoulders-display-latin-wght-normal|inter-latin-opsz-normal).*\.woff2$/
const earlyFonts = (): Plugin => ({
  name: 'forge-early-fonts',
  transformIndexHtml: {
    order: 'post',
    handler: (_html, { bundle }) => Object.keys(bundle ?? {}).filter((file) => FONTS.test(file))
      .map((file) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', href: `/${file}`, crossorigin: '' }, injectTo: 'head-prepend' as const })),
  },
})

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), earlyHome(loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL || DEFAULT_API), earlyFonts()],
}))
