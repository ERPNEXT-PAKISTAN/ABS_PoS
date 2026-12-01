"use client"

import { Package, Plus, ScanLine } from "lucide-react"
import ItemHistoryButton from "./ItemHistoryButton"
import type { MenuItem } from "../../types"

interface ProductLineViewProps {
  items: MenuItem[]
  onAddToCart: (item: MenuItem) => void
  isMobile?: boolean
  scannerOnly?: boolean
  showItemCode?: boolean
}

export default function ProductLineView({ items, onAddToCart, isMobile = false, showItemCode = false, scannerOnly = false }: ProductLineViewProps) {
  return (
    <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-gray-800">
      {items.map(item => {
        const title = showItemCode ? item.id : item.name
        const inStock = item.available > 0
        const canAdd = inStock && !scannerOnly
        return (
          <li key={item.id} className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-3 hover:bg-slate-50 dark:hover:bg-gray-900/40 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:px-4">
            <div className="row-span-2 flex size-11 items-center justify-center overflow-hidden rounded-lg bg-slate-100 dark:bg-gray-900 sm:row-span-1 sm:size-12">
              {item.image ? (
                <img src={item.image} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" crossOrigin="anonymous" />
              ) : (
                <Package className="size-5 text-slate-400" aria-hidden="true" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="line-clamp-2 [overflow-wrap:anywhere] text-sm font-semibold text-slate-900 dark:text-white" title={title}>{title}</h3>
              {!showItemCode && item.name_arabic && <p className="truncate text-xs text-slate-600 dark:text-slate-300" dir="rtl">{item.name_arabic}</p>}
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">{item.category}{item.category_arabic && <span className="ms-1" dir="rtl">{item.category_arabic}</span>}</p>
            </div>
            <div className="text-end">
              <p className="text-sm font-bold tabular-nums text-beveren-900 dark:text-beveren-200" dir="ltr">{item.currency_symbol} {item.price.toFixed(2)}</p>
              <p className={`text-xs ${inStock ? "text-emerald-800 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}`}>
                {inStock ? `${item.available} ${item.uom || "in stock"}` : "Out of stock"}
              </p>
            </div>
            <div className="col-start-2 col-span-2 flex items-center justify-end gap-2 sm:col-span-1 sm:col-start-auto">
              <div className="relative z-20">
                <ItemHistoryButton itemCode={item.id} itemUom={item.uom} itemName={item.name} compact={isMobile} />
              </div>
              {canAdd ? (
                <button type="button" className="flex min-h-8 items-center gap-1 rounded-lg bg-beveren-700 px-2 text-xs font-semibold text-white hover:bg-beveren-800 after:absolute after:inset-0 after:z-10 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-beveren-600" aria-label={`Add ${title} to cart`} onClick={() => onAddToCart(item)}>
                  <Plus className="size-4" aria-hidden="true" /> Add
                </button>
              ) : scannerOnly && inStock && (
                <span className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300"><ScanLine className="size-4" aria-hidden="true" /> Scan only</span>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
