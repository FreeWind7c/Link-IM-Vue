<script setup lang="ts">
import { computed } from 'vue'
import { Modal } from 'ant-design-vue'
import { avatarChar, colorOf } from '@/utils/chat'
import type { Conversation } from '@/entity'

/**
 * 转发「选接收者」弹窗：从当前会话列表里多选（单聊会话），最多 10 个。
 * 显隐用 v-model:open；父级传入会话列表、已选会话 id、待转发消息条数、发送中标记。
 */
const props = defineProps<{
  open: boolean
  conversations: Conversation[]
  selectedIds: string[]
  /** 待转发的消息条数（标题展示） */
  messageCount: number
  busy: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'toggle', convId: string): void
  (e: 'confirm'): void
  (e: 'close'): void
}>()

// 只允许转发到单聊会话（本期不含群），过滤掉群会话
const targets = computed(() => props.conversations.filter((c) => !c.isGroup))
</script>

<template>
  <Modal
    :open="open"
    :title="`转发 ${messageCount} 条消息`"
    :footer="null"
    :width="420"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="group-chat">
      <ul v-if="targets.length" class="friend-pick-list">
        <li
          v-for="conv in targets"
          :key="conv.id"
          class="friend-pick-item"
          :class="{ selected: selectedIds.includes(conv.id) }"
          @click="emit('toggle', conv.id)"
        >
          <span class="friend-pick-check" :class="{ checked: selectedIds.includes(conv.id) }">
            <svg v-if="selectedIds.includes(conv.id)" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M20 6 9 17l-5-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <div class="friend-pick-avatar" :style="{ background: colorOf(conv.id) }">
            <img v-if="conv.avatar" :src="conv.avatar" class="friend-pick-avatar-img" alt="" />
            <span v-else>{{ avatarChar(conv.name) }}</span>
          </div>
          <div class="friend-pick-name">{{ conv.name || conv.id }}</div>
        </li>
      </ul>
      <div v-else class="friend-pick-empty">没有可转发的会话</div>

      <div class="group-chat-footer">
        <span class="group-chat-count">已选 {{ selectedIds.length }} 个会话</span>
        <button
          class="group-chat-btn"
          :disabled="selectedIds.length < 1 || busy"
          @click="emit('confirm')"
        >
          {{ busy ? '转发中…' : '发送' }}
        </button>
      </div>
    </div>
  </Modal>
</template>
