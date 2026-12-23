import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({ base: './', plugins: [react(), ...(process.env.SINGLE ? [viteSingleFile()] : [])], build: { chunkSizeWarningLimit: 1500 } })
