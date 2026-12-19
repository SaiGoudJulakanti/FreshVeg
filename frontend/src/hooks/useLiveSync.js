import { useEffect, useRef } from 'react'
import { CHANNEL_NAME, STORAGE_KEY } from '../utils/liveSync'

export function useLiveSync(onSync, watchChannels = ['all'], pollIntervalMs = 20000) {
  const callbackRef = useRef(onSync)
  callbackRef.current = onSync

  const channelsKey = watchChannels.join(',')

  useEffect(() => {
    const watched = channelsKey.split(',')
    const shouldReact = (incoming = []) =>
      watched.includes('all') ||
      incoming.includes('all') ||
      incoming.some((ch) => watched.includes(ch))

    const trigger = () => {
      if (typeof callbackRef.current === 'function') {
        callbackRef.current()
      }
    }

    const onLocalSync = (e) => {
      if (shouldReact(e?.detail?.channels || ['all'])) trigger()
    }

    const onStorage = (e) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return
      try {
        const parsed = JSON.parse(e.newValue)
        if (shouldReact(parsed?.channels || ['all'])) trigger()
      } catch {
        trigger()
      }
    }

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') trigger()
    }

    let bc = null
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(CHANNEL_NAME)
        bc.onmessage = (e) => {
          if (shouldReact(e?.data?.channels || ['all'])) trigger()
        }
      } catch {
        bc = null
      }
    }

    window.addEventListener('freshveg:sync', onLocalSync)
    window.addEventListener('storage', onStorage)
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)

    const timer =
      pollIntervalMs > 0
        ? setInterval(() => {
            if (document.visibilityState === 'visible') trigger()
          }, pollIntervalMs)
        : null

    return () => {
      window.removeEventListener('freshveg:sync', onLocalSync)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
      if (bc) bc.close()
      if (timer) clearInterval(timer)
    }
  }, [channelsKey, pollIntervalMs])
}
