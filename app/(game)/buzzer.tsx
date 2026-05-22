import { useState, useEffect, useRef } from 'react'
import { gameAPI } from '../../services/api' 
import { router, useLocalSearchParams } from 'expo-router'
import { buzzerAPI } from '../../services/api'
import Ably from 'ably'
import { Audio } from 'expo-av'
import { connectToVoiceRoom, disconnectVoice } from '../../services/livekit'
import { voiceAPI } from '../../services/api'
import { View, Text, StyleSheet, TouchableOpacity, Animated, Vibration, TextInput } from 'react-native'
import { api } from '../../services/api'


export default function BuzzerScreen() {
  const { gameId, playerId, roomCode, nickname } = useLocalSearchParams()
  const [position, setPosition] = useState<number | null>(null)
  const [players, setPlayers] = useState<any[]>([])
  const [round, setRound] = useState(1)
  const [totalRounds, setTotalRounds] = useState(10)
  const [status, setStatus] = useState<'waiting' | 'playing' | 'finished'>('waiting')
  const [disabled, setDisabled] = useState(false)
  const [message, setMessage] = useState('Esperando que el DJ empiece...')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const scaleAnim = useRef(new Animated.Value(1)).current
  const ablyRef = useRef<any>(null)
  const soundRef = useRef<any>(null)
  const [countdown, setCountdown] = useState<number | null>(null)
  const [revealedTrack, setRevealedTrack] = useState<{title: string, artist: string} | null>(null)
  const [voiceConnected, setVoiceConnected] = useState(false)
  const [answer, setAnswer] = useState('')
  const [answerSubmitted, setAnswerSubmitted] = useState(false)
  const [isEnabled, setIsEnabled] = useState(false)
  const [roundFinished, setRoundFinished] = useState(false)
  const [roundWinner, setRoundWinner] = useState<string | null>(null)
  const [chatOpen, setChatOpen] = useState(false)
  const [micActive, setMicActive] = useState(false)
  const [muted, setMuted] = useState(false)

  useEffect(() => {
  loadPlayers()
  connectAbly()
  connectVoice()  
  return () => {
    ablyRef.current?.channels.get(`room:${roomCode}`)?.unsubscribe()
    ablyRef.current?.close()
    stopAudio()
    disconnectVoice()
  }
}, [])

 const enablePlayerMic = async () => {
  try {
    const { getRoom } = await import('../../services/livekit')
    const room = getRoom()
    if (room) {
      await room.localParticipant.setMicrophoneEnabled(true)
      setMicActive(true)
    }
  } catch (e) {
    console.error('Error activando mic:', e)
  }
}

const toggleMute = async () => {
  if (soundRef.current) {
    if (muted) {
      await soundRef.current.setVolumeAsync(1.0)
    } else {
      await soundRef.current.setVolumeAsync(0.0)
    }
    setMuted(!muted)
  }
}

const disablePlayerMic = async () => {
  try {
    const { getRoom } = await import('../../services/livekit')
    const room = getRoom()
    if (room) {
      await room.localParticipant.setMicrophoneEnabled(false)
      setMicActive(false)
    }
  } catch (e) {
    console.error(e)
  }
}

  const playAudio = async (url: string, startAt?: number) => {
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
            if (soundRef.current) await soundRef.current.playAsync()
            }, delay)
        } else {
            await sound.playAsync()
        }
        } else {
        await sound.playAsync()
        }
        } catch (e) {
            console.error('Error audio:', e)
        }
    }

const stopAudio = async () => {
  if (soundRef.current) {
    await soundRef.current.stopAsync()
    await soundRef.current.unloadAsync()
    soundRef.current = null
  }
}

const handleSubmitAnswer = async () => {
  if (!answer.trim() || answerSubmitted) return
  setAnswerSubmitted(true)

  // emitir respuesta via Ably para que el DJ la vea
  try {
    await api.post('/game/answer', {
      roomCode,
      playerId: parseInt(playerId as string),
      nickname,
      answer: answer.trim(),
      round,
    })
  } catch (e) {
    console.error(e)
  }
}

const connectVoice = async () => {
  try {
    const response = await voiceAPI.getToken(
      roomCode as string,
      parseInt(playerId as string),
      nickname as string,
      'player'
    )
    await connectToVoiceRoom(response.data.token, response.data.url)
    setVoiceConnected(true)
  } catch (e) {
    console.error('Error conectando voz:', e)
  }
}

