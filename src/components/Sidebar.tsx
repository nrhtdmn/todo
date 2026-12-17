import {
  AlarmClock,
  BarChart3,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Inbox,
  Menu,
  Moon,
  Plus,
  Search,
  Send,
  Settings2,
  Sun,
  Upload,
  Monitor,
  Users,
} from 'lucide-react'
import { useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { ViewId } from '../types'
import { PROJECT_COLORS } from '../types'
import { useTodo } from '../store/TodoContext'
import {
  contextDayFor,
  getViewTitle,
  isDoneOn,
  isOverdue,
  taskCoversDateKey,
  todayKey,
} from '../utils/dates'
import { addDays, format, parseISO, startOfDay } from 'date-fns'
import { tr } from 'date-fns/locale'
import { DayCalendar } from './DayCalendar'
import { Avatar } from './common'
import { NotificationBell } from './Dialogs'

interface SidebarProps {
  open: boolean
  onClose: () => void
  onOpenSettings: () => void
  onNewProject: () => void
}

export function Sidebar({
  open,
  onClose,
  onOpenSettings,
  onNewProject,
}: SidebarProps) {
  const {
    projects,
    tasks,
    people,
    view,
    setView,
    tags,
    settings,
    updateSettings,
    setPeopleOpen,
    now,
  } = useTodo()

  const counts = useMemo(() => {
    const active = tasks.filter((t) => !t.completed)
    const tomorrow = startOfDay(addDays(new Date(), 1))
    const tk = todayKey()
    return {
      inbox: active.filter((t) => !t.projectId).length,
      today: tasks.filter(
        (t) => taskCoversDateKey(t, tk) && !isDoneOn(t, contextDayFor(t, tk)),
      ).length,
      overdue: active.filter((t) => isOverdue(t, now)).length,
      delegated: active.filter((t) => t.assigneeId).length,
      upcoming: active.filter((t) => {
        if (!t.dueDate) return false
        const end = startOfDay(
          addDays(parseISO(t.dueDate), Math.max(1, t.durationDays || 1) - 1),
        )
        return end >= tomorrow
      }).length,
      completed: tasks.filter((t) => t.completed).length,
      total: tasks.length,
      done: tasks.filter((t) => t.completed).length,
    }
  }, [tasks, now])

  const progress =
    counts.total === 0 ? 0 : Math.round((counts.done / counts.total) * 100)

  const go = (next: ViewId) => {
    setView(next)
    onClose()
  }

  const cycleTheme = () => {
    const order = ['system', 'light', 'dark'] as const
    const idx = order.indexOf(settings.theme)
    void updateSettings({ theme: order[(idx + 1) % order.length] })
  }

  const ThemeIcon =
    settings.theme === 'light' ? Sun : settings.theme === 'dark' ? Moon : Monitor

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark" aria-hidden>
            <CheckCircle2 size={22} strokeWidth={2.5} />
          </div>
          <div className="brand-text">
            <span className="brand-name">Odak</span>
            <span className="brand-tag">Görevlerini yakala</span>
          </div>
        </div>

        <nav className="nav-section" aria-label="Görünümler">
          <NavBtn
            active={view === 'today' || view.startsWith('day:')}
            onClick={() => go('today')}
            icon={<CalendarDays size={18} />}
            label="Bugün"
            count={counts.today}
          />
          <NavBtn
            active={view === 'inbox'}
            onClick={() => go('inbox')}
            icon={<Inbox size={18} />}
            label="Gelen Kutusu"
            count={counts.inbox}
          />
          <NavBtn
            active={view === 'upcoming'}
            onClick={() => go('upcoming')}
            icon={<CalendarClock size={18} />}
            label="Yaklaşan"
            count={counts.upcoming}
          />
          <NavBtn
            active={view === 'overdue'}
            onClick={() => go('overdue')}
            icon={<AlarmClock size={18} />}
            label="Geciken"
            count={counts.overdue}
            tone={counts.overdue ? 'danger' : undefined}
          />
          <NavBtn
            active={view === 'agenda'}
            onClick={() => go('agenda')}
            icon={<CalendarRange size={18} />}
            label="Ajanda"
          />
          <NavBtn
            active={view === 'delegated'}
            onClick={() => go('delegated')}
            icon={<Send size={18} />}
            label="Görev verdiklerim"
            count={counts.delegated}
          />
          <NavBtn
            active={view === 'stats'}
            onClick={() => go('stats')}
            icon={<BarChart3 size={18} />}
            label="Analiz"
          />
          <NavBtn
            active={view === 'completed'}
            onClick={() => go('completed')}
            icon={<CheckCircle2 size={18} />}
            label="Tamamlanan"
            count={counts.completed}
          />
        </nav>

        <div className="nav-section">
          <div className="nav-label" style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ flex: 1 }}>Kişiler</span>
            <button
              className="icon-btn sm"
              onClick={() => setPeopleOpen(true)}
              aria-label="Kişileri yönet"
              title="Kişileri yönet"
            >
              {people.length ? <Users size={15} /> : <Plus size={16} />}
            </button>
          </div>
          {people.length === 0 && (
            <button className="nav-hint" onClick={() => setPeopleOpen(true)}>
              Görev vereceğin kişileri ekle
            </button>
          )}
          {people.map((p) => (
            <NavBtn
              key={p.id}
              active={view === `person:${p.id}`}
              onClick={() => go(`person:${p.id}`)}
              icon={<Avatar person={p} size={20} />}
              label={p.name}
              count={tasks.filter((t) => t.assigneeId === p.id && !t.completed).length}
            />
          ))}
        </div>

        <div className="nav-section">
          <div className="nav-label" style={{ display: 'flex', alignItems: 'center' }}>
            <span style={{ flex: 1 }}>Projeler</span>
            <button
              className="icon-btn sm"
              onClick={onNewProject}
              aria-label="Yeni proje"
              title="Yeni proje"
            >
              <Plus size={16} />
            </button>
          </div>
          {projects.map((p) => (
            <NavBtn
              key={p.id}
              active={view === `project:${p.id}`}
              onClick={() => go(`project:${p.id}`)}
              icon={<span className="dot" style={{ background: p.color }} />}
              label={p.name}
              count={tasks.filter((t) => t.projectId === p.id && !t.completed).length}
            />
          ))}
        </div>

        {tags.length > 0 && (
          <div className="nav-section">
            <div className="nav-label">Etiketler</div>
            {tags.map((tag) => (
              <NavBtn
                key={tag}
                active={view === `tag:${tag}`}
                onClick={() => go(`tag:${tag}`)}
                icon={<span style={{ fontSize: 14, opacity: 0.7 }}>#</span>}
                label={tag}
                count={tasks.filter((t) => t.tags.includes(tag) && !t.completed).length}
              />
            ))}
          </div>
        )}

        <div className="sidebar-footer">
          <div className="stats-card">
            <div className="stats-row">
              <div className="stat">
                <div className="stat-value">{counts.done}</div>
                <div className="stat-label">Biten</div>
              </div>
              <div className="stat">
                <div className="stat-value">{counts.total - counts.done}</div>
                <div className="stat-label">Açık</div>
              </div>
              <div className="stat">
                <div className="stat-value">{progress}%</div>
                <div className="stat-label">İlerleme</div>
              </div>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 4 }}>
            <button className="icon-btn" onClick={cycleTheme} title="Tema">
              <ThemeIcon size={18} />
            </button>
            <button className="icon-btn" onClick={onOpenSettings} title="Ayarlar">
              <Settings2 size={18} />
            </button>
          </div>
        </div>
      </aside>
    </>
  )
}

