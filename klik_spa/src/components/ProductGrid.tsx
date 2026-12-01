"use client"

import { useEffect, useRef } from "react"
import { LoaderCircle, Search } from "lucide-react"
import ProductCard from "./ProductCard"
import ProductLineView from "./ProductLineView"
import type { MenuItem } from "../../types"

interface ProductGridProps {
  items: MenuItem[]
  onAddToCart: (item: MenuItem) => void
  isMobile?: boolean
  showItemCode?: boolean
  scannerOnly?: boolean
  viewMode?: 'grid' | 'list'
  // Infinite scroll props
  hasMore?: boolean
  isLoadingMore?: boolean
  onLoadMore?: () => void
  totalCount?: number
}

export default function ProductGrid({
  items,
  onAddToCart,
  isMobile = false,
  showItemCode = false,
  scannerOnly = false,
  viewMode = 'grid',
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  totalCount = 0,
}: ProductGridProps) {
  const loadMoreRef = useRef<HTMLDivElement>(null)

  const hasItems = items.length > 0
  const showImageArea = items.some(item => Boolean(item.image))
  useEffect(() => {
    const target = loadMoreRef.current
    if (!target || !onLoadMore || !hasMore || isLoadingMore) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) onLoadMore()
    }, { rootMargin: "200px" })
    observer.observe(target)
    return () => observer.disconnect()
  }, [hasItems, hasMore, isLoadingMore, onLoadMore])

  return (
    <section aria-label="Product catalog" className="min-h-full bg-slate-50 px-3 py-3 dark:bg-gray-900 sm:px-5 sm:py-4">
      {!hasItems ? (
        <div className="grid min-h-60 place-items-center rounded-2xl border border-dashed border-slate-300 bg-white p-5 text-center dark:border-slate-700 dark:bg-gray-800">
          <div>
            <Search className="mx-auto mb-3 size-8 text-slate-400" aria-hidden="true" />
            <h2 className="font-semibold text-slate-900 dark:text-white">No products found</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Try a different search or clear a filter.</p>
          </div>
        </div>
      ) : (
        <>
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">Products</h2>
            <span className="text-xs tabular-nums text-slate-600 dark:text-slate-400">
              {hasMore && totalCount > items.length ? `${items.length} of ${totalCount} shown` : `${items.length} shown`}
            </span>
          </div>
          {viewMode === "list" ? (
            <ProductLineView items={items} onAddToCart={onAddToCart} isMobile={isMobile} scannerOnly={scannerOnly} showItemCode={showItemCode} />
          ) : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9rem),1fr))] gap-3 md:grid-cols-[repeat(auto-fill,minmax(min(100%,10.5rem),1fr))]">
              {items.map(item => (
                <ProductCard key={item.id} item={item} onAddToCart={onAddToCart} isMobile={isMobile} scannerOnly={scannerOnly} showItemCode={showItemCode} showImageArea={showImageArea} />
              ))}
            </div>
          )}
          {hasMore && (
            <div ref={loadMoreRef} className="grid min-h-10 place-items-center">
              {isLoadingMore && <span role="status" className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> Loading more products…</span>}
            </div>
          )}
        </>
      )}
    </section>
  )
}
