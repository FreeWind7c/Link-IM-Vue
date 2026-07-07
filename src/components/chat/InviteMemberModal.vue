<script setup lang="ts">
import { Modal } from 'ant-design-vue'
import type { LinkFriendInfoVO } from '@/model/entity/LinkFriendInfoVO'

/**
 * 邀请成员进群弹窗：列出「不在群里」的好友，多选后调用 join-group 邀请进群。
 * 结构与「发起群聊」一致，按列表下标标识选中，避免 userId 缺失导致误判。
 */
defineProps<{
  open: boolean
  friends: LinkFriendInfoVO[]
  selectedIndexes: number[]
  inviting: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'toggle', index: number): void
  (e: 'confirm'): void
  (e: 'close'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="邀请成员"
    :footer="null"
    :width="420"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="group-chat">
      <ul v-if="friends.length" class="friend-pick-list">
        <li
          v-for="(f, i) in friends"
          :key="i"
          class="friend-pick-item"
          :class="{ selected: selectedIndexes.includes(i) }"
          @click="emit('toggle', i)"
        >
          <span class="friend-pick-check" :class="{ checked: selectedIndexes.includes(i) }">
            <svg v-if="selectedIndexes.includes(i)" viewBox="0 0 24 24" aria-hidden="true">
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
          <div class="friend-pick-avatar">
            <img v-if="f.avatar" :src="f.avatar" :alt="f.nickname" />
            <span v-else>{{ (f.remark || f.nickname || '?').charAt(0) }}</span>
          </div>
          <div class="friend-pick-name">{{ f.remark || f.nickname || '未命名用户' }}</div>
        </li>
      </ul>
      <div v-else class="friend-pick-empty">没有可邀请的好友</div>

      <div class="group-chat-footer">
        <span class="group-chat-count">已选 {{ selectedIndexes.length }} 人</span>
        <button
          class="group-chat-btn"
          :disabled="selectedIndexes.length < 1 || inviting"
          @click="emit('confirm')"
        >
          {{ inviting ? '邀请中…' : '确认邀请' }}
        </button>
      </div>
    </div>
  </Modal>
</template>
