export type FileKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'pdf'
  | 'archive'
  | 'code'
  | 'text'
  | 'sheet'
  | 'doc'
  | 'other'

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'svg', 'bmp', 'ico', 'tiff'])
const VIDEO_EXT = new Set(['mp4', 'webm', 'mov', 'm4v', 'mkv', 'avi', 'ogv'])
const AUDIO_EXT = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'opus'])
const ARCHIVE_EXT = new Set(['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'iso'])
const CODE_EXT = new Set([
  'js', 'ts', 'tsx', 'jsx', 'json', 'html', 'css', 'scss', 'java', 'kt', 'py', 'go', 'rs',
  'c', 'cpp', 'h', 'cs', 'php', 'rb', 'sh', 'ps1', 'sql', 'yml', 'yaml', 'xml', 'toml', 'ini',
])
const TEXT_EXT = new Set(['txt', 'md', 'log', 'csv', 'rtf'])
const SHEET_EXT = new Set(['xls', 'xlsx', 'ods', 'numbers'])
const DOC_EXT = new Set(['doc', 'docx', 'odt', 'pages', 'ppt', 'pptx'])

export function extensionOf(name: string): string {
  const clean = name.split('?')[0].split('#')[0]
  const dot = clean.lastIndexOf('.')
  return dot >= 0 ? clean.slice(dot + 1).toLowerCase() : ''
}

export function fileKind(name: string, contentType = ''): FileKind {
  const ext = extensionOf(name)
  const type = contentType.toLowerCase()
  if (type.startsWith('image/') || IMAGE_EXT.has(ext)) return 'image'
  if (type.startsWith('video/') || VIDEO_EXT.has(ext)) return 'video'
  if (type.startsWith('audio/') || AUDIO_EXT.has(ext)) return 'audio'
  if (type === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (type.includes('zip') || type.includes('compressed') || ARCHIVE_EXT.has(ext)) return 'archive'
  if (CODE_EXT.has(ext)) return 'code'
  if (TEXT_EXT.has(ext)) return 'text'
  if (SHEET_EXT.has(ext)) return 'sheet'
  if (DOC_EXT.has(ext)) return 'doc'
  if (type.startsWith('text/')) return 'text'
  return 'other'
}

export function guessContentType(file: File): string {
  if (file.type) return file.type
  const ext = extensionOf(file.name)
  const map: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    pdf: 'application/pdf',
    json: 'application/json',
    txt: 'text/plain',
    md: 'text/markdown',
    csv: 'text/csv',
    html: 'text/html',
    css: 'text/css',
    js: 'text/javascript',
    zip: 'application/zip',
    gz: 'application/gzip',
    tar: 'application/x-tar',
    xml: 'application/xml',
    yml: 'text/yaml',
    yaml: 'text/yaml',
  }
  return map[ext] ?? 'application/octet-stream'
}

export function canPreview(kind: FileKind, size: number): boolean {
  if (size > 120 * 1024 * 1024) return false
  return ['image', 'video', 'audio', 'pdf', 'text', 'code'].includes(kind)
}

export function kindLabel(kind: FileKind): string {
  const labels: Record<FileKind, string> = {
    image: 'Image',
    video: 'Video',
    audio: 'Audio',
    pdf: 'PDF',
    archive: 'Archive',
    code: 'Code',
    text: 'Text',
    sheet: 'Spreadsheet',
    doc: 'Document',
    other: 'File',
  }
  return labels[kind]
}

export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename || 'download'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export async function copyText(value: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(value)
    return
  }
  const area = document.createElement('textarea')
  area.value = value
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  document.execCommand('copy')
  area.remove()
}
