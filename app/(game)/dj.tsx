import { useState, useEffect, useRef } from 'react'
import { storage } from '../../services/storage'
import { Audio } from 'expo-av'
import {
  View, Text, StyleSheet, TouchableOpacity,
  TextInput, ScrollView, ActivityIndicator
} from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { buzzerAPI, mediaAPI } from '../../services/api'
import Ably from 'ably'
import { api } from '../../services/api'
import {
  initSpotifyPlayer, playSpotifyTrack, pauseSpotify,
  resumeSpotify, seekSpotify, getSpotifyState, isSpotifyConnected
} from '../../services/spotify'

import {
  connectToVoiceRoom,
  enableMicrophone,
  disableMicrophone,
  disconnectVoice,
} from '../../services/livekit'
import { voiceAPI } from '../../services/api'

const ABLY_KEY = '8pESLQ.VHCUGw:3K7gkurALxOhZSFeTJQdMmy9-S_SrSDUwHQEdTjw__c'

interface Track {
  id: string
  title: string
  artist: string
  year?: string
  previewUrl?: string
  albumArt?: string
  spotifyId?: string 
  durationMs?: number 
  duration?: number
}

interface Player {
  id: number
  nickname: string
  score: number
  buzzerPosition?: number
}

export default function DJScreen() {
  const { gameId, roomCode } = useLocalSearchParams()
  const [search, setSearch] = useState('')
  const [tracks, setTracks] = useState<Track[]>([])
  const [searching, setSearching] = useState(false)
  const [players, setPlayers] = useState<Player[]>([])
  const [buzzerOrder, setBuzzerOrder] = useState<any[]>([])
  const [round, setRound] = useState(1)
  const [totalRounds] = useState(10)
  const [selectedTrack, setSelectedTrack] = useState<Track | null>(null)
  const [revealed, setRevealed] = useState(false)
  const ablyRef = useRef<any>(null)
  const soundRef = useRef<any>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [audioPaused, setAudioPaused] = useState(false)
  const [spotifyConnected, setSpotifyConnected] = useState(false)
  const [spotifyTrackId, setSpotifyTrackId] = useState<string | null>(null)
  const [trackDuration, setTrackDuration] = useState(30000) // default 30s
  const [currentPosition, setCurrentPosition] = useState(0)
  const spotifyConnectedRef = useRef(false)
  const spotifyTrackIdRef = useRef<string | null>(null)
  const [djCountdown, setDjCountdown] = useState<number | null>(null)
  const [pointsAssigned, setPointsAssigned] = useState<Set<number>>(new Set())
  const [assigningPoints, setAssigningPoints] = useState<Set<number>>(new Set())
  const [voiceConnected, setVoiceConnected] = useState(false)
  const [micEnabled, setMicEnabled] = useState(false)
  const [voiceLoading, setVoiceLoading] = useState(false)
  const [playerAnswers, setPlayerAnswers] = useState<{playerId: number, nickname: string, answer: string}[]>([])
  const [enabledPlayer, setEnabledPlayer] = useState<number | null>(null)
  const [roundFinished, setRoundFinished] = useState(false)
    useEffect(() => {
    spotifyConnectedRef.current = spotifyConnected
    }, [spotifyConnected])

    useEffect(() => {
    spotifyTrackIdRef.current = spotifyTrackId
    }, [spotifyTrackId])    
useEffect(() => {
  // inicializar Spotify
  const init = async () => {
    const token = await storage.getItem('spotify_token')
    if (token) {
      const connected = await initSpotifyPlayer()
      setSpotifyConnected(connected)
      spotifyConnectedRef.current = connected
    }
  }
  init()

  // Ably
  const ably = new Ably.Realtime(ABLY_KEY)
  ablyRef.current = ably
  const channel = ably.channels.get(`room:${roomCode}`)

  channel.subscribe('PLAYER_ANSWER', (msg: any) => {
    setPlayerAnswers(prev => {
      const exists = prev.find(a => a.playerId === msg.data.playerId)
      if (exists) return prev
      return [...prev, msg.data]
    })
  })
  channel.subscribe('PLAYER_JOINED', (msg: any) => {
    setPlayers(prev => {
      const exists = prev.find((p: any) => p.id === msg.data.id)
      if (exists) return prev
      return [...prev, { ...msg.data, score: 0 }]
    })
  })

  channel.subscribe('BUZZER_PRESSED', (msg: any) => {
    console.log('BUZZER_PRESSED - spotify:', spotifyConnectedRef.current, 'trackId:', spotifyTrackIdRef.current)
    if (spotifyConnectedRef.current && spotifyTrackIdRef.current) {
      pauseSpotify()
      setIsPlaying(false)
      setAudioPaused(true)
    } else if (soundRef.current) {
      soundRef.current.stopAsync().then(() => {
        soundRef.current.unloadAsync()
        soundRef.current = null
      })
    }
    setBuzzerOrder(prev => {
      const exists = prev.find((p: any) => p.playerId === msg.data.playerId)
      if (exists) return prev
      return [...prev, msg.data].sort((a: any, b: any) => a.position - b.position)
    })
  })

  return () => {
    channel.unsubscribe()
    ably.close()
    if (soundRef.current) {
      soundRef.current.stopAsync()
      soundRef.current.unloadAsync()
    }
  }
}, [])

    const handleLeave = async () => {
  try {
    // notificar a todos los jugadores que la sala cerró
    await api.post('/game/close', { roomCode })
  } catch (e) {
    console.error(e)
  } finally {
    // limpiar audio
    if (soundRef.current) {
      await soundRef.current.stopAsync()
      await soundRef.current.unloadAsync()
    }
    if (spotifyConnectedRef.current) {
      await pauseSpotify()
    }
    router.replace('/(game)/lobby')
  }
}
 
const handleEnablePlayer = async (playerId: number, nickname: string) => {
  setEnabledPlayer(playerId)
  try {
    await api.post('/game/enable-player', { roomCode, playerId, nickname })
  } catch (e) {
    console.error(e)
  }
}

const handleCorrect = async (playerId: number, nickname: string) => {
  try {
    // dar +1 al ganador
    await handleAssignPoints(playerId, 1)
    // notificar resultado
    await api.post('/game/round-result', { roomCode, winnerId: playerId, winnerNickname: nickname })
    setRoundFinished(true)
    setEnabledPlayer(null)
  } catch (e) {
    console.error(e)
  }
}

const handleIncorrect = async (playerId: number) => {
  try {
    // dar -1
    await handleAssignPoints(playerId, -1)
    setEnabledPlayer(null)
    // habilitar al siguiente jugador automáticamente
    const currentIndex = buzzerOrder.findIndex(b => b.playerId === playerId)
    const next = buzzerOrder[currentIndex + 1]
    if (next) {
      await handleEnablePlayer(next.playerId, next.nickname)
    }
  } catch (e) {
    console.error(e)
  }
}

const handleNoWinner = async () => {
  try {
    await api.post('/game/round-result', { roomCode, winnerId: null, winnerNickname: null })
    setRoundFinished(true)
    setEnabledPlayer(null)
  } catch (e) {
    console.error(e)
  }
}

const handleSearch = async () => {
  if (!search.trim()) return
  setSearching(true)
  try {
    if (spotifyConnected) {
      // buscar directo en Spotify para tener el ID correcto
      const response = await mediaAPI.searchSpotify(search)
      setTracks(response.data.tracks.map((t: any) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        year: t.year,
        albumArt: t.albumArt,
        spotifyId: t.id, // ← el ID de Spotify ES el ID del track
        durationMs: t.durationMs,
        previewUrl: t.previewUrl,
      })))
    } else {
      // sin Spotify — buscar en Deezer
      const response = await mediaAPI.searchDeezer(search)
      setTracks(response.data.tracks)
    }
  } catch (e) {
    console.error(e)
  } finally {
    setSearching(false)
  }
}

