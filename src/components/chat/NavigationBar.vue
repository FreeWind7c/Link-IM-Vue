<script setup lang="ts">
/**
 * 左侧主导航栏：会话、通讯录、文件、工作台、通知、设置
 * 顶部显示项目Logo和名称，底部显示用户头像和信息
 */
import { computed } from 'vue'
import type { SocketStatus } from '@/tcp/client'

const props = defineProps<{
  activeTab: 'chats' | 'contacts' | 'files' | 'workspace' | 'notifications' | 'settings'
  notificationCount: number
  unreadCount: number
  pendingFriendCount: number
  currentUser: { name: string; avatar: string; avatarUrl: string; status: string }
  connStatus: SocketStatus
  expanded?: boolean
}>()

const emit = defineEmits<{
  (e: 'tab-change', tab: 'chats' | 'contacts' | 'files' | 'workspace' | 'notifications' | 'settings'): void
  (e: 'update:expanded', value: boolean): void
  (e: 'user-click'): void
  (e: 'theme-toggle'): void
}>()

const isExpanded = computed(() => props.expanded ?? false)

// 判断是否在线：连接状态为open
const isOnline = computed(() => props.connStatus === 'open')

function toggleExpand() {
  emit('update:expanded', !isExpanded.value)
}
</script>

<template>
  <nav class="navigation-bar" :class="{ expanded: isExpanded }">
    <!-- 顶部Logo和项目名称 -->
    <div class="nav-brand">
      <div class="nav-logo">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          <path d="M9 10h.01M15 10h.01M9.5 14.5c.5.5 1.5 1 2.5 1s2-.5 2.5-1" />
        </svg>
      </div>
      <div v-if="isExpanded" class="nav-brand-text">Link IM</div>
    </div>

    <!-- 展开/收起按钮 -->
    <button class="nav-item nav-toggle-item" @click="toggleExpand" :title="isExpanded ? '' : '展开'">
      <svg v-if="!isExpanded" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="9 18 15 12 9 6" />
      </svg>
      <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="15 18 9 12 15 6" />
      </svg>
      <span v-if="isExpanded" class="nav-item-text">收起</span>
    </button>

    <!-- 导航项 -->
    <div class="nav-items">
      <button
        class="nav-item"
        :class="{ active: activeTab === 'chats' }"
        :title="isExpanded ? '' : '会话'"
        @click="emit('tab-change', 'chats')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span v-if="isExpanded" class="nav-item-text">会话</span>
        <span v-if="unreadCount > 0" class="nav-badge">{{ unreadCount > 99 ? '99+' : unreadCount }}</span>
      </button>

      <button
        class="nav-item"
        :class="{ active: activeTab === 'contacts' }"
        :title="isExpanded ? '' : '通讯录'"
        @click="emit('tab-change', 'contacts')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="9" cy="7" r="4" />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <span v-if="isExpanded" class="nav-item-text">通讯录</span>
        <span v-if="pendingFriendCount > 0" class="nav-badge">{{ pendingFriendCount }}</span>
      </button>

      <button
        class="nav-item"
        :class="{ active: activeTab === 'files' }"
        :title="isExpanded ? '' : '文件'"
        @click="emit('tab-change', 'files')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <polyline points="13 2 13 9 20 9" />
        </svg>
        <span v-if="isExpanded" class="nav-item-text">文件</span>
      </button>

      <button
        class="nav-item"
        :class="{ active: activeTab === 'workspace' }"
        :title="isExpanded ? '' : '工作台'"
        @click="emit('tab-change', 'workspace')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="3" y="3" width="7" height="7" />
          <rect x="14" y="3" width="7" height="7" />
          <rect x="14" y="14" width="7" height="7" />
          <rect x="3" y="14" width="7" height="7" />
        </svg>
        <span v-if="isExpanded" class="nav-item-text">工作台</span>
      </button>

      <button
        class="nav-item"
        :class="{ active: activeTab === 'notifications' }"
        :title="isExpanded ? '' : '通知'"
        @click="emit('tab-change', 'notifications')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        <span v-if="isExpanded" class="nav-item-text">通知</span>
        <span v-if="notificationCount > 0" class="nav-badge">{{ notificationCount > 99 ? '99+' : notificationCount }}</span>
      </button>
    </div>

    <div class="nav-spacer"></div>

    <!-- 底部主题切换 -->
    <div class="nav-footer">
      <button
        class="nav-item"
        :title="isExpanded ? '' : '主题'"
        @click="$emit('theme-toggle')"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
        <span v-if="isExpanded" class="nav-item-text">主题</span>
      </button>
    </div>

    <!-- 底部用户信息 -->
    <div class="nav-user" @click="emit('user-click')">
      <div class="nav-user-avatar">
        <img v-if="currentUser.avatarUrl" :src="currentUser.avatarUrl" :alt="currentUser.name" />
        <template v-else>{{ currentUser.avatar }}</template>
        <span v-if="!isExpanded" class="nav-user-online" :class="{ offline: !isOnline }"></span>
      </div>
      <div v-if="isExpanded" class="nav-user-info">
        <div class="nav-user-name">{{ currentUser.name }}</div>
        <div class="nav-user-status" :class="{ offline: !isOnline }">{{ isOnline ? '在线' : '离线' }}</div>
      </div>
    </div>
  </nav>
</template>
