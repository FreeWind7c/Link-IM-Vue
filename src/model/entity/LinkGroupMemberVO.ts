/**
 * 群成员视图对象，对应后端 LinkGroupMemberVo。
 * /api/group/get-member 返回它的列表。
 */
export interface LinkGroupMemberVO {
  /** 成员用户 ID */
  userId: string
  /** 所属群 ID */
  groupId: string
  /** 角色：见 {@link GroupMemberRole}（0=普通成员 1=管理员 2=群主） */
  role: number
  /** 群昵称（无头像时取首字占位） */
  nickname: string
  /** 入群来源 */
  source: number
  /** 邀请人用户 ID */
  inviterUserId: string
  /** 是否永久禁言 */
  foreverSilence: boolean
  /** 禁言截止时间戳（毫秒），0 表示未禁言 */
  noSpeakingUntil: number
}

/**
 * 群成员角色枚举（后端 GroupRoleConstant，数字越小权限越高）。
 */
export const GroupMemberRole = {
  /** 群主（创建者） */
  CREATOR: 1,
  /** 管理员 */
  ADMINISTRATOR: 2,
  /** 普通成员 */
  REGULAR_MEMBER: 3,
} as const

/** 是否为群主或管理员（拥有移除成员等管理权限） */
export function canManageGroup(role: number): boolean {
  return role === GroupMemberRole.CREATOR || role === GroupMemberRole.ADMINISTRATOR
}
