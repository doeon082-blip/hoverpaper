import type { CapacitorConfig } from '@capacitor/cli'

// 무엇: 안드로이드 앱 설정. 화면은 빌드한 dist를 그대로 담는다.
// 왜 allowMixedContent: 앱 화면은 https://localhost인데 맥 서버는 집 안 http라서.
const config: CapacitorConfig = {
  appId: 'dev.hoverpaper.app',
  appName: 'HoverPaper',
  webDir: 'dist',
  android: { allowMixedContent: true },
}

export default config
