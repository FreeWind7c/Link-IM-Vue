import { defineStore } from 'pinia'
import { pullChat, getChat } from '@/api/chat'
import type { LinkChatInfoVO } from '@/model/entity/LinkChatInfoVO'

/** 单次拉取的会话条数 */
const PAGE_SIZE = 50

/**
 * 会话状态：保存会话列表。登录时预拉取，聊天页据此渲染左侧会话栏。
 * 数据来源 /api/chat/pull-chat，与好友（联系人）列表区分开。
 */
export const chatStore = defineStore('chat', {
  state: () => ({
    chats: [] as LinkChatInfoVO[],
    loaded: false, // 是否已成功拉取过
  }),

  actions: {
    /**
     * 拉取会话列表并存入 store（默认从头拉取第一页）。
     * @returns 成功返回列表，失败返回 null。
     */
    async loadChats(userId: string, skip = 0, limit = PAGE_SIZE): Promise<LinkChatInfoVO[] | null> {
      if (!userId) return null
      try {
        const res = await pullChat({ userId, skip, limit })
        const body = res.data
        if (body.code !== 200) {
          console.warn('[会话列表] 拉取失败：', body.msg)
          return null
        }
        this.chats = body.data ?? []
        this.loaded = true
        return this.chats
      } catch (err) {
        console.error('[会话列表] 拉取异常：', err)
        return null
      }
    },

    /**
     * 查询单个会话。
     * @returns 成功返回会话信息，失败返回 null。
     */
    async getChat(userId: string, chatId: string): Promise<LinkChatInfoVO | null> {
      if (!userId || !chatId) return null
      try {
        const res = await getChat({ userId, chatId })
        const body = res.data
        if (body.code !== 200) {
          console.warn('[查询会话] 失败：', body.msg)
          return null
        }
        return body.data ?? null
      } catch (err) {
        console.error('[查询会话] 异常：', err)
        return null
      }
    },

    clear() {
      this.chats = []
      this.loaded = false
    },
  },
})
