<script setup lang="ts">
import type { LinkFriendRequestVO } from '@/api/friend'

/**
 * 好友申请详情：显示待处理的好友申请信息
 * 卡片结构与 FriendDetail 保持一致：背景图头部 + 信息列表 + 底部操作栏
 */
const props = defineProps<{
  request: LinkFriendRequestVO
  processing: boolean
}>()

const emit = defineEmits<{
  (e: 'approve'): void
  (e: 'reject'): void
}>()

// 来源文本映射
function getSourceText(source: number): string {
  switch (source) {
    case 1: return '通过ID添加'
    case 2: return '通过账号名添加'
    case 3: return '通过二维码添加'
    case 4: return '通过二维码添加'
    case 5: return '通过群聊添加'
    default: return '其他来源'
  }
}

// 状态文本
function getStatusText(status: number): string {
  switch (status) {
    case 0: return '待处理'
    case 1: return '已添加'
    case 2: return '已拒绝'
    default: return ''
  }
}
</script>

<template>
  <div class="friend-request-detail">
    <div class="detail-card">
      <!-- 顶部用户信息区域 - 左右布局 -->
      <div class="user-info-header">
        <div class="user-avatar">
          <img v-if="request.friendAvatar" :src="request.friendAvatar" :alt="request.friendName" />
          <span v-else>{{ request.friendName.charAt(0) }}</span>
        </div>
        <div class="user-info-content">
          <div class="user-title">
            <div class="user-name">{{ request.friendName }}</div>
          </div>
          <div class="user-id">
            <span>用户ID：{{ request.friendNo }}</span>
<!--           ·-->
          </div>
        </div>
      </div>

      <!-- 信息列表区域 -->
      <div class="info-list">
        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
            </svg>
          </div>
          <span class="info-label">昵称</span>
          <span class="info-value">{{ request.friendName }}</span>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          </div>
          <span class="info-label">来源</span>
          <span class="info-value">{{ getSourceText(request.source) }}</span>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
          </div>
          <span class="info-label">申请信息</span>
          <span class="info-value">{{ getSourceText(request.source) }}</span>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
              <polyline points="22 4 12 14.01 9 11.01" />
            </svg>
          </div>
          <span class="info-label">申请状态</span>
          <span class="info-value">{{ getStatusText(request.status) }}</span>
        </div>
      </div>

      <!-- 底部操作按钮 -->
      <div v-if="request.status === 0" class="action-bar">
        <button
          style="background: #f4f8fe;"
          class="action-button approve"
          :disabled="processing"
          @click="emit('approve')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>同意</span>
        </button>
        <button
          style="background: #f7f7f8;"
          class="action-button reject"
          :disabled="processing"
          @click="emit('reject')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
          <span>拒绝</span>
        </button>
      </div>

      <!-- 已处理状态 -->
      <div v-else class="action-bar">
        <div class="status-badge">{{ getStatusText(request.status) }}</div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.user-info-content {
  margin-left: 3%;
}

.friend-request-detail {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  background: #ffffff;
  padding: 24px;
}

.detail-card {
  width: 30%;
  max-width: 450px;
  height: 85%;
  max-height: 660px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  border-radius: 16px;
  box-shadow:
    0 10px 40px rgba(0, 0, 0, 0.06),
    0 2px 8px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transform: translateY(0);
  transition: all 0.3s ease;
}

/* 顶部用户信息区 */
.user-info-header {
  padding: 20px 24px 28px;
  display: flex;
  flex-direction: row;
  margin-bottom: -4px;
  position: relative;
  background-image: url("@/assets/img/img.png");
}

.user-info-header::after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  height: 100%;
  background: linear-gradient(
    to bottom,
    rgba(255, 255, 255, 0) 30%,
    rgba(255, 255, 255, 0.7) 82%,
    rgba(255, 255, 255, 1) 95%,
    rgba(255, 255, 255, 1) 100%
  );
  pointer-events: none;
}

.user-avatar {
  width: 64px;
  height: 64px;
  border-radius: 13%;
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #5e7ce0;
  font-size: 24px;
  overflow: hidden;
  margin-bottom: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  position: relative;
}

.user-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.user-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.user-name {
  margin-top: auto;
  font-size: 18px;
  color: #fff;
  text-align: center;
  text-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
}

.user-id {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 7%;
  border-radius: 16px;
  font-size: 12px;
  color: #fff;
}

.copy-btn {
  border: none;
  background: transparent;
  cursor: pointer;
  padding: 2px;
  display: flex;
  align-items: center;
  color: #fff;
}

.copy-btn svg {
  width: 14px;
  height: 14px;
}

/* 信息列表区域 */
.info-list {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  padding-top: 16px;
  margin-top: -4px;
  background: white;
  border: none;
}

.info-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  backdrop-filter: blur(10px);
  border-radius: 12px;
  margin-bottom: 8px;
  transition: all 0.2s;
}

.info-icon {
  width: 20px;
  height: 20px;
  color: #8c8c8c;
  flex-shrink: 0;
}

.info-icon svg {
  width: 100%;
  height: 100%;
}

.info-label {
  font-size: 14px;
  color: #333;
  flex-shrink: 0;
}

.info-value {
  font-size: 13px;
  color: #8c8c8c;
  margin-left: auto;
  text-align: right;
}

/* 底部操作栏 */
.action-bar {
  padding: 12px;
  display: flex;
  gap: 8px;
}

.action-button {
  flex: 1;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 10px 6px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  background: rgba(255, 255, 255, 0.25);
  backdrop-filter: blur(10px);
  cursor: pointer;
  transition: all 0.2s;
  border-radius: 10px;
}

.action-button svg {
  width: 20px;
  height: 20px;
}

.action-button.approve svg,
.action-button.approve span {
  color: #5e7ce0;
}

.action-button.reject svg,
.action-button.reject span {
  color: #8c8c8c;
}

.action-button span {
  font-size: 11px;
}

.action-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* 已处理状态 */
.status-badge {
  flex: 1;
  padding: 10px 6px;
  text-align: center;
  background: #f7f7f8;
  border-radius: 10px;
  font-size: 11px;
  color: #8c8c8c;
}
</style>
