import {
  Room,
  RoomEvent,
  RoomOptions,
  VideoPresets,
} from 'livekit-client'

let room: Room | null = null

export const connectToVoiceRoom = async (
  token: string,
  url: string,
): Promise<void> => {
  try {
    room = new Room({
      adaptiveStream: true,
      dynacast: true,
      videoCaptureDefaults: {
        resolution: VideoPresets.h540.resolution,
      },
    })

    room.on(RoomEvent.Connected, () => {
      console.log('✅ LiveKit conectado')
    })

    room.on(RoomEvent.Disconnected, () => {
      console.log('LiveKit desconectado')
      room = null
    })

    room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
      console.log('Track recibido de:', participant.identity)
      if (track.kind === 'audio') {
        // attach audio track al DOM para reproducir
        const audioElement = track.attach()
        audioElement.autoplay = true
        document.body.appendChild(audioElement)
      }
    })

    room.on(RoomEvent.TrackUnsubscribed, (track) => {
      track.detach()
    })

    await room.connect(url, token)
    console.log('Room conectada:', room.name)
  } catch (e) {
    console.error('Error conectando LiveKit:', e)
    throw e
  }
}

export const enableMicrophone = async (): Promise<void> => {
  if (!room) {
    console.error('Room no conectada')
    return
  }
  await room.localParticipant.setMicrophoneEnabled(true)
  console.log('🎙️ Micrófono activado')
}

export const disableMicrophone = async (): Promise<void> => {
  if (!room) return
  await room.localParticipant.setMicrophoneEnabled(false)
  console.log('🔇 Micrófono desactivado')
}

export const disconnectVoice = async (): Promise<void> => {
  if (!room) return
  // limpiar audio elements del DOM
  document.querySelectorAll('audio').forEach(el => el.remove())
  await room.disconnect()
  room = null
  console.log('LiveKit desconectado')
}

export const getRoom = (): Room | null => room