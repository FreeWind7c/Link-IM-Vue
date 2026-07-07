/**
 * 添加好友请求参数，对应后端 LinkAddFriendDTO。
 * source 取值见 LinkFriendSource。
 */
export interface LinkAddFriendDTO {
  userId: string
  friendId: string
  source: number
}
