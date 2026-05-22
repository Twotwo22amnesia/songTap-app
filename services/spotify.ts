import { storage } from './storage'
import { api } from './api'

let player: any = null
let deviceId: string = ''

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady: () => void
    Spotify: {
      Player: new (options: {
        name: string
        getOAuthToken: (cb: (token: string) => void) => void
        volume: number
      }) => any
    }
  }
}

export const initSpotifyPlayer = async (): Promise<boolean> => {
  const token = await storage.getItem('spotify_token')
  if (!token) return false

  return new Promise((resolve) => {
    // cargar el SDK de Spotify
    const script = document.createElement('script')
    script.src = 'https://sdk.scdn.co/spotify-player.js'
    document.body.appendChild(script)

    window.onSpotifyWebPlaybackSDKReady = () => {
      player = new window.Spotify.Player({
        name: 'SongTap DJ',
        getOAuthToken: async (cb: any) => {
          const freshToken = await getValidToken()
          cb(freshToken)
        },
        volume: 1.0,
      })

      player.addListener('ready', ({ device_id }: any) => {
        deviceId = device_id
        console.log('Spotify ready, device:', device_id)
        resolve(true)
      })

      player.addListener('not_ready', () => resolve(false))
      player.connect()
    }
  })
}

const getValidToken = async (): Promise<string> => {
  const token = await storage.getItem('spotify_token')
  return token || ''
}

export const playSpotifyTrack = async (
  spotifyTrackId: string,
  positionMs: number = 0
): Promise<void> => {
  const token = await getValidToken()
  await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${deviceId}`, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      uris: [`spotify:track:${spotifyTrackId}`],
      position_ms: positionMs,
    }),
  })
}

export const pauseSpotify = async (): Promise<void> => {
  if (player) await player.pause()
}

export const resumeSpotify = async (): Promise<void> => {
  if (player) await player.resume()
}

export const seekSpotify = async (positionMs: number): Promise<void> => {
  if (player) await player.seek(positionMs)
}

export const getSpotifyState = async (): Promise<any> => {
  if (player) return await player.getCurrentState()
  return null
}

export const isSpotifyConnected = async (): Promise<boolean> => {
  const token = await storage.getItem('spotify_token')
  return !!token && !!player
}