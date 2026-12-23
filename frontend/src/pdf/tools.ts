export type Tool = 'read' | 'highlight' | 'pen' | 'eraser' | 'note'

export const TOOL_LABEL: Record<Tool, string> = {
  read: '읽기',
  highlight: '형광펜',
  pen: '펜',
  eraser: '지우개',
  note: '메모',
}
