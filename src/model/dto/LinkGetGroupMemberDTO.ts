/**
 * 拉取群成员请求参数，对应后端 LinkGetGroupMemberDto。
 * POST /api/group/get-member，按 offset / limit 分页拉取群成员列表。
 */
export interface LinkGetGroupMemberDTO {
  /** 群 ID（会话为群聊时即 conversation.id） */
  groupId: string
  /** 偏移量（从第几个开始，0 起） */
  offset: number
  /** 本次拉取数量 */
  limit: number
}
