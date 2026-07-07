import { defineStore } from 'pinia'
import type { LinkUserAuth } from '@/model/entity/LinkUserAuth'

const TOKEN_KEY = 'token'
const USER_KEY = 'userInfo'

function loadUser(): LinkUserAuth | null {
  const raw = localStorage.getItem(USER_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as LinkUserAuth
  } catch {
    return null
  }
}

/**
 * 用户状态：保存登录后的用户信息与 token，并持久化到 localStorage（刷新后恢复）。
 */
export const userStore = defineStore('user', {
  state: () => ({
    token: localStorage.getItem(TOKEN_KEY) ?? '',
    userInfo: loadUser() as LinkUserAuth | null,
  }),

  getters: {
    isLoggedIn: (state) => !!state.token,
    userId: (state) => state.userInfo?.id ?? '',
  },

  actions: {
    /** 登录成功后保存用户信息与 token */
    setAuth(userInfo: LinkUserAuth, token: string) {
      this.userInfo = userInfo
      this.token = token
      localStorage.setItem(TOKEN_KEY, token)
      localStorage.setItem(USER_KEY, JSON.stringify(userInfo))
    },

    /** 清除登录态（登出） */
    clear() {
      this.userInfo = null
      this.token = ''
      localStorage.removeItem(TOKEN_KEY)
      localStorage.removeItem(USER_KEY)
    },
  },
})
