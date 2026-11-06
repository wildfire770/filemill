import { defineConfig } from '@playwright/test';
import os from 'node:os';
import path from 'node:path';

const PORT = 8766;
// A second server with trial sign-in (FM-073) and company branding (FM-094) for signin.spec.ts. Its job history goes to a fresh temp folder.
export const TRIAL_PORT = 8767;
export const BRAND_PORT = 8769;
export const SETTINGS_PORT = 8770;
const trialEnv = {
  FILEMILL_AUTH: 'trial', FILEMILL_TRIAL_PASSWORD: 'pilot-2026', FILEMILL_TRIAL_ADMIN_PASSWORD: 'admin-2026',
  FILEMILL_SECRET_KEY: 'e2e-secret-key-0123456789abcdef0123456789',
  FILEMILL_DATA_DIR: path.join(os.tmpdir(), `filemill-e2e-${process.pid}`),
  // Branding (FM-094): a yellow that needs dark button text and darker links.
  FILEMILL_BRAND_NAME: 'Acme Equipment', FILEMILL_BRAND_COLOR: '#E8B931', FILEMILL_BRAND_LOGO: 'web/favicon.svg',
};

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, acceptDownloads: true },
  webServer: [{
    command: `uv run uvicorn app.main:app --port ${PORT} --log-level warning`,
    cwd: '..',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
  }, {
    command: `uv run uvicorn app.main:app --port ${TRIAL_PORT} --log-level warning`,
    cwd: '..',
    url: `http://localhost:${TRIAL_PORT}/api/health`,
    env: trialEnv,
    reuseExistingServer: false,
  }, {
    // Admins change branding here (branding.spec.ts); kept apart because saving changes it for every viewer.
    command: `uv run uvicorn app.main:app --port ${BRAND_PORT} --log-level warning`,
    cwd: '..',
    url: `http://localhost:${BRAND_PORT}/api/health`,
    env: { ...trialEnv, FILEMILL_BRAND_NAME: '', FILEMILL_BRAND_COLOR: '', FILEMILL_BRAND_LOGO: '',
      FILEMILL_DATA_DIR: path.join(os.tmpdir(), `filemill-e2e-brand-${process.pid}`) },
    reuseExistingServer: false,
  }, {
    // Admins change settings here (settings.spec.ts): tools on or off, retention. Kept apart for the same reason.
    command: `uv run uvicorn app.main:app --port ${SETTINGS_PORT} --log-level warning`,
    cwd: '..',
    url: `http://localhost:${SETTINGS_PORT}/api/health`,
    env: { ...trialEnv, FILEMILL_BRAND_NAME: '', FILEMILL_BRAND_COLOR: '', FILEMILL_BRAND_LOGO: '',
      FILEMILL_DATA_DIR: path.join(os.tmpdir(), `filemill-e2e-settings-${process.pid}`) },
    reuseExistingServer: false,
  }],
  projects: [
    { name: 'desktop-light', use: { viewport: { width: 1440, height: 900 }, colorScheme: 'light' } },
    { name: 'desktop-dark', use: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' } },
    // Desktop browsers only (maintainer decision 2026-10-27): no phone or tablet projects. desktop-sizes.spec.ts covers other window sizes and zoom.
  ],
});
