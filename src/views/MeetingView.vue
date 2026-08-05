<script setup>
import { ref } from 'vue';
import { TUICallKit, TUICallKitAPI, CallMediaType } from "@trtc/calls-uikit-vue";
import * as GenerateTestUserSig from "@/debug/GenerateTestUserSig-es"; // Refer to Step 3

const SDKAppID = 1600154619;       // TODO: Replace with your SDKAppID (Notice: SDKAppID is of type number）
const SecretKey = 'c01c265b2a167269ce1552f7c44590ca4b272ad3d4c3b863e07721dae486ef42';   // TODO: Replace with your SecretKey

const callerUserID = ref('');
const calleeUserIDs = ref(''); // 多个用户ID，用逗号分隔

//【2】Initialize the TUICallKit component
const init = async () => {
  const { userSig } = GenerateTestUserSig.genTestUserSig({
    userID: callerUserID.value,
    SDKAppID,
    SecretKey: SecretKey,
  });
  await TUICallKitAPI.init({
    userID: callerUserID.value,
    userSig,
    SDKAppID,
    // tim: this.tim     // 如果工程中已有 tim 实例，需在此处传入
  });
  alert('TUICallKit init succeed');
}
const call = async () => {
  // 将逗号分隔的用户ID字符串转换为数组
  const userIDList = calleeUserIDs.value.split(',').map(id => id.trim()).filter(id => id);

  if (userIDList.length === 0) {
    alert('请输入至少一个被叫用户ID');
    return;
  }

  await TUICallKitAPI.calls({
    userIDList: userIDList,
    type: CallMediaType.VIDEO,
  });
};
</script>


<template>
  <div>
    <span> caller's ID: </span>
    <input type="text" v-model="callerUserID">
    <button @click="init"> step1. init </button> <br>
    <span> callee's IDs (用逗号分隔): </span>
    <input type="text" v-model="calleeUserIDs" placeholder="例如: user1,user2,user3">
    <button @click="call"> step2. call </button>

    <!--【1】Import the TUICallKit component: Call interface UI -->
    <TUICallKit style="width: 650px; height: 500px " />
  </div>
</template>

<style scoped>
.demo-wrapper { max-width: 680px; margin: 40px auto; padding: 0 20px; font-family: system-ui, -apple-system, sans-serif; } .demo-card { background: #fff; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); padding: 32px; margin-bottom: 24px; } .demo-title { margin: 0 0 28px; font-size: 22px; font-weight: 600; color: #1a1a2e; text-align: center; } .form-row { margin-bottom: 18px; } .form-row:last-of-type { margin-bottom: 0; } .form-label { display: block; font-size: 14px; font-weight: 600; color: #6b7280; letter-spacing: 0.5px; margin-bottom: 8px; } .form-controls { display: flex; gap: 10px; } .form-input { flex: 1; height: 42px; padding: 0 14px; border: 1.5px solid #e5e7eb; border-radius: 10px; font-size: 15px; color: #1a1a2e; background: #fafafa; outline: none; transition: border-color .2s, box-shadow .2s; } .form-input:focus { border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.15); background: #fff; } .form-input::placeholder { color: #c0c4cc; } .btn { height: 42px; padding: 0 20px; border: none; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: transform .15s, box-shadow .2s, background .2s; } .btn:active { transform: scale(0.97); } .btn-primary { background: linear-gradient(135deg, #6366f1, #818cf8); color: #fff; box-shadow: 0 2px 8px rgba(99,102,241,0.3); } .btn-primary:hover { background: linear-gradient(135deg, #4f46e5, #6366f1); box-shadow: 0 4px 14px rgba(99,102,241,0.4); } .btn-success { background: linear-gradient(135deg, #10b981, #34d399); color: #fff; box-shadow: 0 2px 8px rgba(16,185,129,0.3); } .btn-success:hover { background: linear-gradient(135deg, #059669, #10b981); box-shadow: 0 4px 14px rgba(16,185,129,0.4); } .callkit-area { background: #fff; border-radius: 16px; box-shadow: 0 4px 24px rgba(0,0,0,0.08); overflow: hidden; }
</style>