/** 입력창에서 바로 알려 주기 위한 가벼운 형식 검사. 진짜 판정은 서버가 한다. */

const ID = /(\d{4}\.\d{4,5}|[a-z-]+(\.[A-Z]{2})?\/\d{7})(v\d+)?/

export function looksLikeArxiv(input: string): boolean {
  const text = input.trim()
  if (/^(https?:\/\/)?(www\.|export\.)?(arxiv\.org|alphaxiv\.org)\//i.test(text)) {
    return ID.test(text)
  }
  if (/^(https?:\/\/)?huggingface\.co\/papers\//i.test(text)) return ID.test(text)
  return new RegExp(`^(arxiv:)?${ID.source}$`, 'i').test(text)
}

export const SAMPLES = [
  { name: 'LoRA', id: '2106.09685' },
  { name: 'Attention', id: '1706.03762' },
  { name: 'RAG', id: '2005.11401' },
]

export const MAX_PDF_BYTES = 30 * 1024 * 1024
