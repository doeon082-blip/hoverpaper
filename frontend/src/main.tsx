import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { loadDemo } from './lib/platform'
import { getSettings } from './lib/settings'
import { applyTheme } from './lib/theme'

applyTheme(getSettings().readingMode)

const start = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )

// 체험판은 가짜 서버를 먼저 끼운 뒤에 그린다.
if (loadDemo) void loadDemo().then((demo) => (demo.install(), start()))
else start()
