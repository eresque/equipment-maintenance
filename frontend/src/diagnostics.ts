const sent = new Set<string>()

export function report(kind: 'render' | 'runtime' | 'network' | 'server') {
  if (sent.has(kind)) return
  sent.add(kind)
  void fetch('/api/v1/client-errors', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'Techpost' },
    body: JSON.stringify({ kind }),
    keepalive: true,
  }).catch(() => undefined)
}

window.addEventListener('error', () => report('runtime'))
window.addEventListener('unhandledrejection', () => report('runtime'))
