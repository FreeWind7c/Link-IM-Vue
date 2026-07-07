import type { LinkFriend } from '@/model/entity/LinkFriend'

/**
 * 新朋友（好友请求）列表项（UI 层视图模型）。
 * 在好友信息（LinkFriend）基础上附带本地处理状态与时间。
 */
export interface FriendRequest extends LinkFriend {
  status: 'pending' | 'accepted' | 'rejected'
  time: string
}
