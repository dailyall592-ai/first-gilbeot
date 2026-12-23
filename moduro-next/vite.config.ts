import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'
export default defineConfig({ base: './', plugins: [react(), ...(process.env.SINGLE ? [viteSingleFile()] : [])], build: { target: ['es2019', 'safari14', 'chrome87'], cssTarget: ['safari14', 'chrome87'], chunkSizeWarningLimit: 1500 } })
