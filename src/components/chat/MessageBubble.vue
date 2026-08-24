<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Conversation, Message } from '@/entity'
import { userStore } from '@/store/user'
import {
  isQuotableType,
  noticeLinesOf,
  parseMentionContent,
  rtcMediaLabel,
  rtcTextOf,
  systemTextOf,
} from '@/utils/chat'
import { MessageType } from '@/enum/MessageType'
import { ChatSessionCategory } from '@/enum/ChatSessionCategory'
import { RtcMediaType } from '@/model/entity/LinkRTCCall'
import ConvAvatar from './ConvAvatar.vue'

/**
 * 单条消息气泡（含头像 + 内容 + 元信息）。
 * 按 kind 渲染文本/图片/视频/文件，自己发的消息靠右、带发送状态。
 * 文本消息按 {@uid}/{@all} 占位符切分，@块高亮可点（昵称优先最新群昵称、兜底快照）。
 * 通知消息（kind === 'notice'）居中、无气泡、无头像，文案按「当前用户视角」决定。
 * 系统消息（kind === 'system'）同样居中展示，文案按 data 体的 action 分派渲染
 * （如抢红包：我是发送者/领取者/旁观者三种措辞），人名由 userId 本地解析。
 * 通话记录（kind === 'rtc'）气泡内展示语音/视频图标 + 未接通/已拒绝/通话时长。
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
  /** 是否处于转发多选模式：为 true 时气泡显示勾选框、整行点击切换选中 */
  selectMode?: boolean
  /** 多选模式下本条是否已勾选 */
  selected?: boolean
}>()

const emit = defineEmits<{
  (e: 'mention-click', userId: string): void
  /** 点击气泡的「引用」入口：引用本条消息回复 */
  (e: 'reply', msg: Message): void
  /** 点击气泡的「转发」入口：进入多选转发并预选本条 */
  (e: 'forward', msg: Message): void
  /** 点击引用条：跳转到被引用的原消息 */
  (e: 'quote-click', msg: Message): void
  /** 多选模式下点击整行：切换本条勾选 */
  (e: 'toggle-select', msg: Message): void
  /** 点击红包封面：发送方看详情、接收方按状态领取 / 看详情 */
  (e: 'redpack-click', msg: Message): void
}>()

const store = userStore()

/**
 * 入群通知展示文案（可能多行），措辞规则见 noticeLinesOf。
 * 无结构化数据时（旧消息）回退到 msg.text。
 */
const noticeLines = computed<string[]>(() => {
  const lines = noticeLinesOf(props.msg.notice, store.userId, props.resolveName)
  if (lines.length) return lines
  return props.msg.text ? [props.msg.text] : []
})

/**
 * 按 userId 取展示昵称，供系统消息文案（「xx领取了我的红包」）解析人名。
 * 本人 → 自己昵称；其余交给 resolveName（控制层的多级兜底：群成员 → 好友 → 会话）；
 * 单聊再兜一层会话名。都取不到返回 undefined，由 systemTextOf 兜底成中性称呼，
 * 不把 userId 直接显示给用户。
 */
function displayNameOf(userId: string): string | undefined {
  if (!userId) return undefined
  if (userId === store.userId) return store.userInfo?.nickName || '我'
  const resolved = props.resolveName?.(userId)
  if (resolved) return resolved
  // 单聊：非本人即对端，用会话名
  if (!props.conversation.isGroup) return props.conversation.name || undefined
  return undefined
}

/**
 * 系统消息（kind === 'system'）展示文案，按 data 体里的 action 分派渲染，
 * 措辞规则见 systemTextOf（抢红包按「我是发送者 / 领取者 / 旁观者」出三种说法）。
 * 前端还未支持的 action 或字段缺失时回退到 msg.text。
 */
const systemText = computed<string>(() => {
  const text = systemTextOf(props.msg.system, { myId: store.userId, nameOf: displayNameOf })
  return text || props.msg.text || ''
})

