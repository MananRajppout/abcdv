let _broadcast = null

export function setBroadcast(fn) {
  _broadcast = fn
}

export function broadcast(event, data) {
  if (_broadcast) _broadcast(event, data)
}
