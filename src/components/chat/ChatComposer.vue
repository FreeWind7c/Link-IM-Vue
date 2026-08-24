<script setup lang="ts">
import { ref } from 'vue'
import type { MessageQuote, PendingMedia } from '@/entity'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'
import type { EditorPayload } from '@/utils/chat'
import MentionInput from './MentionInput.vue'

/**
 * 输入区：工具栏（表情/图片/视频/文件）+ 表情面板 + 引用预览条 + 待发送媒体预览 + 富文本输入框 + 发送按钮。
 *
 * 文本输入用 MentionInput（contenteditable，支持 @ 原子块），不再用 textarea。
 * 自身不持有文本状态：发送时父级（控制器）通过本组件暴露的 serialize() 把 DOM 转成契约。
 * 引用预览条由父级的 replyTarget 驱动，取消引用向父级 emit cancel-reply。
 * 隐藏的 file input 由父级持有 ref，故用具名插槽承载。
 */
defineProps<{
  showEmoji: boolean
  emojis: string[]
  pendingImages: PendingMedia[]
  sendDisabled: boolean
  /** 群成员（@ 浮层候选）；单聊为空数组 */
  members: LinkGroupMemberVO[]
  /** 是否可 @全体（群主/管理员） */
  canMentionAll: boolean
  /** 会话不可聊天（被移出群等）：禁用整个输入区 */
  disabled?: boolean
  /** 当前引用回复的目标消息快照（有值时展示引用预览条） */
  replyTarget?: MessageQuote | null
}>()

const emit = defineEmits<{
  (e: 'update:showEmoji', value: boolean): void
  (e: 'update:empty', empty: boolean): void
  (e: 'trigger-image'): void
  (e: 'trigger-video'): void
  (e: 'trigger-file'): void
  (e: 'red-packet'): void
  (e: 'voice-call'): void
  (e: 'video-call'): void
  (e: 'remove-pending', key: string): void
  (e: 'cancel-reply'): void
  (e: 'send'): void
}>()

const inputRef = ref<InstanceType<typeof MentionInput> | null>(null)

// 表情插入到光标处（不再拼接字符串）
function addEmoji(e: string) {
  inputRef.value?.insertText(e)
}

// 格式化文件大小
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

// 暴露富文本操作给父级（控制器）：发送时序列化、清空、聚焦、光标处插入文本
defineExpose({
  serialize: (): EditorPayload =>
    inputRef.value?.serialize() ?? { content: '', mentions: [], mentionAll: false },
  clear: () => inputRef.value?.clear(),
  focus: () => inputRef.value?.focus(),
  insertText: (s: string) => inputRef.value?.insertText(s),
})
</script>

<template>
  <footer class="composer" :class="{ disabled }">
    <div class="composer-tools">
      <button class="tool-btn" title="表情" :disabled="disabled" @click="emit('update:showEmoji', !showEmoji)">😊</button>
      <button class="tool-btn" title="图片" :disabled="disabled" @click="emit('trigger-image')">🖼️</button>
      <button class="tool-btn" title="视频" :disabled="disabled" @click="emit('trigger-video')">🎬</button>
      <button class="tool-btn" title="文件" :disabled="disabled" @click="emit('trigger-file')">📎</button>
      <button class="tool-btn" title="红包" :disabled="disabled" @click="emit('red-packet')">🧧</button>
      <button class="tool-btn" title="语音通话" :disabled="disabled" @click="emit('voice-call')">📞</button>
      <button class="tool-btn" title="视频通话" :disabled="disabled" @click="emit('video-call')">📹</button>

      <!-- 表情面板 -->
      <div v-if="showEmoji && !disabled" class="emoji-panel">
        <button
          v-for="e in emojis"
          :key="e"
          type="button"
          class="emoji-item"
          @click="addEmoji(e)"
        >
          {{ e }}
        </button>
      </div>

      <!-- 隐藏的文件选择器（由父级持有 ref 触发） -->
      <slot name="file-inputs" />
    </div>
    <div class="composer-input">
      <!-- 引用预览条：展示正在引用回复的原消息（昵称 : summary + 缩略图），× 取消引用 -->
      <div v-if="replyTarget" class="reply-preview">
        <img v-if="replyTarget.thumbUrl" :src="replyTarget.thumbUrl" class="reply-preview-thumb" alt="引用缩略图" />
        <span class="reply-preview-text">
          <span class="reply-preview-name">{{ replyTarget.sndName }}</span>
          <span class="reply-preview-sep">：</span>
          <span class="reply-preview-summary">{{ replyTarget.summary }}</span>
        </span>
        <button class="reply-preview-close" title="取消引用" @click="emit('cancel-reply')">×</button>
      </div>
      <!-- 待发送媒体预览条（图片/视频/文件，可与文字同时存在） -->
      <div v-if="pendingImages.length" class="pending-images">
        <div v-for="m in pendingImages" :key="m.key" class="pending-image" :class="{ 'pending-file': m.mediaKind === 'file' }">
          <template v-if="m.mediaKind === 'file'">
            <div class="pending-file-icon">📎</div>
            <div class="pending-file-info">
              <div class="pending-file-name">{{ m.fileName }}</div>
              <div v-if="m.size" class="pending-file-size">{{ formatFileSize(m.size) }}</div>
            </div>
          </template>
          <template v-else>
            <video v-if="m.mediaKind === 'video'" :src="m.preview" muted></video>
            <img v-else :src="m.preview" alt="待发送图片" />
            <div v-if="m.mediaKind === 'video' && !m.uploading && !m.failed" class="pending-play">▶</div>
          </template>
          <div v-if="m.uploading" class="pending-mask">上传中…</div>
          <div v-else-if="m.failed" class="pending-mask failed">失败</div>
          <button class="pending-remove" title="移除" @click="emit('remove-pending', m.key)">×</button>
        </div>
      </div>
      <div class="composer-row">
        <MentionInput
          ref="inputRef"
          :members="members"
          :can-mention-all="canMentionAll"
          :disabled="disabled"
          :placeholder="disabled ? '你已不在该群，无法发送消息' : '输入消息，Enter 发送，Shift+Enter 换行'"
          @update:empty="emit('update:empty', $event)"
          @send="emit('send')"
        />
        <button class="send-btn" :disabled="sendDisabled" @click="emit('send')">发送</button>
      </div>
    </div>
  </footer>
</template>