/** 文本消息按占位符切分成段（文本 / @成员 / @全体），供分片渲染 */
const textSegments = computed(() =>
  parseMentionContent(props.msg.text, {
    resolveName: props.resolveName,
    snapshots: props.msg.mentions,
  }),
)

/**
 * 本条图片消息的全部图片 url。机器人会话一条提问可以带多张（BotMediaData.urls），
 * 普通会话没有 imageUrls，回退成 imageUrl 那一张。
 */
const imageList = computed(() => {
  const urls = props.msg.imageUrls?.filter(Boolean)
  if (urls?.length) return urls
  return props.msg.imageUrl ? [props.msg.imageUrl] : []
})

/**
 * 机器人（AI）会话里跟在媒体后面的提问文本。
 *
 * 只对 category=BOOT 生效：那边一条消息就是 BotQuestionData（media + question），
 * 媒体/文件和问题得一起显示；普通会话发图文是两条独立消息，媒体气泡的 text 只是 "[图片]" 占位，
 * 显示出来就成了重复，所以这里必须按会话分类卡死。
 */
const botCaption = computed(() => {
  if (props.conversation.category !== ChatSessionCategory.BOOT) return ''
  if (props.msg.kind !== 'image' && props.msg.kind !== 'video' && props.msg.kind !== 'file') return ''
  return props.msg.text?.trim() ?? ''
})

// ---------- 通话记录（kind === 'rtc'）----------
/** 本条通话记录是否为视频通话（决定气泡图标：摄像机 / 听筒）。后端 mediaType: 1=语音, 2=视频 */
const rtcIsVideo = computed(() => props.msg.rtc?.mediaType === 2)

/** 媒体类型文案：语音通话 / 视频通话 */
const rtcMediaText = computed(() => rtcMediaLabel(props.msg.rtc?.mediaType))

/**
 * 状态文案：未接通(0)/已拒绝(3) 直接显示状态；挂断(2) 显示 endTime-startTime
 * 算出的通话时长（满 1 小时 HH:mm:ss，否则 mm:ss）；已接通(1) 显示「通话中」。
 * 无结构化数据的旧消息回退到入库时的 text。
 */
const rtcText = computed(() => rtcTextOf(props.msg.rtc) || props.msg.text)

/** 引用预览是否为图片/视频（带缩略图展示） */
const quoteHasThumb = computed(() => !!props.msg.quote?.thumbUrl)

// ---------- 红包封面（kind === 'redpack'）----------
/** 祝福语：后端没给时按微信默认语兜底，封面不能空着 */
const redPackBlessing = computed(() => props.msg.redPack?.blessing || '恭喜发财，大吉大利')

/**
 * 直接从 msg.redPack 读取红包状态（message.data 中包含完整的红包信息）
 * 当收到 UPDATE_RED_PACKET 事件时，消息中的红包数据会被更新，UI 会自动刷新
 */
const redPackStatus = computed(() => {
  const status = props.msg.redPack?.status ?? 0
  const isGrabbed = props.msg.redPack?.claimantIds?.includes(store.userId) || false

  if (isGrabbed) return '已领取'
  if (status === 2) return '已过期'
  if (status === 1) return '已被领完'
  return '领取红包'
})

/** 红包是否进行中 */
const redPackIsOngoing = computed(() => (props.msg.redPack?.status ?? 0) === 0)

/** 红包是否已过期 */
const redPackIsExpired = computed(() => props.msg.redPack?.status === 2)

/** 用户是否已领取 */
const redPackGrabbed = computed(() =>
  props.msg.redPack?.claimantIds?.includes(store.userId) || false
)

/** 我已领过、或已抢完 / 已过期：封面置灰，点开只能看详情 */
const redPackDone = computed(
  () => redPackGrabbed.value || !redPackIsOngoing.value,
)

/** 拼手气红包在封面底栏标注「共 N 个」，单聊（totalCount<=1）不标 */
const redPackCountText = computed(() => {
  const n = props.msg.redPack?.totalCount ?? 0
  return n > 1 ? `共 ${n} 个` : ''
})

