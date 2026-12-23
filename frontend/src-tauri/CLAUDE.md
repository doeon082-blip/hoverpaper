# desktop(Tauri) 규칙
- Tauri 2.13. 명령: npm run tauri build (frontend 폴더에서). Rust가 없으면 빌드하지 말고 PROGRESS.md 사람 확인 대기에 적는다.
- fileAssociations에 pdf(role Viewer). 맥은 RunEvent::Opened, 윈도우는 실행 인자, 두 번째 실행은 single-instance로 넘김.
- 업데이트 서명 키는 환경 변수로만. 키 생성·읽기 금지.
- 윈도우 설치 파일은 만들지 않는다. scripts/build-windows.ps1만 작성.
