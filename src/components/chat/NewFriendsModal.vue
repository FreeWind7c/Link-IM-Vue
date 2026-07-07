<script setup lang="ts">
import { Modal } from 'ant-design-vue'
import type { FriendRequest } from '@/entity'

/**
 * 新朋友弹窗：展示收到的好友请求，可同意/拒绝。
 * 显隐用 v-model:open。
 */
defineProps<{
  open: boolean
  requests: FriendRequest[]
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'accept', req: FriendRequest): void
  (e: 'reject', req: FriendRequest): void
  (e: 'close'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="新朋友"
    :footer="null"
    :width="420"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="new-friends">
      <ul v-if="requests.length" class="req-list">
        <li v-for="req in requests" :key="req.userId" class="req-item">
          <div class="req-avatar">
            <img v-if="req.avatar" :src="req.avatar" :alt="req.nickname" />
            <span v-else>{{ (req.nickname || '?').charAt(0) }}</span>
          </div>
          <div class="req-info">
            <div class="req-name">{{ req.nickname || '未命名用户' }}</div>
            <div class="req-desc">请求添加你为好友 · {{ req.time }}</div>
          </div>
          <div class="req-actions">
            <template v-if="req.status === 'pending'">
              <button class="req-accept" @click="emit('accept', req)">同意</button>
              <button class="req-reject" @click="emit('reject', req)">拒绝</button>
            </template>
            <span v-else-if="req.status === 'accepted'" class="req-tag accepted">已同意</span>
            <span v-else class="req-tag rejected">已拒绝</span>
          </div>
        </li>
      </ul>
      <div v-else class="req-empty">暂无新朋友请求</div>
    </div>
  </Modal>
</template>
