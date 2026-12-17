import {
  addMonths,
  addYears,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  isSameMonth,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from 'date-fns'
import { tr } from 'date-fns/locale'
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Info, Repeat } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Task } from '../types'
import { useTodo } from '../store/TodoContext'
import {
  conflictsOnDay,
  dateToKey,
  formatDayTitle,
  formatTimeRange,
  isDaily,
  isDoneOn,
  isOccurrenceLate,
  keyToDate,
  occurrencesOnDay,
  shiftKey,
  timeRange,
  todayKey,
  type Conflict,
} from '../utils/dates'
import { Avatar, Segmented } from './common'

type Mode = 'hour' | 'day' | 'week' | 'month' | 'year'

const HOUR_PX = 52
const MODE_KEY = 'odak-agenda-mode'

function rangeFor(mode: Mode, cursor: string): string[] {
  const d = keyToDate(cursor)
  let start: Date
  let end: Date
  switch (mode) {
    case 'week':
      start = startOfWeek(d, { weekStartsOn: 1 })
      end = endOfWeek(d, { weekStartsOn: 1 })
      break
    case 'month':
      start = startOfMonth(d)
      end = endOfMonth(d)
      break
    case 'year':
      start = startOfYear(d)
      end = endOfYear(d)
      break
    default:
      return [cursor]
  }
  return eachDayOfInterval({ start, end }).map(dateToKey)
}

function useTaskColor() {
  const { people, projects } = useTodo()
  return (t: Task) =>
    people.find((p) => p.id === t.assigneeId)?.color ??
    projects.find((p) => p.id === t.projectId)?.color ??
    'var(--accent)'
}

/** Çakışan blokları yan yana dizmek için şerit hesabı. */
function layoutDay(tasks: Task[]) {
  const items = tasks
    .map((t) => ({ t, r: timeRange(t)! }))
    .sort((a, b) => a.r[0] - b.r[0] || b.r[1] - a.r[1])
  const out: { t: Task; r: [number, number]; lane: number; lanes: number }[] = []
  let cluster: typeof out = []
  let clusterEnd = -1
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1))
    for (const c of cluster) c.lanes = lanes
    out.push(...cluster)
    cluster = []
  }
  for (const it of items) {
    if (it.r[0] >= clusterEnd && cluster.length) flush()
    const used = new Set(cluster.filter((c) => c.r[1] > it.r[0]).map((c) => c.lane))
    let lane = 0
    while (used.has(lane)) lane++
    cluster.push({ ...it, lane, lanes: 1 })
    clusterEnd = Math.max(clusterEnd, it.r[1])
  }
  if (cluster.length) flush()
  return out
}

function conflictIds(conflicts: Conflict[]) {
  const own = new Set<string>()
  const other = new Set<string>()
  for (const c of conflicts) {
    for (const t of [c.a, c.b]) {
      const key = `${c.dayKey}|${t.id}`
      if (c.sameOwner) own.add(key)
      else other.add(key)
    }
  }
  return { own, other }
}

export function Agenda() {
  const { tasks } = useTodo()
  const [mode, setMode] = useState<Mode>(
    () => (localStorage.getItem(MODE_KEY) as Mode | null) ?? 'week',
  )
  const [cursor, setCursor] = useState(todayKey())

  useEffect(() => {
    localStorage.setItem(MODE_KEY, mode)
  }, [mode])

  const days = useMemo(() => rangeFor(mode, cursor), [mode, cursor])
  const conflicts = useMemo(
    () => days.flatMap((k) => conflictsOnDay(tasks, k)),
    [tasks, days],
  )
  const ids = useMemo(() => conflictIds(conflicts), [conflicts])

  const move = (delta: number) => {
    const d = keyToDate(cursor)
    if (mode === 'hour' || mode === 'day') setCursor(shiftKey(cursor, delta))
    else if (mode === 'week') setCursor(shiftKey(cursor, delta * 7))
    else if (mode === 'month') setCursor(dateToKey(addMonths(d, delta)))
    else setCursor(dateToKey(addYears(d, delta)))
  }

  const openDay = (key: string) => {
    setCursor(key)
    setMode('hour')
  }

  const title = (() => {
    const d = keyToDate(cursor)
    if (mode === 'hour' || mode === 'day')
      return `${formatDayTitle(cursor)} · ${format(d, 'EEEE', { locale: tr })}`
    if (mode === 'week') {
      const s = keyToDate(days[0])
      const e = keyToDate(days[6])
      return isSameMonth(s, e)
        ? `${format(s, 'd')}–${format(e, 'd MMMM yyyy', { locale: tr })}`
        : `${format(s, 'd MMM', { locale: tr })} – ${format(e, 'd MMM yyyy', { locale: tr })}`
    }
    if (mode === 'month') return format(d, 'LLLL yyyy', { locale: tr })
    return format(d, 'yyyy')
  })()

  const own = conflicts.filter((c) => c.sameOwner)
  const other = conflicts.filter((c) => !c.sameOwner)

  return (
    <div className="agenda">
      <div className="agenda-toolbar">
        <Segmented<Mode>
          value={mode}
          onChange={setMode}
          options={[
            { value: 'hour', label: 'Saatlik' },
            { value: 'day', label: 'Günlük' },
            { value: 'week', label: 'Haftalık' },
            { value: 'month', label: 'Aylık' },
            { value: 'year', label: 'Yıllık' },
          ]}
        />
        <div className="agenda-nav">
          <button className="icon-btn" onClick={() => move(-1)} aria-label="Önceki">
            <ChevronLeft size={20} />
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setCursor(todayKey())}>
            Bugün
          </button>
          <button className="icon-btn" onClick={() => move(1)} aria-label="Sonraki">
            <ChevronRight size={20} />
          </button>
          <h2 className="agenda-title">{title}</h2>
        </div>
      </div>

      {(own.length > 0 || other.length > 0) && (
        <ConflictSummary own={own} other={other} />
      )}

      {mode === 'hour' && <TimeGrid days={days} ids={ids} />}
      {mode === 'week' && <TimeGrid days={days} ids={ids} onDayClick={openDay} />}
      {mode === 'day' && <DayList dayKey={cursor} ids={ids} />}
      {mode === 'month' && <MonthGrid cursor={cursor} ids={ids} onDayClick={openDay} />}
      {mode === 'year' && <YearGrid cursor={cursor} ids={ids} onDayClick={openDay} />}
    </div>
  )
}

