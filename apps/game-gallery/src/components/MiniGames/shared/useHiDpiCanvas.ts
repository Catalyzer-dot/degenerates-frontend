import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

export interface LogicalPoint {
  x: number
  y: number
}

export interface HiDpiCanvasMetrics {
  logicalWidth: number
  logicalHeight: number
  displayWidth: number
  displayHeight: number
  physicalWidth: number
  physicalHeight: number
  dpr: number
  scale: number
  /** Effective backing-buffer pixel scale (physicalWidth / logicalWidth), accounting for upscale + DPR. */
  backingScale: number
}

export interface UseHiDpiCanvasOptions {
  /** Logical coordinate space width (in CSS-like game units). */
  logicalWidth: number
  /** Logical coordinate space height (in CSS-like game units). */
  logicalHeight: number
  /** Upper clamp for effective pixel ratio (dpr * max(1, scale)). Defaults to 3 (clamped to [1, 3.5]). */
  maxDpr?: number
  /** Optional container ref whose inner box constrains the canvas CSS size. Defaults to canvas.parentElement. */
  containerRef?: RefObject<HTMLElement | null>
  /** Optional explicit max CSS width cap. */
  maxDisplayWidth?: number
  /** Optional explicit max CSS height cap. */
  maxDisplayHeight?: number
  /** Whether CSS size may scale larger than logical dimensions when space permits. Defaults to false. */
  allowUpscale?: boolean
  /** Callback fired whenever DPR or responsive CSS dimensions update. */
  onResize?: (metrics: HiDpiCanvasMetrics) => void
}

export interface UseHiDpiCanvasResult {
  canvasRef: RefObject<HTMLCanvasElement | null>
  metrics: HiDpiCanvasMetrics
  /** Returns the 2D rendering context with DPR scaling transform freshly applied. */
  getContext: () => CanvasRenderingContext2D | null
  /** Imperatively re-measures container and re-applies canvas backing buffer dimensions & transform. */
  syncCanvas: () => CanvasRenderingContext2D | null
  /** Converts browser clientX / clientY pointer or touch coordinates into logical canvas coordinates. */
  clientToLogical: (clientX: number, clientY: number) => LogicalPoint
}

function getClampedDpr(maxDpr: number): number {
  if (typeof window === 'undefined') return 1
  const safeMax = Math.min(3.5, Math.max(1, maxDpr))
  const raw = window.devicePixelRatio || 1
  return Math.min(safeMax, Math.max(1, raw))
}

function getEffectiveBackingScale(scale: number, dpr: number, maxDpr: number): number {
  const safeMax = Math.min(3.5, Math.max(1, maxDpr))
  const safeScale = Number.isFinite(scale) && scale > 0 ? Math.max(1, scale) : 1
  return Math.min(safeMax, safeScale * dpr)
}

function computeDisplaySize(
  logicalWidth: number,
  logicalHeight: number,
  availableWidth: number,
  availableHeight: number,
  maxDisplayWidth: number | undefined,
  maxDisplayHeight: number | undefined,
  allowUpscale: boolean
): { displayWidth: number; displayHeight: number; scale: number } {
  const safeLogicalW = Math.max(1, logicalWidth)
  const safeLogicalH = Math.max(1, logicalHeight)

  const capW = Math.min(
    availableWidth > 0 ? availableWidth : safeLogicalW,
    maxDisplayWidth && maxDisplayWidth > 0 ? maxDisplayWidth : Number.POSITIVE_INFINITY
  )
  const capH = Math.min(
    availableHeight > 0 ? availableHeight : Number.POSITIVE_INFINITY,
    maxDisplayHeight && maxDisplayHeight > 0 ? maxDisplayHeight : Number.POSITIVE_INFINITY
  )

  let scale = capW / safeLogicalW
  if (Number.isFinite(capH)) {
    scale = Math.min(scale, capH / safeLogicalH)
  }

  if (!allowUpscale) {
    scale = Math.min(scale, 1)
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    scale = 1
  }

  return {
    displayWidth: Math.max(1, Math.round(safeLogicalW * scale)),
    displayHeight: Math.max(1, Math.round(safeLogicalH * scale)),
    scale,
  }
}

