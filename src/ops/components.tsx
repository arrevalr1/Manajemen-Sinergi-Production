"use client"

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react"
export const FeedbackContext = createContext("")
interface IconProps {
  name: string
  size?: number
}
export function Icon({ name, size = 20 }: IconProps) {
  const paths: Record<string, ReactNode> = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    order: (
      <>
        <path d="M8 3H5v18h14V3h-3M9 2h6v4H9zM8 11h8M8 15h6" />
      </>
    ),
    project: (
      <>
        <rect x="3" y="6" width="18" height="15" rx="2" />
        <path d="M8 6V3h8v3M3 12h18M10 12v3h4v-3" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4m10-4v4M3 11h18M7 15h2m3 0h2m3 0h1" />
      </>
    ),
    box: (
      <>
        <path d="m12 2 9 5v10l-9 5-9-5V7l9-5ZM3 7l9 5 9-5M12 12v10M7 4l10 6" />
      </>
    ),
    swap: (
      <>
        <path d="M3 7h17l-4-4m4 14H3l4 4M20 7l-4 4M3 17l4-4" />
      </>
    ),
    chart: (
      <>
        <path d="M4 3v18h17M9 16v-5m5 5V6m5 10V9" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="m9 3 6 0 1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1 1-3Z" />
      </>
    ),
    arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
    plus: <path d="M12 5v14M5 12h14" />,
    search: (
      <>
        <circle cx="10" cy="10" r="6" />
        <path d="m15 15 5 5" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    bell: (
      <>
        <path d="M5 17h14l-2-4V8a5 5 0 0 0-10 0v5l-2 4Zm5 3h4" />
      </>
    ),
    exit: (
      <>
        <path d="M9 4H4v16h5m5-13 5 5-5 5m-6-5h11" />
      </>
    ),
    menu: <path d="M3 6h18M3 12h18M3 18h18" />,
    down: <path d="m7 10 5 5 5-5" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 6v6l4 2" />
      </>
    ),
    download: (
      <>
        <path d="M12 3v12m-4-4 4 4 4-4M4 16v5h16v-5" />
      </>
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.order}
    </svg>
  )
}
export function Badge({ children }: { children: ReactNode }) {
  return (
    <span
      className={`badge ${
        ["Disetujui", "Selesai", "Lunas", "Ditutup", "Aktif"].includes(
          String(children),
        )
          ? "solid"
          : ""
      }`}
    >
      <span className="dot" />
      {children}
    </span>
  )
}
export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const feedback = useContext(FeedbackContext)
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} onClose={close}>
      <div className="modal-title">
        <h2>{title}</h2>
        <button aria-label="Tutup dialog" onClick={close}>
          ×
        </button>
      </div>
      {children}
      {feedback && (
        <p className="callout" role="alert">
          {feedback}
        </p>
      )}
    </dialog>
  )
}
export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
export function Empty({
  text = "Belum ada data yang sesuai.",
}: {
  text?: string
}) {
  return (
    <div className="empty">
      <Icon name="box" size={30} />
      <h3>{text}</h3>
      <p>Data yang ditambahkan akan muncul di sini.</p>
    </div>
  )
}
