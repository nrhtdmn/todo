import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { nanoid } from 'nanoid'
import type {
  AppNotification,
  AppSettings,
  Attachment,
  Person,
  Project,
  Task,
  ViewId,
} from '../types'
import { DEFAULT_SETTINGS } from '../types'
import * as db from '../db'
import { fileToAttachment, isMediaFile, LARGE_VIDEO_BYTES } from '../utils/media'
import {
  createPerson,
  createProject,
  createSubtask,
  createTask,
  exportData,
  normalizeDuration,
  normalizeTask,
  parseImport,
  seedIfEmpty,
} from '../utils/taskFactory'
import {
  collectTags,
  conflictsForTask,
  findLeftovers,
  fromDateInputValue,
  getDuration,
  isDaily,
  isDoneOn,
  occurrenceEnd,
  occurrenceStart,
  taskCoversDateKey,
  taskDayKeys,
  taskDeadline,
  timeRange,
  todayKey,
  type Leftover,
} from '../utils/dates'

export interface PendingComplete {
  taskId: string
  dayKey: string | null
  subtaskId: string | null
}

export interface Toast {
  id: string
  message: string
  tone: 'info' | 'warn' | 'success'
}

interface TodoContextValue {
  ready: boolean
  now: Date
  projects: Project[]
  tasks: Task[]
  people: Person[]
  notifications: AppNotification[]
  unreadCount: number
  settings: AppSettings
  view: ViewId
  selectedTaskId: string | null
  selectedDayKey: string | null
  searchOpen: boolean
  tags: string[]
  pendingComplete: PendingComplete | null
  toasts: Toast[]
  leftovers: Leftover[]
  carryoverOpen: boolean
  peopleOpen: boolean
  setView: (view: ViewId) => void
  setSelectedTaskId: (id: string | null) => void
  selectTask: (id: string, dayKey?: string | null) => void
  setSearchOpen: (open: boolean) => void
  setCarryoverOpen: (open: boolean) => void
  setPeopleOpen: (open: boolean) => void
  personName: (id: string | null | undefined) => string
  addProject: (name: string, color?: string) => Promise<Project>
  updateProject: (id: string, patch: Partial<Project>) => Promise<void>
  removeProject: (id: string) => Promise<void>
  addPerson: (name: string, color?: string) => Promise<Person>
  updatePerson: (id: string, patch: Partial<Person>) => Promise<void>
  removePerson: (id: string) => Promise<void>
  addTask: (title: string, extras?: Partial<Task>) => Promise<Task>
  updateTask: (id: string, patch: Partial<Task>) => Promise<void>
  /** Tamamla/geri al. Tamamlarken ayara göre onay sorar. */
  requestToggle: (id: string, dayKey: string | null) => void
  requestSubtaskToggle: (taskId: string, subId: string, dayKey: string | null) => void
  confirmComplete: (alsoSubtasks: boolean, files?: File[]) => void
  attachments: Attachment[]
  addAttachments: (
    taskId: string,
    files: File[],
    stage: Attachment['stage'],
    dayKey: string | null,
  ) => Promise<void>
  removeAttachment: (id: string) => Promise<void>
  cancelComplete: () => void
  removeTask: (id: string) => Promise<void>
  reorderTasks: (orderedIds: string[]) => Promise<void>
  addSubtask: (taskId: string, title: string) => Promise<void>
  updateSubtask: (taskId: string, subId: string, patch: { title?: string; assigneeId?: string | null }) => void
  removeSubtask: (taskId: string, subtaskId: string) => Promise<void>
  carryOver: (items: Leftover[]) => void
  dismissCarryover: () => void
  markNotificationRead: (id: string) => void
  markAllNotificationsRead: () => void
  clearNotifications: () => void
  openNotification: (n: AppNotification) => void
  toast: (message: string, tone?: Toast['tone']) => void
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>
  downloadExport: () => void
  importFromFile: (file: File) => Promise<void>
  clearCompleted: () => Promise<void>
}

