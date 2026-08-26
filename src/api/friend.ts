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
 * 拒绝好友申请。POST /api/friend/reject-petition，请求体包含 id, userId, friendId。
 */
export function rejectFriend(dto: LinkApproveFriendDTO): Promise<AxiosResponse<R>> {
  return request.post('/friend/reject-petition', dto)
}

/**
 * 查询好友列表。POST /api/friend/query-friend，userId 走 query 参数。
 * 返回 data 为 LinkFriendInfoVO[]。
 */
export function queryFriend(userId: string): Promise<AxiosResponse<R<LinkFriendInfoVO[]>>> {
  return request.post('/friend/query-friend', null, { params: { userId } })
}

// ==================== 新增：好友请求列表 ====================

/** 分页请求参数 */
export interface PageRequest {
  /** 游标：上一页最后一条流水的 id */
  cursor?: string
  /** 每页条数，默认20，最大100 */
  limit?: number
}

/** 分页响应 */
export interface Pager<T> {
  nextCursor: string
  hasMore: boolean
  list: T[]
}

/** 好友请求DTO */
export interface LinkFriendRequestDTO {
  userId: string
  page: PageRequest
}

/** 好友请求VO */
export interface LinkFriendRequestVO {
  id: string
  friendId: string
  /** 申请人用户编号（账号），/api/friend/friend-request 返回 */
  friendNo: string
  friendName: string
  friendAvatar: string
  source: number
  /** 0未处理 1已同意 2已拒绝 */
  status: number
}

/**
 * 获取好友请求列表。POST /api/friend/friend-request，请求体 LinkFriendRequestDTO。
 * 返回分页数据 Pager<LinkFriendRequestVO>。
 */
export function getFriendRequests(dto: LinkFriendRequestDTO): Promise<AxiosResponse<R<Pager<LinkFriendRequestVO>>>> {
  return request.post('/friend/friend-request', dto)
}

/** 我的好友请求DTO */
export interface LinkMyFriendDTO {
  userId: string
  page: PageRequest
}

/**
 * 获取我的好友列表。POST /api/friend/my-friend，请求体 LinkMyFriendDTO。
 * 返回分页数据 Pager<LinkFriendInfoVO>。
 */
export function getMyFriends(dto: LinkMyFriendDTO): Promise<AxiosResponse<R<Pager<LinkFriendInfoVO>>>> {
  return request.post('/friend/my-friend', dto)
}

