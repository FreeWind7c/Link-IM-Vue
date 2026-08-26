<script setup lang="ts">
import type { LinkFriendInfoVO } from '@/model/entity/LinkFriendInfoVO'

/**
 * 好友详情：显示好友的详细信息
 */
const props = defineProps<{
  friend: LinkFriendInfoVO
}>()

const emit = defineEmits<{
  (e: 'send-message'): void
  (e: 'voice-call'): void
  (e: 'video-call'): void
}>()

// 获取显示名称（优先显示备注）
function getDisplayName(): string {
  return props.friend.remark || props.friend.nickname
}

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
</script>

<template>
  <div class="friend-detail">
    <div class="detail-card">
      <!-- 顶部用户信息区域 - 左右布局 -->
      <div class="user-info-header">
        <div class="user-avatar">
          <img v-if="friend.avatar" :src="friend.avatar" :alt="getDisplayName()" />
          <span v-else>{{ getDisplayName().charAt(0) }}</span>
          <span class="online-badge"></span>
        </div>
        <div class="user-info-content">
          <div class="user-title">
            <div class="user-name">{{ getDisplayName() }}</div>
          </div>
          <div class="user-id">
            <span>用户ID：{{ friend.userNo }}</span>
<!--            <button class="copy-btn">-->
<!--              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">-->
<!--                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />-->
<!--                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />-->
<!--              </svg>-->
<!--            </button>-->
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
          <span class="info-label">备注</span>
          <span class="info-value">{{ friend.remark || '未设置' }}</span>
          <svg class="info-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
              <line x1="7" y1="7" x2="7.01" y2="7" />
            </svg>
          </div>
          <span class="info-label">标签</span>
          <span class="info-value">未设置</span>
          <svg class="info-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6" />
          </svg>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <span class="info-label">朋友圈</span>
          <svg class="info-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="9 18 15 12 9 6" />
          </svg>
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
          <span class="info-value">{{ getSourceText(friend.source) }}</span>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
              <line x1="16" y1="2" x2="16" y2="6" />
              <line x1="8" y1="2" x2="8" y2="6" />
              <line x1="3" y1="10" x2="21" y2="10" />
            </svg>
          </div>
          <span class="info-label">添加时间</span>
          <span class="info-value">2024-08-24 14:30</span>
        </div>

        <div class="info-item">
          <div class="info-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
          </div>
          <span class="info-label">个性签名</span>
          <span class="info-value">{{ friend.nickname }}</span>
        </div>
      </div>

      <!-- 底部操作按钮 -->
      <div class="action-bar">
        <button style=" background: #f4f8fe;" class="action-button primary" @click="emit('send-message')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
          </svg>
          <span>发消息</span>
        </button>
        <button style=" background: #f1f9f7;"  class="action-button" @click="emit('voice-call')">
          <svg style="color: #32bb8a" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
          </svg>
          <span style="color: #32bb8a">语音聊天</span>
        </button>
        <button style=" background: #f8f5fe;" class="action-button" @click="emit('video-call')">
          <svg style="color: #a060e5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="23 7 16 12 23 17 23 7" />
            <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
          </svg>
          <span  style="color: #a060e5" >视频聊天</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.user-info-content{

  margin-left: 3%;
}
.friend-detail {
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

.online-badge {
  position: absolute;
  bottom: 2px;
  right: 2px;
  width: 14px;
  height: 14px;
  background: #52c41a;
  border: 2px solid #fff;
  border-radius: 50%;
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
  cursor: pointer;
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

.info-arrow {
  width: 16px;
  height: 16px;
  color: #bfbfbf;
  flex-shrink: 0;
}

/* 底部操作栏 */
.action-bar {
  padding: 12px;
  display: flex;
  gap: 8px;
;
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
  color: #fff;
}

.action-button.primary svg {
  color: #5e7ce0;
}

.action-button span {
  font-size: 11px;
  color: #fff;
}

.action-button.primary span {
  color: #5e7ce0;
}
</style>
