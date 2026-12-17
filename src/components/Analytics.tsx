import { format, subDays, startOfDay, startOfYear } from 'date-fns'
import { tr } from 'date-fns/locale'
import { useMemo, useState } from 'react'
import { useTodo } from '../store/TodoContext'
import {
  dateToKey,
  isOverdue,
  taskDeadline,
} from '../utils/dates'
import { Avatar, Segmented } from './common'

type Period = '7' | '30' | 'year' | 'all'

interface Row {
  id: string | null
  name: string
  done: number
  dailyDays: number
  subs: number
  open: number
  overdue: number
}

export function Analytics() {
  const { tasks, people, projects } = useTodo()
  const [period, setPeriod] = useState<Period>('30')

  const since = useMemo(() => {
    const now = new Date()
    if (period === '7') return startOfDay(subDays(now, 6))
    if (period === '30') return startOfDay(subDays(now, 29))
    if (period === 'year') return startOfYear(now)
    return new Date(0)
  }, [period])

  const inPeriod = (iso: string | null | undefined) =>
    !!iso && new Date(iso).getTime() >= since.getTime()

  const data = useMemo(() => {
    const rows = new Map<string, Row>()
    const key = (id: string | null) => id ?? '__me'
    const ensure = (id: string | null) => {
      const k = key(id)
      if (!rows.has(k)) {
        rows.set(k, {
          id,
          name: id ? (people.find((p) => p.id === id)?.name ?? 'Silinmiş kişi') : 'Ben',
          done: 0,
          dailyDays: 0,
          subs: 0,
          open: 0,
          overdue: 0,
        })
      }
      return rows.get(k)!
    }
    ensure(null)
    people.forEach((p) => ensure(p.id))

    let onTime = 0
    let doneTotal = 0
    const perDay = new Map<string, number>()
    const byProject = new Map<string, number>()
    const bump = (iso: string) => {
      const k = dateToKey(new Date(iso))
      perDay.set(k, (perDay.get(k) ?? 0) + 1)
    }

    for (const t of tasks) {
      if (t.completed && inPeriod(t.completedAt)) {
        ensure(t.completedBy).done += 1
        doneTotal += 1
        bump(t.completedAt!)
        const dl = taskDeadline(t)
        if (!dl || new Date(t.completedAt!).getTime() <= dl.getTime()) onTime += 1
        const pk = t.projectId ?? '__inbox'
        byProject.set(pk, (byProject.get(pk) ?? 0) + 1)
      }
      if (!t.completed) {
        const r = ensure(t.assigneeId)
        r.open += 1
        if (isOverdue(t)) r.overdue += 1
      }
      for (const mark of Object.values(t.completedDays)) {
        if (inPeriod(mark.at)) {
          ensure(mark.by).dailyDays += 1
          if (!t.completed || mark.at !== t.completedAt) bump(mark.at)
        }
      }
      for (const s of t.subtasks) {
        if (s.completed && inPeriod(s.completedAt)) ensure(s.completedBy ?? null).subs += 1
      }
    }

    return {
      rows: [...rows.values()].sort(
        (a, b) => b.done + b.dailyDays - (a.done + a.dailyDays) || a.name.localeCompare(b.name, 'tr'),
      ),
      onTime,
      doneTotal,
      perDay,
      byProject,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, people, since])

  const openTotal = tasks.filter((t) => !t.completed).length
  const overdueTotal = tasks.filter((t) => isOverdue(t)).length
  const onTimeRate = data.doneTotal ? Math.round((data.onTime / data.doneTotal) * 100) : null
  const maxRow = Math.max(1, ...data.rows.map((r) => r.done + r.dailyDays))

  const trendDays = period === '7' ? 7 : 14
  const trend = Array.from({ length: trendDays }, (_, i) => {
    const d = subDays(new Date(), trendDays - 1 - i)
    const k = dateToKey(d)
    return { k, d, n: data.perDay.get(k) ?? 0 }
  })
  const maxTrend = Math.max(1, ...trend.map((t) => t.n))

  const projectRows = [...data.byProject.entries()]
    .map(([id, n]) => ({
      id,
      n,
      name: id === '__inbox' ? 'Gelen Kutusu' : (projects.find((p) => p.id === id)?.name ?? 'Silinmiş'),
    }))
    .sort((a, b) => b.n - a.n)
  const maxProject = Math.max(1, ...projectRows.map((p) => p.n))

  return (
    <div className="analytics">
      <div className="analytics-toolbar">
        <Segmented<Period>
          value={period}
          onChange={setPeriod}
          options={[
            { value: '7', label: '7 gün' },
            { value: '30', label: '30 gün' },
            { value: 'year', label: 'Bu yıl' },
            { value: 'all', label: 'Tümü' },
          ]}
        />
      </div>

      <div className="stat-tiles">
        <div className="stat-tile">
          <span className="stat-tile-label">Tamamlanan</span>
          <span className="stat-tile-value">{data.doneTotal}</span>
          <span className="stat-tile-sub">seçili dönemde</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile-label">Açık</span>
          <span className="stat-tile-value">{openTotal}</span>
          <span className="stat-tile-sub">şu an</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile-label">Geciken</span>
          <span className={`stat-tile-value ${overdueTotal ? 'danger' : ''}`}>{overdueTotal}</span>
          <span className="stat-tile-sub">süresi geçmiş</span>
        </div>
        <div className="stat-tile">
          <span className="stat-tile-label">Zamanında</span>
          <span className="stat-tile-value">{onTimeRate === null ? '—' : `%${onTimeRate}`}</span>
          <span className="stat-tile-sub">bitiş zamanından önce</span>
        </div>
      </div>

      <section className="card">
        <h3>Kim kaç iş yaptı</h3>
        <div className="person-table" role="table">
          <div className="pt-row pt-head" role="row">
            <span role="columnheader">Kişi</span>
            <span role="columnheader" />
            <span role="columnheader" title="Tamamlanan görev">Görev</span>
            <span role="columnheader" title="Her gün yapılan işlerde tamamlanan gün">Gün</span>
            <span role="columnheader" title="Tamamlanan alt görev">Alt</span>
            <span role="columnheader">Açık</span>
            <span role="columnheader">Geciken</span>
          </div>
          {data.rows.map((r) => {
            const person = people.find((p) => p.id === r.id)
            const total = r.done + r.dailyDays
            return (
              <div className="pt-row" role="row" key={r.id ?? 'me'}>
                <span className="pt-name" role="cell">
                  <Avatar person={person} size={24} />
                  {r.name}
                </span>
                <span className="pt-bar" role="cell" title={`${total} tamamlama`}>
                  <span style={{ width: `${(total / maxRow) * 100}%` }} />
                </span>
                <span role="cell" className="num strong">{r.done}</span>
                <span role="cell" className="num">{r.dailyDays}</span>
                <span role="cell" className="num">{r.subs}</span>
                <span role="cell" className="num">{r.open}</span>
                <span role="cell" className={`num ${r.overdue ? 'danger' : ''}`}>{r.overdue}</span>
              </div>
            )
          })}
        </div>
        <p className="field-hint">
          “Gün”: her gün ayrı yapılan işlerde (ör. Yunanca çalışmak) işaretlenen gün sayısı.
        </p>
      </section>

      <div className="analytics-grid">
        <section className="card">
          <h3>Son {trendDays} gün</h3>
          <div className="trend" role="img" aria-label="Günlük tamamlama sayıları">
            {trend.map((t) => (
              <div key={t.k} className="trend-col" title={`${format(t.d, 'd MMM', { locale: tr })}: ${t.n}`}>
                <span className="trend-val">{t.n || ''}</span>
                <span className="trend-bar" style={{ height: `${(t.n / maxTrend) * 100}%` }} />
                <span className="trend-label">{format(t.d, trendDays > 7 ? 'd' : 'EEEEEE', { locale: tr })}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <h3>Projeye göre</h3>
          {projectRows.length === 0 && <p className="muted">Bu dönemde tamamlanan iş yok.</p>}
          <ul className="hbars">
            {projectRows.map((p) => (
              <li key={p.id} title={`${p.name}: ${p.n}`}>
                <span className="hbar-name">{p.name}</span>
                <span className="hbar-track">
                  <span style={{ width: `${(p.n / maxProject) * 100}%` }} />
                </span>
                <span className="num">{p.n}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
