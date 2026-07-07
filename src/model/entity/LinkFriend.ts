/**
 * 好友信息，对应后端 LinkFriend。
 * ADD_FRIEND 推送携带的就是这个结构（对方的用户信息）。
 */
export interface LinkFriend {
  userId: string
  nickname: string
  avatar: string
}
