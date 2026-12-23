# 공개 체험판

주소: https://doeon082-blip.github.io/hoverpaper/

서버 없이 브라우저에서만 도는 빌드입니다. 직접 쓴 예시 글 2편과 로컬 모델(`qwen3.5:9b`)이 미리
만든 설명이 들어 있습니다.

| 되는 것 | 안 되는 것(설치해서 쓰면 됨) |
| --- | --- |
| 밑줄·설명, 알아/헷갈려/몰라, 단어장, 복습, 퀴즈, 필기, 검색, 내보내기 | 내 논문 추가, 새 분석, 설명 연습, 기기 연결 |

## 저장

방문자의 기록은 **그 브라우저의 저장소**에 남습니다. 창이나 브라우저를 닫아도 남습니다.
사이트 데이터를 지우거나, 시크릿 창을 쓰거나, 다른 기기에서 열면 없습니다. 옮기려면
설정 → 전체 JSON으로 내려받아 다른 곳에서 가져오세요.

## 주소 만들기 (GitHub Pages)

1. GitHub에 **공개** 저장소를 만들고 이 폴더를 올립니다.
2. 저장소의 Settings → Pages → Source에서 **GitHub Actions**를 고릅니다.
3. Actions의 `demo`가 끝나면 `https://<아이디>.github.io/<저장소>/`가 주소입니다.

## 내 컴퓨터에서 보기

```bash
cd frontend && npm run build:demo && npx vite preview --base ./ --outDir dist-demo
```
