import { LinkData } from './LinkData'

/**
 * 语音消息数据，对应后端 com.link.im.model.data.LinkVoiceData。
 */
export class LinkVoiceData extends LinkData {
  type = 'voice'
}