/** 点击封面：多选模式下不响应，交给整行的勾选逻辑 */
function onRedPackClick() {
  if (props.selectMode) return
  emit('redpack-click', props.msg)
}

// ---------- 文件消息（kind === 'file'）----------
/**
 * 格式化文件大小（字节 → 人类可读）
 * < 1KB: 显示字节; < 1MB: KB; < 1GB: MB; >= 1GB: GB
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

/**
 * 引用条展示的原发送者昵称。
 * 后端实时推送的 quote 带 sndName，直接用；但 pull-message 拉历史时 quote 只有 sndId，
 * 此时按 sndId 走 displayNameOf 的多级兜底解析，都拉不到用「对方」，不显示原始 sndId。
 */
const quoteName = computed<string>(() => {
  const q = props.msg.quote
  if (!q) return ''
  if (q.sndName) return q.sndName
  return displayNameOf(q.sndId) || '对方'
})

/** 本条消息是否可被引用（语音/红包/转账、通知不可引用；发送中未落 seq 也不可引用） */
const canReply = computed(() => isQuotableType(props.msg.type) && typeof props.msg.seq === 'number')

/**
 * 本条是否可转发：文本/图片/视频（有后端 id）可转发；语音/红包/通知、发送中（无 backendId）不可。
 * 与后端 forward.buildForwardMessage 支持的类型保持一致。
 */
const canForward = computed(() => {
  const t = props.msg.type
  return (
    !!props.msg.backendId &&
    (t === MessageType.TEXT_MESSAGE || t === MessageType.IMAGE_MESSAGE || t === MessageType.VIDEO_MESSAGE)
  )
})

/** 多选模式下点击整行：切换勾选（仅可转发的消息响应） */
function onRowClick() {
  if (!props.selectMode) return
  if (!canForward.value) return
  emit('toggle-select', props.msg)
}

function onForwardFromMenu() {
  closeMenu()
  emit('forward', props.msg)
}

// ---------- 右键菜单 ----------
// 右键消息弹出操作菜单（当前仅「引用」）。用 fixed 定位到光标处，避免被消息滚动容器裁剪。
const menuOpen = ref(false)
const menuX = ref(0)
const menuY = ref(0)

