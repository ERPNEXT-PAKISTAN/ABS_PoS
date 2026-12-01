import { useEffect, useState } from 'react'

type ItemType = { id: string; name: string; count: number }

export default function ItemTypeFilter() {
  const [types, setTypes] = useState<ItemType[]>([])
  // Product reloads temporarily unmount this header. Keep the active filter so
  // the selected type stays visible while the catalog reloads.
  const [selected, setSelected] = useState(() => window.sessionStorage.getItem('abs-pos-custom-type') || '')

  useEffect(() => {
    fetch('/api/method/klik_pos.api.item.get_item_types_for_pos')
      .then(r => r.ok ? r.json() : Promise.reject(r))
      .then(data => setTypes(Array.isArray(data?.message) ? data.message : []))
      .catch(() => setTypes([]))
  }, [])

  const apply = (value: string) => {
    setSelected(value)
    if (value) window.sessionStorage.setItem('abs-pos-custom-type', value)
    else window.sessionStorage.removeItem('abs-pos-custom-type')
    window.dispatchEvent(new CustomEvent('abs-custom-type-filter', { detail: { custom_type: value } }))
  }

  if (!types.length) return null

  return (
    <div role="group" aria-label="Item type" className="flex min-w-0 items-center gap-1">
      <span className="me-1 text-xs font-medium text-slate-500 dark:text-slate-400" aria-hidden="true">Type</span>
      <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto rounded-lg bg-gray-100 p-1 dark:bg-gray-700">
        {types.map(type => {
          const active = selected === type.id
          return (
            <button
              key={type.id}
              type="button"
              aria-pressed={active}
              title={active ? `Clear ${type.name} filter` : `Show type ${type.name}`}
              onClick={() => apply(active ? '' : type.id)}
              className={`min-h-8 min-w-8 shrink-0 rounded-md px-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-beveren-600 ${active
                ? "bg-beveren-700 text-white dark:bg-beveren-300 dark:text-beveren-950"
                : "text-slate-700 hover:bg-white dark:text-slate-200 dark:hover:bg-gray-600"
              }`}
            >
              {type.name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