/**
 * High-DPI & aspect-ratio-preserving responsive HTML5 2D Canvas hook for mini-games.
 *
 * - Backing store is sized to `Math.round(logicalWidth * dpr) x Math.round(logicalHeight * dpr)`
 *   with `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` so game drawing code stays in clean logical units.
 * - CSS display dimensions scale proportionally to fit inside the available parent box without distortion.
 * - `clientToLogical(clientX, clientY)` maps pointer/touch coordinates accurately at any zoom/DPR/CSS size.
 */
export function useHiDpiCanvas(options: UseHiDpiCanvasOptions): UseHiDpiCanvasResult {
  const {
    logicalWidth,
    logicalHeight,
    maxDpr = 3,
    containerRef,
    maxDisplayWidth,
    maxDisplayHeight,
    allowUpscale = false,
    onResize,
  } = options

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const onResizeRef = useRef(onResize)

  useEffect(() => {
    onResizeRef.current = onResize
  }, [onResize])

  const initialDpr = getClampedDpr(maxDpr)
  const [metrics, setMetrics] = useState<HiDpiCanvasMetrics>(() => ({
    logicalWidth,
    logicalHeight,
    displayWidth: logicalWidth,
    displayHeight: logicalHeight,
    physicalWidth: Math.round(logicalWidth * initialDpr),
    physicalHeight: Math.round(logicalHeight * initialDpr),
    dpr: initialDpr,
    scale: 1,
    backingScale: initialDpr,
  }))

  const metricsRef = useRef(metrics)

  const syncCanvas = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    if (!canvas) return null

    const dpr = getClampedDpr(maxDpr)
    const container = containerRef?.current ?? canvas.parentElement

    let availableWidth = logicalWidth
    let availableHeight = 0

    if (container) {
      const style = window.getComputedStyle(container)
      const padX =
        (Number.parseFloat(style.paddingLeft) || 0) + (Number.parseFloat(style.paddingRight) || 0)
      const padY =
        (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0)
      const rect = container.getBoundingClientRect()
      if (rect.width > 0) {
        availableWidth = Math.max(1, rect.width - padX)
      }
      // Only constrain by container height when explicitly capped via maxDisplayHeight
      // or when container has an explicit constrained height smaller than viewport
      if (maxDisplayHeight === undefined && rect.height > 0 && style.height !== 'auto') {
        availableHeight = Math.max(1, rect.height - padY)
      }
    }

    const { displayWidth, displayHeight, scale } = computeDisplaySize(
      logicalWidth,
      logicalHeight,
      availableWidth,
      availableHeight,
      maxDisplayWidth,
      maxDisplayHeight,
      allowUpscale
    )

    const targetBackingScale = getEffectiveBackingScale(scale, dpr, maxDpr)
    const physicalWidth = Math.max(1, Math.round(logicalWidth * targetBackingScale))
    const physicalHeight = Math.max(1, Math.round(logicalHeight * targetBackingScale))
    const transformX = physicalWidth / logicalWidth
    const transformY = physicalHeight / logicalHeight

    if (canvas.width !== physicalWidth) {
      canvas.width = physicalWidth
    }
    if (canvas.height !== physicalHeight) {
      canvas.height = physicalHeight
    }

    canvas.style.width = `${displayWidth}px`
    canvas.style.height = `${displayHeight}px`

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(transformX, 0, 0, transformY, 0, 0)
    }

    const nextMetrics: HiDpiCanvasMetrics = {
      logicalWidth,
      logicalHeight,
      displayWidth,
      displayHeight,
      physicalWidth,
      physicalHeight,
      dpr: targetBackingScale,
      scale,
      backingScale: transformX,
    }

    const prev = metricsRef.current
    const changed =
      prev.logicalWidth !== nextMetrics.logicalWidth ||
      prev.logicalHeight !== nextMetrics.logicalHeight ||
      prev.displayWidth !== nextMetrics.displayWidth ||
      prev.displayHeight !== nextMetrics.displayHeight ||
      prev.physicalWidth !== nextMetrics.physicalWidth ||
      prev.physicalHeight !== nextMetrics.physicalHeight ||
      prev.dpr !== nextMetrics.dpr ||
      prev.scale !== nextMetrics.scale ||
      prev.backingScale !== nextMetrics.backingScale

    if (changed) {
      metricsRef.current = nextMetrics
      setMetrics(nextMetrics)
      onResizeRef.current?.(nextMetrics)
    }

    return ctx
  }, [
    allowUpscale,
    containerRef,
    logicalHeight,
    logicalWidth,
    maxDisplayHeight,
    maxDisplayWidth,
    maxDpr,
  ])

  const getContext = useCallback((): CanvasRenderingContext2D | null => {
    const canvas = canvasRef.current
    if (!canvas) return null

    const dpr = getClampedDpr(maxDpr)
    const targetBackingScale = getEffectiveBackingScale(metricsRef.current.scale, dpr, maxDpr)
    const physicalWidth = Math.max(1, Math.round(logicalWidth * targetBackingScale))
    const physicalHeight = Math.max(1, Math.round(logicalHeight * targetBackingScale))

    if (canvas.width !== physicalWidth || canvas.height !== physicalHeight) {
      return syncCanvas()
    }

    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.setTransform(canvas.width / logicalWidth, 0, 0, canvas.height / logicalHeight, 0, 0)
    }
    return ctx
  }, [logicalHeight, logicalWidth, maxDpr, syncCanvas])

  const clientToLogical = useCallback(
    (clientX: number, clientY: number): LogicalPoint => {
      const canvas = canvasRef.current
      if (!canvas) {
        return { x: 0, y: 0 }
      }
      const rect = canvas.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) {
        return { x: 0, y: 0 }
      }
      return {
        x: ((clientX - rect.left) / rect.width) * logicalWidth,
        y: ((clientY - rect.top) / rect.height) * logicalHeight,
      }
    },
    [logicalHeight, logicalWidth]
  )

  useEffect(() => {
    const initialRafId = window.requestAnimationFrame(() => {
      syncCanvas()
    })

    const target = containerRef?.current ?? canvasRef.current?.parentElement ?? null
    let resizeObserver: ResizeObserver | null = null

    if (target && typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncCanvas()
      })
      resizeObserver.observe(target)
    }

    const handleWindowResize = () => {
      syncCanvas()
    }

    window.addEventListener('resize', handleWindowResize)

    // Listen for DPR changes (e.g. dragging window between displays or zooming)
    let isDisposed = false
    let currentMediaQuery: MediaQueryList | null = null
    let currentDprHandler: (() => void) | null = null

    const teardownDprListener = () => {
      if (currentMediaQuery && currentDprHandler) {
        currentMediaQuery.removeEventListener('change', currentDprHandler)
      }
      currentMediaQuery = null
      currentDprHandler = null
    }

    const setupDprListener = () => {
      if (isDisposed || typeof window.matchMedia !== 'function') return
      teardownDprListener()
      const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      const handleDprChange = () => {
        if (isDisposed) return
        syncCanvas()
        setupDprListener()
      }
      mq.addEventListener('change', handleDprChange, { once: true })
      currentMediaQuery = mq
      currentDprHandler = handleDprChange
    }
    setupDprListener()

    return () => {
      isDisposed = true
      window.cancelAnimationFrame(initialRafId)
      resizeObserver?.disconnect()
      window.removeEventListener('resize', handleWindowResize)
      teardownDprListener()
    }
  }, [containerRef, syncCanvas])

  return {
    canvasRef,
    metrics,
    getContext,
    syncCanvas,
    clientToLogical,
  }
}
