/**
 * 好友信息视图对象，对应后端 LinkFriendInfoVO。
 * /api/friend/query-friend 返回的是它的列表。
 */
export interface LinkFriendInfoVO {
  userId: string
  /** 用户编号（账号），/api/friend/my-friend 返回；query-friend 不返回时归一化为 '' */
  userNo: string
  nickname: string
  avatar: string
  remark: string
  /** 状态：1=正常，2=删除，3=黑名单 */
  status: number
  /** 来源：1.id 2.账号名 3.二维码 4.二维码 5.群聊 */
  source: number
  /** 置顶 */
  showTop: boolean
  /** 免打扰 */
  silence: boolean
}
