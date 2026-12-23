import { defineConfig, devices } from '@playwright/test'
import { devNull, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// 무엇: 맥 IP로 접속하는 테스트(아이패드 흉내). 서버가 빌드한 화면까지 직접 준다.
// 왜 따로: 도는 동안 임시 서버(가짜 모델·임시 DB)가 집 네트워크에 열려서 기본 E2E에는 넣지 않는다.
const PORT = Number(process.env.E2E_LAN_PORT ?? 8912)
process.env.E2E_LAN_PORT = String(PORT)
const data = join(tmpdir(), `hoverpaper-lan-${process.pid}`)

export default defineConfig({
  testDir: './e2e-lan',
  workers: 1,
  reporter: [['list']],
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite build --outDir dist-lan && cd ../backend && uv run python -m app.serve --port ${PORT}`,
    cwd: fileURLToPath(new URL('.', import.meta.url)),
    url: `http://127.0.0.1:${PORT}/health`,
    env: {
      HOVERPAPER_ENV_FILE: devNull,
      LLM_PROVIDER: 'fake',
      PDF_PARSER: 'pypdfium2',
      SQLITE_PATH: join(data, 'lan.db'),
      UPLOAD_DIR: join(data, 'uploads'),
      WEB_DIR: '../frontend/dist-lan',
      // .env.local에 localhost를 적은 빌드여도 화면을 준 주소를 써야 한다.
      VITE_API_BASE_URL: 'http://localhost:8000',
    },
    timeout: 120_000,
  },
})
