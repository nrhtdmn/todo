import { nanoid } from 'nanoid'
import type { Attachment } from '../types'

const MAX_SIDE = 2048
/** Bu boyuttan büyük videolar için uyarı verilir (tarayıcı kotasını zorlayabilir). */
export const LARGE_VIDEO_BYTES = 300 * 1024 * 1024

export function isMediaFile(file: File): boolean {
  return file.type.startsWith('image/') || file.type.startsWith('video/')
}

/** Fotoğrafı yer kaplamasın diye en fazla 2048px JPEG'e küçültür. Olmazsa aslını döndürür. */
async function compressImage(file: File): Promise<Blob> {
  if (file.type === 'image/gif' || file.type === 'image/svg+xml') return file
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const w = Math.round(bitmap.width * scale)
    const h = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
    bitmap.close()
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85))
    if (!blob || blob.size >= file.size) return file
    return blob
  } catch {
    return file
  }
}

export async function fileToAttachment(
  file: File,
  taskId: string,
  stage: Attachment['stage'],
  dayKey: string | null,
): Promise<Attachment> {
  const kind = file.type.startsWith('video/') ? 'video' : 'image'
  const blob = kind === 'image' ? await compressImage(file) : file
  return {
    id: nanoid(),
    taskId,
    kind,
    mime: blob.type || file.type,
    name: file.name,
    size: blob.size,
    stage,
    dayKey,
    createdAt: new Date().toISOString(),
    blob,
  }
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`
}
