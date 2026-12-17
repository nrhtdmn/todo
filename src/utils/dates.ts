import {
  addDays,
  differenceInCalendarDays,
  format,
  isToday,
  isTomorrow,
  isYesterday,
  parseISO,
  startOfDay,
} from 'date-fns'
import { tr } from 'date-fns/locale'
import type { Task, ViewId } from '../types'
import { ME_ID } from '../types'

/* ------------------------------------------------------------------ */
/* Temel tarih yardımcıları                                            */
/* ------------------------------------------------------------------ */

export function getDuration(task: Pick<Task, 'durationDays'>): number {
  const n = task.durationDays
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(365, Math.floor(n))
}

export function keyToDate(dateKey: string): Date {
  return parseISO(`${dateKey}T12:00:00`)
}

export function dateToKey(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function shiftKey(dateKey: string, delta: number): string {
  return dateToKey(addDays(keyToDate(dateKey), delta))
}

export function formatDueDate(iso: string | null): string {
  if (!iso) return ''
  const date = parseISO(iso)
  if (isToday(date)) return 'Bugün'
  if (isTomorrow(date)) return 'Yarın'
  if (isYesterday(date)) return 'Dün'
  return format(date, 'd MMM', { locale: tr })
}

function shortDay(date: Date): string {
  if (isToday(date)) return 'Bugün'
  if (isTomorrow(date)) return 'Yarın'
  if (isYesterday(date)) return 'Dün'
  return format(date, 'd MMM', { locale: tr })
}

export function formatTaskSchedule(task: Task): string {
  if (!task.dueDate) return ''
  const days = getDuration(task)
  const start = formatDueDate(task.dueDate)
  if (days <= 1) return start
  const end = addDays(parseISO(task.dueDate), days - 1)
  return `${start} → ${shortDay(end)}`
}

export function formatFullDate(iso: string): string {
  return format(parseISO(iso), 'd MMMM yyyy', { locale: tr })
}

export function toDateInputValue(iso: string | null): string {
  if (!iso) return ''
  return format(parseISO(iso), 'yyyy-MM-dd')
}

export function fromDateInputValue(value: string): string | null {
  if (!value) return null
  return new Date(`${value}T12:00:00`).toISOString()
}

/** Local calendar day key from ISO datetime, e.g. 2026-09-28 */
export function toDateKey(iso: string): string {
  return format(parseISO(iso), 'yyyy-MM-dd')
}

export function todayKey(): string {
  return format(new Date(), 'yyyy-MM-dd')
}

export function parseDayView(view: ViewId): string | null {
  if (view === 'today') return todayKey()
  if (view.startsWith('day:')) return view.slice('day:'.length)
  return null
}

export function formatDayTitle(dateKey: string): string {
  const date = keyToDate(dateKey)
  if (isToday(date)) return 'Bugün'
  if (isTomorrow(date)) return 'Yarın'
  if (isYesterday(date)) return 'Dün'
  return format(date, 'd MMMM yyyy', { locale: tr })
}

/* ------------------------------------------------------------------ */
/* Saat yardımcıları                                                   */
/* ------------------------------------------------------------------ */

export function timeToMin(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

export function minToTime(min: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)))
  const h = Math.floor(clamped / 60)
  const m = clamped % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** Görevin gün içindeki zaman aralığı (dakika). Saat yoksa null. */
export function timeRange(task: Task): [number, number] | null {
  if (!task.startTime) return null
  const s = timeToMin(task.startTime)
  let e = task.endTime ? timeToMin(task.endTime) : s + 60
  if (e <= s) e = task.endTime ? 24 * 60 : s + 60
  return [s, Math.min(e, 24 * 60)]
}

export function formatTimeRange(task: Task): string {
  if (!task.startTime && !task.endTime) return ''
  if (task.startTime && task.endTime) return `${task.startTime}–${task.endTime}`
  if (task.startTime) return task.startTime
  return `→ ${task.endTime}`
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h && m) return `${h} sa ${m} dk`
  if (h) return `${h} saat`
  return `${m} dk`
}

/* ------------------------------------------------------------------ */
/* Görev kapsamı / gün bazlı tamamlama                                 */
/* ------------------------------------------------------------------ */

export function firstDayKey(task: Task): string | null {
  return task.dueDate ? toDateKey(task.dueDate) : null
}

