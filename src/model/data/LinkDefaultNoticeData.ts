import { LinkNoticeData } from './LinkNoticeData'

/**
 * 默认通知数据，对应后端 com.link.im.entity.data.notice.DefaultNoticeData。
 *
 * type=1（默认通知类型）。
 */
export class LinkDefaultNoticeData extends LinkNoticeData {
  type = 1
}
