import { defineStore } from 'pinia'
import { queryFriend } from '@/api/friend'
import type { LinkFriendInfoVO } from '@/model/entity/LinkFriendInfoVO'

/**
 * 好友状态：保存好友列表。登录时预拉取，聊天页据此构建会话。
 */
export const friendStore = defineStore('friend', {
  state: () => ({
    friends: [] as LinkFriendInfoVO[],
    loaded: false, // 是否已成功拉取过
  }),

  actions: {
    /**
     * 拉取好友列表并存入 store。
     * @returns 成功返回列表，失败返回 null。
     */
    async loadFriends(userId: string): Promise<LinkFriendInfoVO[] | null> {
      if (!userId) return null
      try {
        const res = await queryFriend(userId)
        const body = res.data
        if (body.code !== 200) {
          console.warn('[好友列表] 拉取失败：', body.msg)
          return null
        }
        // query-friend 不返回 userNo，归一化成 '' 保证字段一定存在
        this.friends = (body.data ?? []).map((item) => ({
          ...item,
          userNo: item.userNo ?? '',
        }))
        this.loaded = true
        return this.friends
      } catch (err) {
        console.error('[好友列表] 拉取异常：', err)
        return null
      }
    },

    clear() {
      this.friends = []
      this.loaded = false
    },
  },
})
