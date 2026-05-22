import { useState, useEffect } from 'react'
import { storage } from '../services/storage'
import { authAPI } from '../services/api'

export interface User {
  id: number
  email: string
  username: string
  tier: string
}

export const useAuth = () => {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => { checkAuth() }, [])

  const checkAuth = async () => {
    try {
      const token = await storage.getItem('token')
      if (token) {
        const response = await authAPI.me()
        setUser(response.data)
      }
    } catch {
      await storage.deleteItem('token')
    } finally {
      setLoading(false)
    }
  }

    const login = async (email: string, password: string) => {
        const response = await authAPI.login(email, password)
        const { token, user } = response.data
        await storage.setItem('token', token)
        setUser(user)
        return user
    }

    const register = async (email: string, password: string, username: string) => {
        const response = await authAPI.register(email, password, username)
        const { token, user } = response.data
        await storage.setItem('token', token)
        setUser(user)
        return user
    }

    const logout = async () => {
        await storage.deleteItem('token')
        setUser(null)
    }

  return { user, loading, login, register, logout }
}