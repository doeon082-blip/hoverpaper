// E2E가 쓰는 포트. 평소 개발 서버(8000·5173)와 겹치지 않게 따로 둔다.
export const API_PORT = Number(process.env.E2E_API_PORT ?? 8911)
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 4911)
export const API = `http://127.0.0.1:${API_PORT}`
export const WEB = `http://127.0.0.1:${WEB_PORT}`
