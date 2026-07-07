/**
 * 用户认证信息，对应后端 data 里的 LinkUserAuth（不含 password）。
 * 登录成功后保存在 userStore 中。
 */
export interface LinkUserAuth {
  id: string
  userNo: string
  nickName: string
  avatar: string
  account: string
  registerTime: number
  loginTime: number
}
