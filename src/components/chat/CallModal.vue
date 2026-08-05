<script setup lang="ts">
import { ref, watch, onBeforeUnmount, nextTick } from 'vue'
import { Modal, message } from 'ant-design-vue'
import {
  collectMedia,
  call,
  cancel as sendCancel,
  hangUp as sendHangUp,
  unanswered as sendUnanswered,
} from '@/tcp/handler/LinkRtcEventHandler'
import { RTC_CALL_TIMEOUT_MS, RtcMediaType } from '@/model/entity/LinkRTCCall'
import { rtcSession } from '@/tcp/rtc/rtcSession'

/**
 * 通话弹窗：语音 / 视频。
 *
 * 打开时按 mode 采集本地媒体（voice 只采音频；video 采音视频），
 * video 模式把本地流渲染到 <video>；voice 模式展示简单的语音通话界面。
 * 采集到的 MediaStream 通过 emit('stream') 抛给父级（父级去做 WebRTC/信令）。
 * 关闭时停止所有轨道、释放资源。
 *
 * 结束通话的三条路径（决定后端落的通话记录状态）：
 *  - 接通前主叫点挂断    → CANCEL     → 已取消(4)
 *  - 接通前超过 40s 无应答 → UNANSWERED → 未接听(5)
 *  - 接通后任一方挂断    → HANG_UP    → 挂断(2)，按 endTime-startTime 记时长
 */
const props = defineProps<{
  open: boolean
  /** 通话类型：voice 只采音频；video 采音视频 */
  mode: 'voice' | 'video'
  /** 对端显示名（标题/头像用） */
  peerName?: string
  /** 对端头像（语音界面展示） */
  peerAvatar?: string
  /** 对端用户 ID（发起通话请求的 rcvId） */
  peerId: string
  /** 会话记录 id（主叫发起 CALL 时带上，贯穿整通电话） */
  chatId: string
  /**
   * 是否由本端发起：
   *  - true（主叫）：采集成功后发送 RTCEventType.CALL 请求；
   *  - false（被叫接受）：只采集本地媒体并渲染，不再发 CALL。
   */
  initiate?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'close'): void
  /** 本地媒体流采集成功后抛给父级 */
  (e: 'stream', stream: MediaStream): void
  /** 采集失败（拒绝授权 / 无设备等） */
  (e: 'error', err: unknown): void
}>()

const localVideoRef = ref<HTMLVideoElement | null>(null)
const remoteVideoRef = ref<HTMLVideoElement | null>(null)
const remoteAudioRef = ref<HTMLAudioElement | null>(null)
const stream = ref<MediaStream | null>(null)
const hasRemote = ref(false)
const status = ref<'idle' | 'requesting' | 'ready' | 'error'>('idle')
const errMsg = ref('')
// 本地控制：静音 / 关闭摄像头（仅切换本地轨道 enabled，供父级信令层参考）
const muted = ref(false)
const cameraOff = ref(false)

// ---------- 呼叫超时（仅主叫）----------
// 主叫拨号后 RTC_CALL_TIMEOUT_MS（40s）内对方仍未接听，则自动取消本次通话：
// 向对端发 UNANSWERED（数据格式与 CANCEL 相同），后端据此把通话记录落成「未接听」。
/** 对端是否已接受（收到 ACCEPT）：置位后不再判定未接听 */
const accepted = ref(false)
let callTimeout: ReturnType<typeof setTimeout> | null = null

function clearCallTimeout() {
  if (callTimeout != null) {
    clearTimeout(callTimeout)
    callTimeout = null
  }
}

/** 对端已接受：清掉超时定时器，本通电话不再可能判定为未接听 */
function onPeerAccepted() {
  accepted.value = true
  clearCallTimeout()
}

/** 呼叫超时：发 UNANSWERED 通知对端，提示本端后关流关窗 */
function onCallTimeout() {
  callTimeout = null
  // 已接受（竞态：ACCEPT 与定时器几乎同时到）时不再判定未接听
  if (accepted.value) return
  sendUnanswered(props.peerId, mediaTypeOf())
  message.info('对方无应答')
  stopCapture()
  emit('update:open', false)
  emit('close')
}