export function lastDayKey(task: Task): string | null {
  const first = firstDayKey(task)
  if (!first) return null
  return shiftKey(first, getDuration(task) - 1)
}

/** Her gün ayrı yapılan (çok günlü) iş mi? */
export function isDaily(task: Task): boolean {
  return task.spanMode === 'daily' && getDuration(task) > 1 && !!task.dueDate
}

/** Task covers this calendar day (inclusive start + duration). */
export function taskCoversDateKey(task: Task, dateKey: string): boolean {
  const first = firstDayKey(task)
  if (!first) return false
  const diff = differenceInCalendarDays(keyToDate(dateKey), keyToDate(first))
  return diff >= 0 && diff < getDuration(task)
}

export function taskCoversDate(task: Task, date: Date): boolean {
  return taskCoversDateKey(task, dateToKey(date))
}

/** All day keys a task spans. */
export function taskDayKeys(task: Task): string[] {
  const first = firstDayKey(task)
  if (!first) return []
  return Array.from({ length: getDuration(task) }, (_, i) => shiftKey(first, i))
}

/** Belirli gün için tamamlanma durumu. dayKey null ise genel durum. */
export function isDoneOn(task: Task, dayKey: string | null): boolean {
  if (dayKey && isDaily(task)) return !!task.completedDays[dayKey]
  return task.completed
}

export function dailyProgress(task: Task): { done: number; total: number } {
  const keys = taskDayKeys(task)
  return {
    done: keys.filter((k) => task.completedDays[k]).length,
    total: keys.length,
  }
}

/** Görev listesinde "hangi günün" işaretleneceğine karar verir. */
export function contextDayFor(task: Task, viewDayKey: string | null): string | null {
  if (!isDaily(task)) return viewDayKey
  if (viewDayKey && taskCoversDateKey(task, viewDayKey)) return viewDayKey
  const t = todayKey()
  if (taskCoversDateKey(task, t)) return t
  return null
}

export function isSubtaskDone(
  task: Task,
  subId: string,
  dayKey: string | null,
): boolean {
  if (dayKey && isDaily(task)) return (task.subtaskDays[dayKey] ?? []).includes(subId)
  return !!task.subtasks.find((s) => s.id === subId)?.completed
}

/** Bir günün iş bitiş anı (saat yoksa gün sonu). */
export function occurrenceEnd(task: Task, dayKey: string): Date {
  const d = startOfDay(keyToDate(dayKey))
  const range = timeRange(task)
  if (!range) return addDays(d, 1)
  return new Date(d.getTime() + range[1] * 60_000)
}

export function occurrenceStart(task: Task, dayKey: string): Date | null {
  const range = timeRange(task)
  if (!range) return null
  const d = startOfDay(keyToDate(dayKey))
  return new Date(d.getTime() + range[0] * 60_000)
}

/** Tüm işin son anı. */
export function taskDeadline(task: Task): Date | null {
  const last = lastDayKey(task)
  if (!last) return null
  return occurrenceEnd(task, last)
}

export function isOverdue(task: Task, now = new Date()): boolean {
  if (task.completed) return false
  const deadline = taskDeadline(task)
  return !!deadline && deadline.getTime() <= now.getTime()
}

/** Bu gün için zamanı geçmiş ama yapılmamış mı? */
export function isOccurrenceLate(task: Task, dayKey: string, now = new Date()): boolean {
  if (isDoneOn(task, dayKey)) return false
  if (!isDaily(task)) return isOverdue(task, now)
  return occurrenceEnd(task, dayKey).getTime() <= now.getTime()
}

export function ownerOf(task: Task): string {
  return task.assigneeId ?? ME_ID
}

/* ------------------------------------------------------------------ */
/* Çakışmalar                                                          */
/* ------------------------------------------------------------------ */

export interface Occurrence {
  task: Task
  dayKey: string
}

export interface Conflict {
  a: Task
  b: Task
  dayKey: string
  /** Aynı kişi aynı saatte iki iş → gerçek çakışma. */
  sameOwner: boolean
}

export function occurrencesOnDay(tasks: Task[], dayKey: string): Occurrence[] {
  return tasks
    .filter((t) => taskCoversDateKey(t, dayKey))
    .map((task) => ({ task, dayKey }))
}

