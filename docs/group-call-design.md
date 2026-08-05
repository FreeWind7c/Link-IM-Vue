# 群组音视频通话设计（混合架构：信令自研 + 媒体走 TRTC）

> 架构前提：**不使用 `TUICallKit`**（它绑定腾讯云 IM 做信令），只用底层 `trtc-sdk-v5` 的媒体能力。
> 邀请 / 接受 / 拒绝 / 挂断全部走你现有的 WebSocket 后端，与 1v1 通话共用同一条连接。

---

## 一、TRTC SDK 方法速查（每个方法干什么）

### 1.1 实例与房间

| 方法 | 干什么 | 何时调 | 网络 / 计费 |
|---|---|---|---|
| `TRTC.create()` | 创建 TRTC 实例。**纯本地对象**，不联网、不登录、不采集 | 进房前，可提前创建 | 无 |
| `trtc.enterRoom({ sdkAppId, userId, userSig, strRoomId, scene: 'rtc' })` | **登录 + 进房，一步完成**。`userSig` 在这里传，没有独立的 login/init 步骤 | 用户点「发起」或「接受」之后 | **计费起点** |
| `trtc.exitRoom()` | 退出房间，停止收发流 | 挂断时 | **计费终点** |
| `trtc.destroy()` | 销毁实例，彻底释放摄像头/麦克风占用 | 通话组件卸载时 | 无 |
| `TRTC.isSupported()` | 检测当前浏览器是否支持（返回能力详情） | 进入群聊页 / 点通话按钮前 | 无 |

> ⚠️ **这里就是你问的 `init` 的答案**：`TUICallKitAPI.init()` 的作用是登录腾讯云 IM，对应的是「建立信令连接」——也就是你项目里的 `tcpClient.connect()`，而不是 1v1 里的 `collectMedia()`。
> 因为本方案不用 IM，所以**根本没有 init 这一步**，`userSig` 直接在 `enterRoom` 传。

### 1.2 本地流（采集 + 推流）

| 方法 | 干什么 | 对应你 1v1 里的 |
|---|---|---|
| `trtc.startLocalVideo({ view, publish: true })` | 打开摄像头 → 渲染到 `view` 指定的 DOM → 若已在房内则同时推流出去 | `collectMedia('video')` + `pc.addTrack` |
| `trtc.startLocalAudio({ publish: true })` | 打开麦克风并推流 | `collectMedia('voice')` |
| `trtc.stopLocalVideo()` / `stopLocalAudio()` | 关闭采集并停止推流 | `stream.getTracks().forEach(t => t.stop())` |
| `trtc.updateLocalAudio({ mute: true })` | **静音**（仍在房内，只是不发声音） | `audioTrack.enabled = false` |
| `trtc.updateLocalVideo({ mute: true })` | **关摄像头**（仍在房内，对方看到黑屏/占位） | `videoTrack.enabled = false` |
| `trtc.updateLocalVideo({ option: { cameraId } })` | 切换摄像头（前置/后置、多摄像头设备） | 无对应 |

> 💡 `startLocalVideo` **可以在 `enterRoom` 之前调用**，此时只做本地预览；进房后会自动开始推流。
> 这正好匹配「先采集成功、再进房/发信令」的顺序——和你现在 `CallModal.startCapture()` 的逻辑一致。

### 1.3 远端流（拉流 + 渲染）

| 方法 | 干什么 | 注意 |
|---|---|---|
| `trtc.startRemoteVideo({ userId, streamType: 'main', view })` | 拉取并渲染某个远端成员的视频到指定 DOM | **视频必须手动拉**，不会自动出现 |
| `trtc.stopRemoteVideo({ userId })` | 停止拉某人的视频（省带宽，比如他被折叠到列表外） | |
| `trtc.muteRemoteAudio({ userId, mute })` | 屏蔽某人的声音（本地行为，对方不知道） | |
| — 音频 — | **默认自动接收并播放**，无需手动调用 | 与视频不同，别找 `startRemoteAudio` |

