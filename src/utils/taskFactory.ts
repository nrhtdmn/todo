import { nanoid } from 'nanoid'
import type {
  AppData,
  AppSettings,
  Person,
  Priority,
  Project,
  Subtask,
  Task,
} from '../types'
import { DEFAULT_SETTINGS, PROJECT_COLORS } from '../types'
import * as db from '../db'

const SEED_KEY = 'odak-seeded-v1'

function now() {
  return new Date().toISOString()
}

export function normalizeDuration(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n) || n < 1) return 1
  return Math.min(365, Math.floor(n))
}

export function normalizeTime(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  if (h > 23 || min > 59) return null
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`
}

/** Eski kayıtları yeni şemaya tamamlar. */
export function normalizeTask(raw: Partial<Task> & { id: string; title: string }): Task {
  const ts = raw.createdAt ?? now()
  return {
    id: raw.id,
    title: raw.title,
    notes: raw.notes ?? '',
    completed: !!raw.completed,
    completedAt: raw.completedAt ?? (raw.completed ? (raw.updatedAt ?? ts) : null),
    completedBy: raw.completedBy ?? (raw.completed ? (raw.assigneeId ?? null) : null),
    priority: raw.priority ?? 'medium',
    dueDate: raw.dueDate ?? null,
    startTime: normalizeTime(raw.startTime),
    endTime: normalizeTime(raw.endTime),
    durationDays: normalizeDuration(raw.durationDays),
    spanMode: raw.spanMode === 'daily' ? 'daily' : 'single',
    completedDays: raw.completedDays ?? {},
    subtaskDays: raw.subtaskDays ?? {},
    assigneeId: raw.assigneeId ?? null,
    projectId: raw.projectId ?? null,
    tags: raw.tags ?? [],
    subtasks: (raw.subtasks ?? []).map((s) => ({
      ...s,
      assigneeId: s.assigneeId ?? null,
    })),
    createdAt: ts,
    updatedAt: raw.updatedAt ?? ts,
    order: raw.order ?? Date.now(),
    recurring: raw.recurring ?? null,
  }
}

export function createProject(
  name: string,
  order: number,
  color?: string,
): Project {
  return {
    id: nanoid(),
    name,
    color: color ?? PROJECT_COLORS[order % PROJECT_COLORS.length],
    icon: 'folder',
    createdAt: now(),
    order,
  }
}

export function createPerson(name: string, index: number, color?: string): Person {
  return {
    id: nanoid(),
    name,
    color: color ?? PROJECT_COLORS[(index + 2) % PROJECT_COLORS.length],
    createdAt: now(),
  }
}

export function createTask(partial: Partial<Task> & { title: string }): Task {
  const timestamp = now()
  return normalizeTask({
    ...partial,
    id: nanoid(),
    createdAt: timestamp,
    updatedAt: timestamp,
  })
}

export function createSubtask(title: string, assigneeId: string | null = null): Subtask {
  return { id: nanoid(), title, completed: false, assigneeId }
}

type Loaded = {
  projects: Project[]
  tasks: Task[]
  people: Person[]
  settings: AppSettings
}

let seedPromise: Promise<Loaded> | null = null

/** Tek seferlik: StrictMode'da iki kez çağrılsa bile örnek veri bir kez eklenir. */
export function seedIfEmpty(): Promise<Loaded> {
  if (!seedPromise) seedPromise = doSeed().finally(() => {
    setTimeout(() => { seedPromise = null }, 0)
  })
  return seedPromise
}

async function doSeed(): Promise<Loaded> {
  const [existingProjects, existingTasks, people, settings] = await Promise.all([
    db.loadProjects(),
    db.loadTasks(),
    db.loadPeople(),
    db.loadSettings(),
  ])

  if (existingProjects.length || existingTasks.length || localStorage.getItem(SEED_KEY)) {
    return {
      projects: existingProjects,
      tasks: existingTasks.map(normalizeTask),
      people,
      settings,
    }
  }

  const work = createProject('İş', 0, PROJECT_COLORS[2])
  const personal = createProject('Kişisel', 1, PROJECT_COLORS[1])
  const learning = createProject('Öğrenme', 2, PROJECT_COLORS[0])

  const today = new Date()
  today.setHours(12, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  const tasks: Task[] = [
    createTask({
      title: 'Odak uygulamasını keşfet',
      notes: 'Klavye kısayolları: Ctrl+K arama, N yeni görev, / odaklan.',
      priority: 'high',
      dueDate: today.toISOString(),
      projectId: personal.id,
      tags: ['başlangıç'],
      order: 1,
      subtasks: [
        createSubtask('Bir proje oluştur'),
        createSubtask('Kişiler listesine birini ekle'),
        createSubtask('Ajandaya göz at'),
      ],
    }),
    createTask({
      title: 'Yunanca çalış',
      priority: 'medium',
      dueDate: today.toISOString(),
      startTime: '19:00',
      endTime: '20:00',
      durationDays: 10,
      spanMode: 'daily',
      projectId: learning.id,
      tags: ['dil'],
      order: 2,
    }),
    createTask({
      title: 'Haftalık planı gözden geçir',
      priority: 'medium',
      dueDate: tomorrow.toISOString(),
      startTime: '09:00',
      endTime: '10:00',
      projectId: work.id,
      tags: ['planlama'],
      order: 3,
    }),
  ]

  const projects = [work, personal, learning]
  await Promise.all([
    ...projects.map((p) => db.saveProject(p)),
    ...tasks.map((t) => db.saveTask(t)),
    db.saveSettings(settings),
  ])
  localStorage.setItem(SEED_KEY, '1')

  return { projects, tasks, people, settings }
}

export function exportData(
  projects: Project[],
  tasks: Task[],
  people: Person[],
  settings: AppSettings,
): AppData {
  return {
    version: 2,
    projects,
    tasks,
    people,
    settings,
    exportedAt: now(),
  }
}

export function parseImport(raw: unknown): {
  projects: Project[]
  tasks: Task[]
  people: Person[]
  settings: AppSettings
} {
  if (!raw || typeof raw !== 'object') throw new Error('Geçersiz dosya')
  const data = raw as Partial<AppData>
  if (!Array.isArray(data.projects) || !Array.isArray(data.tasks)) {
    throw new Error('Dosyada projects/tasks bulunamadı')
  }
  return {
    projects: data.projects,
    tasks: data.tasks.map(normalizeTask),
    people: Array.isArray(data.people) ? data.people : [],
    settings: { ...DEFAULT_SETTINGS, ...data.settings },
  }
}

export const PRIORITY_ORDER: Record<Priority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
}
