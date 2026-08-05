import { createRouter, createWebHistory } from 'vue-router'
import LoginView from '@/views/LoginView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      redirect: '/login',
    },
    {
      path: '/login',
      name: 'login',
      component: LoginView,
      meta: { title: '登录' },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('@/views/RegisterView.vue'),
      meta: { title: '注册' },
    },
    {
      path: '/chat',
      name: 'chat',
      component: () => import('@/views/ChatView.vue'),
      meta: { title: '聊天', requiresAuth: true },
    },
    {
      // 群通话（TRTC）独立页：主叫由聊天页选完成员后跳入，被叫由来电事件跳入
      path: '/group-call',
      name: 'group-call',
      component: () => import('@/views/GroupCallView.vue'),
      meta: { title: '群通话', requiresAuth: true },
    },
      {
          path: '/meeting',
          name: 'meeting',
          component: () => import('@/views/MeetingView.vue'),
          meta: { title: '会议', requiresAuth: true },
      },
  ],
})

// 简单的登录守卫：未登录访问受保护页面时跳回登录页
router.beforeEach((to, _from, next) => {
  const isLoggedIn = !!localStorage.getItem('token')
  if (to.meta.requiresAuth && !isLoggedIn) {
    next({ name: 'login' })
  } else if (to.name === 'login' && isLoggedIn) {
    next({ name: 'chat' })
  } else {
    next()
  }
})

export default router