const loadPlayers = async () => {
  try {
    const response = await gameAPI.get(roomCode as string)
    setPlayers(response.data.players || [])
  } catch (e) {
    console.error('Error cargando jugadores:', e)
  }
}

const startCountdown = (startAt: number) => {
    setDisabled(true)
    setPosition(null)

    const tick = () => {
        const remaining = Math.ceil((startAt - Date.now()) / 1000)
        if (remaining > 0) {
        setCountdown(remaining)
        setTimeout(tick, 200)
        } else {
        setCountdown(null)
        setDisabled(false)
        }
    }
    tick()
    }

  const handleBuzzer = async () => {
    if (disabled || position !== null) return

    // animación del botón
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.9, duration: 100, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start()

    Vibration.vibrate(100)
    setDisabled(true)

    try {
      const response = await buzzerAPI.press(
        parseInt(gameId as string),
        parseInt(playerId as string),
        round
      )
      setPosition(response.data.position)
      setMessage(response.data.message)
    } catch (e) {
      setDisabled(false)
    }
  }

   const connectAbly = async () => {
    const ABLY_KEY = '8pESLQ.VHCUGw:3K7gkurALxOhZSFeTJQdMmy9-S_SrSDUwHQEdTjw__c'
    const ably = new Ably.Realtime(ABLY_KEY)
    ablyRef.current = ably
    const channel = ably.channels.get(`room:${roomCode}`)

    channel.subscribe('PLAYER_JOINED', (msg: any) => {
      setPlayers(prev => {
        const exists = prev.find(p => p.id === msg.data.id)
        if (exists) return prev
        return [...prev, msg.data]
      })
    })

    channel.subscribe('PLAYER_ENABLED', (msg: any) => {
      const myId = parseInt(playerId as string)
      if (msg.data.playerId === myId) {
        setIsEnabled(true)
        setChatOpen(true)
        setMessage('¡Es tu turno! Habla o escribe tu respuesta')
        enablePlayerMic() // ← abrir mic automáticamente
      } else {
        setIsEnabled(false)
        setChatOpen(false)
        disablePlayerMic()
        setMessage(`🎤 ${msg.data.nickname} está respondiendo...`)
      }
    })

    channel.subscribe('CHAT_OPENED', (msg: any) => {
    if (msg.data.mode === 'all') {
      setChatOpen(true)
      setIsEnabled(true)
      setAnswer('')
      setAnswerSubmitted(false)
      enablePlayerMic() // ← todos pueden hablar
      setMessage('🎵 ¡Todos pueden responder!')
    }
  })

  channel.subscribe('ROUND_RESULT', (msg: any) => {
    setRoundFinished(true)
    setIsEnabled(false)
    setChatOpen(false)
    setAnswerSubmitted(false)
    disablePlayerMic()
    if (msg.data.winnerId === parseInt(playerId as string)) {
      setMessage('🏆 ¡Respondiste correcto!')
    } else if (msg.data.winnerId) {
      setMessage(`✅ ${msg.data.winnerNickname} acertó la canción`)
    } else {
      setMessage('❌ Nadie acertó esta ronda')
    }
  })

    channel.subscribe('BUZZER_PRESSED', (msg: any) => {
        stopAudio()  
        if (msg.data.playerId === parseInt(playerId as string)) {
            setPosition(msg.data.position)
            setMessage(msg.data.position === 1 ? '¡PRIMERO! 🎉' : `#${msg.data.position}`)
        }
    })

    channel.subscribe('POINTS_ASSIGNED', (msg: any) => {
    setPlayers(prev => prev.map((p: any) =>
        p.id === msg.data.playerId
        ? { ...p, score: msg.data.totalScore }
        : p
    ))
    })

    channel.subscribe('AUDIO_CONTROL', (msg: any) => {
        if (msg.data.action === 'pause') {
            soundRef.current?.pauseAsync()
        } else if (msg.data.action === 'resume') {
            soundRef.current?.playAsync()
        } else if (msg.data.action === 'stop') {
            stopAudio()
        }
    })

    channel.subscribe('ROOM_CLOSED', () => {
        setMessage('El DJ cerró la sala')
        setTimeout(() => {
            router.replace('/(game)/lobby')
        }, 2000)
    })

    

    channel.subscribe('ROUND_ADVANCED', (msg: any) => {
      setRound(msg.data.currentRound)
      setStatus(msg.data.status)
      setPosition(null)
      setDisabled(false)
      setIsEnabled(false)
      setRoundFinished(false)
      setRoundWinner(null)
      setAnswer('')
      setAnswerSubmitted(false)  
      setChatOpen(false)
      setMicActive(false)   
      disablePlayerMic()
      setMessage('¡Nueva ronda! Escucha la canción...')
      if (msg.data.status === 'finished') {
        setMessage('¡Juego terminado!')
      }
    })

    channel.subscribe('TRACK_SELECTED', (msg: any) => {
        setMessage('🎵 Escucha la canción...')
        setPosition(null)
        if (msg.data.previewUrl && msg.data.startAt) {
            // Deezer — reproducir preview
            setPreviewUrl(msg.data.previewUrl)
            playAudio(msg.data.previewUrl, msg.data.startAt)
            startCountdown(msg.data.startAt)
        } else if (msg.data.startAt) {
            // Spotify presencial — solo countdown sin audio
            startCountdown(msg.data.startAt)
        }
    })

    channel.subscribe('TRACK_REVEALED', (msg: any) => {
      setMessage(`🎵 Era: "${msg.data.title}" - ${msg.data.artist}`)
      setRevealedTrack({ title: msg.data.title, artist: msg.data.artist })
      setDisabled(true)

      // reproducir sin countdown
      if (msg.data.previewUrl) {
        playAudio(msg.data.previewUrl, undefined) // ← undefined para reproducir inmediato
      }

      // abrir chat para todos
      setChatOpen(true)
      setIsEnabled(true)
      setAnswer('')
      setAnswerSubmitted(false)
      enablePlayerMic()
    })

    channel.subscribe('GAME_FINISHED', () => {
      setMessage('🏆 ¡Juego terminado!')
      setStatus('finished')
    })
  }

  const positionColors: Record<number, string> = {
    1: '#FFD700',
    2: '#C0C0C0',
    3: '#CD7F32',
  }

  return (
  <View style={styles.container}>
    <View style={styles.header}>
      <View>
        <Text style={styles.roundText}>Ronda {round}/{totalRounds}</Text>
        <Text style={styles.nicknameText}>👤 {nickname}</Text>
      </View>
      <TouchableOpacity onPress={() => router.back()}>
        <Text style={styles.leave}>Salir</Text>
      </TouchableOpacity>
    </View>

    <View style={styles.codeBox}>
      <Text style={styles.codeLabel}>Código de sala</Text>
      <Text style={styles.code}>{roomCode}</Text>
    </View>

    {/* Botón silenciar — modo presencial */}
    <TouchableOpacity
      style={[styles.muteButton, muted && styles.muteButtonActive]}
      onPress={toggleMute}
    >
      <Text style={styles.muteButtonText}>
        {muted ? '🔇 Audio silenciado' : '🔊 Silenciar audio'}
      </Text>
    </TouchableOpacity>

    {voiceConnected && (
    <View style={styles.voiceIndicator}>
        <Text style={styles.voiceIndicatorText}>🎙️ Canal de voz activo</Text>
    </View>
    )}

    {/* Canción revelada */}
    {revealedTrack && (
      <View style={styles.revealedBox}>
        <Text style={styles.revealedLabel}>🎵 La canción era</Text>
        <Text style={styles.revealedTitle}>{revealedTrack.title}</Text>
        <Text style={styles.revealedArtist}>{revealedTrack.artist}</Text>
      </View>
    )}

    {!revealedTrack && (
      <Text style={styles.message}>{message}</Text>
    )}

    {/* Buzzer */}
    {/* Buzzer */}
  <View style={styles.buzzerContainer}>
  {position !== null ? (
    <View style={styles.positionContainer}>
      <View style={[styles.positionBadge, { borderColor: positionColors[position] || '#6C47FF' }]}>
        <Text style={[styles.positionNumber, { color: positionColors[position] || '#6C47FF' }]}>
          #{position}
        </Text>
        <Text style={styles.positionLabel}>
          {position === 1 ? '¡PRIMERO!' : position === 2 ? 'SEGUNDO' : position === 3 ? 'TERCERO' : `LUGAR ${position}`}
        </Text>
      </View>

      {chatOpen && !roundFinished ? (
        <View style={styles.answerContainer}>
          <View style={styles.micIndicator}>
            <Text style={styles.micIndicatorText}>
              {micActive ? '🎙️ Micrófono activo — habla o escribe' : '🎤 Escribe tu respuesta'}
            </Text>
          </View>

          {!answerSubmitted ? (
            <>
              <TextInput
                style={styles.answerInput}
                placeholder="Nombre de la canción o artista..."
                placeholderTextColor="#4A4A5A"
                value={answer}
                onChangeText={setAnswer}
                autoFocus
                onSubmitEditing={handleSubmitAnswer}
              />
              <TouchableOpacity
                style={[styles.answerButton, !answer.trim() && styles.buttonDisabled]}
                onPress={handleSubmitAnswer}
                disabled={!answer.trim()}
              >
                <Text style={styles.answerButtonText}>Enviar respuesta ✓</Text>
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.answerSent}>
              <Text style={styles.answerSentText}>✅ "{answer}"</Text>
              <Text style={styles.answerSentHint}>Esperando al DJ...</Text>
            </View>
          )}
        </View>
      ) : !roundFinished ? (
        <View style={styles.waitingBox}>
          <Text style={styles.waitingText}>⏳ Esperando tu turno...</Text>
        </View>
      ) : null}
    </View>

  ) : countdown !== null ? (
    <View style={styles.countdownButton}>
      <Text style={styles.countdownNumber}>{countdown}</Text>
      <Text style={styles.countdownLabel}>La música empieza en...</Text>
    </View>
  ) : (
    <Animated.View style={{ transform: [{ scale: scaleAnim }] }}>
      <TouchableOpacity
        style={[styles.buzzerButton, disabled && styles.buzzerDisabled]}
        onPress={handleBuzzer}
        disabled={disabled}
        activeOpacity={0.8}
      >
        <Text style={styles.buzzerText}>STOP</Text>
        <Text style={styles.buzzerEmoji}>✋</Text>
      </TouchableOpacity>
    </Animated.View>
  )}
