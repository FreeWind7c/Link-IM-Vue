import { MessageType } from '@/enum/MessageType'
import { SystemActionKeys, toActionCode } from '@/enum/SystemActionKeys'
import type { SystemInfo } from '@/entity'
import { normalizeData } from './message'

/**
 * 系统消息（MessageType.SYSTEM_MESSAGE = 1000）的解析与文案渲染。
 *
 * 后端一个 SystemData 派生出 N 个子类，公共字段只有 action（SystemActionKeys，int），
 * 子类各自带业务字段。前端按 action 分派到对应的「处理类」（这里是渲染器 SystemRenderer），
 * 由它把 payload + 当前用户视角翻译成一行中文文案，在聊天框中间居中展示（无气泡、无头像）。
 *
 * 新增一种系统消息只需两步：SystemActionKeys 里加一个数值 key、这里注册一个渲染器。
 */

/** 渲染文案时可用的上下文：当前用户 id + 按 userId 查昵称 */
export interface SystemRenderOpts {
  /** 当前登录用户 id，用来判断「我是发送者 / 领取者 / 旁观者」 */
  myId: string
  /**
   * 按 userId 取展示昵称（群成员昵称 → 好友备注 → 单聊会话名，见 resolveUserName）。
   * 取不到时返回 undefined，由渲染器兜底成中性称呼，不要回退成 userId。
   */
  nameOf?: (userId: string) => string | undefined
}

/** 一种系统消息的渲染器：把 payload 翻译成聊天框中间那行文案，返回空串表示不展示 */
type SystemRenderer = (payload: Record<string, unknown>, opts: SystemRenderOpts) => string

/** 取字符串字段（缺省/非串兜底空串） */
function str(v: unknown): string {
  return typeof v === 'string' ? v : v != null ? String(v) : ''
}

/**
 * 按 userId 取展示昵称。解析不到时用中性称呼兜底——绝不把 userId
 * （一串没有意义的 hex）直接摆到用户面前。
 */
const UNKNOWN_USER = '某人'

function nameOf(userId: string, opts: SystemRenderOpts): string {
  if (!userId) return UNKNOWN_USER
  const name = opts.nameOf?.(userId)
  if (name) return name
  console.warn('[系统消息] 昵称解析失败，已用「某人」兜底：', userId)
  return UNKNOWN_USER
}

/**
 * 抢红包（SystemGrabRedPacketData）：sndId=红包发送者，claimantId=领取者，icon=文案前缀。
 * 按当前用户视角出三种措辞：
 *  - 我是发送者：「{icon} {领取者}领取了我的红包」
 *  - 我是领取者：「{icon} 我领取了{发送者}的红包」
 *  - 旁观者：    「{icon} {领取者}领取了{发送者}的红包」
 * 自己抢自己发的红包（群里常见）单独出一句，避免「我领取了我的红包」这种绕口文案。
 */
const renderGrabRedPacket: SystemRenderer = (payload, opts) => {
  const sndId = str(payload.sndId)
  const claimantId = str(payload.claimantId)
  // 关键字段缺失（脏数据/协议变更）时不硬渲染，交给上层回退到 text
  if (!sndId || !claimantId) {
    console.warn('[系统消息] 抢红包缺少 sndId/claimantId，已忽略：', payload)
    return ''
  }
  const icon = str(payload.icon) || '🧧'
  const iAmSender = !!opts.myId && sndId === opts.myId
  const iAmClaimant = !!opts.myId && claimantId === opts.myId

  if (iAmSender && iAmClaimant) return `${icon} 我领取了自己的红包`
  if (iAmSender) return `${icon} ${nameOf(claimantId, opts)} 领取了 我 的红包`
  if (iAmClaimant) return `${icon} 我领取了 ${nameOf(sndId, opts)} 的红包`
  return `${icon} ${nameOf(claimantId, opts)} 领取了${nameOf(sndId, opts)} 的红包`
}

/** action（SystemActionKeys 数值）→ 渲染器 的分派表 */
const SYSTEM_RENDERERS: Record<number, SystemRenderer> = {
  [SystemActionKeys.GRAB_RED_PACKET]: renderGrabRedPacket,
}

/** 抢红包系统消息里与「更新红包气泡」相关的两个字段 */
export interface GrabRedPacketRef {
  /** 被领取的那条红包消息的后端 id（不是红包 id），用于定位本地气泡 */
  packetMessageId: string
  /** 领取者 id，并入该红包消息的 claimantIds */
  claimantId: string
}

/**
 * 从抢红包系统消息里取出「哪条红包消息被谁领了」，供端上把领取人并进本地那条红包消息。
 *
 * 非抢红包 action 直接返回 undefined；packetMessageId 是后端新加的字段，
 * 老消息没有（那时抢红包不回写消息），缺了就跳过更新——不影响系统消息本身的展示。
 */
export function extractGrabRedPacket(system: SystemInfo | undefined): GrabRedPacketRef | undefined {
  if (!system || system.action !== SystemActionKeys.GRAB_RED_PACKET) return undefined
  const packetMessageId = str(system.payload?.packetMessageId)
  const claimantId = str(system.payload?.claimantId)
  if (!packetMessageId || !claimantId) {
    console.warn('[系统消息] 抢红包缺少 packetMessageId/claimantId，跳过红包气泡更新：', system.payload)
    return undefined
  }
  return { packetMessageId, claimantId }
}

/**
 * 解开系统消息的真实业务体。
 * 正常情况下 action 就在 data 顶层；但参照通知消息（NoticeData 外层只有 {chatId, data}），
 * 后端若把 SystemData 再包一层，这里向下钻取找到带 action 的那层，避免解析不到。
 */
function systemPayload(data: unknown): Record<string, unknown> {
  let d = normalizeData(data)
  // 最多下钻几层，避免脏数据导致死循环
  for (let i = 0; i < 5 && d.action == null && d.data != null; i++) {
    d = normalizeData(d.data)
  }
  return d
}

/**
 * 从系统消息 data 体提取 action + 原始 payload，非系统消息返回 undefined。
 * 不认识的 action 也照常返回（payload 原样留着），渲染阶段再决定要不要展示，
 * 这样后端先上线新 action、前端还没跟上时，本地至少不会把消息丢了。
 */
export function extractSystem(type: number, data: unknown): SystemInfo | undefined {
  if (type !== MessageType.SYSTEM_MESSAGE) return undefined
  const d = systemPayload(data)
  return { action: toActionCode(d.action), payload: d }
}

/**
 * 按当前用户视角渲染系统消息文案。
 * action 没有对应渲染器（前端未支持的新类型）或关键字段缺失时返回空串，
 * 调用方据此回退到消息自带的 text / 直接不展示。
 */
export function systemTextOf(system: SystemInfo | undefined, opts: SystemRenderOpts): string {
  if (!system) return ''
  const render = SYSTEM_RENDERERS[system.action]
  if (!render) {
    console.warn('[系统消息] 未支持的 action，已忽略：', system.action, system.payload)
    return ''
  }
  return render(system.payload ?? {}, opts)
}

/**
 * 会话列表摘要：lastMsgType === SYSTEM_MESSAGE 时，后端下发的 lastMsgSummary
 * 是 SystemData 的 JSON 串，这里解析成展示文案（与 noticeSummaryOf 同理）；
 * 若下发的已是现成文案（非 JSON），原样返回。
 */
export function systemSummaryOfRaw(summary: string, opts: SystemRenderOpts): string {
  const raw = (summary ?? '').trim()
  if (!raw.startsWith('{')) return raw
  return systemTextOf(extractSystem(MessageType.SYSTEM_MESSAGE, raw), opts)
}
