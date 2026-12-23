/** pdf.js가 글자를 풀 때 쓰는 파일들의 위치(vite.config.ts가 public/pdfjs에 복사한다). */

const at = (folder: string) =>
  new URL(`${import.meta.env.BASE_URL}pdfjs/${folder}/`, document.baseURI).href

export const pdfAssets = () => ({
  cMapUrl: at('cmaps'),
  cMapPacked: true,
  standardFontDataUrl: at('standard_fonts'),
})
