import type { Conversation, FriendRequest } from '@/entity'
import type { LinkChatInfoVO } from '@/model/entity/LinkChatInfoVO'
import type { LinkRTCCall } from '@/model/entity/LinkRTCCall'

/**
 * 聊天页共享上下文：WebSocket 事件处理器（LinkXxxEventHandler）借此读写聊天页状态，
 * 而不直接依赖 Vue 组件。由 useChatController 实现并注入。
 *
 * 只暴露处理器真正需要的状态与操作，保持职责边界清晰：
 *  - 共享响应式状态：conversations、friendRequests、hydratedChats；
 *  - 处理器无法自给自足的控制层操作：滚动、排序、刷新好友/会话列表、取当前用户 id。
 */
export interface ChatContext {
  /** 会话列表（响应式数组，原地增删改） */
  readonly conversations: Conversation[]
  /** 新朋友（好友请求）列表（响应式数组） */
  readonly friendRequests: FriendRequest[]
  /** 已从 IndexedDB 加载过消息的会话（chatId），避免重复 hydrate */
  readonly hydratedChats: Set<string>

  /** 当前选中会话 id（对端 id） */
  readonly activeId: string

  /** 当前登录用户 id（凭据优先，store 兜底） */
  getMyId(): string

  /**
   * 取某群会话内某成员的最新群昵称（列表摘要 "昵称:内容" 用），
   * 成员未加载/非群/取不到时返回 undefined。
   */
  resolveMemberName(convId: string, userId: string): string | undefined

  /** 滚动消息列表到底部 */
  scrollToBottom(): void
  /** 会话栏重新排序（置顶优先、其次时间倒序） */
  sortConversations(): void
  /** 刷新好友列表（联系人） */
  loadFriends(): void
  /** 拉取并刷新会话列表 */
  loadChats(): void
  /**
   * 实时插入/更新单条会话（如被邀请进群推送）：合并落本地会话表后加入聊天栏并重排序。
   * 不会清除其他会话，与整表刷新的 loadChats 区分。
   */
  upsertConversation(vo: LinkChatInfoVO): void | Promise<void>

  /**
   * 确保会话存在于列表中，不存在则从后端查询并插入。
   * 收到消息时如果本地会话列表没有该会话，调用此方法获取会话信息。
   */
  ensureConversation(chatId: string): void | Promise<void>

  /**
   * 收到对端来电（RTCEventType.CALL）：弹出「接受/拒绝」框。
   * 由控制层驱动来电弹窗的显隐与数据。
   */
  onIncomingCall(call: LinkRTCCall): void

  /**
   * 通话结束（收到对端 CANCEL / HANG_UP）：由控制层关闭来电框与通话弹窗。
   */
  onCallEnded(): void

  /**
   * 开关某机器人会话的「AI 正在思考」动画（convId = 会话在列表里的 id）。
   * 提问发出时由控制层置 true，AI 回答到达时由 BOT_MESSAGE 处理器置 false。
   */
  setBotThinking(convId: string, thinking: boolean): void
}
