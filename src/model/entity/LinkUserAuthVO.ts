import type { LinkUserAuth } from './LinkUserAuth'

/**
 * 登录成功 data 里的用户信息（含 password，前端按需丢弃）。
 * 后端用户对象昵称字段为小写 nickname，这里兼容两种命名，避免读成 undefined。
 */
export type LinkUserAuthVO = LinkUserAuth & { password?: string; nickname?: string }
