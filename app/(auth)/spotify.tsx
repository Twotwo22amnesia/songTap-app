import { useEffect, useState } from 'react'
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { api } from '../../services/api'
import { storage } from '../../services/storage'

export default function SpotifyAuthScreen() {
  const [loading, setLoading] = useState(false)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    checkSpotifyToken()
  }, [])

  const checkSpotifyToken = async () => {
    const token = await storage.getItem('spotify_token')
    if (token) setConnected(true)
  }

  const handleConnect = async () => {
    setLoading(true)
    try {
      const response = await api.get('/spotify/auth-url')
      // abrir URL de autorización de Spotify
      window.location.href = response.data.url
    } catch (e) {
      console.error(e)
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = async () => {
    await storage.deleteItem('spotify_token')
    setConnected(false)
  }

  return (
    <View style={styles.container}>
      <TouchableOpacity onPress={() => router.back()}>
        <Text style={styles.back}>← Volver</Text>
      </TouchableOpacity>

      <View style={styles.hero}>
        <Text style={styles.emoji}>🎵</Text>
        <Text style={styles.title}>Conectar Spotify</Text>
        <Text style={styles.subtitle}>
          Conecta tu cuenta Premium para reproducir canciones completas y elegir cualquier fragmento
        </Text>
      </View>

      <View style={styles.features}>
        <View style={styles.feature}>
          <Text style={styles.featureIcon}>✅</Text>
          <Text style={styles.featureText}>Canciones completas sin límite de 30s</Text>
        </View>
        <View style={styles.feature}>
          <Text style={styles.featureIcon}>✅</Text>
          <Text style={styles.featureText}>Elige cualquier fragmento con el seek</Text>
        </View>
        <View style={styles.feature}>
          <Text style={styles.featureIcon}>✅</Text>
          <Text style={styles.featureText}>Control total de pausa y reproducción</Text>
        </View>
        <View style={styles.feature}>
          <Text style={styles.featureIcon}>ℹ️</Text>
          <Text style={styles.featureText}>Requiere cuenta Spotify Premium</Text>
        </View>
      </View>

      {connected ? (
        <View style={styles.connectedBox}>
          <Text style={styles.connectedText}>✅ Spotify conectado</Text>
          <TouchableOpacity style={styles.disconnectButton} onPress={handleDisconnect}>
            <Text style={styles.disconnectButtonText}>Desconectar</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.spotifyButton, loading && styles.buttonDisabled]}
          onPress={handleConnect}
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.spotifyButtonText}>Conectar con Spotify</Text>
          }
        </TouchableOpacity>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0F',
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  back: {
    color: '#8A8A9A',
    fontSize: 16,
    marginBottom: 32,
  },
  hero: {
    alignItems: 'center',
    marginBottom: 40,
  },
  emoji: {
    fontSize: 64,
    marginBottom: 16,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15,
    color: '#8A8A9A',
    textAlign: 'center',
    lineHeight: 22,
  },
  features: {
    gap: 12,
    marginBottom: 40,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#16161E',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#2A2A3A',
  },
  featureIcon: {
    fontSize: 18,
  },
  featureText: {
    color: '#FFFFFF',
    fontSize: 14,
    flex: 1,
  },
  connectedBox: {
    backgroundColor: '#0A2A15',
    borderWidth: 1,
    borderColor: '#1DB954',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    gap: 12,
  },
  connectedText: {
    color: '#1DB954',
    fontSize: 16,
    fontWeight: 'bold',
  },
  disconnectButton: {
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#FF4444',
  },
  disconnectButtonText: {
    color: '#FF4444',
    fontSize: 14,
  },
  spotifyButton: {
    backgroundColor: '#1DB954',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  spotifyButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
})