### 1.4 事件监听（`trtc.on(TRTC.EVENT.XXX, cb)`）

| 事件 | 什么时候触发 | 你要做什么 |
|---|---|---|
| `REMOTE_USER_ENTER` | 有人进房了（**此时可能还没有流**） | 界面上加一个占位格子「XX 正在连接…」 |
| `REMOTE_USER_EXIT` | 有人退房了 | 移除格子，清理 DOM |
| `REMOTE_VIDEO_AVAILABLE` | 某人的视频流可以拉了 | **在这里调 `startRemoteVideo`** ← 关键 |
| `REMOTE_VIDEO_UNAVAILABLE` | 某人关了摄像头 | 格子显示头像占位 |
| `REMOTE_AUDIO_AVAILABLE` / `UNAVAILABLE` | 某人开/关麦克风 | 更新麦克风图标（音频本身自动播） |
| `AUDIO_VOLUME` | 音量回调，需先 `trtc.enableAudioVolumeEvaluation(300)` 开启 | 高亮「谁在说话」的边框 |
| `NETWORK_QUALITY` | 网络质量变化（本端 + 远端） | 画信号格 / 提示「网络不佳」 |
| `CONNECTION_STATE_CHANGED` | 与 TRTC 的连接状态变化 | 显示「重连中…」 |
| `KICKED_OUT` | 被踢出房间 | 见 §4.2 的多标签页坑 |
| `ERROR` | 不可恢复错误 | 关闭通话 + 补发 `GROUP_CALL_LEAVE(reason=1)` |
| `DEVICE_CHANGED` | 摄像头/麦克风插拔 | 提示切换设备 |

> 📌 上面的方法名/事件名请对着你实际安装的 `trtc-sdk-v5` 版本核对一遍（v5 小版本之间有过调整）。
> 但「无独立 login、userSig 在 enterRoom 传、视频要手动拉、音频自动播」这几条结构性事实是确定的。

---

## 二、完整时序图

