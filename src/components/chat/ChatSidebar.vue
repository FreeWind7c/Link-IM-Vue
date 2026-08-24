<script setup lang="ts">
import type { Conversation } from '@/entity'
import UserMenu from './UserMenu.vue'
import ConversationList from './ConversationList.vue'

/**
 * 侧边栏：当前用户信息 + 用户菜单 + 搜索框 + 会话列表。
 * 状态全部由父级（ChatView）透传，自身只做布局与转发。
 */
defineProps<{

  currentUser: { name: string; avatar: string; avatarUrl: string; userNo: string; status: string }
  showUserMenu: boolean
  pendingFriendCount: number
  search: string
  conversations: Conversation[]
  activeId: string
  loadingChats: boolean
}>()

const emit = defineEmits<{
  (e: 'update:showUserMenu', value: boolean): void
  (e: 'update:search', value: string): void
  (e: 'add-friend'): void
  (e: 'new-friends'): void
  (e: 'group-chat'): void
  (e: 'wallet'): void
  (e: 'logout'): void
  (e: 'select', id: string): void
  (e: 'avatar-click'): void
}>()
</script>

<template>
  <aside class="sidebar">
    <div class="me">
      <button class="me-avatar" title="个人信息" @click="emit('avatar-click')">
        <img v-if="currentUser.avatarUrl" :src="currentUser.avatarUrl" :alt="currentUser.name" />
        <template v-else>{{ currentUser.avatar }}</template>
      </button>
      <div class="me-info">
        <span class="me-name">{{ currentUser.name }}</span>
        <span class="me-status" :class="{ offline: currentUser.status !== '在线' }"
          ><i class="dot"></i>{{ currentUser.status }}</span
        >
      </div>
      <UserMenu
        :open="showUserMenu"
        :pending-friend-count="pendingFriendCount"
        @update:open="emit('update:showUserMenu', $event)"
        @add-friend="emit('add-friend')"
        @new-friends="emit('new-friends')"
        @group-chat="emit('group-chat')"
        @wallet="emit('wallet')"
        @logout="emit('logout')"
      />
    </div>

    <!-- 点击空白处关闭菜单 -->
    <div v-if="showUserMenu" class="menu-backdrop" @click="emit('update:showUserMenu', false)"></div>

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
    </div>

    <ConversationList
      :conversations="conversations"
      :active-id="activeId"
      :loading="loadingChats"
      @select="emit('select', $event)"
    />
  </aside>
</template>
