'use client'

import { useFormStatus } from 'react-dom'

type Props = {
  children: React.ReactNode
  className?: string
  pendingLabel: string
  disabled?: boolean
}

export default function SubmitButton({ children, className = 'btn', pendingLabel, disabled = false }: Props) {
  const { pending } = useFormStatus()

  return (
    <button
      className={className}
      type="submit"
      disabled={disabled || pending}
      aria-disabled={disabled || pending}
      aria-busy={pending}
    >
      {pending ? pendingLabel : children}
    </button>
  )
}
