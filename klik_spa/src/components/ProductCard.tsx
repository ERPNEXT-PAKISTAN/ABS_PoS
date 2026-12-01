"use client"

import { Package, Plus, ScanLine } from "lucide-react"
import ItemHistoryButton from "./ItemHistoryButton"
import type { MenuItem } from "../../types"

interface ProductCardProps {
  item: MenuItem
  onAddToCart: (item: MenuItem) => void
  isMobile?: boolean
  showItemCode?: boolean
  showImageArea?: boolean
  scannerOnly?: boolean
}

export default function ProductCard({ item, onAddToCart, isMobile = false, showItemCode = false, showImageArea = true, scannerOnly = false }: ProductCardProps) {
  const title = showItemCode ? item.id : item.name
  const inStock = item.available > 0
  const canAdd = inStock && !scannerOnly

  return (
    <article className="relative flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors focus-within:border-beveren-400 hover:border-beveren-400 dark:border-slate-700 dark:bg-gray-800">
      {canAdd && (
        <button
          type="button"
          className="absolute inset-0 z-10 cursor-pointer touch-manipulation rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-beveren-600"
          aria-label={`Add ${title} to cart`}
          onClick={() => onAddToCart(item)}
        />
      )}
      {showImageArea && <div className={`relative m-1.5 flex items-center justify-center overflow-hidden rounded-xl bg-slate-100 dark:bg-gray-900 ${isMobile ? "aspect-[4/3]" : "aspect-[5/4]"}`}>
        {item.image ? (
          <img src={item.image} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" decoding="async" crossOrigin="anonymous" />
        ) : (
          <Package className="size-10 text-slate-400 dark:text-slate-500" aria-hidden="true" />
        )}
        {Boolean(item.discount) && (
          <span className="absolute start-2 top-2 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-900">−{item.discount}%</span>
        )}
      </div>}

      <div className={`flex flex-1 flex-col px-3 pb-3 sm:px-3.5 ${showImageArea ? "pt-1.5" : "pt-3"}`}>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="truncate text-xs text-slate-500 dark:text-slate-400" title={item.category}>
            {item.category}
            {item.category_arabic && <span className="ms-1" dir="rtl">{item.category_arabic}</span>}
          </p>
          {!showImageArea && Boolean(item.discount) && <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-900">−{item.discount}%</span>}
        </div>
        <h3 className="mt-1 line-clamp-2 min-h-[2.4em] [overflow-wrap:anywhere] text-sm font-semibold leading-[1.2] text-slate-900 dark:text-white" title={title}>{title}</h3>
        {!showItemCode && item.name_arabic && (
          <p className="mt-1 truncate text-xs text-slate-600 dark:text-slate-300" dir="rtl" title={item.name_arabic}>{item.name_arabic}</p>
        )}
        <div className="mt-auto pt-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-1 text-beveren-900 dark:text-beveren-200" dir="ltr">
            {item.currency_symbol && <span className="text-xs font-medium">{item.currency_symbol}</span>}
            <strong className="text-lg font-bold leading-none tabular-nums sm:text-xl">{item.price.toFixed(2)}</strong>
            {item.uom && <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/ {item.uom}</span>}
          </div>
          <div className="mt-2 flex min-h-5 items-center gap-1.5 text-xs font-medium">
            <span className={`size-1.5 shrink-0 rounded-full ${inStock ? "bg-emerald-500" : "bg-rose-500"}`} aria-hidden="true" />
            <span className={inStock ? "text-emerald-800 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300"}>
              {inStock ? `${item.available} in stock` : "Out of stock"}
            </span>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 dark:border-slate-700">
          <div className="relative z-20">
            <ItemHistoryButton itemCode={item.id} itemUom={item.uom} itemName={item.name} compact={isMobile} />
          </div>
          {canAdd ? (
            <span className="flex min-h-8 items-center gap-1 rounded-lg bg-beveren-700 px-2 text-xs font-semibold text-white" aria-hidden="true">
              <Plus className="size-4" /> Add
            </span>
          ) : scannerOnly && inStock && (
            <span className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300"><ScanLine className="size-4" aria-hidden="true" /> Scan only</span>
          )}
        </div>
      </div>
    </article>
  )
}
