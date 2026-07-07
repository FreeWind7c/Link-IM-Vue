/**
 * 加入群聊（邀请成员进群）请求参数，对应后端 LinkJoinGroupDto。
 * POST /api/group/join-group。
 */
export interface LinkJoinGroupDTO {
  /** 群 ID */
  groupId: string
  /** 被邀请加入的用户 ID 列表 */
  userIds: string[]
  /** 邀请人用户 ID（须为群内成员） */
  inviterUserId: string
  /** 来源：固定填 1（>=1 后端才通过校验） */
  source: number
}