```mermaid
sequenceDiagram
    autonumber
    participant A as 主叫 A（浏览器）
    participant S as 你的后端<br/>(WebSocket)
    participant DB as 数据库
    participant T as 腾讯云 TRTC
    participant B as 被叫 B（浏览器）

    rect rgb(240,244,255)
    Note over A,B: 阶段 0：登录期预取 userSig（一次性，与通话无关）
    A->>S: GET /api/rtc/usersig
    S-->>A: { userSig, expireAt }  → 前端内存缓存
    B->>S: GET /api/rtc/usersig
    S-->>B: { userSig, expireAt }
    end

    rect rgb(240,255,244)
    Note over A,B: 阶段 1：主叫发起
    A->>A: ① 选成员 → 生成 callId / strRoomId
    A->>A: ② TRTC.create()
    A->>A: ③ startLocalVideo/Audio()<br/>（先采集！失败就地报错，不打扰任何人）
    A->>T: ④ enterRoom(strRoomId, userSig)　💰计费开始
    T-->>A: 进房成功
    A->>S: ⑤ GROUP_CALL_INVITE<br/>{callId, strRoomId, invitedUserIds, mediaType}
    S->>DB: ⑥ 建 group_call_record(status=邀请中)<br/>+ 每个被邀请人一条 participant
    S->>DB: ⑦ 记 initiator 的 joinTime = 服务器时间
    S->>B: ⑧ 转发 GROUP_CALL_INVITE
    S->>S: ⑨ 起 60s 超时任务
    A->>A: ⑩ 打开 GroupCallModal（等待中）
    end

    rect rgb(255,250,240)
    Note over A,B: 阶段 2：被叫响应（此前 B 完全没碰过 TRTC）
    B->>B: ⑪ 弹 IncomingGroupCallModal + 40s 倒计时
    B->>S: ⑫ GROUP_CALL_RESPONSE(action=接受)
    S->>DB: ⑬ participant.answered = 1
    S->>A: ⑭ 转发 RESPONSE → A 界面显示「B 已接受」（快反馈）
    B->>B: ⑮ startLocalVideo/Audio()<br/>（此刻才弹权限框）
    B->>T: ⑯ enterRoom(strRoomId)　💰B 开始计费
    T-->>B: 进房成功
    B->>B: ⑰ 检查是否已收到该 callId 的 END（竞态防护，见 §4.1）
    B->>S: ⑱ GROUP_CALL_JOIN
    S->>DB: ⑲ participant.joinTime = 服务器时间 ⏱️计时起点
    S->>DB: ⑳ 若是首个加入者 → record.startTime / status=已接通
    S->>A: 转发 GROUP_CALL_JOIN
    B->>B: 打开 GroupCallModal
    end

    rect rgb(248,240,255)
    Note over A,B: 阶段 3：媒体协商（全自动，你不写信令）
    T-->>A: REMOTE_USER_ENTER(B)
    T-->>A: REMOTE_VIDEO_AVAILABLE(B)
    A->>T: startRemoteVideo({userId:B, view})
    T-->>B: REMOTE_USER_ENTER(A)
    T-->>B: REMOTE_VIDEO_AVAILABLE(A)
    B->>T: startRemoteVideo({userId:A, view})
    Note over A,B: 音频默认自动播，无需处理<br/>👉 无 offer/answer/candidate，TRTC 全包
    end

    rect rgb(255,240,240)
    Note over A,B: 阶段 4：结束
    B->>S: GROUP_CALL_LEAVE(reason=主动挂断)
    B->>T: exitRoom() + destroy()　💰B 计费结束
    S->>DB: participant.leaveTime = 服务器时间<br/>duration = leaveTime - joinTime
    S->>A: 转发 LEAVE → A 显示「B 已离开」
    A->>S: GROUP_CALL_END
    A->>T: exitRoom() + destroy()
    S->>DB: 结算：兜底补齐所有未离开者的 leaveTime<br/>record.endTime / duration / status=已结束
    S->>DB: 生成 GROUP_CALL_RECORD 消息落库
    S->>A: 广播 GROUP_CALL_RECORD（群内所有人，含未参与者）
    S->>B: 广播 GROUP_CALL_RECORD
    Note over A,B: 前端渲染成聊天气泡：「群视频通话 · 时长 12:34 · 3 人参与」
    end
```

---

## 三、时机对照表（与你 1v1 的映射）

| 你的 1v1（自研 WebRTC） | 群组（TRTC） | 时机 |
|---|---|---|
| `tcpClient` WebSocket 连接 | —（信令复用同一条 WS，不额外连） | 登录时 |
| — | 拿 `userSig` | **登录时预取缓存** |
| `collectMedia()` | `startLocalVideo/startLocalAudio()` | **点「接受」之后** |
| `createOffer/createAnswer` | `enterRoom()` | **点「接受」之后** |
| `pc.addTrack` 推流 | 进房后自动发布 | 接受之后 |
| `handleCandidate` ICE 协商 | **无**（TRTC 内部处理） | — |
| `ontrack` 收远端流 | `REMOTE_VIDEO_AVAILABLE` → `startRemoteVideo` | 对端进房后 |

**结论：被叫方在「接受」之后才采集 + 进房，和你 1v1 的时机完全一致。** 接受之前只弹框，不碰 TRTC。

理由：
1. **计费** —— 进房即按「房间内人数 × 时长」计费，提前进房是纯浪费
2. **体验** —— 提前采集会立刻弹浏览器权限框，用户还没决定接不接就被要摄像头
3. **干净** —— 拒绝的人全程零 TRTC 调用，不产生任何费用和权限记录

---

## 四、必须处理的坑

### 4.1 竞态：接受后进房期间通话已结束

B 点「接受」到进房成功有 1~3 秒（授权 + 网络），这期间 A 可能已挂断。

