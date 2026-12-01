import { useEffect, useRef, useState, type FormEvent } from "react"
import { Barcode, Package, Plus, Printer, ScanLine, Search, ShoppingCart } from "lucide-react"
import { useLocation, useNavigate } from "react-router-dom"
import JsBarcode from "jsbarcode"
import BarcodeScanner from "../components/BarcodeScanner"
import BottomNavigation from "../components/BottomNavigation"
import ItemHistoryButton from "../components/ItemHistoryButton"
import { useProducts } from "../hooks/useProducts"
import { useCartStore } from "../stores/cartStore"
import { extractErrorMessage } from "../utils/errorExtraction"

interface ItemSummary {
  name: string
  item_name: string
  item_group: string
  custom_type?: string
  stock_uom: string
  image?: string
}

interface ItemDetails {
  id: string
  name: string
  category: string
  custom_type?: string
  uom: string
  image?: string
  barcodes: string[]
  available: number
  price: number | null
  currency: string
  price_list: string
  warehouse: string
  profile: string
  can_view_stock: boolean
  can_upload_image: boolean
  valuation_method?: string
  warehouses: { warehouse: string; warehouse_name: string; actual_qty: number }[] | null
  can_add_barcode: boolean
  can_add_to_sale: boolean
}

interface ItemOptions {
  can_create: boolean
  can_upload_on_create: boolean
  valuation_methods: string[]
  can_set_price: boolean
  can_review: boolean
  uses_naming_series: boolean
  price_list: string
  currency: string
  groups: string[]
  types: string[]
  units: string[]
}

const blankForm = { item_code: "", item_name: "", item_group: "", stock_uom: "", custom_type: "", barcode: "", selling_price: "", valuation_method: "" }
const imageTypes = "image/jpeg,image/png,image/webp"
const fieldClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-beveren-600 focus:outline-none focus:ring-2 focus:ring-beveren-200 dark:border-slate-600 dark:bg-gray-900 dark:text-white"
const primary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-beveren-700 px-3 py-2 text-sm font-semibold text-white hover:bg-beveren-800 disabled:opacity-50"
const secondary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-gray-900 dark:hover:bg-gray-700"

async function request<T>(method: string, params: Record<string, string> = {}, options: { post?: boolean; signal?: AbortSignal; image?: File } = {}): Promise<T> {
  const path = `/api/method/klik_pos.api.items.${method}`
  const headers: Record<string, string> = { Accept: "application/json" }
  let body: BodyInit | undefined
  if (options.post) {
    headers["X-Frappe-CSRF-Token"] = window.csrf_token
    if (options.image) {
      const multipart = new FormData()
      Object.entries(params).forEach(([key, value]) => multipart.set(key, value))
      multipart.set("image", options.image)
      body = multipart
    } else {
      headers["Content-Type"] = "application/json"
      body = JSON.stringify(params)
    }
  }
  const response = await fetch(options.post ? path : `${path}?${new URLSearchParams(params)}`, {
    signal: options.signal,
    credentials: "same-origin",
    headers,
    method: options.post ? "POST" : "GET",
    body,
  })
  const payload = await response.json()
  if (!response.ok) throw new Error(extractErrorMessage(payload, "The item request failed."))
  return (payload.message ?? null) as T
}

function printLabel(item: ItemDetails, code: string) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  JsBarcode(svg, code, { format: "CODE128", width: 2, height: 45, margin: 10, fontSize: 13 })
  const popup = window.open("", "_blank", "width=620,height=400")
  if (!popup) throw new Error("Allow pop-ups to print the barcode label.")
  popup.opener = null
  popup.document.title = item.id
  const label = popup.document.createElement("main")
  const name = popup.document.createElement("div")
  name.textContent = item.name
  Object.assign(label.style, { display: "inline-flex", flexDirection: "column", alignItems: "center", font: "14px sans-serif", padding: "8px" })
  label.append(name, svg)
  popup.document.body.append(label)
  popup.focus()
  popup.print()
}

