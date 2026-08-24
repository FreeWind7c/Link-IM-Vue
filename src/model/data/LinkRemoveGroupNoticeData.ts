import { LinkNoticeData } from './LinkNoticeData'
import type { NoticeUser } from './LinkJoinGroupNoticeData'

/**
 * 移除群成员通知数据，对应后端 com.link.im.entity.data.notice.RemoveGroupNoticeData。
 *
 * type=3（移除群成员）；operationUser：操作人；removeUsers：被移除的成员。
 * 前端按「当前用户视角」决定展示措辞。
 */
export class LinkRemoveGroupNoticeData extends LinkNoticeData {
  type = 3
  operationUser: NoticeUser = { id: '', name: '' }
  removeUsers: NoticeUser[] = []
}
