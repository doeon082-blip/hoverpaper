/** 내 기록 전체 검색: 밑줄·메모·용어·표현. 결과를 누르면 그 논문 그 자리로. */

import { useState } from 'react'
import { Link } from 'react-router-dom'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { errorMessage } from '@/lib/messages'
import { hitLink } from '@/lib/searchLink'
import type { SearchHit } from '@/lib/types'

const KIND_LABEL = { highlight: '밑줄', note: '메모', term: '용어', phrase: '표현' }

export function SearchBox() {
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [message, setMessage] = useState('')

  const run = async () => {
    const wanted = query.trim()
    if (!wanted) return
    setMessage('찾는 중…')
    try {
      const found = await api.search(wanted)
      setHits(found)
      setMessage(found.length ? `${found.length}곳에서 찾았어요.` : '찾은 것이 없어요.')
    } catch (error) {
      setHits(null)
      setMessage(errorMessage(error))
    }
  }

  return (
    <search className="block space-y-2">
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          void run()
        }}
      >
        <Input
          type="search"
          aria-label="내 기록 검색"
          placeholder="내 밑줄·메모·용어 검색"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            if (!event.target.value) {
              setHits(null)
              setMessage('')
            }
          }}
        />
        <Button type="submit" variant="outline">
          검색
        </Button>
      </form>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {hits && hits.length > 0 && (
        <ul aria-label="검색 결과" className="space-y-1">
          {hits.map((hit) => (
            <li key={`${hit.kind}:${hit.ref_id}`}>
              <Link to={hitLink(hit)} className="block rounded-md border p-2 text-sm hover:bg-muted">
                <span className="text-muted-foreground">
                  {KIND_LABEL[hit.kind]} · {hit.paper_title}
                </span>
                <span className="line-clamp-2 block">{hit.text.trim()}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </search>
  )
}
