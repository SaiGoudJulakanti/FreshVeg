const CHANNEL_NAME = 'freshveg_sync'
const STORAGE_KEY = 'freshveg_sync_signal'

let sharedChannel = null
function getBroadcastChannel() {
  if (typeof BroadcastChannel === 'undefined') return null
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME)
    } catch {
      sharedChannel = null
    }
  }
  return sharedChannel
}

export function emitSyncEvent(channels = ['all']) {
  const payload = {
    channels: Array.isArray(channels) ? channels : [channels],
    ts: Date.now(),
  }

  try {
    const ch = getBroadcastChannel()
    if (ch) ch.postMessage(payload)
  } catch {
    // ignore channel errors
  }

  try {
    window.dispatchEvent(new CustomEvent('freshveg:sync', { detail: payload }))
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore storage errors
  }
}

export { CHANNEL_NAME, STORAGE_KEY }
