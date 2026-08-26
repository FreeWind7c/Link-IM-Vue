import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { tcpClient, ackResender } from '@/tcp/client'
import { purgeLocalData } from '@/tcp/forceOffline'
import { searchUser } from '@/api/user'
import { getMyselfWallet, initWallet, topUpWallet } from '@/api/wallet'
import { buildTopUpDTO } from '@/model/dto/LinkWalletTopUpDTO'
import { sendPacket, getRedPacket, grabPacket } from '@/api/redPacket'
import { PacketType } from '@/model/dto/LinkSendPacketDTO'
import { flowToRecord, toAmount } from '@/utils/wallet'
import { md5 } from '@/utils/md5'
import { addFriend as addFriendApi, approveFriend } from '@/api/friend'
import { createChat, reportSession, getChat } from '@/api/chat'
import { createGroup, getGroupMembers, joinGroup, removeGroupMembers, addGroupAdministrators } from '@/api/group'
import { pullMessage, completeMessage } from '@/api/message'
import { uploadOss } from '@/api/oss'
import type { LinkReportSessionDTO } from '@/model/dto/LinkReportSessionDTO'
import type { LinkPullMessageDTO } from '@/model/dto/LinkPullMessageDTO'
import type { UserInfo } from '@/model/entity/UserInfo'
import type { LinkChatInfoVO } from '@/model/entity/LinkChatInfoVO'
import type { LinkFriendInfoVO } from '@/model/entity/LinkFriendInfoVO'
import type { LinkGroupMemberDTO } from '@/model/dto/LinkGroupMemberDTO'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'
import type { LinkMyselfWalletInfoVO } from '@/model/entity/LinkMyselfWalletInfoVO'
import type { LinkRedPacketVO } from '@/model/entity/LinkRedPacketVO'
import { canManageGroup, GroupMemberRole } from '@/model/entity/LinkGroupMemberVO'
import { LinkFriendSource } from '@/model/enum/LinkFriendSource'
import { EventType, encodePackJson } from '@/tcp/protocol'
import { sendForward, buildForwardMessage, type LinkSingleForward } from '@/tcp/forward'
import { getAuthCredentials } from '@/tcp/auth'
import { userStore } from '@/store/user'
import { friendStore } from '@/store/friend'
import { chatStore } from '@/store/chat'
import {
  AbstractMessage,
  LinkDefaultMessage,
  LinkGroupMessage,
  AIBotMessageDTO,
  BotSenderType,
} from '@/model/message'
import {
  LinkData,
  LinkImageData,
  LinkTextData,
  LinkVideoData,
  LinkFileData,
  LinkQuote,
  BotQuestionData,
  BotAttachmentData,
  BotAttachmentType,
  type LinkMention,
} from '@/model/data'
import { MessageType } from '@/enum/MessageType'
import { ChatSessionCategory } from '@/enum/ChatSessionCategory'
import { appendMessage, loadMessagesByChat, type StoredMessage } from '@/tcp/messageStore'
import {
  getAllSessions,
  getSession,
  putSession,
  putSessions,
  patchSession,
  type StoredSession,
} from '@/tcp/sessionStore'
import type {
  Conversation,
  FriendRequest,
  MediaPayload,
  Message,
  MessageKind,
  MessageQuote,
  Notification,
  PendingMedia,
  WalletRecord,
} from '@/entity'
import {
  avatarChar,
  colorOf,
  formatTime,
  genMessageId,
  isQuotableType,
  canGrabRedPack,
  redPackSummaryOfRaw,
  nextMsgId,
  nowTime,
  readImageSize,
  sortMessagesBySeq,
  summaryOf,
  noticeSummaryOf,
  systemSummaryOfRaw,
  renderMentionText,
  rtcSummaryOfRaw,
  toUiMessage,
  unreadOf,
  voToSession,
  voToStored,
  mergeServerSession,
} from '@/utils/chat'
import { createEventHandlers, type ChatContext } from '@/tcp/handler'
import { globalMessageHandler } from '@/tcp/globalMessageHandler'
import { applyRedPacketGrab } from '@/tcp/redPacketGrab'
import type { LinkRTCCall } from '@/model/entity/LinkRTCCall'

/** 当前选中会话的本地存储 key（刷新后恢复用） */
export const ACTIVE_CONV_KEY = 'activeConvId'

/** 当前选中主导航页签的本地存储 key（刷新后恢复用） */
export const ACTIVE_NAV_TAB_KEY = 'activeNavTab'

/** 单次拉取的聊天记录条数 */
const HISTORY_LIMIT = 50

/**
 * 聊天页主控制器。
 *
 * 持有聊天页全部响应式状态与业务逻辑，并实现 {@link ChatContext} 注入给
 * WebSocket 事件处理器（LinkXxxEventHandler）。ChatView.vue 仅负责把这里
 * 返回的状态/方法绑定到各展示组件，自身不含业务逻辑。
 */
