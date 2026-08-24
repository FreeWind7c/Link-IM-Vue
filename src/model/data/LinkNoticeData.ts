import { LinkData } from './LinkData'

/**
 * 通知消息数据基类，对应后端 com.link.im.entity.data.NoticeData。
 *
 * 群聊系统通知的载体（如成员加入/退出群、创建群）。
 * 固定字段：type、chatId、text、data。
 * 根据 type 判断具体是哪种类型的通知，data 中存放子类的具体数据。
 */
export class LinkNoticeData extends LinkData {
  /** 通知类型：1=默认，2=入群，3=移除，4=创建群 */
  type = 1
  /** 通知所属会话 id */
  chatId = ''
  /** 通知文本内容 */
  text = ''
  /** 子类具体数据 */
  data: any = null
}

