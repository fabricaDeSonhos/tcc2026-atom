import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { FormFieldAlignment } from 'cubs-database'

export interface FormSubmitTarget {
  element: HTMLDivElement
  alignment: FormFieldAlignment
  fullWidth: boolean
}

const Context = createContext<{
  targets: ReadonlyMap<string, FormSubmitTarget>
  register: (id: string, target: FormSubmitTarget | null) => void
} | null>(null)

export function FormSubmitTargets({ children }: { children: ReactNode }) {
  const [targets, setTargets] = useState(() => new Map<string, FormSubmitTarget>())
  const register = useCallback((id: string, target: FormSubmitTarget | null) => {
    setTargets((current) => {
      const updated = new Map(current)
      if (target) updated.set(id, target)
      else updated.delete(id)
      return updated
    })
  }, [])
  const value = useMemo(() => ({ targets, register }), [targets, register])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useFormSubmitTargets() { return useContext(Context) }
