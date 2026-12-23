/** 검색 결과를 누르면 갈 주소. 리더가 ?mark= · ?section= · ?q= 를 읽어 그 자리로 옮긴다. */

import type { SearchHit } from './types'

export function hitLink(hit: SearchHit): string {
  const params = new URLSearchParams()
  if (hit.kind === 'highlight' || hit.kind === 'note') params.set('mark', hit.ref_id)
  else if (hit.kind === 'term') {
    params.set('q', hit.ref_id.slice(hit.ref_id.indexOf(':') + 1))
    if (hit.section_idx !== null) params.set('section', String(hit.section_idx))
  } else params.set('q', hit.text)
  return `/papers/${hit.paper_id}?${params.toString()}`
}
