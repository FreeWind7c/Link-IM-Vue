<script setup lang="ts">
import { Modal } from 'ant-design-vue'
import type { LinkFriendInfoVO } from '@/model/entity/LinkFriendInfoVO'

/**
 * 发起群聊弹窗：列出我的好友，多选（≥1 人）后可发起群聊。
 * 显隐用 v-model:open；选中集合用 selectedIndexes（好友在列表中的下标数组）。
 * 这里按「下标」标识选中，避免后端 userId 缺失/重复时 includes 误判导致全选。
 */
defineProps<{
  open: boolean
  friends: LinkFriendInfoVO[]
  selectedIndexes: number[]
  creating: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'toggle', index: number): void
  (e: 'create'): void
  (e: 'close'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="发起群聊"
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
      <div v-else class="friend-pick-empty">暂无好友可选</div>

      <div class="group-chat-footer">
        <span class="group-chat-count">已选 {{ selectedIndexes.length }} 人</span>
        <button
          class="group-chat-btn"
          :disabled="selectedIndexes.length < 1 || creating"
          @click="emit('create')"
        >
          {{ creating ? '创建中…' : '发起群聊' }}
        </button>
      </div>
    </div>
  </Modal>
</template>
