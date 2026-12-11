import React, { useEffect, useId, type CSSProperties, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import classNames from 'classnames'
import { X } from '../../icons/Icons'
import styles from './GameModal.module.scss'

export interface GameModalHint {
  keys: readonly string[]
  label: string
}

export type GameModalSize = 'sm' | 'md' | 'lg' | 'xl'

const SIZE_MAP: Record<GameModalSize, string> = {
  sm: '440px',
  md: '560px',
  lg: '720px',
  xl: '920px',
}

export interface GameModalProps {
  /** Game title displayed in the header bar. */
  title: string
  /** Callback fired when closing via close button, Esc key, or optional backdrop click. */
  onClose: () => void
  /** Controls visibility when wrapped with AnimatePresence or kept mounted. Defaults to true. */
  open?: boolean
  /** Optional gameplay category tag shown next to the title. */
  categoryLabel?: string
  /** Theme accent hex color for subtle top rim specular highlight. */
  accentColor?: string
  /** RGB triplet string matching accentColor, e.g. '34, 197, 94'. */
  accentRgb?: string
  /** Optional extra controls rendered on the right side of the header before the close button. */
  headerActions?: ReactNode
  /** Optional structured keyboard / touch hint pills rendered in the footer bar. */
  hints?: readonly GameModalHint[]
  /** Optional custom footer content (rendered instead of or alongside hints). */
  footer?: ReactNode
  /** Preset width or custom CSS max-width value (number treated as px). Defaults to 'md' (560px). */
  maxWidth?: GameModalSize | number | string
  /** Uses tighter padding for large canvas games. */
  compactBody?: boolean
  /** Whether pressing Escape closes the modal. Defaults to true. */
  closeOnEsc?: boolean
  /** Whether clicking the backdrop closes the modal. Defaults to false to avoid accidental exits mid-game. */
  closeOnBackdrop?: boolean
  /** Optional extra className for the dialog shell. */
  className?: string
  /** Optional extra className for the scrollable body wrapper. */
  bodyClassName?: string
  children: ReactNode
}

// Reference counter so nested or rapidly replaced modals restore body scroll safely
let activeBodyLocks = 0
let savedBodyOverflow: string | null = null

function lockBodyScroll() {
  if (typeof document === 'undefined') return
  if (activeBodyLocks === 0) {
    savedBodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  }
  activeBodyLocks += 1
}

function unlockBodyScroll() {
  if (typeof document === 'undefined') return
  activeBodyLocks = Math.max(0, activeBodyLocks - 1)
  if (activeBodyLocks === 0) {
    document.body.style.overflow = savedBodyOverflow ?? ''
    savedBodyOverflow = null
  }
}

function resolveMaxWidth(maxWidth: GameModalProps['maxWidth']): string {
  if (maxWidth === undefined) return SIZE_MAP.md
  if (typeof maxWidth === 'number') return `${maxWidth}px`
  if (maxWidth in SIZE_MAP) return SIZE_MAP[maxWidth as GameModalSize]
  return maxWidth
}

export const GameModal: React.FC<GameModalProps> = ({
  title,
  onClose,
  open = true,
  categoryLabel,
  accentColor = '#8b5cf6',
  accentRgb = '139, 92, 246',
  headerActions,
  hints,
  footer,
  maxWidth = 'md',
  compactBody = false,
  closeOnEsc = true,
  closeOnBackdrop = false,
  className,
  bodyClassName,
  children,
}) => {
  const titleId = useId()
  const prefersReducedMotion = useReducedMotion()

  useEffect(() => {
    if (!open) return
    lockBodyScroll()
    return () => {
      unlockBodyScroll()
    }
  }, [open])

  useEffect(() => {
    if (!open || !closeOnEsc) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, closeOnEsc, onClose])

  const dialogStyle = {
    '--gm-accent': accentColor,
    '--gm-accent-rgb': accentRgb,
    '--gm-max-width': resolveMaxWidth(maxWidth),
  } as CSSProperties

  const hasFooter = Boolean(footer) || (hints && hints.length > 0)

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className={styles.backdrop}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.08 : 0.18, ease: 'easeOut' }}
          onClick={(e) => {
            if (closeOnBackdrop && e.target === e.currentTarget) {
              onClose()
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <motion.div
            className={classNames(styles.dialog, className)}
            style={dialogStyle}
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
            animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
            transition={
              prefersReducedMotion ? { duration: 0.1 } : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
            }
            onClick={(e) => e.stopPropagation()}
          >
            <header className={styles.header}>
              <div className={styles.titleGroup}>
                <span className={styles.accentDot} aria-hidden="true" />
                <h2 id={titleId} className={styles.title}>
                  {title}
                </h2>
                {categoryLabel && <span className={styles.categoryPill}>{categoryLabel}</span>}
              </div>

              <div className={styles.headerRight}>
                {headerActions && <div className={styles.headerActions}>{headerActions}</div>}
                <button
                  type="button"
                  className={styles.closeBtn}
                  onClick={onClose}
                  aria-label="关闭游戏"
                  title="关闭 (Esc)"
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            <div
              className={classNames(
                styles.body,
                { [styles.bodyCompact]: compactBody },
                bodyClassName
              )}
            >
              {children}
            </div>

            {hasFooter && (
              <footer className={styles.footer}>
                {hints?.map((hint, idx) => (
                  <span key={`${hint.label}-${idx}`} className={styles.hintCapsule}>
                    {hint.keys.length > 0 && (
                      <span className={styles.keyCaps}>
                        {hint.keys.map((keyLabel) => (
                          <kbd key={keyLabel} className={styles.kbd}>
                            {keyLabel}
                          </kbd>
                        ))}
                      </span>
                    )}
                    <span>{hint.label}</span>
                  </span>
                ))}
                {footer}
              </footer>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