export default function ItemsPage() {
  const { search } = useLocation()
  const navigate = useNavigate()
  const { refetch } = useProducts()
  const [options, setOptions] = useState<ItemOptions>()
  const [items, setItems] = useState<ItemSummary[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [query, setQuery] = useState("")
  const [itemGroup, setItemGroup] = useState("")
  const [review, setReview] = useState("")
  const [page, setPage] = useState(0)
  const [catalogVersion, setCatalogVersion] = useState(0)
  const [selected, setSelected] = useState<ItemDetails | null>(null)
  const [missingBarcode, setMissingBarcode] = useState("")
  const [form, setForm] = useState<typeof blankForm | null>(null)
  const [image, setImage] = useState<File>()
  const [barcode, setBarcode] = useState("")
  const [attach, setAttach] = useState<string | null>(null)
  const [scanner, setScanner] = useState<"lookup" | "create" | "attach" | null>(null)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(false)
  const [catalogError, setCatalogError] = useState("")
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const detailsRequest = useRef<AbortController | null>(null)
  const detailSection = useRef<HTMLElement | null>(null)
  const showDetails = Boolean(selected || form || missingBarcode || busy || error)

  useEffect(() => {
    const controller = new AbortController()
    request<ItemOptions>("get_options", {}, { signal: controller.signal }).then(setOptions).catch((err: Error) => {
      if (!controller.signal.aborted) setError(err.message)
    })
    return () => { controller.abort(); detailsRequest.current?.abort() }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setCatalogError("")
    const timer = setTimeout(async () => {
      try {
        const response = await request<{ items: ItemSummary[]; has_more: boolean }>("search_items", { query, review, item_group: itemGroup, offset: String(page * 30) }, { signal: controller.signal })
        if (controller.signal.aborted) return
        setItems(response.items)
        setHasMore(response.has_more)
      } catch (err) {
        if (!controller.signal.aborted) setCatalogError((err as Error).message)
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }, 200)
    return () => { clearTimeout(timer); controller.abort() }
  }, [query, review, itemGroup, page, catalogVersion])

  function showForm(code = "") {
    detailsRequest.current?.abort()
    setBusy(false)
    setSelected(null)
    setMissingBarcode("")
    setNotice("")
    setError("")
    setImage(undefined)
    setForm({ ...blankForm, item_code: code, barcode: code })
  }

  async function loadDetails(method: "get_details" | "lookup_barcode", value: string) {
    if (!value.trim()) return
    detailsRequest.current?.abort()
    const controller = new AbortController()
    detailsRequest.current = controller
    setBusy(true)
    setNotice("")
    setError("")
    setSelected(null)
    setForm(null)
    setAttach(null)
    setMissingBarcode("")
    try {
      const item = await request<ItemDetails | null>(method, method === "lookup_barcode" ? { barcode: value } : { item_code: value }, { signal: controller.signal })
      if (controller.signal.aborted) return
      if (item) setSelected(item)
      else setMissingBarcode(value)
    } catch (err) {
      if (!controller.signal.aborted) setError((err as Error).message)
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  useEffect(() => {
    const scanned = new URLSearchParams(search).get("barcode")
    if (scanned) {
      setBarcode(scanned)
      void loadDetails("lookup_barcode", scanned)
    }
  }, [search])

  useEffect(() => {
    if (missingBarcode && options?.can_create && new URLSearchParams(search).get("barcode") === missingBarcode) {
      showForm(missingBarcode)
    }
  }, [missingBarcode, options, search])

  useEffect(() => {
    if (showDetails && window.matchMedia("(max-width: 1023px)").matches) {
      detailSection.current?.scrollIntoView({ block: "start" })
    }
  }, [showDetails])

  function handleScan(code: string) {
    setScanner(null)
    if (scanner === "create") {
      setForm(current => current && { ...current, barcode: code, item_code: current.item_code || code })
    } else if (scanner === "attach") {
      setAttach(code)
    } else {
      setBarcode(code)
      void loadDetails("lookup_barcode", code)
    }
  }

  async function saveItem(event: FormEvent) {
    event.preventDefault()
    if (!form || updating) return
    setUpdating(true)
    setError("")
    try {
      const item = await request<ItemDetails>("create_item", form, { post: true, image })
      setForm(null)
      setSelected(item)
      setNotice("Item created.")
      setPage(0)
      setCatalogVersion(version => version + 1)
      void refetch()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setUpdating(false)
    }
  }

  async function uploadImage(file: File) {
    if (!selected || updating) return
    setUpdating(true)
    setError("")
    setNotice("")
    try {
      const item = await request<ItemDetails>("upload_image", { item_code: selected.id }, { post: true, image: file })
      setSelected(item)
      setNotice("Item image saved.")
      setCatalogVersion(version => version + 1)
      void refetch()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setUpdating(false)
    }
  }

  async function saveBarcode(code?: string) {
    if (!selected || updating) return
    setUpdating(true)
    setError("")
    setNotice("")
    try {
      const params = { item_code: selected.id, ...(code !== undefined ? { barcode: code } : {}) }
      const item = await request<ItemDetails>("add_barcode", params, { post: true })
      setSelected(item)
      setAttach(null)
      setNotice("Barcode saved.")
      setCatalogVersion(version => version + 1)
      void refetch()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setUpdating(false)
    }
  }

  async function addToSale(item: ItemDetails) {
    if (!item.can_add_to_sale || item.price === null || updating) return
    setUpdating(true)
    setError("")
    try {
      const state = useCartStore.getState()
      if (state.profileName !== item.profile) throw new Error("The POS counter changed. Look up the item again.")
      const quantity = state.cartItems.find(line => line.id === item.id)?.quantity ?? 0
      await state.addToCartWithQuantity({
        id: item.id, item_code: item.id, name: item.name, category: item.category,
        uom: item.uom, price: item.price, image: item.image || "", available: item.available,
      }, 1)
      if ((useCartStore.getState().cartItems.find(line => line.id === item.id)?.quantity ?? 0) > quantity) navigate("/pos")
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setUpdating(false)
    }
  }

  function print(item: ItemDetails, code: string) {
    setError("")
    try {
      printLabel(item, code)
    } catch (err) {
      setError((err as Error).message || "This barcode could not be printed.")
    }
  }

  const field = (key: keyof typeof blankForm, label: string, input: { required?: boolean; type?: string; min?: string; step?: string } = {}) => (
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      <input className={fieldClass} value={form?.[key] ?? ""} maxLength={140} onChange={event => setForm(current => current && { ...current, [key]: event.target.value })} {...input} />
    </label>
  )
  const select = (key: keyof typeof blankForm, label: string, values: string[], required = false) => (
    <label className="block space-y-1 text-sm font-medium">
      <span>{label}</span>
      <select aria-label={label} className={fieldClass} value={form?.[key] ?? ""} required={required} onChange={event => setForm(current => current && { ...current, [key]: event.target.value })}>
        <option value="">Choose {label.toLowerCase()}</option>
        {values.map(value => <option key={value} value={value}>{value}</option>)}
      </select>
    </label>
  )

  return (
    <main className="min-h-dvh bg-slate-50 pb-24 text-slate-900 dark:bg-gray-900 dark:text-slate-100 lg:ms-20 lg:pb-12">
      <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:py-8">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold">Items</h1>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secondary} onClick={() => navigate("/pos")}>Back to sale</button>
            {options?.can_create && <button type="button" className={primary} disabled={updating} onClick={() => showForm()}><Plus size={18} /> New item</button>}
          </div>
        </header>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <section aria-label="Find items" className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-gray-800">
            <div className="relative">
              <Search size={17} className="absolute start-3 top-3.5 text-slate-500" aria-hidden="true" />
              <input aria-label="Search items" className={`${fieldClass} ps-9`} value={query} placeholder="Search name, item code, or barcode" onChange={event => { setQuery(event.target.value); setPage(0) }} />
            </div>
            {options && <select aria-label="Filter by item group" className={`${fieldClass} mt-2`} value={itemGroup} onChange={event => { setItemGroup(event.target.value); setPage(0) }}>
              <option value="">All item groups</option>
              {options.groups.map(group => <option key={group} value={group}>{group}</option>)}
            </select>}
            <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={event => { event.preventDefault(); void loadDetails("lookup_barcode", barcode) }}>
              <input aria-label="Barcode lookup" className={`${fieldClass} min-w-32 flex-1`} maxLength={140} value={barcode} onChange={event => setBarcode(event.target.value)} placeholder="Scan or enter barcode" />
              <button type="submit" className={secondary} disabled={!barcode.trim() || updating}><Barcode size={17} /> Find</button>
              <button type="button" className={secondary} disabled={updating} onClick={() => setScanner("lookup")} aria-label="Scan barcode with camera"><ScanLine size={17} /></button>
            </form>
            {options?.can_review && (
              <select aria-label="Item checks" className={`${fieldClass} mt-2`} value={review} onChange={event => { setReview(event.target.value); setPage(0) }}>
                <option value="">All items</option>
                <option value="missing_barcode">Missing barcode</option>
                <option value="missing_price">Missing selling price</option>
              </select>
            )}
            {loading ? <p className="mt-5 text-sm" role="status">Loading items…</p> : catalogError ? <p className="mt-5 text-sm text-rose-700 dark:text-rose-300" role="alert">{catalogError}</p> : (
              <>
                <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-700">
                  {items.map(item => (
                    <li key={item.name}>
                      <button type="button" disabled={updating} onClick={() => void loadDetails("get_details", item.name)} aria-pressed={selected?.id === item.name} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start hover:bg-slate-50 aria-pressed:bg-beveren-50 dark:hover:bg-gray-900 dark:aria-pressed:bg-beveren-950">
                        <span className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-md bg-slate-100 text-slate-500 dark:bg-gray-700">
                          {item.image ? <img src={item.image} alt="" className="size-full object-cover" loading="lazy" /> : <Package size={18} aria-hidden="true" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold">{item.item_name}</span>
                          <span className="block truncate text-xs text-slate-500 dark:text-slate-400">{[item.name, item.item_group, item.custom_type].filter(Boolean).join(" · ")}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
                {!items.length && <p className="mt-4 text-sm text-slate-600 dark:text-slate-300">No matching items.</p>}
                {(page > 0 || hasMore) && <div className="mt-4 flex justify-between gap-2"><button type="button" className={secondary} disabled={page === 0} onClick={() => setPage(current => current - 1)}>Previous</button><button type="button" className={secondary} disabled={!hasMore} onClick={() => setPage(current => current + 1)}>Next</button></div>}
              </>
            )}
          </section>

          <section ref={detailSection} aria-label="Item details" className={`${showDetails ? "order-first lg:order-none" : ""} self-start rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-gray-800`}>
            {error && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">{error}</p>}
            {notice && <p role="status" className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">{notice}</p>}
            {busy && <p role="status" className="text-sm">Looking up item…</p>}
            {missingBarcode && (
              <div className="space-y-3">
                <h2 className="font-semibold">Barcode not found</h2>
                <p className="break-all font-mono text-sm">{missingBarcode}</p>
                {options?.can_create ? <button type="button" className={primary} onClick={() => showForm(missingBarcode)}>Create item from barcode</button> : <p className="text-sm">Ask a user with item creation access to register this barcode.</p>}
              </div>
            )}
            {form && options && (
              <form className="space-y-4" onSubmit={saveItem}>
                <h2 className="text-lg font-semibold">New item</h2>
                <fieldset disabled={updating} className="grid gap-3 sm:grid-cols-2">
                  {field("item_name", "Item name", { required: true })}
                  {!options.uses_naming_series && field("item_code", "Item code", { required: true })}
                  {select("item_group", "Item group", options.groups, true)}
                  {select("stock_uom", "Stock unit", options.units, true)}
                  {!!options.types.length && select("custom_type", "Item type", options.types)}
                  <label className="block space-y-1 text-sm font-medium">
                    <span>Valuation method</span>
                    <select aria-label="Valuation method" className={fieldClass} value={form.valuation_method} onChange={event => setForm(current => current && { ...current, valuation_method: event.target.value })}>
                      <option value="">Company default</option>
                      {options.valuation_methods?.map(method => <option key={method} value={method}>{method}</option>)}
                    </select>
                  </label>
                  {options.can_upload_on_create && (
                    <label className="block space-y-1 text-sm font-medium sm:col-span-2">
                      <span>Item image</span>
                      <input type="file" accept={imageTypes} className={fieldClass} onChange={event => setImage(event.target.files?.[0])} />
                    </label>
                  )}
                  {options.can_set_price && field("selling_price", `Selling price (${options.currency})`, { type: "number", min: "0", step: "any", required: true })}
                  <div className="flex items-end gap-2 sm:col-span-2">
                    <label className="block flex-1 space-y-1 text-sm font-medium">
                      <span>Barcode</span>
                      <input className={fieldClass} value={form.barcode} maxLength={140} onKeyDown={event => { if (event.key === "Enter") event.preventDefault() }} onChange={event => setForm(current => current && { ...current, barcode: event.target.value })} />
                    </label>
                    <button type="button" className={secondary} onClick={() => setScanner("create")}><ScanLine size={17} /> Scan</button>
                  </div>
                </fieldset>
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={primary} disabled={updating}>{updating ? "Saving…" : "Save item"}</button>
                  <button type="button" className={secondary} disabled={updating} onClick={() => setForm(null)}>Cancel</button>
                </div>
              </form>
            )}
            {selected && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  {selected.image && <img className="size-16 shrink-0 rounded-lg object-cover" src={selected.image} alt="" />}
                  <div className="min-w-0">
                    <h2 className="break-words text-xl font-semibold">{selected.name}</h2>
                    <p className="break-all font-mono text-sm text-slate-600 dark:text-slate-400">{selected.id}</p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <ItemHistoryButton itemCode={selected.id} itemUom={selected.uom} itemName={selected.name} />
                  {selected.can_upload_image && (
                    <label className={`${secondary} cursor-pointer focus-within:ring-2 focus-within:ring-beveren-400`}>
                      <span>{selected.image ? "Replace image" : "Add image"}</span>
                      <input type="file" accept={imageTypes} className="sr-only" disabled={updating} onChange={event => {
                        const file = event.target.files?.[0]
                        event.target.value = ""
                        if (file) void uploadImage(file)
                      }} />
                    </label>
                  )}
                </div>
                <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm dark:bg-gray-900">
                  <div><dt className="text-slate-600 dark:text-slate-400">Group</dt><dd className="font-semibold">{selected.category}</dd></div>
                  <div><dt className="text-slate-600 dark:text-slate-400">Type</dt><dd className="font-semibold">{selected.custom_type || "—"}</dd></div>
                  <div><dt className="text-slate-600 dark:text-slate-400">Selling price</dt><dd className="font-semibold">{selected.price === null ? "Missing" : `${selected.currency} ${selected.price.toFixed(2)} / ${selected.uom}`}</dd></div>
                  <div><dt className="text-slate-600 dark:text-slate-400">Valuation method</dt><dd className="font-semibold">{selected.valuation_method || "Company default"}</dd></div>
                  <div><dt className="text-slate-600 dark:text-slate-400">Stock at {selected.warehouse}</dt><dd className="font-semibold">{selected.available} {selected.uom}</dd></div>
                </dl>
                {selected.warehouses && (
                  <section aria-label="Stock by warehouse">
                    <h3 className="mb-2 text-sm font-semibold">Stock by warehouse</h3>
                    {selected.warehouses.length ? (
                      <div className="max-h-56 overflow-auto rounded-lg border border-slate-200 dark:border-slate-700">
                        <table className="w-full text-start text-sm">
                          <thead className="bg-slate-50 dark:bg-gray-900">
                            <tr><th scope="col" className="px-3 py-2 text-start">Warehouse</th><th scope="col" className="px-3 py-2 text-end">On hand ({selected.uom})</th></tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                            {selected.warehouses.map(row => (
                              <tr key={row.warehouse}>
                                <td className="px-3 py-2">{row.warehouse_name || row.warehouse}{row.warehouse === selected.warehouse && <span className="ms-2 text-xs text-beveren-700 dark:text-beveren-300">Current counter</span>}</td>
                                <td className="px-3 py-2 text-end font-semibold tabular-nums">{row.actual_qty}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : <p className="text-sm text-slate-600 dark:text-slate-400">No accessible warehouses.</p>}
                  </section>
                )}
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Barcodes</h3>
                  {selected.barcodes.length ? (
                    <ul className="space-y-1">
                      {selected.barcodes.map(code => <li key={code} className="flex items-center justify-between gap-2"><code className="min-w-0 break-all text-sm">{code}</code><button type="button" className={secondary} onClick={() => print(selected, code)} aria-label={`Print barcode ${code}`}><Printer size={16} /> Print</button></li>)}
                    </ul>
                  ) : <p className="text-sm text-slate-600 dark:text-slate-400">No barcode registered.</p>}
                </div>
                {selected.can_add_barcode && (attach !== null ? (
                  <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); void saveBarcode(attach) }}>
                    <input aria-label="New barcode" className={`${fieldClass} min-w-32 flex-1`} value={attach} maxLength={140} onChange={event => setAttach(event.target.value)} required />
                    <button type="button" className={secondary} onClick={() => setScanner("attach")} disabled={updating}><ScanLine size={17} /> Scan</button>
                    <button type="submit" className={primary} disabled={!attach.trim() || updating}>Save barcode</button>
                  </form>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={secondary} onClick={() => setAttach("")}><Barcode size={17} /> Add barcode</button>
                    {!selected.barcodes.length && <button type="button" className={secondary} disabled={updating} onClick={() => void saveBarcode()}>Generate barcode</button>}
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                  <button type="button" className={primary} disabled={!selected.can_add_to_sale || updating} onClick={() => void addToSale(selected)}><ShoppingCart size={17} /> Add to sale</button>
                  <a className={secondary} href={`/desk/item/${encodeURIComponent(selected.id)}`} target="_blank" rel="noreferrer">Open in Desk</a>
                  {selected.available <= 0 && selected.can_view_stock && <a className={secondary} href="/desk/stock-entry" target="_blank" rel="noreferrer">Stock entries</a>}
                </div>
              </div>
            )}
            {!selected && !busy && !form && !missingBarcode && !error && <p className="text-sm text-slate-600 dark:text-slate-300">Select an item or look up a barcode to see its price and stock.</p>}
          </section>
        </div>
      </div>
      <div className="lg:hidden"><BottomNavigation /></div>
      {scanner && <BarcodeScanner isOpen onClose={() => setScanner(null)} onBarcodeDetected={handleScan} />}
    </main>
  )
}
