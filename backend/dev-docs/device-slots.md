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

槽位名会转为小写。只使用不含个人信息的别名。管理端只列出槽位名，不返回设备配置。
槽位要求 Claude CLI 2.1.78 或更高版本。更早的版本不支持包含 `cc_entrypoint` 的 JSON 身份格式。
配置加载时校验各字段。字段错误会阻止服务启动。配置修改后需要重启服务。

## 绑定账号

在新建或编辑 Anthropic OAuth 或 SetupToken 账号时，展开「高级」，打开「设备槽位」并选择槽位。
账号必须有自己的 `account_uuid`。若缺失，请重新授权或关闭设备槽位。已有绑定在列表不可用时仍可关闭。
等价的账号 `extra` 示例：

```json
{
  "account_uuid": "<该账号的 Anthropic account UUID>",
  "device_slot": "example-device"
}
```

新建和编辑时会校验绑定。移除配置前请先解绑对应账号。未知槽位会使该账号的请求返回错误，避免静默回退到随机身份。

## 优先级

槽位绑定账号：

- 忽略全局 `enable_fingerprint_unification`。
- 忽略全局 `enable_metadata_passthrough`。
- 槽位身份覆盖 mimic 模式强制写入的默认 `Linux/arm64` 请求头。
- 槽位身份覆盖账号的 `claude_user_id`、`anthropic_user_id`。
- Messages 请求缺少 `metadata.user_id` 时，网关会生成该字段。无法识别已有身份时，请求会失败。
- `count_tokens` 不主动增加请求协议未声明的 `metadata`。若已有身份则重写。若只提供会话头则按账号重映射会话头。

未绑定槽位账号：

- 继续使用原有 `fingerprint:<accountID>` 缓存与全局开关。

## 会话与 TLS

- `session_id_masking_enabled` 仍按账号生效。需要保留会话差异时，将该字段设为 `false`。
- TLS 指纹仍由账号的 `tls_fingerprint` 配置决定。网关终止本地 TLS，因此本地设备的
  TLS ClientHello 不会透传到上游。

## 验证

1. 在 `backend` 目录运行 `go test ./internal/config ./internal/handler/admin ./internal/service -run DeviceSlot -count=1`。
2. 在隔离环境使用示例配置和测试账号。确认同一槽位的设备字段一致，账号和会话各自独立。
3. 检查切换、解绑和保存后重新打开的状态。确认未绑定的账号仍使用原有设置。

槽位请求跳过网关的完整请求快照。`ClaudeMimicDebug` 仅记录绑定状态、模拟状态和身份字段是否存在。
不要在公开的问题、日志、截图或测试数据中使用真实设备值、请求内容或账号信息。

## 回滚

删除账号 `extra.device_slot` 即可让该账号回到原有账号级指纹行为。
不需要删除数据库记录或 Redis 指纹缓存。
