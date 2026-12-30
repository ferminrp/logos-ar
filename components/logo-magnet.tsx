"use client"

import { AppLink as Link } from "@/components/app-link"
import { CopyButton } from "@/components/copy-button"
import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import type {
  CSSProperties,
  FormEvent,
  MouseEvent,
  PointerEvent,
  ReactNode,
  Ref,
} from "react"
import { Search, X } from "lucide-react"
import { useSearchParams } from "@/lib/client-navigation"
import { categories } from "@/lib/logos-data"
import { fieldItems, findMagnetItems, type MagnetItem } from "@/lib/magnet-items"
import {
  fieldSpots,
  noise,
  pushOut,
  resultsGrid,
  type Box,
  type Spot,
} from "@/lib/magnet-layout"
import { cn } from "@/lib/utils"

const CHIP_IDS = [
  "bancos",
  "fintechs",
  "medios",
  "retail",
  "alimentos",
  "crypto",
  "automotrices",
]
const chipCategories = CHIP_IDS.flatMap((id) => {
  const category = categories.find((item) => item.id === id)
  return category ? [category] : []
})

/** More than this and the page is a wall: the rest waits behind a button. */
const PAGE_SIZE = 96
/** Tiles past the first screens land without travelling, to keep the frame rate. */
const FLYING_LIMIT = 40
/** Space between the search block and the tiles around it. */
const CLEARANCE = 18
const RESULTS_TOP_GAP = 26

interface Stage {
  width: number
  height: number
  /** Search block, measured: tiles are laid out around what it really occupies. */
  barHeight: number
  barTop: number
  avoid: Box[]
}

const plural = (count: number) => (count === 1 ? "1 logo" : `${count} logos`)

