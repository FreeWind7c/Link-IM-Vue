<script setup lang="ts">
import type { Conversation } from '@/entity'
import UserMenu from './UserMenu.vue'
import ConversationList from './ConversationList.vue'
import ConversationTabs from './ConversationTabs.vue'
import { computed, ref } from 'vue'

/**
 * 侧边栏：搜索框 + 标签筛选 + 会话列表。
 * 状态全部由父级（ChatView）透传，自身只做布局与转发。
 */
const props = defineProps<{
  pendingFriendCount: number
  search: string
  conversations: Conversation[]
  activeId: string
  loadingChats: boolean
  activeConvTab?: 'all' | 'unread' | 'single' | 'group'
}>()

const emit = defineEmits<{
  (e: 'update:search', value: string): void
  (e: 'update:activeConvTab', value: 'all' | 'unread' | 'single' | 'group'): void
  (e: 'add-friend'): void
  (e: 'new-friends'): void
  (e: 'group-chat'): void
  (e: 'wallet'): void
  (e: 'logout'): void
  (e: 'select', id: string): void
}>()

// 计算未读消息总数
const unreadCount = computed(() => {
  return props.conversations.reduce((sum, c) => sum + (c.unread || 0), 0)
})

// 根据标签页过滤会话
const filteredByTab = computed(() => {
  const tab = props.activeConvTab || 'all'
  switch (tab) {
    case 'unread':
      return props.conversations.filter(c => c.unread > 0)
    case 'single':
      return props.conversations.filter(c => !c.isGroup)
    case 'group':
      return props.conversations.filter(c => c.isGroup)
    case 'all':
    default:
      return props.conversations
  }
})

// 加号菜单
const showAddMenu = ref(false)

function toggleAddMenu() {
  showAddMenu.value = !showAddMenu.value
}

function closeAddMenu() {
  showAddMenu.value = false
}
</script>

<template>
  <aside class="sidebar">
    <!-- 搜索框 -->
    <div class="search">
      <svg viewBox="0 0 24 24" class="search-icon" aria-hidden="true">
        <path
          d="M15.5 14h-.79l-.28-.27a6.5 6.5 0 1 0-.7.7l.27.28v.79l5 5 1.5-1.5-5-5Zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14Z"
        />
      </svg>
      <input
        :value="search"
        type="text"
        placeholder="搜索会话"
        @input="emit('update:search', ($event.target as HTMLInputElement).value)"
      />
      <button class="search-add" title="添加" @click="toggleAddMenu">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </svg>
      </button>

      <!-- 加号菜单 -->
      <div v-if="showAddMenu" class="add-menu">
        <button class="menu-item" @click="emit('group-chat'); closeAddMenu()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
          创建群聊
        </button>
        <button class="menu-item" @click="emit('add-friend'); closeAddMenu()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="8.5" cy="7" r="4" />
            <line x1="20" y1="8" x2="20" y2="14" />
            <line x1="23" y1="11" x2="17" y2="11" />
          </svg>
          添加好友
        </button>
        <button class="menu-item" @click="emit('new-friends'); closeAddMenu()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
            <circle cx="8.5" cy="7" r="4" />
            <path d="M17 11h6M20 8v6" />
          </svg>
          新朋友
          <span v-if="pendingFriendCount > 0" class="item-badge">{{ pendingFriendCount }}</span>
        </button>
        <button class="menu-item" @click="emit('wallet'); closeAddMenu()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <rect x="1" y="4" width="22" height="16" rx="2" ry="2" />
            <line x1="1" y1="10" x2="23" y2="10" />
          </svg>
          钱包
        </button>
        <button class="menu-item" @click="emit('logout'); closeAddMenu()">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          退出登录
        </button>
      </div>
    </div>

    <!-- 点击空白处关闭菜单 -->
    <div v-if="showAddMenu" class="menu-backdrop" @click="closeAddMenu"></div>

    <ConversationTabs
      :active-tab="activeConvTab || 'all'"
      :unread-count="unreadCount"
      @tab-change="emit('update:activeConvTab', $event)"
    />

    <ConversationList
      :conversations="filteredByTab"
      :active-id="activeId"
      :loading="loadingChats"
      @select="emit('select', $event)"
    />
  </aside>
</template>
