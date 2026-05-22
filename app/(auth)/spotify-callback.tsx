import { useEffect } from 'react'
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native'
import { router } from 'expo-router'
import { api } from '../../services/api'
import { storage } from '../../services/storage'

export default function SpotifyCallbackScreen() {
  useEffect(() => {
    handleCallback()
  }, [])

 const handleCallback = async () => {
  try {
    const params = new URLSearchParams(window.location.search)
    const accessToken = params.get('access_token')
    const refreshToken = params.get('refresh_token')
    const error = params.get('error')

    if (error || !accessToken) {
      router.replace('/(auth)/spotify')
      return
    }

    await storage.setItem('spotify_token', accessToken)
    if (refreshToken) {
      await storage.setItem('spotify_refresh_token', refreshToken)
    }

    router.replace('/(game)/lobby')
  } catch (e) {
    console.error(e)
    router.replace('/(game)/lobby')
  }
}

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#1DB954" />
      <Text style={styles.text}>Conectando con Spotify...</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0F',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  text: {
    color: '#8A8A9A',
    fontSize: 16,
  },
})