const TodoContext = createContext<TodoContextValue | null>(null)

const NOTIFIED_KEY = 'odak-notified-v1'

function loadNotified(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(NOTIFIED_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}

function saveNotified(set: Set<string>) {
  const arr = [...set].slice(-800)
  localStorage.setItem(NOTIFIED_KEY, JSON.stringify(arr))
}

/** Görevi (veya bir gününü) tamamla / geri al. */
function applyDone(
  task: Task,
  dayKey: string | null,
  done: boolean,
  alsoSubtasks: boolean,
): Task {
  const at = new Date().toISOString()
  if (isDaily(task) && dayKey) {
    const completedDays = { ...task.completedDays }
    const subtaskDays = { ...task.subtaskDays }
    if (done) {
      completedDays[dayKey] = { at, by: task.assigneeId }
      if (alsoSubtasks) subtaskDays[dayKey] = task.subtasks.map((s) => s.id)
    } else {
      delete completedDays[dayKey]
    }
    const allDone = taskDayKeys(task).every((k) => completedDays[k])
    return {
      ...task,
      completedDays,
      subtaskDays,
      completed: allDone,
      completedAt: allDone ? at : null,
      completedBy: allDone ? task.assigneeId : null,
      updatedAt: at,
    }
  }
  return {
    ...task,
    completed: done,
    completedAt: done ? at : null,
    completedBy: done ? task.assigneeId : null,
    subtasks:
      done && alsoSubtasks
        ? task.subtasks.map((s) =>
            s.completed
              ? s
              : {
                  ...s,
                  completed: true,
                  completedAt: at,
                  completedBy: s.assigneeId ?? task.assigneeId,
                },
          )
        : task.subtasks,
    updatedAt: at,
  }
}

function applySubtaskDone(
  task: Task,
  subId: string,
  dayKey: string | null,
  done: boolean,
): Task {
  const at = new Date().toISOString()
  if (isDaily(task) && dayKey) {
    const cur = new Set(task.subtaskDays[dayKey] ?? [])
    if (done) cur.add(subId)
    else cur.delete(subId)
    return {
      ...task,
      subtaskDays: { ...task.subtaskDays, [dayKey]: [...cur] },
      updatedAt: at,
    }
  }
  return {
    ...task,
    subtasks: task.subtasks.map((s) =>
      s.id === subId
        ? {
            ...s,
            completed: done,
            completedAt: done ? at : null,
            completedBy: done ? (s.assigneeId ?? task.assigneeId) : null,
          }
        : s,
    ),
    updatedAt: at,
  }
}

export function TodoProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [now, setNow] = useState(() => new Date())
  const [projects, setProjects] = useState<Project[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [notifications, setNotifications] = useState<AppNotification[]>([])
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [view, setViewState] = useState<ViewId>('today')
  const [selectedTaskId, setSelectedTaskIdState] = useState<string | null>(null)
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [pendingComplete, setPendingComplete] = useState<PendingComplete | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const [carryoverOpen, setCarryoverOpen] = useState(false)
  const [peopleOpen, setPeopleOpen] = useState(false)

  const tasksRef = useRef(tasks)
  tasksRef.current = tasks

  useEffect(() => {
    Promise.all([seedIfEmpty(), db.loadNotifications(), db.loadAttachments()]).then(
      ([{ projects, tasks, people, settings }, notes, atts]) => {
        setAttachments(atts)
        setProjects(projects)
        setTasks(tasks.map(normalizeTask))
        setPeople(people)
        setSettings(settings)
        setNotifications(notes)
        setReady(true)
      },
    )
  }, [])

  // Saat ilerledikçe görünümler ve bildirimler güncellensin
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') setNow(new Date())
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const apply = (theme: AppSettings['theme']) => {
      let resolved = theme
      if (theme === 'system') {
        resolved = window.matchMedia('(prefers-color-scheme: light)').matches
          ? 'light'
          : 'dark'
      }
      root.dataset.theme = resolved
      const meta = document.querySelector('meta[name="theme-color"]')
      if (meta) {
        meta.setAttribute('content', resolved === 'light' ? '#f5f5fb' : '#0c0c14')
      }
    }
    apply(settings.theme)
    if (settings.theme !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const listener = () => apply('system')
    mq.addEventListener('change', listener)
    return () => mq.removeEventListener('change', listener)
  }, [settings.theme])

  const tags = useMemo(() => collectTags(tasks), [tasks])
  const today = todayKey()
  const leftovers = useMemo(
    () => findLeftovers(tasks, today),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, today],
  )

  const personName = useCallback(
    (id: string | null | undefined) => {
      if (!id) return 'Ben'
      return people.find((p) => p.id === id)?.name ?? 'Bilinmeyen'
    },
    [people],
  )

  const toast = useCallback((message: string, tone: Toast['tone'] = 'info') => {
    const id = nanoid()
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4500)
  }, [])

  const setView = useCallback((next: ViewId) => {
    setViewState(next)
  }, [])

  const setSelectedTaskId = useCallback((id: string | null) => {
    setSelectedTaskIdState(id)
    if (!id) setSelectedDayKey(null)
  }, [])

  const selectTask = useCallback((id: string, dayKey: string | null = null) => {
    const task = tasksRef.current.find((t) => t.id === id)
    let key = dayKey
    if (task && isDaily(task) && (!key || !taskCoversDateKey(task, key))) {
      const t = todayKey()
      key = taskCoversDateKey(task, t) ? t : taskDayKeys(task)[0]
    }
    setSelectedTaskIdState(id)
    setSelectedDayKey(key)
  }, [])

  /* ---------------- Bildirim üretimi ---------------- */

  const pushNotifications = useCallback(
    (list: AppNotification[]) => {
      if (!list.length) return
      setNotifications((prev) => [...list, ...prev].slice(0, 200))
      void db.saveNotifications(list)
      if (
        settings.systemNotifications &&
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        for (const n of list.slice(0, 3)) {
          try {
            const sys = new Notification(n.title, {
              body: n.body,
              tag: n.id,
              icon: `${import.meta.env.BASE_URL}pwa-192.png`,
            })
            sys.onclick = () => {
              window.focus()
              openNotificationRef.current?.(n)
              sys.close()
            }
          } catch {
            /* bazı tarayıcılar sayfa içinden bildirime izin vermez */
          }
        }
      }
    },
    [settings.systemNotifications],
  )

  useEffect(() => {
    if (!ready) return
    const notified = loadNotified()
    const fresh: AppNotification[] = []
    const nowMs = now.getTime()
    const horizon = nowMs - 3 * 24 * 3600_000
    const mk = (
      key: string,
      kind: AppNotification['kind'],
      task: Task,
      dayKey: string | null,
      title: string,
      body: string,
    ) => {
      if (notified.has(key)) return
      notified.add(key)
      fresh.push({
        id: nanoid(),
        kind,
        taskId: task.id,
        dayKey,
        title,
        body,
        createdAt: new Date().toISOString(),
        read: false,
      })
    }

    for (const task of tasks) {
      if (!task.dueDate || task.completed || !timeRange(task)) continue
      const created = new Date(task.createdAt).getTime()
      const who = task.assigneeId ? personName(task.assigneeId) : null
      const dueBody = who
        ? `${who} için süre doldu. Yapıldı mı, kontrol et.`
        : 'Süre doldu. Bitirdin mi?'

      const days = isDaily(task) ? taskDayKeys(task) : [taskDayKeys(task).at(-1)!]
      for (const dayKey of days) {
        if (isDoneOn(task, dayKey)) continue
        if (settings.notifyOnStart) {
          const start = occurrenceStart(task, dayKey)
          if (
            start &&
            start.getTime() <= nowMs &&
            start.getTime() > nowMs - 2 * 3600_000 &&
            start.getTime() > created
          ) {
            mk(
              `start|${task.id}|${dayKey}|${task.startTime}`,
              'start',
              task,
              dayKey,
              `Başlama zamanı: ${task.title}`,
              who ? `${who} bu işe başlamalı.` : 'Bu işe başlama zamanı.',
            )
          }
        }
        const end = isDaily(task) ? occurrenceEnd(task, dayKey) : taskDeadline(task)!
        const endMs = end.getTime()
        if (endMs <= nowMs && endMs > horizon && endMs > created) {
          mk(
            `due|${task.id}|${dayKey}|${task.endTime ?? task.startTime}`,
            'due',
            task,
            dayKey,
            task.title,
            dueBody,
          )
        }
      }
    }

    if (leftovers.length) {
      const key = `carry|${today}`
      if (!notified.has(key)) {
        notified.add(key)
        fresh.push({
          id: nanoid(),
          kind: 'carryover',
          taskId: null,
          dayKey: today,
          title: 'Önceki günden kalanlar',
          body: `${leftovers.length} iş yapılmadan kaldı. Bugüne aktarmak ister misin?`,
          createdAt: new Date().toISOString(),
          read: false,
        })
      }
    }

    if (fresh.length) {
      saveNotified(notified)
      pushNotifications(fresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, now, tasks, settings.notifyOnStart, leftovers.length, today])

  // Gün içinde ilk açılışta devreden işleri sor
  useEffect(() => {
    if (!ready) return
    if (settings.lastCarryoverPrompt !== today && leftovers.length > 0) {
      setCarryoverOpen(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, today])

  const unreadCount = notifications.filter((n) => !n.read).length

  /* ---------------- Projeler ---------------- */

  const addProject = useCallback(async (name: string, color?: string) => {
    const project = createProject(name, projects.length, color)
    await db.saveProject(project)
    setProjects((prev) => [...prev, project])
    return project
  }, [projects.length])

  const updateProject = useCallback(async (id: string, patch: Partial<Project>) => {
    const current = projects.find((p) => p.id === id)
    if (!current) return
    const next = { ...current, ...patch }
    await db.saveProject(next)
    setProjects((prev) => prev.map((p) => (p.id === id ? next : p)))
  }, [projects])

  const removeProject = useCallback(async (id: string) => {
    await db.deleteProject(id)
    setProjects((prev) => prev.filter((p) => p.id !== id))
    setTasks((prev) =>
      prev.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)),
    )
    if (view === `project:${id}`) setViewState('inbox')
  }, [view])

  /* ---------------- Kişiler ---------------- */

  const addPerson = useCallback(async (name: string, color?: string) => {
    const person = createPerson(name, people.length, color)
    await db.savePerson(person)
    setPeople((prev) => [...prev, person])
    return person
  }, [people.length])

  const updatePerson = useCallback(async (id: string, patch: Partial<Person>) => {
    setPeople((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p
        const next = { ...p, ...patch }
        void db.savePerson(next)
        return next
      }),
    )
  }, [])

  const removePerson = useCallback(async (id: string) => {
    await db.deletePerson(id)
    setPeople((prev) => prev.filter((p) => p.id !== id))
    setTasks((prev) => {
      const changed: Task[] = []
      const next = prev.map((t) => {
        const touches =
          t.assigneeId === id || t.subtasks.some((s) => s.assigneeId === id)
        if (!touches) return t
        const updated = {
          ...t,
          assigneeId: t.assigneeId === id ? null : t.assigneeId,
          subtasks: t.subtasks.map((s) =>
            s.assigneeId === id ? { ...s, assigneeId: null } : s,
          ),
        }
        changed.push(updated)
        return updated
      })
      void db.saveAllTasks(changed)
      return next
    })
    if (view === `person:${id}`) setViewState('delegated')
  }, [view])

  /* ---------------- Görevler ---------------- */

  const warnConflicts = useCallback(
    (task: Task, all: Task[]) => {
      const list = conflictsForTask(task, all)
      if (!list.length) return
      const own = list.filter((c) => c.sameOwner)
      if (own.length) {
        toast(
          `Saat çakışması: “${task.title}” ile “${own[0].other.title}” aynı zamanda${
            own.length > 1 ? ` (+${own.length - 1})` : ''
          }. Kaydedildi.`,
          'warn',
        )
      } else {
        toast(
          `Bilgi: aynı saatte ${personName(list[0].other.assigneeId)} için “${list[0].other.title}” var.`,
          'info',
        )
      }
    },
    [toast, personName],
  )

  const addTask = useCallback(
    async (title: string, extras?: Partial<Task>) => {
      const projectId =
        extras?.projectId !== undefined
          ? extras.projectId
          : view.startsWith('project:')
            ? view.slice('project:'.length)
            : null
      const tagsFromView =
        view.startsWith('tag:') ? [view.slice('tag:'.length)] : []
      const assigneeFromView =
        view.startsWith('person:') ? view.slice('person:'.length) : null

      let dueDate = extras?.dueDate
      if (dueDate === undefined) {
        if (view === 'today') {
          dueDate = fromDateInputValue(todayKey())
        } else if (view.startsWith('day:')) {
          dueDate = fromDateInputValue(view.slice(4))
        } else {
          dueDate = null
        }
      }

      const task = createTask({
        title,
        projectId,
        tags: extras?.tags ?? tagsFromView,
        assigneeId: extras?.assigneeId !== undefined ? extras.assigneeId : assigneeFromView,
        ...extras,
        dueDate,
        order: Date.now(),
      })
      await db.saveTask(task)
      const all = [...tasksRef.current, task]
      setTasks(all)
      selectTask(task.id)
      warnConflicts(task, all)
      return task
    },
    [view, selectTask, warnConflicts],
  )

  const updateTask = useCallback(async (id: string, patch: Partial<Task>) => {
    const current = tasksRef.current.find((t) => t.id === id)
    if (!current) return
    const next: Task = {
      ...current,
      ...patch,
      ...(patch.durationDays !== undefined
        ? { durationDays: normalizeDuration(patch.durationDays) }
        : {}),
      updatedAt: new Date().toISOString(),
    }
    // Daily moddaki tamamlanma durumunu yeniden hesapla
    if (isDaily(next)) {
      const allDone = taskDayKeys(next).every((k) => next.completedDays[k])
      if (allDone !== next.completed) {
        next.completed = allDone
        next.completedAt = allDone ? new Date().toISOString() : null
        next.completedBy = allDone ? next.assigneeId : null
      }
    } else if (current.spanMode === 'daily' && patch.spanMode === 'single') {
      next.completed = false
      next.completedAt = null
    }
    void db.saveTask(next)
    const all = tasksRef.current.map((t) => (t.id === id ? next : t))
    tasksRef.current = all
    setTasks(all)

    const scheduleChanged =
      'startTime' in patch ||
      'endTime' in patch ||
      'dueDate' in patch ||
      'durationDays' in patch ||
      'assigneeId' in patch
    if (scheduleChanged && timeRange(next)) warnConflicts(next, all)
  }, [warnConflicts])

  const saveOne = useCallback((id: string, fn: (t: Task) => Task) => {
    const current = tasksRef.current.find((t) => t.id === id)
    if (!current) return
    const next = fn(current)
    void db.saveTask(next)
    const all = tasksRef.current.map((t) => (t.id === id ? next : t))
    tasksRef.current = all
    setTasks(all)
  }, [])

  const requestToggle = useCallback(
    (id: string, dayKey: string | null) => {
      const task = tasksRef.current.find((t) => t.id === id)
      if (!task) return
      if (isDaily(task) && !dayKey) {
        // Kapsam dışında: günü seçmesi için detayı aç
        selectTask(id)
        toast('Bu iş her gün ayrı yapılıyor — günü detaydan işaretle.', 'info')
        return
      }
      if (isDoneOn(task, dayKey)) {
        saveOne(id, (t) => applyDone(t, dayKey, false, false))
        return
      }
      if (settings.confirmOnComplete) {
        setPendingComplete({ taskId: id, dayKey, subtaskId: null })
        return
      }
      saveOne(id, (t) => applyDone(t, dayKey, true, false))
    },
    [settings.confirmOnComplete, saveOne, selectTask, toast],
  )

  const requestSubtaskToggle = useCallback(
    (taskId: string, subId: string, dayKey: string | null) => {
      const task = tasksRef.current.find((t) => t.id === taskId)
      if (!task) return
      const done = isDaily(task) && dayKey
        ? (task.subtaskDays[dayKey] ?? []).includes(subId)
        : !!task.subtasks.find((s) => s.id === subId)?.completed
      if (done) {
        saveOne(taskId, (t) => applySubtaskDone(t, subId, dayKey, false))
        return
      }
      if (settings.confirmOnComplete) {
        setPendingComplete({ taskId, dayKey, subtaskId: subId })
        return
      }
      saveOne(taskId, (t) => applySubtaskDone(t, subId, dayKey, true))
    },
    [settings.confirmOnComplete, saveOne],
  )

  const confirmComplete = useCallback(
    (alsoSubtasks: boolean, files: File[] = []) => {
      const p = pendingComplete
      if (!p) return
      setPendingComplete(null)
      if (files.length) void addAttachmentsRef.current?.(p.taskId, files, 'completion', p.dayKey)
      if (p.subtaskId) {
        saveOne(p.taskId, (t) => applySubtaskDone(t, p.subtaskId!, p.dayKey, true))
      } else {
        saveOne(p.taskId, (t) => applyDone(t, p.dayKey, true, alsoSubtasks))
        toast('Tamamlandı olarak işaretlendi.', 'success')
      }
      // İlgili bildirimleri okundu say
      setNotifications((prev) => {
        const changed: AppNotification[] = []
        const next = prev.map((n) => {
          if (n.read || n.taskId !== p.taskId) return n
          const u = { ...n, read: true }
          changed.push(u)
          return u
        })
        if (changed.length) void db.saveNotifications(changed)
        return changed.length ? next : prev
      })
    },
    [pendingComplete, saveOne, toast],
  )

  const cancelComplete = useCallback(() => setPendingComplete(null), [])

  /* ---------------- Fotoğraf / video ---------------- */

  const addAttachments = useCallback(
    async (
      taskId: string,
      files: File[],
      stage: Attachment['stage'],
      dayKey: string | null,
    ) => {
      const media = files.filter(isMediaFile)
      if (media.length < files.length) toast('Sadece fotoğraf ve video eklenebilir.', 'warn')
      if (!media.length) return
      if (media.some((f) => f.size > LARGE_VIDEO_BYTES)) {
        toast('Büyük video: kaydetmek biraz sürebilir ve cihazda çok yer kaplar.', 'warn')
      }
      // Tarayıcının verileri kendiliğinden silmemesini iste
      void navigator.storage?.persist?.()
      try {
        const list = await Promise.all(
          media.map((f) => fileToAttachment(f, taskId, stage, dayKey)),
        )
        await db.saveAttachments(list)
        setAttachments((prev) => [...prev, ...list])
        const photos = list.filter((a) => a.kind === 'image').length
        const videos = list.length - photos
        toast(
          [photos && `${photos} fotoğraf`, videos && `${videos} video`]
            .filter(Boolean)
            .join(', ') + ' eklendi.',
          'success',
        )
      } catch {
        toast('Dosya kaydedilemedi. Cihazda yer kalmamış olabilir.', 'warn')
      }
    },
    [toast],
  )

  const addAttachmentsRef = useRef(addAttachments)
  addAttachmentsRef.current = addAttachments

  const removeAttachment = useCallback(async (id: string) => {
    await db.deleteAttachments([id])
    setAttachments((prev) => prev.filter((a) => a.id !== id))
  }, [])

  const removeTask = useCallback(async (id: string) => {
    await db.deleteTask(id)
    setTasks((prev) => prev.filter((t) => t.id !== id))
    setAttachments((prev) => {
      const gone = prev.filter((a) => a.taskId === id).map((a) => a.id)
      if (gone.length) void db.deleteAttachments(gone)
      return gone.length ? prev.filter((a) => a.taskId !== id) : prev
    })
    setSelectedTaskIdState((cur) => (cur === id ? null : cur))
  }, [])

  const reorderTasks = useCallback(async (orderedIds: string[]) => {
    setTasks((prev) => {
      const map = new Map(prev.map((t) => [t.id, t]))
      const updated: Task[] = []
      orderedIds.forEach((id, index) => {
        const task = map.get(id)
        if (task) {
          updated.push({ ...task, order: index + 1 })
          map.delete(id)
        }
      })
      void db.saveAllTasks(updated)
      return [...updated, ...map.values()]
    })
  }, [])

  const addSubtask = useCallback(async (taskId: string, title: string) => {
    saveOne(taskId, (t) => ({
      ...t,
      subtasks: [...t.subtasks, createSubtask(title)],
      updatedAt: new Date().toISOString(),
    }))
  }, [saveOne])

  const updateSubtask = useCallback(
    (taskId: string, subId: string, patch: { title?: string; assigneeId?: string | null }) => {
      saveOne(taskId, (t) => ({
        ...t,
        subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, ...patch } : s)),
        updatedAt: new Date().toISOString(),
      }))
    },
    [saveOne],
  )

  const removeSubtask = useCallback(async (taskId: string, subtaskId: string) => {
    saveOne(taskId, (t) => ({
      ...t,
      subtasks: t.subtasks.filter((s) => s.id !== subtaskId),
      updatedAt: new Date().toISOString(),
    }))
  }, [saveOne])

  /* ---------------- Devreden işler ---------------- */

  const dismissCarryover = useCallback(() => {
    setCarryoverOpen(false)
    setNotifications((prev) => {
      const changed = prev.filter((n) => n.kind === 'carryover' && !n.read)
      if (!changed.length) return prev
      const read = changed.map((n) => ({ ...n, read: true }))
      void db.saveNotifications(read)
      return prev.map((n) => read.find((r) => r.id === n.id) ?? n)
    })
    setSettings((prev) => {
      const next = { ...prev, lastCarryoverPrompt: todayKey() }
      void db.saveSettings(next)
      return next
    })
  }, [])

  const carryOver = useCallback(
    (items: Leftover[]) => {
      const todayIso = fromDateInputValue(todayKey())
      const changed: Task[] = []
      const all = tasksRef.current.map((t) => {
        const item = items.find((i) => i.task.id === t.id)
        if (!item) return t
        const next: Task =
          item.kind === 'daily'
            ? // Kaçırılan gün sona eklenir; diğer günler etkilenmez
              { ...t, durationDays: normalizeDuration(getDuration(t) + 1) }
            : { ...t, dueDate: todayIso, durationDays: 1 }
        next.updatedAt = new Date().toISOString()
        changed.push(next)
        return next
      })
      void db.saveAllTasks(changed)
      tasksRef.current = all
      setTasks(all)
      if (changed.length) toast(`${changed.length} iş bugüne aktarıldı.`, 'success')
      dismissCarryover()
    },
    [dismissCarryover, toast],
  )

  /* ---------------- Bildirim aksiyonları ---------------- */

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => {
      const n = prev.find((x) => x.id === id)
      if (!n || n.read) return prev
      const u = { ...n, read: true }
      void db.saveNotifications([u])
      return prev.map((x) => (x.id === id ? u : x))
    })
  }, [])

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.read ? n : { ...n, read: true }))
      void db.saveNotifications(next)
      return next
    })
  }, [])

  const clearNotifications = useCallback(() => {
    setNotifications((prev) => {
      void db.deleteNotifications(prev.map((n) => n.id))
      return []
    })
  }, [])

  const openNotification = useCallback(
    (n: AppNotification) => {
      markNotificationRead(n.id)
      if (n.kind === 'carryover') {
        setViewState('overdue')
        setCarryoverOpen(true)
        return
      }
      if (!n.taskId) return
      const task = tasksRef.current.find((t) => t.id === n.taskId)
      if (!task) return
      const day = n.dayKey ?? todayKey()
      setViewState(day === todayKey() ? 'today' : `day:${day}`)
      selectTask(task.id, n.dayKey)
    },
    [markNotificationRead, selectTask],
  )

  const openNotificationRef = useRef<((n: AppNotification) => void) | null>(null)
  openNotificationRef.current = openNotification

  /* ---------------- Ayarlar / veri ---------------- */

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch }
      void db.saveSettings(next)
      return next
    })
  }, [])

  const downloadExport = useCallback(() => {
    const data = exportData(projects, tasks, people, settings)
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `odak-backup-${new Date().toISOString().slice(0, 10)}.json`
    a.click()
    URL.revokeObjectURL(url)
  }, [projects, tasks, people, settings])

  const importFromFile = useCallback(async (file: File) => {
    const text = await file.text()
    const parsed = parseImport(JSON.parse(text))
    await db.replaceAllData(parsed.projects, parsed.tasks, parsed.people, parsed.settings)
    setProjects(parsed.projects)
    setTasks(parsed.tasks)
    setPeople(parsed.people)
    setSettings(parsed.settings)
    setSelectedTaskIdState(null)
    setViewState('today')
  }, [])

  const clearCompleted = useCallback(async () => {
    const completed = tasks.filter((t) => t.completed)
    await Promise.all(completed.map((t) => db.deleteTask(t.id)))
    const ids = new Set(completed.map((t) => t.id))
    const gone = attachments.filter((a) => ids.has(a.taskId))
    if (gone.length) {
      await db.deleteAttachments(gone.map((a) => a.id))
      setAttachments((prev) => prev.filter((a) => !ids.has(a.taskId)))
    }
    setTasks((prev) => prev.filter((t) => !t.completed))
    setSelectedTaskIdState((cur) =>
      cur && completed.some((t) => t.id === cur) ? null : cur,
    )
  }, [tasks, attachments])

  const value: TodoContextValue = {
    ready,
    now,
    attachments,
    addAttachments,
    removeAttachment,
    projects,
    tasks,
    people,
    notifications,
    unreadCount,
    settings,
    view,
    selectedTaskId,
    selectedDayKey,
    searchOpen,
    tags,
    pendingComplete,
    toasts,
    leftovers,
    carryoverOpen,
    peopleOpen,
    setView,
    setSelectedTaskId,
    selectTask,
    setSearchOpen,
    setCarryoverOpen,
    setPeopleOpen,
    personName,
    addProject,
    updateProject,
    removeProject,
    addPerson,
    updatePerson,
    removePerson,
    addTask,
    updateTask,
    requestToggle,
    requestSubtaskToggle,
    confirmComplete,
    cancelComplete,
    removeTask,
    reorderTasks,
    addSubtask,
    updateSubtask,
    removeSubtask,
    carryOver,
    dismissCarryover,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    openNotification,
    toast,
    updateSettings,
    downloadExport,
    importFromFile,
    clearCompleted,
  }

  return <TodoContext.Provider value={value}>{children}</TodoContext.Provider>
}

export function useTodo() {
  const ctx = useContext(TodoContext)
  if (!ctx) throw new Error('useTodo must be used within TodoProvider')
  return ctx
}
