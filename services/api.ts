import axios from 'axios'
import { Platform } from 'react-native'
import { storage } from './storage'

const getBaseURL = () => {
  if (typeof window === 'undefined') return 'https://songtap-api.onrender.com/api'
  
  const hostname = window.location.hostname
  
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return 'http://localhost:3000/api'
  }
  
  // tunnel o IP externa — usar IP local del back
  return 'https://songtap-api.onrender.com/api'
}

const BASE_URL = getBaseURL()
export const api = axios.create({
  baseURL: BASE_URL,
  timeout: 10000  
})

api.interceptors.request.use(async (config) => {
  const token = await storage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401) {
      await storage.deleteItem('token')
    }
    return Promise.reject(error)
  }
)

export const authAPI = {
  register: (email: string, password: string, username: string) =>
    api.post('/auth/register', { email, password, username }),
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),
  me: () => api.get('/auth/me'),
}

export const gameAPI = {
  create: (mode: string, totalRounds: number, hintSeconds: number, region: string) =>
    api.post('/game/create', { mode, totalRounds, hintSeconds, region }),
  join: (roomCode: string, nickname: string, avatarEmoji: string) =>
    api.post('/game/join', { roomCode, nickname, avatarEmoji }),
  get: (roomCode: string) => api.get(`/game/${roomCode}`),
}

export const buzzerAPI = {
  press: (gameId: number, playerId: number, round: number) =>
    api.post('/buzzer/press', { gameId, playerId, round }),
  getOrder: (gameId: number, round: number) =>
    api.get(`/buzzer/order/${gameId}/${round}`),
  assignPoints: (
    gameId: number, playerId: number, round: number,
    points: number, roundType: string, songTitle: string, songArtist: string
  ) => api.post('/buzzer/points', { gameId, playerId, round, points, roundType, songTitle, songArtist }),
  advance: (gameId: number) => api.post('/buzzer/advance', { gameId }),
}

export const mediaAPI = {
  searchSpotify: (q: string) => api.get(`/media/search?q=${encodeURIComponent(q)}`),
  searchDeezer: (q: string) => api.get(`/media/deezer/search?q=${encodeURIComponent(q)}`),
  getPreview: (title: string, artist: string) =>
    api.get(`/media/deezer/preview?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`),
}

export const voiceAPI = {
  getToken: (roomCode: string, playerId: number, nickname: string, role: string) =>
    api.post('/voice/token', { roomCode, playerId, nickname, role }),
}