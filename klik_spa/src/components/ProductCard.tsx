"use client"

import { Package, Plus } from "lucide-react"
import ItemHistoryButton from "./ItemHistoryButton"
import type { MenuItem } from "../../types"

interface ProductCardProps {
  item: MenuItem
  onAddToCart: (item: MenuItem) => void
  isMobile?: boolean
  showItemCode?: boolean
  scannerOnly?: boolean
}

export default function ProductCard({ item, onAddToCart, isMobile = false, showItemCode = false, scannerOnly = false }: ProductCardProps) {
  const title = showItemCode ? item.id : item.name
  const isOutOfStock = item.available <= 0
  const canAdd = !isOutOfStock && !scannerOnly
  const formattedPrice = [item.currency_symbol, item.price.toFixed(2)].filter(Boolean).join(" ")

  return (
    <article className="relative flex min-w-0 flex-col rounded-xl border border-slate-200 bg-white transition-colors hover:border-beveren-400 dark:border-slate-700 dark:bg-gray-800">
      {canAdd && (
        <button
          type="button"
          className="peer absolute inset-0 z-10 cursor-pointer touch-manipulation rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-beveren-600"
          aria-label={`Add ${title} to cart`}
          onClick={() => onAddToCart(item)}
        />
      )}
      <div className={`relative flex items-center justify-center rounded-t-xl bg-slate-100 dark:bg-gray-900 ${isMobile ? "h-24" : "h-32"}`}>
        {item.image ? (
          <img src={item.image} alt="" className="h-full w-full rounded-t-xl object-contain p-2" loading="lazy" crossOrigin="anonymous" />
        ) : (
          <Package className="size-8 text-slate-400 dark:text-slate-500" aria-hidden="true" />
        )}
        <span className={`absolute start-2 top-2 rounded-md px-2 py-1 text-xs font-semibold tabular-nums ${isOutOfStock ? "bg-rose-100 text-rose-800 dark:bg-rose-900 dark:text-rose-100" : "bg-white text-slate-700 dark:bg-gray-800 dark:text-slate-100"}`}>
          {isOutOfStock ? "Out of stock" : `${item.available} in stock`}
        </span>
        {Boolean(item.discount) && <span className="absolute bottom-2 start-2 rounded-md bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">−{item.discount}%</span>}
        <div className="absolute bottom-2 end-2 z-20">
          <ItemHistoryButton itemCode={item.id} itemUom={item.uom} itemName={item.name} compact />
        </div>
      </div>
      <div className="flex flex-1 flex-col justify-between gap-3 p-3">
        <div>
          <h3 className="line-clamp-2 break-words text-sm font-semibold leading-snug text-slate-900 dark:text-white" title={title}>{title}</h3>
          {!showItemCode && item.name_arabic && (
            <p className="truncate text-xs text-slate-600 dark:text-slate-300" dir="rtl" title={item.name_arabic}>{item.name_arabic}</p>
          )}
          <p className="mt-1 truncate text-xs text-slate-500 dark:text-slate-400" title={item.category}>
            {item.category}
            {item.category_arabic && <span className="block" dir="rtl">{item.category_arabic}</span>}
          </p>
        </div>
        <div className="flex min-h-8 items-center justify-between gap-1">
          <span className="break-all font-bold tabular-nums text-beveren-800 dark:text-beveren-300">{formattedPrice}</span>
          {canAdd && <Plus className="size-8 shrink-0 rounded-lg bg-beveren-50 p-1.5 text-beveren-700 dark:bg-beveren-950 dark:text-beveren-300" aria-hidden="true" />}
        </div>
      </div>
    </article>
  )
}
