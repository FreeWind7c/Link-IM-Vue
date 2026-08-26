<script setup lang="ts">
import type { Conversation } from '@/entity'
import ConvAvatar from './ConvAvatar.vue'

/**
 * 会话列表（侧边栏滚动区）。展示已过滤的会话，点击 emit('select', id)。
 */
defineProps<{
  conversations: Conversation[]
  activeId: string
  loading: boolean
}>()

const emit = defineEmits<{
  (e: 'select', id: string): void
}>()

/**
 * 群聊列表摘要的「发送人昵称:」前缀：
 * 仅群聊、最后一条非本人发、且非 @消息、且成员昵称已知时展示（微信风格）。
 * @消息 / 自己发的 / 单聊 都不加前缀。
 */
function senderPrefix(conv: Conversation): string {
  if (!conv.isGroup) return ''
  if (conv.lastMsgFromMe || conv.lastMsgHasMention) return ''
  return conv.lastMsgSndName ? `${conv.lastMsgSndName}:` : ''
}

/** 未读 @我 条数（atList 长度）；0 表示无 */
function atCount(conv: Conversation): number {
  return conv.atList?.length ?? 0
}

/** "[有人@我]" 前缀文案：1 条只显示「有人@我」，多条显示「有人@我 N条」（满 10 按 10+） */
function atLabel(conv: Conversation): string {
  const n = atCount(conv)
  if (n <= 1) return '[有人@我]'
  return `[有人@我 ${n >= 10 ? '10+' : n}条]`
}
</script>

<template>
  <ul class="conv-list">
    <li
      v-for="conv in conversations"
      :key="conv.id"
      class="conv-item"
      :class="{ active: conv.id === activeId }"
      @click="emit('select', conv.id)"
    >
      <ConvAvatar :name="conv.name" :avatar="conv.avatar" :color="conv.color" :online="conv.online" />
      <div class="conv-body">
        <div class="conv-top">
          <span class="conv-name">{{ conv.name }}</span>
          <span class="conv-time">{{ conv.time }}</span>
        </div>
        <div class="conv-bottom">
          <span class="conv-last">
            <span v-if="atCount(conv)" class="conv-atme">{{ atLabel(conv) }}</span>
            <span>{{ senderPrefix(conv) }}<span v-if="senderPrefix(conv)">&nbsp;</span>{{ conv.lastMsgSummary }}</span>
          </span>
          <!-- 未读徽章：显示未读数量 -->
          <span v-if="conv.unread && conv.unread > 0" class="badge" :class="{ atme: atCount(conv) }">
            {{ conv.unread >= 99 ? '99+' : conv.unread }}
          </span>
          <span v-else-if="atCount(conv)" class="conv-dot" aria-label="有人@我"></span>
        </div>
      </div>
    </li>
    <li v-if="!conversations.length" class="empty">
      {{ loading ? '加载中…' : '还没有会话' }}
    </li>
  </ul>
</template>
