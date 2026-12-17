import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type {
  AppNotification,
  AppSettings,
  Attachment,
  Person,
  Project,
  Task,
} from '../types'
import { DEFAULT_SETTINGS } from '../types'

interface OdakDB extends DBSchema {
  projects: {
    key: string
    value: Project
    indexes: { 'by-order': number }
  }
  tasks: {
    key: string
    value: Task
    indexes: { 'by-order': number; 'by-project': string; 'by-completed': number }
  }
  settings: {
    key: string
    value: AppSettings & { id: string }
  }
  people: {
    key: string
    value: Person
  }
  notifications: {
    key: string
    value: AppNotification
  }
  attachments: {
    key: string
    value: Attachment
    indexes: { 'by-task': string }
  }
}

const DB_NAME = 'odak-todo'
const DB_VERSION = 3

let dbPromise: Promise<IDBPDatabase<OdakDB>> | null = null

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<OdakDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) {
          const projects = db.createObjectStore('projects', { keyPath: 'id' })
          projects.createIndex('by-order', 'order')

          const tasks = db.createObjectStore('tasks', { keyPath: 'id' })
          tasks.createIndex('by-order', 'order')
          tasks.createIndex('by-project', 'projectId')
          tasks.createIndex('by-completed', 'completed')

          db.createObjectStore('settings', { keyPath: 'id' })
        }
        if (oldVersion < 2) {
          db.createObjectStore('people', { keyPath: 'id' })
          db.createObjectStore('notifications', { keyPath: 'id' })
        }
        if (oldVersion < 3) {
          const att = db.createObjectStore('attachments', { keyPath: 'id' })
          att.createIndex('by-task', 'taskId')
        }
      },
    })
  }
  return dbPromise
}

export async function loadProjects(): Promise<Project[]> {
  const db = await getDB()
  const all = await db.getAll('projects')
  return all.sort((a, b) => a.order - b.order)
}

export async function saveProject(project: Project): Promise<void> {
  const db = await getDB()
  await db.put('projects', project)
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('projects', id)
  const tasks = await db.getAllFromIndex('tasks', 'by-project', id)
  const tx = db.transaction('tasks', 'readwrite')
  await Promise.all([
    ...tasks.map((t) => tx.store.put({ ...t, projectId: null })),
    tx.done,
  ])
}

export async function loadTasks(): Promise<Task[]> {
  const db = await getDB()
  const all = await db.getAll('tasks')
  return all.sort((a, b) => a.order - b.order)
}

export async function saveTask(task: Task): Promise<void> {
  const db = await getDB()
  await db.put('tasks', task)
}

export async function deleteTask(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('tasks', id)
}

export async function saveAllTasks(tasks: Task[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('tasks', 'readwrite')
  await Promise.all([...tasks.map((t) => tx.store.put(t)), tx.done])
}

export async function loadPeople(): Promise<Person[]> {
  const db = await getDB()
  const all = await db.getAll('people')
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function savePerson(person: Person): Promise<void> {
  const db = await getDB()
  await db.put('people', person)
}

export async function deletePerson(id: string): Promise<void> {
  const db = await getDB()
  await db.delete('people', id)
}

export async function loadNotifications(): Promise<AppNotification[]> {
  const db = await getDB()
  const all = await db.getAll('notifications')
  return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export async function saveNotifications(list: AppNotification[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('notifications', 'readwrite')
  await Promise.all([...list.map((n) => tx.store.put(n)), tx.done])
}

export async function deleteNotifications(ids: string[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('notifications', 'readwrite')
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done])
}

export async function loadAttachments(): Promise<Attachment[]> {
  const db = await getDB()
  const all = await db.getAll('attachments')
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

export async function saveAttachments(list: Attachment[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('attachments', 'readwrite')
  await Promise.all([...list.map((a) => tx.store.put(a)), tx.done])
}

export async function deleteAttachments(ids: string[]): Promise<void> {
  const db = await getDB()
  const tx = db.transaction('attachments', 'readwrite')
  await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done])
}

export async function loadSettings(): Promise<AppSettings> {
  const db = await getDB()
  const row = await db.get('settings', 'app')
  if (!row) return { ...DEFAULT_SETTINGS }
  const { id: _, ...settings } = row
  return { ...DEFAULT_SETTINGS, ...settings }
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await getDB()
  await db.put('settings', { id: 'app', ...settings })
}

export async function replaceAllData(
  projects: Project[],
  tasks: Task[],
  people: Person[],
  settings: AppSettings,
): Promise<void> {
  const db = await getDB()
  const tx = db.transaction(
    ['projects', 'tasks', 'people', 'settings'],
    'readwrite',
  )
  await tx.objectStore('projects').clear()
  await tx.objectStore('tasks').clear()
  await tx.objectStore('people').clear()
  await Promise.all([
    ...projects.map((p) => tx.objectStore('projects').put(p)),
    ...tasks.map((t) => tx.objectStore('tasks').put(t)),
    ...people.map((p) => tx.objectStore('people').put(p)),
    tx.objectStore('settings').put({ id: 'app', ...settings }),
    tx.done,
  ])
}
