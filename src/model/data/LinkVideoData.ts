import { LinkData } from './LinkData'

/**
 * 视频消息数据，对应后端 com.link.im.model.data.LinkVideoData（VideoData，仅 url 字段）。
 */
export class LinkVideoData extends LinkData {
  url = ''

  constructor(url = '') {
    super()
    this.url = url
  }
}
