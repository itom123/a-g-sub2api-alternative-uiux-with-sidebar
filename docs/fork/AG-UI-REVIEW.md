# AG interface review

Review the [performance draft](https://github.com/itom123/a-g-sub2api-alternative-uiux-with-sidebar/pull/124) first. The [interface draft](https://github.com/itom123/a-g-sub2api-alternative-uiux-with-sidebar/pull/125) uses the performance branch as its base. After the first merge, change the second base to main and check the result before merging. Both changes need owner review.

## Decisions for review

The owner approved the icon policy, the use of plain readings with thin rules, and the two drafts. The details below are proposed for final approval. The source for comparison is `ec0257ca7`. The screenshot package uses local fixtures and synthetic identities.

| Review | English / 中文 | What to check |
| --- | --- | --- |
| 1 | Add Account / 添加账号 | Start with the supplied 2048 × 1114 viewport. Check Ollama in the last cell. Select Antigravity and check the mark, tick and label. Use arrow keys to move between choices. Use Space or Enter to select one. Check that a long label fits in both languages. Change the account type on a phone. Search by place or code in Bedrock and Vertex. Verify that the form keeps the region code. |
| 2 | Account type / 账号类型 | The four options for Anthropic use two columns when space permits. A phone uses one. Titles and credentials stay on separate lines. Narrow model mappings point down from the request to the target. |
| 3 | Sign in / 登录 | Switch themes while the character animation runs. Its background matches the form. The fade follows the layout. Reduced motion keeps one frame. The original AG mark stays intact. |
| 4 | API Keys / API 密钥 | Compare a long name, masked key, group, quota, expiry and available actions. Read the figures without an extra frame. Change a column and check it after reload. |
| 5 | Groups / 分组 and Upstream Accounts / 上游账号 | Open Columns and tools. Confirm the menu covers the page behind it. Scroll to the final entry. Close with Escape. Check the checkbox state and focus return. |
| 6 | Usage and balance / 用量与余额 | Check all seven ranges and five refresh choices. Test a reversed range and a corrected one. Check that a fast change never labels old data with the new dates. |
| 7 | Charts and model prices / 图表与模型价格 | Focus the chart. Use the arrows to inspect points. Use Home and End to go to the two limits. Press Escape to clear the reading. Check the same data in a narrow panel. |
| 8 | Controls and identity / 操作与图标 | Check the [icon inventory](AG-ICON-INVENTORY.md) at 15, 19 and 24 px. Compare a switch, a bulk selection, an icon action, a provider mark and a payment mark in both themes. |
| 9 | Error rules / 出错时暂停调度 | Add the 529 and 429 presets. Change the first scope to Account. Move it down and check the new order. Remove one rule and check focus. Repeat with a saved account. |
| 10 | Settings / 系统设置 | Move from one tab to another with the keyboard. Keep an unsaved edit. Compare the meaning of an empty quota and a zero value. Check that the save action leaves all controls reachable. |
| 11 | Header / 顶栏 | Open a notice from the list. Close it with Escape and return to its trigger. Compare the currency detail panel on a phone and a desktop. Enter Chinese text with an IME in page search. |
| 12 | Backups and activity / 备份与活动 | Check the start and end times, status and row actions. Open the guide and scroll the list. Compare the same records in a narrow panel. |
| 13 | Large values / 大额与统计数据 | Compare the three costs on the admin dashboard with their labels. Check high token counts on the public key usage page. Check the output estimate and final charge for a batch of images. Keep the currency sign with the value. |
| 14 | Usage filters and tabs / 用量筛选与标签页 | Select a user with the keyboard. Open the API key list. Change the user while the request is pending. Only keys for the current user should appear. Check filter rows on both sides of 640 px. Use the same tab keys in the admin and user views. The user error tab still requires the existing permission. |
| 15 | Saved accounts / 已添加的账号 | Check Antigravity, Agent Identity, Agent Platform (Vertex) and sharing states. Inspect an abbreviated quota with focus or touch. Close the detail with Escape. A reading below 80% usually has no frame. Reserved capacity can change the threshold. |
| 16 | Account test / 账号测试 | Start the connection test. Open a sample result. Close the preview with Escape. The test dialog must remain available. Check the focus after closing each view. |
| 17 | Guides / 使用说明 | Open Contents in a custom page. Follow a heading and copy a long code sample. Check the active heading in both themes. In Batch Images, copy the instructions and check the language and endpoint. |
| 18 | List tools / 列表工具 | Check Keys, Accounts, Groups, Subscriptions, Announcements, Channels, Proxies, Promo Codes, Redeem Codes and Batch Images. Change the proxy view from 640 to 767 px and back. No button should cover a field. Open Filters on a phone and check the active count. |
| 19 | Recipients and account rules / 订阅用户与账号规则 | Filter historical subscriptions by a deleted user. Only current users can receive a subscription. Edit a recipient before submitting and verify that the old ID clears. Select two accounts for a rule and remove one. Check the list with Escape, arrow keys and touch. |
| 20 | Verification / 身份验证 | Check the labels on the sign-in and account creation forms. Type or paste a six-digit code. Confirm that arrow keys move within the row and Escape returns to the previous control. |
| 21 | Payment methods / 支付方式 | In Settings, add an EasyPay provider at 320 px. Add a custom method, open Limits and check each amount. Confirm that Delete and the callback addresses stay in view. Cancel without saving. |
| 22 | Account limits and alerts / 账号限制与余额提醒 | Check the four limit fields in Add, Edit and Bulk Edit. Tab skips inactive edits. Check the default threshold while entering a custom amount. A failed save restores the previous alert switch. |
| 23 | Profile security / 账号安全 | Check the authenticator setup, Back and Escape; on a phone, also the button that opens the authenticator app. The active field must stay in view. Check long passkey names, the rename action and the masked password step. Cancel before making a change. |
| 24 | HTTP codes / 自定义错误码 | Compare Create, Edit and Bulk Edit. Use Enter to add a custom code. The editor stays open. Select 429 and 529 and check each warning. Cancel to keep the previous list. |
| 25 | Confirmations / 操作确认 | Use the local fixtures. Check the affected account count before a bulk action. In Backup, check the file name and the overwrite warning. The password step masks the input. Escape returns to the original button. A device approval closes if the request changes or expires. |
| 26 | Prompt audit / 提示词审计 | At 320 px, check that the four switches scroll with the form. Review the database status and expand the queue details. Select an event and resize the page. The selection must stay. The full prompt belongs in the detail dialog. Closing the dialog cancels pending reads. |

## Layout rules

- Keep the existing type family, paper and ink, section colors and straight rules. Keep the AG curves, configured logos, provider identities and payment marks.
- Give the header and workspace the same side inset. Use 15 px below 768 px and 24 px from 768 px. Limit the workspace to 1920 px. Size filters and charts from the room they have in the panel.
- Show a record's name, state and main figures before its actions. Use tabular numerals. Give large readings space. Keep exact values in the relevant detail view. Reserve borders for controls, warnings and section boundaries.
- On API Keys, use cards below 1120 px of page space. From 1120 to 1299 px, show the masked key with its name. From 1300 px, show separate columns. Keep the saved column choices.
- Give each standard provider a 112 px minimum when space permits. Place its symbol above the label. Keep the selection tick out of the label. A full Add Account dialog has seven columns and two rows of standard providers.
- Use a short search prompt only when the full one does not fit. Preserve the full name for assistive technology. Show table advice only on tables that use short headings. Check the longest menu option even when the current choice fits.
- Use a consistent tab and arrow order. Keep native input behavior, IME composition, disabled states and the mixed state of bulk checkboxes. Restore focus after closing an overlay.

## Memory checks

Measure the baseline and each revision in separate local Chromium contexts. Use the same fixture for each pair. Wait for the page and fonts. Collect garbage through the test runner. Compare the median of three runs. Decoded JavaScript is the sum of script body sizes after decompression. JavaScript heap is the live managed heap. These values exclude parts of the renderer, browser process and GPU. Device memory varies.

The performance draft defers spreadsheet exports, chart code and larger dialogs. It limits canvas resolution and stops idle animation work. The interface draft shares sidebar event listeners, stops hidden dashboard timers and removes closed menus and tooltips. The first open of a deferred feature includes its module load.

Batch Images reads up to six job lists at a time and keeps the newest page between reads. The editor loads models when it opens. Closing a draft cancels pending file reads. Closing a result releases its preview URLs. The local thumbnail cache keeps the existing limits of 120 entries, 48 MiB and three days. The payment popup stops status checks when it closes.

Build the baseline and the revision separately. Serve the two production builds on different local ports. In `frontend`, use Node 24 with Playwright Chromium. Replace the two port numbers as needed.

```sh
node tools/measure-ui-memory.mjs 4184 4183 > memory.json
```

The script loads eight pages in English on a 1440 × 1000 desktop and in Chinese on a 390 × 844 phone profile. It saves all 96 samples and the medians. Set `CHROMIUM_PATH` to select a local Chromium executable. On Linux, set `MEASURE_LINUX_RAM=1` to read the active renderer's memory from `smaps_rollup` when permitted. Compare private resident memory, proportional set size (PSS) and resident set size (RSS) separately. RSS includes shared pages. These measurements apply to the fixture and the test machine. They do not predict a fixed saving for every device.
