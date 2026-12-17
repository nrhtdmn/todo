import {
  AlertTriangle,
  CalendarDays,
  Check,
  Clock,
  Flag,
  GripVertical,
  Hash,
  History,
  Image as ImageIcon,
  Info,
  ListChecks,
  Repeat,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMemo, useState, type FormEvent } from 'react'
import type { SpanMode, Task } from '../types'
import { PRIORITY_LABELS } from '../types'
import { useTodo } from '../store/TodoContext'
import {
  conflictsOnDay,
  contextDayFor,
  dailyProgress,
  filterTasksByView,
  formatTaskSchedule,
  formatTimeRange,
  fromDateInputValue,
  getDuration,
  getViewTitle,
  groupUpcoming,
  isDaily,
  isDoneOn,
  isOccurrenceLate,
  isOverdue,
  isSubtaskDone,
  parseDayView,
  todayKey,
} from '../utils/dates'
import { normalizeTime } from '../utils/taskFactory'
import { AssigneeSelect, Avatar, Segmented } from './common'

export function QuickAdd() {
  const { addTask, view } = useTodo()
  const viewDay = parseDayView(view)
  const [value, setValue] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [date, setDate] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [days, setDays] = useState('')
  const [mode, setMode] = useState<SpanMode>('single')
  const [assignee, setAssignee] = useState<string | null>(
    view.startsWith('person:') ? view.slice(7) : null,
  )

  const effectiveDate = date || viewDay || ''
  const dayCount = Math.max(1, Math.min(365, Number(days) || 1))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const title = value.trim()
    if (!title) return
    const extras: Partial<Task> = {}
    if (expanded) {
      if (date) extras.dueDate = fromDateInputValue(date)
      const s = normalizeTime(start)
      const en = normalizeTime(end)
      if ((s || en) && !effectiveDate) extras.dueDate = fromDateInputValue(todayKey())
      extras.startTime = s
      extras.endTime = en
      extras.durationDays = dayCount
      extras.spanMode = dayCount > 1 ? mode : 'single'
      extras.assigneeId = assignee
    }
    await addTask(title, extras)
    setValue('')
    setStart('')
    setEnd('')
  }

  if (view === 'completed') return null

  return (
    <form className={`quick-add ${expanded ? 'expanded' : ''}`} onSubmit={submit}>
      <div className="quick-add-row">
        <Sparkles size={18} className="quick-add-icon" />
        <input
          id="quick-add-input"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Yeni görev ekle…"
          autoComplete="off"
        />
        <div className="hint-keys">
          <kbd className="kbd">N</kbd>
        </div>
        <button
          type="button"
          className={`icon-btn ${expanded ? 'active' : ''}`}
          onClick={() => setExpanded((x) => !x)}
          title="Tarih, saat, kişi…"
          aria-label="Ayrıntılar"
          aria-expanded={expanded}
        >
          <SlidersHorizontal size={17} />
        </button>
        <button type="submit" className="btn btn-primary" disabled={!value.trim()}>
          Ekle
        </button>
      </div>

      {expanded && (
        <div className="quick-add-options">
          <label className="qa-field">
            <span>Gün</span>
            <input
              type="date"
              value={effectiveDate}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="qa-field">
            <span>Başlangıç</span>
            <input type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="qa-field">
            <span>Bitiş</span>
            <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="qa-field narrow">
            <span>Gün sayısı</span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="1"
              value={days}
              onChange={(e) => setDays(e.target.value.replace(/[^\d]/g, ''))}
            />
          </label>
          <label className="qa-field">
            <span>Kim yapacak</span>
            <AssigneeSelect value={assignee} onChange={setAssignee} />
          </label>
          {dayCount > 1 && (
            <div className="qa-field wide">
              <span>{dayCount} günlük iş nasıl?</span>
              <Segmented<SpanMode>
                size="sm"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'single', label: 'Tek iş (bitince biter)' },
                  { value: 'daily', label: 'Her gün ayrı yapılır' },
                ]}
              />
            </div>
          )}
          <p className="qa-hint">Hepsi isteğe bağlı. Kişi seçmezsen işi sen yapıyorsun.</p>
        </div>
      )}
    </form>
  )
}

