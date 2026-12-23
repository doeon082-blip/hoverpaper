### PDF 열기 연결 (M8, M9)

PDF를 더블클릭하거나 "다음으로 열기"·공유를 누르면 HoverPaper가 목록에 뜨게 해. 기본 PDF 앱을 빼앗지 않고 목록에만 올라가. 기본으로 쓸지는 네가 OS 설정에서 정해.

| 플랫폼 | 방법 | 받는 쪽 처리 |
| --- | --- | --- |
| 윈도우·맥 | `tauri.conf.json`의 `bundle.fileAssociations`에 `pdf`를 등록(role은 Viewer) | 윈도우는 실행 인자로 파일 경로가 오고, 맥은 `RunEvent::Opened`로 와. 맥에서 이 처리를 빠뜨리면 앱만 켜지고 파일이 안 열려. 이미 켜져 있으면 새 창 대신 기존 창으로 넘기도록 single-instance 플러그인(Rust 크레이트) |
| 안드로이드 | `AndroidManifest.xml`에 `ACTION_VIEW` + `application/pdf` 인텐트 필터(content 스킴). 공유(`ACTION_SEND`)는 이미 share-target 플러그인으로 | 들어온 `content://` 주소의 파일을 앱 저장공간으로 복사한 뒤 업로드. 원본 주소는 앱이 다시 열면 권한이 없어질 수 있어서 바로 복사 |
| 아이패드 | 브라우저라 등록 불가 | 파일 선택으로 업로드 |

- 같은 PDF를 다시 열면 새로 등록하지 않고 파일 해시로 찾아 읽던 위치로 열어.
- 맥에 연결이 안 되면 PDF는 기기에 저장해 두고 원본 보기·필기는 바로 되게, 분석만 대기열에.
- 완료 기준: 경로·URI를 받아 업로드하는 처리 함수 단위 테스트, 설정 파일에 pdf 등록 여부 검사 테스트. 실제 동작은 사람 확인.

사람 확인 3줄

- 맥: 파인더에서 PDF 우클릭 → 다음으로 열기 → HoverPaper → 섹션이 보이는지
- 윈도우: 탐색기에서 PDF 우클릭 → 연결 프로그램 → HoverPaper, 앱이 켜진 상태에서 한 번 더
- 안드로이드: 파일 앱에서 PDF 탭 → 앱 선택 목록에 HoverPaper, 드라이브에서 공유 → HoverPaper