function onContextMenu(e: MouseEvent) {
  // 多选模式下屏蔽右键菜单，走浏览器默认
  if (props.selectMode) return
  // 通知/系统消息、既不可引用也不可转发的消息暂无可用操作，不弹菜单，走浏览器默认
  if (props.msg.kind === 'notice' || props.msg.kind === 'system') return
  if (!canReply.value && !canForward.value) return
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

  <!-- 系统消息（抢红包等）：与通知同样居中、无气泡、无头像，文案按 action + 当前用户视角生成。
       前端还未支持的 action 渲染不出文案，整条不占位（外层 template 不产生 DOM） -->
  <template v-else-if="msg.kind === 'system'">
    <div v-if="systemText" class="msg-notice msg-system" :data-msg-id="msg.id">
      <span class="msg-notice-text">{{ systemText }}</span>
    </div>
  </template>

  <div
    v-else
    class="msg-row"
    :class="{ mine: msg.fromMe, highlighted, 'select-mode': selectMode, 'select-disabled': selectMode && !canForward }"
    :data-msg-id="msg.id"
    @contextmenu="onContextMenu"
    @click="onRowClick"
  >
    <!-- 转发多选模式：行首勾选框（不可转发的消息置灰） -->
    <span
      v-if="selectMode"
      class="msg-select-check"
      :class="{ checked: selected, disabled: !canForward }"
    >
      <svg v-if="selected" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </span>
    <ConvAvatar
      v-if="!msg.fromMe"
      class="msg-avatar"
      :name="conversation.name"
      :avatar="conversation.avatar"
      :color="conversation.color"
    />
    <div class="bubble-wrap">
      <!-- 多图消息（机器人会话一条提问带多张图）：并排铺开，不加气泡包裹 -->
      <div v-if="msg.kind === 'image' && imageList.length > 1" class="msg-image-group">
        <img
          v-for="(url, i) in imageList"
          :key="i"
          :src="url"
          :alt="msg.text || '图片'"
          class="msg-image"
          loading="lazy"
        />
      </div>
      <!-- 图片消息：直接展示图片，不加气泡包裹 -->
      <img
        v-else-if="msg.kind === 'image' && msg.imageUrl"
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
      <!-- 文件消息：独立卡片，不套气泡 -->
      <a
        v-else-if="msg.kind === 'file' && msg.fileUrl"
        :href="msg.fileUrl"
        :download="msg.fileName"
        class="msg-file"
      >
        <div class="file-icon">📎</div>
        <div class="file-info">
          <div class="file-name">{{ msg.fileName || msg.text }}</div>
          <div class="file-meta">
            <span v-if="msg.fileSuffix" class="file-suffix">{{ msg.fileSuffix.toUpperCase() }}</span>
            <span v-if="msg.fileSize" class="file-size">{{ formatFileSize(msg.fileSize) }}</span>
          </div>
        </div>
      </a>
      <!-- 文件占位（无 url 时） -->
      <div v-else-if="msg.kind === 'file'" class="msg-file file-placeholder">
        <div class="file-icon">📎</div>
        <div class="file-info">
          <div class="file-name">{{ msg.fileName || msg.text }}</div>
        </div>
      </div>
      <!-- 通话记录：图标（语音/视频）+ 状态文案（未接通/已拒绝/通话时长 mm:ss） -->
      <div v-else-if="msg.kind === 'rtc'" class="bubble bubble-rtc">
        <span class="rtc-icon" aria-hidden="true">
          <svg v-if="rtcIsVideo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="m22 8-6 4 6 4V8Z" />
            <rect x="2" y="6" width="14" height="12" rx="2" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z" />
          </svg>
        </span>
        <span class="rtc-text">{{ rtcText }}</span>
        <span class="rtc-media">{{ rtcMediaText }}</span>
      </div>
      <!-- 红包封面：红色卡片，上区祝福语 + 状态，下区「红包」标注（拼手气带「共 N 个」）。
           点击后由父级决定看详情还是领取；已领完/已过期整卡置灰。 -->
      <div
        v-else-if="msg.kind === 'redpack'"
        class="msg-redpack"
        :class="{ done: redPackDone }"
        role="button"
        tabindex="0"
        :title="redPackDone ? '查看红包详情' : '查看红包'"
        @click.stop="onRedPackClick"
        @keydown.enter.prevent="onRedPackClick"
      >
        <div class="redpack-top">
          <span class="redpack-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3.5" y="3" width="17" height="18" rx="3" />
              <path d="M3.5 8.5c3 0 6-2 8.5-5.5 2.5 3.5 5.5 5.5 8.5 5.5" />
              <circle cx="12" cy="12.5" r="2.6" />
            </svg>
          </span>
          <div class="redpack-main">
            <div class="redpack-blessing">{{ redPackBlessing }}</div>
            <div class="redpack-status">{{ redPackStatus }}</div>
          </div>
        </div>
        <div class="redpack-foot">
          <span>红包</span>
          <span v-if="redPackCountText" class="redpack-count">{{ redPackCountText }}</span>
        </div>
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

      <!-- 机器人（AI）会话：媒体与提问是同一条消息（BotQuestionData = media + question），
           媒体渲染完再补一行提问文本。普通会话图文是两条消息，这里不能显示，否则重复。 -->
      <div v-if="botCaption" class="bubble bot-caption">{{ botCaption }}</div>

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
      <button v-if="canReply" class="msg-context-item" @click="onReplyFromMenu">引用</button>
      <button v-if="canForward" class="msg-context-item" @click="onForwardFromMenu">转发</button>
    </div>
  </Teleport>
</template>
