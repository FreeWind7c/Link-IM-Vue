/**
 * 消息气泡的展示类型（UI 层视图模型）。
 * 与业务消息类型 MessageType（文本 1001、图片 1002…）区分：
 * MessageKind 只关心「怎么渲染」，由 kindOfType(MessageType) 映射而来。
 * notice 为系统通知（无气泡、居中展示），如成员加入/退出群。
 */
export type MessageKind = 'text' | 'image' | 'video' | 'file' | 'notice'
