import { LinkData } from './LinkData'

/**
 * @提及 结构化项，对应后端 LinkTextData.mentions 里的每一项。
 * name 为发送时刻的昵称快照（后端渲染兜底用）；同一人被 @ 多次只出现一次。
 */
export interface LinkMention {
  userId: string
  name: string
}

/**
 * 文本消息数据，对应后端 com.link.im.model.data.LinkTextData。
 *
 * @提及 不是新消息类型，而是文本消息的扩展：一条消息里普通文字与 @块 混排。
 *  - content：正文，每个 @ 处用占位符 {@userId}（@全体用 {@all}），不直接放昵称；
 *  - mentions：结构化提及列表，每项 { userId, name }（name 是昵称快照）；
 *  - mentionAll：是否 @全体，为 true 时 mentions 不必列全体成员，后端自行展开。
 */
export class LinkTextData extends LinkData {
  content = ''

  mentions: LinkMention[] = []

  mentionAll = false

  constructor(content = '', mentions: LinkMention[] = [], mentionAll = false) {
    super()
    this.content = content
    this.mentions = mentions
    this.mentionAll = mentionAll
  }
}
