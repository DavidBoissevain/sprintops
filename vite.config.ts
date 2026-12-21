import { readdirSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const contentSecurityPolicy = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  // vssps serves people's photos (Graph avatars API).
  'connect-src https://dev.azure.com https://analytics.dev.azure.com https://vssps.dev.azure.com',
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

// Build only, because Vite's dev server needs inline scripts and a websocket.
function strictContentSecurityPolicy(): Plugin {
  return {
    name: 'strict-content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy },
        injectTo: 'head-prepend',
      },
    ],
  }
}

// The Marketplace refuses a package with SVG files in it, and inside Azure DevOps
// the page has no tab of its own to show a favicon (D84).
function extensionWithoutSvg(): Plugin {
  let outDir = ''
  return {
    name: 'extension-without-svg',
    apply: (_config, env) => env.command === 'build' && env.mode === 'extension',
    configResolved: (config) => {
      outDir = resolve(config.root, config.build.outDir)
    },
    transformIndexHtml: (html) => html.replace(/\s*<link rel="icon"[^>]*>/, ''),
    writeBundle: () => {
      for (const file of readdirSync(outDir)) {
        if (file.endsWith('.svg')) rmSync(resolve(outDir, file))
      }
    },
  }
}

// https://vite.dev/config/
// `--mode extension` builds the Azure DevOps extension (D84): Azure DevOps serves
// it from a folder of its own, so every path is relative.
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), strictContentSecurityPolicy(), extensionWithoutSvg()],
  base: mode === 'extension' ? './' : '/',
  build: { outDir: mode === 'extension' ? 'dist-extension' : 'dist' },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
}))
