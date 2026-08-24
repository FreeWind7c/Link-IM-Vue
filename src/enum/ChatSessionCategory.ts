/**
 * 会话分类，对应后端 com.link.im.constants.session.ChatSessionCategoryKeys
 * 与 ChatSession.category / LinkChatSessionVo.category。
 *
 * 决定这条会话发消息时走哪个协议 action：
 *  - BOOT(2)  → EventType.BOT_MESSAGE(1023)，消息体 AIBotMessageDTO；
 *  - 其余     → 群聊 GROUP_MESSAGE(1011) / 单聊 DEFAULT_MESSAGE(1010)，消息体 AbstractMessage。
 *
 * 保持数值与后端严格一致，不要随意改动。
 */
export enum ChatSessionCategory {
  /** 普通用户会话 */
  USER = 0,
  /** 系统会话 */
  SYS = 1,
  /** 机器人（AI）会话 */
  BOOT = 2,
}
