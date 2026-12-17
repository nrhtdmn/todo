export type Priority = 'low' | 'medium' | 'high' | 'urgent'

export type ViewId =
  | 'inbox'
  | 'today'
  | 'upcoming'
  | 'completed'
  | 'overdue'
  | 'delegated'
  | 'agenda'
  | 'stats'
  | `project:${string}`
  | `tag:${string}`
  | `day:${string}`
  | `person:${string}`

/** Bir tamamlama kaydı: ne zaman ve kim (null = ben). */
export interface CompletionMark {
  at: string
  by: string | null
}

export interface Subtask {
  id: string
  title: string
  completed: boolean
  /** undefined/null = ana görevin sorumlusu */
  assigneeId?: string | null
  completedAt?: string | null
  completedBy?: string | null
}

export interface Project {
  id: string
  name: string
  color: string
  icon: string
  createdAt: string
  order: number
}

export interface Person {
  id: string
  name: string
  color: string
  createdAt: string
}

/**
 * single: N gün süren tek iş — tamamlanınca biter.
 * daily : N gün boyunca her gün ayrı yapılan iş — her gün ayrı işaretlenir.
 */
export type SpanMode = 'single' | 'daily'

export interface Task {
  id: string
  title: string
  notes: string
  completed: boolean
  completedAt: string | null
  completedBy: string | null
  priority: Priority
  /** Başlangıç günü (ISO, öğlen 12:00). */
  dueDate: string | null
  /** "HH:mm" — isteğe bağlı başlangıç saati. */
  startTime: string | null
  /** "HH:mm" — isteğe bağlı bitiş saati. */
  endTime: string | null
  /** Kaç gün süreceği. Boş/eksik = 1 gün. Başlangıç dueDate. */
  durationDays: number
  spanMode: SpanMode
  /** daily modda gün bazında tamamlananlar: yyyy-MM-dd -> kayıt */
  completedDays: Record<string, CompletionMark>
  /** daily modda gün bazında tamamlanan alt görev id'leri */
  subtaskDays: Record<string, string[]>
  /** null = ben yapıyorum */
  assigneeId: string | null
  projectId: string | null
  tags: string[]
  subtasks: Subtask[]
  createdAt: string
  updatedAt: string
  order: number
  recurring: RecurringRule | null
}

export interface RecurringRule {
  frequency: 'daily' | 'weekly' | 'monthly'
  interval: number
}

/** Göreve eklenen fotoğraf/video. Dosya IndexedDB'de Blob olarak durur. */
export interface Attachment {
  id: string
  taskId: string
  kind: 'image' | 'video'
  mime: string
  name: string
  size: number
  /** task: göreve eklenen; completion: bitirirken eklenen kanıt */
  stage: 'task' | 'completion'
  /** Her gün ayrı işlerde hangi güne ait (yoksa null) */
  dayKey: string | null
  createdAt: string
  blob: Blob
}

export type NotificationKind = 'due' | 'start' | 'carryover' | 'conflict'

export interface AppNotification {
  id: string
  kind: NotificationKind
  taskId: string | null
  dayKey: string | null
  title: string
  body: string
  createdAt: string
  read: boolean
}

export interface AppSettings {
  theme: 'dark' | 'light' | 'system'
  compactMode: boolean
  showCompleted: boolean
  confirmOnComplete: boolean
  notifyOnStart: boolean
  systemNotifications: boolean
  lastCarryoverPrompt: string | null
}

export interface AppData {
  version: 1 | 2
  projects: Project[]
  tasks: Task[]
  people?: Person[]
  settings: AppSettings
  exportedAt: string
}

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Düşük',
  medium: 'Orta',
  high: 'Yüksek',
  urgent: 'Acil',
}

export const PROJECT_COLORS = [
  '#7c6cf2',
  '#3ecf8e',
  '#5b8def',
  '#f0a05a',
  '#e86a6a',
  '#22d3ee',
  '#f472b6',
  '#a3e635',
] as const

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  compactMode: false,
  showCompleted: true,
  confirmOnComplete: true,
  notifyOnStart: false,
  systemNotifications: false,
  lastCarryoverPrompt: null,
}

export const ME_ID = 'me'
