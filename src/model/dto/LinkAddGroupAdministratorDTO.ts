/**
 * 添加群管理员请求参数，对应后端 LinkAddGroupAdministratorDto。
 * POST /api/group/add-administrator。
 * 权限：仅群主可添加管理员。
 */
export interface LinkAddGroupAdministratorDTO {
  /** 群 ID */
  groupId: string
  /** 操作人用户 ID（须为群主） */
  userId: string
  /** 被设为管理员的用户 ID 列表 */
  administratorId: string[]
}
