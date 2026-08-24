/**
 * 认证凭据管理。
 * 登录成功后保存 userId / token，连接(含重连)建立时由 client 的 onOpen 钩子读取，
 * 发送 LOGIN 认证帧。退出登录时清除。
 */

import { resetDefaultMessageCount } from './messageCounter'

const USER_ID_KEY = 'userId'
const TOKEN_KEY = 'token'

export interface AuthCredentials {
  userId: string
  token: string
}

/** 保存登录凭据 */
export function setAuthCredentials(cred: AuthCredentials): void {
  localStorage.setItem(USER_ID_KEY, cred.userId)
  localStorage.setItem(TOKEN_KEY, cred.token)
  // 新一次登录，收到消息的计数从 0 重新开始
  resetDefaultMessageCount()
}

/** 读取登录凭据，缺失则返回 null */
export function getAuthCredentials(): AuthCredentials | null {
  const userId = localStorage.getItem(USER_ID_KEY)
  const token = localStorage.getItem(TOKEN_KEY)
  if (!userId || !token) return null
  return { userId, token }
}

/** 清除登录凭据 */
export function clearAuthCredentials(): void {
  localStorage.removeItem(USER_ID_KEY)
  localStorage.removeItem(TOKEN_KEY)
}

/** 是否已登录（存在有效凭据） */
export function isAuthenticated(): boolean {
  return getAuthCredentials() !== null
}
