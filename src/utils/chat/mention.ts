import { MessageType } from '@/enum/MessageType'
import type { LinkMention } from '@/model/data'
import { normalizeData } from './message'

/**
 * @提及 相关纯函数：内容占位符 <-> 契约 <-> DOM 的转换，供发送/接收/渲染共用。
 *
 * 契约（与后端约定）：
 *  - content 里每个 @ 处用占位符 {@userId}，@全体用 {@all}；
 *  - mentions 为结构化提及列表 [{ userId, name }]，name 是发送时刻昵称快照；
 *  - mentionAll 为是否 @全体。
 * 渲染时昵称优先取当前群成员最新昵称（resolveName），拉不到再用 mentions 快照兜底。
 */

/** 提及占位符正则：{@userId} / {@all}，userId 为 \w+（含 all） */
const MENTION_RE = /\{@(\w+)\}/g

/** 「@全体」展示名（占位符 {@all} 渲染文案） */
export const MENTION_ALL_NAME = '所有人'

/** parseMentionContent 切分出的段：普通文本 / 具体成员 @ / @全体 */
export type MentionSegment =
  | { type: 'text'; text: string }
  | { type: 'mention'; userId: string; name: string }
  | { type: 'all'; name: string }

/** parse/render 时解析昵称用的上下文 */
export interface MentionResolveOpts {
  /** 取某 userId 的最新群昵称（拉不到返回空/undefined） */
  resolveName?: (userId: string) => string | undefined
  /** 该消息 mentions 的昵称快照（最新昵称拉不到时兜底） */
  snapshots?: LinkMention[]
}

/** 按 userId 解析展示昵称：最新群昵称优先，其次快照，最后回退 userId 本身 */
function resolveMentionName(userId: string, opts?: MentionResolveOpts): string {
  const latest = opts?.resolveName?.(userId)
  if (latest) return latest
  const snap = opts?.snapshots?.find((m) => m.userId === userId)?.name
  if (snap) return snap
  return userId
}

/**
 * 把 content 按 {@uid}/{@all} 占位符切分成段（供气泡分片渲染）。
 * 无任何占位符时返回单个 text 段（兼容老纯文本消息）。
 */
export function parseMentionContent(
  content: string,
  opts?: MentionResolveOpts,
): MentionSegment[] {
  const text = content ?? ''
  const segments: MentionSegment[] = []
  let lastIndex = 0
  MENTION_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = MENTION_RE.exec(text)) !== null) {
    // 占位符前的普通文本
    if (m.index > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, m.index) })
    }
    const uid = m[1] ?? ''
    if (uid === 'all') {
      segments.push({ type: 'all', name: MENTION_ALL_NAME })
    } else {
      segments.push({ type: 'mention', userId: uid, name: resolveMentionName(uid, opts) })
    }
    lastIndex = m.index + m[0].length
  }
  // 末尾剩余文本
  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) })
  }
  // 完全没有占位符：返回单段文本（也可能是空串，保持与原 text 一致）
  if (!segments.length) return [{ type: 'text', text }]
  return segments
}

/**
 * 把 content 的占位符还原成纯文本（{@uid} → @昵称，{@all} → @所有人）。
 * 供会话列表本地回显、实时摘要用（列表摘要后端也会还原，这里是前端本地兜底）。
 */
export function renderMentionText(content: string, opts?: MentionResolveOpts): string {
  return parseMentionContent(content, opts)
    .map((seg) => (seg.type === 'text' ? seg.text : `@${seg.name}`))
    .join('')
}

/** 从文本消息 data 体提取 { mentions, mentionAll }，非文本/缺省返回空 */
export function extractMentions(
  type: number,
  data: unknown,
): { mentions: LinkMention[]; mentionAll: boolean } {
  if (type !== MessageType.TEXT_MESSAGE) return { mentions: [], mentionAll: false }
  const d = normalizeData(data)
  const rawMentions = Array.isArray(d.mentions) ? (d.mentions as unknown[]) : []
  const mentions: LinkMention[] = rawMentions
    .map((it) => {
      const o = (it ?? {}) as Record<string, unknown>
      const userId =
        typeof o.userId === 'string' ? o.userId : o.userId != null ? String(o.userId) : ''
      const name = typeof o.name === 'string' ? o.name : ''
      return { userId, name }
    })
    .filter((it) => !!it.userId)
  return { mentions, mentionAll: d.mentionAll === true }
}

/** serializeEditor 的产物：可直接构建 LinkTextData 的三个字段 */
export interface EditorPayload {
  content: string
  mentions: LinkMention[]
  mentionAll: boolean
}

/**
 * 遍历 contenteditable 根节点的子节点，序列化成发送契约。
 *  - 文本节点 → 原样拼进 content；
 *  - @原子块（带 data-uid）→ 拼 {@uid}；uid≠all 往 mentions push {userId, name}（同人只一次）；
 *    uid==all 置 mentionAll=true 且 content 拼 {@all}（不进 mentions）。
 *  - <br> / 块级换行 → 换行符。
 * name 快照取原子块的 data-name（无则取节点文本去掉前缀 @）。
 */
export function serializeEditor(root: HTMLElement): EditorPayload {
  let content = ''
  const mentions: LinkMention[] = []
  const seen = new Set<string>()
  let mentionAll = false

  const walk = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        content += child.textContent ?? ''
        continue
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue
      const el = child as HTMLElement
      const uid = el.getAttribute('data-uid')
      if (uid) {
        if (uid === 'all') {
          mentionAll = true
          content += '{@all}'
        } else {
          content += `{@${uid}}`
          if (!seen.has(uid)) {
            seen.add(uid)
            const name = el.getAttribute('data-name') ?? (el.textContent ?? '').replace(/^@/, '')
            mentions.push({ userId: uid, name })
          }
        }
        continue
      }
      if (el.tagName === 'BR') {
        content += '\n'
        continue
      }
      // 其他元素（如粘贴产生的包裹层）：块级前补换行，递归取其文本/原子块
      if (content && !content.endsWith('\n') && isBlock(el)) content += '\n'
      walk(el)
    }
  }
  walk(root)

  return { content, mentions, mentionAll }
}

/** 粗略判断块级元素（用于换行补偿），覆盖常见粘贴产物 */
function isBlock(el: HTMLElement): boolean {
  return /^(DIV|P|LI|SECTION|ARTICLE|H[1-6])$/.test(el.tagName)
}
