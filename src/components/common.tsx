import type { Person } from '../types'
import { useTodo } from '../store/TodoContext'

export function Avatar({
  person,
  size = 22,
}: {
  person: Person | null | undefined
  size?: number
}) {
  const name = person?.name ?? 'Ben'
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toLocaleUpperCase('tr'))
    .join('')
  return (
    <span
      className={`avatar ${person ? '' : 'me'}`}
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: person?.color,
      }}
      title={name}
      aria-hidden
    >
      {initials || '?'}
    </span>
  )
}

export function AssigneeSelect({
  value,
  onChange,
  id,
  inheritLabel,
  className = 'field-control',
}: {
  value: string | null | undefined
  onChange: (id: string | null) => void
  id?: string
  /** Alt görevlerde: "ana görevle aynı" seçeneği */
  inheritLabel?: string
  className?: string
}) {
  const { people, setPeopleOpen } = useTodo()
  return (
    <select
      id={id}
      className={className}
      value={value ?? ''}
      onChange={(e) => {
        if (e.target.value === '__add') {
          setPeopleOpen(true)
          return
        }
        onChange(e.target.value || null)
      }}
    >
      <option value="">{inheritLabel ?? 'Ben (kendim yapacağım)'}</option>
      {people.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
      <option value="__add">+ Kişi ekle…</option>
    </select>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div className={`segmented ${size}`} role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          className={value === o.value ? 'active' : ''}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