export function useChatController() {
  const router = useRouter()
  const store = userStore()
  const friend = friendStore()
  const chat = chatStore()

  // ---------- 当前用户 ----------
  // name：昵称（侧栏 + 个人信息展示）；avatar：占位字符（消息气泡/侧栏无图时用昵称首字）；
  // avatarUrl：真实头像 URL（个人信息展示用）；userNo：用户编号（个人信息展示 + 复制）。
  const currentUser = reactive({
    name: '我',
    avatar: '我',
    avatarUrl: '',
    userNo: '',
    status: '在线',
  })

  // 用 store 里的登录用户信息回填当前用户（昵称、头像、userNo）
  function syncCurrentUser() {
    const info = store.userInfo
    if (!info) return
    currentUser.name = info.nickName || '我'
    currentUser.avatar = (info.nickName || '我').charAt(0)
    currentUser.avatarUrl = info.avatar || ''
    currentUser.userNo = info.userNo || ''
  }
  syncCurrentUser()

  // ---------- 会话列表 ----------
  // 会话列表（由好友列表动态构建，初始为空）
  const conversations = reactive<Conversation[]>([])

  const activeId = ref('')
  const search = ref('')

  // ---------- 输入与媒体 ----------
  // 文本输入改为 contenteditable（MentionInput，支持 @ 原子块），不再持有字符串草稿。
  // composerRef 指向 ChatComposer 实例（暴露 serialize/clear/focus）；
  // composerEmpty 由输入框上报的空↔非空状态驱动发送按钮禁用。
  const composerRef = ref<{
    serialize: () => { content: string; mentions: LinkMention[]; mentionAll: boolean }
    clear: () => void
    focus: () => void
    insertText: (s: string) => void
  } | null>(null)
  const composerEmpty = ref(true)
  const messageListRef = ref<HTMLElement | null>(null)
  const showNotifications = ref(false)
  const showEmoji = ref(false)
  const fileInputRef = ref<HTMLInputElement | null>(null)
  const imageInputRef = ref<HTMLInputElement | null>(null)
  const videoInputRef = ref<HTMLInputElement | null>(null)

  const pendingImages = ref<PendingMedia[]>([])

  // ---------- 引用消息（回复） ----------
  // 当前正在引用回复的目标消息快照（点消息「引用」入口后置上，发送后/取消后清空）。
  // 存成 MessageQuote：既是输入区引用预览的数据源，也是发送时 quote 定位字段的来源。
  const replyTarget = ref<MessageQuote | null>(null)

  // ---------- 转发（多选） ----------
  // 是否处于「转发多选」模式：右键消息选「转发」后进入，气泡显示勾选框、底部出现转发工具条。
  const forwardMode = ref(false)
  // 已勾选待转发的消息本地 id 集合（Message.id，UI 层唯一）。
  const forwardSelectedIds = ref<Set<number>>(new Set())
  // 选接收者弹窗开关 + 已选接收者会话 id（Conversation.id）+ 发送中标记。
  const showForwardPick = ref(false)
  const forwardTargetIds = ref<string[]>([])
  const forwarding = ref(false)
  // 已勾选的消息数量（模板显示「已选 N 条」用）。
  const forwardSelectedCount = computed(() => forwardSelectedIds.value.size)

  // 表情面板候选
  const emojis = ['😀', '😂', '😊', '😍', '🤔', '👍', '🎉', '❤️', '🙏', '😭', '😎', '🔥', '✅', '💯', '👏', '🚀']

  // 记录每个会话「对方正在输入」状态（key = 好友 userId）；
  // 机器人会话里复用成「AI 正在思考」的三点动画，从提问发出起亮到回答落地
  const typingMap = reactive<Record<string, boolean>>({})

  /**
   * 机器人思考动画的兜底定时器（key = 会话 id）。
   *
   * 正常路径由 AI 回答（BOT_MESSAGE senderType=2）关掉动画，但后端异常/大模型超时时
   * 那条回答可能永远不来，动画就会一直转。这里加超时自动收，免得界面卡在「思考中」。
   */
  const botThinkingTimers = new Map<string, ReturnType<typeof setTimeout>>()
  /** 思考动画最长挂多久（毫秒）——大模型回答通常几秒到十几秒，留足余量 */
  const BOT_THINKING_TIMEOUT = 60_000

  /** 开关某会话的「AI 正在思考」动画。开启时挂兜底定时器，关闭时一并清掉。 */
  function setBotThinking(convId: string, thinking: boolean) {
    const timer = botThinkingTimers.get(convId)
    if (timer) {
      clearTimeout(timer)
      botThinkingTimers.delete(convId)
    }
    typingMap[convId] = thinking
    if (!thinking) return
    // 动画那行是新插入的 DOM，插完再滚一次，否则它露在可视区外面
    void scrollToBottom()
    botThinkingTimers.set(
      convId,
      setTimeout(() => {
        typingMap[convId] = false
        botThinkingTimers.delete(convId)
      }, BOT_THINKING_TIMEOUT),
    )
  }

  // 自动回复语料
  const notifications = reactive<Notification[]>([
    { id: 1, text: '张工 给你发送了一条消息', time: '2 分钟前', unread: true },
    { id: 2, text: '设计组 有 2 条新消息', time: '8 分钟前', unread: true },
    { id: 3, text: '系统：你的密码将于 30 天后过期', time: '1 小时前', unread: false },
  ])

  const unreadNotifications = computed(() => notifications.filter((n) => n.unread).length)

  // 是否有待发送媒体仍在上传中（上传期间禁用发送按钮）
  const hasUploadingMedia = computed(() => pendingImages.value.some((m) => m.uploading))

  // 发送按钮是否禁用：会话不可聊天，或没有任何可发送内容（文字 + 媒体都空），或仍有媒体在上传中
  const sendDisabled = computed(
    () =>
      composerDisabled.value ||
      (composerEmpty.value && pendingImages.value.length === 0) ||
      hasUploadingMedia.value,
  )

  const filteredConversations = computed(() => {
    const kw = search.value.trim().toLowerCase()
    if (!kw) return conversations
    return conversations.filter(
      (c) => c.name.toLowerCase().includes(kw) || c.lastMsgSummary.toLowerCase().includes(kw),
    )
  })

  const emptyConversation: Conversation = {
    id: '',
    chatId: '',
    type: 0,
    name: '',
    avatar: '',
    color: '#6366f1',
    lastMsgSummary: '',
    time: '',
    unread: 0,
    online: false,
    lastReadSeq: 0,
    lastMsgSeq: 0,
    active: true,
    messages: [],
  }

  // 未选中任何会话时返回空会话（聊天区显示空状态），不再回退到第一个会话
  const activeConversation = computed(
    () => conversations.find((c) => c.id === activeId.value) ?? emptyConversation,
  )

  // 是否已选中某个会话（用于聊天区在未选中时显示空状态占位）
  const hasActiveConversation = computed(
    () => !!activeId.value && conversations.some((c) => c.id === activeId.value),
  )

  // 当前会话是否不可聊天（active === false，如被移出群）：禁用输入区、发送、上传
  const composerDisabled = computed(() => activeConversation.value.active === false)

  // ---------- 当前用户 id ----------
  function getMyId(): string {
    return getAuthCredentials()?.userId ?? store.userId ?? ''
  }

  // ---------- @ 提及：群成员（浮层候选 + 渲染取最新昵称） ----------
  // 按群 id（会话 id）缓存成员列表，供 @ 浮层候选与气泡渲染取最新昵称。
  // 与群信息抽屉的 groupMembers（首屏 14 条）分开：这里 limit 调大，覆盖 @ 全量搜索。
  const mentionMembersCache = reactive<Record<string, LinkGroupMemberVO[]>>({})
  const MENTION_MEMBER_LIMIT = 200

  // 当前会话（群聊）的成员列表，供 ChatComposer 的 @ 浮层（排除自己，不能 @自己）
  const mentionMembers = computed<LinkGroupMemberVO[]>(() => {
    const conv = activeConversation.value
    if (!conv.isGroup) return []
    const myId = getMyId()
    return (mentionMembersCache[conv.id] ?? []).filter((m) => m.userId !== myId)
  })

  // 当前用户在当前会话是否可 @全体（群主/管理员）：从缓存成员表取自己的角色
  const canMentionAll = computed(() => {
    const conv = activeConversation.value
    if (!conv.isGroup) return false
    const myId = getMyId()
    const me = (mentionMembersCache[conv.id] ?? []).find((m) => m.userId === myId)
    return me ? canManageGroup(me.role) : false
  })

  // 取某会话内某 userId 的最新群昵称（渲染 @块优先用它，拉不到再回退快照/uid）
  function memberNameOf(convId: string, userId: string): string | undefined {
    return (mentionMembersCache[convId] ?? []).find((m) => m.userId === userId)?.nickname
  }

  /**
   * 按 userId 解析展示昵称——系统消息文案（「xx领取了我的红包」）、@块、引用条共用。
   *
   * 后端没有「按 userId 查用户」的接口，所以走本地多级兜底，逐级放宽：
   *  1. 本人           → 登录昵称
   *  2. 本会话群成员    → 群昵称（最准，群内改过备注也认）
   *  3. 好友列表       → 备注优先、其次好友昵称
   *  4. 会话列表       → 单聊会话标题（对端昵称）
   *  5. 其它群的成员缓存 → 同一个人可能已在别的群里缓存过
   * 全都命中不了才返回 undefined，由调用方兜底成中性称呼——不要把 userId 直接暴给用户看。
   */
  function resolveUserName(convId: string, userId: string): string | undefined {
    if (!userId) return undefined

    // 1. 本人
    if (userId === getMyId()) return store.userInfo?.nickName || '我'

    // 2. 当前会话的群成员昵称
    const inConv = memberNameOf(convId, userId)
    if (inConv) return inConv

    // 3. 好友备注 / 昵称
    const f = friend.friends.find((x) => x.userId === userId)
    if (f?.remark || f?.nickname) return f.remark || f.nickname

    // 4. 单聊会话标题（对端昵称）
    const single = conversations.find((c) => !c.isGroup && c.id === userId)
    if (single?.name) return single.name

    // 5. 其它群缓存里捞一把（同一个人在多个群时能命中）
    for (const list of Object.values(mentionMembersCache)) {
      const hit = list.find((m) => m.userId === userId)?.nickname
      if (hit) return hit
    }

    return undefined
  }

  // 确保某群会话的成员列表已加载（进群会话时懒加载，缓存后不重复拉）
  async function ensureMentionMembers(groupId: string) {
    if (!groupId || mentionMembersCache[groupId]) return
    try {
      const res = await getGroupMembers({ groupId, offset: 0, limit: MENTION_MEMBER_LIMIT })
      const body = res.data
      if (body.code === 200) {
        mentionMembersCache[groupId] = body.data ?? []
      }
    } catch (err) {
      console.warn('[@提及] 群成员拉取失败：', err)
    }
  }

  // 点击气泡里的 @块：跳成员资料/发起会话（现有交互暂未提供成员资料页，先给占位提示）
  function onMentionClick(userId: string) {
    const name = memberNameOf(activeConversation.value.id, userId) || userId
    message.info(`查看 ${name} 的资料（功能待接入）`)
  }

  // ---------- 会话进入/离开/上报 ----------

  // 点击会话：仅切换当前会话 id，进入/离开的具体处理交给 activeId 的 watcher 统一做，
  // 避免「标记已读、上报、加载历史」逻辑散落多处。
  function selectConversation(id: string) {
    if (id === activeId.value) return
    activeId.value = id
  }

  // 进入会话：清未读并把已读位点推进到最新 seq，落本地会话表，
  // 同时把已读位点上报后端（不只在离开时上报，避免「只有一个会话、从不切换」时后端位点永不推进）。
  //
  // 进会话：推进已读位点、清未读红点，但【保留本地 conv.atList】作为浮动按钮的数据源。
  // atList 只由「点浮动按钮」逐条消费（-1），减到 0 按钮消失，不在进会话时清空。
  // 服务端 atList 仍随 report-session 清空（后端权威），本地这份是前端交互态。
  async function enterConversation(conv: Conversation) {
    // 注意：不在这里提前标记 hydrate，让 hydrateConversation 自己管理
    // 如果提前标记，hydrateConversation 会因为已标记而跳过加载

    conv.lastReadSeq = conv.lastMsgSeq
    conv.unread = 0
    await patchSession(conv.chatId, {
      lastReadSeq: conv.lastReadSeq,
      unreadCount: 0,
    })
    // 上报已读（服务端清未读；服务端 atList 也会清，本地这份保留给浮动按钮消费）
    reportRead(conv)
    // 群会话：懒加载成员列表，供 @ 浮层与气泡取最新昵称
    if (conv.isGroup) void ensureMentionMembers(conv.id)
    await hydrateConversation(conv)
    scrollToBottom()
  }

  // ---------- @我 浮动跳转（依次跳到未读 @我 的消息） ----------
  // 数据源就是当前会话的 conv.atList（收到 @我 时追加 seq、最多 10 条）。
  // 进会话不清空它，点浮动按钮消费一条（-1）并落库，减到 0 按钮消失。
  // 浮动按钮当前高亮的消息本地 id（气泡据此加高亮样式）
  const highlightMsgId = ref<number | null>(null)
  let highlightTimer: ReturnType<typeof setTimeout> | null = null

  // 是否展示「有人@我」浮动按钮（当前会话 atList 还有未消费的 @我 seq 时）
  const showAtJump = computed(() => (activeConversation.value.atList?.length ?? 0) > 0)

  // 点浮动按钮：跳到 atList 中 seq 最大（最新）的一条 @我 消息并高亮，然后把它移除并落库。
  // 每点一次少一条（从最新往旧走），atList 清空后浮动按钮自动消失。
  // 目标消息不在已加载范围时，用 completeMessage 按 seq 区间补齐再定位（不新增接口）。
  async function jumpNextAt() {
    const conv = activeConversation.value
    const list = conv.atList ?? []
    if (!list.length) return
    // atList 升序存储，取末尾即最大 seq（最新一条）
    const seq = list[list.length - 1]!

    let target = conv.messages.find((m) => m.seq === seq)
    if (!target) {
      // 目标 seq 未加载：按区间补齐（from 取比 seq 小 1，to 取 seq），再从本地消息表定位
      await fetchAtMessage(conv, seq)
      target = conv.messages.find((m) => m.seq === seq)
    }
    if (!target) {
      message.info('该 @消息暂时无法定位')
      return
    }
    // 消费掉这一条（-1）并落库，保证刷新后不回跳
    conv.atList = list.slice(0, -1)
    void patchSession(conv.chatId, { atList: conv.atList })
    highlightMessage(target.id)
  }

  // 补齐某条 @我 消息（按 seq 区间拉 completeMessage，落库并插入气泡）
  async function fetchAtMessage(conv: Conversation, seq: number) {
    if (!conv.chatId) return
    try {
      const sessionType = conv.isGroup ? 2 : 1
      const dto = { chatId: conv.chatId, sessionType, from: Math.max(0, seq - 1), to: seq } as {
        chatId: string
        sessionType: number
        from: number
        to: number
        userId?: string
      }
      if (conv.isGroup) dto.userId = getMyId()
      const res = await completeMessage(dto)
      const body = res.data
      if (body.code !== 200) return
      const myId = getMyId()
      const existing = new Set(conv.messages.map((m) => m.backendId).filter(Boolean))
      let nextId = conv.messages.length ? Math.max(...conv.messages.map((m) => m.id)) + 1 : 1
      for (const vo of (body.data ?? []).filter((v) => v?.id).sort((a, b) => a.seq - b.seq)) {
        const record = voToStored(vo, myId)
        await appendMessage(record)
        if (!existing.has(record.id)) conv.messages.push(toUiMessage(record, nextId++))
      }
      conv.messages.sort((a, b) => a.id - b.id)
    } catch (err) {
      console.warn('[@我跳转] 补齐消息失败：', err)
    }
  }

  // 滚到并高亮某条消息（本地 id）；高亮 2s 后自动消失
  function highlightMessage(msgId: number) {
    void nextTick(() => {
      const el = messageListRef.value?.querySelector(`[data-msg-id="${msgId}"]`)
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
    highlightMsgId.value = msgId
    if (highlightTimer) clearTimeout(highlightTimer)
    highlightTimer = setTimeout(() => {
      highlightMsgId.value = null
      highlightTimer = null
    }, 2000)
  }

  // ---------- 引用跳转（点击引用条跳到被引用的原消息） ----------
  // 以目标 seq 为中心，各取 N 条上下文补齐（不新增接口，复用 complete-message 区间拉取）
  const QUOTE_CONTEXT_SPAN = 10

  /**
   * 补齐被引用消息及其前后若干条上下文（按 seq 区间拉 complete-message，落库并插入气泡）。
   * 返回目标 seq 对应的 VO 是否存在（不存在 = 原消息已撤回/删除）。
   * 插入后按 seq 重排气泡，保证补进来的旧消息落到正确位置（不是堆到末尾）。
   */
  async function fetchQuoteContext(conv: Conversation, seq: number): Promise<boolean> {
    if (!conv.chatId) return false
    try {
      const sessionType = conv.isGroup ? 2 : 1
      const dto = {
        chatId: conv.chatId,
        sessionType,
        from: Math.max(0, seq - QUOTE_CONTEXT_SPAN - 1),
        to: seq + QUOTE_CONTEXT_SPAN,
      } as { chatId: string; sessionType: number; from: number; to: number; userId?: string }
      if (conv.isGroup) dto.userId = getMyId()
      const res = await completeMessage(dto)
      const body = res.data
      if (body.code !== 200) return false
      const list = (body.data ?? []).filter((v) => v?.id)
      const myId = getMyId()
      const existing = new Set(conv.messages.map((m) => m.backendId).filter(Boolean))
      let nextId = conv.messages.length ? Math.max(...conv.messages.map((m) => m.id)) + 1 : 1
      for (const vo of list.sort((a, b) => a.seq - b.seq)) {
        const record = voToStored(vo, myId)
        await appendMessage(record)
        if (!existing.has(record.id)) conv.messages.push(toUiMessage(record, nextId++))
      }
      // 补进来的是旧消息（seq 更小），按 seq 重排，让它落到应有位置；pending（无 seq）仍在末尾
      sortMessagesBySeq(conv)
      // 目标 seq 是否真的存在（后端返回里能找到）——找不到即原消息已撤回/删除
      return list.some((v) => v.seq === seq)
    } catch (err) {
      console.warn('[引用跳转] 补齐上下文失败：', err)
      return false
    }
  }

  /**
   * 点击引用条：跳到被引用的原消息并高亮闪一下。定位统一用 quote.seq + quote.chatId。
   *  - 原消息已在已加载列表（按 seq 找得到）：直接滚动高亮；
   *  - 不在已加载区间：按 seq 拉取前后若干条，渲染后再定位高亮；
   *  - 原消息已被撤回/删除（拉取时查不到）：提示「原消息已撤回」，不跳转。
   */
  async function jumpToQuote(quote: MessageQuote) {
    if (!quote?.chatId || typeof quote.seq !== 'number') return
    // 按 chatId 归属会话；正常引用都在当前会话内，跨会话时先切换过去再定位
    const conv = conversations.find((c) => c.chatId === quote.chatId)
    if (!conv) {
      message.info('原会话不可用')
      return
    }
    if (conv.id !== activeId.value) {
      selectConversation(conv.id)
      // 切换会话会触发 enterConversation 异步 hydrate，等一拍再定位
      await nextTick()
    }

    // 1. 已加载列表里按 seq 找得到：直接定位高亮
    let target = conv.messages.find((m) => m.seq === quote.seq)
    if (target) {
      highlightMessage(target.id)
      return
    }

    // 2. 不在已加载区间：按 seq 区间补齐上下文，再定位
    const exists = await fetchQuoteContext(conv, quote.seq)
    if (!exists) {
      // 后端查不到该 seq（或已撤回/删除）
      message.info('原消息已撤回')
      return
    }
    target = conv.messages.find((m) => m.seq === quote.seq)
    if (!target) {
      message.info('原消息已撤回')
      return
    }
    highlightMessage(target.id)
  }

  // 上报已读位点给后端（/chat/report-session），用于服务端清未读/做已读回执。
  // 进入会话、离开会话时调用（正常异步请求）。
  function reportRead(conv: Conversation) {
    const myId = store.userId
    if (!myId || !conv.chatId) return
    reportSession({ userId: myId, chatId: conv.chatId, lastReadSeq: conv.lastReadSeq }).catch(
      (err) => console.warn('[会话上报] 失败：', err),
    )
  }

  // 关闭浏览器/刷新/登出时上报当前会话已读位点。
  // 这些时机普通 axios 异步请求可能随页面卸载被中断，故用 keepalive fetch（请求会被浏览器
  // 继续发完）；又因鉴权走自定义请求头（token / IM-Internal-Request），无法用 sendBeacon（不支持自定义头）。
  function reportReadOnExit(conv: Conversation | undefined) {
    const myId = store.userId
    if (!conv || !myId || !conv.chatId) return
    const body: LinkReportSessionDTO = {
      userId: myId,
      chatId: conv.chatId,
      lastReadSeq: conv.lastReadSeq,
    }
    try {
      void fetch('/api/chat/report-session', {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + `${store.token}`,
        },
        body: JSON.stringify(body),
      })
    } catch (err) {
      console.warn('[会话上报-退出] 失败：', err)
    }
  }

  // 离开会话：把该会话已读位点上报后端
  function leaveConversation(conv: Conversation) {
    reportRead(conv)
  }

  // ---------- 滚动 ----------
  async function scrollToBottom() {
    await nextTick()
    const el = messageListRef.value
    if (el) el.scrollTop = el.scrollHeight
  }

  // ---------- 发送消息 ----------
  function pushMyMessage(
    conv: Conversation,
    text: string,
    kind: MessageKind = 'text',
    media?: MediaPayload,
    mention?: { mentions: LinkMention[]; mentionAll: boolean },
    quote?: MessageQuote | null,
  ) {
    // 先生成后端消息 ID，UI 消息与 ACK 重发表共用同一个 ID，便于发送失败时回写状态
    const backendId = genMessageId()
    // 业务消息类型（MessageType）：文本=1001、图片=1002、视频=1003、文件=1005
    const type =
      kind === 'image'
        ? MessageType.IMAGE_MESSAGE
        : kind === 'video'
          ? MessageType.VIDEO_MESSAGE
          : kind === 'file'
            ? MessageType.FILE_MESSAGE
            : MessageType.TEXT_MESSAGE
    conv.messages.push({
      id: nextMsgId(conv),
      backendId,
      fromMe: true,
      sndId: getMyId(),
      type,
      text,
      imageUrl: kind === 'image' ? media?.url : undefined,
      imageUrls: kind === 'image' ? media?.urls : undefined,
      imageWidth: media?.width,
      imageHeight: media?.height,
      videoUrl: kind === 'video' ? media?.url : undefined,
      fileUrl: kind === 'file' ? media?.url : undefined,
      fileName: kind === 'file' ? media?.fileName : undefined,
      fileSuffix: kind === 'file' ? media?.suffix : undefined,
      fileSize: kind === 'file' ? media?.size : undefined,
      mentions: mention?.mentions,
      mentionAll: mention?.mentionAll,
      // 本地乐观回显引用条：后端会补全同样的快照再下发，这里先用发起引用时构建的快照展示
      quote: quote ?? undefined,
      time: nowTime(),
      kind,
      status: 'sent',
    })
    // 列表摘要：文本消息把 {@uid}/{@all} 占位符还原成 @昵称（最新群昵称优先、mentions 快照兜底），
    // 其余类型走通用摘要
    conv.lastMsgSummary =
      kind === 'text'
        ? renderMentionText(text, {
            resolveName: (uid) => memberNameOf(conv.id, uid),
            snapshots: mention?.mentions,
          })
        : summaryOf(kind, text)
    // 自己发的消息：群摘要不加发送者前缀（lastMsgFromMe=true）
    conv.lastMsgFromMe = true
    conv.lastMsgSndName = undefined
    conv.lastMsgHasMention = !!(mention && (mention.mentions.length > 0 || mention.mentionAll))
    conv.time = nowTime()
    scrollToBottom()

    // 按 PackData 结构打包发送给后端
    sendToBackend(conv, backendId, text, kind, media, mention, quote)
  }

  // 将业务消息构建成后端的消息结构，打包成 PackData 通过 WebSocket 发往后端。
  // 普通会话构建 AbstractMessage（data 为 LinkData 对象）；机器人会话（category=2）
  // 构建 AIBotMessageDTO（data 为 BotQuestionData 对象）。
  function sendToBackend(
    conv: Conversation,
    backendId: string,
    text: string,
    kind: MessageKind,
    media?: MediaPayload,
    mention?: { mentions: LinkMention[]; mentionAll: boolean },
    quote?: MessageQuote | null,
  ) {
    // 机器人会话（category=2）→ BOT_MESSAGE，群聊 → GROUP_MESSAGE，单聊 → DEFAULT_MESSAGE
    const isBoot = conv.category === ChatSessionCategory.BOOT
    const action = isBoot
      ? EventType.BOT_MESSAGE
      : conv.isGroup
        ? EventType.GROUP_MESSAGE
        : EventType.DEFAULT_MESSAGE

    const cred = getAuthCredentials()
    // 业务消息类型（MessageType）：文本=1001、图片=1002、视频=1003、文件=1005
    const msgType =
      kind === 'image'
        ? MessageType.IMAGE_MESSAGE
        : kind === 'video'
          ? MessageType.VIDEO_MESSAGE
          : kind === 'file'
            ? MessageType.FILE_MESSAGE
            : MessageType.TEXT_MESSAGE
    const sndId = cred?.userId ?? ''
    const timestamp = Date.now()

    // 1~2. 构建消息体：机器人会话用 AIBotMessageDTO，其余用 AbstractMessage 子类
    let msg: AbstractMessage | AIBotMessageDTO
    if (isBoot) {
      // 机器人消息：data 统一包装成 BotQuestionData 对象，走 JSON 对象嵌套
      //（后端 AIBotMessageDTO.data 字段类型是 BaseBotData）。文本与附件是同一个数据体，
      // 区别只在 media 有没有值——附件列表在 media 数组里，提问文本始终在 question 里。
      // 机器人会话不支持 @提及与引用，故 mention/quote 忽略。
      let botAttachments: BotAttachmentData[] | undefined
      if (kind === 'image' || kind === 'video' || kind === 'file') {
        const urls = media?.urls?.length ? media.urls : media?.url ? [media.url] : []
        const attachmentType =
          kind === 'image'
            ? BotAttachmentType.IMAGE
            : kind === 'video'
              ? BotAttachmentType.VIDEO
              : BotAttachmentType.FILE
        // 将每个 URL 转换为独立的附件对象
        botAttachments = urls.map((url) => new BotAttachmentData(attachmentType, url))
      }
      const botData = new BotQuestionData(text, botAttachments)

      const bot = new AIBotMessageDTO()
      bot.id = backendId
      bot.seq = 0 // 序列号由后端分配
      // 上行一律是用户提问；文本还是媒体由 data.media 有没有值表达，消息体上没有 type
      bot.senderType = BotSenderType.USER
      bot.chatId = conv.chatId // 会话 ID（LinkChatInfoVO.chatId），不是对端用户 ID
      bot.sndId = sndId
      bot.rcvId = conv.id
      bot.data = botData
      bot.timestamp = timestamp
      msg = bot
      // 提问已发出，AI 那边开始算：亮起「正在思考」三点动画，等回答到达再收
      setBotThinking(conv.id, true)
    } else {
      // 普通消息数据体（LinkData 子类），后端字段类型是 BaseData，走对象嵌套
      const data: LinkData =
        kind === 'image'
          ? new LinkImageData(media?.url ?? '', media?.width ?? 0, media?.height ?? 0)
          : kind === 'video'
            ? new LinkVideoData(media?.url ?? '')
            : kind === 'file'
              ? new LinkFileData(media?.url ?? '', media?.fileName ?? '', media?.suffix ?? '', media?.size ?? 0)
              : new LinkTextData(text, mention?.mentions ?? [], mention?.mentionAll ?? false)

      // 群聊用 LinkGroupMessage，单聊用 LinkDefaultMessage
      const normal: AbstractMessage = conv.isGroup ? new LinkGroupMessage() : new LinkDefaultMessage()
      normal.id = backendId
      normal.seq = 0 // 序列号由后端分配
      normal.type = msgType
      normal.chatId = conv.chatId // 会话 ID（LinkChatInfoVO.chatId），不是对端用户 ID
      normal.sndId = sndId
      normal.rcvId = conv.id
      normal.state = 0
      normal.data = data
      normal.timestamp = timestamp
      // 引用消息：只传定位字段（msgId/seq/chatId），内容快照后端补全。null 表示普通消息不带引用。
      normal.quote = quote ? new LinkQuote(quote.msgId, quote.seq, quote.chatId) : null
      msg = normal
    }

    // 自己发出的消息也入消息队列（IndexedDB），保证刷新后历史不丢、与收端展示一致。
    // 本地气泡渲染与协议无关，机器人消息与普通消息一视同仁。
    void appendMessage({
      id: backendId,
      chatId: conv.chatId,
      seq: 0,
      type: msgType,
      sndId,
      rcvId: conv.id,
      state: 0,
      kind,
      text,
      imageUrl: kind === 'image' ? media?.url : undefined,
      imageUrls: kind === 'image' ? media?.urls : undefined,
      imageWidth: media?.width,
      imageHeight: media?.height,
      videoUrl: kind === 'video' ? media?.url : undefined,
      fileUrl: kind === 'file' ? media?.url : undefined,
      fileName: kind === 'file' ? media?.fileName : undefined,
      fileSuffix: kind === 'file' ? media?.suffix : undefined,
      fileSize: kind === 'file' ? media?.size : undefined,
      mentions: mention?.mentions,
      mentionAll: mention?.mentionAll,
      // 引用条本地快照（发起引用时构建），刷新后仍能展示；后端下发的快照也一致
      quote: quote ?? undefined,
      timestamp,
      fromMe: true,
    })

    // 3. body 即消息体（AbstractMessage / AIBotMessageDTO）的 JSON，按 PackData 打包
    const frame = encodePackJson(action, msg)

    // 4. 可靠发送：先把消息入库（ACK 待确认表），再真正发往后端。
    //    收到后端 ACK 前由全局定时器按 {消息ID, 重发次数, 下一次重发时间} 自动重发。
    ackResender
      .sendReliable(backendId, action, frame)
      .then(() => {
        console.log(
          `[发送] 已入库并发往后端 action=${EventType[action]}(0x${action.toString(16)})，message=`,
          msg,
        )
      })
      .catch((err) => {
        console.warn('[发送] 入库失败，未发送：', err, msg)
        // 提问根本没发出去，AI 不会有回答，思考动画得立刻收掉
        if (isBoot) setBotThinking(conv.id, false)
      })
  }

  // 重发耗尽仍未收到 ACK：按后端消息 ID 找到对应气泡，标记为发送失败
  function markMessageFailed(backendId: string) {
    for (const conv of conversations) {
      const msg = conv.messages.find((m) => m.backendId === backendId)
      if (msg) {
        msg.status = 'failed'
        // 机器人会话：提问重发耗尽都没送达，等不到回答了，收掉思考动画
        if (conv.category === ChatSessionCategory.BOOT) setBotThinking(conv.id, false)
        return
      }
    }
  }

  function sendMessage() {
    // 会话不可聊天（被移出群等）：直接拦截
    if (composerDisabled.value) {
      message.warning('当前会话不可发送消息')
      return
    }
    // 从富文本输入框序列化出发送契约（content 用 {@uid} 占位、mentions 去重、mentionAll）
    const payload = composerRef.value?.serialize() ?? { content: '', mentions: [], mentionAll: false }
    const text = payload.content.trim()
    const medias = pendingImages.value
    // 没有文字也没有媒体，或仍有媒体在上传中，则不发送
    if (!text && medias.length === 0) return
    if (medias.some((m) => m.uploading)) {
      message.warning('文件上传中，请稍候')
      return
    }
    const conv = activeConversation.value
    console.log('active:', conv)

    // 引用目标：本次发送消费一次，发完即清空。文字优先带引用，纯媒体时带在第一条媒体上。
    const quote = replyTarget.value
    // 引用条只挂在一条消息上：有文字挂文字，纯媒体挂第一条媒体
    let quoteAttached = false
    const takeQuote = (): MessageQuote | null => {
      if (quoteAttached || !quote) return null
      quoteAttached = true
      return quote
    }
    const hasText = !!text

    // 机器人会话：媒体与提问必须是同一条消息（后端 BotQuestionData = question + media），
    // 不能像普通会话那样拆成「[图片] 一条 + 文字一条」，否则 AI 收到的问题是「[图片]」。
    if (conv.category === ChatSessionCategory.BOOT && medias.length > 0) {
      const valid = medias.filter((m) => !m.failed && m.url)
      const first = valid[0]
      if (first) {
        // 同类型的媒体合并进一条消息的 urls（后端按列表收），异类型的只能取第一条那种
        const urls = valid.filter((m) => m.mediaKind === first.mediaKind).map((m) => m.url!)
        const messageKind = first.mediaKind === 'video' ? 'video' : first.mediaKind === 'file' ? 'file' : 'image'
        const mediaPayload: MediaPayload = {
          url: first.url!,
          width: first.width,
          height: first.height,
          urls,
          fileName: first.fileName,
          suffix: first.suffix,
          size: first.size,
        }
        pushMyMessage(conv, text, messageKind, mediaPayload)
      }
      medias.forEach((m) => URL.revokeObjectURL(m.preview))
      pendingImages.value = []
      composerRef.value?.clear()
      if (quote) cancelReply()
      showEmoji.value = false
      return
    }

    // 1. 先发媒体消息（每个一条，图片 IMAGE_MESSAGE / 视频 VIDEO_MESSAGE / 文件 FILE_MESSAGE），跳过上传失败的。
    //    纯媒体（无文字）时把引用挂在第一条媒体上；有文字则引用留给文字。
    for (const m of medias) {
      if (m.failed || !m.url) continue
      const q = hasText ? null : takeQuote()
      if (m.mediaKind === 'video') {
        pushMyMessage(conv, '[视频]', 'video', { url: m.url }, undefined, q)
      } else if (m.mediaKind === 'file') {
        pushMyMessage(conv, '[文件]', 'file', {
          url: m.url,
          fileName: m.fileName,
          suffix: m.suffix,
          size: m.size,
        }, undefined, q)
      } else {
        pushMyMessage(conv, '[图片]', 'image', {
          url: m.url,
          width: m.width,
          height: m.height,
        }, undefined, q)
      }
      URL.revokeObjectURL(m.preview)
    }
    pendingImages.value = []

    // 2. 再发文字消息（带 @ 提及契约）；仅群聊携带 mentions/mentionAll，单聊置空
    if (text) {
      const mention = conv.isGroup
        ? { mentions: payload.mentions, mentionAll: payload.mentionAll }
        : { mentions: [], mentionAll: false }
      pushMyMessage(conv, text, 'text', undefined, mention, takeQuote())
      composerRef.value?.clear()
    }
    // 引用已随本次发送带出，清空引用态（输入区引用预览随之消失）
    if (quote) cancelReply()
    showEmoji.value = false
  }

  // ---------- 引用消息：发起 / 取消 ----------
  // 从一条气泡消息构建引用快照（发送侧只需 msgId/seq/chatId 定位，其余快照本地先兜底展示，
  // 后端补全后下发的快照会覆盖。summary 用列表摘要口径，与后端 [图片]/[视频]/正文 对齐）。
  function buildQuoteFromMessage(conv: Conversation, msg: Message): MessageQuote | null {
    if (!msg.backendId || typeof msg.seq !== 'number') return null
    const type = msg.type ?? MessageType.TEXT_MESSAGE
    // 原发送者昵称：本人发的用当前昵称；其余走多级兜底（群成员 → 好友 → 会话），
    // 都解析不到才退回会话名——不要把 sndId 当昵称展示
    const sndName = msg.fromMe
      ? currentUser.name
      : resolveUserName(conv.id, msg.sndId ?? '') || conv.name || '对方'
    // 图片/视频引用带缩略图（本地先用原图 url 兜底，后端会补 thumbUrl）
    const thumbUrl = msg.kind === 'image' || msg.kind === 'video' ? msg.imageUrl || msg.videoUrl : undefined
    return {
      msgId: msg.backendId,
      seq: msg.seq,
      chatId: conv.chatId,
      sndId: msg.sndId ?? '',
      sndName,
      type,
      summary: summaryOf(msg.kind, msg.text),
      thumbUrl: thumbUrl || undefined,
    }
  }

  // 点击某条消息的「引用」入口：语音/红包/转账、通知、未落 seq 的消息不可引用（前端先拦一道）。
  function startReply(msg: Message) {
    if (composerDisabled.value) {
      message.warning('当前会话不可发送消息')
      return
    }
    if (!isQuotableType(msg.type)) {
      message.info('该消息不支持引用')
      return
    }
    const conv = activeConversation.value
    const quote = buildQuoteFromMessage(conv, msg)
    if (!quote) {
      // seq 尚未由后端回填（发送中的消息）不可引用，避免跳转无法定位
      message.info('消息发送中，请稍后再引用')
      return
    }
    replyTarget.value = quote
    composerRef.value?.focus()
  }

  // 取消引用（点引用预览的 × / 发送后自动调用）
  function cancelReply() {
    replyTarget.value = null
  }

  // ---------- 转发（多选） ----------
  /** 右键消息选「转发」：进入多选模式，并把该条预勾选。 */
  function startForward(msg: Message) {
    if (!buildForwardMessage(msg)) {
      message.info('该消息不支持转发')
      return
    }
    forwardMode.value = true
    forwardSelectedIds.value = new Set([msg.id])
  }

  /** 多选模式下点击气泡：勾选/取消勾选一条消息（不支持转发的类型忽略）。 */
  function toggleForwardSelect(msg: Message) {
    if (!buildForwardMessage(msg)) return
    const next = new Set(forwardSelectedIds.value)
    if (next.has(msg.id)) next.delete(msg.id)
    else {
      if (next.size >= 100) {
        message.warning('最多选择 100 条消息')
        return
      }
      next.add(msg.id)
    }
    forwardSelectedIds.value = next
  }

  /** 退出多选模式，清空勾选。 */
  function cancelForward() {
    forwardMode.value = false
    forwardSelectedIds.value = new Set()
  }

  /** 点底部「转发」按钮：校验有勾选后打开选接收者弹窗。 */
  function openForwardPick() {
    if (forwardSelectedIds.value.size === 0) {
      message.info('请先选择要转发的消息')
      return
    }
    forwardTargetIds.value = []
    showForwardPick.value = true
  }

  function closeForwardPick() {
    showForwardPick.value = false
  }

  /** 选接收者弹窗里勾选/取消一个会话。 */
  function toggleForwardTarget(convId: string) {
    const at = forwardTargetIds.value.indexOf(convId)
    if (at === -1) {
      if (forwardTargetIds.value.length >= 10) {
        message.warning('最多转发给 10 个会话')
        return
      }
      forwardTargetIds.value.push(convId)
    } else {
      forwardTargetIds.value.splice(at, 1)
    }
  }

  /** 确认转发：构建 LinkSingleForward 并发送。 */
  function confirmForward() {
    const conv = activeConversation.value
    console.log('[转发] 开始 confirmForward', {
      activeChatId: conv.chatId,
      selectedMsgIds: Array.from(forwardSelectedIds.value),
      targetConvIds: forwardTargetIds.value,
      convMsgCount: conv.messages.length,
    })
    // 1. 收集勾选的消息（保持聊天框里的顺序），还原成后端 ForwardMessage
    const picked = conv.messages.filter((m) => forwardSelectedIds.value.has(m.id))
    console.log('[转发] 勾选到的消息', picked.map((m) => ({ id: m.id, backendId: m.backendId, type: m.type, kind: m.kind })))
    const forwardMessages = picked
      .map(buildForwardMessage)
      .filter((m): m is NonNullable<typeof m> => m != null)
    console.log('[转发] 还原成 ForwardMessage', forwardMessages)
    if (forwardMessages.length === 0) {
      console.warn('[转发] forwardMessages 为空，中止（可能消息缺 backendId 或类型不支持）')
      message.info('没有可转发的消息')
      return
    }
    // 2. 收集接收者会话 → RcvInfo（rcvId=对端 userId，chatId=会话记录 id）
    const receivers = forwardTargetIds.value
      .map((id) => conversations.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => c != null && !c.isGroup) // 单聊转发，暂不含群
      .map((c) => ({ rcvId: c.id, type: EventType.DEFAULT_MESSAGE, chatId: c.chatId }))
    console.log('[转发] 接收者 RcvInfo', receivers)
    if (receivers.length === 0) {
      console.warn('[转发] receivers 为空，中止（选中的会话可能是群，或 conversations 里找不到）')
      message.info('请选择转发的接收者')
      return
    }

    const forward: LinkSingleForward = {
      sndId: getMyId(),
      sessionId: conv.chatId,
      rcvId: receivers,
      messages: forwardMessages,
    }
    console.log('[转发] 即将发送 LinkSingleForward =', JSON.stringify(forward))

    forwarding.value = true
    const result = sendForward(forward)
    forwarding.value = false
    console.log('[转发] sendForward 结果 =', result)
    if (!result.ok) {
      const tip =
        result.reason === 'too_many_messages'
          ? '最多转发 100 条消息'
          : result.reason === 'too_many_receivers'
            ? '最多转发给 10 个会话'
            : result.reason === 'message_too_large'
              ? '有消息内容过大，无法转发'
              : '没有可转发的内容'
      message.warning(tip)
      return
    }
    message.success(`已转发给 ${receivers.length} 个会话`)
    showForwardPick.value = false
    cancelForward()
  }

  // ---------- 媒体选择/上传 ----------
  function triggerImage() {
    if (composerDisabled.value) return
    imageInputRef.value?.click()
  }

  function triggerVideo() {
    if (composerDisabled.value) return
    videoInputRef.value?.click()
  }

  function triggerFile() {
    if (composerDisabled.value) return
    fileInputRef.value?.click()
  }

  // 把选中的媒体文件入暂存列表并上传 OSS。图片会额外读取原始宽高，视频和文件只取 url。
  async function addPendingMedia(file: File, mediaKind: 'image' | 'video' | 'file') {
    const preview = URL.createObjectURL(file)

    // 提取文件信息
    const fileName = file.name
    const suffix = fileName.includes('.') ? fileName.split('.').pop()! : ''
    const size = file.size

    // 用 reactive 包裹：后续异步回填 width/height/url/uploading 时才能触发视图更新
    // （直接 push 原始对象，再改原始对象的属性不会走响应式代理，导致「上传中」不消失）
    const item = reactive<PendingMedia>({
      key: genMessageId(),
      mediaKind,
      preview,
      url: '',
      width: 0,
      height: 0,
      uploading: true,
      failed: false,
      fileName: mediaKind === 'file' ? fileName : undefined,
      suffix: mediaKind === 'file' ? suffix : undefined,
      size: mediaKind === 'file' ? size : undefined,
    })
    pendingImages.value.push(item)

    // 图片读取原始宽高（视频和文件不需要）
    if (mediaKind === 'image') {
      const size = await readImageSize(preview)
      item.width = size.width
      item.height = size.height
    }

    // 上传到 OSS
    try {
      const res = await uploadOss(file)
      console.log('body:', res.data)
      const body = res.data

      if (body.code === 200 && body.data) {
        item.url = body.data as string
        item.uploading = false
      } else {
        item.uploading = false
        item.failed = true
        const errorMsg = mediaKind === 'file' ? '文件上传失败' : mediaKind === 'video' ? '视频上传失败' : '图片上传失败'
        message.error(body.msg || errorMsg)
      }
    } catch (err) {
      console.warn('[媒体] 上传异常：', err)
      item.uploading = false
      item.failed = true
    }
  }

  // 选择图片：先生成本地预览并入暂存列表，再上传 OSS 拿 url，发送时随文字一起发出
  async function onImagePicked(e: Event) {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    await addPendingMedia(file, 'image')
  }

  // 选择视频：流程同图片，仅 mediaKind 不同
  async function onVideoPicked(e: Event) {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    await addPendingMedia(file, 'video')
  }

  // 移除暂存的待发送媒体
  function removePendingImage(key: string) {
    const idx = pendingImages.value.findIndex((i) => i.key === key)
    if (idx === -1) return
    URL.revokeObjectURL(pendingImages.value[idx]!.preview)
    pendingImages.value.splice(idx, 1)
  }

  async function onFilePicked(e: Event) {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file || !activeConversation.value) return

    // 添加到待发送列表（类似图片、视频）
    addPendingMedia(file, 'file')
  }

  // ---------- 通知 ----------
  function toggleNotifications() {
    showNotifications.value = !showNotifications.value
  }

  function markAllRead() {
    notifications.forEach((n) => (n.unread = false))
  }

  // ---------- 头部「三个点」菜单 ----------
  const showHeaderMenu = ref(false)

  function toggleHeaderMenu() {
    showHeaderMenu.value = !showHeaderMenu.value
  }

  // 单聊「个人信息」（接口待接入）
  function openProfileInfo() {
    showHeaderMenu.value = false
    message.info('个人信息功能待接入')
  }

  // ---------- 我的个人信息（点击侧栏头像） ----------
  const showMyProfile = ref(false)

  function openMyProfile() {
    syncCurrentUser() // 打开前再同步一次，确保展示最新昵称/头像
    showMyProfile.value = true
  }

  function closeMyProfile() {
    showMyProfile.value = false
  }

  // 复制 userNo 到剪贴板
  async function copyUserNo() {
    const no = currentUser.userNo
    if (!no) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(no)
      } else {
        // 兜底：不支持 Clipboard API（如非 HTTPS）时用临时 textarea
        const ta = document.createElement('textarea')
        ta.value = no
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        document.execCommand('copy')
        document.body.removeChild(ta)
      }
      message.success('已复制')
    } catch (err) {
      console.warn('[复制 userNo] 失败：', err)
      message.error('复制失败')
    }
  }

  // ---------- 钱包 ----------
  const WALLET_PAGE_SIZE = 20

  const showWallet = ref(false)
  const walletLoading = ref(false) // 首屏
  const walletLoadingMore = ref(false) // 下一页
  const walletBalance = ref(0)
  const walletRecords = reactive<WalletRecord[]>([])
  const walletCursor = ref<string | undefined>(undefined)
  const walletHasMore = ref(false)
  // 钱包是否已初始化；null=还没问过后端（首屏加载中），false=需先设置支付密码
  const walletCreated = ref<boolean | null>(null)
  // 设置支付密码
  const walletPassword = ref('')
  const walletPasswordConfirm = ref('')
  const walletIniting = ref(false)

  /**
   * 把后端返回的钱包 VO 落到本地状态。
   * myself-wallet 与 init-wallet 返回的是同一个 VO，故共用这段。
   * append=true 表示这是翻页结果，流水追加而非替换。
   */
  function applyWalletInfo(info: LinkMyselfWalletInfoVO | undefined, append: boolean) {
    // created=false：钱包未初始化，后端不会返回余额与流水，转去引导设置支付密码
    walletCreated.value = Boolean(info?.created)
    if (!walletCreated.value) {
      walletBalance.value = 0
      walletRecords.splice(0, walletRecords.length)
      walletCursor.value = undefined
      walletHasMore.value = false
      return
    }

    walletBalance.value = toAmount(info?.balance)

    const pager = info?.pager
    const list = (pager?.list || []).map(flowToRecord)
    if (append) {
      walletRecords.push(...list)
    } else {
      walletRecords.splice(0, walletRecords.length, ...list)
    }
    walletCursor.value = pager?.nextCursor || undefined
    // 没有 nextCursor 时即便 hasMore 为 true 也走不下去，两者取与
    walletHasMore.value = Boolean(pager?.hasMore && pager?.nextCursor)
  }

  /**
   * 拉取钱包数据。
   * first=true 时重置列表与游标（打开弹窗/刷新）；否则按 walletCursor 取下一页。
   * 游标分页没有 offset，位置由 nextCursor 锚定，所以翻页时必须原样带回上次的游标。
   */
  async function fetchWallet(first: boolean) {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    if (first) {
      walletLoading.value = true
    } else {
      // 没有下一页或正在加载时不重复请求
      if (!walletHasMore.value || walletLoadingMore.value) return
      walletLoadingMore.value = true
    }
    try {
      const res = await getMyselfWallet({
        userId: myId,
        cursor: first ? undefined : walletCursor.value,
        limit: WALLET_PAGE_SIZE,
      })
      const body = res.data
      if (body?.code !== 200) {
        message.error(body?.msg || '钱包信息获取失败')
        return
      }
      applyWalletInfo(body.data, !first)
    } catch (err) {
      console.error('[钱包] 获取失败：', err)
      message.error('钱包信息获取失败')
    } finally {
      walletLoading.value = false
      walletLoadingMore.value = false
    }
  }

  /**
   * 初始化钱包：校验两次密码 → MD5 → init-wallet。
   * init-wallet 成功后直接返回初始化好的钱包 VO，落进状态即可，无需再调 myself-wallet。
   */
  async function submitInitWallet() {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const pwd = walletPassword.value
    const confirm = walletPasswordConfirm.value
    if (!/^\d{6}$/.test(pwd)) {
      message.error('支付密码需为 6 位数字')
      return
    }
    if (pwd !== confirm) {
      message.error('两次输入的支付密码不一致')
      return
    }
    if (walletIniting.value) return

    walletIniting.value = true
    try {
      const res = await initWallet({ userId: myId, password: md5(pwd) })
      const body = res.data
      if (body?.code !== 200) {
        message.error(body?.msg || '钱包初始化失败')
        return
      }
      // 明文密码用完即清，别留在内存里
      walletPassword.value = ''
      walletPasswordConfirm.value = ''
      applyWalletInfo(body.data, false)
      message.success('钱包初始化成功')
    } catch (err) {
      console.error('[钱包] 初始化失败：', err)
      message.error('钱包初始化失败')
    } finally {
      walletIniting.value = false
    }
  }

  function openWallet() {
    showUserMenu.value = false
    showWallet.value = true
    // 每次打开都重新拉首页，避免展示上次的旧余额
    walletCursor.value = undefined
    walletHasMore.value = false
    walletCreated.value = null
    walletPassword.value = ''
    walletPasswordConfirm.value = ''
    void fetchWallet(true)
  }

  function closeWallet() {
    showWallet.value = false
  }

  function loadMoreWallet() {
    void fetchWallet(false)
  }

  // ---------- 充值（密钥兑换） ----------
  const showRecharge = ref(false)
  const rechargeSecretKey = ref('')
  const rechargeRedeeming = ref(false)

  function openRecharge() {
    rechargeSecretKey.value = ''
    showRecharge.value = true
  }

  function closeRecharge() {
    showRecharge.value = false
    rechargeSecretKey.value = ''
  }

  /**
   * 用密钥兑换余额。成功后重新拉一次钱包首页，让余额与流水都反映这笔入账
   * （top-up 的返回体只表态成败，不保证带完整的流水分页）。
   */
  async function submitRecharge() {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const key = rechargeSecretKey.value.trim()
    if (!key) {
      message.error('请输入兑换密钥')
      return
    }
    if (rechargeRedeeming.value) return

    rechargeRedeeming.value = true
    try {
      const res = await topUpWallet(buildTopUpDTO(myId, key))
      const body = res.data
      if (body?.code !== 200) {
        message.error(body?.msg || '兑换失败')
        return
      }
      message.success('兑换成功')
      closeRecharge()
      // 回到首页重拉：游标分页没法只追加「最新一条」，重置游标整段刷新才不会错位
      walletCursor.value = undefined
      walletHasMore.value = false
      await fetchWallet(true)
    } catch (err) {
      console.error('[钱包] 兑换失败：', err)
      message.error('兑换失败')
    } finally {
      rechargeRedeeming.value = false
    }
  }

  function withdrawWallet() {
    message.info('提现功能待接入')
  }

  // ---------- 红包 ----------
  const showRedPacket = ref(false)
  // 金额/个数按字符串存：输入中间态（"1."、""）用 number 存不住
  const packetAmount = ref('')
  const packetCount = ref('')
  const packetBlessing = ref('')
  const packetPassword = ref('')
  const packetSending = ref(false)
  /**
   * 本次红包的业务流水号：打开弹窗时生成一次，发送成功后清空。
   * 同一个红包重试（网络抖动、重复点击）复用同一个号，由后端幂等去重，避免重复扣款。
   */
  const packetBizId = ref('')

  /** 当前会话是否群聊：决定要不要填个数、以及发普通红包还是拼手气红包 */
  const packetIsGroup = computed(() => Boolean(activeConversation.value.isGroup))

  function openRedPacket() {
    const conv = activeConversation.value
    if (!conv.chatId) {
      message.error('请先选择会话')
      return
    }
    showEmoji.value = false
    packetAmount.value = ''
    packetCount.value = packetIsGroup.value ? '1' : ''
    packetBlessing.value = ''
    packetPassword.value = ''
    packetBizId.value = genMessageId()
    showRedPacket.value = true
  }

  function closeRedPacket() {
    showRedPacket.value = false
    // 明文支付密码用完即清，别留在内存里
    packetPassword.value = ''
  }

  /**
   * 发红包：校验 → MD5 支付密码 → send-packet。
   * 成功后不本地插气泡——红包消息由服务端推送给会话内所有人（含自己），
   * 这里抢先插一条会和推送的那条重复。
   */
  async function sendRedPacket() {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const conv = activeConversation.value
    if (!conv.chatId) {
      message.error('请先选择会话')
      return
    }

    const isGroup = packetIsGroup.value
    const amount = Number(packetAmount.value)
    if (!Number.isFinite(amount) || amount <= 0) {
      message.error('请输入正确的红包金额')
      return
    }
    // 单聊固定 1 个；群聊按填写的个数拆
    const count = isGroup ? Number(packetCount.value) : 1
    if (isGroup && (!Number.isInteger(count) || count < 1)) {
      message.error('请输入正确的红包个数')
      return
    }
    if (isGroup && amount < count * 0.01) {
      message.error('金额太少，不够拆成这么多个红包')
      return
    }
    if (!/^\d{6}$/.test(packetPassword.value)) {
      message.error('请输入 6 位支付密码')
      return
    }
    if (packetSending.value) return

    packetSending.value = true
    try {
      const res = await sendPacket({
        sndId: myId,
        // 接收方：单聊为对端 userId，群聊为群 ID（conv.id 在群聊时就是 groupId）
        rcvId: conv.id,
        chatId: conv.chatId,
        bizDetailId: packetBizId.value || genMessageId(),
        // 浮点误差（0.1+0.2）会让金额差一分钱，取两位小数后再送
        amount: Number(amount.toFixed(2)),
        type: isGroup ? PacketType.LUCKY : PacketType.SINGLE,
        count,
        password: md5(packetPassword.value),
        blessing: packetBlessing.value.trim() || '恭喜发财，大吉大利',
      })
      const body = res.data
      if (body?.code !== 200) {
        message.error(body?.msg || '红包发送失败')
        return
      }
      message.success('红包已发出')
      packetBizId.value = ''
      closeRedPacket()
    } catch (err) {
      console.error('[红包] 发送失败：', err)
      message.error('红包发送失败')
    } finally {
      packetSending.value = false
    }
  }

  // ---------- 红包详情 / 领取 ----------
  const showPacketDetail = ref(false)
  /** true=拆红包封面态（接收方 + 进行中），false=详情态 */
  const packetDetailCover = ref(false)
  const packetDetailLoading = ref(false)
  /** 「开」按钮请求中：防抖，避免连点重复领取 */
  const packetGrabbing = ref(false)
  const packetDetail = ref<LinkRedPacketVO | null>(null)
  /** 当前查看的红包 id（封面态点「查看详情」时才用得上） */
  const packetDetailId = ref('')
  /** 当前查看的红包所在消息的后端 id（backendId），领取时要一并带给后端 */
  const packetDetailMessageId = ref('')
  /** 祝福语与发送者昵称：取自消息本身，弹窗头部展示用 */
  const packetDetailBlessing = ref('')
  const packetDetailSender = ref('')

  /**
   * 拉红包详情：总额 / 剩余额 / 总个数 / 剩余个数 + 领取记录。
   * 拉失败时把 detail 置空，弹窗自己会显示「红包详情获取失败」。
   * 懒加载：查询详情后同步更新红包表，UI 自动刷新为真实状态。
   */
  async function fetchPacketDetail(packetId: string) {
    if (!packetId) {
      message.error('红包数据缺失，无法查看详情')
      return
    }
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    packetDetailLoading.value = true
    try {
      const res = await getRedPacket({ packetId, userId: myId })
      const body = res.data
      if (body?.code !== 200) {
        message.error(body?.msg || '红包详情获取失败')
        packetDetail.value = null
        return
      }
      packetDetail.value = body.data ?? null

      // 懒加载：将红包详情同步到红包表（更新或插入）
      if (body.data) {
        const detail = body.data
        const { updateRedPacket, saveRedPacket, getRedPacket: getRedPacketFromDB } = await import('@/tcp/redPacketDB')

        // 提取已领取人 ID 列表
        const claimantIds = detail.claimList?.map((c: any) => c.userId).filter(Boolean) || []

        // 尝试更新红包表
        const existing = await getRedPacketFromDB(packetId)
        if (existing) {
          // 红包表已存在，更新状态
          await updateRedPacket(packetId, {
            status: detail.status ?? 0,
            claimantIds,
            remainCount: detail.remainCount,
            remainAmount: detail.remainAmount,
          })
        } else {
          // 红包表不存在（历史消息），插入新记录
          const conv = activeConversation.value
          const redPackMsg = conv.messages.find(m => m.redPack?.packetId === packetId)
          if (redPackMsg && redPackMsg.backendId) {
            await saveRedPacket({
              packetId,
              messageId: redPackMsg.backendId,
              chatId: conv.chatId,
              amount: detail.amount ?? 0,
              blessing: detail.blessing || '恭喜发财，大吉大利',
              totalCount: detail.totalCount ?? 1,
              status: detail.status ?? 0,
              claimantIds,
              remainCount: detail.remainCount,
              remainAmount: detail.remainAmount,
              timestamp: redPackMsg.time ? new Date(redPackMsg.time).getTime() : Date.now(),
            })
          }
        }
      }
    } catch (err) {
      console.error('[红包] 详情获取失败：', err)
      message.error('红包详情获取失败')
      packetDetail.value = null
    } finally {
      packetDetailLoading.value = false
    }
  }

  /**
   * 点击红包气泡。
   *  - 自己发的：只能看详情，直接拉 get-red-packet；
   *  - 别人发的、进行中(status=0) 且我还没领过：先开封面，点「开」领取 / 点「查看详情」再拉；
   *  - 其余（已抢完(1) / 已过期退款(2) / 我已在 claimantIds 里）：直接看详情。
   *
   * 从红包表读取真实状态，如果红包表无数据则先查询后端详情。
   */
  async function onRedPackClick(msg: Message) {
    const info = msg.redPack
    if (!info) return

    // 从红包表查询真实状态
    const { getRedPacket: getRedPacketFromDB } = await import('@/tcp/redPacketDB')
    let redPackRecord = await getRedPacketFromDB(info.packetId)

    // 如果红包表没有数据（历史消息懒加载），先查询后端详情并写入红包表
    if (!redPackRecord) {
      console.log('[红包] 红包表无数据，先查询详情')
      // 异步查询详情（会写入红包表）
      await fetchPacketDetail(info.packetId)
      // 重新从红包表读取
      redPackRecord = await getRedPacketFromDB(info.packetId)
    }

    // 判断是否可以领取：别人发的 + 进行中(status=0) + 我还没领过
    const myId = getMyId()
    const isOngoing = (redPackRecord?.status ?? 0) === 0
    const notGrabbed = !redPackRecord?.claimantIds.includes(myId)
    const canGrab = !msg.fromMe && isOngoing && notGrabbed

    packetDetailId.value = info.packetId
    packetDetailMessageId.value = msg.backendId ?? ''
    packetDetailBlessing.value = info.blessing || '恭喜发财，大吉大利'
    packetDetailSender.value = msg.fromMe
      ? '我'
      : resolveUserName(activeConversation.value.id, msg.sndId || '') ||
        activeConversation.value.name
    // packetDetail 已经在 fetchPacketDetail 中设置了
    packetDetailCover.value = canGrab
    showPacketDetail.value = true

    // 如果不能领取（已过期/已抢完/已领过），并且 packetDetail 还是空的，再拉一次
    // （防止 fetchPacketDetail 失败的情况）
    if (!canGrab && !packetDetail.value) {
      void fetchPacketDetail(info.packetId)
    }
  }

  /** 封面态点「查看红包详情」：切到详情态并拉数据 */
  function viewPacketDetail() {
    packetDetailCover.value = false
    void fetchPacketDetail(packetDetailId.value)
  }

  /**
   * 点「开」领红包：POST /red-pack/grab-pack，成功后 data 是抢到的金额。
   *
   * 抢完 / 已过期 / 重复领都由后端判定并回非 200，前端只按 msg 提示；
   * 领取成功后切到详情态并重拉一次详情，让用户看到自己的战绩和其他人的记录。
   */
  async function grabRedPacket() {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const packetId = packetDetailId.value
    const messageId = packetDetailMessageId.value
    if (!packetId || !messageId) {
      message.error('红包数据缺失，无法领取')
      return
    }
    if (packetGrabbing.value) return

    packetGrabbing.value = true
    try {
      const res = await grabPacket({ userId: myId, messageId, packetId })
      const body = res.data
      if (body?.code !== 200) {
        // 抢完 / 过期 / 已领过：提示后切到详情态，并查询详情更新红包表
        message.warning(body?.msg || '红包领取失败')
        packetDetailCover.value = false
        void fetchPacketDetail(packetId)
        return
      }
      message.success(`领取成功，¥${toAmount(body.data).toFixed(2)}`)
      // 本地先把自己并进这条红包消息的 claimantIds，气泡即刻变「已领取」，不必等后端广播。
      // 后端随后推来的抢红包系统消息会再并一次，applyRedPacketGrab 幂等，重复无副作用。
      await applyRedPacketGrab(messageId, myId, activeConversation.value)
      packetDetailCover.value = false
      void fetchPacketDetail(packetId)
    } catch (err) {
      console.error('[红包] 领取失败：', err)
      message.error('红包领取失败')
    } finally {
      packetGrabbing.value = false
    }
  }

  function closePacketDetail() {
    showPacketDetail.value = false
    packetDetail.value = null
    packetDetailId.value = ''
    packetDetailMessageId.value = ''
  }

  // ---------- 群信息 / 群成员 ----------
  const showGroupInfo = ref(false)
  const groupMembers = ref<LinkGroupMemberVO[]>([])
  const loadingMembers = ref(false)
  // 4×4 网格，末尾预留「+」「-」两格，故首屏成员上限为 14
  const MEMBER_PAGE_SIZE = 14

  // 当前用户在该群的角色（用于判断是否可管理：显示「移除成员」）
  const canManageMembers = computed(() => {
    const myId = getMyId()
    const me = groupMembers.value.find((m) => m.userId === myId)
    return me ? canManageGroup(me.role) : false
  })

  // 打开群信息弹窗：拉取群成员
  function openGroupInfo() {
    showHeaderMenu.value = false
    const conv = activeConversation.value
    if (!conv.isGroup || !conv.id) return
    showGroupInfo.value = true
    void loadGroupMembers(conv.id)
  }

  function closeGroupInfo() {
    showGroupInfo.value = false
  }

  /**
   * 纯拉取群成员（POST /group/get-member），只返回数据，不写 groupMembers。
   *
   * 群通话选人这类场景需要「当前这个群」的实时名单：groupMembers 只在打开群信息
   * 抽屉时才刷新，直接拿会是空的，或者更糟——上一个群的残留成员。
   * 业务码失败在这里提示并抛出，网络层错误由 axios 拦截器统一提示。
   */
  async function fetchGroupMembers(groupId: string, limit = MEMBER_PAGE_SIZE) {
    const res = await getGroupMembers({ groupId, offset: 0, limit })
    const body = res.data
    if (body.code !== 200) {
      const msg = body.msg || '获取群成员失败'
      message.error(msg)
      throw new Error(msg)
    }
    return body.data ?? []
  }

  // 拉取群成员列表并填充群信息抽屉
  async function loadGroupMembers(groupId: string) {
    loadingMembers.value = true
    try {
      groupMembers.value = await fetchGroupMembers(groupId)
    } catch (err) {
      console.error('[群成员] 拉取失败：', err)
    } finally {
      loadingMembers.value = false
    }
  }

  // 邀请成员进群：打开好友选择弹窗（已在群内的好友不再展示）
  const showInviteMember = ref(false)
  const inviteSelectedIndexes = ref<number[]>([])
  const inviting = ref(false)

  // 可邀请的好友：好友列表中、尚未在当前群成员里的
  const inviteCandidates = computed(() => {
    const inGroup = new Set(groupMembers.value.map((m) => m.userId))
    return friend.friends.filter((f) => {
      const id = (f as unknown as Record<string, unknown>).userId
      return typeof id === 'string' ? !inGroup.has(id) : true
    })
  })

  function inviteGroupMember() {
    inviteSelectedIndexes.value = []
    showInviteMember.value = true
    if (!friend.loaded) void loadFriends()
  }

  function closeInviteMember() {
    showInviteMember.value = false
  }

  function toggleInviteMember(index: number) {
    const at = inviteSelectedIndexes.value.indexOf(index)
    if (at === -1) inviteSelectedIndexes.value.push(index)
    else inviteSelectedIndexes.value.splice(at, 1)
  }

  // 确认邀请：POST /group/join-group。成功后刷新群成员展示。
  async function confirmInviteMembers() {
    const myId = getMyId()
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const conv = activeConversation.value
    if (!conv.isGroup || !conv.id) return

    const candidates = inviteCandidates.value
    const pickUserId = (f: LinkFriendInfoVO): string => {
      const r = f as unknown as Record<string, unknown>
      const id = r.userId ?? r.friendId ?? r.id ?? r.uid
      return typeof id === 'string' ? id : id != null ? String(id) : ''
    }
    const userIds = inviteSelectedIndexes.value
      .map((i) => candidates[i])
      .filter((f): f is LinkFriendInfoVO => !!f)
      .map(pickUserId)
      .filter((id) => !!id)

    if (userIds.length < 1) {
      message.warning('请至少选择一个好友')
      return
    }

    inviting.value = true
    try {
      const res = await joinGroup({
        groupId: conv.id,
        userIds,
        inviterUserId: myId,
        source: 1,
      })
      const body = res.data
      if (body.code === 200) {
        message.success(body.msg || '已邀请加入群聊')
        closeInviteMember()
        // 刷新群成员列表
        void loadGroupMembers(conv.id)
      } else {
        message.error(body.msg || '邀请失败')
      }
    } catch (err) {
      console.error('[邀请成员] 失败：', err)
    } finally {
      inviting.value = false
    }
  }

  // 移除群成员：打开成员选择弹窗（按权限过滤掉不可移除的成员）
  const showRemoveMember = ref(false)
  const removeSelectedIds = ref<string[]>([])
  const removing = ref(false)

  // 当前用户在该群的角色（拿不到记为普通成员）
  const myRole = computed(() => {
    const myId = getMyId()
    return groupMembers.value.find((m) => m.userId === myId)?.role ?? GroupMemberRole.REGULAR_MEMBER
  })

  // 是否群主（仅群主能添加管理员）
  const isCreator = computed(() => myRole.value === GroupMemberRole.CREATOR)

  // 可移除的成员：排除自己、群主；若我是管理员，再排除其他管理员（与后端权限一致）
  const removableMembers = computed(() => {
    const myId = getMyId()
    return groupMembers.value.filter((m) => {
      if (m.userId === myId) return false
      if (m.role === GroupMemberRole.CREATOR) return false
      if (myRole.value === GroupMemberRole.ADMINISTRATOR && m.role === GroupMemberRole.ADMINISTRATOR)
        return false
      return true
    })
  })

  function removeGroupMember() {
    removeSelectedIds.value = []
    showRemoveMember.value = true
  }

  function closeRemoveMember() {
    showRemoveMember.value = false
  }

  function toggleRemoveMember(userId: string) {
    const at = removeSelectedIds.value.indexOf(userId)
    if (at === -1) removeSelectedIds.value.push(userId)
    else removeSelectedIds.value.splice(at, 1)
  }

  // 确认移除：POST /group/remove-member。成功后刷新群成员展示。
  async function confirmRemoveMembers() {
    const myId = getMyId()
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const conv = activeConversation.value
    if (!conv.isGroup || !conv.id) return
    if (removeSelectedIds.value.length < 1) {
      message.warning('请至少选择一个成员')
      return
    }
    removing.value = true
    try {
      const res = await removeGroupMembers({
        groupId: conv.id,
        removedUserId: [...removeSelectedIds.value],
        operationUserId: myId,
      })
      const body = res.data
      if (body.code === 200) {
        message.success(body.msg || '已移除群成员')
        closeRemoveMember()
        void loadGroupMembers(conv.id)
      } else {
        message.error(body.msg || '移除失败')
      }
    } catch (err) {
      console.error('[移除成员] 失败：', err)
    } finally {
      removing.value = false
    }
  }

  // 添加管理员：打开成员选择弹窗（仅群主可见；候选为非群主、非管理员的普通成员）
  const showSetAdmin = ref(false)
  const adminSelectedIds = ref<string[]>([])
  const settingAdmin = ref(false)

  // 可设为管理员的成员：排除自己、群主，以及已是管理员的
  const adminCandidates = computed(() => {
    const myId = getMyId()
    return groupMembers.value.filter(
      (m) =>
        m.userId !== myId &&
        m.role !== GroupMemberRole.CREATOR &&
        m.role !== GroupMemberRole.ADMINISTRATOR,
    )
  })

  function setGroupAdmin() {
    showHeaderMenu.value = false
    adminSelectedIds.value = []
    showSetAdmin.value = true
  }

  function closeSetAdmin() {
    showSetAdmin.value = false
  }

  function toggleSetAdmin(userId: string) {
    const at = adminSelectedIds.value.indexOf(userId)
    if (at === -1) adminSelectedIds.value.push(userId)
    else adminSelectedIds.value.splice(at, 1)
  }

  // 确认添加管理员：POST /group/add-administrator。成功后刷新群成员展示。
  async function confirmSetAdmins() {
    const myId = getMyId()
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    const conv = activeConversation.value
    if (!conv.isGroup || !conv.id) return
    if (adminSelectedIds.value.length < 1) {
      message.warning('请至少选择一个成员')
      return
    }
    settingAdmin.value = true
    try {
      const res = await addGroupAdministrators({
        groupId: conv.id,
        userId: myId,
        administratorId: [...adminSelectedIds.value],
      })
      const body = res.data
      if (body.code === 200) {
        message.success(body.msg || '已添加管理员')
        closeSetAdmin()
        void loadGroupMembers(conv.id)
      } else {
        message.error(body.msg || '添加管理员失败')
      }
    } catch (err) {
      console.error('[添加管理员] 失败：', err)
    } finally {
      settingAdmin.value = false
    }
  }


  // ---------- 登出 ----------
  function logout() {
    // 主动登出：先把当前会话已读位点上报后端（必须在清 token 之前，否则带不上鉴权头），
    // 再走与「被顶下线」同一份清理：断连(不重连) + TRTC 登出 + Pinia + localStorage
    // + IndexedDB(会话/消息/ACK)。清理的同步部分先跑完，跳转时守卫已看到未登录状态。
    reportReadOnExit(conversations.find((c) => c.id === activeId.value))
    void purgeLocalData(tcpClient)
    router.push({ name: 'login' })
  }

  // ---------- 用户菜单（三个点） ----------
  const showUserMenu = ref(false)

  function toggleUserMenu() {
    showUserMenu.value = !showUserMenu.value
  }

  function onAddFriend() {
    showUserMenu.value = false
    openAddFriend()
  }

  function onLogout() {
    showUserMenu.value = false
    logout()
  }

  // ---------- 添加好友弹窗 ----------
  const showAddFriend = ref(false)
  const searchKeyword = ref('')
  const searching = ref(false)
  const searched = ref(false) // 是否已执行过搜索
  const searchResult = ref<UserInfo | null>(null)

  function openAddFriend() {
    showAddFriend.value = true
    searchKeyword.value = ''
    searchResult.value = null
    searched.value = false
  }

  function closeAddFriend() {
    showAddFriend.value = false
  }

  async function doSearchUser() {
    const userNo = searchKeyword.value.trim()
    if (!userNo) {
      message.warning('请输入用户编号 userNo')
      return
    }
    searching.value = true
    searched.value = true
    searchResult.value = null
    try {
      const res = await searchUser(userNo)
      const body = res.data
      if (body.code !== 200) {
        message.error(body.msg || '搜索失败')
        return
      }
      searchResult.value = body.data ?? null
      if (!searchResult.value) {
        message.info('未找到该用户')
      }
    } catch (err) {
      console.error('[搜索用户] 失败：', err)
    } finally {
      searching.value = false
    }
  }

  async function addFriend(user: UserInfo) {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    try {
      // 通过 ID 添加：source = LinkFriendSource.ID
      const res = await addFriendApi({
        userId: myId,
        friendId: user.id,
        source: LinkFriendSource.ID,
      })
      // 无特定返回数据，按约定弹出后端 msg
      const body = res.data
      if (body.code === 200) {
        message.success(body.msg || '已发送好友请求')
        closeAddFriend()
      } else {
        message.error(body.msg || '添加失败')
      }
    } catch (err) {
      console.error('[添加好友] 失败：', err)
    }
  }

  // ---------- 新朋友（好友请求） ----------
  const friendRequests = reactive<FriendRequest[]>([])
  const showNewFriends = ref(false)

  // 待处理（pending）数量 → 用于微标
  const pendingFriendCount = computed(
    () => friendRequests.filter((r) => r.status === 'pending').length,
  )

  function openNewFriends() {
    showUserMenu.value = false
    showNewFriends.value = true
  }

  function closeNewFriends() {
    showNewFriends.value = false
  }

  async function acceptFriend(req: FriendRequest) {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    try {
      // 同意好友申请：userId 是我，friendId 是申请人（即推送里的 userId）
      const res = await approveFriend({ userId: myId, friendId: req.userId })
      const body = res.data
      if (body.code === 200) {
        req.status = 'accepted'
        message.success(body.msg || `已同意 ${req.nickname || '对方'} 的好友请求`)
        // 同意好友后，刷新会话列表（新好友的会话会出现在列表中）
        await loadChats()
      } else {
        message.error(body.msg || '操作失败')
      }
    } catch (err) {
      console.error('[同意好友] 失败：', err)
    }
  }

  function rejectFriend(req: FriendRequest) {
    // TODO: 拒绝好友请求的接口后端暂未提供，先本地标记
    req.status = 'rejected'
    message.info(`已拒绝 ${req.nickname || '对方'} 的好友请求（接口待接入）`)
  }

  // 标记好友请求为已处理（用于 ContactsView 更新微标）
  function markFriendRequestProcessed(friendId: string, status: 'accepted' | 'rejected') {
    const req = friendRequests.find((r) => r.userId === friendId)
    if (req) {
      req.status = status
    }
  }

  // ---------- 发起群聊 ----------
  const showGroupChat = ref(false)
  // 群聊弹窗中选中的好友「下标」集合（按下标标识，避免后端 userId 缺失/重复导致全选）
  const groupSelectedIndexes = ref<number[]>([])
  const creatingGroup = ref(false)

  // 群聊可选好友：直接取好友 store 列表（计算属性保持响应式）
  const groupCandidates = computed(() => friend.friends)

  function openGroupChat() {
    showUserMenu.value = false
    groupSelectedIndexes.value = []
    showGroupChat.value = true
    // 确保好友列表已拉取（首次进入或刷新后兜底）
    if (!friend.loaded) void loadFriends()
  }

  function closeGroupChat() {
    showGroupChat.value = false
  }

  // 切换某个好友（按列表下标）的选中状态
  function toggleGroupMember(index: number) {
    const at = groupSelectedIndexes.value.indexOf(index)
    if (at === -1) groupSelectedIndexes.value.push(index)
    else groupSelectedIndexes.value.splice(at, 1)
  }

  // 发起群聊：选中 ≥1 个好友后创建。POST /group/create-group。
  async function createGroupChat() {
    const myId = store.userId
    if (!myId) {
      message.error('登录信息缺失，请重新登录')
      return
    }
    // 把选中的下标映射回好友对象，组装成员列表。
    // 注意：query-friend 返回的好友 id 字段名在运行时可能不是 userId（昵称能正常渲染、
    // 但之前出现「选一个全选」正是 userId 为空所致），故按常见字段名兜底取真实 id。
    const friends = groupCandidates.value
    // 临时排查：打印第一个选中好友的全部字段，确认好友真实 id 的字段名
    console.log(
      '[发起群聊][排查] 选中好友原始对象：',
      JSON.stringify(groupSelectedIndexes.value.map((i) => friends[i])),
    )
    const pickUserId = (f: LinkFriendInfoVO): string => {
      const r = f as unknown as Record<string, unknown>
      const id = r.userId ?? r.friendId ?? r.id ?? r.uid
      return typeof id === 'string' ? id : id != null ? String(id) : ''
    }
    const members: LinkGroupMemberDTO[] = groupSelectedIndexes.value
      .map((i) => friends[i])
      .filter((f): f is LinkFriendInfoVO => !!f)
      .map((f) => ({ userId: pickUserId(f), nickname: f.remark || f.nickname || '' }))
    if (members.length < 1) {
      message.warning('请至少选择一个好友')
      return
    }
    if (members.some((m) => !m.userId)) {
      console.warn('[发起群聊] 部分成员 userId 为空，请检查好友列表字段名：', friends)
    }
    creatingGroup.value = true
    try {
      const res = await createGroup({
        ownerId: myId,
        ownerName: store.userInfo?.nickName ?? '',
        memebrs: members,
        source: 1,
      })
      const body = res.data
      if (body.code === 200) {
        message.success(body.msg || '群聊创建成功')
        closeGroupChat()
        // 刷新会话列表，让新群会话出现在列表中
        void loadChats()
      } else {
        message.error(body.msg || '群聊创建失败')
      }
    } catch (err) {
      console.error('[发起群聊] 失败：', err)
    } finally {
      creatingGroup.value = false
    }
  }

  // ---------- 聊天记录 hydrate ----------
  // 已从 IndexedDB 加载过消息的会话（chatId），避免重复 hydrate
  const hydratedChats = new Set<string>()

  // 从后端拉取该会话的聊天记录，并写入本地消息队列（IndexedDB）；主键去重，重复不会重复入库
  async function fetchChatHistory(chatId: string, isGroup: boolean) {
    if (!chatId) return
    try {
      // 会话类型：单聊=1，群聊=2
      const sessionType = isGroup ? 2 : 1
      // 群聊（sessionType=2）需额外携带当前登录用户自己的 uid，单聊不传
      const dto: LinkPullMessageDTO = { chatId, sessionType, skip: 0, limit: HISTORY_LIMIT }
      if (isGroup) dto.userId = getMyId()
      const res = await pullMessage(dto)
      const body = res.data
      if (body.code !== 200) {
        console.warn('[聊天记录] 拉取失败：', body.msg)
        return
      }

      const list = body.data ?? []
      const myId = getMyId()
      for (const vo of list) {
        if (!vo?.id) continue
        await appendMessage(voToStored(vo, myId))
      }
    } catch (err) {
      console.error('[聊天记录] 拉取异常：', err)
    }
  }

  // 打开会话时：先从后端拉取聊天记录入库（IndexedDB），再读本地消息队列填充聊天框
  async function hydrateConversation(conv: Conversation) {
    if (!conv.chatId || hydratedChats.has(conv.chatId)) return
    hydratedChats.add(conv.chatId)
    try {
      // 1. 动态拉取后端聊天记录并落库（已存在的按主键去重，不会重复）
      await fetchChatHistory(conv.chatId, !!conv.isGroup)
      // 2. 从本地消息队列读取该会话全部消息渲染
      const records = await loadMessagesByChat(conv.chatId)
      if (!records.length) return
      // 已有的本地消息（按 backendId）不重复插入
      const existing = new Set(conv.messages.map((m) => m.backendId).filter(Boolean))
      let nextId = conv.messages.length ? Math.max(...conv.messages.map((m) => m.id)) + 1 : 1
      const hydrated = records
        .filter((r) => !existing.has(r.id))
        .map((r) => toUiMessage(r, nextId++))
      conv.messages.push(...hydrated)
      conv.messages.sort((a, b) => a.id - b.id)
      if (activeId.value === conv.id) scrollToBottom()
    } catch (err) {
      console.warn('[会话加载] 读取本地消息失败：', err)
      hydratedChats.delete(conv.chatId)
    }
  }

  // ---------- 断线重连数据补齐 ----------
  // 重拉某会话最新聊天记录并把新消息合并进气泡（不受 hydrate 守卫限制，可反复调用）。
  // 用于断线重连：WS 断开期间漏收的消息不会实时推来，重连后按最新历史补齐。
  async function resyncConversationMessages(conv: Conversation) {
    if (!conv.chatId) return


    // 拉最新历史入库（主键去重，已存在的不会重复）
    await fetchChatHistory(conv.chatId, !!conv.isGroup)
    const records = await loadMessagesByChat(conv.chatId)


    if (!records.length) return
    // 只把本地气泡里还没有的（按 backendId）追加进来，避免重复
    const existing = new Set(conv.messages.map((m) => m.backendId).filter(Boolean))

    let nextId = conv.messages.length ? Math.max(...conv.messages.map((m) => m.id)) + 1 : 1
    const fresh = records.filter((r) => !existing.has(r.id)).map((r) => toUiMessage(r, nextId++))


    if (!fresh.length) return
    conv.messages.push(...fresh)
    // 补进来的带 seq，按 seq 重排纠正顺序（pending 无 seq 仍排末尾）
    sortMessagesBySeq(conv)
    // 正在看的会话：把漏收的这些视为已读，推进已读位点并上报，避免重连后冒出假未读
    if (activeId.value === conv.id) {
      conv.lastReadSeq = conv.lastMsgSeq
      conv.unread = 0
      void patchSession(conv.chatId, { lastReadSeq: conv.lastReadSeq, unreadCount: 0 })
      reportRead(conv)
      scrollToBottom()
    }
  }

  // 断线重连后统一补齐：重拉会话列表（未读/摘要/位点按 max 合并，不回退）+ 补当前会话漏收消息。
  // HTTP 走 token 鉴权，独立于 WS 的 LOGIN 帧，重连一 open 即可安全拉取。
  async function resyncOnReconnect() {
    try {
      // 1. 会话列表最新信息（后端权威，合并落库后重渲染会话栏）
      await loadChats()
      // 2. 当前会话漏收消息（仅已 hydrate 的当前会话需要；未打开的会话下次打开自然拉取）
      const conv = conversations.find((c) => c.id === activeId.value)
      if (conv?.chatId && hydratedChats.has(conv.chatId)) {
        await resyncConversationMessages(conv)
      }
    } catch (err) {
      console.warn('[重连] 数据补齐失败：', err)
    }
  }

  // ---------- 会话列表（本地会话表 IndexedDB + /chat/pull-chat） ----------
  const loadingChats = ref(false)

  // 从本地会话表（IndexedDB）读取并渲染会话栏；展示数据以本表为准
  async function refreshConversationsFromDB() {
    const myId = store.userId
    if (!myId) return
    const sessions = await getAllSessions(myId)
    if (sessions.length) mergeChats(sessions)
  }

  // 拉取会话列表：后端结果与本地会话合并后 upsert 进本地会话表，再从表里渲染
  // （位点取两侧最大值，保证刷新/重连后未读、已读位点不丢，也不被后端滞后值回退）
  async function loadChats() {
    const myId = store.userId
    if (!myId) return
    loadingChats.value = true
    try {
      const list = await chat.loadChats(myId)
      if (list) {
        const existing = await getAllSessions(myId)
        const byChatId = new Map(existing.map((s) => [s.chatId, s]))
        const merged = list.map((c) =>
          mergeServerSession(voToSession(c, myId), byChatId.get(c.chatId)),
        )
        await putSessions(merged)
        await refreshConversationsFromDB()
        // 预加载各群会话成员：列表摘要要显示「发送人昵称:内容」，需要成员昵称；
        // 收到新消息时若成员未加载会取不到昵称。并发拉取，失败静默（已内建缓存去重）。
        void preloadGroupMembers()
      }
    } finally {
      loadingChats.value = false
    }
  }

  // 首次进入聊天页的会话列表加载（带冷启动兜底重试）。
  // 首次登录时后端刚建连(LOGIN)，会话收件箱可能尚未就绪，此刻 pullChat 会返回空；
  // 本地会话表又是冷的（无历史缓存），会话栏就会空着，直到用户手动刷新才有——这就是本次要修的问题。
  // 处理：仅当「本地无缓存 且 拉取结果为空」时短暂重试几次，等后端就绪后自动补上，无需手动刷新。
  // 刷新/再次登录（本地已有会话缓存）不会触发重试，genuinely 空会话账号最多多拉几次即停。
  const INITIAL_LOAD_RETRIES = 5
  const INITIAL_LOAD_RETRY_DELAY = 500
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

  async function initialLoadChats() {
    await loadChats()
    // 已渲染出会话（后端就绪或本地有缓存），无需重试
    if (conversations.length) return
    // 本地会话表已有数据 → 属于刷新/再次登录场景，空列表是真实状态，不重试
    const hadLocalCache = (await getAllSessions(store.userId)).length > 0
    if (hadLocalCache) return
    // 冷启动且拉取为空：疑似后端收件箱未就绪，短暂重试直到拿到数据或次数用尽
    for (let i = 0; i < INITIAL_LOAD_RETRIES && !conversations.length; i++) {
      await sleep(INITIAL_LOAD_RETRY_DELAY)
      await loadChats()
    }
  }

  // 为所有群会话预加载成员列表（供列表摘要「发送人昵称:内容」与 @ 浮层）。
  // ensureMentionMembers 内建按 groupId 缓存，重复调用不会重复请求。
  function preloadGroupMembers() {
    for (const conv of conversations) {
      if (conv.isGroup && conv.id) void ensureMentionMembers(conv.id)
    }
  }

  // 将会话列表合并到 conversations：已存在的更新资料、保留消息；新会话新增；已移除的删掉。
  // 入参兼容后端 LinkChatInfoVO 与本地会话表 StoredSession（字段同构）。
  function mergeChats(list: (LinkChatInfoVO | StoredSession)[]) {
    // hidden 的会话不在聊天栏展示
    const valid = list.filter((c) => !c.hidden)
    // 以对端 id（targetId）为本地会话主键，与消息收发的 conversationId/rcvId 对齐
    const ids = new Set(valid.map((c) => c.targetId))

    // 移除已不在列表中的会话（被隐藏/删除）
    for (let i = conversations.length - 1; i >= 0; i--) {
      const conv = conversations[i]
      if (conv && !ids.has(conv.id)) conversations.splice(i, 1)
    }

    // 新增或更新
    for (const c of valid) {
      upsertConversationInList(c)
    }

    sortConversations()
    // 登录/刷新后不默认选中任何会话，保持空状态，由用户主动点击进入
  }

  // 把单条会话 upsert 进内存会话列表（不排序、不删除其他会话）：
  // 已存在按 targetId 更新资料、保留消息；不存在则新增。供 mergeChats 与实时事件（被邀请进群）复用。
  function upsertConversationInList(c: LinkChatInfoVO | StoredSession) {
    const isGroup = c.type === 2
    // 优先使用后端返回的 unreadCount，如果没有则通过 seq 计算
    const unread = 'unreadCount' in c && typeof c.unreadCount === 'number'
      ? c.unreadCount
      : unreadOf(c.lastMsgSeq, c.lastReadSeq)
    // atList（未读 @我 的 seq）后端会话 VO 与本地会话表都带；发送者元信息仅本地会话表带
    const atList = c.atList ?? []
    const lastMsgSndName = 'lastMsgSndName' in c ? c.lastMsgSndName : undefined
    const lastMsgFromMe = 'lastMsgFromMe' in c ? c.lastMsgFromMe : undefined
    const lastMsgHasMention = 'lastMsgHasMention' in c ? c.lastMsgHasMention : undefined
    // 列表摘要：通知消息（lastMsgType === NOTICE_MESSAGE）的 lastMsgSummary 是
    // JoinGroupNoticeData 的 JSON 串，按当前用户视角解析成展示文案；系统消息
    // （SYSTEM_MESSAGE）的摘要是 SystemData 的 JSON 串，按 action 分派渲染成
    // 「🧧 张三领取了我的红包」这类文案；通话记录
    // （RTC_CALL_MESSAGE）的摘要是 LinkRtcCallData 的 JSON 串，解析成
    // 「[语音通话] 未接通」这类文案；红包（RED_PACK_MESSAGE）同理解析成
    // 「[红包] 祝福语」；其余类型直接用摘要。
    const summaryText =
      c.lastMsgType === MessageType.NOTICE_MESSAGE
        ? noticeSummaryOf(c.lastMsgSummary || '', store.userId, (uid) =>
            resolveUserName(c.targetId, uid),
          )
        : c.lastMsgType === MessageType.SYSTEM_MESSAGE
          ? systemSummaryOfRaw(c.lastMsgSummary || '', {
              myId: store.userId,
              nameOf: (uid) => resolveUserName(c.targetId, uid),
            })
          : c.lastMsgType === MessageType.RTC_CALL_MESSAGE
            ? rtcSummaryOfRaw(c.lastMsgSummary || '')
            : c.lastMsgType === MessageType.RED_PACK_MESSAGE
              ? redPackSummaryOfRaw(c.lastMsgSummary || '')
              : c.lastMsgSummary || ''
    const exist = conversations.find((conv) => conv.id === c.targetId)
    if (exist) {
      exist.chatId = c.chatId
      exist.type = c.type
      exist.category = c.category
      exist.isGroup = isGroup
      exist.name = c.title || c.targetId
      exist.avatar = c.avatar
      exist.ownerId = c.ownerId
      exist.lastReadSeq = c.lastReadSeq
      exist.lastMsgSeq = c.lastMsgSeq
      exist.unread = unread
      exist.showTop = c.showTop
      exist.silence = c.silence
      exist.hidden = c.hidden
      exist.active = c.active ?? true
      exist.lastMsgTime = c.lastMsgTime
      exist.lastMsgType = c.lastMsgType
      exist.atList = atList
      exist.lastMsgSndName = lastMsgSndName
      exist.lastMsgFromMe = lastMsgFromMe
      exist.lastMsgHasMention = lastMsgHasMention
      // 更新列表摘要和时间（summaryText 已根据 lastMsgType 解析过）
      exist.lastMsgSummary = summaryText
      exist.time = formatTime(c.lastMsgTime)
    } else {
      conversations.push({
        id: c.targetId,
        chatId: c.chatId,
        type: c.type,
        category: c.category,
        isGroup,
        name: c.title || c.targetId,
        avatar: c.avatar,
        color: colorOf(c.targetId),
        lastMsgSummary: summaryText,
        time: c.lastMsgTime ? formatTime(c.lastMsgTime) : '',
        unread,
        online: false,
        ownerId: c.ownerId,
        lastReadSeq: c.lastReadSeq,
        lastMsgSeq: c.lastMsgSeq,
        showTop: c.showTop,
        silence: c.silence,
        hidden: c.hidden,
        active: c.active ?? true,
        lastMsgTime: c.lastMsgTime,
        lastMsgType: c.lastMsgType,
        atList,
        lastMsgSndName,
        lastMsgFromMe,
        lastMsgHasMention,
        messages: [],
      })
    }
  }

  // 实时收到一条新会话（如被邀请进群的 JOIN_GROUP 推送）：合并落本地会话表后，
  // 加入内存会话列表并重排序。hidden 的会话不展示。供事件处理器（ChatContext）调用。
  async function upsertConversation(vo: LinkChatInfoVO) {
    const myId = store.userId
    if (!myId || !vo?.chatId) return
    // 与本地已有记录合并（位点取两侧最大值），再落库，保证刷新后不丢、未读/位点不回退
    const local = await getSession(vo.chatId)
    const merged = mergeServerSession(voToSession(vo, myId), local)
    await putSession(merged)
    if (merged.hidden) return
    upsertConversationInList(merged)
    sortConversations()
  }

  // 确保会话存在于列表中，不存在则从后端查询并插入。收到消息时如果本地会话列表
  // 没有该会话，调用此方法获取会话信息并加入列表。
  async function ensureConversation(chatId: string) {
    const myId = store.userId
    if (!myId || !chatId) return
    // 检查会话是否已存在
    const existsByChatId = conversations.some((c) => c.chatId === chatId)
    if (existsByChatId) return
    // 不存在，调用后端查询单个会话
    try {
      const vo = await chat.getChat(myId, chatId)
      if (!vo) {
        console.warn('[ensureConversation] 查询会话失败：chatId=', chatId)
        return
      }
      // 插入会话列表
      await upsertConversation(vo)
    } catch (err) {
      console.error('[ensureConversation] 查询会话异常：', err)
    }
  }

  // 会话栏排序：置顶会话整体排在普通会话之前；同为置顶或同为普通时，
  // 都按最后一条消息时间倒序（置顶之间也参与排序）。
  // 实时收发消息更新了 lastMsgTime 后需重新调用，否则列表顺序会停留在上次拉取时。
  function sortConversations() {
    conversations.sort((a, b) => {
      if (Boolean(a.showTop) !== Boolean(b.showTop)) {
        return Number(Boolean(b.showTop)) - Number(Boolean(a.showTop))
      }
      return (b.lastMsgTime ?? 0) - (a.lastMsgTime ?? 0)
    })
  }

  // ---------- 好友列表（联系人，仅刷新 store，不再驱动会话） ----------
  const loadingFriends = ref(false)

  // 拉取好友列表（经 friendStore）供联系人使用
  async function loadFriends() {
    const myId = store.userId
    if (!myId) return
    loadingFriends.value = true
    try {
      await friend.loadFriends(myId)
    } finally {
      loadingFriends.value = false
    }
  }

  // ---------- 连接状态 & 刷新后自动重连 ----------
  const connStatus = ref(tcpClient.currentStatus)

  const connText = computed(() => {
    switch (connStatus.value) {
      case 'open':
        return '已连接'
      case 'connecting':
        return '连接中…'
      case 'reconnecting':
        return '重连中…'
      case 'closing':
        return '关闭中…'
      default:
        return '未连接'
    }
  })

  // 刷新后恢复上次选中的会话：仅当该会话仍存在于列表中才恢复，
  // 避免恢复到一个已被删除/隐藏的会话。
  function restoreActiveConversation() {
    if (activeId.value) return // 已有选中（如收到推送切换），不覆盖
    const saved = localStorage.getItem(ACTIVE_CONV_KEY)
    if (saved && conversations.some((c) => c.id === saved)) {
      activeId.value = saved
    }
  }

  // 当前会话切换：先对「上一个会话」做离开处理（上报已读位点），
  // 再对「新会话」做进入处理（清未读、推进已读位点、加载历史消息）。
  // 用 watch 的 (新值, 旧值) 天然拿到「上一次会话 id」，无需另存变量。
  watch(activeId, (newId, oldId) => {
    if (oldId && oldId !== newId) {
      const prev = conversations.find((c) => c.id === oldId)
      if (prev) leaveConversation(prev)
    }
    // 记住当前选中会话，刷新后恢复（空串表示未选中，清掉记录）
    if (newId) localStorage.setItem(ACTIVE_CONV_KEY, newId)
    else localStorage.removeItem(ACTIVE_CONV_KEY)
    const conv = conversations.find((c) => c.id === newId)
    if (conv?.chatId) void enterConversation(conv)
  })

  // ---------- 事件处理器接入 ----------
  // 暴露给处理器的共享上下文（只读引用响应式状态 + 控制层操作）
  // ---------- RTC 来电（收到对端 RTCEventType.CALL） ----------
  // 来电弹窗的显隐与数据；接受/拒绝由视图层驱动（onIncomingCall 仅置位）。
  const incomingCall = ref<LinkRTCCall | null>(null)
  const showIncomingCall = ref(false)

  // 来电主叫的展示名/头像：优先取本地会话（sndId 即对端 id），取不到用 id 兜底
  const incomingCaller = computed(() => {
    const id = incomingCall.value?.sndId
    const conv = id ? conversations.find((c) => c.id === id) : undefined
    return { name: conv?.name || id || '', avatar: conv?.avatar || '' }
  })

  function onIncomingCall(callData: LinkRTCCall) {
    incomingCall.value = callData
    showIncomingCall.value = true
  }

  // 通话结束信号：收到对端 CANCEL/HANG_UP 时自增，视图层 watch 它关闭通话弹窗。
  // 用计数器而非布尔，保证每次结束都能触发 watch（即使上次没被重置）。
  const callEndTick = ref(0)
  function onCallEnded() {
    // 关闭来电框（若还在响铃）
    showIncomingCall.value = false
    incomingCall.value = null
    // 通知视图关闭进行中的通话弹窗
    callEndTick.value++
  }

  const ctx: ChatContext = {
    conversations,
    friendRequests,
    hydratedChats,
    get activeId() {
      return activeId.value
    },
    getMyId,
    // 处理器侧的昵称解析走全量兜底链（群成员 → 好友 → 会话），不只看群成员缓存
    resolveMemberName: resolveUserName,
    scrollToBottom,
    sortConversations,
    loadFriends,
    loadChats,
    upsertConversation,
    ensureConversation,
    onIncomingCall,
    onCallEnded,
    setBotThinking,
  }

  const handlers = createEventHandlers()
  // 处理器取消订阅句柄 + 连接状态、发送失败的取消订阅句柄
  const offHandlers: Array<() => void> = []
  let offStatus: (() => void) | null = null
  let offFailed: (() => void) | null = null

  // 使用全局消息处理器，确保即使聊天页卸载也能接收消息
  // 每次挂载时都重新注册，使用最新的 ctx
  globalMessageHandler.unregister()
  globalMessageHandler.register(ctx)

  // 刷新/关闭浏览器前上报当前会话已读位点
  function onBeforeUnload() {
    reportReadOnExit(conversations.find((c) => c.id === activeId.value))
  }

  // 个人信息框的在线/离线：跟随 TCP 连接状态（已连接=在线，其余=离线）
  watch(
    connStatus,
    (s) => {
      currentUser.status = s === 'open' ? '在线' : '离线'
    },
    { immediate: true },
  )

  // 断线重连检测：连接从「非 open」恢复到「open」时补齐数据。
  // 首次 open（登录/刷新首连）不触发——那时 onMounted 已走 loadChats + 进会话 hydrate；
  // 只有之前已经连上过、后来断开再连回来的才算「重连」，需要补断线期间漏收的消息与会话变更。
  let hasOpenedOnce = false
  watch(connStatus, (s) => {
    if (s !== 'open') return
    if (!hasOpenedOnce) {
      hasOpenedOnce = true
      return
    }
    console.log('[重连] 连接恢复，补齐会话列表与当前会话最新消息')
    void resyncOnReconnect()
  })

  // 监听 activeId 变化：从通话页返回时，如果会话已经 hydrate 过，重新同步消息
  // 注意：这里只处理会话切换的情况，不处理从其他页面返回的情况（那个由 enterConversation 处理）
  let lastActiveId = activeId.value
  watch(activeId, (newId, oldId) => {
    console.log('[会话切换] activeId 变化:', oldId, '->', newId)
    // 从空到有值的情况（页面初始化/返回）不处理，由外部调用 enterConversation 负责
    if (!oldId || !newId) return

    const conv = conversations.find((c) => c.id === newId)
    if (!conv) {
      console.log('[会话切换] 未找到会话:', newId)
      return
    }

    // 如果会话已经 hydrate 过（用户在会话间切换），重新同步消息
    if (hydratedChats.has(conv.chatId)) {
      console.log('[会话切换] 会话已 hydrate，重新同步消息:', conv.chatId)
      void resyncConversationMessages(conv)
    } else {
      // 如果会话还没有 hydrate 过，调用 enterConversation 进行首次加载
      console.log('[会话切换] 会话首次打开，进行 hydrate:', conv.chatId)
      void enterConversation(conv)
    }

    lastActiveId = newId
  })

  onMounted(() => {
    offStatus = tcpClient.onStatus((s) => (connStatus.value = s))

    // 刷新/关闭浏览器：上报当前会话已读位点（keepalive fetch，随卸载仍能发完）。
    // 配合 loadChats 的位点 max 合并兜底，即使偶发上报失败，刷新后本地位点也不会回退。
    window.addEventListener('beforeunload', onBeforeUnload)

    // 全局消息处理器已在上面注册，这里不再重复注册本地处理器

    // 订阅消息发送失败：重发耗尽仍未收到 ACK，把对应气泡标记为发送失败
    offFailed = ackResender.onFailed((backendId) => {
      markMessageFailed(backendId)
    })

    // 关键：刷新后页面重建，WebSocket 已随旧页面销毁。
    // 只要本地仍有登录态，就自动重连，让用户无感恢复。
    if (localStorage.getItem('token') && !tcpClient.isConnected) {
      console.log('[聊天页] 检测到登录态但未连接，自动建立连接（刷新后恢复）')
      tcpClient.connect()
    }

    // 先用本地会话表（IndexedDB）即时渲染会话栏，进页面就有数据且未读/位点不丢，
    // 渲染完成后恢复上次选中的会话（刷新前选中的会话不被刷掉）
    void refreshConversationsFromDB().then(() => {
      restoreActiveConversation()
      // 恢复会话后，如果会话已经 hydrate 过，同步消息（处理从通话页返回的情况）
      void nextTick(() => {
        const active = conversations.find((c) => c.id === activeId.value)
        if (active && hydratedChats.has(active.chatId)) {
          console.log('[聊天页] 会话已 hydrate，重新同步消息:', active.chatId)
          void resyncConversationMessages(active)
        }
      })
    })
    // 再拉一次刷新（后端结果 upsert 进会话表后重渲染）；好友列表（联系人）也刷新一遍。
    // 后端列表回来后再尝试恢复一次：覆盖本地会话表为空、仅后端有该会话的情况。
    // 首次登录冷启动时后端收件箱可能未就绪，initialLoadChats 会兜底重试，避免要手动刷新才有会话。
    initialLoadChats().then(restoreActiveConversation)
    loadFriends()
  })

  onUnmounted(() => {
    // 离开聊天页（路由跳走/卸载）也算离开当前会话，上报一次已读位点
    const active = conversations.find((c) => c.id === activeId.value)
    if (active) leaveConversation(active)

    window.removeEventListener('beforeunload', onBeforeUnload)

    offStatus?.()
    // 不再解绑全局消息处理器，让它持续接收消息
    // offHandlers.forEach((off) => off())
    // offHandlers.length = 0
    offFailed?.()
  })
  return {
    // 状态
    currentUser,
    /** 当前登录用户 id（凭据优先、store 兜底）。群通话选人时要据此排除自己 */
    getMyId,
    conversations,
    filteredConversations,
    activeId,
    activeConversation,
    hasActiveConversation,
    // RTC 来电
    incomingCall,
    showIncomingCall,
    incomingCaller,
    callEndTick,
    search,
    composerRef,
    composerEmpty,
    mentionMembers,
    canMentionAll,
    memberNameOf,
    resolveUserName,
    messageListRef,
    // @我 浮动跳转
    showAtJump,
    jumpNextAt,
    highlightMsgId,
    // 引用消息（回复）
    replyTarget,
    startReply,
    cancelReply,
    // 转发（多选）
    forwardMode,
    forwardSelectedIds,
    forwardSelectedCount,
    showForwardPick,
    forwardTargetIds,
    forwarding,
    startForward,
    toggleForwardSelect,
    cancelForward,
    openForwardPick,
    closeForwardPick,
    toggleForwardTarget,
    confirmForward,
    jumpToQuote,
    showNotifications,
    showEmoji,
    fileInputRef,
    imageInputRef,
    videoInputRef,
    pendingImages,
    emojis,
    typingMap,
    notifications,
    unreadNotifications,
    sendDisabled,
    composerDisabled,
    connStatus,
    connText,
    loadingChats,
    loadingFriends,
    // 用户菜单
    showUserMenu,
    toggleUserMenu,
    onAddFriend,
    onLogout,
    // 添加好友
    showAddFriend,
    searchKeyword,
    searching,
    searched,
    searchResult,
    openAddFriend,
    closeAddFriend,
    doSearchUser,
    addFriend,
    // 新朋友
    friendRequests,
    showNewFriends,
    pendingFriendCount,
    openNewFriends,
    closeNewFriends,
    acceptFriend,
    rejectFriend,
    markFriendRequestProcessed,
    // 发起群聊
    showGroupChat,
    groupSelectedIndexes,
    groupCandidates,
    creatingGroup,
    openGroupChat,
    closeGroupChat,
    toggleGroupMember,
    createGroupChat,
    // 会话操作
    selectConversation,
    // 发送/输入
    sendMessage,
    onMentionClick,
    triggerImage,
    triggerVideo,
    triggerFile,
    onImagePicked,
    onVideoPicked,
    onFilePicked,
    removePendingImage,
    // 通知
    toggleNotifications,
    markAllRead,
    // 头部三个点菜单
    showHeaderMenu,
    toggleHeaderMenu,
    openProfileInfo,
    // 我的个人信息
    showMyProfile,
    openMyProfile,
    closeMyProfile,
    copyUserNo,
    // 钱包
    showWallet,
    walletLoading,
    walletLoadingMore,
    walletHasMore,
    walletBalance,
    walletRecords,
    walletCreated,
    walletPassword,
    walletPasswordConfirm,
    walletIniting,
    submitInitWallet,
    openWallet,
    closeWallet,
    loadMoreWallet,
    withdrawWallet,
    // 充值（密钥兑换）
    showRecharge,
    rechargeSecretKey,
    rechargeRedeeming,
    openRecharge,
    closeRecharge,
    submitRecharge,
    // 红包
    showRedPacket,
    packetIsGroup,
    packetAmount,
    packetCount,
    packetBlessing,
    packetPassword,
    packetSending,
    openRedPacket,
    closeRedPacket,
    sendRedPacket,
    // 红包详情 / 领取
    showPacketDetail,
    packetDetailCover,
    packetDetailLoading,
    packetGrabbing,
    packetDetail,
    packetDetailBlessing,
    packetDetailSender,
    onRedPackClick,
    viewPacketDetail,
    grabRedPacket,
    closePacketDetail,
    // 群信息 / 群成员
    showGroupInfo,
    groupMembers,
    loadingMembers,
    fetchGroupMembers,
    canManageMembers,
    isCreator,
    openGroupInfo,
    closeGroupInfo,
    inviteGroupMember,
    removeGroupMember,
    setGroupAdmin,
    // 邀请成员进群
    showInviteMember,
    inviteSelectedIndexes,
    inviting,
    inviteCandidates,
    closeInviteMember,
    toggleInviteMember,
    confirmInviteMembers,
    // 移除群成员
    showRemoveMember,
    removeSelectedIds,
    removing,
    removableMembers,
    closeRemoveMember,
    toggleRemoveMember,
    confirmRemoveMembers,
    // 添加管理员
    showSetAdmin,
    adminSelectedIds,
    settingAdmin,
    adminCandidates,
    closeSetAdmin,
    toggleSetAdmin,
    confirmSetAdmins,
    // 展示用纯函数
    avatarChar,
  }
}
