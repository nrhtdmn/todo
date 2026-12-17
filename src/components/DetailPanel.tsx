import {
  AlertTriangle,
  BellRing,
  Check,
  Info,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react'
import { format } from 'date-fns'
import { tr } from 'date-fns/locale'
import { useEffect, useMemo, useState } from 'react'
import type { Priority, SpanMode } from '../types'
import { PRIORITY_LABELS } from '../types'
import { useTodo } from '../store/TodoContext'
import {
  conflictsForTask,
  dailyProgress,
  formatDayTitle,
  formatMinutes,
  fromDateInputValue,
  getDuration,
  isDaily,
  isDoneOn,
  isOccurrenceLate,
  isSubtaskDone,
  keyToDate,
  lastDayKey,
  minToTime,
  taskDayKeys,
  timeRange,
  timeToMin,
  toDateInputValue,
  todayKey,
} from '../utils/dates'
import { differenceInCalendarDays } from 'date-fns'
import { normalizeTime } from '../utils/taskFactory'
import { AssigneeSelect, Avatar, Segmented } from './common'
import { MediaSection } from './Media'
import { ShareDialog } from './ShareDialog'

export function DetailPanel() {
  const {
    tasks,
    projects,
    people,
    now,
    selectedTaskId,
    selectedDayKey,
    selectTask,
    setSelectedTaskId,
    updateTask,
    removeTask,
    addSubtask,
    updateSubtask,
    removeSubtask,
    requestToggle,
    requestSubtaskToggle,
    personName,
  } = useTodo()

  const task = tasks.find((t) => t.id === selectedTaskId)
  const [tagInput, setTagInput] = useState('')
  const [subInput, setSubInput] = useState('')
  const [titleDraft, setTitleDraft] = useState('')
  const [startDraft, setStartDraft] = useState('')
  const [endDraft, setEndDraft] = useState('')
  const [shareOpen, setShareOpen] = useState(false)

  useEffect(() => {
    setTagInput('')
    setSubInput('')
    const current = tasks.find((t) => t.id === selectedTaskId)
    if (current) {
      setTitleDraft(current.title)
      setStartDraft(current.startTime ?? '')
      setEndDraft(current.endTime ?? '')
    }
    // Only when switching the open task — not on every tasks update
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTaskId])

  const conflicts = useMemo(
    () => (task ? conflictsForTask(task, tasks) : []),
    [task, tasks],
  )

  if (!task) return null

  const daily = isDaily(task)
  const dayKey = daily ? selectedDayKey : null
  const done = isDoneOn(task, dayKey)
  const late = !done && isOccurrenceLate(task, dayKey ?? todayKey(), now) && !!task.dueDate
  const assignee = people.find((p) => p.id === task.assigneeId)
  const duration = getDuration(task)
  const range = timeRange(task)

  const addTag = () => {
    const tag = tagInput.trim().replace(/^#/, '').toLocaleLowerCase('tr')
    if (!tag || task.tags.includes(tag)) return
    void updateTask(task.id, { tags: [...task.tags, tag] })
    setTagInput('')
  }

  const commitTitle = () => {
    const next = titleDraft.trim() || task.title
    if (next !== task.title) void updateTask(task.id, { title: next })
    setTitleDraft(next)
  }

  const commitTimes = (s = startDraft, e = endDraft) => {
    const start = normalizeTime(s)
    const end = normalizeTime(e)
    if (start === task.startTime && end === task.endTime) return
    const patch: Parameters<typeof updateTask>[1] = { startTime: start, endTime: end }
    if ((start || end) && !task.dueDate) patch.dueDate = fromDateInputValue(todayKey())
    void updateTask(task.id, patch)
  }

  const setQuickDuration = (minutes: number) => {
    const base = normalizeTime(startDraft) ?? minToTime(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15)
    const end = minToTime(Math.min(timeToMin(base) + minutes, 23 * 60 + 59))
    setStartDraft(base)
    setEndDraft(end)
    commitTimes(base, end)
  }

  const setEndDate = (value: string) => {
    if (!value || !task.dueDate) return
    const diff = differenceInCalendarDays(keyToDate(value), keyToDate(toDateInputValue(task.dueDate)))
    void updateTask(task.id, { durationDays: Math.max(1, diff + 1) })
  }

  const saveAndClose = () => {
    commitTitle()
    commitTimes()
    setSelectedTaskId(null)
  }

  const progress = daily ? dailyProgress(task) : null

  return (
    <aside className="detail-panel">
      <div className="detail-header">
        <span className="eyebrow">Görev detayı</span>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            className="icon-btn"
            onClick={() => {
              commitTitle()
              setShareOpen(true)
            }}
            aria-label="Paylaş"
            title="Paylaş (WhatsApp, BiP…)"
          >
            <Share2 size={18} />
          </button>
          <button
            className="icon-btn danger"
            onClick={() => {
              if (confirm('Görev silinsin mi?')) void removeTask(task.id)
            }}
            aria-label="Sil"
          >
            <Trash2 size={18} />
          </button>
          <button className="icon-btn" onClick={saveAndClose} aria-label="Kapat">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="detail-body">
        <textarea
          id="task-title"
          className="detail-title"
          rows={2}
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          placeholder="Görev başlığı…"
          aria-label="Başlık"
        />

        {late && (
          <div className="banner danger">
            <BellRing size={18} />
            <div style={{ flex: 1 }}>
              <strong>Süre doldu.</strong>{' '}
              {assignee
                ? `${assignee.name} bu işi yaptı mı? Gördüysen onayla.`
                : 'Bu işi bitirdin mi?'}
            </div>
          </div>
        )}

        <button
          type="button"
          className={`status-btn ${done ? 'done' : ''}`}
          onClick={() => requestToggle(task.id, dayKey)}
          disabled={daily && !dayKey}
        >
          <span className={`check ${done ? 'done' : ''}`}>
            {done && <Check size={14} strokeWidth={3} />}
          </span>
          <span style={{ flex: 1, textAlign: 'left' }}>
            {done
              ? daily
                ? `${formatDayTitle(dayKey!)} tamamlandı`
                : 'Tamamlandı'
              : daily
                ? dayKey
                  ? `${formatDayTitle(dayKey)} için tamamla`
                  : 'Aşağıdan bir gün seç'
                : assignee
                  ? `${assignee.name} yaptı — gördüm, tamamla`
                  : 'Bitti olarak işaretle'}
          </span>
          {done && <span className="status-undo">Geri al</span>}
        </button>

        <div className="field">
          <label className="field-label" htmlFor="assignee">
            Kim yapacak
          </label>
          <div className="assignee-row">
            <Avatar person={assignee} size={30} />
            <AssigneeSelect
              id="assignee"
              value={task.assigneeId}
              onChange={(id) => void updateTask(task.id, { assigneeId: id })}
            />
          </div>
          <span className="field-hint">Kimseyi seçmezsen işi sen yapıyorsun.</span>
        </div>

        <div className="field-group">
          <span className="field-label">Zaman</span>
          <div className="field-grid">
            <label className="field">
              <span className="field-sub">Başlangıç günü</span>
              <input
                type="date"
                value={toDateInputValue(task.dueDate)}
                onChange={(e) =>
                  void updateTask(task.id, { dueDate: fromDateInputValue(e.target.value) })
                }
              />
            </label>
            <label className="field">
              <span className="field-sub">Bitiş günü</span>
              <input
                type="date"
                disabled={!task.dueDate}
                min={toDateInputValue(task.dueDate)}
                value={task.dueDate ? lastDayKey(task)! : ''}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </label>
            <label className="field">
              <span className="field-sub">Başlangıç saati</span>
              <input
                type="time"
                value={startDraft}
                onChange={(e) => setStartDraft(e.target.value)}
                onBlur={() => commitTimes()}
              />
            </label>
            <label className="field">
              <span className="field-sub">Bitiş saati</span>
              <input
                type="time"
                value={endDraft}
                onChange={(e) => setEndDraft(e.target.value)}
                onBlur={() => commitTimes()}
              />
            </label>
          </div>
          <div className="quick-durations">
            {[30, 60, 120, 180].map((m) => (
              <button
                key={m}
                type="button"
                className="pill"
                onClick={() => setQuickDuration(m)}
              >
                {formatMinutes(m)}
              </button>
            ))}
            {(task.startTime || task.endTime) && (
              <button
                type="button"
                className="pill ghost"
                onClick={() => {
                  setStartDraft('')
                  setEndDraft('')
                  void updateTask(task.id, { startTime: null, endTime: null })
                }}
              >
                Saati kaldır
              </button>
            )}
          </div>
          <span className="field-hint">
            {task.dueDate ? `${duration} gün` : 'Tarih yok'}
            {range ? ` · günde ${formatMinutes(range[1] - range[0])}` : ''}
            {' · tüm alanlar isteğe bağlı'}
          </span>
        </div>

        {duration > 1 && (
          <div className="field">
            <span className="field-label">{duration} günlük iş türü</span>
            <Segmented<SpanMode>
              value={task.spanMode}
              onChange={(m) => {
                void updateTask(task.id, { spanMode: m })
                if (m === 'daily') selectTask(task.id, selectedDayKey)
              }}
              options={[
                { value: 'single', label: 'Tek iş' },
                { value: 'daily', label: 'Her gün ayrı' },
              ]}
            />
            <span className="field-hint">
              {task.spanMode === 'daily'
                ? 'Her gün ayrı işaretlenir; bir günü bitirmek diğer günleri etkilemez.'
                : 'Tek bir iş: erken bitirirsen kalan günlere gerek kalmaz.'}
            </span>
          </div>
        )}

        {daily && progress && (
          <div className="field">
            <span className="field-label">
              Günler · {progress.done}/{progress.total}
            </span>
            <div className="day-grid">
              {taskDayKeys(task).map((k) => {
                const d = keyToDate(k)
                const isDone = !!task.completedDays[k]
                const isLate = !isDone && isOccurrenceLate(task, k, now)
                return (
                  <button
                    key={k}
                    type="button"
                    className={[
                      'day-cell',
                      isDone ? 'done' : '',
                      isLate ? 'late' : '',
                      k === dayKey ? 'active' : '',
                      k === todayKey() ? 'today' : '',
                    ].join(' ')}
                    onClick={() => selectTask(task.id, k)}
                    title={format(d, 'd MMMM EEEE', { locale: tr })}
                  >
                    <span className="day-cell-dow">{format(d, 'EEEEEE', { locale: tr })}</span>
                    <span className="day-cell-num">{format(d, 'd')}</span>
                    {isDone && <Check size={10} strokeWidth={3} />}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {conflicts.length > 0 && (
          <div className="field">
            <span className="field-label">Aynı saatteki işler</span>
            <ul className="conflict-list">
              {conflicts.map((c) => (
                <li key={c.other.id} className={c.sameOwner ? 'own' : 'other'}>
                  {c.sameOwner ? <AlertTriangle size={14} /> : <Info size={14} />}
                  <button type="button" onClick={() => selectTask(c.other.id, c.firstDay)}>
                    <strong>{c.other.title}</strong>
                    <span>
                      {formatDayTitle(c.firstDay)}
                      {c.days > 1 ? ` (+${c.days - 1} gün)` : ''} ·{' '}
                      {c.other.startTime}
                      {c.other.endTime ? `–${c.other.endTime}` : ''} ·{' '}
                      {c.sameOwner ? 'çakışıyor' : `${personName(c.other.assigneeId)} yapıyor`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <span className="field-hint">Çakışmalar engellenmez, sadece bilgi verilir.</span>
          </div>
        )}

        <div className="field">
          <span className="field-label">Öncelik</span>
          <div className="priority-grid">
            {(Object.keys(PRIORITY_LABELS) as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                data-p={p}
                className={`priority-btn ${task.priority === p ? 'active' : ''}`}
                onClick={() => void updateTask(task.id, { priority: p })}
              >
                {PRIORITY_LABELS[p]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="project">
            Proje
          </label>
          <select
            id="project"
            className="field-control"
            value={task.projectId ?? ''}
            onChange={(e) =>
              void updateTask(task.id, { projectId: e.target.value || null })
            }
          >
            <option value="">Gelen Kutusu</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <span className="field-label">
            Alt görevler{daily && dayKey ? ` · ${formatDayTitle(dayKey)}` : ''}
          </span>
          <ul className="subtask-list">
            {task.subtasks.map((s) => {
              const sDone = isSubtaskDone(task, s.id, dayKey)
              const sPerson = people.find((p) => p.id === (s.assigneeId ?? task.assigneeId))
              return (
                <li key={s.id} className={`subtask-item ${sDone ? 'done' : ''}`}>
                  <button
                    className={`check sm ${sDone ? 'done' : ''}`}
                    onClick={() => requestSubtaskToggle(task.id, s.id, dayKey)}
                    disabled={daily && !dayKey}
                    aria-label={sDone ? 'Geri al' : 'Tamamla'}
                  >
                    {sDone && <Check size={12} strokeWidth={3} />}
                  </button>
                  <span className="subtask-title">{s.title}</span>
                  {people.length > 0 && (
                    <AssigneeSelect
                      className="mini-select"
                      value={s.assigneeId}
                      inheritLabel={task.assigneeId ? `${personName(task.assigneeId)} (ana)` : 'Ben'}
                      onChange={(id) => updateSubtask(task.id, s.id, { assigneeId: id })}
                    />
                  )}
                  {people.length === 0 && sPerson && <Avatar person={sPerson} size={18} />}
                  <button
                    className="icon-btn sm"
                    onClick={() => void removeSubtask(task.id, s.id)}
                    aria-label="Alt görevi sil"
                  >
                    <X size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="subtask-add">
            <input
              type="text"
              value={subInput}
              placeholder="Alt görev ekle…"
              onChange={(e) => setSubInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (subInput.trim()) {
                    void addSubtask(task.id, subInput.trim())
                    setSubInput('')
                  }
                }
              }}
            />
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                if (subInput.trim()) {
                  void addSubtask(task.id, subInput.trim())
                  setSubInput('')
                }
              }}
              aria-label="Alt görev ekle"
            >
              <Plus size={16} />
            </button>
          </div>
        </div>

        <div className="field">
          <label className="field-label" htmlFor="notes">
            Notlar
          </label>
          <textarea
            id="notes"
            value={task.notes}
            placeholder="Detaylar, bağlantılar…"
            onChange={(e) => void updateTask(task.id, { notes: e.target.value })}
          />
        </div>

        <MediaSection
          taskId={task.id}
          stage="task"
          dayKey={null}
          title="Fotoğraf & video"
          hint="Göreve dair fotoğraf veya video ekle. Sürükleyip bırakabilirsin."
        />

        <MediaSection
          taskId={task.id}
          stage="completion"
          dayKey={dayKey}
          title={daily && dayKey ? `Bitiş kanıtı · ${formatDayTitle(dayKey)}` : 'Bitiş kanıtı'}
          hint={
            done
              ? 'İş bittiğinde çekilen fotoğraf/videolar.'
              : 'Bitirirken onay penceresinden de ekleyebilirsin.'
          }
        />

        <div className="field">
          <span className="field-label">Etiketler</span>
          <div className="tag-list">
            {task.tags.map((tag) => (
              <span key={tag} className="tag-chip">
                #{tag}
                <button
                  type="button"
                  aria-label={`${tag} kaldır`}
                  onClick={() =>
                    void updateTask(task.id, { tags: task.tags.filter((t) => t !== tag) })
                  }
                >
                  <X size={12} />
                </button>
              </span>
            ))}
          </div>
          <div className="subtask-add">
            <input
              type="text"
              value={tagInput}
              placeholder="etiket ekle"
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addTag()
                }
              }}
            />
            <button type="button" className="btn btn-ghost" onClick={addTag} aria-label="Etiket ekle">
              <Plus size={16} />
            </button>
          </div>
        </div>

        {task.completed && task.completedAt && (
          <p className="field-hint">
            {format(new Date(task.completedAt), 'd MMMM HH:mm', { locale: tr })} tarihinde{' '}
            {personName(task.completedBy)} tamamladı.
          </p>
        )}
      </div>

      {shareOpen && (
        <ShareDialog taskId={task.id} dayKey={dayKey} onClose={() => setShareOpen(false)} />
      )}

      <div className="detail-footer">
        <button type="button" className="btn btn-primary btn-block" onClick={saveAndClose}>
          Kaydet
        </button>
      </div>
    </aside>
  )
}
