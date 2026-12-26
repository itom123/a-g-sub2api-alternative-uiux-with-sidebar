# Device slots / 设备槽位

## 用途

设备槽位把 Anthropic OAuth/SetupToken 账号的**设备身份**从账号级随机指纹缓存中拆出来。
同一槽位可以绑定多个账号。绑定账号的请求使用同一套固定设备身份：

- `metadata.user_id.device_id`
- `metadata.user_id.cc_entrypoint`
- `User-Agent`
- `X-Stainless-*`（含 retry count 与 timeout）

`account_uuid` 仍取自本次实际使用的账号；`session_id` 仍按账号重新映射。
未绑定槽位的账号保持原有行为。

## 配置

在 `deploy/config.yaml` 的 `gateway.device_slots.slots` 下定义槽位：

```yaml
gateway:
  device_slots:
    slots:
      example-device:
        device_id: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        cc_entrypoint: "cli"
        user_agent: "claude-cli/2.1.200 (external, cli)"
        stainless_lang: "js"
        stainless_package_version: "1.0.0"
        stainless_os: "Linux"
        stainless_arch: "x64"
        stainless_runtime: "node"
        stainless_runtime_version: "v22.19.0"
        stainless_retry_count: "0"
        stainless_timeout: "300"
```

槽位名会转为小写。配置加载时校验所有字段。字段错误会阻止服务启动。
配置修改后需要重启服务。

## 绑定账号

在 Anthropic OAuth 或 SetupToken 账号的 `extra` 中加入：

```json
{
  "account_uuid": "<该账号的 Anthropic account UUID>",
  "device_slot": "example-device"
}
```

未知槽位会使该账号的请求返回错误。请求不会静默回退到账号级随机身份。
这是有意的故障关闭行为。

## 优先级

槽位绑定账号：

- 忽略全局 `enable_fingerprint_unification`。
- 忽略全局 `enable_metadata_passthrough`。
- 槽位身份覆盖 mimic 模式强制写入的默认 `Linux/arm64` 请求头。
- 槽位身份覆盖账号的 `claude_user_id`、`anthropic_user_id`。

未绑定槽位账号：

- 继续使用原有 `fingerprint:<accountID>` 缓存与全局开关。

## 会话与 TLS

- `session_id_masking_enabled` 仍按账号生效。需要保留会话差异时，将该字段设为 `false`。
- TLS 指纹仍由账号的 `tls_fingerprint` 配置决定。网关终止本地 TLS，因此本地设备的
  TLS ClientHello 不会透传到上游。

## 验证

1. 在配置中定义槽位并重启服务。
2. 给一个测试账号设置 `extra.device_slot`。
3. 打开 `SUB2API_DEBUG_CLAUDE_MIMIC=1`。
4. 从目标设备发送一次请求。
5. 检查日志中的 `[ClaudeMimicDebug]` 行：
   - `meta.user_id` 的 `device_id` 等于槽位的 `device_id`；
   - `user-agent` 等于槽位的 `user_agent`；
   - `x-stainless-os` 等于槽位的 `stainless_os`；
   - 同一槽位绑定两个账号时，两个账号的 `device_id` 相同，`account_uuid` 不同。

## 回滚

删除账号 `extra.device_slot` 即可让该账号回到原有账号级指纹行为。
不需要删除数据库记录或 Redis 指纹缓存。
