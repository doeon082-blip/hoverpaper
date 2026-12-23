---
name: gate
description: 실측 게이트 G1(실제 arXiv 논문으로 파서 고르기) 또는 G2(평가 세트로 LLM 고르기)를 실행할 때.
argument-hint: [g1|g2]
---
$ARGUMENTS 게이트를 실행한다. 기준·순서·기록 형식은 docs/spec/26-fixed-decisions.md를 따른다.
- g1: cd backend && uv run python -m bench.g1. arXiv는 3초에 1번. 결과는 bench/results/g1.json, 고른 파서를 config 기본값 PDF_PARSER에 저장.
- g2: cd backend && uv run python -m bench.g2. 설치된 Ollama 모델만(ollama list). 결과는 bench/results/g2.json, 고른 모델을 OLLAMA_MODEL 기본값에 저장.
- 게이트가 돌지 못하면(네트워크·모델 없음) SPEC의 1순위 기본값으로 두고 PROGRESS.md TODO에 적은 뒤 진행.
- 끝나면 milestone-close 스킬로 커밋(제목 끝 [G1] 또는 [G2]).
