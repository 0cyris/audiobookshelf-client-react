import { mergeClasses } from '@/lib/merge-classes'

interface PdfIconButtonProps {
  icon: string
  label: string
  pressed?: boolean
  className?: string
  /** The button is disabled when there is no action */
  onClick?: () => void
}

export default function PdfIconButton({ icon, label, pressed, className, onClick }: PdfIconButtonProps) {
  return (
    <button
      type="button"
      className={mergeClasses(
        'material-symbols h-9 w-9 shrink-0 text-2xl opacity-80 hover:opacity-100 disabled:opacity-30',
        pressed && 'text-yellow-400',
        className
      )}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={!onClick}
      onClick={onClick}
    >
      {icon}
    </button>
  )
}
