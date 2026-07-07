/**
 * 移出群成员推送（EventType.REMOVE_GROUP_MEMBER）的 body，对应后端 LinkRemoveGroup。
 * 仅携带被影响的会话 chatId：收到后把该会话置为不可聊天（active=false）。
 */
export interface LinkRemoveGroup {
  chatId: string
}
