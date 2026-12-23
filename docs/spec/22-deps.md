## 의존 방향

화살표 방향으로만 import 해. 거꾸로 가는 import가 생기면 설계가 틀린 거니까 고치고 docs/decisions.md에 남겨.

```
routes → services → (ingest, llm, repo) → types/models
auth ─────────────┘
main → routes, deps, config
frontend: pages → components → lib
```

- `services`는 FastAPI를 모름. 요청 객체 대신 평범한 값만 받음. 그래야 eval 스크립트가 서비스를 그대로 부를 수 있어.
- `ingest`, `llm`, `repo`는 서로 import 하지 않음. 묶는 건 `services`만.
- `evidence.py`, `arxiv_url.py`, 프론트 `highlight.ts`는 입출력 없는 순수 함수. 테스트가 제일 촘촘해야 하는 곳.
- 프론트에서 `fetch`는 `lib/api.ts`에만 있음. 컴포넌트가 직접 부르지 않음.
- 프론트는 Supabase DB에 직접 붙지 않음. 로그인만 Supabase JS로 하고 데이터는 전부 백엔드를 거침.
