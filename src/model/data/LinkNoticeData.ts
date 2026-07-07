import { LinkData } from './LinkData'

/**
 * 通知消息数据基类，对应后端 com.link.im.entity.data.NoticeData。
 *
 * 群聊系统通知的载体（如成员加入/退出群）。具体通知类型继承自它，
 * 目前有 LinkJoinGroupNoticeData（入群通知）。
 */
export class LinkNoticeData extends LinkData {
  /** 通知所属会话 id */
  chatId = ''
}