const handleSelectTrack = async (track: Track) => {
  // limpiar audio anterior
  if (soundRef.current) {
    await soundRef.current.stopAsync()
    await soundRef.current.unloadAsync()
    soundRef.current = null
  }
  setIsPlaying(false)
  setAudioPaused(false)

  setSelectedTrack(track)
  setBuzzerOrder([])
  setRevealed(false)
  setTracks([])
  setSearch('')

  if (spotifyConnected && track.spotifyId) {
    setSpotifyTrackId(track.spotifyId)
    setTrackDuration(track.durationMs || 210000)
    setCurrentPosition(0)

    // notificar jugadores y obtener startAt
    const response = await api.post('/game/track', {
      gameId: parseInt(gameId as string),
      roomCode,
      previewUrl: null,
      hintSeconds: 10,
    })

    const startAt = response.data.startAt
    const delay = startAt - Date.now()
    startDjCountdown(startAt)
    // DJ también espera los 3 segundos
    if (delay > 0) {
      setTimeout(async () => {
        await playSpotifyTrack(track.spotifyId!, 0)
        setIsPlaying(true)
        setAudioPaused(false)
      }, delay)
    } else {
      await playSpotifyTrack(track.spotifyId!, 0)
      setIsPlaying(true)
    }

  } else {
    try {
      const response = await api.post('/game/track', {
        gameId: parseInt(gameId as string),
        roomCode,
        previewUrl: track.previewUrl,
        hintSeconds: 10,
      })
      if (track.previewUrl && response.data.startAt) {
        await playPreview(track.previewUrl, response.data.startAt)
      }
    } catch (e) {
      console.error('Error emitiendo track:', e)
    }
  }
}

