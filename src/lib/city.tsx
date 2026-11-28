import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { CitySlug } from '../types/api'
import { getCity, setCity as storeCity } from './storage'

interface CityState {
  city: CitySlug
  setCity: (city: CitySlug) => void
}

const CityContext = createContext<CityState | null>(null)

/** The city picked in the header dropdown, shared by every page. */
export function CityProvider({ children }: { children: ReactNode }) {
  const [city, setCityState] = useState<CitySlug>(getCity)
  const setCity = useCallback((next: CitySlug) => {
    storeCity(next)
    setCityState(next)
  }, [])
  const value = useMemo(() => ({ city, setCity }), [city, setCity])
  return <CityContext.Provider value={value}>{children}</CityContext.Provider>
}

export function useCity(): CityState {
  const value = useContext(CityContext)
  if (!value) throw new Error('useCity must be used inside CityProvider')
  return value
}