function ConflictSummary({ own, other }: { own: Conflict[]; other: Conflict[] }) {
  const { selectTask, personName } = useTodo()
  const [open, setOpen] = useState(false)
  return (
    <div className={`conflict-summary ${own.length ? 'own' : 'other'}`}>
      <button className="conflict-summary-head" onClick={() => setOpen((o) => !o)}>
        {own.length ? <AlertTriangle size={16} /> : <Info size={16} />}
        <span>
          {own.length > 0 && <strong>{own.length} çakışma</strong>}
          {own.length > 0 && other.length > 0 && ' · '}
          {other.length > 0 && `${other.length} kez başkasıyla aynı saat`}
        </span>
        <span className="muted small">{open ? 'Gizle' : 'Göster'}</span>
      </button>
      {open && (
        <ul>
          {[...own, ...other].slice(0, 40).map((c, i) => (
            <li key={i} className={c.sameOwner ? 'own' : 'other'}>
              <span className="muted small">{formatDayTitle(c.dayKey)}</span>
              <button onClick={() => selectTask(c.a.id, c.dayKey)}>
                {c.a.startTime} {c.a.title}
              </button>
              <span>↔</span>
              <button onClick={() => selectTask(c.b.id, c.dayKey)}>
                {c.b.startTime} {c.b.title}
              </button>
              {!c.sameOwner && (
                <span className="muted small">
                  ({personName(c.a.assigneeId)} / {personName(c.b.assigneeId)})
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function TimeGrid({
  days,
  ids,
  onDayClick,
}: {
  days: string[]
  ids: { own: Set<string>; other: Set<string> }
  onDayClick?: (key: string) => void
}) {
  const { tasks, selectTask, people, now } = useTodo()
  const color = useTaskColor()
  const scrollRef = useRef<HTMLDivElement>(null)
  const today = todayKey()

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const hour = days.includes(today) ? Math.max(0, now.getHours() - 1) : 7
    el.scrollTop = hour * HOUR_PX
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days.join()])

  const perDay = days.map((k) => {
    const occ = occurrencesOnDay(tasks, k)
    return {
      key: k,
      allDay: occ.filter((o) => !timeRange(o.task)).map((o) => o.task),
      timed: layoutDay(occ.filter((o) => timeRange(o.task)).map((o) => o.task)),
    }
  })

  const nowMin = now.getHours() * 60 + now.getMinutes()

  return (
    <div className={`timegrid ${days.length > 1 ? 'multi' : 'single'}`}>
      <div className="tg-head" style={{ ['--cols' as string]: days.length }}>
        <div className="tg-gutter" />
        {perDay.map((d) => {
          const date = keyToDate(d.key)
          return (
            <div key={d.key} className={`tg-day-head ${d.key === today ? 'today' : ''}`}>
              {days.length > 1 ? (
                <button onClick={() => onDayClick?.(d.key)}>
                  <span>{format(date, 'EEE', { locale: tr })}</span>
                  <strong>{format(date, 'd')}</strong>
                </button>
              ) : (
                <span className="muted small">Tüm gün</span>
              )}
            </div>
          )
        })}
      </div>
      <div className="tg-allday" style={{ ['--cols' as string]: days.length }}>
        <div className="tg-gutter small muted">{days.length > 1 ? 'Tüm gün' : ''}</div>
        {perDay.map((d) => (
          <div key={d.key} className="tg-allday-cell">
            {d.allDay.map((t) => (
              <button
                key={t.id}
                className={`ag-chip ${isDoneOn(t, d.key) ? 'done' : ''}`}
                style={{ ['--c' as string]: color(t) }}
                onClick={() => selectTask(t.id, d.key)}
                title={t.title}
              >
                {isDaily(t) && <Repeat size={10} />}
                {t.title}
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="tg-scroll" ref={scrollRef}>
        <div
          className="tg-body"
          style={{ ['--cols' as string]: days.length, height: 24 * HOUR_PX }}
        >
          <div className="tg-gutter hours">
            {Array.from({ length: 24 }, (_, h) => (
              <span key={h} style={{ top: h * HOUR_PX }}>
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          {perDay.map((d) => (
            <div key={d.key} className={`tg-col ${d.key === today ? 'today' : ''}`}>
              {Array.from({ length: 24 }, (_, h) => (
                <div key={h} className="tg-line" style={{ top: h * HOUR_PX }} />
              ))}
              {d.key === today && (
                <div className="tg-now" style={{ top: (nowMin / 60) * HOUR_PX }} />
              )}
              {d.timed.map(({ t, r, lane, lanes }) => {
                const done = isDoneOn(t, d.key)
                const late = !done && isOccurrenceLate(t, d.key, now)
                const k = `${d.key}|${t.id}`
                const person = people.find((p) => p.id === t.assigneeId)
                const h = Math.max(((r[1] - r[0]) / 60) * HOUR_PX, 22)
                return (
                  <button
                    key={t.id}
                    className={[
                      'tg-block',
                      done ? 'done' : '',
                      late ? 'late' : '',
                      ids.own.has(k) ? 'conflict' : ids.other.has(k) ? 'shared' : '',
                      h < 40 ? 'tiny' : '',
                    ].join(' ')}
                    style={{
                      ['--c' as string]: color(t),
                      top: (r[0] / 60) * HOUR_PX,
                      height: h - 2,
                      left: `calc(${(lane / lanes) * 100}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                    }}
                    onClick={() => selectTask(t.id, d.key)}
                    title={`${formatTimeRange(t)} ${t.title}`}
                  >
                    <span className="tg-block-time">
                      {ids.own.has(k) && <AlertTriangle size={11} />}
                      {done && <Check size={11} strokeWidth={3} />}
                      {formatTimeRange(t)}
                    </span>
                    <span className="tg-block-title">{t.title}</span>
                    {person && h >= 56 && (
                      <span className="tg-block-person">
                        <Avatar person={person} size={14} /> {person.name}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

function DayList({
  dayKey,
  ids,
}: {
  dayKey: string
  ids: { own: Set<string>; other: Set<string> }
}) {
  const { tasks, selectTask, requestToggle, people, now } = useTodo()
  const color = useTaskColor()
  const occ = occurrencesOnDay(tasks, dayKey).map((o) => o.task)
  const timed = occ
    .filter((t) => timeRange(t))
    .sort((a, b) => timeRange(a)![0] - timeRange(b)![0])
  const untimed = occ.filter((t) => !timeRange(t))

  const row = (t: Task) => {
    const done = isDoneOn(t, dayKey)
    const late = !done && isOccurrenceLate(t, dayKey, now)
    const k = `${dayKey}|${t.id}`
    const person = people.find((p) => p.id === t.assigneeId)
    return (
      <li
        key={t.id}
        className={`daylist-item ${done ? 'done' : ''} ${late ? 'late' : ''}`}
        style={{ ['--c' as string]: color(t) }}
      >
        <span className="daylist-time">{formatTimeRange(t) || '—'}</span>
        <button
          className={`check ${done ? 'done' : ''}`}
          onClick={() => requestToggle(t.id, isDaily(t) ? dayKey : null)}
          aria-label="Tamamla"
        >
          {done && <Check size={14} strokeWidth={3} />}
        </button>
        <button className="daylist-body" onClick={() => selectTask(t.id, dayKey)}>
          <strong>{t.title}</strong>
          <span className="task-meta">
            {ids.own.has(k) && (
              <span className="chip warn">
                <AlertTriangle size={11} /> Çakışma
              </span>
            )}
            {ids.other.has(k) && !ids.own.has(k) && (
              <span className="chip info">
                <Info size={11} /> Aynı saatte başka iş
              </span>
            )}
            {late && <span className="chip overdue">Süre doldu</span>}
            {isDaily(t) && (
              <span className="chip accent">
                <Repeat size={11} /> Her gün
              </span>
            )}
            {person && (
              <span className="chip person">
                <Avatar person={person} size={14} /> {person.name}
              </span>
            )}
          </span>
        </button>
      </li>
    )
  }

  if (!occ.length) {
    return (
      <div className="empty">
        <h3>Bu gün boş</h3>
        <p>Görev eklerken bu günü seçebilirsin.</p>
      </div>
    )
  }

  return (
    <div className="daylist">
      {timed.length > 0 && (
        <>
          <div className="task-group-label">Saatli</div>
          <ul>{timed.map(row)}</ul>
        </>
      )}
      {untimed.length > 0 && (
        <>
          <div className="task-group-label">Gün içinde</div>
          <ul>{untimed.map(row)}</ul>
        </>
      )}
    </div>
  )
}

function MonthGrid({
  cursor,
  ids,
  onDayClick,
}: {
  cursor: string
  ids: { own: Set<string>; other: Set<string> }
  onDayClick: (key: string) => void
}) {
  const { tasks, selectTask } = useTodo()
  const color = useTaskColor()
  const d = keyToDate(cursor)
  const cells = eachDayOfInterval({
    start: startOfWeek(startOfMonth(d), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(d), { weekStartsOn: 1 }),
  })
  const today = todayKey()

  return (
    <div className="month">
      <div className="month-weekdays">
        {['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="month-grid">
        {cells.map((day) => {
          const key = dateToKey(day)
          const occ = occurrencesOnDay(tasks, key)
            .map((o) => o.task)
            .sort((a, b) => (timeRange(a)?.[0] ?? 9999) - (timeRange(b)?.[0] ?? 9999))
          const hasConflict = occ.some((t) => ids.own.has(`${key}|${t.id}`))
          return (
            <div
              key={key}
              className={[
                'month-cell',
                isSameMonth(day, d) ? '' : 'outside',
                key === today ? 'today' : '',
                hasConflict ? 'conflict' : '',
              ].join(' ')}
            >
              <button className="month-num" onClick={() => onDayClick(key)}>
                {format(day, 'd')}
                {hasConflict && <AlertTriangle size={11} />}
              </button>
              {occ.slice(0, 3).map((t) => (
                <button
                  key={t.id}
                  className={`ag-chip ${isDoneOn(t, key) ? 'done' : ''} ${
                    ids.own.has(`${key}|${t.id}`) ? 'conflict' : ''
                  }`}
                  style={{ ['--c' as string]: color(t) }}
                  onClick={() => selectTask(t.id, key)}
                  title={`${formatTimeRange(t)} ${t.title}`}
                >
                  {t.startTime && <b>{t.startTime}</b>} {t.title}
                </button>
              ))}
              {occ.length > 3 && (
                <button className="month-more" onClick={() => onDayClick(key)}>
                  +{occ.length - 3} daha
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function YearGrid({
  cursor,
  ids,
  onDayClick,
}: {
  cursor: string
  ids: { own: Set<string>; other: Set<string> }
  onDayClick: (key: string) => void
}) {
  const { tasks } = useTodo()
  const year = keyToDate(cursor).getFullYear()
  const today = todayKey()

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    const start = dateToKey(new Date(year, 0, 1, 12))
    for (let i = 0; i < 366; i++) {
      const k = shiftKey(start, i)
      if (!k.startsWith(String(year))) break
      const n = occurrencesOnDay(tasks, k).filter((o) => !isDoneOn(o.task, k)).length
      if (n) map.set(k, n)
    }
    return map
  }, [tasks, year])

  const conflictDays = new Set([...ids.own].map((s) => s.split('|')[0]))

  return (
    <div className="year">
      {Array.from({ length: 12 }, (_, m) => {
        const first = new Date(year, m, 1, 12)
        const cells = eachDayOfInterval({
          start: startOfWeek(first, { weekStartsOn: 1 }),
          end: endOfWeek(endOfMonth(first), { weekStartsOn: 1 }),
        })
        return (
          <div key={m} className="year-month">
            <h4>{format(first, 'LLLL', { locale: tr })}</h4>
            <div className="year-grid">
              {['P', 'S', 'Ç', 'P', 'C', 'C', 'P'].map((w, i) => (
                <span key={i} className="year-dow">
                  {w}
                </span>
              ))}
              {cells.map((day) => {
                const key = dateToKey(day)
                if (!isSameMonth(day, first)) return <span key={key} />
                const n = counts.get(key) ?? 0
                const level = n === 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : 3
                return (
                  <button
                    key={key}
                    className={[
                      'year-day',
                      `lv${level}`,
                      key === today ? 'today' : '',
                      conflictDays.has(key) ? 'conflict' : '',
                    ].join(' ')}
                    onClick={() => onDayClick(key)}
                    title={`${format(day, 'd MMMM', { locale: tr })}: ${n} açık iş`}
                  >
                    {format(day, 'd')}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}
