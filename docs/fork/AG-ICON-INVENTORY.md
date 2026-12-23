# AG icon inventory

Use `Icon` for an AG action. Use its translated label for the button name. The drawing has no text. An icon inside a control must not take focus. Use `IconName` for a dynamic action. Its source is [iconPaths.ts](../../frontend/src/components/icons/iconPaths.ts).

## Common actions

| Task | Glyph | Where to check |
| --- | --- | --- |
| Change visible columns | `columns` | API Keys, Usage Records, Groups, Upstream Accounts, Users, Subscriptions and admin Usage |
| Configure the service or a policy | `cog` | Settings, user defaults, operations, setup |
| Read an overview | `grid` | Dashboard and overview navigation |
| Choose a group | `navGroups`, provider mark and `sort` | Groups, API Keys, User API Keys, Upstream Accounts, selectors |
| Show money, add funds or refund | `banknote` | Balance, credits, quota, referrals, funding, orders, refunds and group pricing. Use the currency of the reading. |
| Use credits during a model limit | `bolt` | Upstream account status when the account can still use credits |
| Show concurrency | `capacity` | Account capacity, users and group limits |
| Reload or set automatic refresh | `refresh`, `clock` | List toolbars, usage windows, monitoring |
| Wait for a request | `loading` | Forms, imports, pending dialogs, payments, sign-in and connection jobs |
| Add, edit or delete a record | `plus`, `edit`, `trash` | Groups, keys, accounts, users, subscriptions and configuration lists |
| Show secondary actions | `more` | Row actions and mobile overflow menus |
| Find, filter or order rows | `search`, `filter`, `sort`, `arrowUp`, `arrowDown` | Search, filters, sortable table headings |
| Select or dismiss | `check`, `x` | Provider, account type, column menu, select and dialog |
| Show or hide a secret | `eye`, `eyeOff` | Sign-in, registration, password reset, key lookup, proxy and payment forms |
| Copy a value or duplicate an item | `clipboard`, `copy` | API Keys, endpoints, setup examples and row actions |
| Show proxy copy formats | `copy`, `chevronDown` | Proxy endpoint and format menu |
| Pair a request with a target | `arrowRight`, `trash` | Account creation, edit and bulk model mapping. The arrow points down on stacked rows. |
| Import, export or synchronize | `upload`, `download`, `sync` | Accounts, API Keys and reports |
| Use a key, configure a client or change access | `terminal`, `cube`, `ban`, `checkCircle` | API Keys and key action menus |
| Open, close or expand a menu | `menu`, `x`, `chevronDown` | Header, navigation, tabs and disclosures |
| Change theme or language | `sun`, `moon`, `globe` | Navigation, sign-in, language selector |
| Start or end a session | `login`, `logout` | Authentication and account menu |

## Complete drawing register

The 110 drawings use a 20-unit optical frame and a 1.5-unit stroke. Test the frame at 15, 19 and 24 pixels. Check each theme. At 12 pixels the table sort arrows share a single focus target with the heading. The default row action is 31 pixels with a 19-pixel glyph.

| Family | Registry keys |
| --- | --- |
| Commands | `play`, `pause`, `refresh`, `loading`, `edit`, `trash`, `plus`, `minus`, `search`, `more`, `download`, `upload`, `filter`, `sort`, `columns`, `capacity` |
| States and links | `clock`, `link`, `sync`, `checkCircle`, `xCircle`, `exclamationCircle`, `exclamationTriangle`, `infoCircle`, `questionCircle`, `mcp` |
| Navigation | `navModelStatus`, `navTenants`, `navOps`, `navGroups`, `navUsage`, `railway`, `auditLog` |
| Direction | `chevronDown`, `chevronRight`, `chevronLeft`, `chevronUp`, `arrowRight`, `arrowLeft`, `arrowUp`, `arrowDown`, `arrowsUpDown`, `externalLink`, `doubleLeft`, `doubleRight`, `expand` |
| Controls | `check`, `x`, `eye`, `eyeOff`, `cog`, `grid`, `chat`, `lightbulb`, `menu`, `grip`, `calendar`, `home`, `terminal` |
| Accounts and records | `gift`, `creditCard`, `mail`, `globe`, `user`, `userCircle`, `userPlus`, `users`, `waveform`, `document`, `clipboard`, `copy`, `inbox`, `folder`, `book`, `ticket` |
| Access | `key`, `lock`, `lockOpen`, `shield`, `shieldX`, `login`, `logout` |
| Data and service | `chartBar`, `presentation`, `trendingUp`, `trendingDown`, `database`, `cube`, `signal`, `cloud`, `server`, `cpu`, `calculator`, `bell` |
| Appearance and feature marks | `sun`, `moon`, `trophy`, `bolt`, `sparkles`, `banknote`, `ban`, `swap`, `beaker`, `fire`, `badge`, `brain`, `camera`, `photo`, `lighthouse`, `priceTag` |

Use `LoadingSpinner` for a pending state without a visible description. Use `Icon name="loading"` with `aria-hidden="true"` next to a status message. Honor reduced motion. Use `refresh` for an action that fetches the data again.

## Other marks

- `SignalIcon.vue` shows a tick for go, a diamond for caution and a slashed octagon for stop. `payment.svg` identifies a payment with no brand. The refresh mask uses the registry geometry for controls with a legacy label.
- Keep the main AG curves in `agMark.ts`, the public logo, the app icon and the two glitch exports.
- Keep model and provider identities in `PlatformIcon`, `ModelIcon`, `ProviderIcon` and `GrokFreeIcon`. Keep the Google and GitHub sign-in marks. Use one GitHub drawing for sign-in and the release link.
- Preserve the named payment assets for Alipay, Airwallex, EasyPay, Stripe and WeChat Pay. Keep operator logos and custom navigation assets.

Run the icon registry and legacy markup tests after a change. Run `e2e/portal-iconography.spec.ts` for optical sizes and `e2e/row-actions-standard.spec.ts` for action names, dimensions and keyboard use.
