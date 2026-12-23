// Production path: rider -> nginx (78.47.118.1) -> k8s NodePort -> pod.
// kube-proxy forwards at L4 and adds no header, so nginx is the only HTTP hop:
// trusting 1 hop makes req.ip the address nginx appended to X-Forwarded-For.
// That is only correct if nginx sets it, e.g.
//   proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
// If it does not, a client could spoof the header. The anonymous-global
// throttler (routing-throttle.config.ts) still caps the total load then.
// TRUST_PROXY accepts a hop count, 'false', or an Express trust list
// ('loopback, 10.0.0.0/8').
export const DEFAULT_TRUST_PROXY = 1

export function parseTrustProxy(value: string | undefined): boolean | number | string {
  if (value === undefined || value.trim() === '') return DEFAULT_TRUST_PROXY
  const trimmed = value.trim()
  if (trimmed === 'false') return false
  // 'true' trusts every hop, so req.ip becomes the leftmost, client-written entry
  if (trimmed === 'true') throw new Error('TRUST_PROXY=true lets clients spoof their IP, use a hop count')
  if (/^\d+$/.test(trimmed)) return Number(trimmed)
  return trimmed
}