interface RowFlags {
  conflict?: 'own' | 'other'
}

function TaskRow({
  task,
  viewDay,
  flags,
}: {
  task: Task
  viewDay: string | null
  flags?: RowFlags
}) {
  const { projects, people, selectedTaskId, selectTask, requestToggle, now, attachments } =
    useTodo()
  const mediaCount = attachments.filter((a) => a.taskId === task.id).length
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: task.id })

  const dayKey = contextDayFor(task, viewDay)
  const done = isDoneOn(task, dayKey)
  const project = projects.find((p) => p.id === task.projectId)
  const assignee = people.find((p) => p.id === task.assigneeId)
  const late =
    !done && (dayKey ? isOccurrenceLate(task, dayKey, now) : isOverdue(task, now))
  const daily = isDaily(task)
  const progress = daily ? dailyProgress(task) : null
  const duration = getDuration(task)
  const time = formatTimeRange(task)
  const subDone = task.subtasks.filter((s) => isSubtaskDone(task, s.id, dayKey)).length

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={[
        'task-item',
        selectedTaskId === task.id ? 'selected' : '',
        done ? 'completed' : '',
        isDragging ? 'dragging' : '',
        late ? 'late' : '',
        `prio-${task.priority}`,
      ].join(' ')}
    >
      <button
        className="drag-handle"
        {...attributes}
        {...listeners}
        aria-label="Sürükle"
        tabIndex={-1}
      >
        <GripVertical size={16} />
      </button>

      <button
        className={`check ${done ? 'done' : ''} ${daily && !dayKey ? 'disabled' : ''}`}
        onClick={() => requestToggle(task.id, dayKey)}
        aria-label={done ? 'Tamamlanmadı işaretle' : 'Tamamla'}
        title={daily && dayKey ? `${dayKey} gününü işaretle` : undefined}
      >
        {done && <Check size={14} strokeWidth={3} />}
      </button>

      <button className="task-body" onClick={() => selectTask(task.id, dayKey)}>
        <div className="task-title-row">
          {time && <span className="task-time">{time}</span>}
          <span className="task-title">{task.title}</span>
        </div>
        <div className="task-meta">
          {late && (
            <span className="chip overdue">
              <Clock size={11} />
              Süre doldu
            </span>
          )}
          {flags?.conflict === 'own' && (
            <span className="chip warn" title="Aynı saatte başka bir işin var">
              <AlertTriangle size={11} />
              Çakışma
            </span>
          )}
          {flags?.conflict === 'other' && (
            <span className="chip info" title="Aynı saatte başkasına verilmiş iş var">
              <Info size={11} />
              Aynı saatte başka iş
            </span>
          )}
          {assignee && (
            <span className="chip person" style={{ ['--pc' as string]: assignee.color }}>
              <Avatar person={assignee} size={14} />
              {assignee.name}
            </span>
          )}
          {task.priority !== 'medium' && (
            <span className={`chip priority-${task.priority}`}>
              <Flag size={11} />
              {PRIORITY_LABELS[task.priority]}
            </span>
          )}
          {task.dueDate && !viewDay && (
            <span className="chip">
              <CalendarDays size={11} />
              {formatTaskSchedule(task)}
            </span>
          )}
          {duration > 1 && viewDay && !daily && (
            <span className="chip">
              <CalendarDays size={11} />
              {formatTaskSchedule(task)}
            </span>
          )}
          {progress && (
            <span className="chip accent" title="Her gün ayrı yapılan iş">
              <Repeat size={11} />
              Her gün · {progress.done}/{progress.total}
            </span>
          )}
          {project && (
            <span className="chip">
              <span className="dot" style={{ background: project.color, width: 6, height: 6 }} />
              {project.name}
            </span>
          )}
          {task.tags.map((tag) => (
            <span key={tag} className="chip">
              <Hash size={11} />
              {tag}
            </span>
          ))}
          {task.subtasks.length > 0 && (
            <span className="chip">
              <ListChecks size={11} />
              {subDone}/{task.subtasks.length}
            </span>
          )}
          {mediaCount > 0 && (
            <span className="chip" title="Fotoğraf / video">
              <ImageIcon size={11} />
              {mediaCount}
            </span>
          )}
        </div>
      </button>
    </li>
  )
}

