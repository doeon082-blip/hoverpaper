/** 앞에서 max글자(코드 포인트)까지. 길이(length)로 자르면 이모지가 반 토막 나 서버가 거절한다. */
export function head(text: string, max: number): string {
  return text.length <= max ? text : [...text].slice(0, max).join('')
}
