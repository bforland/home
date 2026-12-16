import { useCallback, useEffect, useRef, useState } from 'react'

// Plays part of a recording through one audio element: from a start time to an optional end.
export function useClipPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const stopAt = useRef<number | null>(null)
  const [playingKey, setPlayingKey] = useState<string | null>(null)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    const onTime = () => {
      if (stopAt.current !== null && audio.currentTime * 1000 >= stopAt.current) { audio.pause(); stopAt.current = null }
    }
    const onPause = () => setPlayingKey(null)
    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onPause)
    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onPause)
    }
  })

  const play = useCallback(async (key: string, url: string, startMs: number, endMs?: number) => {
    const audio = audioRef.current
    if (!audio) return
    if (playingKey === key && !audio.paused) { audio.pause(); return }
    if (audio.src !== url) {
      audio.src = url
      await new Promise<void>((resolve, reject) => {
        audio.addEventListener('loadedmetadata', () => resolve(), { once: true })
        audio.addEventListener('error', () => reject(new Error('Could not load the recording')), { once: true })
        audio.load()
      })
    }
    stopAt.current = endMs ?? null
    audio.currentTime = startMs / 1000
    await audio.play()
    setPlayingKey(key)
  }, [playingKey])

  return { audioRef, play, playingKey }
}
