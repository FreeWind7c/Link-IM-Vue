import axios from 'axios'
import { message } from 'ant-design-vue'
import { userStore } from '@/store/user'

// 创建 axios 实例
const request = axios.create({
  baseURL: '/api',
  timeout: 60000,
})

request.interceptors.request.use(
  (config) => {
    // 注意：在拦截器内部惰性取 store，避免模块加载早于 Pinia 初始化
    const store = userStore()
    if (store.token) {
      config.headers['Authorization'] = 'Bearer '+`${store.token}`
      config.headers['IM-Internal-Request'] = `im-ok`
    }
    return config
  },
  (error) => Promise.reject(error),
)

request.interceptors.response.use(
  (response) => response,
  (error) => {
    let msg = ''
    const status = error.response?.status
    switch (status) {
      case 401:
        msg = 'token 过期，请重新登录'
        break
      case 403:
        msg = '没有权限访问'
        break
      case 404:
        msg = '请求地址错误'
        break
      case 500:
        msg = '服务器出现问题'
        break
      default:
        msg = error.message || '网络异常，请稍后重试'
    }
    message.error(msg)
    return Promise.reject(error)
  },
)

export default request
