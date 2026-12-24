/** 오류 문구: "무슨 일이 났고, 어떻게 하면 되는지"를 한국어 한 줄로. */

import { ApiError } from './apiError'

export const MESSAGES: Record<string, string> = {
  OFFLINE: '맥에 연결할 수 없어요. 맥이 켜져 있고 서버가 실행 중인지 확인해 주세요.',
  UNAUTHORIZED: '이 기기는 아직 연결되지 않았어요. 설정에서 6자리 코드를 넣어 연결해 주세요.',
  REMOTE_OFF: "다른 기기 연결이 꺼져 있어요. 맥의 설정에서 '다른 기기 연결'을 켜 주세요.",
  NOT_PRIVATE: '밖의 네트워크에서는 접속할 수 없어요. 같은 와이파이나 Tailscale로 접속해 주세요.',
  BAD_URL: 'arXiv 주소를 알아보지 못했어요. arxiv.org/abs/번호 모양으로 넣어 주세요.',
  NOT_PDF: 'PDF 파일이 아니에요. .pdf 파일을 골라 주세요.',
  TOO_LARGE: '파일이 30MB보다 커요. 용량을 줄여서 다시 올려 주세요.',
  PDF_NO_TEXT: '글자를 찾지 못했어요. 더 선명한 파일로 다시 올려 주세요.',
  NOT_UPLOADABLE: 'PDF나 사진(PNG·JPG·WEBP) 파일을 골라 주세요.',
  DAILY_LIMIT: '오늘 분석 횟수를 다 썼어요. 내일 다시 해 주세요.',
  LLM_UNAVAILABLE: '분석 모델에 연결하지 못했어요. 맥에서 Ollama를 켜고 다시 시도해 주세요.',
  TIMEOUT: '분석이 120초를 넘었어요. 다시 시도해 주세요.',
  UNKNOWN: '문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.',
}

/** 문구를 화면에 그대로 보여 줄 수 있는 오류(서버가 아니라 기기 쪽 이유). */
export class UserError extends Error {}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    // 서버가 준 문구가 더 구체적이면 그것을 쓴다.
    return error.message || MESSAGES[error.code] || MESSAGES.UNKNOWN
  }
  return error instanceof UserError ? error.message : MESSAGES.UNKNOWN
}
