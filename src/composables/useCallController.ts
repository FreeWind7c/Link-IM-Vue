import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { trtcManager } from '@/tcp/rtc/trtcManager'
import { ensureTrtc, trtcError } from '@/tcp/rtc/trtcBootstrap'
import { groupCallSync } from '@/tcp/rtc/groupCallSync'
import { RtcMediaType } from '@/model/entity/LinkRTCCall'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'

/**
 * 通话控制器：按**会话类型**分流单聊与群聊通话。
 *
 * ── 为什么按会话类型而不是参与人数 ──
 * 单聊和群聊走的是两套完全独立的体系：
 *  - 单聊：自研 WebRTC，信令走我方 WebSocket（CALL/OFFER/ANSWER/CANDIDATE），
 *    后端是信令中枢，一对一点对点连接；
 *  - 群聊：腾讯云 TRTC，信令走腾讯云 IM 长连接，后端只做事后记账。
 *
 * 二者的信令通道、媒体通道、状态模型都不同，不能混用。早期版本按「参与人数」
 * 判断（1 人走 WebRTC、多人走 TRTC）是错的：群里只选 1 个人发起，也应该是
 * 群通话（走 TRTC、记在群会话里、其他成员能看到通话记录），而不是退化成单聊。
 *
 * ── 群通话为什么要先选成员 ──
 * 群可能有几十上百人，不能一点按钮就全员振铃。所以群聊的流程是
 * 「点通话 → 选成员 → 确认后才发起」，与单聊「点通话直接拨」不同。
 */

export type CallType = 'single' | 'group'
export type CallMode = 'voice' | 'video'

export interface SingleCallConfig {
  mode: CallMode
  /** 对端用户 ID（单聊会话的 id 即对方 userId） */
  peerId: string
  chatId: string
  peerName?: string
  peerAvatar?: string
}

