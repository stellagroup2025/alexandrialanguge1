import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'

/**
 * Pruebas de extremo a extremo contra el servidor de desarrollo del panel
 * (puerto 3100, carpeta .next-panel) y el Supabase local con los datos de
 * supabase/seed.sql. Usa el Chrome instalado en el sistema (channel 'chrome')
 * para no descargar navegadores.
 *
 * Antes de ejecutarlas: `supabase start` y `supabase db reset` (deja los datos
 * ficticios del seed en su estado inicial; las pruebas finalizan una clase).
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:3100'

export default defineConfig({
  testDir: 'tests/e2e',
  // Fuera del proyecto: Tailwind vigila la carpeta raíz y escribir trazas aquí
  // provoca recompilaciones continuas del servidor de desarrollo.
  outputDir: join(tmpdir(), 'alexandria-panel-e2e'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL,
    channel: 'chrome',
    locale: 'es-ES',
    timezoneId: 'Europe/Madrid',
    trace: 'retain-on-failure',
    // Las pruebas inician sesión ellas mismas: sin la entrada automática local.
    storageState: {
      cookies: [
        { name: 'sin_autologin', value: '1', domain: new URL(baseURL).hostname, path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' },
      ],
      origins: [],
    },
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'], channel: 'chrome' }, testIgnore: /movil\.spec/ },
    { name: 'movil', use: { ...devices['Pixel 7'], channel: 'chrome' }, testMatch: /movil\.spec/ },
  ],
  webServer: {
    command: 'npx next dev -p 3100',
    env: { NEXT_DIST_DIR: '.next-panel' },
    url: `${baseURL}/admin/login`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
})
