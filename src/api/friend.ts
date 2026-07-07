import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { LinkAddFriendDTO } from '@/model/dto/LinkAddFriendDTO'
import type { LinkApproveFriendDTO } from '@/model/dto/LinkApproveFriendDTO'
import type { LinkFriendInfoVO } from '@/model/entity/LinkFriendInfoVO'

/**
 * 添加好友。POST /api/friend/add-friend，请求体 LinkAddFriendDTO。
 * 无特定返回数据，前端只需弹出 res.data.msg。
 */
export function addFriend(dto: LinkAddFriendDTO): Promise<AxiosResponse<R>> {
  return request.post('/friend/add-friend', dto)
}

/**
 * 同意好友申请。POST /api/friend/approve-petition，请求体 LinkApproveFriendDTO。
 * 同意后后端会给 user 和 friend 各推一条 APPROVE_FRIEND 事件。
 */
export function approveFriend(dto: LinkApproveFriendDTO): Promise<AxiosResponse<R>> {
  return request.post('/friend/approve-petition', dto)
}

/**
 * 查询好友列表。POST /api/friend/query-friend，userId 走 query 参数。
 * 返回 data 为 LinkFriendInfoVO[]。
 */
export function queryFriend(userId: string): Promise<AxiosResponse<R<LinkFriendInfoVO[]>>> {
  return request.post('/friend/query-friend', null, { params: { userId } })
}
