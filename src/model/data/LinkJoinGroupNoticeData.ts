import { LinkNoticeData } from './LinkNoticeData'

/**
 * 入群通知用户，对应后端 JoinGroupNoticeData.NoticeUser。
 */
export interface NoticeUser {
  id: string
  name: string
}

/**
 * 入群通知数据，对应后端 com.link.im.entity.data.notice.JoinGroupNoticeData。
 *
 * type=1（加入群聊）；inviter：邀请人；joinUsers：被邀请加入的成员；text：后端预置文案。
 * 前端按「当前用户视角」决定展示措辞，主要使用 inviter / joinUsers。
 */
export class LinkJoinGroupNoticeData extends LinkNoticeData {
  type = 1
  inviter: NoticeUser = { id: '', name: '' }
  joinUsers: NoticeUser[] = []
  text = ''
}
