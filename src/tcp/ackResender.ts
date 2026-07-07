/**
 * ACK 消息可靠投递：发送前置入库 + 全局定时重发 + 收到 ACK 删除
 *
 * 流程一（发送）：先把消息写入 ACK 表（{消息ID, 重发次数=0, 下一次重发时间=now+10s}），
 *   再真正发往后端。务必先入库、再发消息，避免发了却没入库导致丢失重发兜底。
 * 流程二（确认）：收到后端 EventType.ACK（body 为 { id }）后，按 id 从表中删除该消息，
 *   不再重发。
 *
 * 全局定时器每 {@link SCAN_INTERVAL} 扫一遍表：
 *   - 某条消息「下一次重发时间 <= 当前时间」即到期；
 *   - 到期则重发，重发次数 +1，并把下一次重发时间按递增步长顺延
 *     （第 1 次 +10s、第 2 次再 +20s、第 3 次再 +30s）；
 *   - 重发次数达到上限（3 次）后仍未收到 ACK，则标记为失败（failed）：
 *     记录保留在库中（不删除），并回调通知 UI 把对应消息显示为「发送失败」。
 *
 * 关于离线：扫描时若连接未就绪，则「不真正发帧」但仍消耗一次重发次数——
 *   避免离线期间把帧塞进发送缓冲队列、上线后一次性重复补发；同时保证离线足够久
 *   后重发次数自然耗尽，消息被标记失败、UI 提示发送失败。
 */

import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import type { TcpClient } from '@/tcp/client'
import { putAck, deleteAck, getAllAcks, type AckRecord } from '@/tcp/ackStore'

/** 扫描周期：每 10 秒扫一遍 ACK 表 */
const SCAN_INTERVAL = 10_000
/** 最大重发次数 */
const MAX_RETRY = 3
/** 重发间隔步长：第 n 次重发相对上一次顺延 n*STEP（第1次10s、第2次20s、第3次30s） */
const RETRY_STEP = 10_000

/** 后端 ACK 回包数据体，对应 Java LinkAck { id } */
interface LinkAck {
  id: string
}

/** 计算从「已重发 retryCount 次」到「下一次重发」的间隔 */
function nextDelay(retryCount: number): number {
  // retryCount=0 → 首次重发等 10s；=1 → 再等 20s；=2 → 再等 30s
  return (retryCount + 1) * RETRY_STEP
}

/** 消息发送失败（重发耗尽仍未确认）回调 */
type FailedListener = (id: string) => void

export class AckResender {
  private client: TcpClient
  private timer: ReturnType<typeof setInterval> | null = null
  private offAck: (() => void) | null = null
  /** 防止上一轮扫描未结束又进入下一轮 */
  private scanning = false
  /** 发送失败的订阅者 */
  private failedListeners = new Set<FailedListener>()

  constructor(client: TcpClient) {
    this.client = client
  }

  /**
   * 订阅「消息发送失败」事件（重发耗尽仍未收到 ACK）。返回取消订阅函数。
   * UI 据此把对应消息状态改为「发送失败」。
   */
  onFailed(listener: FailedListener): () => void {
    this.failedListeners.add(listener)
    return () => this.failedListeners.delete(listener)
  }

  private emitFailed(id: string): void {
    this.failedListeners.forEach((fn) => {
      try {
        fn(id)
      } catch (err) {
        console.warn('[AckResender] onFailed 回调出错：', err)
      }
    })
  }

  /**
   * 发送消息（流程一）：先入库，再发送。
   * @param id     消息唯一 ID（AbstractMessage.id）
   * @param action 协议 action（EventType）
   * @param frame  待发送的二进制帧
   */
  async sendReliable(id: string, action: number, frame: ArrayBuffer): Promise<void> {
    // 1. 先入库：重发次数=0，下一次重发时间=now+10s
    const record: AckRecord = {
      id,
      retryCount: 0,
      nextRetryTime: Date.now() + nextDelay(0),
      frame,
      action,
    }
    await putAck(record)

    // 2. 再真正发送
    this.client.sendBinary(frame)
  }

  /** 启动全局定时器与 ACK 订阅 */
  start(): void {
    if (this.timer) return

    // 收到后端 ACK（流程二）：按 id 删除待确认记录
    this.offAck = this.client.on(EventType[EventType.ACK], (body) => {
      try {
        const ack = bodyToJson<LinkAck>(body as Uint8Array)
        if (ack?.id) {
          console.log('收到ACK：' + ack.id)
          void deleteAck(ack.id)
        }
      } catch (err) {
        console.warn('[AckResender] 解析 ACK 失败：', err)
      }
    })

    this.timer = setInterval(() => void this.scan(), SCAN_INTERVAL)
  }

  /** 停止定时器与订阅 */
  stop(): void {
    if (this.timer) {
      clearInterval(this.timer)
      this.timer = null
    }
    this.offAck?.()
    this.offAck = null
  }

  /** 扫描一遍 ACK 表，对到期消息重发 / 超限删除 */
  private async scan(): Promise<void> {
    if (this.scanning) return
    this.scanning = true
    try {
      const now = Date.now()
      const records = await getAllAcks()
      for (const rec of records) {
        // 已标记失败的记录：保留在库，不再重发也不再处理
        if (rec.failed) continue

        // 未到期，跳过
        if (rec.nextRetryTime > now) continue

        // 已达重发上限仍未确认 → 标记失败、保留在库，并通知 UI
        if (rec.retryCount >= MAX_RETRY) {
          await putAck({ ...rec, failed: true })
          console.warn(`[AckResender] 消息 ${rec.id} 重发 ${MAX_RETRY} 次仍未确认，标记发送失败`)
          this.emitFailed(rec.id)
          continue
        }

        // 到期且未达上限 → 重发（仅在连接就绪时真正发帧，避免离线重复补发），
        // 但无论是否在线都消耗一次重发次数并顺延下一次时间。
        if (this.client.isConnected) {
          this.client.sendBinary(rec.frame)
        }
        const retryCount = rec.retryCount + 1
        await putAck({
          ...rec,
          retryCount,
          nextRetryTime: now + nextDelay(retryCount),
        })
        console.log(
          `[AckResender] ${this.client.isConnected ? '重发' : '离线跳过重发'}消息 ${rec.id}（第 ${retryCount}/${MAX_RETRY} 次）`,
        )
      }
    } catch (err) {
      console.warn('[AckResender] 扫描重发出错：', err)
    } finally {
      this.scanning = false
    }
  }
}
