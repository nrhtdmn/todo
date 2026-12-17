import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Eye,
  History,
  Info,
  Play,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react'
import { formatDistanceToNow } from 'date-fns'
import { tr } from 'date-fns/locale'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { PROJECT_COLORS } from '../types'
import { useTodo } from '../store/TodoContext'
import {
  formatDayTitle,
  formatTimeRange,
  isDaily,
  isSubtaskDone,
  type Leftover,
} from '../utils/dates'
import { Avatar } from './common'
import { MediaPicker } from './Media'

/* ------------------------------------------------------------------ */
/* Tamamlama onayı                                                     */
/* ------------------------------------------------------------------ */

export function CompleteDialog() {
  const { pendingComplete, tasks, people, confirmComplete, cancelComplete } = useTodo()
  const [alsoSubs, setAlsoSubs] = useState(true)
  const [files, setFiles] = useState<File[]>([])

  useEffect(() => {
    if (pendingComplete) {
      setAlsoSubs(true)
      setFiles([])
    }
  }, [pendingComplete])

  useEffect(() => {
    if (!pendingComplete) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelComplete()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pendingComplete, cancelComplete])

  if (!pendingComplete) return null
  const task = tasks.find((t) => t.id === pendingComplete.taskId)
  if (!task) return null
  const sub = pendingComplete.subtaskId
    ? task.subtasks.find((s) => s.id === pendingComplete.subtaskId)
    : null
  const whoId = sub ? (sub.assigneeId ?? task.assigneeId) : task.assigneeId
  const who = people.find((p) => p.id === whoId)
  const title = sub ? sub.title : task.title
  const openSubs = sub
    ? 0
    : task.subtasks.filter((s) => !isSubtaskDone(task, s.id, pendingComplete.dayKey)).length
  const daily = isDaily(task) && pendingComplete.dayKey

  return (
    <div className="overlay center" onClick={cancelComplete}>
      <div
        className="modal confirm"
        role="alertdialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`confirm-icon ${who ? 'info' : 'ok'}`}>
          {who ? <Eye size={26} /> : <CheckCircle2 size={26} />}
        </div>
        <h2>{who ? 'Gördün mü?' : 'Bitti mi?'}</h2>
        <p>
          {who ? (
            <>
              <strong>{who.name}</strong>, “{title}” {sub ? 'alt görevini' : 'işini'} yaptı mı?
              Kontrol edip gördüysen onayla.
            </>
          ) : (
            <>
              “{title}” {sub ? 'alt görevini' : 'işini'} bitirdin mi?
            </>
          )}
        </p>
        {daily && (
          <p className="confirm-note">
            Sadece <strong>{formatDayTitle(pendingComplete.dayKey!)}</strong> işaretlenir, diğer
            günler etkilenmez.
          </p>
        )}
        {openSubs > 0 && (
          <label className="check-row">
            <input
              type="checkbox"
              checked={alsoSubs}
              onChange={(e) => setAlsoSubs(e.target.checked)}
            />
            <span>Açık {openSubs} alt görevi de tamamla</span>
          </label>
        )}
        <div className="confirm-media">
          <span className="confirm-media-label">
            {who ? 'Kanıt olarak fotoğraf/video ekle (isteğe bağlı)' : 'Bitmiş hâlinin fotoğrafı/videosu (isteğe bağlı)'}
          </span>
          <MediaPicker files={files} onChange={setFiles} />
        </div>
        <div className="confirm-actions">
          <button className="btn btn-ghost" onClick={cancelComplete}>
            {who ? 'Henüz değil' : 'Hayır'}
          </button>
          <button className="btn btn-primary" onClick={() => confirmComplete(alsoSubs, files)} autoFocus>
            {who ? 'Gördüm, tamamlandı' : 'Evet, bitti'}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Devreden işler                                                      */
/* ------------------------------------------------------------------ */

export function CarryoverDialog() {
  const { carryoverOpen, leftovers, carryOver, dismissCarryover, people, selectTask } =
    useTodo()
  const [picked, setPicked] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (carryoverOpen) {
      // Varsayılan: kendi işlerim seçili
      setPicked(new Set(leftovers.filter((l) => !l.task.assigneeId).map((l) => l.task.id)))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [carryoverOpen])

  if (!carryoverOpen) return null

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const describe = (l: Leftover) =>
    l.kind === 'daily'
      ? `${formatDayTitle(l.dayKey)} yapılmadı · sona 1 gün eklenir`
      : `${formatDayTitle(l.dayKey)} bitmeliydi · bugüne taşınır`

  return (
    <div className="overlay" onClick={dismissCarryover}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>
            <History size={18} /> Önceki günden kalanlar
          </h2>
          <button className="icon-btn" onClick={dismissCarryover} aria-label="Kapat">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          {leftovers.length === 0 ? (
            <p className="muted">Kalan iş yok. 🎉</p>
          ) : (
            <>
              <p className="muted">
                Bugüne aktarmak istediklerini seç. Seçmediklerin olduğu yerde kalır.
              </p>
              <ul className="pick-list">
                {leftovers.map((l) => {
                  const person = people.find((p) => p.id === l.task.assigneeId)
                  return (
                    <li key={l.task.id}>
                      <label>
                        <input
                          type="checkbox"
                          checked={picked.has(l.task.id)}
                          onChange={() => toggle(l.task.id)}
                        />
                        <span className="pick-main">
                          <strong>{l.task.title}</strong>
                          <span>
                            {describe(l)}
                            {formatTimeRange(l.task) ? ` · ${formatTimeRange(l.task)}` : ''}
                          </span>
                        </span>
                        {person && <Avatar person={person} size={22} />}
                      </label>
                      <button
                        className="icon-btn sm"
                        title="Detayı aç"
                        onClick={() => selectTask(l.task.id, l.dayKey)}
                      >
                        <Play size={14} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </div>
        <div className="modal-footer">
          <button className="btn btn-ghost" onClick={dismissCarryover}>
            Şimdilik geç
          </button>
          <button
            className="btn btn-primary"
            disabled={picked.size === 0}
            onClick={() => carryOver(leftovers.filter((l) => picked.has(l.task.id)))}
          >
            Seçilenleri bugüne aktar ({picked.size})
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Kişiler                                                             */
/* ------------------------------------------------------------------ */

export function PeopleModal() {
  const { peopleOpen, setPeopleOpen, people, addPerson, updatePerson, removePerson, tasks } =
    useTodo()
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(PROJECT_COLORS[2])
  const inputRef = useRef<HTMLInputElement>(null)

  if (!peopleOpen) return null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    await addPerson(name.trim(), color)
    setName('')
    setColor(PROJECT_COLORS[(people.length + 3) % PROJECT_COLORS.length])
    inputRef.current?.focus()
  }

  return (
    <div className="overlay" onClick={() => setPeopleOpen(false)}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Kişiler</h2>
          <button className="icon-btn" onClick={() => setPeopleOpen(false)} aria-label="Kapat">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">
          <p className="muted">
            Görev verdiğin kişiler. Görevde kimseyi seçmezsen işi sen yapıyorsun.
          </p>
          <form className="person-add" onSubmit={submit}>
            <input
              ref={inputRef}
              className="field-control"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="İsim, örn. Ayşe"
              autoFocus
            />
            <div className="color-picker">
              {PROJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch sm ${color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label={c}
                />
              ))}
            </div>
            <button className="btn btn-primary" disabled={!name.trim()}>
              <UserPlus size={16} /> Ekle
            </button>
          </form>
          <ul className="people-list">
            {people.length === 0 && <li className="muted">Henüz kimse yok.</li>}
            {people.map((p) => {
              const open = tasks.filter((t) => t.assigneeId === p.id && !t.completed).length
              return (
                <li key={p.id}>
                  <Avatar person={p} size={30} />
                  <input
                    className="inline-input"
                    defaultValue={p.name}
                    onBlur={(e) => {
                      const v = e.target.value.trim()
                      if (v && v !== p.name) void updatePerson(p.id, { name: v })
                    }}
                  />
                  <span className="muted small">{open} açık</span>
                  <button
                    className="icon-btn danger sm"
                    onClick={() => {
                      if (confirm(`${p.name} silinsin mi? Görevleri sana geçer.`))
                        void removePerson(p.id)
                    }}
                    aria-label={`${p.name} sil`}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
        <div className="modal-footer">
          <button className="btn btn-primary" onClick={() => setPeopleOpen(false)}>
            Tamam
          </button>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Bildirimler                                                         */
/* ------------------------------------------------------------------ */

export function NotificationBell() {
  const {
    notifications,
    unreadCount,
    openNotification,
    markAllNotificationsRead,
    clearNotifications,
  } = useTodo()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  const iconFor = (kind: string) =>
    kind === 'due' ? (
      <BellRing size={16} />
    ) : kind === 'carryover' ? (
      <History size={16} />
    ) : kind === 'conflict' ? (
      <AlertTriangle size={16} />
    ) : kind === 'start' ? (
      <Play size={16} />
    ) : (
      <Info size={16} />
    )

  return (
    <div className="bell-wrap" ref={ref}>
      <button
        className={`icon-btn bell ${unreadCount ? 'has-unread' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label={`Bildirimler${unreadCount ? ` (${unreadCount} okunmamış)` : ''}`}
        title="Bildirimler"
      >
        <Bell size={20} />
        {unreadCount > 0 && <span className="badge">{unreadCount > 99 ? '99+' : unreadCount}</span>}
      </button>
      {open && (
        <div className="notif-panel">
          <div className="notif-head">
            <strong>Bildirimler</strong>
            <div style={{ display: 'flex', gap: 2 }}>
              <button
                className="icon-btn sm"
                onClick={markAllNotificationsRead}
                title="Tümünü okundu say"
                disabled={!unreadCount}
              >
                <CheckCheck size={16} />
              </button>
              <button
                className="icon-btn sm danger"
                onClick={clearNotifications}
                title="Temizle"
                disabled={!notifications.length}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>
          <div className="notif-list">
            {notifications.length === 0 && (
              <div className="notif-empty">
                <Bell size={22} />
                <span>Henüz bildirim yok</span>
              </div>
            )}
            {notifications.map((n) => (
              <button
                key={n.id}
                className={`notif-item ${n.read ? '' : 'unread'} kind-${n.kind}`}
                onClick={() => {
                  openNotification(n)
                  setOpen(false)
                }}
              >
                <span className="notif-icon">{iconFor(n.kind)}</span>
                <span className="notif-text">
                  <strong>{n.title}</strong>
                  <span>{n.body}</span>
                  <small>
                    {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true, locale: tr })}
                  </small>
                </span>
                {!n.read && <span className="notif-dot" />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

export function Toasts() {
  const { toasts } = useTodo()
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.tone}`}>
          {t.tone === 'warn' ? (
            <AlertTriangle size={16} />
          ) : t.tone === 'success' ? (
            <CheckCircle2 size={16} />
          ) : (
            <Info size={16} />
          )}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  )
}
