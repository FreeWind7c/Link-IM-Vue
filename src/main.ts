import './assets/main.css'
import 'ant-design-vue/dist/reset.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { tcpClient } from '@/tcp/client'
import { installForceOfflineListener } from '@/tcp/forceOffline'

const app = createApp(App)
app.use(createPinia())
app.use(router)
app.mount('#app')

// 全局订阅顶号下线（EventType.USER_EXIT）：账号在别处登录时断连、清缓存、回登录页。
// 放在这里而不是聊天页，是为了让群通话页/会议页等其它页面也能被踢下线。
// 必须在 app.use(createPinia()) 之后——回调里要用 Pinia store。
installForceOfflineListener(tcpClient)
