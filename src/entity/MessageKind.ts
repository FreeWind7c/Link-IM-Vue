/**
 * 消息气泡的展示类型（UI 层视图模型）。
 * 与业务消息类型 MessageType（文本 1001、图片 1002…）区分：
 * MessageKind 只关心「怎么渲染」，由 kindOfType(MessageType) 映射而来。
 * notice 为群通知（无气泡、居中展示），如成员加入/退出群。
 * system 为系统消息（同样无气泡、居中展示），如「xx领取了我的红包」，
 * 与 notice 的区别只在数据来源：notice 来自 NOTICE_MESSAGE，system 来自 SYSTEM_MESSAGE + action。
 * rtc 为通话记录（音视频通话结束后的那条消息），气泡内展示图标 + 未接通/已拒绝/通话时长。
 * redpack 为红包封面（红色卡片气泡），展示祝福语 + 状态，点击查看详情 / 领取。
 */
export type MessageKind = 'text' | 'image' | 'video' | 'file' | 'notice' | 'system' | 'rtc' | 'redpack'