export function useCallController() {
  const router = useRouter()

  // ---------- TRTC 初始化 / 来电跳转 ----------
  /**
   * 进聊天页就初始化 TRTC：不 init 不只是打不出去，**别人的来电也收不到**
   * （引擎根本不会触发 onCallReceived）。详见 trtcBootstrap。
   *
   * 同时注册来电回调：群通话的界面在独立的通话页，来电时要把用户带过去，
   * 否则 TUICallKit 没有挂载的地方，接听界面无从显示。
   */
  onMounted(() => {
    void ensureTrtc()

    groupCallSync.onIncoming((info) => {
      console.log('[CallController] 收到群通话来电，跳转通话页：', info)
      void router.push({
        name: 'group-call',
        query: {
          role: 'callee',
          chatId: info.chatId,
          mode: info.mediaType === RtcMediaType.VOICE ? 'voice' : 'video',
        },
      })
    })
  })

  onUnmounted(() => {
    // 只在离开聊天页时摘掉回调。通话页自己会挂载 TUICallKit，
    // 不需要（也不能）在那里再跳一次。
    groupCallSync.onIncoming(null)
  })

  // ---------- 单聊通话（自研 WebRTC） ----------
  const singleCallOpen = ref(false)
  const singleCallConfig = ref<SingleCallConfig | null>(null)

  // ---------- 群通话的成员选择 ----------
  /** 成员选择弹窗是否可见 */
  const memberPickOpen = ref(false)
  /** 本次待发起通话的媒体类型，选完成员后使用 */
  const pendingMode = ref<CallMode>('video')
  /** 已勾选的成员 ID */
  const pickedIds = ref<string[]>([])
  /** 可选成员（已排除自己，自己是发起人不需要被邀请） */
  const pickableMembers = ref<LinkGroupMemberVO[]>([])
  /** 成员列表加载中 */
  const loadingMembers = ref(false)
  /** 本次通话所属的群会话 */
  const pendingChatId = ref('')
  const pendingGroupName = ref('')

  const pickTitle = computed(() =>
    pendingMode.value === 'video' ? '选择视频通话成员' : '选择语音通话成员',
  )

  /**
   * 单聊：直接发起，无需选人。
   */
  function startSingleCall(config: SingleCallConfig) {
    if (!config.peerId) {
      console.error('[CallController] 单聊通话缺少对端 ID')
      return
    }
    singleCallConfig.value = { ...config }
    singleCallOpen.value = true
  }

  /**
   * 群聊：先打开成员选择弹窗，确认后才真正发起（见 {@link confirmGroupCall}）。
   *
   * 成员列表通过 `loadMembers` 现拉，而不是直接用外部缓存的 groupMembers——
   * 那份数据只在打开群信息抽屉时才加载，用户进群直接点通话会拿到空列表，
   * 或者更糟：上一个群的残留成员。
   *
   * @param mode        语音 / 视频
   * @param chatId      群会话 chatId
   * @param groupId     群 ID，用于拉取成员
   * @param myId        当前登录用户 ID
   * @param loadMembers 拉取群成员的方法
   * @param groupName   群名称，用于通话界面展示
   */
  async function pickGroupCallMembers(
    mode: CallMode,
    chatId: string,
    groupId: string,
    myId: string,
    loadMembers: (groupId: string) => Promise<LinkGroupMemberVO[]>,
    groupName?: string,
  ) {
    if (!trtcManager.isInitialized()) {
      // 走到这儿有两种情况：挂载时的初始化还没跑完（网络慢），或者它失败了。
      // 前者等一下就好（ensureTrtc 幂等，会复用在途的那个 Promise），后者重试一次再判。
      const ok = await ensureTrtc()
      if (!ok) {
        message.error(trtcError.value ? `群通话不可用：${trtcError.value}` : '群通话初始化失败')
        return
      }
    }
    if (!chatId || !groupId) {
      console.error('[CallController] 群通话缺少 chatId/groupId')
      return
    }

    // 先开弹窗再拉数据，避免网络慢时点击像没反应
    pickableMembers.value = []
    pickedIds.value = []
    pendingMode.value = mode
    pendingChatId.value = chatId
    pendingGroupName.value = groupName ?? ''
    memberPickOpen.value = true
    loadingMembers.value = true

    try {
      const members = await loadMembers(groupId)
      // 弹窗可能在请求返回前就被用户关掉了，此时不应再填充
      if (!memberPickOpen.value) return
      // 自己是发起人，不出现在被叫名单里
      pickableMembers.value = members.filter((m) => m.userId !== myId)
    } catch (err) {
      console.error('[CallController] 拉取群成员失败：', err)
    } finally {
      loadingMembers.value = false
    }
  }

  /** 勾选 / 取消勾选某个成员 */
  function toggleMember(userId: string) {
    const idx = pickedIds.value.indexOf(userId)
    if (idx >= 0) pickedIds.value.splice(idx, 1)
    else pickedIds.value.push(userId)
  }

  /**
   * 确认成员后发起群通话：**跳转到独立的通话页**，由它负责拨号与渲染界面。
   * 注意即使只选了 1 个人，走的仍是群通话（TRTC）——见文件头注释。
   *
   * 名单经 query 传递而不是存在本 composable 里：通话页是另一个组件，
   * 拿不到这里的 ref（composable 每次调用都是新的一份状态）。
   */
  function confirmGroupCall() {
    if (pickedIds.value.length < 1) return

    const userIds = [...pickedIds.value]
    memberPickOpen.value = false
    pickedIds.value = []

    void router.push({
      name: 'group-call',
      query: {
        role: 'caller',
        mode: pendingMode.value,
        chatId: pendingChatId.value,
        users: userIds.join(','),
        groupName: pendingGroupName.value || undefined,
      },
    })
  }

  /** 关闭成员选择（放弃发起） */
  function closeMemberPick() {
    memberPickOpen.value = false
    pickedIds.value = []
  }

  function closeSingleCall() {
    singleCallOpen.value = false
    singleCallConfig.value = null
  }

  return {
    // 单聊
    singleCallOpen,
    singleCallConfig,
    startSingleCall,
    closeSingleCall,

    // 群通话成员选择（确认后跳 /group-call，界面不在聊天页）
    memberPickOpen,
    pickableMembers,
    loadingMembers,
    pickedIds,
    pickTitle,
    pickGroupCallMembers,
    toggleMember,
    confirmGroupCall,
    closeMemberPick,
  }
}
