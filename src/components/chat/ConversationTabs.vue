<script setup lang="ts">
/**
 * 会话列表标签筛选器：全部、未读、单聊、群组处理
 */
defineProps<{
  activeTab: 'all' | 'unread' | 'single' | 'group'
  unreadCount: number
}>()

const emit = defineEmits<{
  (e: 'tab-change', tab: 'all' | 'unread' | 'single' | 'group'): void
}>()
</script>

<template>
  <div class="conv-tabs">
    <button
      class="conv-tab"
      :class="{ active: activeTab === 'all' }"
      @click="emit('tab-change', 'all')"
    >
      全部
    </button>
    <button
      class="conv-tab"
      :class="{ active: activeTab === 'unread' }"
      @click="emit('tab-change', 'unread')"
    >
      未读
      <span v-if="unreadCount > 0" class="conv-tab-badge">{{ unreadCount }}</span>
    </button>
    <button
      class="conv-tab"
      :class="{ active: activeTab === 'single' }"
      @click="emit('tab-change', 'single')"
    >
      单聊
    </button>
    <button
      class="conv-tab"
      :class="{ active: activeTab === 'group' }"
      @click="emit('tab-change', 'group')"
    >
      群组处理
    </button>
  </div>
</template>
