/**
 * 后端统一返回结构 R（本质是 HashMap）：
 *   { code: 200=成功 其它=失败, msg: 文案, data?: 业务数据, token?: 登录令牌 }
 * 注意：业务失败时 HTTP 状态仍是 200，需自行判断 code。
 */
export interface R<T = unknown> {
  code: number
  msg: string
  data?: T
  token?: string
  [key: string]: unknown
}
