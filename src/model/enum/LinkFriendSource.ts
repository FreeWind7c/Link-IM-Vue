/**
 * 好友来源，对应后端 LinkFriendSource。
 */
export const LinkFriendSource = {
  /** 通过 ID 添加 */
  ID: 1,
  /** 通过账号添加 */
  ACCOUNT: 2,
  /** 通过二维码添加 */
  QR_CODE: 3,
  /** 通过群聊添加 */
  GROUP: 4,
} as const
