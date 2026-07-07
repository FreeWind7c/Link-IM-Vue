/**
 * 用户信息，对应后端 com.link.im.entity.user.UserInfo（user_info 集合）。
 * 注意：前端不使用 password 字段。
 */
export interface UserInfo {
  id: string
  userNo: string
  nickname: string
  avatar: string
  account: string
  registerTime: number
  loginTime: number
}