export function LogoMagnet({ children }: { children?: ReactNode }) {
  const searchParams = useSearchParams()
  const urlQuery = (searchParams.get("q") ?? "").trim()

  const [query, setQuery] = useState(urlQuery)
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [stage, setStage] = useState<Stage | null>(null)
  const [selected, setSelected] = useState<MagnetItem | null>(null)
  const [dockOpen, setDockOpen] = useState(false)
  // The first gathering is the show; refining the text afterwards has to be quick.
  const [settled, setSettled] = useState(false)
  // Tiles that already flew in stay mounted, so they can leave the way they came.
  const [visited, setVisited] = useState<MagnetItem[]>([])

  const sectionRef = useRef<HTMLElement>(null)
  const sizerRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dockRef = useRef<HTMLElement>(null)
  const openerRef = useRef<HTMLElement | null>(null)
  const writtenQuery = useRef(urlQuery)

  const deferredQuery = useDeferredValue(query)
  const active = categoryId !== null || deferredQuery.trim() !== ""
  const found = useMemo(
    () => findMagnetItems(deferredQuery, categoryId),
    [deferredQuery, categoryId],
  )
  const shown = useMemo(() => found.slice(0, visibleCount), [found, visibleCount])

  // The URL changed from outside (first load with `?q=`, back/forward).
  useEffect(() => {
    if (urlQuery === writtenQuery.current) return
    writtenQuery.current = urlQuery
    setQuery(urlQuery)
    setCategoryId(null)
  }, [urlQuery])

  // `/` is prerendered without the query. The inline script in index.astro hides
  // `[data-search-hide]` until this render reflects the URL and the stage is measured.
  useLayoutEffect(() => {
    if (!stage) return
    const wanted = (new URLSearchParams(window.location.search).get("q") ?? "").trim()
    if (deferredQuery.trim() === wanted || categoryId) {
      delete document.documentElement.dataset.searchPending
    }
  }, [stage, deferredQuery, categoryId])

  // Keep the address shareable without a navigation per keystroke.
  useEffect(() => {
    const next = categoryId ? "" : query.trim()
    if (next === writtenQuery.current) return
    const timer = setTimeout(() => {
      writtenQuery.current = next
      window.history.replaceState(
        window.history.state,
        "",
        next ? `/?${new URLSearchParams({ q: next })}` : "/",
      )
      window.dispatchEvent(new Event("loguitos:navigation"))
    }, 350)
    return () => clearTimeout(timer)
  }, [query, categoryId])

  useLayoutEffect(() => {
    const sizer = sizerRef.current
    const bar = barRef.current
    if (!sizer || !bar) return

    const measure = () => {
      const width = sizer.offsetWidth
      const height = sizer.offsetHeight
      const barHeight = bar.offsetHeight
      const barTop = parseFloat(getComputedStyle(sizer).getPropertyValue("--bar-rest"))
      const title = bar.querySelector<HTMLElement>("[data-magnet-title]")
      const titleHeight = title?.offsetHeight ?? 0
      const top = height / 2 - barHeight / 2 + barTop
      const box = (boxWidth: number, from: number, to: number): Box => ({
        left: width / 2 - boxWidth / 2 - CLEARANCE,
        right: width / 2 + boxWidth / 2 + CLEARANCE,
        top: from - CLEARANCE,
        bottom: to + CLEARANCE,
      })
      const field = bar.querySelector<HTMLElement>("[data-magnet-field]")
      const chips = bar.querySelector<HTMLElement>("[data-magnet-chips]")
      const fieldHeight = field?.offsetHeight ?? 0
      setStage({
        width,
        height,
        barHeight,
        barTop: parseFloat(getComputedStyle(sizer).getPropertyValue("--bar-active")),
        avoid: [
          box(
            Math.max(title?.offsetWidth ?? 0, field?.offsetWidth ?? 0),
            top - titleHeight - 26,
            top + fieldHeight,
          ),
          box(chips?.offsetWidth ?? 0, top + fieldHeight, top + barHeight),
        ],
      })
    }

    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(sizer)
    observer.observe(bar)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (shown.length === 0) return
    setVisited((previous) => {
      const known = new Set(previous.map((item) => item.key))
      const added = shown.slice(0, FLYING_LIMIT).filter((item) => !known.has(item.key))
      return added.length > 0 ? [...previous, ...added] : previous
    })
  }, [shown])

  useEffect(() => {
    if (!active) return
    for (const layer of sectionRef.current?.querySelectorAll<HTMLElement>(
      ".magnet-drift",
    ) ?? []) {
      layer.style.transform = ""
    }
    const timer = setTimeout(() => setSettled(true), 700)
    return () => {
      clearTimeout(timer)
      setSettled(false)
    }
  }, [active])

  useEffect(() => {
    if (!dockOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeDock()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [dockOpen])

  function closeDock() {
    if (dockRef.current?.contains(document.activeElement)) {
      const opener = openerRef.current
      const target = opener?.isConnected && opener.tabIndex >= 0 ? opener : inputRef.current
      target?.focus({ preventScroll: true })
    }
    setDockOpen(false)
  }

  function search(next: { query?: string; categoryId?: string | null }) {
    setQuery(next.query ?? "")
    setCategoryId(next.categoryId ?? null)
    setVisibleCount(PAGE_SIZE)
    setDockOpen(false)
  }

  function pick(item: MagnetItem, event: MouseEvent<HTMLButtonElement>) {
    openerRef.current = event.currentTarget
    setSelected(item)
    setDockOpen(true)
    // Keyboard activation: carry focus to the actions, which live at the end of the page.
    if (event.detail === 0) {
      requestAnimationFrame(() => dockRef.current?.focus({ preventScroll: true }))
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    // Results are already on screen; put the phone keyboard away.
    if (window.matchMedia("(pointer: coarse)").matches) inputRef.current?.blur()
  }

  function followPointer(event: PointerEvent<HTMLElement>) {
    const section = sectionRef.current
    if (!section || active || event.pointerType !== "mouse") return
    const rect = section.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * -26
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * -20
    // Written per element: a variable on the section would restyle every tile.
    for (const layer of section.querySelectorAll<HTMLElement>("[data-depth]")) {
      const depth = Number(layer.dataset.depth)
      layer.style.transform = `translate(${(x * depth).toFixed(1)}px, ${(y * depth).toFixed(1)}px)`
    }
  }

  const refining = settled && categoryId === null
  const resultsTop = stage ? stage.barTop + stage.barHeight + RESULTS_TOP_GAP : 0
  const grid = stage ? resultsGrid(stage.width, resultsTop, shown.length) : null
  const spots = useMemo(
    () => (stage ? fieldSpots(stage.width, stage.height, stage.avoid) : []),
    [stage],
  )
  const remaining = found.length - shown.length
  const activeCategory = categories.find((item) => item.id === categoryId)

  let status = "Más de 400 marcas argentinas en PNG y SVG"
  if (activeCategory) {
    status = `${activeCategory.name}: ${plural(found.length)}`
  } else if (active) {
    status = found.length
      ? `Resultados para "${deferredQuery.trim()}": ${plural(found.length)}`
      : `No se encontraron resultados para "${deferredQuery.trim()}". Probá con el dominio.`
  }

  const tiles = stage && grid ? layoutTiles(stage, grid.spots) : []

  function layoutTiles(current: Stage, targets: Spot[]) {
    const resultIndex = new Map(shown.map((item, index) => [item.key, index]))
    const fieldIndex = new Map(
      fieldItems.slice(0, spots.length).map((item, index) => [item.key, index]),
    )
    const mounted = new Map<string, MagnetItem>()
    for (const item of [...shown, ...fieldItems.slice(0, spots.length), ...visited]) {
      mounted.set(item.key, item)
    }
    // Reading order for the results; whatever is hidden goes last.
    return [...mounted.values()].map((item) => {
      const index = resultIndex.get(item.key)
      const floating = fieldIndex.get(item.key)
      const home: Spot =
        floating !== undefined
          ? spots[floating]!
          : {
              x: current.width * noise(item.key.length + item.name.charCodeAt(0), 5),
              y: current.height * noise(item.name.length + item.name.charCodeAt(1), 6),
              scale: 0.6,
            }
      const away = pushOut(home, current.width, current.height, 1.6)
      if (index !== undefined) {
        return { item, spot: targets[index]!, from: away, result: index, visible: true }
      }
      const idle = !active && floating !== undefined
      return {
        item,
        spot: idle ? home : away,
        from: pushOut(home, current.width, current.height, 1.15),
        result: -1,
        visible: idle,
      }
    })
  }

  return (
    <>
      <section
        ref={sectionRef}
        aria-label="Buscador de logos"
        onPointerMove={followPointer}
        data-active={active || undefined}
        data-refining={refining || undefined}
        className="magnet"
        style={
          active && grid
            ? {
                height: Math.max(
                  grid.bottom + (remaining > 0 ? 76 : 0) + (dockOpen ? 120 : 16),
                  resultsTop + 120,
                ),
              }
            : undefined
        }
      >
        <div ref={sizerRef} aria-hidden className="magnet-sizer" />

        <div ref={barRef} className="magnet-bar">
          <p
            data-magnet-title
            aria-hidden={active || undefined}
            className="magnet-title text-balance text-4xl font-bold leading-[1.02] tracking-[-0.045em] text-foreground sm:text-[3.5rem]"
          >
            Escribí la marca. El logo viene solo.
          </p>
          <form
            role="search"
            action="/"
            method="get"
            onSubmit={submit}
            data-magnet-field
            className="magnet-field"
          >
            <Search className="size-5 shrink-0 text-primary" strokeWidth={2.4} aria-hidden />
            <input
              ref={inputRef}
              type="search"
              name="q"
              autoComplete="off"
              enterKeyHint="search"
              aria-label="Buscar logos"
              placeholder="Mercado Pago, YPF, Arcor…"
              value={query}
              onChange={(event) => search({ query: event.target.value })}
              className="h-full min-w-0 flex-1 bg-transparent text-lg font-medium text-foreground outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            {query || categoryId ? (
              <button
                type="button"
                onClick={() => {
                  search({})
                  inputRef.current?.focus({ preventScroll: true })
                }}
                aria-label="Borrar búsqueda"
                className="magnet-press grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground"
              >
                <X className="size-5" strokeWidth={2.4} aria-hidden />
              </button>
            ) : null}
          </form>
          <div data-magnet-chips className="magnet-chips" role="group" aria-label="Rubros">
            {chipCategories.map((category) => {
              const pressed = category.id === categoryId
              return (
                <button
                  key={category.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => search({ categoryId: pressed ? null : category.id })}
                  className={cn(
                    "magnet-press h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-[0.9375rem] font-medium",
                    pressed
                      ? "bg-primary text-primary-foreground"
                      : "bg-card text-card-foreground",
                  )}
                >
                  {category.name}
                </button>
              )
            })}
            <Link
              href="/categorias"
              className="magnet-press inline-flex h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-[0.9375rem] font-medium text-primary underline-offset-4 hover:underline"
            >
              Todas las categorías
            </Link>
          </div>
          <p
            role="status"
            className="mt-4 line-clamp-2 min-h-6 max-w-2xl px-2 text-center text-[0.9375rem] leading-6 text-muted-foreground [overflow-wrap:anywhere]"
          >
            {status}
          </p>
        </div>

        <div
          data-search-hide
          className="absolute inset-0"
          style={{ "--label-scale": grid?.labelScale ?? 1 } as CSSProperties}
        >
          {tiles.map(({ item, spot, from, result, visible }, order) => {
            const isResult = result >= 0
            return (
              <div
                key={item.key}
                className="magnet-tile"
                data-result={isResult || undefined}
                data-still={result >= FLYING_LIMIT || undefined}
                style={
                  {
                    "--x": `${spot.x.toFixed(1)}px`,
                    "--y": `${spot.y.toFixed(1)}px`,
                    "--s": spot.scale.toFixed(3),
                    "--from-x": `${from.x.toFixed(1)}px`,
                    "--from-y": `${from.y.toFixed(1)}px`,
                    "--from-s": from.scale.toFixed(3),
                    transitionDelay:
                      isResult && !refining ? `${landingDelay(result)}ms` : undefined,
                    opacity: visible ? undefined : 0,
                    visibility: visible ? undefined : "hidden",
                  } as CSSProperties
                }
              >
                <div
                  className="magnet-drift"
                  data-depth={visible && !isResult ? (0.25 + spot.scale).toFixed(2) : undefined}
                >
                  <div
                    className="magnet-bob"
                    style={{
                      animationDuration: `${(5 + noise(order, 7) * 4).toFixed(1)}s`,
                      animationDelay: `${(-noise(order, 8) * 6).toFixed(1)}s`,
                    }}
                  >
                    <button
                      type="button"
                      // Floating logos are a shortcut for the mouse; the same brands are
                      // reachable from the search and the catalog below.
                      tabIndex={isResult ? 0 : -1}
                      aria-hidden={isResult ? undefined : true}
                      aria-label={`Ver logo de ${item.name}`}
                      onClick={(event) => pick(item, event)}
                      data-selected={(dockOpen && selected?.key === item.key) || undefined}
                      className={cn("magnet-logo", item.darkTile && "magnet-logo--dark")}
                    >
                      <img
                        src={item.image}
                        alt=""
                        width={94}
                        height={94}
                        decoding="async"
                        loading={result >= FLYING_LIMIT ? "lazy" : undefined}
                        referrerPolicy="no-referrer"
                        style={item.zoom > 1 ? { transform: `scale(${item.zoom})` } : undefined}
                      />
                    </button>
                    <div aria-hidden className="magnet-label" title={item.name}>
                      {item.name}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
          {remaining > 0 && grid ? (
            <div className="absolute inset-x-0 flex justify-center" style={{ top: grid.bottom }}>
              <button
                type="button"
                onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
                className="magnet-press h-12 rounded-full bg-primary px-6 text-[0.9375rem] font-semibold text-primary-foreground"
              >
                Mostrar {Math.min(remaining, PAGE_SIZE)} más
              </button>
            </div>
          ) : null}
        </div>
      </section>

      <div hidden={active}>{children}</div>

      <LogoDock ref={dockRef} item={selected} open={dockOpen} onClose={closeDock} />
    </>
  )
}

/** Gaps shrink as the group lands, so it reads as one pull and not as a queue. */
function landingDelay(index: number): number {
  return Math.round(150 * (1 - Math.exp(-index / 5)))
}

interface LogoDockProps {
  ref: Ref<HTMLElement>
  item: MagnetItem | null
  open: boolean
  onClose: () => void
}

function LogoDock({ ref, item, open, onClose }: LogoDockProps) {
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-label={item ? `Logo de ${item.name}` : "Logo elegido"}
      inert={!open}
      data-open={open || undefined}
      className="magnet-dock"
    >
      {item ? (
        <>
          <div className={cn("magnet-dock__logo", item.darkTile && "magnet-logo--dark")}>
            <img
              src={item.image}
              alt=""
              width={58}
              height={58}
              referrerPolicy="no-referrer"
              style={item.zoom > 1 ? { transform: `scale(${item.zoom})` } : undefined}
            />
          </div>
          <div className="min-w-0 flex-1 basis-32 pr-10 sm:pr-0">
            <p className="truncate text-lg font-semibold tracking-tight" title={item.name}>
              {item.name}
            </p>
            <p className="truncate text-sm text-dock-muted">{item.detail}</p>
          </div>
          <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:flex-nowrap">
            <CopyButton
              key={item.key}
              value={item.url}
              size="touch"
              className="magnet-press h-12 flex-1 rounded-full bg-highlight px-5 font-semibold text-highlight-foreground hover:bg-highlight hover:text-highlight-foreground dark:hover:bg-highlight sm:flex-none"
              doneClassName="text-highlight-foreground"
            >
              Copiar URL
            </CopyButton>
            {item.downloads.map((download) => (
              <a
                key={download.format}
                href={download.href}
                rel={download.external ? "noopener noreferrer" : "nofollow"}
                {...(download.external
                  ? { target: "_blank" }
                  : {
                      download: true,
                      "data-logo-download": download.format,
                      "data-logo-slug": item.slug,
                      "data-logo-name": item.name,
                    })}
                aria-label={`${download.external ? "Abrir" : "Descargar"} ${download.label} de ${item.name}`}
                className="magnet-press magnet-dock__action"
              >
                {download.label}
              </a>
            ))}
            <Link href={item.pageHref} className="magnet-press magnet-dock__action">
              Ver ficha
            </Link>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="magnet-press absolute right-2 top-2 grid size-11 place-items-center rounded-full sm:static"
          >
            <X className="size-5" aria-hidden />
          </button>
        </>
      ) : null}
    </section>
  )
}
