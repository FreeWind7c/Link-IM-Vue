<script setup lang="ts">
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { register } from '@/api/user'

const router = useRouter()

const form = reactive({
  account: '',
  password: '',
  rePassword: '',
})

const showPassword = ref(false)
const showRePassword = ref(false)
const loading = ref(false)
const errorMsg = ref('')

function validate(): string {
  if (!form.account.trim()) return '请输入账号'
  if (!form.password) return '请输入密码'
  if (form.password.length < 6) return '密码至少 6 位'
  if (!form.rePassword) return '请再次输入密码'
  if (form.password !== form.rePassword) return '两次输入的密码不一致'
  return ''
}

async function handleRegister() {
  errorMsg.value = validate()
  if (errorMsg.value) return

  loading.value = true
  try {
    // 调用真实注册接口：POST /user/register
    await register({
      account: form.account.trim(),
      password: form.password,
      rePassword: form.rePassword,
    })

    message.success('注册成功，请登录')
    router.push({ name: 'login' })
  } catch (err) {
    // 接口错误已由 axios 拦截器弹窗，这里兜底
    errorMsg.value = '注册失败，请稍后重试'
    console.error('[注册] 失败：', err)
  } finally {
    loading.value = false
  }
}

function goLogin() {
  router.push({ name: 'login' })
}
</script>

