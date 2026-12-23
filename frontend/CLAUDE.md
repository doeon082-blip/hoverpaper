# frontend 규칙
- Node 26, Vite 8, React 19.3, TypeScript 7.1 strict, Tailwind 4, shadcn. 명령: npm test -- --run / npx tsc -b / npm run build / npx playwright test
- fetch는 src/lib/api.ts와 src/sync/engine.ts에서만. 플랫폼 분기는 src/lib/platform.ts에서만.
- 순수 함수(highlight.ts, pdf/coords.ts, sync/clock.ts)는 테스트를 먼저.
- 번들 기준: 첫 화면 gzip 120KB, 리더 200KB, PDF 보기 160KB. node scripts/check-bundle.mjs.
- 금지: tsconfig baseUrl, SPEC 목록 밖 shadcn 컴포넌트, 색만으로 구분하는 표시.
