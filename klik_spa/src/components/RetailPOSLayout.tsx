"use client"

import { useState, useEffect, useRef } from "react"
import { useNavigate } from "react-router-dom"
import { useProducts } from "../hooks/useProducts"
import { usePOSDetails } from "../hooks/usePOSProfile"

import MenuGrid from "./MenuGrid"
import OrderSummary from "./OrderSummary"
import MobilePOSLayout from "./MobilePOSLayout"
import LoadingSpinner from "./LoadingSpinner"
import BarcodeScannerModal from "./BarcodeScanner"
import type { MenuItem, GiftCoupon } from "../../types"
import { useMediaQuery } from "../hooks/useMediaQuery"
import { useCartStore } from "../stores/cartStore"
import { toast } from "react-toastify"

export default function RetailPOSLayout() {
  const navigate = useNavigate()
  const [selectedCategory, setSelectedCategory] = useState("all")
  const [selectedCustomType, setSelectedCustomType] = useState(() => window.sessionStorage.getItem('abs-pos-custom-type') || "")
  const [localSearchQuery, setLocalSearchQuery] = useState("")
  const [appliedCoupons, setAppliedCoupons] = useState<GiftCoupon[]>([])
  const [showScanner, setShowScanner] = useState(false)
  const [pinnedItemId, setPinnedItemId] = useState<string | null>(null)
  const [identifierItemId, setIdentifierItemId] = useState<string | null>(null)

  // Debounce timer ref for search
  const scanQueue = useRef(Promise.resolve())
  const searchValue = useRef("")
  const searchRevision = useRef(0)
  const searchDebounceRef = useRef<NodeJS.Timeout | null>(null)

  // Use cart store instead of local state
  const { cartItems, addToCart, addToCartWithQuantity, updateQuantity, removeItem, clearCart } = useCartStore()

  // Use professional data management with pagination
  const {
    products: menuItems,
    isLoading: loading,
    isLoadingMore,
    isSearching,
    error,
    refetch,
    loadMoreProducts,
    searchProducts,
    hasMore,
    totalCount,
    searchQuery: serverSearchQuery,
  } = useProducts()

  // Get POS details including scanner-only setting
  const { posDetails } = usePOSDetails()
  const useScannerOnly = posDetails?.custom_use_scanner_fully || false
  const hideUnavailableItems = posDetails?.hide_unavailable_items || false
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scalePrefix = (posDetails as any)?.custom_scale_barcodes_start_with || ""

  // Use media query to detect mobile/tablet screens
  const isMobile = useMediaQuery("(max-width: 1024px)")

  const handleAddToCart = (item: MenuItem) => {
    // Don't add if item is not available
    if (item.available <= 0) return

    // If scanner-only mode is enabled, prevent adding items by clicking
    if (useScannerOnly) {
      console.log('Scanner-only mode enabled. Items can only be added via barcode scanning.')
      return
    }

    addItemToCart(item)
  }

  // Separate function for adding items to cart (used by both click and barcode)
  const addItemToCart = (item: MenuItem) => {
    const existingItem = cartItems.find((cartItem) => cartItem.id === item.id)
    if (existingItem) {
      updateQuantity(item.id, existingItem.quantity + 1)
    } else {
      addToCart({
        id: item.id,
        name: item.name,
        category: item.category,
        price: item.price,
        image: item.image,
        available: item.available,
        uom: item.uom,
        item_code: item.id, // item.id is the item_code from the API
      })
    }

    // Show success message for barcode scanning
    if (useScannerOnly) {
      // Barcode scanning success handled silently
    }
  }

  const handleUpdateQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) {
      removeItem(id)
    } else {
      updateQuantity(id, quantity)
    }
  }

  const handleRemoveItem = (id: string) => {
    removeItem(id)
  }

  const handleClearCart = () => {
    clearCart()
  }

  const handleApplyCoupon = (coupon: GiftCoupon) => {
    // Check if coupon is already applied
    if (!appliedCoupons.some((c) => c.code === coupon.code)) {
      setAppliedCoupons([...appliedCoupons, coupon])
    }
  }

  const handleRemoveCoupon = (couponCode: string) => {
    setAppliedCoupons(appliedCoupons.filter((coupon) => coupon.code !== couponCode))
  }

  // Handle search input for both product search and barcode scanning
  const handleSearchInput = (query: string) => {
    searchRevision.current += 1
    searchValue.current = query
    setLocalSearchQuery(query)

    // Manage pinning behavior for scale barcodes while typing
    const isScaleTyping = !!scalePrefix &&
      query &&
      /^[0-9]+$/.test(query) &&
      query.startsWith(scalePrefix) &&
      query.length >= 7

    if (isScaleTyping) {
      const base = query.substring(0, 7)
      const matched = menuItems.find(mi => mi.id === base || (mi.barcode && mi.barcode === base))
      setPinnedItemId(matched ? matched.id : null)
    } else {
      if (pinnedItemId) {
        setPinnedItemId(null)
      }
    }

    // Reset identifier resolution when query changes; will re-resolve via effect
    setIdentifierItemId(null)

    // Debounced server-side search for any query (text or numeric); still keep barcode paths elsewhere
    if (searchDebounceRef.current) {
      clearTimeout(searchDebounceRef.current)
    }

    const trimmedQuery = query.trim()

    // Trigger server-side search for any non-empty query (length >= 1)
    if (trimmedQuery.length >= 1) {
      searchDebounceRef.current = setTimeout(() => {
        searchProducts(trimmedQuery)
      }, 300) // 300ms debounce
    } else if (!trimmedQuery) {
      // Clear search when query is empty
      searchProducts('')
    }
  }

  const queueScan = (code: string, scanOnly: boolean) => {
    const revision = searchRevision.current
    const { cartId, profileName } = useCartStore.getState()
    const cartIsCurrent = () => {
      const current = useCartStore.getState()
      return current.cartId === cartId && current.profileName === profileName
    }

    scanQueue.current = scanQueue.current.then(async () => {
      if (!cartIsCurrent()) return

      let identifier = code
      let quantity = 1
      if (scalePrefix && /^\d+$/.test(code) && code.startsWith(scalePrefix)) {
        const digits = [...code].map(Number)
        const sum = digits.slice(0, 12).reduce((total, digit, index) => total + digit * (index % 2 ? 3 : 1), 0)
        quantity = Number(code.slice(7, 12)) / 1000
        if (digits.length !== 13 || (10 - sum % 10) % 10 !== digits[12] || quantity <= 0) {
          toast.error("Invalid scale barcode. Check the label and scan again.")
          return
        }
        identifier = code.slice(0, 7)
      }

      const params = new URLSearchParams({ code: identifier, allow_missing: "1" })
      const response = await fetch(`/api/method/klik_pos.api.item.get_item_by_identifier?${params}`)
      if (!response.ok) throw new Error("Identifier lookup failed")
      const { message } = await response.json()
      if (!cartIsCurrent()) return

      // Scale installations can use the seven-digit base as the exact item code.
      const localItem = identifier !== code ? menuItems.find(item => item.id === identifier) : undefined
      if (!message?.item_code && !localItem) {
        if (scanOnly && identifier === code) {
          toast.info(
            ({ closeToast }: { closeToast: () => void }) => <div className="space-y-2">
              <p>No item found for barcode {code}</p>
              <button type="button" className="font-semibold text-beveren-700 underline" onClick={() => {
                closeToast()
                navigate(`/items?${new URLSearchParams({ barcode: code })}`)
              }}>
                Find or create item
              </button>
            </div>,
            { autoClose: 8000 },
          )
        } else if (scanOnly) {
          toast.error(`No item found for scale barcode ${code}`)
        }
        return
      }

      const item = !localItem || message?.item_code ? {
        id: message.item_code,
        item_code: message.item_code,
        name: message.item_name || message.item_code,
        category: message.item_group || "General",
        price: message.price ?? 0,
        available: message.available ?? 0,
        image: message.image,
        uom: message.stock_uom,
      } : { ...localItem, item_code: localItem.id }

      // Read the latest quantity so consecutive scans each add their own quantity.
      const previous = useCartStore.getState().cartItems.find(line => line.id === item.id)?.quantity ?? 0
      await addToCartWithQuantity(item, quantity)
      if (!cartIsCurrent()) return
      const updated = useCartStore.getState().cartItems.find(line => line.id === item.id)?.quantity ?? 0
      if (updated <= previous) return

      if (message?.matched_type === "batch") {
        window.dispatchEvent(new CustomEvent("cart:setBatchForItem", { detail: { itemCode: item.id, batchId: message.matched_value } }))
      } else if (message?.matched_type === "serial") {
        window.dispatchEvent(new CustomEvent("cart:setSerialForItem", { detail: { itemCode: item.id, serialNo: message.matched_value } }))
      }

      if (!scanOnly && searchRevision.current === revision) handleSearchInput("")
    }).catch(() => {
      toast.error("Could not look up the item. Try scanning again.")
    })
  }

  const closeScanner = () => {
    setShowScanner(false)
    if (!isMobile) requestAnimationFrame(() => document.querySelector<HTMLInputElement>("[data-pos-search]")?.focus())
  }

  const handleBarcodeDetected = (barcode: string) => {
    closeScanner()
    queueScan(barcode.trim(), true)
  }

  const submitSearch = (raw: string) => {
    const code = raw.trim()
    if (!code) return

    const scanOnly = useScannerOnly || /^\d+$/.test(code)
    if (scanOnly) handleSearchInput("")
    queueScan(code, scanOnly)
  }

  const handleSearchKeyPress = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.repeat) return
    event.preventDefault()
    submitSearch(event.currentTarget.value)
  }

  // Scanner-only counters also support hardware configured without an Enter suffix.
  const submitSearchRef = useRef(submitSearch)
  useEffect(() => {
    submitSearchRef.current = submitSearch
  })

  useEffect(() => {
    if (!useScannerOnly || !/^\d{8,}$/.test(localSearchQuery)) return
    const timer = setTimeout(() => {
      if (searchValue.current === localSearchQuery) submitSearchRef.current(localSearchQuery)
    }, 500)
    return () => clearTimeout(timer)
  }, [localSearchQuery, useScannerOnly])

  // Resolve item by batch/serial/barcode while typing to show in results list (non-blocking)
  useEffect(() => {
    // Skip when empty or when scale typing (handled separately)
    if (!localSearchQuery) return
    const isScaleTyping = !!scalePrefix && /^[0-9]+$/.test(localSearchQuery) && localSearchQuery.startsWith(scalePrefix) && localSearchQuery.length >= 7
    if (isScaleTyping) return

    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/method/klik_pos.api.item.get_item_by_identifier?allow_missing=1&code=${encodeURIComponent(localSearchQuery.trim())}`)
        const data = await res.json()
        if (!cancelled && data?.message?.item_code) {
          setIdentifierItemId(data.message.item_code)
        }
      } catch {
        if (!cancelled) setIdentifierItemId(null)
      }
    }, 250)

    return () => { cancelled = true; clearTimeout(timer) }
  }, [localSearchQuery, scalePrefix])

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) {
        clearTimeout(searchDebounceRef.current)
      }
    }
  }, [])

  // Enforce the visible type filter locally as well as on the API request. This
  // prevents an older "All items" response from ever becoming visible again.
  useEffect(() => {
    const update = (event: Event) => {
      setSelectedCustomType((event as CustomEvent<{ custom_type?: string }>).detail?.custom_type || "")
    }
    window.addEventListener('abs-custom-type-filter', update)
    return () => window.removeEventListener('abs-custom-type-filter', update)
  }, [])

  // When server-side search is active, use menuItems directly (already filtered by server)
  // Only apply local filtering for category and scale barcode typing
  const filteredItems = menuItems.filter((item) => {
	if (selectedCustomType && item.custom_type !== selectedCustomType) {
	  return false
	}
    // Availability filter - hide items with 0 quantity if hide_unavailable_items is enabled
    if (hideUnavailableItems && item.available <= 0) {
      return false
    }

    // If server-side search is active, do NOT apply category filter locally.
    // Server already filtered; just return the item (respecting availability above).
    if (serverSearchQuery) {
      return true
    }

    const matchesCategory = selectedCategory === "all" || item.category === selectedCategory

    // Special handling for scale barcodes while typing: if a scale prefix is set and
    // the search starts with that numeric prefix, use only the base part (first 7 chars)
    // for filtering so that extra quantity digits do not hide the item
    const isScaleTyping = !!scalePrefix &&
      localSearchQuery &&
      /^[0-9]+$/.test(localSearchQuery) &&
      localSearchQuery.startsWith(scalePrefix) &&
      localSearchQuery.length >= 7

    // If exactly one item is already matched and pinned, keep it visible regardless of extra digits
    const queryForFilter = pinnedItemId && isScaleTyping ? localSearchQuery.substring(0, 7) : (isScaleTyping ? localSearchQuery.substring(0, 7) : '')

    // Local filtering for barcode typing or when no server search
    const matchesSearch =
      queryForFilter === "" ||
      item.name.toLowerCase().includes(queryForFilter.toLowerCase()) ||
      item.category.toLowerCase().includes(queryForFilter.toLowerCase()) ||
      item.id.toLowerCase().includes(queryForFilter.toLowerCase()) ||
      item.description?.toLowerCase().includes(queryForFilter.toLowerCase()) ||
      (item.barcode && item.barcode.toLowerCase().includes(queryForFilter.toLowerCase()))

    // If pinned or identifier resolved, ensure the item always passes
    const passes = matchesCategory && matchesSearch
    if (pinnedItemId && isScaleTyping) {
      const keep = passes || item.id === pinnedItemId
      return keep
    }
    if (identifierItemId) {
      return passes || item.id === identifierItemId
    }
    return passes
  })

  if (loading) {
    return <LoadingSpinner message="Loading products..." />
  }

  // Show scanner-only mode indicator (desktop only)
  const scannerOnlyIndicator = useScannerOnly && !isMobile && (
    <div className="fixed top-4 right-4 z-50 bg-blue-600/90 text-white px-3 py-1.5 rounded-lg shadow-lg backdrop-blur-sm">
      <div className="flex items-center space-x-2">
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V6a1 1 0 00-1-1H5a1 1 0 00-1 1v1a1 1 0 001 1zm12 0h2a1 1 0 001-1V6a1 1 0 00-1-1h-2a1 1 0 00-1 1v1a1 1 0 001 1z" />
        </svg>
        <span className="text-sm font-medium">Scanner Only</span>
      </div>
    </div>
  )

  // Show error state with retry option (but keep showing products if we have any)
  if (error && filteredItems.length === 0) {
    const getUserFriendlyError = (errorMessage: string): string => {
      if (errorMessage.includes('HTTP 403') || errorMessage.includes('403')) {
        return "Access denied. Please check your permissions or contact your administrator.";
      }
      if (errorMessage.includes('HTTP 401') || errorMessage.includes('401')) {
        return "Authentication required. Please log in again.";
      }
      if (errorMessage.includes('HTTP 404') || errorMessage.includes('404')) {
        return "Product service not available. Please contact your administrator.";
      }
      if (errorMessage.includes('HTTP 500') || errorMessage.includes('500')) {
        return "Server error. Please try again later.";
      }
      if (errorMessage.includes('Network error') || errorMessage.includes('fetch')) {
        return "Unable to connect to the server. Please check your internet connection.";
      }
      if (errorMessage.includes('Authentication required')) {
        return "Please log in to access products.";
      }
      return errorMessage;
    };

    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <div className="text-center p-8">
          <div className="text-red-500 mb-4">
            <svg className="w-16 h-16 mx-auto" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <h2 className="text-xl font-semibold text-gray-800 mb-2">Failed to Load Products</h2>
          <p className="text-gray-600 mb-4">{getUserFriendlyError(error)}</p>
          <button
            onClick={refetch}
            className="bg-beveren-600 text-white px-6 py-2 rounded-lg hover:bg-beveren-700 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    )
  }

  // Render mobile layout for screens smaller than 1024px
  if (isMobile) {
    return (
      <>
        <MobilePOSLayout
          items={filteredItems}
          selectedCategory={selectedCategory}
          onCategoryChange={setSelectedCategory}
          searchQuery={localSearchQuery}
          onSearchChange={handleSearchInput}
          onSearchKeyPress={handleSearchKeyPress}
          onScanBarcode={() => setShowScanner(true)}
          scannerOnly={useScannerOnly}
          hasMore={hasMore && !serverSearchQuery}
          isLoadingMore={isLoadingMore}
          onLoadMore={loadMoreProducts}
          totalCount={totalCount}
          isSearching={isSearching}
        />
        <BarcodeScannerModal
          isOpen={showScanner}
          onClose={closeScanner}
          onBarcodeDetected={handleBarcodeDetected}
        />
      </>
    )
  }

    // Desktop layout for larger screens
  return (
    <>
      {scannerOnlyIndicator}
      <div className="flex h-dvh min-h-0 bg-slate-50 pb-10 dark:bg-gray-900">
        {/* Menu Section - Takes remaining space minus cart width */}
        <div className="ms-20 min-w-0 flex-1 overflow-hidden">
          <MenuGrid
            items={filteredItems}
            selectedCategory={selectedCategory}
            onCategoryChange={setSelectedCategory}
            searchQuery={localSearchQuery}
            onSearchChange={handleSearchInput}
            onSearchKeyPress={handleSearchKeyPress}
            onAddToCart={handleAddToCart}
            onScanBarcode={() => setShowScanner(true)}
            scannerOnly={useScannerOnly}
            hasMore={hasMore && !serverSearchQuery}
            isLoadingMore={isLoadingMore}
            onLoadMore={loadMoreProducts}
            totalCount={totalCount}
            isSearching={isSearching}
          />
        </div>

        {/* Order Summary - 35% width on medium and large screens */}
        <div className="w-[34%] min-w-[365px] max-w-[540px] shrink-0 bg-white dark:bg-gray-800">
          <OrderSummary
  cartItems={cartItems}
  onUpdateQuantity={handleUpdateQuantity}
  onRemoveItem={handleRemoveItem}
  onClearCart={handleClearCart}
  appliedCoupons={appliedCoupons}
  onApplyCoupon={handleApplyCoupon}
  onRemoveCoupon={handleRemoveCoupon}
  onDuplicateItem={(item) => {
  addToCart({
    ...item,
    id: `${item.item_code || item.id}-${Date.now()}`,
    item_code: item.item_code || item.id,  // preserve original item_code
    quantity: 1,
  })
}}
/>
        </div>
      </div>

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        isOpen={showScanner}
        onClose={closeScanner}
        onBarcodeDetected={handleBarcodeDetected}
      />
    </>
  )
}
