import { AbstractMessage } from './AbstractMessage'

/**
 * 单聊（默认）消息，对应后端 com.link.im.model.message.LinkDefaultMessage。
 */
export class LinkDefaultMessage extends AbstractMessage {
  /** 对应后端 MongoDB 集合名 */
  static readonly COLLECTION_NAME = 'default_message_queue'
}
