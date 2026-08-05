<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { TUICallKit, TUIStore, StoreName } from '@trtc/calls-uikit-vue'
import { trtcManager } from '@/tcp/rtc/trtcManager'
import { ensureTrtc, trtcError } from '@/tcp/rtc/trtcBootstrap'
import { genMessageId } from '@/utils/chat'

/**
 * 群通话独立页（腾讯云 TRTC）。
 *
 * ── 为什么单独一个页面 ──
 * 通话界面全屏且要长时间停留，压在聊天页上会互相干扰（滚动、快捷键、遮挡）。
 * 独立成页后，通话期间聊天页是卸载状态——注意这意味着聊天页的 WebSocket
 * 事件处理器也随之解绑，通话中到达的消息不会实时入库，但回到聊天页时
 * 会通过 loadChats + 拉取补齐，消息不会丢。
 *
 * ── 主叫 / 被叫怎么进来 ──
 *  - 主叫：聊天页选完成员后 push 到本页，query 带 role=caller + 被叫名单，本页负责拨号；
 *  - 被叫：来电由引擎（groupCallSync 的 onIncoming）触发跳转，query 只带 role=callee。
 *    接听/拒接的按钮是 TUICallKit 自带的，我方不做接听弹窗。
 *
 * ── 界面只能有一个 ──
 * TUICallKit 读的是全局通话状态（TUIStore），同一时刻挂两个实例会争夺同一份状态、
 * 弹出两套界面。所以全应用只有这里挂它，聊天页不再常驻挂载。
 */

const route = useRoute()
const router = useRouter()

/**
 * TUICallKit 的通话状态取值。包入口没有导出 CallStatus 枚举
 * （types/index.d.ts 的 export 列表里没有它），故按其字符串值写死。
 */
const CALL_IDLE = 'idle'

/** 拨号中/等待中的提示，通话界面渲染出来之前先给点反馈 */
const hint = ref('正在接入通话…')

/** 是否观察到过「非空闲」状态。用它区分「通话还没开始」和「通话已经结束」 */
let sawActive = false
/** 兜底定时器：迟迟没进入通话状态就退回聊天页，避免卡在空白页 */
let fallbackTimer: ReturnType<typeof setTimeout> | null = null
/** 是否已经离开，避免重复 router 跳转 */
let left = false

/** 回聊天页。用 replace：通话页不该留在历史里，否则「后退」会回到一个已经结束的通话 */
function leave(reason?: string) {
  if (left) return
  left = true
  if (reason) console.log('[GroupCall] 离开通话页：', reason)
  void router.replace({ name: 'chat' })
}

/**
 * 通话状态变化。TRTC 侧结束通话（自己挂断、对方挂断、全员拒接/超时）
 * 最终都会回到 idle，据此退回聊天页——比逐个监听引擎的结束事件可靠得多，
 * 那些事件在不同角色、不同结束原因下触发得并不齐（比如被叫自己拒接）。
 */
function onCallStatus(status?: unknown) {
  const s = String(status ?? CALL_IDLE)
  if (s !== CALL_IDLE) {
    sawActive = true
    hint.value = ''
    return
  }
  // 通话曾经活过，现在回到空闲 = 结束了
  if (sawActive) leave('通话结束')
}

/** 主叫：真正拨号 */
async function dial(mode: 'voice' | 'video', chatId: string, userIds: string[]) {
  // messageId 在此生成，经 TRTC 的 userData 透传给所有被叫，
  // 使三端的状态上报归到同一条通话记录（详见 groupCallSync）
  const messageId = genMessageId()
  await trtcManager.call(userIds, mode, chatId, messageId)
  console.log('[GroupCall] 发起成功:', messageId)

  // 拨号已经发出，把 query 里的发起参数抹掉：
  // 否则用户在通话中刷新页面，本页会照着 query 再拨一次，凭空多出一通电话。
  void router.replace({
    name: 'group-call',
    query: { ...route.query, role: 'callee', users: undefined },
  })
}

onMounted(async () => {
  const ok = await ensureTrtc()
  if (!ok) {
    message.error(trtcError.value ? `群通话不可用：${trtcError.value}` : '群通话初始化失败')
    leave('TRTC 未就绪')
    return
  }

  TUIStore.watch(StoreName.CALL, { callStatus: onCallStatus })
  // 被叫进来时通话状态往往已经是 calling 了（引擎先收到信令，我们才跳转），
  // 补读一次当前值，避免只等后续变更通知而错过初始状态
  onCallStatus(TUIStore.getData(StoreName.CALL, 'callStatus'))

  const role = String(route.query.role ?? '')
  const chatId = String(route.query.chatId ?? '')
  const groupName = String(route.query.groupName ?? '')
  const mode = route.query.mode === 'voice' ? 'voice' : 'video'
  const userIds = String(route.query.users ?? '')
    .split(',')
    .filter(Boolean)

  if (role === 'caller') {
    if (!chatId || userIds.length === 0) {
      message.error('通话参数缺失')
      leave('缺少 chatId 或被叫名单')
      return
    }
    hint.value = groupName ? `正在呼叫「${groupName}」…` : '正在呼叫…'
    try {
      await dial(mode, chatId, userIds)
    } catch (err) {
      console.error('[GroupCall] 发起失败:', err)
      message.error('发起通话失败')
      leave('拨号失败')
      return
    }
  }

  // 兜底：正常情况下拨号成功或来电都会让状态离开 idle。
  // 若 15 秒后仍没动静（拨号被静默吞掉、来电已被别的端接走等），退回聊天页而不是干等。
  fallbackTimer = setTimeout(() => {
    if (!sawActive) leave('等待超时，通话未建立')
  }, 15000)
})

onBeforeUnmount(() => {
  if (fallbackTimer) clearTimeout(fallbackTimer)
  TUIStore.unwatch(StoreName.CALL, { callStatus: onCallStatus })

  // 界面没了通话还活着（用户按浏览器后退、或被路由守卫踢走）：主动挂断。
  // 否则音视频流会在没有任何界面的情况下继续跑，用户既看不见也关不掉。
  const status = String(TUIStore.getData(StoreName.CALL, 'callStatus') ?? CALL_IDLE)
  if (status !== CALL_IDLE) void trtcManager.hangup()
})
</script>

<template>
  <div class="group-call-page">
    <TUICallKit class="group-call-kit" />
    <div v-if="hint" class="group-call-hint">{{ hint }}</div>
  </div>
</template>

<style scoped>
.group-call-page {
  position: fixed;
  inset: 0;
  background: #1a1a1a;
  overflow: hidden;
}

.group-call-kit {
  width: 100%;
  height: 100%;
}

/* 通话界面渲染出来之前的过渡提示，居中显示在黑底上 */
.group-call-hint {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.75);
  font-size: 15px;
  pointer-events: none;
}
</style>
