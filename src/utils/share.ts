import { format } from 'date-fns'
import { tr } from 'date-fns/locale'
import type { Attachment, Person, Project, Task } from '../types'
import { PRIORITY_LABELS } from '../types'
import {
  dailyProgress,
  formatMinutes,
  getDuration,
  isDaily,
  isDoneOn,
  isOverdue,
  isSubtaskDone,
  keyToDate,
  lastDayKey,
  firstDayKey,
  taskDayKeys,
  timeRange,
  todayKey,
} from './dates'

export interface ShareOptions {
  notes: boolean
  subtasks: boolean
  /** Her gün ayrı işlerde gün gün durum listesi */
  dayList: boolean
}

function dayLabel(key: string, time: string | null): string {
  const d = format(keyToDate(key), 'd MMMM yyyy EEEE', { locale: tr })
  return time ? `${d}, ${time}` : d
}

/**
 * WhatsApp / BiP / Telegram'da düzgün görünen düz metin.
 * *kalın* yazım WhatsApp ve BiP'te kalın görünür.
 */
export function buildShareText(
  task: Task,
  ctx: {
    people: Person[]
    projects: Project[]
    attachments: Attachment[]
    dayKey: string | null
  },
  opts: ShareOptions,
): string {
  const person = (id: string | null | undefined) =>
    id ? (ctx.people.find((p) => p.id === id)?.name ?? 'Bilinmeyen') : 'Ben'
  const lines: string[] = []
  const daily = isDaily(task)

  lines.push(`📌 *${task.title.trim()}*`)
  lines.push('')

  // Zaman
  const first = firstDayKey(task)
  const last = lastDayKey(task)
  if (first && last) {
    const days = getDuration(task)
    if (days === 1) {
      lines.push(`📅 Tarih: ${dayLabel(first, null)}`)
      if (task.startTime || task.endTime) {
        lines.push(
          `🕒 Saat: ${task.startTime ?? '—'}${task.endTime ? ` – ${task.endTime}` : ''}`,
        )
      }
    } else {
      lines.push(`📅 Başlangıç: ${dayLabel(first, daily ? null : task.startTime)}`)
      lines.push(`🏁 Bitiş: ${dayLabel(last, daily ? null : task.endTime)}`)
      if (daily && (task.startTime || task.endTime)) {
        lines.push(
          `🕒 Her gün: ${task.startTime ?? '—'}${task.endTime ? ` – ${task.endTime}` : ''}`,
        )
      }
    }
    const range = timeRange(task)
    const dur = [`${days} gün`]
    if (range) dur.push(`günde ${formatMinutes(range[1] - range[0])}`)
    lines.push(`⏱️ Süre: ${dur.join(' · ')}`)
  } else {
    lines.push('📅 Tarih: belirlenmedi')
  }

  // Durum
  if (daily) {
    const p = dailyProgress(task)
    lines.push(`🔁 Her gün ayrı yapılan iş`)
    if (task.completed) {
      lines.push(`✅ Durum: Tamamlandı (${p.done}/${p.total} gün)`)
    } else {
      const today = todayKey()
      const todayDone = isDoneOn(task, today)
      const covers = first && last && today >= first && today <= last
      lines.push(
        `⏳ Durum: ${p.done}/${p.total} gün tamamlandı` +
          (covers ? (todayDone ? ' · bugün yapıldı ✅' : ' · bugün henüz yapılmadı') : ''),
      )
      if (isOverdue(task)) lines.push('⚠️ Süresi geçti')
    }
  } else if (task.completed) {
    const when = task.completedAt
      ? format(new Date(task.completedAt), 'd MMMM HH:mm', { locale: tr })
      : ''
    lines.push(`✅ Durum: Tamamlandı${when ? ` · ${when}` : ''} · ${person(task.completedBy)}`)
  } else if (isOverdue(task)) {
    lines.push('⚠️ Durum: Süresi geçti, henüz bitmedi')
  } else {
    lines.push('⏳ Durum: Devam ediyor')
  }

  lines.push(`👤 Yapacak: ${person(task.assigneeId)}`)
  if (task.priority !== 'medium') lines.push(`⚡ Öncelik: ${PRIORITY_LABELS[task.priority]}`)
  const project = ctx.projects.find((p) => p.id === task.projectId)
  if (project) lines.push(`📁 Proje: ${project.name}`)
  if (task.tags.length) lines.push(`🏷️ ${task.tags.map((t) => `#${t}`).join(' ')}`)

  // Gün gün
  if (daily && opts.dayList) {
    lines.push('')
    lines.push('*Günler*')
    for (const k of taskDayKeys(task)) {
      const mark = task.completedDays[k] ? '✅' : k < todayKey() ? '❌' : '⬜'
      lines.push(`${mark} ${format(keyToDate(k), 'd MMM EEE', { locale: tr })}`)
    }
  }

  // Alt görevler
  if (opts.subtasks && task.subtasks.length) {
    const dayKey = daily ? ctx.dayKey : null
    const done = task.subtasks.filter((s) => isSubtaskDone(task, s.id, dayKey)).length
    lines.push('')
    lines.push(`*Alt görevler* (${done}/${task.subtasks.length})`)
    for (const s of task.subtasks) {
      const who = s.assigneeId && s.assigneeId !== task.assigneeId ? ` (${person(s.assigneeId)})` : ''
      lines.push(`${isSubtaskDone(task, s.id, dayKey) ? '✅' : '⬜'} ${s.title}${who}`)
    }
  }

  // Notlar
  if (opts.notes && task.notes.trim()) {
    lines.push('')
    lines.push('*Notlar*')
    lines.push(task.notes.trim())
  }

  // Ekler
  const atts = ctx.attachments.filter((a) => a.taskId === task.id)
  if (atts.length) {
    const photos = atts.filter((a) => a.kind === 'image').length
    const videos = atts.length - photos
    const proof = atts.filter((a) => a.stage === 'completion').length
    lines.push('')
    lines.push(
      `📎 ${[photos && `${photos} fotoğraf`, videos && `${videos} video`].filter(Boolean).join(', ')}` +
        (proof ? ` (${proof} tanesi bitiş kanıtı)` : ''),
    )
  }

  lines.push('')
  lines.push('— Odak ile paylaşıldı')
  return lines.join('\n')
}

export function attachmentToFile(a: Attachment, index: number): File {
  const ext =
    a.mime.split('/')[1]?.replace('quicktime', 'mov').replace('jpeg', 'jpg') ??
    (a.kind === 'image' ? 'jpg' : 'mp4')
  const base = a.stage === 'completion' ? 'bitis' : 'gorev'
  return new File([a.blob], `${base}-${index + 1}.${ext}`, { type: a.mime })
}
