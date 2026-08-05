import { appendMessage } from '@/tcp/messageStore'
import { completeMessage } from '@/api/message'
import { nextMsgId, toUiMessage, voToStored } from '@/utils/chat'
import type { Conversation } from '@/entity'
import type { LinkCompleteMessageDTO } from '@/model/dto/LinkCompleteMessageDTO'
import type { ChatContext } from './ChatContext'

/**
 * seq 补洞（收/发两侧共用）。
 *
 * 对比新位点 incomingSeq 与本地会话最新 seq（from = conv.lastMsgSeq），若两者之间出现空洞
 * （中间漏了消息，即 incomingSeq -（from + 1）> 1），则：
 *  1. 先把本地会话最新 seq 推进为 incomingSeq（提前占位，防止补洞期间又触发同区间重复补洞）；
 *  2. 以 [from, to=incomingSeq] 为区间请求 /message/complete-message；
 *  3. 把返回的、from < seq < incomingSeq 的中间消息插入本地消息表（主键去重），
 *     已 hydrate 的会话补插气泡。
 *
 * 收消息侧：incomingSeq 为收到消息的 seq，seq===to 的当前消息交给主流程处理，这里只补中间。
 * 发消息侧：incomingSeq 为 ACK 携带的 seq（自己发的消息），中间漏掉的都是他人消息，全部补齐。
 *
 * @returns 是否触发了补洞
 */
export async function fillSeqGap(
  conv: Conversation,
  incomingSeq: number,
  sessionType: number,
  ctx: ChatContext,
  logTag: string,
): Promise<boolean> {
  // 位点非有效数字（后端未下发 / 被 NaN 污染）时按 0 起算，否则 NaN 参与比较会误判成「有空洞」，
  // 每条消息都去请求一次 complete-message，且 from=NaN 传给后端。
  const from = Number.isFinite(conv.lastMsgSeq) ? conv.lastMsgSeq : 0
  // 无空洞（连续 / 重复 / 乱序旧消息）直接返回
  if (incomingSeq - from <= 1) return false
  console.log(`[${logTag}] 检测到 seq 空洞：本地=${from} 收到=${incomingSeq}，触发补洞`)

  // 1. 先把本地会话最新 seq 推进为新位点（主流程/ACK 的 Math.max 会保留该值）
  conv.lastMsgSeq = incomingSeq

  try {
    // 2. 区间补洞：from=补洞前本地最新 seq，to=新位点 seq
    // 群聊（sessionType=2）需额外携带当前登录用户自己的 uid，单聊不传
    const dto: LinkCompleteMessageDTO = { chatId: conv.chatId, sessionType, from, to: incomingSeq }
    if (sessionType === 2) dto.userId = ctx.getMyId()
    const res = await completeMessage(dto)
    const body = res.data
    if (body.code !== 200) {
      console.warn(`[${logTag}] 补洞失败：`, body.msg)
      return true
    }
    const myId = ctx.getMyId()
    // 3. 补齐 from < seq < incomingSeq 的中间消息，按 seq 升序插入
    const gap = (body.data ?? [])
      .filter((vo) => vo?.id && vo.seq > from && vo.seq < incomingSeq)
      .sort((a, b) => a.seq - b.seq)
    for (const vo of gap) {
      const record = voToStored(vo, myId)
      const isNew = await appendMessage(record)
      // 已 hydrate 的会话补插气泡（主键去重后仍为新消息才插，避免重复气泡）
      if (isNew && ctx.hydratedChats.has(conv.chatId)) {
        conv.messages.push(toUiMessage(record, nextMsgId(conv)))
      }
    }
    console.log(`[${logTag}] 补洞完成，补齐 ${gap.length} 条`)
    return true
  } catch (err) {
    console.error(`[${logTag}] 补洞异常：`, err)
    return true
  }
}
