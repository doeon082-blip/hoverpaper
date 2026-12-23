# android(Capacitor) 규칙
- Capacitor 9.2, minSdk 26, compileSdk 37. 명령: (frontend에서) npm run build && npx cap sync android, 이 폴더에서 ./gradlew assembleDebug
- 템플릿의 Gradle·Kotlin·JDK 버전을 바꾸지 않는다.
- AndroidManifest에 VIEW(application/pdf)·SEND 인텐트 필터. content:// 파일은 받자마자 앱 저장공간으로 복사.
- cleartext는 로컬 빌드 변형에만. 폰 모델 파일을 APK에 넣지 않는다.
