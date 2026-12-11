import { useState, useCallback, useEffect, useSyncExternalStore } from 'react'
import {
  login as loginService,
  register as registerService,
  logout as logoutService,
  subscribeAuthStore,
  getAuthSnapshot,
  getServerAuthSnapshot,
  syncAuthFromStorage,
  verifySession,
  ensureInitialSessionVerification,
} from './auth.ts'
import type { AuthActionResult, RegisterRequest, User } from './types.ts'

interface UseAuthResult {
  isAuthenticated: boolean
  user: User | null
  token: string | null
  isLoading: boolean
  isInitializing: boolean
  login: (account: string, password: string) => Promise<AuthActionResult>
  register: (params: RegisterRequest) => Promise<AuthActionResult>
  logout: () => Promise<void>
  refreshUser: () => void
}

function useAuth(): UseAuthResult {
  const [isLoading, setIsLoading] = useState(false)
  const snapshot = useSyncExternalStore(subscribeAuthStore, getAuthSnapshot, getServerAuthSnapshot)

  useEffect(() => {
    void ensureInitialSessionVerification()
  }, [])

  const refreshUser = useCallback(() => {
    const next = syncAuthFromStorage()
    if (next.token) {
      void verifySession({ force: true })
    }
  }, [])

  const login = useCallback(
    async (account: string, password: string): Promise<AuthActionResult> => {
      setIsLoading(true)

      try {
        return await loginService({ account, password })
      } finally {
        setIsLoading(false)
      }
    },
    []
  )

  const register = useCallback(async (params: RegisterRequest): Promise<AuthActionResult> => {
    setIsLoading(true)

    try {
      return await registerService(params)
    } finally {
      setIsLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    setIsLoading(true)

    try {
      await logoutService()
    } finally {
      setIsLoading(false)
    }
  }, [])

  return {
    isAuthenticated: snapshot.isAuthenticated,
    user: snapshot.user,
    token: snapshot.token,
    isLoading,
    isInitializing: snapshot.isInitializing,
    login,
    register,
    logout,
    refreshUser,
  }
}

export type { UseAuthResult }

export { useAuth }
