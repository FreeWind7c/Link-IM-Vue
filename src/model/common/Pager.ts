/**
 * 游标分页容器，对应后端 Pager<T>。
 *
 * 游标分页没有 offset：下一页的位置由 nextCursor（上一页最后一条的 id）锚定，
 * 不是「第几条」，所以中途插入新数据也不会导致重复/漏读。
 */
export interface Pager<T> {
  /** 下一页游标；把它原样带回请求即可取下一页 */
  nextCursor?: string
  /** 是否还有下一页 */
  hasMore: boolean
  list?: T[]
}