function SortableList({
  tasks,
  viewDay,
  flags,
}: {
  tasks: Task[]
  viewDay: string | null
  flags?: Map<string, RowFlags>
}) {
  const { reorderTasks } = useTodo()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const ids = tasks.map((t) => t.id)
    const oldIndex = ids.indexOf(String(active.id))
    const newIndex = ids.indexOf(String(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    void reorderTasks(arrayMove(ids, oldIndex, newIndex))
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
        <ul className="task-list">
          {tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              viewDay={viewDay}
              flags={flags?.get(task.id)}
            />
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

function LeftoverBanner() {
  const { leftovers, setCarryoverOpen } = useTodo()
  if (!leftovers.length) return null
  return (
    <div className="banner warn">
      <History size={18} />
      <div style={{ flex: 1 }}>
        <strong>Önceki günden kalan {leftovers.length} iş var.</strong>
        <span> İstersen bugüne aktar.</span>
      </div>
      <button className="btn btn-ghost btn-sm" onClick={() => setCarryoverOpen(true)}>
        Gözden geçir
      </button>
    </div>
  )
}

export function TaskBoard() {
  const { tasks, view, settings, projects, people } = useTodo()
  const viewDay = parseDayView(view)

  const filtered = useMemo(
    () => filterTasksByView(tasks, view, settings.showCompleted),
    [tasks, view, settings.showCompleted],
  )

  const flags = useMemo(() => {
    if (!viewDay) return undefined
    const map = new Map<string, RowFlags>()
    for (const c of conflictsOnDay(tasks, viewDay)) {
      for (const t of [c.a, c.b]) {
        const cur = map.get(t.id)
        if (c.sameOwner) map.set(t.id, { conflict: 'own' })
        else if (!cur) map.set(t.id, { conflict: 'other' })
      }
    }
    return map
  }, [tasks, viewDay])

  const name = view.startsWith('project:')
    ? projects.find((p) => p.id === view.slice(8))?.name
    : view.startsWith('person:')
      ? people.find((p) => p.id === view.slice(7))?.name
      : undefined

  const banner = (view === 'today' || view === 'overdue') && <LeftoverBanner />

  if (filtered.length === 0) {
    return (
      <>
        {banner}
        <div className="empty">
          <div className="empty-icon">
            <Check size={26} />
          </div>
          <h3>{view === 'overdue' ? 'Geciken iş yok' : 'Burada henüz bir şey yok'}</h3>
          <p>
            {view === 'overdue'
              ? 'Harika, her şey zamanında.'
              : `${getViewTitle(view, name)} görünümüne hızlı ekleme ile görev ekleyebilirsin.`}
          </p>
        </div>
      </>
    )
  }

  if (view === 'upcoming') {
    const groups = groupUpcoming(filtered)
    return (
      <div>
        {groups.map((g) => (
          <div key={g.label}>
            <div className="task-group-label">{g.label}</div>
            <SortableList tasks={g.tasks} viewDay={null} />
          </div>
        ))}
      </div>
    )
  }

  if (viewDay) {
    const timed = filtered.filter((t) => t.startTime)
    const untimed = filtered.filter((t) => !t.startTime)
    return (
      <>
        {banner}
        {timed.length > 0 && (
          <>
            <div className="task-group-label">Saatli</div>
            <SortableList tasks={timed} viewDay={viewDay} flags={flags} />
          </>
        )}
        {untimed.length > 0 && (
          <>
            {timed.length > 0 && <div className="task-group-label">Gün içinde</div>}
            <SortableList tasks={untimed} viewDay={viewDay} flags={flags} />
          </>
        )}
      </>
    )
  }

  return (
    <>
      {banner}
      <SortableList tasks={filtered} viewDay={null} />
    </>
  )
}