/** 本通电话的媒体类型（0 语音 / 1 视频） */
function mediaTypeOf(): number {
  return props.mode === 'video' ? RtcMediaType.VIDEO : RtcMediaType.VOICE
}

// 采集媒体：voice → 仅 audio；video → audio + video
async function startCapture() {
  status.value = 'requesting'
  errMsg.value = ''
  try {
    // 采集本地媒体：voice → 仅音频；video → 音视频（交给 RTC handler 统一采集）
    const s = await collectMedia(props.mode)
    stream.value = s
    status.value = 'ready'
    muted.value = false
    cameraOff.value = false
    // 视频模式：把本地流渲染到 video 元素（需等 DOM 挂载）
    if (props.mode === 'video') {
      await nextTick()
      if (localVideoRef.value) {
        localVideoRef.value.srcObject = s
      }
    }
    // 建立 WebRTC 会话：绑定本地流 + 注册远端流渲染回调。
    // 主叫在收到对端 ACCEPT 后发 OFFER；被叫在收到 OFFER 后回 ANSWER —— 均由 rtcSession 处理。
    const mediaType = mediaTypeOf()
    rtcSession.setRemoteStreamHandler(onRemoteStream)
    rtcSession.setAcceptedHandler(onPeerAccepted)
    rtcSession.start(props.peerId, mediaType, s)

    // 主叫：采集成功后向对端发起通话请求（RTC_CALL），并起 40s 呼叫超时定时器；
    // 被叫接受时不发 CALL，也不需要超时（此刻已接通）
    if (props.initiate !== false) {
      call(props.peerId, props.mode, props.chatId)
      clearCallTimeout()
      callTimeout = setTimeout(onCallTimeout, RTC_CALL_TIMEOUT_MS)
    } else {
      accepted.value = true
    }
    emit('stream', s)
  } catch (err) {
    status.value = 'error'
    errMsg.value = err instanceof Error ? err.message : String(err)
    emit('error', err)
  }
}

// 远端流就绪：视频挂到 <video>，语音挂到 <audio> 播放
async function onRemoteStream(remote: MediaStream) {
  hasRemote.value = true
  await nextTick()
  if (props.mode === 'video' && remoteVideoRef.value) {
    remoteVideoRef.value.srcObject = remote
  } else if (remoteAudioRef.value) {
    remoteAudioRef.value.srcObject = remote
  }
}

// 停止采集：关闭 WebRTC 会话 + 关闭所有本地轨道并释放渲染
function stopCapture() {
  clearCallTimeout()
  rtcSession.setRemoteStreamHandler(null)
  rtcSession.setAcceptedHandler(null)
  rtcSession.close()
  stream.value?.getTracks().forEach((t) => t.stop())
  stream.value = null
  hasRemote.value = false
  if (localVideoRef.value) localVideoRef.value.srcObject = null
  if (remoteVideoRef.value) remoteVideoRef.value.srcObject = null
  if (remoteAudioRef.value) remoteAudioRef.value.srcObject = null
  status.value = 'idle'
}

// 切换静音（音频轨道 enabled）
function toggleMute() {
  muted.value = !muted.value
  stream.value?.getAudioTracks().forEach((t) => (t.enabled = !muted.value))
}

// 切换摄像头（视频轨道 enabled）
function toggleCamera() {
  cameraOff.value = !cameraOff.value
  stream.value?.getVideoTracks().forEach((t) => (t.enabled = !cameraOff.value))
}

// 本端主动结束通话：
//  - 接通前（主叫还在等对方接听）→ 发 CANCEL，后端把通话记录落成「已取消」；
//  - 接通后 → 发 HANG_UP，后端按 endTime-startTime 落通话时长。
// 之后停止采集 + 关闭弹窗。
function hangUp() {
  const mediaType = mediaTypeOf()
  if (accepted.value) sendHangUp(props.peerId, mediaType)
  else sendCancel(props.peerId, mediaType)
  stopCapture()
  emit('update:open', false)
  emit('close')
}

// 打开时采集，关闭时释放。每次打开都重置接通/超时标记，
// 避免上一通电话的状态残留（弹窗组件复用，不会重新挂载）。
watch(
  () => props.open,
  (open) => {
    if (open) {
      accepted.value = false
      startCapture()
    } else {
      stopCapture()
    }
  },
)