export function conflictsOnDay(tasks: Task[], dayKey: string): Conflict[] {
  const timed = occurrencesOnDay(tasks, dayKey).filter(
    (o) => timeRange(o.task) && !isDoneOn(o.task, dayKey),
  )
  const out: Conflict[] = []
  for (let i = 0; i < timed.length; i++) {
    const ra = timeRange(timed[i].task)!
    for (let j = i + 1; j < timed.length; j++) {
      const rb = timeRange(timed[j].task)!
      if (ra[0] < rb[1] && rb[0] < ra[1]) {
        out.push({
          a: timed[i].task,
          b: timed[j].task,
          dayKey,
          sameOwner: ownerOf(timed[i].task) === ownerOf(timed[j].task),
        })
      }
    }
  }
  return out
}

export function conflictsInRange(
  tasks: Task[],
  startKey: string,
  days: number,
): Conflict[] {
  const out: Conflict[] = []
  for (let i = 0; i < days; i++) out.push(...conflictsOnDay(tasks, shiftKey(startKey, i)))
  return out
}

export interface TaskConflict {
  other: Task
  firstDay: string
  days: number
  sameOwner: boolean
}

/** Bir görevin diğer görevlerle çakıştığı yerler (diğer görev başına bir satır). */
export function conflictsForTask(task: Task, tasks: Task[]): TaskConflict[] {
  if (!timeRange(task)) return []
  const map = new Map<string, TaskConflict>()
  const keys = taskDayKeys(task).slice(0, 120)
  for (const key of keys) {
    if (isDoneOn(task, key)) continue
    for (const c of conflictsOnDay(tasks, key)) {
      if (c.a.id !== task.id && c.b.id !== task.id) continue
      const other = c.a.id === task.id ? c.b : c.a
      const cur = map.get(other.id)
      if (cur) cur.days += 1
      else map.set(other.id, { other, firstDay: key, days: 1, sameOwner: c.sameOwner })
    }
  }
  return [...map.values()]
}

/* ------------------------------------------------------------------ */
/* Listeleme                                                           */
/* ------------------------------------------------------------------ */

function sortForDay(list: Task[], dayKey: string | null): Task[] {
  return list.sort((a, b) => {
    const da = isDoneOn(a, contextDayFor(a, dayKey))
    const db = isDoneOn(b, contextDayFor(b, dayKey))
    if (da !== db) return da ? 1 : -1
    const ra = timeRange(a)
    const rb = timeRange(b)
    if (ra && rb && ra[0] !== rb[0]) return ra[0] - rb[0]
    if (ra && !rb) return -1
    if (!ra && rb) return 1
    return a.order - b.order
  })
}

export function filterTasksByView(
  tasks: Task[],
  view: ViewId,
  showCompleted: boolean,
): Task[] {
  let filtered = tasks
  let dayKey: string | null = null

  switch (true) {
    case view === 'inbox':
      filtered = tasks.filter((t) => !t.projectId && !t.completed)
      break
    case view === 'today':
      dayKey = todayKey()
      filtered = tasks.filter((t) => taskCoversDateKey(t, dayKey!))
      break
    case view.startsWith('day:'): {
      dayKey = view.slice('day:'.length)
      filtered = tasks.filter((t) => taskCoversDateKey(t, dayKey!))
      break
    }
    case view === 'upcoming': {
      const tomorrow = startOfDay(addDays(new Date(), 1))
      filtered = tasks.filter((t) => {
        if (t.completed || !t.dueDate) return false
        const end = startOfDay(addDays(parseISO(t.dueDate), getDuration(t) - 1))
        return end >= tomorrow
      })
      break
    }
    case view === 'overdue':
      filtered = tasks.filter((t) => isOverdue(t))
      break
    case view === 'delegated':
      filtered = tasks.filter((t) => t.assigneeId)
      if (!showCompleted) filtered = filtered.filter((t) => !t.completed)
      break
    case view === 'completed':
      filtered = tasks.filter((t) => t.completed)
      break
    case view.startsWith('person:'): {
      const id = view.slice('person:'.length)
      filtered = tasks.filter(
        (t) => t.assigneeId === id || t.subtasks.some((s) => s.assigneeId === id),
      )
      if (!showCompleted) filtered = filtered.filter((t) => !t.completed)
      break
    }
    case view.startsWith('project:'): {
      const projectId = view.slice('project:'.length)
      filtered = tasks.filter((t) => t.projectId === projectId)
      if (!showCompleted) filtered = filtered.filter((t) => !t.completed)
      break
    }
    case view.startsWith('tag:'): {
      const tag = view.slice('tag:'.length)
      filtered = tasks.filter((t) => t.tags.includes(tag))
      if (!showCompleted) filtered = filtered.filter((t) => !t.completed)
      break
    }
    default:
      break
  }

  if (view === 'completed') {
    return filtered.sort(
      (a, b) =>
        new Date(b.completedAt ?? b.updatedAt).getTime() -
        new Date(a.completedAt ?? a.updatedAt).getTime(),
    )
  }

  if (view === 'overdue') {
    return filtered.sort(
      (a, b) => (taskDeadline(a)?.getTime() ?? 0) - (taskDeadline(b)?.getTime() ?? 0),
    )
  }

  return sortForDay([...filtered], dayKey)
}

