import { useState, useEffect, useRef } from 'react'
import {
  View, Text, StyleSheet, TouchableOpacity,
  TextInput, ActivityIndicator
} from 'react-native'
import { router } from 'expo-router'
import { gameAPI } from '../../services/api'
import { useAuth } from '../../hooks/useAuth'
import { storage } from '../../services/storage'

export default function LobbyScreen() {
  const [roomCode, setRoomCode] = useState('')
  const [nickname, setNickname] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { user, logout } = useAuth()
  const [spotifyConnected, setSpotifyConnected] = useState(false)

  
    useEffect(() => {
    checkSpotify()
    }, [])

const checkSpotify = async () => {
    const token = await storage.getItem('spotify_token')
    setSpotifyConnected(!!token)
}

  const handleJoin = async () => {
    if (!roomCode || !nickname) {
      setError('Ingresa el código y tu nombre')
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await gameAPI.join(roomCode.toUpperCase(), nickname, '🎵')
      const { gameId, playerId, roomCode: code } = response.data
      router.push({
        pathname: '/(game)/buzzer',
        params: { gameId, playerId, roomCode: code, nickname }
      })
    } catch (e: any) {
      setError(e.response?.data?.error || 'Sala no encontrada')
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async () => {
    if (!user) {
      router.push('/(auth)/login')
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await gameAPI.create('presencial', 10, 10, 'PE')
      const { roomCode: code, id } = response.data
      router.push({
        pathname: '/(game)/dj',
        params: { gameId: id, roomCode: code }
      })
    } catch (e: any) {
      setError(e.response?.data?.error || 'Error al crear sala')
    } finally {
      setLoading(false)
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>🎵 SongTap</Text>
        {user && (
          <TouchableOpacity onPress={logout}>
            <Text style={styles.logout}>Salir</Text>
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Unirse a una partida</Text>
        <Text style={styles.label}>Código de sala</Text>
        <TextInput
          style={styles.input}
          placeholder="Ej: AB3K9M"
          placeholderTextColor="#4A4A5A"
          value={roomCode}
          onChangeText={t => setRoomCode(t.toUpperCase())}
          autoCapitalize="characters"
          maxLength={6}
        />
        <Text style={styles.label}>Tu nombre</Text>
        <TextInput
          style={styles.input}
          placeholder="¿Cómo te llamas?"
          placeholderTextColor="#4A4A5A"
          value={nickname}
          onChangeText={setNickname}
        />

        {error ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.primaryButton, loading && styles.buttonDisabled]}
          onPress={handleJoin}
          disabled={loading}
        >
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.primaryButtonText}>Unirse 🎮</Text>
          }
        </TouchableOpacity>
      </View>

      <View style={styles.divider}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>o</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Crear una partida</Text>
        <Text style={styles.sectionSubtitle}>
          {user ? `Hola ${user.username} 👋` : 'Necesitas iniciar sesión para ser DJ'}
        </Text>
        <TouchableOpacity
          style={[styles.secondaryButton, loading && styles.buttonDisabled]}
          onPress={handleCreate}
          disabled={loading}
        >
            {/* Spotify connection */}
            {user && (
            <View style={styles.spotifySection}>
                {spotifyConnected ? (
                <View style={styles.spotifyConnected}>
                    <Text style={styles.spotifyConnectedText}>✅ Spotify Premium conectado</Text>
                    <TouchableOpacity onPress={async () => {
                    await storage.deleteItem('spotify_token')
                    setSpotifyConnected(false)
                    }}>
                    <Text style={styles.spotifyDisconnect}>Desconectar</Text>
                    </TouchableOpacity>
                </View>
                ) : (
                <TouchableOpacity
                    style={styles.spotifyButton}
                    onPress={() => router.push('/(auth)/spotify')}
                >
                    <Text style={styles.spotifyButtonText}>
                    🎵 Conectar Spotify Premium (opcional)
                    </Text>
                </TouchableOpacity>
                )}
            </View>
            )}
          <Text style={styles.secondaryButtonText}>
            {user ? 'Crear sala como DJ 🎧' : 'Iniciar sesión para crear sala'}
          </Text>
        </TouchableOpacity>
      </View>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 40,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  logout: {
    color: '#8A8A9A',
    fontSize: 14,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 16,
  },
  sectionSubtitle: {
    fontSize: 14,
    color: '#8A8A9A',
    marginBottom: 16,
  },
  label: {
    color: '#8A8A9A',
    fontSize: 14,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#16161E',
    borderWidth: 1,
    borderColor: '#2A2A3A',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#FFFFFF',
    fontSize: 16,
    marginBottom: 12,
  },
  errorBox: {
    backgroundColor: '#FF444420',
    borderWidth: 1,
    borderColor: '#FF4444',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    color: '#FF4444',
    fontSize: 14,
  },
  primaryButton: {
    backgroundColor: '#6C47FF',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryButton: {
    backgroundColor: '#16161E',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2A2A3A',
  },
  secondaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#2A2A3A',
  },
  dividerText: {
    color: '#4A4A5A',
    paddingHorizontal: 12,
    fontSize: 14,
  },
  spotifySection: {
  marginBottom: 12,
},
spotifyConnected: {
  flexDirection: 'row',
  justifyContent: 'space-between',
  alignItems: 'center',
  backgroundColor: '#0A2A15',
  borderWidth: 1,
  borderColor: '#1DB954',
  borderRadius: 12,
  padding: 12,
},
spotifyConnectedText: {
  color: '#1DB954',
  fontSize: 13,
  fontWeight: 'bold',
},
spotifyDisconnect: {
  color: '#FF4444',
  fontSize: 12,
},
spotifyButton: {
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#1DB954',
  borderRadius: 12,
  paddingVertical: 12,
  alignItems: 'center',
},
spotifyButtonText: {
  color: '#1DB954',
  fontSize: 13,
  fontWeight: 'bold',
},
})