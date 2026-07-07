<script setup lang="ts">
import type { Notification } from '@/entity'

/**
 * 通知下拉面板。父级用 v-if 控制显隐，本组件只渲染列表 + 「全部已读」。
 */
defineProps<{
  notifications: Notification[]
}>()

const emit = defineEmits<{
  (e: 'mark-all-read'): void
}>()
</script>

<template>
  <div class="notif-panel">
    <div class="notif-head">
      <span>通知</span>
      <button class="link-btn" @click="emit('mark-all-read')">全部已读</button>
    </div>
    <ul>
      <li v-for="n in notifications" :key="n.id" :class="{ unread: n.unread }">
        <span class="notif-text">{{ n.text }}</span>
        <span class="notif-time">{{ n.time }}</span>
      </li>
    </ul>
  </div>
</template>