onBeforeUnmount(stopCapture)
</script>

<template>
  <Modal
    :open="open"
    :title="mode === 'video' ? '视频通话' : '语音通话'"
    :footer="null"
    :width="mode === 'video' ? 640 : 360"
    :mask-closable="false"
    @update:open="emit('update:open', $event)"
    @cancel="hangUp"
  >
    <div class="call-modal" :class="mode">
      <!-- 采集中 / 出错提示 -->
      <div v-if="status === 'requesting'" class="call-hint">正在请求媒体权限…</div>
      <div v-else-if="status === 'error'" class="call-hint call-error">
        无法开启{{ mode === 'video' ? '摄像头/麦克风' : '麦克风' }}：{{ errMsg }}
      </div>

      <!-- 视频模式：远端视频铺满，本地视频画中画 -->
      <div v-if="mode === 'video'" class="call-video-wrap">
        <!-- 远端 -->
        <video ref="remoteVideoRef" class="call-video call-video-remote" autoplay playsinline></video>
        <div v-if="!hasRemote" class="call-video-waiting">等待对方画面…</div>
        <!-- 本地画中画 -->
        <video ref="localVideoRef" class="call-video-local" autoplay muted playsinline></video>
        <div v-if="cameraOff" class="call-video-off">摄像头已关闭</div>
      </div>

      <!-- 语音模式：简单的通话界面（头像 + 名称 + 状态） -->
      <div v-else class="call-voice">
        <div class="call-avatar">
          <img v-if="peerAvatar" :src="peerAvatar" :alt="peerName" />
          <span v-else>{{ (peerName || '?').charAt(0) }}</span>
        </div>
        <div class="call-name">{{ peerName || '对方' }}</div>
        <div class="call-status">
          {{ hasRemote ? '语音通话中…' : status === 'ready' ? '接通中…' : '呼叫中…' }}
        </div>
        <!-- 远端语音播放（隐藏） -->
        <audio ref="remoteAudioRef" autoplay></audio>
      </div>

      <!-- 控制栏 -->
      <div class="call-controls">
        <button class="call-btn" :class="{ active: muted }" title="静音" @click="toggleMute">
          {{ muted ? '🔇' : '🎤' }}
        </button>
        <button
          v-if="mode === 'video'"
          class="call-btn"
          :class="{ active: cameraOff }"
          title="摄像头"
          @click="toggleCamera"
        >
          {{ cameraOff ? '📷' : '📹' }}
        </button>
        <button class="call-btn call-hangup" title="挂断" @click="hangUp">📵</button>
      </div>
    </div>
  </Modal>
</template>

<style scoped>
.call-modal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}
.call-hint {
  color: #888;
  font-size: 14px;
}
.call-error {
  color: #ff4d4f;
}
.call-video-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 4 / 3;
  background: #000;
  border-radius: 8px;
  overflow: hidden;
}
.call-video-remote {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.call-video-waiting {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #aaa;
  font-size: 14px;
}
.call-video-local {
  position: absolute;
  right: 12px;
  bottom: 12px;
  width: 30%;
  max-width: 160px;
  aspect-ratio: 4 / 3;
  object-fit: cover;
  border: 2px solid rgba(255, 255, 255, 0.6);
  border-radius: 6px;
  background: #000;
  transform: scaleX(-1); /* 本地预览镜像 */
}
.call-video-off {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  background: #222;
}
.call-voice {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  padding: 24px 0;
}
.call-avatar {
  width: 96px;
  height: 96px;
  border-radius: 50%;
  overflow: hidden;
  background: #1677ff;
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 40px;
}
.call-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.call-name {
  font-size: 18px;
  font-weight: 600;
}
.call-status {
  color: #888;
  font-size: 14px;
}
.call-controls {
  display: flex;
  gap: 20px;
  padding: 8px 0;
}
.call-btn {
  width: 52px;
  height: 52px;
  border-radius: 50%;
  border: none;
  background: #f0f0f0;
  font-size: 22px;
  cursor: pointer;
  transition: background 0.2s;
}
.call-btn:hover {
  background: #e0e0e0;
}
.call-btn.active {
  background: #ffe0e0;
}
.call-hangup {
  background: #ff4d4f;
}
.call-hangup:hover {
  background: #ff7875;
}
</style>
