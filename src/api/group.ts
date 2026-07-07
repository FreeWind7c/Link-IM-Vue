import request from '@/utils/LinkHttpRequest'
import type { AxiosResponse } from 'axios'
import type { R } from '@/model/common/R'
import type { LinkCreateGroupDTO } from '@/model/dto/LinkCreateGroupDTO'
import type { LinkGetGroupMemberDTO } from '@/model/dto/LinkGetGroupMemberDTO'
import type { LinkJoinGroupDTO } from '@/model/dto/LinkJoinGroupDTO'
import type { LinkRemoveGroupMemberDTO } from '@/model/dto/LinkRemoveGroupMemberDTO'
import type { LinkAddGroupAdministratorDTO } from '@/model/dto/LinkAddGroupAdministratorDTO'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'

/**
 * 创建群聊。POST /api/group/create-group，请求体 LinkCreateGroupDTO。
 * 成功后通常再调 pullChat 刷新会话列表。
 */
export function createGroup(dto: LinkCreateGroupDTO): Promise<AxiosResponse<R>> {
  return request.post('/group/create-group', dto)
}

/**
 * 拉取群成员列表。POST /api/group/get-member，请求体 LinkGetGroupMemberDTO（按 offset/limit 分页）。
 * 返回 data 为 LinkGroupMemberVO[]。
 */
export function getGroupMembers(
  dto: LinkGetGroupMemberDTO,
): Promise<AxiosResponse<R<LinkGroupMemberVO[]>>> {
  return request.post('/group/get-member', dto)
}

/**
 * 加入群聊（邀请成员进群）。POST /api/group/join-group，请求体 LinkJoinGroupDTO。
 * 成功后通常重新拉取群成员列表刷新展示。
 */
export function joinGroup(dto: LinkJoinGroupDTO): Promise<AxiosResponse<R>> {
  return request.post('/group/join-group', dto)
}

/**
 * 移除群成员。POST /api/group/remove-member，请求体 LinkRemoveGroupMemberDTO。
 * 权限：操作人须为群主/管理员；不能移除自己、群主，管理员不能移除其他管理员。
 */
export function removeGroupMembers(
  dto: LinkRemoveGroupMemberDTO,
): Promise<AxiosResponse<R>> {
  return request.post('/group/remove-member', dto)
}

/**
 * 添加群管理员。POST /api/group/add-administrator，请求体 LinkAddGroupAdministratorDTO。
 * 权限：仅群主可添加管理员。
 */
export function addGroupAdministrators(
  dto: LinkAddGroupAdministratorDTO,
): Promise<AxiosResponse<R>> {
  return request.post('/group/add-administrator', dto)
}
