/**
 * 通知中心的一条通知（UI 层视图模型，目前为本地演示数据）。
 */
export interface Notification {
  id: number
  text: string
  time: string
  unread: boolean
}
