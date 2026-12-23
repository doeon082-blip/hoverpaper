/** 앞에서 max글자(코드 포인트)까지. 길이(length)로 자르면 이모지가 반 토막 나 서버가 거절한다. */
export function head(text: string, max: number): string {
  return text.length <= max ? text : [...text].slice(0, max).join('')
}

/** 퀴즈·놀이에 쓸 뜻. 모델이 앞에 붙인 "파인튜닝: "이 남으면 보기만 보고 정답을 안다. 서버 study.gloss와 같은 규칙. */
export function gloss(shortDef: string): string {
  return shortDef.replace(/^[^:：.!?。]{1,30}(?:：\s*|:\s+)(?=\S)/, '')
}
