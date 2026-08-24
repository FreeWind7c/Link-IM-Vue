/**
 * 收到消息的计数器（仅用于调试观察）。
 *
 * 统计本次登录会话内收到的 DEFAULT_MESSAGE 条数。计数只存在内存里，
 * 登录成功（setAuthCredentials）与退出/被顶下线（purgeLocalData）时归零，
 * 保证换账号后不会带着上一个账号的计数继续累加。
 */

let defaultMessageCount = 0

/** 计数 +1 并返回累加后的序号（第几条） */
export function nextDefaultMessageIndex(): number {
  return ++defaultMessageCount
}

/** 当前已收到的条数 */
export function getDefaultMessageCount(): number {
  return defaultMessageCount
}

/** 归零。登录 / 退出登录 / 被顶下线时调用 */
export function resetDefaultMessageCount(): void {
  defaultMessageCount = 0
}
