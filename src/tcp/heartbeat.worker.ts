/**
 * 心跳节拍 Worker。
 *
 * 后台标签页会被浏览器节流：主线程的 setInterval 最慢被压到约 1 分钟一次，
 * 导致心跳发不出去、被后端判超时下线。Worker 线程的定时器几乎不受此节流影响，
 * 因此把心跳的"节拍"放到这里，主线程收到 tick 再执行 ws.send。
 *
 * 协议：
 *   主线程 → Worker: { type: 'start', interval } | { type: 'stop' }
 *   Worker → 主线程: { type: 'tick' }
 */

let timer: ReturnType<typeof setInterval> | null = null

function stop() {
  if (timer !== null) {
    clearInterval(timer)
    timer = null
  }
}

self.onmessage = (e: MessageEvent) => {
  const data = e.data as { type: 'start' | 'stop'; interval?: number }
  if (data.type === 'start') {
    stop()
    const interval = data.interval && data.interval > 0 ? data.interval : 5000
    timer = setInterval(() => {
      ;(self as unknown as Worker).postMessage({ type: 'tick' })
    }, interval)
  } else if (data.type === 'stop') {
    stop()
  }
}
