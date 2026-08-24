/**
 * 机器人（AI）消息数据体基类，对应后端 com.link.im.entity.base.BaseBotData（无字段）。
 *
 * 与 LinkData 的区别：LinkData 是普通聊天消息（AbstractMessage.data）的数据体；
 * BaseBotData 是机器人消息（AIBotMessageDTO.data）的数据体。两者都走 JSON 对象嵌套，
 * 但字段结构不同（机器人侧是 question + media，不带 mentions/quote）。
 */
export abstract class BaseBotData {}