function NavBtn({
  active,
  onClick,
  icon,
  label,
  count,
  tone,
}: {
  active: boolean
  onClick: () => void
  icon: ReactNode
  label: string
  count?: number
  tone?: 'danger'
}) {
  return (
    <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      {icon}
      <span className="nav-text">{label}</span>
      {count !== undefined && count > 0 && (
        <span className={`count ${tone ?? ''}`}>{count}</span>
      )}
    </button>
  )
}

export function ProjectModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const { addProject, setView } = useTodo()
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(PROJECT_COLORS[0])
  const inputRef = useRef<HTMLInputElement>(null)

  if (!open) return null

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    const project = await addProject(name.trim(), color)
    setName('')
    setColor(PROJECT_COLORS[0])
    setView(`project:${project.id}`)
    onClose()
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form
        className="modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="modal-header">
          <h2>Yeni proje</h2>
          <button type="button" className="icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">
          <div className="field">
            <label className="field-label" htmlFor="project-name">
              İsim
            </label>
            <input
              id="project-name"
              ref={inputRef}
              className="field-control"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn. Lansman"
              autoFocus
            />
          </div>
          <div className="field">
            <span className="field-label">Renk</span>
            <div className="color-picker">
              {PROJECT_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`color-swatch ${color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                  aria-label={c}
                />
              ))}
            </div>
          </div>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            İptal
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim()}>
            Oluştur
          </button>
        </div>
      </form>
    </div>
  )
}

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const {
    settings,
    updateSettings,
    downloadExport,
    importFromFile,
    clearCompleted,
    removeProject,
    projects,
  } = useTodo()
  const fileRef = useRef<HTMLInputElement>(null)

  if (!open) return null

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Ayarlar</h2>
          <button className="icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="modal-body">
          <div className="field">
            <span className="field-label">Tema</span>
            <select
              className="field-control"
              value={settings.theme}
              onChange={(e) =>
                void updateSettings({
                  theme: e.target.value as typeof settings.theme,
                })
              }
            >
              <option value="system">Sistem</option>
              <option value="dark">Koyu</option>
              <option value="light">Açık</option>
            </select>
          </div>

          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              checked={settings.showCompleted}
              onChange={(e) =>
                void updateSettings({ showCompleted: e.target.checked })
              }
            />
            <span>Proje görünümlerinde tamamlananları göster</span>
          </label>

          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              checked={settings.confirmOnComplete}
              onChange={(e) => void updateSettings({ confirmOnComplete: e.target.checked })}
            />
            <span>Tamamlarken sor (“Bitti mi?” / “Gördün mü?”)</span>
          </label>

          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              checked={settings.notifyOnStart}
              onChange={(e) => void updateSettings({ notifyOnStart: e.target.checked })}
            />
            <span>Başlama saatinde de bildir</span>
          </label>

          <label className="field" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              checked={settings.systemNotifications}
              onChange={async (e) => {
                const on = e.target.checked
                if (on && 'Notification' in window) {
                  const perm = await Notification.requestPermission()
                  if (perm !== 'granted') {
                    alert('Tarayıcı bildirim iznini vermedi. Uygulama içi bildirimler çalışmaya devam eder.')
                    return
                  }
                }
                void updateSettings({ systemNotifications: on })
              }}
            />
            <span>Sistem bildirimleri (uygulama açıkken masaüstü/telefon bildirimi)</span>
          </label>

          <div className="field">
            <span className="field-label">Veri</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-ghost" onClick={downloadExport}>
                <Download size={16} /> Dışa aktar
              </button>
              <button
                className="btn btn-ghost"
                onClick={() => fileRef.current?.click()}
              >
                <Upload size={16} /> İçe aktar
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void importFromFile(file).then(onClose)
                }}
              />
            </div>
          </div>

          <div className="field">
            <span className="field-label">Tehlikeli alan</span>
            <button
              className="btn btn-ghost"
              onClick={() => {
                if (confirm('Tüm tamamlanan görevler silinsin mi?')) {
                  void clearCompleted()
                }
              }}
            >
              Tamamlananları temizle
            </button>
            {projects.length > 0 && (
              <select
                className="field-control"
                defaultValue=""
                onChange={(e) => {
                  const id = e.target.value
                  if (!id) return
                  const p = projects.find((x) => x.id === id)
                  if (p && confirm(`“${p.name}” projesi silinsin mi?`)) {
                    void removeProject(id)
                  }
                  e.target.value = ''
                }}
              >
                <option value="" disabled>
                  Proje sil…
                </option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn btn-primary" onClick={onClose}>
            Tamam
          </button>
        </div>
      </div>
    </div>
  )
}

export function TopBar({ onMenu }: { onMenu: () => void }) {
  const { view, projects, people, tasks, setView, setSearchOpen } = useTodo()
  const [calendarOpen, setCalendarOpen] = useState(false)

  const name = view.startsWith('project:')
    ? projects.find((p) => p.id === view.slice(8))?.name
    : view.startsWith('person:')
      ? people.find((p) => p.id === view.slice(7))?.name
      : undefined

  const dayKey =
    view === 'today'
      ? todayKey()
      : view.startsWith('day:')
        ? view.slice(4)
        : null

  const title = getViewTitle(view, name)

  const dayTasks =
    dayKey != null
      ? tasks.filter((t) => taskCoversDateKey(t, dayKey))
      : null
  const openCount =
    dayTasks != null
      ? dayTasks.filter((t) => !isDoneOn(t, contextDayFor(t, dayKey))).length
      : tasks.filter((t) => !t.completed).length

  const subtitle =
    view === 'agenda'
      ? 'Saatlik, günlük, haftalık, aylık ve yıllık görünüm'
      : view === 'stats'
        ? 'Kim ne kadar iş yaptı'
        : dayTasks != null
          ? `${format(parseISO(`${dayKey}T12:00:00`), 'EEEE', { locale: tr })} · ${dayTasks.length} görev · ${openCount} açık`
          : `${openCount} açık görev`

  const showCalendar = view === 'today' || view.startsWith('day:')

  const selectDay = (key: string) => {
    if (key === todayKey()) setView('today')
    else setView(`day:${key}`)
  }

  const shiftDay = (delta: number) => {
    if (!dayKey) return
    const next = format(
      addDays(parseISO(`${dayKey}T12:00:00`), delta),
      'yyyy-MM-dd',
    )
    selectDay(next)
  }

  return (
    <>
      <header className="main-header">
        <div className="title-row">
          <button className="icon-btn mobile-menu" onClick={onMenu} aria-label="Menü">
            <Menu size={20} />
          </button>
          {showCalendar && (
            <button
              type="button"
              className="icon-btn day-nav"
              onClick={() => shiftDay(-1)}
              aria-label="Önceki gün"
              title="Önceki gün"
            >
              <ChevronLeft size={22} />
            </button>
          )}
          <h1 className="main-title">{title}</h1>
          {showCalendar && (
            <>
              <button
                type="button"
                className="icon-btn day-nav"
                onClick={() => shiftDay(1)}
                aria-label="Sonraki gün"
                title="Sonraki gün"
              >
                <ChevronRight size={22} />
              </button>
              <button
                type="button"
                className="icon-btn calendar-trigger"
                onClick={() => setCalendarOpen(true)}
                aria-label="Takvimi aç"
                title="Takvim"
              >
                <CalendarDays size={22} />
              </button>
            </>
          )}
          <div className="header-actions">
            <button
              className="icon-btn"
              onClick={() => setSearchOpen(true)}
              aria-label="Ara"
              title="Ara (Ctrl+K)"
            >
              <Search size={20} />
            </button>
            <NotificationBell />
          </div>
        </div>
        <p className="main-subtitle">{subtitle}</p>
      </header>

      <DayCalendar
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        selectedKey={dayKey}
        onSelect={selectDay}
      />
    </>
  )
}
