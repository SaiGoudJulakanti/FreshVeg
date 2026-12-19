import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authService } from '../services/authService'

const AuthContext = createContext(null)

function readStoredUser() {
  try {
    const raw = localStorage.getItem('freshveg_user')
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readStoredUser)
  const [loading, setLoading] = useState(() => Boolean(localStorage.getItem('freshveg_access_token')))

  const persistAuth = useCallback((data) => {
    if (data.access_token) {
      localStorage.setItem('freshveg_access_token', data.access_token)
    }
    if (data.refresh_token) {
      localStorage.setItem('freshveg_refresh_token', data.refresh_token)
    }
    if (data.user) {
      localStorage.setItem('freshveg_user', JSON.stringify(data.user))
      setUser(data.user)
    }
  }, [])

  const logout = useCallback(() => {
    localStorage.removeItem('freshveg_access_token')
    localStorage.removeItem('freshveg_refresh_token')
    localStorage.removeItem('freshveg_user')
    setUser(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    const token = localStorage.getItem('freshveg_access_token')
    if (!token) {
      setLoading(false)
      return null
    }
    try {
      const data = await authService.getProfile()
      localStorage.setItem('freshveg_user', JSON.stringify(data.user))
      setUser(data.user)
      return data.user
    } catch {
      logout()
      return null
    } finally {
      setLoading(false)
    }
  }, [logout])

  useEffect(() => {
    refreshProfile()
  }, [refreshProfile])

  useEffect(() => {
    const handleExpired = () => logout()
    window.addEventListener('freshveg:auth-expired', handleExpired)
    return () => window.removeEventListener('freshveg:auth-expired', handleExpired)
  }, [logout])

  const login = useCallback(
    async (credentials) => {
      const data = await authService.login(credentials)
      persistAuth(data)
      return data
    },
    [persistAuth]
  )

  const register = useCallback(
    async (payload) => {
      const data = await authService.register(payload)
      persistAuth(data)
      return data
    },
    [persistAuth]
  )

  const updateUserLocal = useCallback((nextUser) => {
    localStorage.setItem('freshveg_user', JSON.stringify(nextUser))
    setUser(nextUser)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === 'ADMIN',
        login,
        register,
        logout,
        refreshProfile,
        updateUserLocal,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
