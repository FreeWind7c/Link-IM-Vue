
<script setup lang="ts">
import { reactive, ref, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { tcpClient } from '@/tcp/client'
import { setAuthCredentials } from '@/tcp/auth'
import { userStore } from '@/store/user'
import { friendStore } from '@/store/friend'
import { chatStore } from '@/store/chat'
import { ACTIVE_CONV_KEY } from '@/composables/useChatController'
import { auth } from '@/api/user'
import { detectPlatform } from '@/model/enum/platform'

const router = useRouter()
const store = userStore()
const friend = friendStore()
const chat = chatStore()

const form = reactive({
  account: '',
  password: '',
  remember: true,
})

const showPassword = ref(false)
const loading = ref(false)
const errorMsg = ref('')

function validate(): string {
  if (!form.account.trim()) return '请输入账号'
  if (!form.password) return '请输入密码'
  if (form.password.length < 6) return '密码至少 6 位'
  return ''
}

/**
 * 建立到服务器的连接，成功或失败都打印日志。
 * 返回 Promise：连接成功 resolve(true)，失败/超时 resolve(false)。
 */
function openConnection(timeout = 5000): Promise<boolean> {
  return new Promise((resolve) => {
    console.log('[连接] 正在连接服务器：', tcpClient.currentStatus)

    let settled = false
    const finish = (ok: boolean) => {
      if (settled) return
      settled = true
      off()
      clearTimeout(timer)
      resolve(ok)
    }

    const off = tcpClient.onStatus((status) => {
      if (status === 'open') {
        console.log('%c[连接成功] 已连接到服务器 ✅', 'color:#16a34a;font-weight:bold')
        finish(true)
      } else if (status === 'closed' || status === 'reconnecting') {
        // 首次尝试即断开，视为本次连接失败
        console.error('[连接失败] 无法连接到服务器 ❌ 当前状态：', status)
        finish(false)
      }
    })

    const timer = setTimeout(() => {
      console.error('[连接失败] 连接超时（' + timeout + 'ms），未能连接到服务器 ❌')
      finish(false)
    }, timeout)

    tcpClient.connect()
  })
}

async function handleLogin() {
  errorMsg.value = validate()
  if (errorMsg.value) return

  loading.value = true
  try {
    // 调用真实登录接口：POST /user/auth，platform 自动识别当前设备
    const res = await auth({
      account: form.account.trim(),
      password: form.password,
      platform: detectPlatform(),
    })

    console.log("res:",res)

    const body = res.data
    // 业务失败时 HTTP 仍是 200，需判断 code
    if (body.code !== 200) {
      errorMsg.value = body.msg || '登录失败'
      message.error(errorMsg.value)
      return
    }

    const token = body.token ?? ''
    const data = body.data
    if (!token || !data) {
      errorMsg.value = '登录失败：返回数据缺少 token 或用户信息'
      message.error(errorMsg.value)
      return
    }

    // 整理用户信息（丢弃 password）
    const userInfo = {
      id: data.id,
      userNo:data.userNo,
      nickName: data.nickName ?? data.nickname ?? '',
      avatar: data.avatar,
      account: data.account,
      registerTime: data.registerTime,
      loginTime: data.loginTime,
    }

    // 1. 存入 Pinia（并持久化）
    store.setAuth(userInfo, token)
    console.log('[登录] setAuth 完成，store.token:', store.token)

    // 2. 同步给 TCP 认证用的凭据（连接建立后发 LOGIN 帧）
    setAuthCredentials({ userId: userInfo.id || form.account, token })
    console.log('[登录] localStorage token:', localStorage.getItem('token'))

    // 清掉上次会话的选中记录：登录是「全新进入」，聊天页应保持空会话状态，
    // 不恢复上一个账号/上一次残留的选中会话（恢复仅用于刷新场景）。
    localStorage.removeItem(ACTIVE_CONV_KEY)

    if (form.remember) {
      localStorage.setItem('rememberedUser', form.account)
    } else {
      localStorage.removeItem('rememberedUser')
    }

    message.success(body.msg || '登录成功')

    // 等待下一个 tick，确保 Pinia store 状态完全同步，避免后续请求拦截器读取到旧 token
    await nextTick()

    // 3. 进入聊天页前先拉取数据：会话列表（渲染会话栏）+ 好友列表（联系人）
    console.log('[登录] 准备拉取会话和好友列表...')
    const [chats, friends] = await Promise.all([
      chat.loadChats(userInfo.id),
      friend.loadFriends(userInfo.id)
    ])
    console.log('[登录] 拉取完成 - chats:', chats?.length, 'friends:', friends?.length)

    // 4. 建立连接：连上 → 自动发 LOGIN 认证帧 → 启动心跳（连接结果仅打印日志，不阻断跳转）
    await openConnection()

    router.push({ name: 'chat' })
  } catch (err) {
    // 接口错误已由 axios 拦截器弹窗，这里兜底
    errorMsg.value = '登录失败，请检查账号密码'
    console.error('[登录] 失败：', err)
  } finally {
    loading.value = false
  }
}

function goRegister() {
  router.push({ name: 'register' })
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
          <h1 class="brand-title">欢迎回来</h1>
          <p class="brand-desc">登录你的账户，继续未完成的工作。</p>
        </div>
        <ul class="brand-points">
          <li>极速、安全的访问体验</li>
          <li>统一管理你的全部数据</li>
          <li>随时随地，多端同步</li>
        </ul>
        <div class="brand-glow brand-glow--1"></div>
        <div class="brand-glow brand-glow--2"></div>
      </aside>

      <!-- 右侧表单区 -->
      <section class="form-area">
        <div class="form-inner">
          <header class="form-header">
            <h2>账户登录</h2>
            <p>请输入你的账户信息</p>
          </header>

          <form @submit.prevent="handleLogin" method="post" action="javascript:void(0)">
            <!-- 隐藏字段：帮助浏览器识别这是登录表单 -->
            <input type="email" name="email" autocomplete="email" style="display:none" tabindex="-1" aria-hidden="true" />

            <div class="field">
              <label for="account">账号</label>
              <input
                id="account"
                name="username"
                v-model="form.account"
                type="text"
                placeholder="请输入账号"
                autocomplete="username webauthn"
                class="form-input"
              />
            </div>

            <div class="field">
              <label for="password">密码</label>
              <div class="password-field">
                <input
                  id="password"
                  name="password"
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="请输入密码"
                  autocomplete="current-password webauthn"
                  class="form-input"
                />
                <button
                  type="button"
                  class="toggle-pwd"
                  @click="showPassword = !showPassword"
                  :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                  tabindex="-1"
                >
                  {{ showPassword ? '隐藏' : '显示' }}
                </button>
              </div>
            </div>

            <div class="form-options">
              <label class="checkbox">
                <input type="checkbox" v-model="form.remember" />
                <span>记住我</span>
              </label>
              <a href="#" class="link" @click.prevent>忘记密码？</a>
            </div>

            <p v-if="errorMsg" class="error-msg">{{ errorMsg }}</p>

            <button type="submit" class="submit-btn" :disabled="loading">
              <span v-if="loading" class="spinner"></span>
              {{ loading ? '登录中...' : '登 录' }}
            </button>
          </form>

          <p class="signup">
            还没有账户？<a href="#" class="link" @click.prevent="goRegister">立即注册</a>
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

.form-input {
  width: 100%;
  height: 46px;
  padding: 0 14px;
  font-size: 14px;
  color: #0f172a;
  background: #f8fafc;
  border: 1.5px solid #e2e8f0;
  border-radius: 12px;
  outline: none;
  transition: border-color 0.2s, background 0.2s, box-shadow 0.2s;
  box-sizing: border-box;
}

.form-input::placeholder {
  color: #94a3b8;
}

.form-input:focus {
  background: #fff;
  border-color: #6366f1;
  box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.12);
}

.password-field {
  position: relative;
  display: flex;
  align-items: center;
}

.password-field .form-input {
  padding-right: 60px;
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

.form-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 4px 0 22px;
}

.checkbox {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: #475569;
  cursor: pointer;
}

.checkbox input {
  width: 16px;
  height: 16px;
  accent-color: #6366f1;
  cursor: pointer;
}

.link {
  font-size: 13px;
  color: #6366f1;
  text-decoration: none;
  font-weight: 600;
}

.link:hover {
  text-decoration: underline;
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