export function getViewTitle(view: ViewId, name?: string): string {
  if (view === 'inbox') return 'Gelen Kutusu'
  if (view === 'today') return 'Bugün'
  if (view === 'upcoming') return 'Yaklaşan'
  if (view === 'completed') return 'Tamamlanan'
  if (view === 'overdue') return 'Geciken'
  if (view === 'delegated') return 'Görev verdiklerim'
  if (view === 'agenda') return 'Ajanda'
  if (view === 'stats') return 'Analiz'
  if (view.startsWith('day:')) return formatDayTitle(view.slice(4))
  if (view.startsWith('project:')) return name ?? 'Proje'
  if (view.startsWith('person:')) return name ?? 'Kişi'
  if (view.startsWith('tag:')) return `#${view.slice(4)}`
  return 'Görevler'
}

export function groupUpcoming(tasks: Task[]): { label: string; tasks: Task[] }[] {
  const groups: { label: string; tasks: Task[] }[] = []
  const today = startOfDay(new Date())

  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, i)
    const dayTasks = sortForDay(
      tasks.filter((t) => taskCoversDate(t, day)),
      dateToKey(day),
    )
    if (dayTasks.length) {
      groups.push({
        label: i === 1 ? 'Yarın' : format(day, 'EEEE, d MMM', { locale: tr }),
        tasks: dayTasks,
      })
    }
  }

  const weekEnd = addDays(today, 7)
  const later = tasks.filter((t) => {
    if (!t.dueDate) return false
    return startOfDay(parseISO(t.dueDate)) > weekEnd
  })

  if (later.length) {
    groups.push({ label: 'Daha sonra', tasks: later })
  }

  return groups
}

export function collectTags(tasks: Task[]): string[] {
  const set = new Set<string>()
  for (const t of tasks) for (const tag of t.tags) set.add(tag)
  return [...set].sort((a, b) => a.localeCompare(b, 'tr'))
}

export function searchTasks(tasks: Task[], query: string): Task[] {
  const q = query.trim().toLocaleLowerCase('tr')
  if (!q) return []
  return tasks.filter(
    (t) =>
      t.title.toLocaleLowerCase('tr').includes(q) ||
      t.notes.toLocaleLowerCase('tr').includes(q) ||
      t.tags.some((tag) => tag.toLocaleLowerCase('tr').includes(q)) ||
      t.subtasks.some((s) => s.title.toLocaleLowerCase('tr').includes(q)),
  )
}

/* ------------------------------------------------------------------ */
/* Devreden işler                                                      */
/* ------------------------------------------------------------------ */

export interface Leftover {
  task: Task
  /** single: süresi bitmiş tek iş; daily: dün yapılmamış günlük iş */
  kind: 'single' | 'daily'
  dayKey: string
}

export function findLeftovers(tasks: Task[], today = todayKey()): Leftover[] {
  const yesterday = shiftKey(today, -1)
  const out: Leftover[] = []
  for (const t of tasks) {
    if (!t.dueDate) continue
    if (isDaily(t)) {
      if (taskCoversDateKey(t, yesterday) && !t.completedDays[yesterday]) {
        out.push({ task: t, kind: 'daily', dayKey: yesterday })
      }
      continue
    }
    if (t.completed) continue
    const last = lastDayKey(t)!
    if (last < today) out.push({ task: t, kind: 'single', dayKey: last })
  }
  return out
}