</View>
    {/* Lista de jugadores */}
    <View style={styles.playersList}>
      <Text style={styles.playersTitle}>Ranking</Text>
      {players
        .sort((a, b) => b.score - a.score)
        .map((player, index) => (
          <View key={player.id} style={styles.playerRow}>
            <Text style={styles.playerRank}>
              {index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `#${index + 1}`}
            </Text>
            <Text style={[
              styles.playerName,
              player.nickname === nickname && styles.playerNameSelf
            ]}>
              {player.nickname}
              {player.nickname === nickname ? ' (tú)' : ''}
            </Text>
            <Text style={styles.playerScore}>{player.score} pts</Text>
          </View>
        ))
      }
      {players.length === 0 && (
        <Text style={styles.noPlayers}>Sin jugadores aún</Text>
      )}
    </View>

    {status === 'finished' && (
      <TouchableOpacity
        style={styles.finishButton}
        onPress={() => router.replace('/(game)/lobby')}
      >
        <Text style={styles.finishButtonText}>Ver resultados finales</Text>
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
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  roundText: {
    fontSize: 16,
    color: '#8A8A9A',
  },
  nicknameText: {
    fontSize: 14,
    color: '#6C47FF',
    marginTop: 4,
  },
  leave: {
    color: '#8A8A9A',
    fontSize: 14,
  },
  codeBox: {
    backgroundColor: '#16161E',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    marginBottom: 32,
    borderWidth: 1,
    borderColor: '#2A2A3A',
  },
  codeLabel: {
    fontSize: 12,
    color: '#8A8A9A',
    marginBottom: 4,
  },
  code: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#6C47FF',
    letterSpacing: 8,
  },
  message: {
    fontSize: 18,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 48,
    lineHeight: 26,
  },
  buzzerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buzzerButton: {
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: '#FF3355',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#FF3355',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 30,
    elevation: 20,
  },
  buzzerDisabled: {
    backgroundColor: '#3A1520',
    shadowOpacity: 0,
  },
  buzzerText: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  buzzerEmoji: {
    fontSize: 32,
    marginTop: 8,
  },
  positionBadge: {
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 4,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#16161E',
  },
  positionNumber: {
    fontSize: 64,
    fontWeight: 'bold',
  },
  positionLabel: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  finishButton: {
    backgroundColor: '#6C47FF',
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
    marginBottom: 32,
  },
  finishButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: 'bold',
  },
  countdownButton: {
  width: 220,
  height: 220,
  borderRadius: 110,
  backgroundColor: '#16161E',
  borderWidth: 4,
  borderColor: '#6C47FF',
  justifyContent: 'center',
  alignItems: 'center',
},
countdownNumber: {
  fontSize: 96,
  fontWeight: 'bold',
  color: '#6C47FF',
},
countdownLabel: {
  fontSize: 13,
  color: '#8A8A9A',
  textAlign: 'center',
  marginTop: 4,
},
revealedBox: {
  backgroundColor: '#1A1040',
  borderRadius: 12,
  padding: 16,
  alignItems: 'center',
  marginBottom: 16,
  borderWidth: 1,
  borderColor: '#6C47FF',
},
revealedLabel: {
  fontSize: 12,
  color: '#8A8A9A',
  marginBottom: 4,
},
revealedTitle: {
  fontSize: 20,
  fontWeight: 'bold',
  color: '#FFFFFF',
  textAlign: 'center',
},
revealedArtist: {
  fontSize: 14,
  color: '#6C47FF',
  marginTop: 4,
},
playersList: {
  backgroundColor: '#16161E',
  borderRadius: 12,
  padding: 12,
  marginTop: 16,
  borderWidth: 1,
  borderColor: '#2A2A3A',
  maxHeight: 180,
},
playersTitle: {
  fontSize: 12,
  fontWeight: 'bold',
  color: '#8A8A9A',
  marginBottom: 8,
  letterSpacing: 1,
},
playerRow: {
  flexDirection: 'row',
  alignItems: 'center',
  paddingVertical: 6,
  borderBottomWidth: 1,
  borderBottomColor: '#2A2A3A',
},
playerRank: {
  fontSize: 14,
  width: 28,
},
playerName: {
  flex: 1,
  fontSize: 13,
  color: '#FFFFFF',
},
playerNameSelf: {
  color: '#6C47FF',
  fontWeight: 'bold',
},
playerScore: {
  fontSize: 13,
  fontWeight: 'bold',
  color: '#FFFFFF',
},
noPlayers: {
  fontSize: 12,
  color: '#4A4A5A',
  fontStyle: 'italic',
},
voiceIndicator: {
  backgroundColor: '#001A0A',
  borderWidth: 1,
  borderColor: '#44FF88',
  borderRadius: 8,
  padding: 8,
  alignItems: 'center',
  marginBottom: 16,
},
voiceIndicatorText: {
  color: '#44FF88',
  fontSize: 12,
},
positionContainer: {
  alignItems: 'center',
  width: '100%',
  gap: 20,
},
answerContainer: {
  width: '100%',
  gap: 10,
},
answerLabel: {
  color: '#FFFFFF',
  fontSize: 16,
  fontWeight: 'bold',
  textAlign: 'center',
},
answerInput: {
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#6C47FF',
  borderRadius: 12,
  paddingHorizontal: 16,
  paddingVertical: 14,
  color: '#FFFFFF',
  fontSize: 16,
  textAlign: 'center',
},
answerButton: {
  backgroundColor: '#6C47FF',
  paddingVertical: 14,
  borderRadius: 12,
  alignItems: 'center',
},
answerButtonText: {
  color: '#FFFFFF',
  fontSize: 15,
  fontWeight: 'bold',
},
answerSent: {
  backgroundColor: '#001A0A',
  borderWidth: 1,
  borderColor: '#44FF88',
  borderRadius: 12,
  padding: 16,
  alignItems: 'center',
  width: '100%',
  gap: 6,
},
answerSentText: {
  color: '#44FF88',
  fontSize: 14,
  fontWeight: 'bold',
  textAlign: 'center',
},
answerSentHint: {
  color: '#8A8A9A',
  fontSize: 12,
},
buttonDisabled: {
  opacity: 0.5,
},
waitingBox: {
  backgroundColor: '#16161E',
  borderRadius: 12,
  padding: 14,
  alignItems: 'center',
  width: '100%',
  borderWidth: 1,
  borderColor: '#2A2A3A',
},
waitingText: {
  color: '#8A8A9A',
  fontSize: 14,
},
micIndicator: {
  backgroundColor: '#001A3A',
  borderWidth: 1,
  borderColor: '#6C47FF',
  borderRadius: 8,
  padding: 8,
  alignItems: 'center',
},
micIndicatorText: {
  color: '#6C47FF',
  fontSize: 12,
  fontWeight: 'bold',
},
muteButton: {
  backgroundColor: '#16161E',
  borderWidth: 1,
  borderColor: '#2A2A3A',
  borderRadius: 8,
  paddingVertical: 8,
  paddingHorizontal: 16,
  alignItems: 'center',
  marginBottom: 12,
},
muteButtonActive: {
  borderColor: '#FF3355',
  backgroundColor: '#1A000A',
},
muteButtonText: {
  color: '#8A8A9A',
  fontSize: 12,
},
})