const handleConnectVoice = async () => {
  if (!roomCode) return
  setVoiceLoading(true)
  try {
    const response = await voiceAPI.getToken(
      roomCode as string,
      parseInt(gameId as string), 
      'DJ',
      'dj'
    )
    await connectToVoiceRoom(response.data.token, response.data.url)
    await enableMicrophone()
    setVoiceConnected(true)
    setMicEnabled(true)
  } catch (e) {
    console.error('Error conectando voz:', e)
  } finally {
    setVoiceLoading(false)
  }
}

const handleToggleMic = async () => {
  if (micEnabled) {
    await disableMicrophone()
    setMicEnabled(false)
  } else {
    await enableMicrophone()
    setMicEnabled(true)
  }
}

const handleDisconnectVoice = async () => {
  await disconnectVoice()
  setVoiceConnected(false)
  setMicEnabled(false)
}

    const playPreview = async (url: string, startAt?: number) => {
        try {
            if (soundRef.current) {
            await soundRef.current.unloadAsync()
            soundRef.current = null
            }
            const { sound } = await Audio.Sound.createAsync(
            { uri: url },
            { shouldPlay: false, volume: 1.0 }
            )
            soundRef.current = sound

            if (startAt) {
            const delay = startAt - Date.now()
            if (delay > 0) {
                setTimeout(async () => {
                if (soundRef.current) {
                    await soundRef.current.playAsync()
                    setIsPlaying(true)
                    setAudioPaused(false)
                }
                }, delay)
            } else {
                await sound.playAsync()
                setIsPlaying(true)
                setAudioPaused(false)
            }
            } else {
            await sound.playAsync()
            setIsPlaying(true)
            setAudioPaused(false)
            }
        } catch (e) {
            console.error('Error reproduciendo audio:', e)
        }
    }

    const stopPreview = async () => {
    if (soundRef.current) {
        await soundRef.current.stopAsync()
        await soundRef.current.unloadAsync()
        soundRef.current = null
    }
    }

   const handlePause = async () => {
  if (spotifyConnected && spotifyTrackId) {
    await pauseSpotify()
  } else if (soundRef.current) {
    await soundRef.current.pauseAsync()
  }
  setIsPlaying(false)
  setAudioPaused(true)
  await api.post('/game/audio-control', { roomCode, action: 'pause' })
}


const handleResume = async () => {
  if (spotifyConnected && spotifyTrackId) {
    await resumeSpotify()
  } else if (soundRef.current) {
    await soundRef.current.playAsync()
  }
  setIsPlaying(true)
  setAudioPaused(false)
  await api.post('/game/audio-control', { roomCode, action: 'resume' })
}

const handleStop = async () => {
  if (spotifyConnected && spotifyTrackId) {
    await pauseSpotify()
  } else if (soundRef.current) {
    await soundRef.current.stopAsync()
    await soundRef.current.unloadAsync()
    soundRef.current = null
  }
  setIsPlaying(false)
  setAudioPaused(false)
  await api.post('/game/audio-control', { roomCode, action: 'stop' })
}

const handleSeek = async (positionMs: number) => {
  if (spotifyConnected && spotifyTrackId) {
    await seekSpotify(positionMs)
    setCurrentPosition(positionMs)
  }
}

