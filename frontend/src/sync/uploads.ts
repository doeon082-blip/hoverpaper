/** 맥이 꺼진 동안 연 PDF: 이 기기에서 먼저 읽게 담아 두고, 연결되면 올려서 번호를 바꾼다. */

import { api, ApiError } from '@/lib/api'
import { uuidv7 } from '@/lib/id'
import type { Paper } from '@/lib/types'

import { analysisKey, db, failedKey, rowKey } from './db'

export const UPLOADED_EVENT = 'hp:uploaded'
export const UPLOAD_FAILED_EVENT = 'hp:upload-failed'

/** 같은 파일을 다시 열면 같은 번호가 되게 내용으로 만든다. http에서는 subtle이 없어 임의 번호. */
async function localId(data: ArrayBuffer): Promise<string> {
  if (!crypto.subtle) return `local-${uuidv7()}`
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)))
  return `local-${Array.from(hash.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')}`
}

export async function queueUpload(name: string, data: ArrayBuffer): Promise<string> {
  const id = await localId(data)
  const paper: Paper = {
    id,
    source_kind: 'pdf',
    source_ref: name,
    title: name.replace(/\.pdf$/i, ''),
    authors: [],
    license_url: null,
    sections: [
      {
        idx: 0,
        heading: '원본 PDF',
        markdown:
          '맥에 연결되면 본문과 분석이 준비돼요. 그동안 원본 PDF에서 읽고 필기할 수 있어요.',
        analyzed: false,
      },
    ],
    references: [],
    has_file: true,
  }
  await db.transaction('rw', db.uploads, db.papers, db.files, db.meta, async () => {
    await db.meta.delete(failedKey(id)) // 거절당했던 파일을 다시 열면 다시 올려 본다.
    await db.uploads.put({ id, name, data })
    await db.papers.put(paper)
    await db.files.put({ id, data })
  })
  return id
}

/** 이 기기에서 붙인 번호를 서버 번호로 바꾼다(표시·진도·분석 대기까지). */
async function adopt(from: string, paper: Paper, data: ArrayBuffer): Promise<void> {
  const to = paper.id
  const tables = [db.rows, db.outbox, db.pending, db.papers, db.files, db.uploads, db.meta]
  await db.transaction('rw', tables, async () => {
    for (const item of await db.rows.filter((r) => r.paper_id === from).toArray()) {
      const row = { ...item.row, paper_id: to }
      await db.rows.delete([item.table, item.key])
      await db.rows.put({ table: item.table, key: rowKey(item.table, row), paper_id: to, row })
    }
    await db.outbox
      .filter((e) => e.row.paper_id === from)
      .modify((e) => {
        e.row = { ...e.row, paper_id: to }
        e.key = rowKey(e.table, e.row)
      })
    for (const item of await db.pending.filter((p) => p.paper_id === from).toArray()) {
      await db.pending.delete(item.key)
      const key = analysisKey(to, item.idx, item.level)
      await db.pending.put({ ...item, paper_id: to, key })
    }
    await db.papers.delete(from)
    await db.files.delete(from)
    await db.uploads.delete(from)
    await db.papers.put(paper)
    await db.files.put({ id: to, data })
    await db.meta.put({ key: `moved:${from}`, value: to })
  })
}

/** 파일 자체가 안 되는 오류(스캔본 등)는 다시 해도 같다. 로그인·한도 문제는 나중에 다시. */
function hopeless(error: unknown): error is ApiError {
  if (!(error instanceof ApiError)) return false
  return error.status >= 400 && error.status < 500 && ![401, 403, 429].includes(error.status)
}

/** 올리기만 포기한다. 이 기기의 원본과 필기는 남기고, 라이브러리에도 이유와 함께 계속 보인다. */
async function giveUp(id: string, name: string, reason: string): Promise<void> {
  const note = `맥에 올리지 못했어요. ${reason} 원본 PDF에서는 계속 읽고 필기할 수 있어요.`
  await db.transaction('rw', db.uploads, db.papers, db.meta, async () => {
    await db.uploads.delete(id)
    await db.meta.put({ key: failedKey(id), value: name })
    await db.papers.where('id').equals(id).modify((paper) => {
      paper.sections = [{ ...paper.sections[0], markdown: note }]
    })
  })
}

async function run(): Promise<boolean> {
  let moved = false
  for (const item of await db.uploads.toArray()) {
    try {
      const file = new File([item.data], item.name, { type: 'application/pdf' })
      const paper = await api.uploadPdf(file)
      await adopt(item.id, paper, item.data)
      moved = true
      const detail = { from: item.id, to: paper.id }
      window.dispatchEvent(new CustomEvent(UPLOADED_EVENT, { detail }))
    } catch (error) {
      if (!hopeless(error)) break
      await giveUp(item.id, item.name, error.message)
      window.dispatchEvent(new CustomEvent(UPLOAD_FAILED_EVENT, { detail: error.message }))
    }
  }
  return moved
}

let inFlight: Promise<boolean> | null = null

/** 담아 둔 PDF를 올린다. 하나라도 번호가 바뀌었으면 true. */
export function flushUploads(): Promise<boolean> {
  inFlight ??= run().finally(() => {
    inFlight = null
  })
  return inFlight
}
