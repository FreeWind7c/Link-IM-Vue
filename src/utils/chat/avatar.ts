/**
 * 头像展示相关的纯函数：占位底色取色、占位字符。
 */

/** 头像无图片时的占位底色候选 */
const avatarColors = ['#6366f1', '#7c3aed', '#0ea5e9', '#f59e0b', '#10b981', '#ef4444', '#ec4899']

/** 按 userId 稳定取色：同一 id 永远得到同一种底色 */
export function colorOf(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return avatarColors[hash % avatarColors.length] ?? '#6366f1'
}

/** 头像占位字符（昵称首字） */
export function avatarChar(name: string): string {
  return (name || '?').charAt(0)
}
