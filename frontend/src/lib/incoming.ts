/** 다른 앱의 "열기·공유", 창에 끌어다 놓기로 들어온 PDF와 링크를 처리해 논문 번호를 돌려준다. */

import { db } from '@/sync/db'
import { queueUpload } from '@/sync/uploads'

import { api, ApiError } from './api'
import { looksLikeArxiv, MAX_PDF_BYTES } from './arxiv'
import { MESSAGES } from './messages'

export type Incoming =
  | { kind: 'file'; name: string; data: ArrayBuffer }
  | { kind: 'text'; text: string }
  /** 앱 쪽에서 파일을 못 가져온 까닭(너무 큼, 읽기 실패)을 화면에 알린다. */
  | { kind: 'error'; message: string }

/** 파일 내용으로 판단한다. 안드로이드의 content 주소는 확장자가 없을 수 있다. */
function isPdf(data: ArrayBuffer): boolean {
  return new TextDecoder().decode(new Uint8Array(data.slice(0, 5))) === '%PDF-'
}

async function openFile(name: string, data: ArrayBuffer): Promise<string> {
  if (!isPdf(data)) throw new Error(MESSAGES.NOT_PDF)
  if (data.byteLength > MAX_PDF_BYTES) throw new Error(MESSAGES.TOO_LARGE)
  const filename = /\.pdf$/i.test(name) ? name : `${name}.pdf`
  try {
    const paper = await api.uploadPdf(new File([data], filename, { type: 'application/pdf' }))
    await db.papers.put(paper)
    await db.files.put({ id: paper.id, data })
    return paper.id
  } catch (error) {
    if (error instanceof ApiError && error.code === 'OFFLINE') return queueUpload(filename, data)
    throw error
  }
}

async function openText(text: string): Promise<string> {
  // 공유한 글은 "제목 https://…"처럼 섞여 올 수 있다.
  const link = text.split(/\s+/).find(looksLikeArxiv)
  if (!link) throw new Error('arXiv 주소를 찾지 못했어요. 논문 링크를 공유해 주세요.')
  return (await api.addArxiv(link)).id
}

export async function openIncoming(item: Incoming): Promise<string> {
  if (item.kind === 'error') throw new Error(item.message)
  return item.kind === 'file' ? openFile(item.name, item.data) : openText(item.text)
}