<template>
  <div class="login-page">
    <div class="login-card">
      <!-- 左侧品牌区 -->
      <aside class="brand">
        <div class="brand-content">
          <div class="logo">
            <span class="logo-dot"></span>
            CC Link
          </div>
          <h1 class="brand-title">创建账户</h1>
          <p class="brand-desc">注册一个新账户，开启你的聊天之旅。</p>
        </div>
        <ul class="brand-points">
          <li>免费注册，即刻使用</li>
          <li>消息端到端实时同步</li>
          <li>多端登录，随时随地</li>
        </ul>
        <div class="brand-glow brand-glow--1"></div>
        <div class="brand-glow brand-glow--2"></div>
      </aside>

      <!-- 右侧表单区 -->
      <section class="form-area">
        <div class="form-inner">
          <header class="form-header">
            <h2>注册账户</h2>
            <p>填写以下信息完成注册</p>
          </header>

          <form @submit.prevent="handleRegister" novalidate>
            <div class="field">
              <label for="account">账号</label>
              <div class="input-wrap">
                <svg viewBox="0 0 24 24" class="input-icon" aria-hidden="true">
                  <path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10Zm0 2c-5 0-9 2.5-9 6v2h18v-2c0-3.5-4-6-9-6Z" />
                </svg>
                <input
                  id="account"
                  v-model="form.account"
                  type="text"
                  placeholder="请输入账号"
                  autocomplete="username"
                />
              </div>
            </div>

            <div class="field">
              <label for="password">密码</label>
              <div class="input-wrap">
                <svg viewBox="0 0 24 24" class="input-icon" aria-hidden="true">
                  <path d="M12 1a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V6a5 5 0 0 0-5-5Zm3 8H9V6a3 3 0 0 1 6 0v3Z" />
                </svg>
                <input
                  id="password"
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="请输入密码（至少 6 位）"
                  autocomplete="new-password"
                />
                <button
                  type="button"
                  class="toggle-pwd"
                  @click="showPassword = !showPassword"
                  :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                >
                  {{ showPassword ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>

            <div class="field">
              <label for="rePassword">确认密码</label>
              <div class="input-wrap">
                <svg viewBox="0 0 24 24" class="input-icon" aria-hidden="true">
                  <path d="M12 1a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-1V6a5 5 0 0 0-5-5Zm3 8H9V6a3 3 0 0 1 6 0v3Z" />
                </svg>
                <input
                  id="rePassword"
                  v-model="form.rePassword"
                  :type="showRePassword ? 'text' : 'password'"
                  placeholder="请再次输入密码"
                  autocomplete="new-password"
                />
                <button
                  type="button"
                  class="toggle-pwd"
                  @click="showRePassword = !showRePassword"
                  :aria-label="showRePassword ? '隐藏密码' : '显示密码'"
                >
                  {{ showRePassword ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>

            <p v-if="errorMsg" class="error-msg">{{ errorMsg }}</p>

            <button type="submit" class="submit-btn" :disabled="loading">
              <span v-if="loading" class="spinner"></span>
              {{ loading ? '注册中...' : '注 册' }}
            </button>
          </form>

          <p class="signup">
            已有账户？<a href="#" class="link" @click.prevent="goLogin">返回登录</a>
          </p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.login-page {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: linear-gradient(135deg, #eef2ff 0%, #f8fafc 40%, #ecfeff 100%);
}

.login-card {
  width: 100%;
  max-width: 920px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: #fff;
  border-radius: 24px;
  overflow: hidden;
  box-shadow: 0 30px 60px -20px rgba(30, 41, 59, 0.25);
}

/* 品牌区 */
.brand {
  position: relative;
  padding: 48px 40px;
  background: linear-gradient(150deg, #4f46e5 0%, #6d28d9 50%, #7c3aed 100%);
  color: #fff;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  overflow: hidden;
}

.brand-content {
  position: relative;
  z-index: 1;
}

.logo {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.logo-dot {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 5px rgba(255, 255, 255, 0.25);
}

.brand-title {
  margin: 40px 0 12px;
  font-size: 32px;
  font-weight: 700;
}

.brand-desc {
  margin: 0;
  font-size: 15px;
  line-height: 1.6;
  color: rgba(255, 255, 255, 0.85);
}

.brand-points {
  position: relative;
  z-index: 1;
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.brand-points li {
  position: relative;
  padding-left: 28px;
  font-size: 14px;
  color: rgba(255, 255, 255, 0.9);
}

.brand-points li::before {
  content: '✓';
  position: absolute;
  left: 0;
  top: 50%;
  transform: translateY(-50%);
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
}

.brand-glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(60px);
  opacity: 0.5;
}

.brand-glow--1 {
  width: 220px;
  height: 220px;
  background: #818cf8;
  top: -60px;
  right: -60px;
}

.brand-glow--2 {
  width: 180px;
  height: 180px;
  background: #c084fc;
  bottom: -50px;
  left: -40px;
}

/* 表单区 */
.form-area {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px 44px;
}

.form-inner {
  width: 100%;
  max-width: 340px;
}

.form-header h2 {
  margin: 0 0 6px;
  font-size: 24px;
  font-weight: 700;
  color: #0f172a;
}

.form-header p {
  margin: 0 0 28px;
  font-size: 14px;
  color: #64748b;
}

.field {
  margin-bottom: 18px;
}

.field label {
  display: block;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: #334155;
}

.input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.input-icon {
  position: absolute;
  left: 12px;
  width: 18px;
  height: 18px;
  fill: #94a3b8;
  pointer-events: none;
}

.input-wrap input {
  width: 100%;
  height: 46px;
  padding: 0 14px 0 40px;
  font-size: 14px;
  color: #0f172a;
  background: #f8fafc;
  border: 1.5px solid #e2e8f0;
  border-radius: 12px;
  outline: none;
  transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
  box-sizing: border-box;
}

.input-wrap input::placeholder {
  color: #94a3b8;
}

.input-wrap input:focus {
  background: #fff;
  border-color: #6366f1;
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.12);
}

.toggle-pwd {
  position: absolute;
  right: 10px;
  border: none;
  background: transparent;
  color: #6366f1;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  padding: 4px 6px;
}

.error-msg {
  margin: 0 0 14px;
  padding: 10px 12px;
  font-size: 13px;
  color: #dc2626;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 10px;
}

.submit-btn {
  width: 100%;
  height: 48px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #fff;
  background: linear-gradient(135deg, #6366f1, #7c3aed);
  border: none;
  border-radius: 12px;
  cursor: pointer;
  transition: transform 0.15s, box-shadow 0.2s, opacity 0.2s;
  box-shadow: 0 10px 20px -8px rgba(99, 102, 241, 0.6);
}

.submit-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 14px 26px -8px rgba(99, 102, 241, 0.7);
}

.submit-btn:active:not(:disabled) {
  transform: translateY(0);
}

.submit-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.spinner {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255, 255, 255, 0.4);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

.signup {
  margin: 24px 0 0;
  text-align: center;
  font-size: 13px;
  color: #64748b;
}

/* 响应式：窄屏隐藏品牌区 */
@media (max-width: 760px) {
  .login-card {
    grid-template-columns: 1fr;
    max-width: 420px;
  }

  .brand {
    display: none;
  }

  .form-area {
    padding: 40px 32px;
  }
}
</style>
