import { LinkData } from './LinkData'

/**
 * 图片消息数据，对应后端 com.link.im.model.data.LinkImageData。
 */
export class LinkImageData extends LinkData {
  url = ''

  width = 0

  height = 0

  constructor(url = '', width = 0, height = 0) {
    super()
    this.url = url
    this.width = width
    this.height = height
  }
}
