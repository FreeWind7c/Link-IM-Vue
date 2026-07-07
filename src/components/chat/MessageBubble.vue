<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Conversation, Message } from '@/entity'
import { userStore } from '@/store/user'
import { isQuotableType, noticeLinesOf, parseMentionContent } from '@/utils/chat'
import ConvAvatar from './ConvAvatar.vue'

/**
 * 单条消息气泡（含头像 + 内容 + 元信息）。
 * 按 kind 渲染文本/图片/视频/文件，自己发的消息靠右、带发送状态。
 * 文本消息按 {@uid}/{@all} 占位符切分，@块高亮可点（昵称优先最新群昵称、兜底快照）。
 * 通知消息（kind === 'notice'）居中、无气泡、无头像，文案按「当前用户视角」决定。
 * 引用消息（msg.quote 有值）在气泡下方展示引用条，点击跳转到原消息。
 * 右键消息弹出菜单（引用等操作）；语音/红包/转账、通知、发送中消息不弹「引用」。
 * conversation 用于取对端头像信息；meAvatar 为自己头像占位字符。
 */
const props = defineProps<{
  msg: Message
  conversation: Conversation
  meAvatar: string
  /** 取某 userId 在当前群的最新昵称（渲染 @块用，拉不到回退快照/uid） */
  resolveName?: (userId: string) => string | undefined
  /** 是否高亮（@我 浮动跳转 / 引用跳转定位到本条时短暂高亮） */
  highlighted?: boolean
}>()

const emit = defineEmits<{
  (e: 'mention-click', userId: string): void
  /** 点击气泡的「引用」入口：引用本条消息回复 */
  (e: 'reply', msg: Message): void
  /** 点击引用条：跳转到被引用的原消息 */
  (e: 'quote-click', msg: Message): void
}>()

const store = userStore()

/**
 * 入群通知展示文案（可能多行），措辞规则见 noticeLinesOf。
 * 无结构化数据时（旧消息）回退到 msg.text。
 */
const noticeLines = computed<string[]>(() => {
  const lines = noticeLinesOf(props.msg.notice, store.userId)
  if (lines.length) return lines
  return props.msg.text ? [props.msg.text] : []
})

/** 文本消息按占位符切分成段（文本 / @成员 / @全体），供分片渲染 */
const textSegments = computed(() =>
  parseMentionContent(props.msg.text, {
    resolveName: props.resolveName,
    snapshots: props.msg.mentions,
  }),
)

/** 引用预览是否为图片/视频（带缩略图展示） */
const quoteHasThumb = computed(() => !!props.msg.quote?.thumbUrl)

/**
 * 引用条展示的原发送者昵称。
 * 后端实时推送的 quote 带 sndName，直接用；但 pull-message 拉历史时 quote 只有 sndId，
 * 此时按 sndId 本地解析：本人 → 自己昵称；群聊 → 成员最新昵称（resolveName）；
 * 单聊对端 → 会话名。都拉不到再兜底 sndId。
 */
const quoteName = computed<string>(() => {
  const q = props.msg.quote
  if (!q) return ''
  if (q.sndName) return q.sndName
  const myId = store.userId
  if (q.sndId && q.sndId === myId) return store.userInfo?.nickName || '我'
  if (props.conversation.isGroup) {
    const name = props.resolveName?.(q.sndId)
    if (name) return name
  } else {
    // 单聊：非本人即对端，用会话名
    if (q.sndId && q.sndId !== myId) return props.conversation.name || q.sndId
  }
  return q.sndId || ''
})

/** 本条消息是否可被引用（语音/红包/转账、通知不可引用；发送中未落 seq 也不可引用） */
const canReply = computed(() => isQuotableType(props.msg.type) && typeof props.msg.seq === 'number')

// ---------- 右键菜单 ----------
// 右键消息弹出操作菜单（当前仅「引用」）。用 fixed 定位到光标处，避免被消息滚动容器裁剪。
const menuOpen = ref(false)
const menuX = ref(0)
const menuY = ref(0)

function onContextMenu(e: MouseEvent) {
  // 通知消息、不可引用的消息（语音/红包/发送中）暂无可用操作，不弹菜单，走浏览器默认
  if (props.msg.kind === 'notice' || !canReply.value) return
  e.preventDefault()
  menuX.value = e.clientX
  menuY.value = e.clientY
  menuOpen.value = true
  // 延后一帧再注册全局关闭监听：当前这次 contextmenu 事件还在冒泡，
  // 若同步注册会立刻被它自身触发 closeMenu，导致菜单“刚开就关”。
  setTimeout(() => {
    window.addEventListener('click', closeMenu, { once: true })
    window.addEventListener('contextmenu', closeMenu, { once: true })
    window.addEventListener('scroll', closeMenu, { once: true, capture: true })
    window.addEventListener('keydown', onMenuKeydown)
  }, 0)
}

function onMenuKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') closeMenu()
}

function closeMenu() {
  menuOpen.value = false
  window.removeEventListener('click', closeMenu)
  window.removeEventListener('contextmenu', closeMenu)
  window.removeEventListener('scroll', closeMenu, { capture: true } as EventListenerOptions)
  window.removeEventListener('keydown', onMenuKeydown)
}

function onReplyFromMenu() {
  closeMenu()
  emit('reply', props.msg)
}

onBeforeUnmount(closeMenu)
</script>

<template>
  <!-- 通知消息：居中、无气泡、无头像 -->
  <div v-if="msg.kind === 'notice'" class="msg-notice" :data-msg-id="msg.id">
    <span v-for="(line, i) in noticeLines" :key="i" class="msg-notice-text">{{ line }}</span>
  </div>

  <div
    v-else
    class="msg-row"
    :class="{ mine: msg.fromMe, highlighted }"
    :data-msg-id="msg.id"
    @contextmenu="onContextMenu"
  >
    <ConvAvatar
      v-if="!msg.fromMe"
      class="msg-avatar"
      :name="conversation.name"
      :avatar="conversation.avatar"
      :color="conversation.color"
    />
    <div class="bubble-wrap">
      <!-- 图片消息：直接展示图片，不加气泡包裹 -->
      <img
        v-if="msg.kind === 'image' && msg.imageUrl"
        :src="msg.imageUrl"
        :alt="msg.text || '图片'"
        class="msg-image"
        loading="lazy"
      />
      <!-- 图片占位（无 url 时）：仍用气泡承载缩略图标 -->
      <div v-else-if="msg.kind === 'image'" class="bubble bubble-media">
        <div class="media-thumb">🖼️</div>
        <span class="media-name">{{ msg.text }}</span>
      </div>
      <!-- 视频消息：直接展示播放器，不加气泡包裹 -->
      <video
        v-else-if="msg.kind === 'video' && msg.videoUrl"
        :src="msg.videoUrl"
        class="msg-video"
        controls
        preload="metadata"
      ></video>
      <!-- 视频占位（无 url 时） -->
      <div v-else-if="msg.kind === 'video'" class="bubble bubble-media">
        <div class="media-thumb">🎬</div>
        <span class="media-name">{{ msg.text }}</span>
      </div>
      <!-- 文件消息 -->
      <div v-else-if="msg.kind === 'file'" class="bubble bubble-media">
        <div class="media-thumb file">📎</div>
        <span class="media-name">{{ msg.text }}</span>
      </div>
      <!-- 文本消息：按 {@uid}/{@all} 占位符切分，@块高亮可点 -->
      <div v-else class="bubble"><template
          v-for="(seg, i) in textSegments"
          :key="i"
        ><span
            v-if="seg.type !== 'text'"
            class="mention-chip"
            :class="{ all: seg.type === 'all' }"
            @click="seg.type === 'mention' && emit('mention-click', seg.userId)"
          >@{{ seg.name }}</span><template v-else>{{ seg.text }}</template></template></div>

      <!-- 引用条：在消息内容下方展示「原发送者昵称 : summary」（图片/视频类带小缩略图）；点击跳转到原消息 -->
      <div
        v-if="msg.quote"
        class="quote-bar"
        role="button"
        tabindex="0"
        title="点击查看原消息"
        @click="emit('quote-click', msg)"
        @keydown.enter.prevent="emit('quote-click', msg)"
      >
        <img v-if="quoteHasThumb" :src="msg.quote.thumbUrl" class="quote-thumb" alt="引用缩略图" />
        <span class="quote-text">
          <span class="quote-name">{{ quoteName }}</span>
          <span class="quote-sep">：</span>
          <span class="quote-summary">{{ msg.quote.summary }}</span>
        </span>
      </div>

      <div class="msg-meta">
        <span class="msg-time">{{ msg.time }}</span>
        <span
          v-if="msg.fromMe"
          class="msg-status"
          :class="{ read: msg.status === 'read', failed: msg.status === 'failed' }"
        >
          {{ msg.status === 'failed' ? '发送失败' : msg.status === 'read' ? '已读' : '已送达' }}
        </span>
      </div>
    </div>
    <div v-if="msg.fromMe" class="msg-avatar mine-avatar">{{ meAvatar }}</div>
  </div>

  <!-- 右键操作菜单：定位到光标处，点击/滚动/Esc 关闭 -->
  <Teleport to="body">
    <div
      v-if="menuOpen"
      class="msg-context-menu"
      :style="{ left: menuX + 'px', top: menuY + 'px' }"
    >
      <button class="msg-context-item" @click="onReplyFromMenu">引用</button>
    </div>
  </Teleport>
</template>
