import { Copy, Download, MessageCircle, Share2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTodo } from '../store/TodoContext'
import { isDaily } from '../utils/dates'
import { formatBytes } from '../utils/media'
import { attachmentToFile, buildShareText, type ShareOptions } from '../utils/share'

export function ShareDialog({
  taskId,
  dayKey,
  onClose,
}: {
  taskId: string
  dayKey: string | null
  onClose: () => void
}) {
  const { tasks, people, projects, attachments, toast } = useTodo()
  const task = tasks.find((t) => t.id === taskId)
  const media = useMemo(
    () => attachments.filter((a) => a.taskId === taskId),
    [attachments, taskId],
  )

  const [opts, setOpts] = useState<ShareOptions>({ notes: true, subtasks: true, dayList: false })
  const [withMedia, setWithMedia] = useState(true)
  const [text, setText] = useState('')
  const [edited, setEdited] = useState(false)
  const [busy, setBusy] = useState(false)

  const generated = useMemo(
    () =>
      task ? buildShareText(task, { people, projects, attachments, dayKey }, opts) : '',
    [task, people, projects, attachments, dayKey, opts],
  )

  // Seçenekler değişince metni yenile (elle düzenlenmediyse)
  useEffect(() => {
    if (!edited) setText(generated)
  }, [generated, edited])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  if (!task) return null

  // Paylaşım menüsü: telefonlarda ve Windows/Mac Chrome/Edge'de var
  const canShareNative = typeof navigator.share === 'function'
  const files = withMedia ? media.map(attachmentToFile) : []
  const totalSize = files.reduce((n, f) => n + f.size, 0)
  const canShareFiles =
    canShareNative && files.length > 0 && !!navigator.canShare?.({ files })

  const copyText = async (silent = false) => {
    try {
      await navigator.clipboard.writeText(text)
      if (!silent) toast('Metin kopyalandı. WhatsApp/BiP’e yapıştırabilirsin.', 'success')
      return true
    } catch {
      if (!silent) toast('Kopyalanamadı. Metni seçip elle kopyala.', 'warn')
      return false
    }
  }

  const shareNative = async () => {
    setBusy(true)
    try {
      if (canShareFiles) {
        // Bazı uygulamalar dosyayla birlikte gelen metni atlar; yedek olarak panoya da koy
        await copyText(true)
        await navigator.share({ title: task.title, text, files })
      } else {
        await navigator.share({ title: task.title, text })
      }
      onClose()
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        toast('Paylaşılamadı. Dosyalar çok büyük olabilir; fotoğrafsız dene.', 'warn')
      }
    } finally {
      setBusy(false)
    }
  }

  const openWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  }

  const downloadMedia = () => {
    files.forEach((f, i) => {
      setTimeout(() => {
        const url = URL.createObjectURL(f)
        const a = document.createElement('a')
        a.href = url
        a.download = f.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 2000)
      }, i * 300)
    })
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal share-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <Share2 size={18} /> Görevi paylaş
          </h2>
          <button className="icon-btn" onClick={onClose} aria-label="Kapat">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <div className="share-options">
            <label className="check-inline">
              <input
                type="checkbox"
                checked={opts.subtasks}
                onChange={(e) => {
                  setEdited(false)
                  setOpts({ ...opts, subtasks: e.target.checked })
                }}
              />
              Alt görevler
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={opts.notes}
                onChange={(e) => {
                  setEdited(false)
                  setOpts({ ...opts, notes: e.target.checked })
                }}
              />
              Notlar
            </label>
            {isDaily(task) && (
              <label className="check-inline">
                <input
                  type="checkbox"
                  checked={opts.dayList}
                  onChange={(e) => {
                    setEdited(false)
                    setOpts({ ...opts, dayList: e.target.checked })
                  }}
                />
                Gün gün durum
              </label>
            )}
            {media.length > 0 && (
              <label className="check-inline">
                <input
                  type="checkbox"
                  checked={withMedia}
                  onChange={(e) => setWithMedia(e.target.checked)}
                />
                Fotoğraf/video ({media.length} · {formatBytes(media.reduce((n, a) => n + a.size, 0))})
              </label>
            )}
          </div>

          <textarea
            className="share-text"
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setEdited(true)
            }}
            rows={12}
            aria-label="Paylaşılacak metin"
          />
          <span className="field-hint">
            Göndermeden önce metni düzenleyebilirsin. *yıldız* arası WhatsApp ve BiP’te kalın görünür.
            {edited && (
              <>
                {' '}
                <button className="link-btn" onClick={() => setEdited(false)}>
                  Baştan oluştur
                </button>
              </>
            )}
          </span>
          {withMedia && files.length > 0 && !canShareFiles && (
            <p className="share-note">
              Bu tarayıcı fotoğrafları doğrudan paylaşamıyor. Metni gönder, fotoğrafları “İndir” ile
              kaydedip sohbete ekle. Telefonda “Paylaş” fotoğraflarla birlikte çalışır.
            </p>
          )}
          {withMedia && totalSize > 60 * 1024 * 1024 && (
            <p className="share-note">
              Dosyalar büyük ({formatBytes(totalSize)}). WhatsApp büyük videoları reddedebilir.
            </p>
          )}
        </div>
        <div className="modal-footer share-actions">
          <button className="btn btn-ghost" onClick={() => void copyText()}>
            <Copy size={16} /> Kopyala
          </button>
          <button className="btn btn-ghost" onClick={openWhatsApp} title="Sadece metin">
            <MessageCircle size={16} /> WhatsApp
          </button>
          {withMedia && files.length > 0 && !canShareFiles && (
            <button className="btn btn-ghost" onClick={downloadMedia}>
              <Download size={16} /> İndir ({files.length})
            </button>
          )}
          {canShareNative && (
            <button className="btn btn-primary" onClick={() => void shareNative()} disabled={busy}>
              <Share2 size={16} />
              {busy ? 'Hazırlanıyor…' : canShareFiles ? 'Paylaş (fotoğraflarla)' : 'Paylaş'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
