import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Play,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import { format } from 'date-fns'
import { tr } from 'date-fns/locale'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import type { Attachment } from '../types'
import { useTodo } from '../store/TodoContext'
import { formatBytes } from '../utils/media'

/** Blob için geçici adres üretir ve iş bitince bırakır. */
function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return url
}

function Thumb({
  blob,
  kind,
  onClick,
  onRemove,
  label,
}: {
  blob: Blob
  kind: 'image' | 'video'
  onClick?: () => void
  onRemove?: () => void
  label: string
}) {
  const url = useObjectUrl(blob)
  return (
    <div className="media-thumb">
      <button type="button" className="media-thumb-btn" onClick={onClick} aria-label={label}>
        {url &&
          (kind === 'image' ? (
            <img src={url} alt="" loading="lazy" />
          ) : (
            <video src={`${url}#t=0.1`} muted playsInline preload="metadata" />
          ))}
        {kind === 'video' && (
          <span className="media-play">
            <Play size={16} fill="currentColor" />
          </span>
        )}
      </button>
      {onRemove && (
        <button
          type="button"
          className="media-remove"
          onClick={onRemove}
          aria-label="Kaldır"
        >
          <X size={12} />
        </button>
      )}
    </div>
  )
}

function AddButtons({ onFiles }: { onFiles: (files: File[]) => void }) {
  const pick = useRef<HTMLInputElement>(null)
  const cam = useRef<HTMLInputElement>(null)
  const vid = useRef<HTMLInputElement>(null)
  const handle = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])]
    e.target.value = ''
    if (files.length) onFiles(files)
  }
  return (
    <div className="media-add">
      <button type="button" className="pill" onClick={() => pick.current?.click()}>
        <ImagePlus size={14} /> Fotoğraf / video
      </button>
      <button type="button" className="pill only-touch" onClick={() => cam.current?.click()}>
        <Camera size={14} /> Fotoğraf çek
      </button>
      <button type="button" className="pill only-touch" onClick={() => vid.current?.click()}>
        <Video size={14} /> Video çek
      </button>
      <input ref={pick} type="file" accept="image/*,video/*" multiple hidden onChange={handle} />
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={handle} />
      <input ref={vid} type="file" accept="video/*" capture="environment" hidden onChange={handle} />
    </div>
  )
}

/** Görev detayında bir ek grubunu (görev ekleri ya da bitiş kanıtı) gösterir. */
export function MediaSection({
  taskId,
  stage,
  dayKey,
  title,
  hint,
}: {
  taskId: string
  stage: Attachment['stage']
  dayKey: string | null
  title: string
  hint: string
}) {
  const { attachments, addAttachments } = useTodo()
  const [viewer, setViewer] = useState<number | null>(null)
  const [dragOver, setDragOver] = useState(false)

  const list = attachments.filter(
    (a) =>
      a.taskId === taskId &&
      a.stage === stage &&
      (dayKey === null || a.dayKey === null || a.dayKey === dayKey),
  )

  const add = (files: File[]) => void addAttachments(taskId, files, stage, dayKey)

  return (
    <div
      className={`field media-section ${dragOver ? 'drag-over' : ''}`}
      onDragOver={(e) => {
        e.preventDefault()
        setDragOver(true)
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        add([...e.dataTransfer.files])
      }}
    >
      <span className="field-label">
        {title}
        {list.length > 0 && ` · ${list.length}`}
      </span>
      {list.length > 0 && (
        <div className="media-grid">
          {list.map((a, i) => (
            <Thumb
              key={a.id}
              blob={a.blob}
              kind={a.kind}
              label={a.name}
              onClick={() => setViewer(i)}
            />
          ))}
        </div>
      )}
      <AddButtons onFiles={add} />
      <span className="field-hint">{hint}</span>
      {viewer !== null && list[viewer] && (
        <MediaViewer list={list} index={viewer} onIndex={setViewer} onClose={() => setViewer(null)} />
      )}
    </div>
  )
}

/** Bitti onayında eklenecek dosyaları seçme alanı (henüz kaydedilmemiş). */
export function MediaPicker({
  files,
  onChange,
}: {
  files: File[]
  onChange: (files: File[]) => void
}) {
  return (
    <div className="media-picker">
      {files.length > 0 && (
        <div className="media-grid">
          {files.map((f, i) => (
            <Thumb
              key={`${f.name}-${i}`}
              blob={f}
              kind={f.type.startsWith('video/') ? 'video' : 'image'}
              label={f.name}
              onRemove={() => onChange(files.filter((_, j) => j !== i))}
            />
          ))}
        </div>
      )}
      <AddButtons
        onFiles={(more) =>
          onChange([
            ...files,
            ...more.filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/')),
          ])
        }
      />
    </div>
  )
}

function MediaViewer({
  list,
  index,
  onIndex,
  onClose,
}: {
  list: Attachment[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const { removeAttachment } = useTodo()
  const att = list[index]
  const url = useObjectUrl(att.blob)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
      if (e.key === 'ArrowRight' && index < list.length - 1) onIndex(index + 1)
      if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [index, list.length, onClose, onIndex])

  const download = () => {
    if (!url) return
    const a = document.createElement('a')
    a.href = url
    a.download = att.name || `odak-${att.id}`
    a.click()
  }

  return (
    <div className="media-viewer" onClick={onClose}>
      <div className="media-viewer-bar" onClick={(e) => e.stopPropagation()}>
        <span className="media-viewer-info">
          {index + 1}/{list.length} ·{' '}
          {format(new Date(att.createdAt), 'd MMM HH:mm', { locale: tr })} · {formatBytes(att.size)}
        </span>
        <button className="icon-btn" onClick={download} aria-label="İndir" title="İndir">
          <Download size={18} />
        </button>
        <button
          className="icon-btn danger"
          aria-label="Sil"
          title="Sil"
          onClick={() => {
            if (!confirm('Bu dosya silinsin mi?')) return
            void removeAttachment(att.id)
            if (list.length <= 1) onClose()
            else if (index >= list.length - 1) onIndex(index - 1)
          }}
        >
          <Trash2 size={18} />
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Kapat">
          <X size={20} />
        </button>
      </div>
      <div className="media-viewer-stage" onClick={(e) => e.stopPropagation()}>
        {url &&
          (att.kind === 'image' ? (
            <img src={url} alt={att.name} />
          ) : (
            <video key={att.id} src={url} controls autoPlay playsInline />
          ))}
      </div>
      {index > 0 && (
        <button
          className="media-nav prev"
          onClick={(e) => {
            e.stopPropagation()
            onIndex(index - 1)
          }}
          aria-label="Önceki"
        >
          <ChevronLeft size={26} />
        </button>
      )}
      {index < list.length - 1 && (
        <button
          className="media-nav next"
          onClick={(e) => {
            e.stopPropagation()
            onIndex(index + 1)
          }}
          aria-label="Sonraki"
        >
          <ChevronRight size={26} />
        </button>
      )}
    </div>
  )
}
