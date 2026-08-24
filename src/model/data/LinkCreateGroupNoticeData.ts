import { LinkNoticeData } from './LinkNoticeData'

/**
 * 创建群通知数据，对应后端 com.link.im.entity.data.notice.CreateGroupNoticeData。
 *
 * type=4（创建群聊）；creatorId：创建者 id。
 */
export class LinkCreateGroupNoticeData extends LinkNoticeData {
  type = 4
  creatorId = ''
}