- **前端**：`enterRoom` 成功后、发 `JOIN` 之前，检查本地是否已收到该 `callId` 的 `GROUP_CALL_END`。收到了就立刻 `exitRoom()` + 提示「通话已结束」，**不发 JOIN**。
- **后端兜底**：收到 `GROUP_CALL_JOIN` 时校验 `record.status`，若已结束则丢弃这条 JOIN 并回一个 `GROUP_CALL_END` 给他。否则数据库会留下「有 joinTime 没 leaveTime」的脏数据，时长永远算不出来。

### 4.2 同一 userId 不能同时在两个地方进同一房间

会触发 `KICKED_OUT`，先进的那个被踢。用户在两个标签页开着你的应用就会撞上。

对策：进房前检查本地是否已有活跃通话；收到 `KICKED_OUT` 时提示「你已在其他设备接入此通话」并关闭界面（**不要**当成异常去补发 LEAVE，否则会把另一个标签页的计时也结算掉）。

### 4.3 房间号类型

`enterRoom` 的 `roomId` 必须是**数字**（1 ~ 4294967294）。你的 `callId` 是字符串，所以要用 **`strRoomId`** 字段传（有长度和字符集限制）。别直接把 `room_${callId}` 塞给 `roomId`。

### 4.4 客户端崩溃 / 直接关浏览器

不会发 `GROUP_CALL_LEAVE`，`leaveTime` 永远为空。三层兜底：

1. **WebSocket 断开回调** → 查该用户是否在进行中的通话里，是则按 `LEAVE(reason=网络异常)` 处理（**最主要的一层**，复用你现有的连接管理）
2. **定时兜底任务** → 扫描 `status=已接通` 且超过 N 小时无更新的通话，强制结算
3. **（推荐增强）TRTC 服务端事件回调** → 在腾讯云控制台配置回调地址，进房/退房事件由腾讯云直接通知你的后端。这是**最权威的时长数据源**，因为它是媒体层的真实状态，不依赖客户端上报

### 4.5 HTTPS

除 `localhost` 外必须 HTTPS，否则浏览器不给 `getUserMedia` 权限。

---

## 五、通话时长计算（重点修正）

### ❌ 不要用前端传的 `timestamp` 算时长

前面草稿里各信令都带了前端 `timestamp`，**不能拿它做计时依据**：

- 客户端时钟可被用户随意修改 → 时长可被伪造
- 各端时钟不同步（时区/NTP 漂移）→ 同一通话不同人算出的时长互相矛盾
- 时长若涉及计费/统计，前端可控的数据不可信

### ✅ 一律以服务器时间为准

后端收到 `JOIN` / `LEAVE` / `END` 时，用**自己的 `System.currentTimeMillis()`** 写库，忽略 body 里的 `timestamp`。

前端的 `timestamp` 只保留一个用途：**日志排查**和**乱序检测**（比如丢弃比已记录时间更早的重复信令）。

### 口径定义（两个不同的 duration，别混）

| 指标 | 公式 | 用途 |
|---|---|---|
| **单人时长** `participant.duration` | `leaveTime - joinTime` | 「张三参与了 5 分钟」、按人计费 |
| **整通时长** `record.duration` | `endTime - startTime`<br/>（`startTime` = 首个成员进房，**不是**发起邀请的时刻） | 聊天气泡上显示的「通话时长 12:34」 |

> `startTime` 取「首个成员进房」而非「发起邀请」很关键：否则主叫呼叫 40 秒无人接听，也会被算成 40 秒通话时长。

### 未接通的情况

所有被邀请人都拒绝 / 超时无人接听 → `record.status = 未接通`，`duration = 0`，气泡文案显示「无人接听」，不显示时长。

---

## 六、前端时长显示

通话界面上的计时器**不要**用后端下发的时间自己算，直接前端本地 `setInterval` 从「首个 `GROUP_CALL_JOIN` 到达」开始跑就行——这只是给用户看的 UI，误差几百毫秒无所谓。

**入库和气泡展示**的时长走后端结算结果，两者互不干扰。
