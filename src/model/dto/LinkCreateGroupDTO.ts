import type { LinkGroupMemberDTO } from './LinkGroupMemberDTO'

/**
 * 创建群聊请求参数，对应后端 LinkCreateGroupDto。
 * POST /api/group/create-group。
 * 注意：members 字段后端拼写为 memebrs（保持与后端一致）。
 */
export interface LinkCreateGroupDTO {
  ownerId: string
  ownerName: string
  /** 群成员列表（后端字段名为 memebrs） */
  memebrs: LinkGroupMemberDTO[]
  /** 来源：固定填 1 */
  source: number
}
