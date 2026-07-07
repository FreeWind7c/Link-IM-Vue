/**
 * 移除群成员请求参数，对应后端 LinkRemoveGroupMemberDto。
 * POST /api/group/remove-member。
 * 权限：操作人须为群主/管理员；不能移除自己、群主，管理员不能移除其他管理员。
 */
export interface LinkRemoveGroupMemberDTO {
  /** 群 ID */
  groupId: string
  /** 被移除的用户 ID 列表 */
  removedUserId: string[]
  /** 操作人用户 ID */
  operationUserId: string
}