const handleReplay = async () => {
  if (!selectedTrack) return

  if (spotifyConnected && spotifyTrackId) {
    setIsPlaying(false)
    setAudioPaused(false)

    // obtener nuevo startAt del back
    const response = await api.post('/game/track', {
      gameId: parseInt(gameId as string),
      roomCode,
      previewUrl: null,
      hintSeconds: 10,
    })

    const startAt = response.data.startAt
    const delay = startAt - Date.now()

    startDjCountdown(startAt)
    setBuzzerOrder([])

    if (delay > 0) {
      setTimeout(async () => {
        await playSpotifyTrack(spotifyTrackId, 0)
        setIsPlaying(true)
        setAudioPaused(false)
      }, delay)
    } else {
      await playSpotifyTrack(spotifyTrackId, 0)
      setIsPlaying(true)
    }

  } else if (selectedTrack.previewUrl) {
    const response = await api.post('/game/track', {
      gameId: parseInt(gameId as string),
      roomCode,
      previewUrl: selectedTrack.previewUrl,
      hintSeconds: 10,
    })
    if (response.data.startAt) {
      await playPreview(selectedTrack.previewUrl, response.data.startAt)
      setBuzzerOrder([])
    }
  }
}

  const handleReveal = async () => {
        setRevealed(true)
        if (selectedTrack) {
            try {
            await api.post('/game/reveal', {
                roomCode,
                title: selectedTrack.title,
                artist: selectedTrack.artist,
                albumArt: selectedTrack.albumArt || '',
                year: selectedTrack.year || '',
            })
            } catch (e) {
            console.error('Error revelando canción:', e)
            }
        }
    }
    const startDjCountdown = (startAt: number) => {
        const tick = () => {
            const remaining = Math.ceil((startAt - Date.now()) / 1000)
            if (remaining > 0) {
            setDjCountdown(remaining)
            setTimeout(tick, 200)
            } else {
            setDjCountdown(null)
            }
        }
        tick()
    }

  const handleAssignPoints = async (playerId: number, points: number) => {
  if (!selectedTrack) return
  if (pointsAssigned.has(playerId)) return
  if (assigningPoints.has(playerId)) return // ← bloquear mientras procesa

  // bloquear inmediatamente antes del await
  setAssigningPoints(prev => new Set(prev).add(playerId))

  try {
    await buzzerAPI.assignPoints(
      parseInt(gameId as string),
      playerId,
      round,
      points,
      'title',
      selectedTrack.title,
      selectedTrack.artist
    )
    setPlayers(prev => prev.map(p =>
      p.id === playerId ? { ...p, score: p.score + points } : p
    ))
    setPointsAssigned(prev => new Set(prev).add(playerId))
  } catch (e) {
    console.error(e)
    // si falla, desbloquear
    setAssigningPoints(prev => {
      const next = new Set(prev)
      next.delete(playerId)
      return next
    })
  }
}

  const handleNextRound = async () => {
  try {
    const response = await buzzerAPI.advance(parseInt(gameId as string))
    setRound(response.data.currentRound)
    setSelectedTrack(null)
    setBuzzerOrder([])
    setPlayerAnswers([])
    setRevealed(false)
    setEnabledPlayer(null)
    setRoundFinished(false)   
    setPointsAssigned(new Set()) 
    setAssigningPoints(new Set())
    if (response.data.status === 'finished') {
      router.replace('/(game)/lobby')
    }
  } catch (e) {
    console.error(e)
  }
}

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        {djCountdown !== null && (
    <View style={styles.djCountdownBox}>
        <Text style={styles.djCountdownText}>{djCountdown}</Text>
        <Text style={styles.djCountdownLabel}>La música empieza en...</Text>
    </View>
    )}
        <View>
          <Text style={styles.title}>🎧 Panel DJ</Text>
          <Text style={styles.subtitle}>Ronda {round}/{totalRounds}</Text>
        </View>
        <View style={styles.codeBox}>
          <Text style={styles.codeLabel}>Código</Text>
          <Text style={styles.code}>{roomCode}</Text>
        </View>
            <TouchableOpacity style={styles.leaveButton} onPress={handleLeave}>
        <Text style={styles.leaveText}>✕ Cerrar sala</Text>
        </TouchableOpacity>
      </View>

      {/* Jugadores */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          Jugadores ({players.length})
        </Text>
        {players.length === 0 ? (
          <Text style={styles.empty}>Esperando jugadores...</Text>
        ) : (
          players
            .sort((a, b) => b.score - a.score)
            .map((player, index) => (
              <View key={player.id} style={styles.playerRow}>
                <Text style={styles.playerRank}>#{index + 1}</Text>
                <Text style={styles.playerName}>{player.nickname}</Text>
                <Text style={styles.playerScore}>{player.score} pts</Text>
              </View>
            ))
        )}
      </View>
      <View style={styles.section}>
  <Text style={styles.sectionTitle}>🎙️ Voz en tiempo real</Text>
  {!voiceConnected ? (
        <TouchableOpacity
        style={[styles.voiceButton, voiceLoading && styles.buttonDisabled]}
        onPress={handleConnectVoice}
        disabled={voiceLoading}
        >
        {voiceLoading
            ? <ActivityIndicator color="#fff" size="small" />
            : <Text style={styles.voiceButtonText}>🎙️ Activar canal de voz</Text>
        }
        </TouchableOpacity>
    ) : (
        <View style={styles.voiceControls}>
        <TouchableOpacity
            style={[styles.micButton, micEnabled ? styles.micOn : styles.micOff]}
            onPress={handleToggleMic}
        >
            <Text style={styles.micButtonText}>
            {micEnabled ? '🎙️ Mic ON' : '🔇 Mic OFF'}
            </Text>
        </TouchableOpacity>
        <TouchableOpacity
            style={styles.voiceDisconnect}
            onPress={handleDisconnectVoice}
        >
            <Text style={styles.voiceDisconnectText}>Desconectar</Text>
        </TouchableOpacity>
        </View>
    )}
    {voiceConnected && (
        <Text style={styles.voiceHint}>
        {micEnabled
            ? '✅ Los jugadores te escuchan — pon Spotify y todos oirán'
            : '🔇 Micrófono silenciado'}
        </Text>
    )}
    </View>

      {/* Buscador */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Buscar canción</Text>
        <View style={styles.searchRow}>
          <TextInput
            style={styles.searchInput}
            placeholder="Artista o título..."
            placeholderTextColor="#4A4A5A"
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={handleSearch}
          />
          <TouchableOpacity style={styles.searchButton} onPress={handleSearch}>
            {searching
              ? <ActivityIndicator color="#fff" size="small" />
              : <Text style={styles.searchButtonText}>🔍</Text>
            }
          </TouchableOpacity>
        </View>

        {tracks.map(track => (
          <TouchableOpacity
            key={track.id}
            style={styles.trackRow}
            onPress={() => handleSelectTrack(track)}
          >
            <View style={styles.trackInfo}>
              <Text style={styles.trackTitle}>{track.title}</Text>
              <Text style={styles.trackArtist}>{track.artist} {track.year ? `· ${track.year}` : ''}</Text>
            </View>
            <Text style={styles.selectText}>▶</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Canción seleccionada */}
      {selectedTrack && (
  <View style={styles.section}>
    <Text style={styles.sectionTitle}>Reproduciendo</Text>
    <View style={styles.nowPlaying}>
      <Text style={styles.nowTitle}>{revealed ? selectedTrack.title : '???'}</Text>
      <Text style={styles.nowArtist}>{revealed ? selectedTrack.artist : '???'}</Text>
    </View>

    {/* Controlador de audio */} 
<View style={styles.audioController}>
  <View style={styles.modeIndicator}>
    <Text style={styles.modeText}>
      {spotifyConnected ? '🎵 Spotify Premium' : '🎧 Deezer 30s'}
    </Text>
    {!spotifyConnected && (
      <TouchableOpacity onPress={() => router.push('/(auth)/spotify')}>
        <Text style={styles.connectSpotify}>Conectar Spotify →</Text>
      </TouchableOpacity>
    )}
  </View>

  {/* Seek slider — solo con Spotify */}
  {spotifyConnected && spotifyTrackId && (
  <View style={styles.seekContainer}>
        <Text style={styles.seekTime}>
        {Math.floor(currentPosition / 60000)}:{String(Math.floor((currentPosition % 60000) / 1000)).padStart(2, '0')}
        </Text>
        <View style={{ flex: 1 }}>
        <input
            type="range"
            min={0}
            max={trackDuration}
            value={currentPosition}
            onChange={(e: any) => handleSeek(parseInt(e.target.value))}
            style={{
            width: '100%',
            accentColor: '#1DB954',
            cursor: 'pointer',
            height: '6px',
            background: `linear-gradient(to right, #1DB954 ${(currentPosition/trackDuration)*100}%, #2A2A3A ${(currentPosition/trackDuration)*100}%)`,
            borderRadius: '3px',
            outline: 'none',
            appearance: 'auto',
            WebkitAppearance: 'auto',
            } as any}
        />
        </View>
        <Text style={styles.seekTime}>
        {Math.floor(trackDuration / 60000)}:{String(Math.floor((trackDuration % 60000) / 1000)).padStart(2, '0')}
        </Text>
    </View>
    )}

  {/* Botones de control */}
  <View style={styles.audioButtons}>
    {isPlaying ? (
      <TouchableOpacity style={[styles.audioBtn, styles.audioBtnActive]} onPress={handlePause}>
        <Text style={styles.audioBtnIcon}>⏸</Text>
        <Text style={styles.audioBtnLabel}>Pausar</Text>
      </TouchableOpacity>
    ) : audioPaused ? (
      <TouchableOpacity style={[styles.audioBtn, styles.audioBtnGreen]} onPress={handleResume}>
        <Text style={styles.audioBtnIcon}>▶️</Text>
        <Text style={styles.audioBtnLabel}>Reanudar</Text>
      </TouchableOpacity>
    ) : null}

    <TouchableOpacity style={[styles.audioBtn, styles.audioBtnPurple]} onPress={handleReplay}>
      <Text style={styles.audioBtnIcon}>🔄</Text>
      <Text style={styles.audioBtnLabel}>Repetir</Text>
    </TouchableOpacity>

    <TouchableOpacity style={[styles.audioBtn, styles.audioBtnRed]} onPress={handleStop}>
      <Text style={styles.audioBtnIcon}>⏹</Text>
      <Text style={styles.audioBtnLabel}>Detener</Text>
    </TouchableOpacity>
  </View>
</View>

    {!revealed && (
      <TouchableOpacity style={styles.revealButton} onPress={handleReveal}>
        <Text style={styles.revealButtonText}>👁 Revelar canción</Text>
      </TouchableOpacity>
    )}
  </View>
)}

      {/* Orden del buzzer */}
     {buzzerOrder.length > 0 && (
  <View style={styles.section}>
    <Text style={styles.sectionTitle}>🎯 Orden del buzzer</Text>
    {buzzerOrder.map((b) => {
      const answer = playerAnswers.find(a => a.playerId === b.playerId)
      const isActive = enabledPlayer === b.playerId
      const alreadyAssigned = pointsAssigned.has(b.playerId)

      return (
        <View key={b.playerId} style={[
          styles.buzzerRow,
          isActive && styles.buzzerRowActive
        ]}>
          <Text style={styles.buzzerPosition}>#{b.position}</Text>
          <View style={{ flex: 1 }}>
            <Text style={styles.buzzerNickname}>{b.nickname}</Text>
            {answer && (
              <Text style={styles.buzzerAnswer}>💬 "{answer.answer}"</Text>
            )}
          </View>

          {!roundFinished && !alreadyAssigned && (
            <View style={styles.buzzerActions}>
              {!isActive ? (
                <TouchableOpacity
                  style={styles.enableBtn}
                  onPress={() => handleEnablePlayer(b.playerId, b.nickname)}
                >
                  <Text style={styles.enableBtnText}>🎤 Turno</Text>
                </TouchableOpacity>
              ) : (
                <View style={styles.judgeButtons}>
                  <TouchableOpacity
                    style={styles.correctBtn}
                    onPress={() => handleCorrect(b.playerId, b.nickname)}
                  >
                    <Text style={styles.judgeBtnText}>✓ +1</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.incorrectBtn}
                    onPress={() => handleIncorrect(b.playerId)}
                  >
                    <Text style={styles.judgeBtnText}>✗ -1</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {alreadyAssigned && (
            <Text style={styles.assignedText}>✅</Text>
          )}
        </View>
      )
    })}

    {/* Si nadie acertó */}
    {!roundFinished && buzzerOrder.length > 0 && (
      <TouchableOpacity style={styles.noWinnerBtn} onPress={handleNoWinner}>
        <Text style={styles.noWinnerBtnText}>❌ Nadie acertó</Text>
      </TouchableOpacity>
    )}

    {roundFinished && (
      <View style={styles.roundFinishedBox}>
        <Text style={styles.roundFinishedText}>✅ Ronda completada</Text>
      </View>
    )}
  </View>
)}
      {playerAnswers.length > 0 && (
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>💬 Respuestas</Text>
        {playerAnswers.map((a) => (
          <View key={a.playerId} style={styles.answerRow}>
            <Text style={styles.answerNickname}>{a.nickname}</Text>
            <Text style={styles.answerText}>"{a.answer}"</Text>
          </View>
        ))}
      </View>
    )}
      {/* Siguiente ronda */}
      <TouchableOpacity style={styles.nextButton} onPress={handleNextRound}>
        <Text style={styles.nextButtonText}>
          {round >= totalRounds ? '🏆 Terminar partida' : '➡ Siguiente ronda'}
        </Text>
      </TouchableOpacity>

      <View style={{ height: 40 }} />
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0F',
  },
  content: {
    paddingHorizontal: 24,
    paddingTop: 60,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 32,
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  subtitle: {
    fontSize: 14,
    color: '#8A8A9A',
    marginTop: 4,
  },
  codeBox: {
    backgroundColor: '#16161E',
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#2A2A3A',
  },
  codeLabel: {
    fontSize: 10,
    color: '#8A8A9A',
  },
  code: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#6C47FF',
    letterSpacing: 4,
  },
  section: {
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginBottom: 12,
  },
  empty: {
    color: '#4A4A5A',
    fontSize: 14,
    fontStyle: 'italic',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#16161E',
  },
  playerRank: {
    color: '#8A8A9A',
    fontSize: 14,
    width: 28,
  },
  playerName: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
  },
  playerScore: {
    color: '#6C47FF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#16161E',
    borderWidth: 1,
    borderColor: '#2A2A3A',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: '#FFFFFF',
    fontSize: 14,
  },
  searchButton: {
    backgroundColor: '#6C47FF',
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchButtonText: {
    fontSize: 18,
  },
  trackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#16161E',
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#2A2A3A',
  },
  trackInfo: {
    flex: 1,
  },
  trackTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: 'bold',
  },
  trackArtist: {
    color: '#8A8A9A',
    fontSize: 12,
    marginTop: 2,
  },
  selectText: {
    color: '#6C47FF',
    fontSize: 18,
  },
  nowPlaying: {
    backgroundColor: '#16161E',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#6C47FF',
    marginBottom: 12,
  },
  nowTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  nowArtist: {
    color: '#8A8A9A',
    fontSize: 14,
    marginTop: 4,
  },
  revealButton: {
    backgroundColor: '#16161E',
    borderWidth: 1,
    borderColor: '#44FF88',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  revealButtonText: {
    color: '#44FF88',
    fontSize: 14,
    fontWeight: 'bold',
  },
  buzzerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#16161E',
    gap: 8,
  },
  buzzerPosition: {
    color: '#FFD700',
    fontSize: 16,
    fontWeight: 'bold',
    width: 28,
  },
  buzzerNickname: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
  },
  pointsButtons: {
    flexDirection: 'row',
    gap: 4,
  },
  pointBtn: {
    backgroundColor: '#16161E',
    borderWidth: 1,
    borderColor: '#2A2A3A',
    borderRadius: 8,
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pointBtnHighlight: {
    backgroundColor: '#1A1040',
    borderColor: '#6C47FF',
  },
  pointBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  nextButton: {
    backgroundColor: '#6C47FF',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginTop: 8,
  },
  nextButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  audioControls: {
  flexDirection: 'row',
  gap: 8,
  marginBottom: 12,
},
stopButton: {
  flex: 1,
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#FF3355',
  borderRadius: 12,
  paddingVertical: 12,
  alignItems: 'center',
},
stopButtonText: {
  color: '#FF3355',
  fontSize: 14,
  fontWeight: 'bold',
},     
audioBtnText: {
  fontSize: 20,
},  
audioController: {
  backgroundColor: '#16161E',
  borderRadius: 12,
  padding: 14,
  borderWidth: 1,
  borderColor: '#2A2A3A',
  marginBottom: 12,
  gap: 12,
},
modeIndicator: {
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'space-between',
},
modeText: {
  color: '#8A8A9A',
  fontSize: 12,
  fontWeight: 'bold',
},
connectSpotify: {
  color: '#1DB954',
  fontSize: 12,
  fontWeight: 'bold',
},
seekContainer: {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
},
seekBarOuter: {
  flex: 1,
  height: 6,
  backgroundColor: '#2A2A3A',
  borderRadius: 3,
  overflow: 'hidden',
},
seekBarInner: {
  height: '100%',
  backgroundColor: '#1DB954',
  borderRadius: 3,
},
seekTime: {
  color: '#8A8A9A',
  fontSize: 11,
  minWidth: 36,
  textAlign: 'center',
},
audioButtons: {
  flexDirection: 'row',
  gap: 8,
},
audioBtn: {
  flex: 1,
  backgroundColor: '#0A0A0F',
  borderWidth: 1,
  borderColor: '#2A2A3A',
  borderRadius: 10,
  paddingVertical: 10,
  alignItems: 'center',
  gap: 4,
},
audioBtnActive: {
  borderColor: '#FFB444',
  backgroundColor: '#1A1200',
},
audioBtnGreen: {
  borderColor: '#44FF88',
  backgroundColor: '#001A0A',
},
audioBtnPurple: {
  borderColor: '#6C47FF',
  backgroundColor: '#0A0520',
},
audioBtnRed: {
  borderColor: '#FF3355',
  backgroundColor: '#1A000A',
},
audioBtnIcon: {
  fontSize: 20,
},
audioBtnLabel: {
  fontSize: 11,
  color: '#8A8A9A',
},
headerRight: {
  alignItems: 'flex-end',
  gap: 8,
},
leaveButton: {
  backgroundColor: '#1A000A',
  borderWidth: 1,
  borderColor: '#FF3355',
  borderRadius: 8,
  paddingVertical: 6,
  paddingHorizontal: 12,
},
leaveText: {
  color: '#FF3355',
  fontSize: 12,
  fontWeight: 'bold',
},
djCountdownBox: {
  backgroundColor: '#1A1040',
  borderWidth: 1,
  borderColor: '#6C47FF',
  borderRadius: 12,
  padding: 12,
  alignItems: 'center',
  marginBottom: 12,
},
djCountdownText: {
  fontSize: 48,
  fontWeight: 'bold',
  color: '#6C47FF',
},
djCountdownLabel: {
  fontSize: 12,
  color: '#8A8A9A',
},
pointBtnMinus: {
  backgroundColor: '#1A000A',
  borderColor: '#FF3355',
},
pointBtnPlus: {
  backgroundColor: '#001A0A',
  borderColor: '#44FF88',
},
assignedText: {
  color: '#44FF88',
  fontSize: 12,
},
voiceButton: {
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#6C47FF',
  borderRadius: 12,
  paddingVertical: 14,
  alignItems: 'center',
},
voiceButtonText: {
  color: '#6C47FF',
  fontSize: 14,
  fontWeight: 'bold',
},
voiceControls: {
  flexDirection: 'row',
  gap: 8,
},
micButton: {
  flex: 1,
  borderRadius: 12,
  paddingVertical: 14,
  alignItems: 'center',
  borderWidth: 1,
},
micOn: {
  backgroundColor: '#001A0A',
  borderColor: '#44FF88',
},
micOff: {
  backgroundColor: '#1A000A',
  borderColor: '#FF3355',
},
micButtonText: {
  color: '#FFFFFF',
  fontSize: 14,
  fontWeight: 'bold',
},
voiceDisconnect: {
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#2A2A3A',
  borderRadius: 12,
  paddingVertical: 14,
  paddingHorizontal: 16,
  alignItems: 'center',
  justifyContent: 'center',
},
voiceDisconnectText: {
  color: '#8A8A9A',
  fontSize: 13,
},
voiceHint: {
  color: '#8A8A9A',
  fontSize: 12,
  marginTop: 8,
  textAlign: 'center',
},
buttonDisabled: {
  opacity: 0.6,
},
answerRow: {
  flexDirection: 'row',
  alignItems: 'center',
  paddingVertical: 8,
  borderBottomWidth: 1,
  borderBottomColor: '#16161E',
  gap: 8,
},
answerNickname: {
  color: '#6C47FF',
  fontSize: 13,
  fontWeight: 'bold',
  minWidth: 80,
},
answerText: {
  flex: 1,
  color: '#FFFFFF',
  fontSize: 13,
},
buzzerRowActive: {
  backgroundColor: '#0A0520',
  borderColor: '#6C47FF',
  borderWidth: 1,
  borderRadius: 8,
  paddingHorizontal: 8,
},
buzzerAnswer: {
  color: '#8A8A9A',
  fontSize: 12,
  marginTop: 2,
  fontStyle: 'italic',
},
buzzerActions: {
  flexDirection: 'row',
  gap: 4,
},
enableBtn: {
  backgroundColor: '#0A0520',
  borderWidth: 1,
  borderColor: '#6C47FF',
  borderRadius: 8,
  paddingVertical: 6,
  paddingHorizontal: 10,
},
enableBtnText: {
  color: '#6C47FF',
  fontSize: 12,
  fontWeight: 'bold',
},
judgeButtons: {
  flexDirection: 'row',
  gap: 4,
},
correctBtn: {
  backgroundColor: '#001A0A',
  borderWidth: 1,
  borderColor: '#44FF88',
  borderRadius: 8,
  paddingVertical: 6,
  paddingHorizontal: 10,
},
incorrectBtn: {
  backgroundColor: '#1A000A',
  borderWidth: 1,
  borderColor: '#FF3355',
  borderRadius: 8,
  paddingVertical: 6,
  paddingHorizontal: 10,
},
judgeBtnText: {
  color: '#FFFFFF',
  fontSize: 12,
  fontWeight: 'bold',
},
noWinnerBtn: {
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#FF4444',
  borderRadius: 10,
  paddingVertical: 10,
  alignItems: 'center',
  marginTop: 8,
},
noWinnerBtnText: {
  color: '#FF4444',
  fontSize: 13,
  fontWeight: 'bold',
},
roundFinishedBox: {
  backgroundColor: '#001A0A',
  borderRadius: 10,
  padding: 10,
  alignItems: 'center',
  marginTop: 8,
},
roundFinishedText: {
  color: '#44FF88',
  fontSize: 13,
  fontWeight: 'bold',
},
})