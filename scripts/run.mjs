// Runs a TypeScript script with Vite (already here), so no extra package is needed.
import { runnerImport } from 'vite'
await runnerImport(new URL('./picks.ts', import.meta.url).pathname, { configFile: false, logLevel: 'error' })
