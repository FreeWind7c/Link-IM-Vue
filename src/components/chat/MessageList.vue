<script setup lang="ts">
import type { Conversation } from '@/entity'

/**
 * 消息列表滚动区：渲染当前会话的全部气泡 + 「对方正在输入」动画。
 *
 * 滚动容器的 DOM 由控制器（useChatController）持有以便滚动到底，
 * 故通过 setListEl 回调把根元素回传给父级，父级再交给控制器的 messageListRef。
 */
import MessageBubble from './MessageBubble.vue'
import ConvAvatar from './ConvAvatar.vue'
import type { Message } from '@/entity'

defineProps<{
  conversation: Conversation
  meAvatar: string
  typing: boolean
  /** 取某 userId 在当前群的最新昵称（渲染 @块用），透传给气泡 */
  resolveName?: (userId: string) => string | undefined
  /** 当前高亮的消息本地 id（@我 浮动跳转 / 引用跳转定位到的那条） */
  highlightMsgId?: number | null
  /** 转发多选模式：气泡显示勾选框、点击切换选中 */
  selectMode?: boolean
  /** 已勾选待转发的消息本地 id 集合 */
  selectedIds?: Set<number>
}>()

const emit = defineEmits<{
  (e: 'set-list-el', el: HTMLElement | null): void
  (e: 'mention-click', userId: string): void
  (e: 'reply', msg: Message): void
  (e: 'forward', msg: Message): void
  (e: 'quote-click', msg: Message): void
  (e: 'toggle-select', msg: Message): void
  (e: 'redpack-click', msg: Message): void
}>()
</script>

<template>
  <div :ref="(el) => emit('set-list-el', el as HTMLElement | null)" class="messages">
    <MessageBubble
      v-for="msg in conversation.messages"
      :key="msg.id"
      :msg="msg"
      :conversation="conversation"
      :me-avatar="meAvatar"
      :resolve-name="resolveName"
      :highlighted="msg.id === highlightMsgId"
      :select-mode="selectMode"
      :selected="!!selectedIds?.has(msg.id)"
      @mention-click="emit('mention-click', $event)"
      @reply="emit('reply', $event)"
      @forward="emit('forward', $event)"
      @quote-click="emit('quote-click', $event)"
      @toggle-select="emit('toggle-select', $event)"
      @redpack-click="emit('redpack-click', $event)"
    />

    <!-- 对方正在输入 -->
    <div v-if="typing" class="msg-row">
      <ConvAvatar
        class="msg-avatar"
        :name="conversation.name"
        :avatar="conversation.avatar"
        :color="conversation.color"
      />
      <div class="bubble typing">
        <span></span><span></span><span></span>
      </div>
    </div>
  </div>
</template>
