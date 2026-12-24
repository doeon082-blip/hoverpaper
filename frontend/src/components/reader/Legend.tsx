/** 밑줄 모양이 무슨 뜻인지. 색만이 아니라 실선·점선·배경으로도 보여 준다. */

export function Legend() {
  return (
    <ul aria-label="밑줄 뜻" className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <li>
        <span className="hp-technical text-foreground">실선</span> 전문 용어
      </li>
      <li>
        <span className="hp-english text-foreground">점선</span> 영어 단어
      </li>
      <li>
        <span className="hp-fuzzy rounded-sm px-1 text-foreground">배경색</span> 헷갈렸던 말
      </li>
      <li className="hp-screen">누르면 뜻이 보여요</li>
    </ul>
  )
}
