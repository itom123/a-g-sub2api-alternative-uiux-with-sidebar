#!/usr/bin/env bash
# Fork guard: fails when fork customizations (docs/fork/CUSTOMIZATIONS.md) were dropped or overridden,
# typically by an upstream sync. Usage: tools/fork-guard.sh [--static-only]
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

failures=()
fail() { failures+=("$1"); echo "FAIL: $1"; }
ok() { echo "ok:   $1"; }

# require_text FILE PATTERN DESCRIPTION: fixed-string match
require_text() {
	if [[ ! -f "$1" ]]; then
		fail "$3 (missing file $1)"
	elif grep -qF -- "$2" "$1"; then
		ok "$3"
	else
		fail "$3 ($1 lacks '$2')"
	fi
}

# Migration checksum as the runner records it: sha256 of the trimmed file content.
PYTHON=""
for candidate in python3 python; do
	if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c "" >/dev/null 2>&1; then
		PYTHON="$candidate"
		break
	fi
done
migration_checksum() {
	"$PYTHON" - "$1" <<'PY'
import hashlib, sys
data = open(sys.argv[1], "rb").read().decode("utf-8").strip()
print(hashlib.sha256(data.encode("utf-8")).hexdigest())
PY
}

echo "== Static invariants"

# 48. Every price comes from the live feed.
require_text backend/internal/service/pricing_official_test.go 'TestPriceFeedIsNeverOverridden' 'the price feed is never overridden by a table in the code'
require_text backend/internal/service/billing_service.go 's.deepseekStandardRates(model)' 'DeepSeek prices follow the feed'
require_text backend/internal/service/billing_service.go 'isChinaPublicHoliday(beijing)' 'DeepSeek has no peak price on Chinese public holidays'
require_text backend/internal/service/openai_gateway_usage.go 'accountBillsAtOfficialPrice(account)' 'Kimi and DeepSeek bill at exactly x1.0 (OpenAI-compatible path)'
require_text backend/internal/service/gateway_usage_billing.go 'accountBillsAtOfficialPrice(account)' 'Kimi and DeepSeek bill at exactly x1.0 (gateway path)'
require_text .github/workflows/price-check.yml 'tools/price-check/check.py' 'the feed is compared with the provider pages every day'

# 57. The weekly model check.
require_text backend/internal/server/routes/admin.go 'admin.Use(h.ModelCheck.HideFromCustomers)' 'customers get "not found" from the administrators addresses of the weekly check'
require_text backend/internal/server/routes/user.go 'h.ModelCheck.RegisterUser(authenticated.Group("/model-check"))' 'the weekly check is behind the sign-in'
require_text backend/internal/modelcheck/read_test.go 'TestPublicFields' 'customers get only the listed fields of the weekly check'
require_text backend/internal/repository/channel_monitor_v2_aggregation.go 'model_check_config' 'the public model status leaves out our own test requests'
require_text backend/third_party/dubias/LICENSE 'MIT License' 'the vendored fingerprint code keeps its licence'
require_text .github/workflows/backend-ci.yml 'MODEL_CHECK_TEST_DATABASE_URL' 'the weekly check is tested as a whole on PostgreSQL'

# 27. Bounded upload measurement sink; separate from inference and opt-in only.
require_text tools/upload-sink/sink.go 'StateCapacity' 'upload sink retains bounded admission state'
require_text tools/upload-sink/sink.go 'idleEnd' 'upload sink retains progress-based idle deadlines'
require_text tools/upload-sink/token.go 'transport-probe/v1' 'upload sink tokens retain domain separation'
require_text tools/upload-sink/sink_test.go 'TestPayloadNotReturnedLoggedOrStored' 'upload sink retains its payload privacy regression'
require_text tools/upload-sink/sink_test.go 'TestAdmissionCapsAndReservedPools' 'upload sink retains separate browser/probe admission caps'
require_text .github/workflows/upload-sink.yml 'go test -race' 'upload sink race tests remain in CI'
require_text deploy/upload-sink/upload-sink.service.example 'MemoryMax=64M' 'upload sink retains its example resource cap'

declare -A MIGRATIONS=(
	["262_group_subscription_sharing.sql"]="efd61ba212d548803dfbffd0d7b5b64afc438e02ef3857da4bbe1e862db03617"
	["263_balance_overflow_user_and_any_source.sql"]="f39edab9326cad0f92b9f96e615fe236f6e5d4caaa04cd07ca138402a206bbd5"
	# The retired Usage Town's migrations are applied in production: they stay, byte for byte.
	["903_fork_usage_town.sql"]="e801e7762c5084832df8092bd7a837622385d1f42f9203ee00ddf87d1004d54b"
	["904_fork_town_transfers.sql"]="e7ad0325b3241378cad5b8cf6c28d6e128b055711f184bbc4cf161b7d03691b6"
	["905_fork_town_world.sql"]="251ccb9480ae184225378899087076af7d1e20e98543d2b5059e81552ce60ee0"
	["906_fork_town_commands.sql"]="4de3e49f7eb9770dd883190f1b943e3406454e0f947690b240573d3aabf8c238"
	["907_fork_town_ideology.sql"]="58f07b6ab52c9b93229f04ff7311a50eeff82a201eee4e120ba4ca3780af08fa"
)
for name in "${!MIGRATIONS[@]}"; do
	path="backend/migrations/$name"
	if [[ ! -f "$path" ]]; then
		fail "migration $name present"
		continue
	fi
	actual="$(migration_checksum "$path")"
	if [[ "$actual" == "${MIGRATIONS[$name]}" ]]; then
		ok "migration $name unchanged"
	else
		fail "migration $name checksum changed (applied in production; never edit it)"
	fi
done

repo=backend/internal/repository/api_key_repo.go
require_text "$repo" "user.FieldBalanceOverflowAdminAllowed" "auth projection selects users.balance_overflow_admin_allowed"
require_text "$repo" "user.FieldBalanceOverflowEnabled" "auth projection selects users.balance_overflow_enabled"
require_text "$repo" "group.FieldSubscriptionSourceGroupIds" "auth projection selects groups.subscription_source_group_ids"
require_text "$repo" "group.FieldSubscriptionSourceAny" "auth projection selects groups.subscription_source_any"

for mw in api_key_auth.go api_key_auth_google.go; do
	require_text "backend/internal/server/middleware/$mw" "ResolveBillingSubscription(" "$mw resolves the billing subscription"
done

cache=backend/internal/service/api_key_auth_cache_impl.go
for field in BalanceOverflowAdminAllowed BalanceOverflowEnabled SubscriptionSourceAny SubscriptionSourceGroupIDs; do
	count="$(grep -c "$field:" "$cache" 2>/dev/null || true)"
	if [[ "${count:-0}" -ge 2 ]]; then
		ok "auth snapshot carries $field both ways"
	else
		fail "auth snapshot carries $field both ways ($cache has $count mapping(s))"
	fi
done

for f in billing_cache_service.go billing_inflight_reservation.go gateway_usage_billing.go openai_gateway_usage.go; do
	require_text "backend/internal/service/$f" "SubscriptionBillingGroup(" "$f decides billing mode with SubscriptionBillingGroup"
done
require_text backend/internal/handler/gateway_inflight_reservation.go "SubscriptionBillingGroup(" "handler reservation decides billing mode with SubscriptionBillingGroup"
require_text backend/internal/service/subscription_service.go "subListCacheKey(" "subscription cache invalidation drops the per-user list"
require_text backend/internal/repository/user_repo.go "SetBalanceOverflowEnabled(true)" "new users start with balance overflow on"

require_text frontend/src/views/user/SubscriptionsView.vue "SubscriptionBalanceOverflowCard" "user subscriptions page shows the overflow switch"
require_text frontend/src/views/admin/GroupsView.vue "subscription_source_any" "admin group form has the any-subscription switch"
require_text frontend/src/views/admin/GroupsView.vue "subscription_source_group_ids" "admin group form has the subscription source picker"
require_text frontend/src/components/admin/user/UserEditModal.vue "balance_overflow_admin_allowed" "admin user form has the overflow permission"

# 13. Verified client imports and personalized account service notices.
require_text frontend/src/views/user/KeysView.vue "CcSwitchImportModal" "key imports retain explicit route and model selection"
require_text frontend/src/components/keys/CcSwitchImportModal.vue "fetchCcSwitchModels" "client imports recheck the key model catalog"
require_text frontend/src/utils/ccswitchImport.ts "'claude-desktop'" "Desktop remains distinct from Claude Code"
require_text frontend/src/utils/ccswitchImport.ts "configuredCcSwitchRoutes" "credential exports use configured HTTPS routes"
require_text frontend/src/components/user/dashboard/UserDashboardStats.vue "UserDashboardBalanceWarning" "dashboard retains personalized service notices"
require_text frontend/src/views/user/SubscriptionsView.vue "UserDashboardBalanceWarning" "subscriptions retain personalized service notices"
require_text frontend/src/components/user/dashboard/__tests__/UserDashboardBalanceWarning.spec.ts "draws nothing for a wallet charge" "a single wallet charge stays out of the account notices"
require_text frontend/src/components/user/profile/TotpSetupModal.vue "profile.totp.openApp" "a phone can hand the 2FA account to its authenticator app"

# 11. One-time removal of existing subscription daily spending caps.
daily_migration=backend/migrations/900_fork_remove_subscription_daily_limits.sql
require_text "$daily_migration" "SET daily_limit_usd = NULL" "subscription pool daily caps are cleared"
require_text "$daily_migration" "SET rate_limit_1d = 0" "subscription member key daily caps are cleared"
require_text "$daily_migration" "INSERT INTO auth_cache_invalidation_outbox" "quota changes invalidate auth snapshots"
require_text backend/internal/repository/subscription_daily_limits_migration_integration_test.go \
	"func TestMigration900RemovesOnlySubscriptionDailyLimits(" "daily-cap migration keeps its PostgreSQL regression test"
require_text backend/internal/service/subscription_billing.go "usesImplicitPlatformSubscription(" "plain platform keys cannot bypass their subscription"
require_text frontend/src/utils/subscriptionDisplay.ts "window.period === 'weekly'" "customer subscription display keeps only weekly quota"
require_text frontend/src/utils/subscriptionDisplay.ts "return { daily: false, weekly: true, monthly: false }" "subscription reset only selects the weekly window"
require_text frontend/src/views/admin/SubscriptionsView.vue "weeklySubscriptionQuotaReset()" "single subscription resets use the weekly-only payload"
require_text frontend/src/components/admin/subscription/BulkSubscriptionActionDialog.vue "weeklySubscriptionQuotaReset()" "bulk subscription resets use the weekly-only payload"

# AG ink-and-zones interface (docs/fork/AG-IDENTITY-NAVIGATION.md, DESIGN.md)
require_text frontend/src/main.ts "./styles/ag-system.css" "the AG zone, signal and spacing stylesheet loads after goblin.css"
require_text frontend/src/components/layout/AppShell.vue ':data-zone="bare ? undefined : zone"' "the layout publishes the page zone"
require_text frontend/src/components/layout/AppSidebar.vue "@/navigation/zones" "the sidebar groups pages through the zone registry"
require_text frontend/src/components/layout/AppHeader.vue 'data-testid="header-breadcrumb"' "the header shows the zone breadcrumb"
require_text frontend/src/utils/chartTheme.ts "agSeriesColors(" "charts take the AG series inks"
require_text frontend/src/main.ts "observeIconOnlyButtons()" "icon-only buttons are marked so they draw as squares"
require_text frontend/src/styles/ag-tokens.css "--ag-size-md: 40px" "controls are 40px (Carbon size-md)"
require_text frontend/src/main.ts "@fontsource-variable/noto-sans-sc" "Chinese text uses the self-hosted Noto Sans SC"
require_text frontend/src/components/common/Toggle.vue "ag-switch-track" "switches use the golden track and knob"
require_text frontend/src/components/user/dashboard/UserDashboardStats.vue 'data-testid="account-controls"' "the account page keeps one control row"
require_text frontend/src/styles/ag-system.css "grid-auto-columns: minmax(0, 1fr)" "segments in a choice group share one width"
require_text frontend/e2e/audit.ts "doubledRules" "every audited route fails on doubled borders"
require_text frontend/src/styles/goblin.css "--ag-paper: #ffffff" "paper stays white; the Showa palette supplies accents only"
require_text frontend/src/components/common/EmptyState.vue "ag-nodata" "empty boxes keep their height and show the shape of their data"
require_text frontend/src/styles/ag-system.css "--ag-zone-observe: #6a4c93" "zone inks are the Showa palette accents"
require_text frontend/src/utils/chartTheme.ts "ag-time-link" "charts on one time axis share gutters and a hover line"
require_text frontend/src/views/admin/DashboardView.vue 'data-ag-time-group="admin-trends"' "the admin time charts read vertically"
require_text frontend/src/views/admin/ops/OpsDashboard.vue 'data-ag-time-group="ops-trends"' "the ops time charts read vertically"
require_text frontend/src/views/admin/ops/components/OpsDashboardHeader.vue 'data-testid="ops-health-meter"' "the ops health score is a 0-100 bar read across"
require_text frontend/src/styles/ag-system.css "--ag-good: #21978a" "the healthy end of the ops meters is the Showa palette teal"
require_text frontend/src/styles/ag-system.css "--ag-warn: #c97704" "warnings are the Showa palette orange, deepened on white"
require_text frontend/src/utils/chartTheme.ts "title: { ...cartesian.title, display: false }" "charts draw no axis titles"
require_text frontend/e2e/audit.ts "glyphContrast(page)" "every audited route fails on a glyph that vanishes into what is behind it"
require_text frontend/e2e/highlight-contrast.spec.ts "hoverEveryControl" "hovered and opened controls keep their arrows, icons and text"
require_text frontend/src/styles/ag-system.css "ag-meter-tick[data-over='fill']" "a meter tick over the fill takes the paper colour"
if grep -qF 'ag-refresh-word' frontend/src/components/common/RefreshButton.vue; then fail "the refresh button is the icon alone, no word beside it (owner, 6 December)"; else ok "the refresh button is the icon alone, no word beside it"; fi
require_text frontend/src/utils/iconOnlyButtons.ts "markRefreshButtons(root)" "upstream refresh buttons are drawn as the icon alone"
if grep -qF 'ag-refresh-fuse' frontend/src/components/common/RefreshButton.vue frontend/src/styles/ag-system.css; then fail "nothing is drawn under the refresh word (owner, 6 December: the countdown line ended as a black dot)"; else ok "nothing is drawn under the refresh word"; fi
require_text frontend/src/components/icons/iconPaths.ts "refresh: 'M18.5 12A6.5 6.5 0 1 1 16.6 7.4" "the refresh icon is one open circle with an arrowhead, site-wide (owner, 6 December)"
require_text frontend/src/components/charts/GroupDistributionChart.vue "data-testid=\"group-share-bars\"" "group distribution on the usage pages: framed share bars over a full-width table, never a scroll box"
require_text frontend/src/styles/ag-system.css "--ag-series-2-line: #c97704" "orange pattern lines take the darker step on white (3:1 as a line)"
require_text frontend/src/components/layout/TablePageLayout.vue "useToolbarFit(" "every list page's toolbar fits itself onto one line before it ever wraps"
require_text frontend/e2e/toolbar-fit.spec.ts "every band runs from wall to wall at every width" "the browser checks hold list controls to bands of equal rooms, two at most on a laptop"
require_text frontend/src/components/layout/RecordToolbar.vue "ag-tool-room ag-record-tools" "the tools of a list are one room of its first band"
require_text frontend/src/components/layout/RecordToolbar.vue '<slot name="tools"' "the shared action row renders its tools"
require_text frontend/src/styles/ag-system.css "[data-ag-fit='fill'] .ag-table-actions:not(#ag) { order: -1;" "the action row precedes filters in narrow toolbars"
require_text frontend/e2e/toolbar-fit.spec.ts "proxy tools remain clear of filters after widening" "proxy tools do not cover filters after a resize"
for view in admin/Accounts admin/Announcements admin/Groups admin/PromoCodes admin/Proxies admin/Redeem admin/Subscriptions user/Keys; do
	file="frontend/src/views/${view}View.vue"
	require_text "$file" '<RecordToolbar' "$view uses the shared record toolbar"
	require_text "$file" '<template #tools>' "$view fills the shared action row"
	require_text "$file" '<template #fields>' "$view keeps filters separate from the actions"
done
require_text frontend/src/components/common/SubscriptionQuotaProgress.vue "var(--ag-series-1" "the weekly quota bar is the design meter: reading colour, orange from 80%, coral when spent"
require_text frontend/src/components/admin/subscription/SubscriptionUsageCell.vue "hide-label" "the admin usage cell reads amount and share, then the bar, then the reset, from the column edge"
require_text frontend/src/views/admin/SubscriptionsView.vue "<UserIdentityCell" "a subscriber is drawn like a user everywhere: tile, address on one line, presence"
require_text frontend/src/components/layout/AppSidebar.vue "extensionAccessCache" "a page change never flashes the sidebar's extension entries (申请使用 …) or hides 用量小镇"
require_text frontend/src/components/common/NavigationProgress.vue "navigation-progress-run" "route changes show a thin top line, never a full-screen paper sheet"
if grep -qE 'position: fixed' frontend/src/components/common/PageLoading.vue; then fail "a page loading its data never covers the screen with paper (owner, 6 December)"; else ok "a page loading its data shows its spinner in the content area"; fi
require_text frontend/index.html "ag-boot-shell" "a reload keeps the theme and the app's frame before the app loads"
require_text frontend/vite.config.ts "bootScript()," "the boot script is a file of the build, which the live security rule allows"
if grep -qE "<script( nonce|>)" frontend/index.html; then fail "the page carries no inline script: the live web server's security rule refuses it"; else ok "the page carries no inline script"; fi
require_text frontend/src/components/user/dashboard/UserDashboardStats.vue "data-testid=\"platform-share\"" "each platform row shows its share of spend beside its name"
require_text frontend/src/components/account/UsageProgressBar.vue ':data-tone="tone"' "upstream account usage windows fill teal, orange or coral by their thresholds, so the ones needing action stand out"
require_text frontend/src/styles/ag-system.css ".ag-usage-meter[data-tone='crit'] > span" "usage meters take the signal colours, never plain ink"
require_text frontend/src/views/admin/GroupsView.vue "testid: 'group-composite-routes'" "composite groups keep their 路由 action"
require_text frontend/src/views/admin/GroupsView.vue "<RowActions" "group actions are the shared row actions: two, then More"
require_text frontend/src/views/admin/GroupsView.vue 'data-testid="group-subscription-details"' "a subscription group's weekly allowance shows in its chip's hover, not inline"
require_text frontend/src/views/admin/GroupsView.vue 'data-testid="group-platform"' "group platform and billing are bare icons named by their tooltip"
require_text frontend/src/views/admin/GroupsView.vue ':data-tone="accountTone(row)"' "group accounts read available/total in the state's colour"
require_text frontend/src/views/admin/GroupsView.vue ":name=\"value ? 'lock' : 'lockOpen'\"" "group visibility is a padlock, locked for 专属 and open for 公开"
require_text frontend/src/views/admin/GroupsView.vue '<SignalIcon :aspect=' "group status is a pure status form, not a badge"
require_text frontend/src/components/common/SignalIcon.vue 'd="M3 6L6 3H12L15 6V12L12 15H6L3 12Z"' "a stopped status has an octagonal outline"
require_text frontend/src/components/common/SignalIcon.vue 'd="M5 13L13 5"' "a stopped status is struck through inside its outline, so it reads without colour and never pokes past its corners"
require_text frontend/src/styles/ag-system.css "min-width: max-content;" "a switch keeps its own width and never draws over the text beside it"
require_text frontend/src/styles/ag-system.css "(:has() cannot nest, so the row is" "setting rows put title and switch on one line and the hint underneath"
require_text frontend/src/navigation/zones.ts "{ prefix: '/dashboard', section: 'usage', exact: true }" "用量与余额 sits in the purple 用量 section"
require_text frontend/src/components/user/dashboard/core/runwayModel.ts "export function runwayModel(" "the balance runway is measured against the user's own wallet and pace"
require_text frontend/src/components/user/dashboard/core/UserDashboardRunway.vue '<SpendPulse data-testid="runway-pulse"' "the wallet breathes with how fast it is being spent"

# 18. The glitching AG mark, the terminal sign-in and terminal notifications (docs/fork/CUSTOMIZATIONS.md, section 18).
if [[ -f frontend/src/components/brand/AgGlitchMark.vue ]]; then ok "present: frontend/src/components/brand/AgGlitchMark.vue"; else fail "fork-owned file present: frontend/src/components/brand/AgGlitchMark.vue"; fi
require_text frontend/src/components/layout/AppSidebar.vue '<AgGlitchMark :size="36"' "the sidebar shows the glitching AG mark"
require_text frontend/src/components/layout/AppSidebar.vue '<GlitchText :text="siteName" />' "the sidebar wordmark glitches with the mark"
require_text frontend/src/components/layout/AuthLayout.vue 'class="ag-auth-terminal"' "auth pages are the terminal and paper layout"
require_text frontend/src/components/common/Toast.vue "const TAGS: Record<string, string> = { success: '[ok]', error: '[x]', warning: '[!]', info: '[i]' }" "notifications are terminal strips with ASCII tags"
for gif in frontend/public/ag-glitch.gif frontend/public/ag-glitch-dark.gif; do if [[ -f "$gif" ]]; then ok "present: $gif"; else fail "the animated AG mark GIF is present ($gif)"; fi; done
require_text frontend/src/components/brand/agMark.ts "AG STUDIO - LOGO / LOGO - 图形" "the mark is the owner's AG STUDIO master, glyphs only"
if grep -q 'ag-auth-word' frontend/src/components/layout/AuthLayout.vue; then fail "the sign-in shows the AG mark without a repeated AG_> wordmark"; else ok "the sign-in shows the AG mark without a repeated AG_> wordmark"; fi
require_text frontend/src/components/admin/payment/OrderStatsCards.vue "<DashboardStatGrid>" "payment overview cards are the admin dashboard stat card: icon with label, figure, caption on one start line"
require_text frontend/src/composables/useHeaderPanel.ts "export function useHeaderPanel(" "header panels hang from the header's bottom rule"
# 25. Peer row actions to the Groups standard; ClawHub tenant layout (docs/fork/CUSTOMIZATIONS.md, section 25).
require_text frontend/src/styles/ag-system.css ":root body :is(.ag-group-action, .ag-row-action):not(#ag)" "peer row actions share the admin Groups icon standard"
require_text frontend/src/views/admin/SubscriptionsView.vue "<RowActions" "subscription actions are an icon rail, not captions"
require_text frontend/src/views/user/KeysView.vue "<RowActions" "key table actions are an icon rail, not captions"
require_text frontend/src/views/admin/OpenClawFleetView.vue "data-testid=\"fleet-model-editor\"" "tenant models open in one editor with a single default selector"
# 24. Admin Usage: models, users and speed (docs/fork/CUSTOMIZATIONS.md, section 24).
require_text backend/internal/server/routes/admin.go "usage.GET(\"/performance\", h.Admin.Usage.Performance)" "the admin usage speed snapshot is routed"
require_text backend/internal/repository/usage_log_repo_performance.go "THEN output_tokens * 1000.0 / duration_ms" "speed keeps the end-to-end output-rate definition"
require_text frontend/src/views/admin/UsageView.vue "<UsageStudy" "admin Usage shows models, users and speed"
# 23. No stacked view bars; phone filters, key menus, group sheet (docs/fork/CUSTOMIZATIONS.md, section 23).
require_text frontend/src/utils/segmentedFit.ts "SEGMENT_SCROLL_ATTRIBUTE" "segmented controls never stack one segment per row"
require_text frontend/src/components/keys/KeyCardActions.vue "key-manage-menu" "key phone cards group their actions"
require_text frontend/src/components/common/PhoneFilterDisclosure.vue "phone-filters-toggle" "phone filters fold behind one button"
# 22. Phone cards for accounts and keys; usage summary; endpoint list (docs/fork/CUSTOMIZATIONS.md, section 22).
require_text frontend/src/components/common/DataTable.vue "data-card-roles" "tables with phone-card roles compose their cards"
require_text frontend/src/views/admin/AccountsView.vue "mobileRole: 'title'" "account phone cards use composed roles"
require_text frontend/src/views/user/KeysView.vue "data-testid=\"key-group-button\"" "a key's group is the control that changes it"
require_text frontend/src/components/keys/EndpointPopover.vue "ep-room" "endpoints read as rooms of one shape"
require_text frontend/src/components/admin/usage/UsageStatsCards.vue "ag-figures" "usage figures stand in equal rooms, one name and one figure each"
# 21. Phone charts, presence markers and quick actions (docs/fork/CUSTOMIZATIONS.md, section 21).
require_text frontend/src/utils/chartTheme.ts "applyCompactAxes(chart" "narrow charts draw compact axes"
require_text frontend/src/utils/chartTheme.ts "remeasureCharts(" "charts lay out again once the self-hosted face loads"
require_text frontend/src/components/admin/dashboard/AdminUserTrendPanel.vue "ag-live-marker-rank" "a live marker names its user by rank"
# 20. One monospace face everywhere (docs/fork/CUSTOMIZATIONS.md, section 20).
require_text frontend/src/styles/goblin.css "--ag-font: 'JetBrains Mono'," "the interface face is JetBrains Mono everywhere"
for font in frontend/public/fonts/jetbrains-mono-latin.woff2 frontend/public/fonts/jetbrains-mono-latin-ext.woff2 frontend/public/fonts/JetBrainsMono-LICENSE.txt; do if [[ -f "$font" ]]; then ok "present: $font"; else fail "the self-hosted monospace face is present ($font)"; fi; done
require_text frontend/src/utils/iconOnlyButtons.ts "fitSegmentedControls(root)" "segmented controls lay out on columns of their widest label"
if awk '/:root body :is\(.ag-segmented, .tabs\) > :is\(button, a\):not\(#ag\) \{/,/^\}/' frontend/src/styles/ag-system.css | grep -q "white-space: nowrap"; then ok "a segmented label never wraps"; else fail "a segmented label never wraps (owner, 6 December: THIS MONTH on two lines)"; fi
require_text frontend/src/styles/ag-composition.css ".ag-star" "the main figure of a page has the one frame inside the frame"
# 19. The home page IP check and the non-public registration notice (docs/fork/CUSTOMIZATIONS.md, section 19).
require_text backend/internal/server/router.go "routes.RegisterIPCheckRoutes(v1, redisClient, panelRateLimiter)" "the IP check endpoint is registered"
require_text backend/internal/ipcheck/check.go "StateUnverified = \"unverified\"" "an IP check that could not be asked is unverified, never clean"
require_text frontend/src/components/goblin/GoblinLanding.vue "<IpCheckTerminal" "the landing page offers the IP check"
require_text frontend/src/views/HomeView.vue "<GoblinLanding v-else />" "the public home is one page, the IP check, whatever the compact-home setting says"
if grep -qE "ArcadeGame|CurrencyMenu|docUrl|doc_url" frontend/src/components/goblin/GoblinLanding.vue frontend/src/views/HomeView.vue; then fail "the public home shows nothing about the business but the model plaza and the slogans (owner, 6 and 26 December)"; else ok "the public home shows nothing about the business but the model plaza and the slogans"; fi
require_text frontend/src/components/goblin/GoblinLanding.vue 'data-testid="landing-plaza"' "the public home leads to the model plaza while the plaza is open to the visitor (owner, 26 December)"
require_text frontend/src/components/home/IpCheckTerminal.vue "<EarthJourney />" "the slogans turn with the earth of the public home (owner, 26 December)"
require_text backend/internal/server/middleware/logger.go 'if path == "/api/v1/ip-check" || path == "/api/v1/ip-check/route" {' "the IP check and its route leave no access-log line"
require_text frontend/src/api/ipCheck.ts "credentials: 'omit'" "the IP check is never tied to an account"
require_text backend/internal/ipcheck/route.go 'url.Values{"resource": {block.String()}}' "the route asks about the announced block, never about the visitor's address"
require_text frontend/src/components/home/IpCheckTerminal.vue '<NetworkGlobe class="ag-ipcheck-earth" :plan="plan" />' "the answer draws the route on the earth (owner, 24 December)"
if grep -qE "cacheTTL|cache map" backend/internal/ipcheck/check.go backend/internal/ipcheck/route.go; then fail "the IP check keeps no results"; else ok "the IP check keeps no results"; fi
require_text frontend/src/views/auth/RegisterView.vue 'data-testid="register-private-notice"' "registration states that AG_> is not open to the public"
require_text frontend/src/views/auth/RegisterView.vue "if (!requirePrivateAck()) return" "no sign-up starts before the non-public confirmation"
require_text frontend/src/views/auth/RegisterView.vue "injected?.invitation_code_enabled !== false" "the open-window notice shows only while no invitation code is needed (owner, 26 December)"
for logo in frontend/public/logo.svg assets/logo.svg; do if grep -qF "M58 356L96 164H224" "$logo"; then fail "$logo is the owner's AG STUDIO mark, not the old blocky AG"; else ok "$logo is the owner's AG STUDIO mark, not the old blocky AG"; fi; done
require_text frontend/src/components/common/CurrencyMenu.vue "useHeaderPanel(container)" "the exchange rate is a hover panel hanging from the header"
require_text frontend/src/components/common/SubscriptionProgressMini.vue 'class="ag-meter" data-size="sm"' "the plan panel draws each window on the design system's meter"
require_text frontend/src/components/common/LocaleSwitcher.vue 'data-testid="locale-toggle"' "the language switches with one press, no dropdown"
if grep -qF 'transition-[margin]' frontend/src/components/layout/AppShell.vue; then fail "the sidebar snaps open and shut, no animated main-column margin"; else ok "the sidebar snaps open and shut, no animated main-column margin"; fi

# 15. Live figures and presence (docs/fork/CUSTOMIZATIONS.md, section 15).
if [[ -f frontend/src/components/common/GlitchValue.vue ]]; then ok "present: frontend/src/components/common/GlitchValue.vue"; else fail "fork-owned file present: frontend/src/components/common/GlitchValue.vue"; fi
if [[ -e frontend/src/components/common/FlipText.vue ]]; then fail "figures glitch instead of flipping (owner, 6 December: the split-flap moved text up and down)"; else ok "figures glitch instead of flipping"; fi
require_text frontend/src/views/admin/DashboardView.vue '<GlitchValue :value="item.value" />' "a dashboard figure changes in place with the AG glitch"
require_text frontend/src/styles/ag-system.css "filter: var(--ag-halo);" "header controls hover with a halo along their edges, never a box"
require_text frontend/src/views/admin/DashboardView.vue 'data-testid="dashboard-auto-refresh"' "the dashboard keeps itself current in the background behind a quiet clock"
require_text frontend/src/views/user/DashboardView.vue "const firstLoad = !snapshot.value" "a customer dashboard refresh keeps every section on screen"
require_text frontend/src/composables/useLiveChartMotion.ts "export function useLiveChartMotion(" "charts move to new data instead of redrawing"
require_text frontend/src/components/admin/dashboard/AdminUserTrendPanel.vue 'data-testid="dashboard-user-live-marker"' "users calling now breathe at the end of their lines"
require_text frontend/src/components/admin/user/UserIdentityCell.vue 'data-testid="user-live"' "the users list marks who is using AG_> now"
require_text backend/internal/server/routes/admin.go 'dashboard.GET("/active-users", h.Admin.Dashboard.GetActiveUsers)' "the controller lists users with a call in the last five minutes"
require_text frontend/src/views/user/DashboardView.vue "<RefreshButton" "the account page refreshes through the shared button"
require_text frontend/src/views/admin/ops/components/OpsDashboardHeader.vue "<RefreshStamp" "the ops toolbar refreshes through the shared button"
require_text frontend/src/views/admin/DashboardView.vue "<RefreshButton" "the admin chart toolbar refreshes through the shared button"
require_text frontend/src/styles/ag-composition.css "grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr)" "the header is a title card: the name on the axis of the page, and a sum is never cut"
require_text frontend/src/views/admin/ops/components/OpsDashboardHeader.vue 'data-testid="ops-health-legend"' "the health bar colours only its reading and names its ranges in ink"
require_text frontend/src/views/admin/ops/components/OpsDashboardHeader.vue 'data-testid="ops-health-breakdown"' "the health score is broken down under its bar"
require_text frontend/src/views/admin/ops/components/OpsDashboardHeader.vue "breakdownOpen = ref(true)" "the breakdown is open at rest: no blank space under the health bar (owner, 5 December)"
require_text frontend/src/components/user/dashboard/UserDashboardStats.vue "<UserDashboardRunway" "the balance card says how long the balance lasts"
require_text frontend/src/views/user/DashboardView.vue "<UserDashboardSpendExplorer" "the account page shows where the money goes, by key, model or group"
require_text frontend/src/components/keys/CcSwitchImportModal.vue 'class="ag-import-foot"' "an import failure stays in the dialog footer, above the button it disables"
require_text frontend/src/components/keys/CcSwitchImportModal.vue "previewRole" "the import preview lists the Claude roles it hands over"
if grep -qF '<VersionBadge' frontend/src/components/layout/AppSidebar.vue; then fail "the sidebar header carries no version badge or 'i' icon under the AG logo (owner, 6 December)"; else ok "the sidebar header carries no version badge or 'i' icon under the AG logo"; fi
# Floating menus (narrow-view audit, 6 December): toolbar menus, selects and the date picker stay inside the visible
# screen, capped to the room they open into, on every width and height.
require_text frontend/src/composables/useFloatingPanel.ts "readViewportBounds(" "floating panels are placed inside the visual viewport, safe areas included"
require_text frontend/src/components/common/Select.vue "useFloatingPanel(" "selects open inside the screen and scroll within it on short screens"
require_text frontend/src/components/common/DateRangePicker.vue "useFloatingPanel(" "the date picker opens inside the screen from the tablet up"
for view in frontend/src/views/admin/UsersView.vue frontend/src/views/admin/GroupsView.vue frontend/src/views/admin/SubscriptionsView.vue frontend/src/components/admin/usage/UsageColumnMenu.vue frontend/src/views/admin/AccountsView.vue frontend/src/views/user/KeysView.vue; do
	require_text "$view" "<FloatingMenu" "$(basename "$view" .vue): its toolbar menu is a FloatingMenu, never an absolute panel the screen edge can cut"
done
clipped_menus=$(grep -rlE 'absolute right-0[^"]*[[:space:]]mt-[0-9][^"]*[[:space:]]w-48([[:space:]]|")' frontend/src/views frontend/src/components/common 2>/dev/null | tr '\n' ' ')
if [[ -n "$clipped_menus" ]]; then fail "no toolbar menu is an absolute right-0 w-48 panel again (they opened past the left edge on phones): $clipped_menus"; else ok "no toolbar menu is an absolute right-0 w-48 panel"; fi
require_text frontend/e2e/floating-menus.spec.ts "expectOverlayInView" "the browser checks measure every open menu, list and picker against the screen"
require_text frontend/src/components/admin/user/UserIdentityCell.vue ".ag-identity-lines > * { max-width: 100%; }" "a long address ends in dots inside its column and never covers the users table"
# Usage Town retired: internal beta failed (owner, 10 December 2026; docs/fork/USAGE-TOWN-SUNSET.md). Its
# engagement mathematics and permanent daily ledger live on in backend/internal/engagement.
if [[ -e town || -e backend/internal/town || -e frontend/public/town-viewer || -e frontend/src/components/town || -e frontend/src/views/user/TownView.vue ]]; then fail "the Usage Town game stays retired (internal beta failed, 10 December 2026)"; else ok "the Usage Town game stays retired"; fi
require_text backend/internal/engagement/testdata/kept_math_golden.json "ag-town-21" "the kept engagement mathematics is checked against the retired engine's frozen answers"
require_text backend/internal/engagement/ledger.go "INSERT INTO town_usage_daily" "the permanent daily ledger keeps every customer's use beyond usage_logs retention"
require_text backend/internal/engagement/http.go 'response.Forbidden(c, "Administrator access required")' "engagement forecasts are for administrators only, checked by the handler itself"
require_text backend/internal/server/routes/admin.go 'admin.Group("/engagement"' "the forecasts are served inside the admin group"
require_text frontend/src/views/admin/EngagementView.vue 'data-testid="engagement-model"' "the forecast page states its model, fit time and backtest beside the figures"
# 23. Check marks and chart keys (owner, 7 December 2026; CUSTOMIZATIONS.md section 23). The county oversight and map retired with the town.
require_text frontend/src/styles/ag-system.css "--ag-check-on:" "every check mark is one square the system draws, never the browser's rounded box"
require_text frontend/src/utils/chartTheme.ts "legend.display = false" "no chart draws its key on the canvas; keys are separate arrays"
require_text frontend/src/utils/chartTheme.ts "fitGutter(" "linked charts measure their value-axis gutter, so no tick label is cut"
require_text frontend/src/components/charts/trendComparison.ts "fitGutter(layout.gutters" "the customer's paired charts share a measured gutter"
if grep -rqE "legend: \{ display: true|legend: \{ position: 'top'" frontend/src --include=*.vue --include=*.ts; then fail "no chart turns its canvas legend back on (keys are ChartKey arrays)"; else ok "no chart turns its canvas legend back on"; fi
require_text frontend/src/views/user/KeysView.vue "\${t('keys.importToCcSwitch')} · \${row.name}" "the import entry names the key it imports"
require_text frontend/src/components/user/dashboard/core/UserDashboardBalanceWarning.vue "serviceNotices.policyTitle" "every account notice row has a title"
require_text frontend/src/views/admin/DashboardView.vue "<AdminUserTrendPanel" "the admin dashboard lists many users beside their chart"
require_text frontend/src/components/layout/CommandPalette.vue "paletteEntries.value" "the palette offers the pages of the sidebar, behind the same gates"

# The composition of 23 December 2026 (owner: "less is more", order "as if you are Wes Anderson"; DESIGN.md, Composition;
# docs/fork/AG-COMPOSITION.md; CUSTOMIZATIONS.md section 41).
require_text AGENTS.md "AVOID UNNECESSARY SECONDARY LABELS AND DESCRIPTIONS. LET THE LAYOUT DO THE EXPLAINING." "the owner's rule for every frontend change stands in the agent instructions"
require_text frontend/src/main.ts "./styles/ag-composition.css" "the composition loads after the system stylesheet"
require_text frontend/src/main.ts "./styles/ag-overlays.css" "dialogs, menus, hints and notices follow the composition"
require_text frontend/src/main.ts "observeFieldHints()" "a short hint stands beside the name of its field and covers nothing"
require_text frontend/src/components/common/SettingRow.vue "data-tight" "the hint of a switch stays in its row (owner, 6 December: switches \"blocking texts\")"
require_text frontend/e2e/field-hints.spec.ts "hints of switches stay in their rows" "the browser checks hold that rule in both languages"
require_text frontend/e2e/long-lists.spec.ts "const ROWS = 24" "the browser checks open lists of many rows at 1280x700, so no frame cuts its rows or its pager"
require_text frontend/src/components/layout/AppHeader.vue 'data-testid="account-rate"' "the exchange rate unfolds in the account panel, never a dialog (owner, 6 December)"
require_text frontend/src/components/layout/AppSidebar.vue "<ApiStatus" "the API checks stand under the index for every signed-in account"
require_text backend/internal/server/routes/user_api_status.go '"rounds.json"' "the API status reads the rounds of the private sampler (owner, 25 December)"
if grep -qE 'json:"(ok|of)"' <(sed -n '/^type apiStatusRound /,/^}/p' backend/internal/server/routes/user_api_status.go); then fail "the API status never says from how many places it is checked (owner, 25 December)"; else ok "the API status never says from how many places it is checked"; fi
require_text frontend/src/components/goblin/GoblinLanding.vue ':live="auth.isAuthenticated"' "the landing page shows the live API state to who is signed in, and only to them (owner, 25 December)"
require_text frontend/src/views/user/KeysView.vue 'v-if="hasEndpoints && docked"' "the API addresses stay in view on a narrow screen (owner, 25 December)"

# The system of 24 December 2026 (owner: Carbon's and Atlassian's spacing logic, "do not invent, stick to the rules"; DESIGN.md,
# Spacing system; docs/fork/AG-SYSTEM.md; CUSTOMIZATIONS.md section 43).
require_text frontend/src/main.ts "./styles/ag-tokens.css" "one file holds every space, size, weight and time"
require_text frontend/src/styles/ag-tokens.css "--ag-gap-section: var(--ag-space-07)" "sections of a page stand 32px apart"
require_text frontend/tailwind.config.js "var(--ag-space-" "utility classes of upstream markup land on the published scale"
require_text frontend/src/App.vue "<LoginReminder v-if=" "the admin popout for an ended login stays mounted"
require_text frontend/src/App.vue "<CheckWarning v-if=" "the admin popout for an account test with a problem stays mounted"
require_text frontend/src/styles/__tests__/agTokens.spec.ts "spaces are steps of the scale" "a test refuses a number that is not a token"
require_text frontend/src/components/layout/AuthLayout.vue "ag-sheet ag-auth-frame" "sign-in is one sheet with its fields on the axis (owner, 24 December)"
require_text frontend/src/components/home/networkGlobe.ts "code: 'SIN'" "the earth of the landing page turns between six planned cities (owner, 24 December)"

# 43. Bulk editing and announcement audiences
require_text frontend/src/composables/useBulkList.ts "watch(() => JSON.stringify(options.scope?.())" "a bulk selection ends when the filters change"
require_text frontend/src/utils/bulkRun.ts "REQUESTS_AT_ONCE = 5" "bulk changes reuse the endpoint of one record, five at a time"
require_text frontend/src/components/bulk/UserBulk.vue "values.notes, key)" "a bulk balance change is booked once"
require_text backend/internal/repository/redeem_code_repo.go "redeemcode.StatusNEQ(service.StatusUsed)" "used redeem codes are kept as records"
require_text frontend/src/components/bulk/UserBulk.vue "nextGroups(" "restricting public groups keeps the ones an account uses"
require_text frontend/src/components/admin/announcements/AnnouncementTargetingEditor.vue 'v-if="anyOf.length > 1" #right' "the only audience group of an announcement cannot be taken away"
require_text backend/internal/domain/announcement.go 'AnnouncementConditionTypeUser = "user"' "announcements can go to particular users"
require_text backend/internal/service/admin_account.go 'GroupIDsModeAdd    = "add"' "bulk account edits can add and remove groups"

# Fork-owned source files of the features restored on 2026-11-04 (docs/fork/CUSTOMIZATIONS.md, sections 2-6).
for f in deploy/production/retention.py deploy/production/tests/test_retention.py; do
	if [[ -f "$f" ]]; then ok "present: $f"; else fail "fork-owned file present: $f"; fi
done
require_text deploy/production/poller.py "self.settled_status('committed'" "committed deploys retain safe storage cleanup"
require_text deploy/production/retention.py "'deployment-active'" "cleanup refuses an active deployment"
require_text deploy/production/package_release.py '"retention_schema": 1' "new packages bind the retention tool"
require_text deploy/production/poller.py "name='Asia/Shanghai'" "activation window uses fixed China time"
require_text deploy/production/poller.py "'outside-activation-window'" "outside-window deployments defer normally"
require_text deploy/production/poller.py "OVERRIDE_NAME = 'ACTIVATION-OVERRIDE.json'" "urgent activation needs an explicit expiring owner override"
require_text deploy/production/poller.py "'backend_swapped'" "restart correlation uses the actual controller swap event"
require_text deploy/production/tests/test_activation_window.py "test_fresh_clock_after_prepare_or_checks_cannot_use_earlier_permission" "window is checked again before activation intent"

for f in 	backend/internal/service/payment_session_cancel.go 	backend/internal/service/payment_subscription_policy.go 	backend/internal/service/ops_job_health.go 	backend/internal/service/ops_gateway_overhead.go 	backend/internal/service/ops_request_timing.go 	backend/internal/service/ops_context_limit_error.go 	backend/internal/pkg/usagestats/user_insights.go 	backend/internal/repository/usage_log_repo_user_insights.go 	frontend/src/views/user/subscriptionCheckout.ts 	frontend/src/utils/usageDisplay.ts 	frontend/src/components/charts/trendComparison.ts 	frontend/src/components/user/dashboard/UserDashboardSubscriptions.vue 	frontend/src/components/admin/subscription/SubscriptionUsageCell.vue; do
	if [[ -f "$f" ]]; then ok "present: $f"; else fail "fork-owned file present: $f"; fi
done

# 9. OpenClaw worker cell status and WeChat login (docs/fork/CUSTOMIZATIONS.md, section 9).
ocw=backend/internal/openclawworker
if [[ -f "$ocw/cell_status.go" ]]; then ok "present: $ocw/cell_status.go"; else fail "fork-owned file present: $ocw/cell_status.go"; fi
require_text "$ocw/cell_status.go" "func (w *Worker) cellStatus(" "worker has the cell status action"
require_text "$ocw/cell_status.go" "func (w *Worker) inspectCell(" "worker inspects cell containers in one place"
require_text "$ocw/cell_status.go" "func parseCellObservation(" "worker parses cell observations in one place"
require_text "$ocw/gateway_proxy.go" "w.inspectCell(" "gateway proxy shares the cell inspection"
require_text "$ocw/worker.go" "cellStatus(" "worker dispatches the status action"
require_text "$ocw/worker.go" "finishWeChatWait(" "WeChat login finishes through finishWeChatWait"
require_text "$ocw/worker.go" "startWeChatChannelIfStopped(" "WeChat login restarts a stopped channel without a gateway reload"

# 10. OpenClaw models follow the billing group (docs/fork/CUSTOMIZATIONS.md, section 10).
if [[ -f backend/internal/service/openclaw_models.go ]]; then ok "present: backend/internal/service/openclaw_models.go"; else fail "fork-owned file present: backend/internal/service/openclaw_models.go"; fi
require_text backend/internal/service/openclaw_models.go "func (p *openClawModelPolicy) join(served []string)" "models of a new release join the ClawHub pool by themselves"
require_text backend/internal/service/wire.go "svc.SetModelCatalog(gateway)" "the pool follows what the billing group's accounts serve"
require_text backend/internal/service/openclaw_live_models.go "func (s *OpenClawService) DeliverModels(" "live cells are read, compared with the policy and written only when they differ"
require_text backend/internal/service/wire.go "svc.StartModelSyncWorker(" "group model changes reach live cells"
require_text frontend/src/views/admin/OpenClawFleetView.vue 'data-testid="fleet-services"' "fleet lists each workspace's services"
require_text frontend/src/components/openclaw/ModelSwitches.vue 'data-testid="fleet-model-toggle"' "administrators switch models for the fleet and for one workspace"
require_text frontend/src/views/admin/OpenClawFleetView.vue "<FleetModels " "the fleet page changes models and the default of all workspaces"
require_text backend/internal/service/openclaw_models.go 'openClawModelPolicySetting = "openclaw_models"' "one stored model policy for all workspaces"
require_text backend/internal/service/openclaw.go "s.workspaceMapping(ctx, instance.TenantSlug," "provision and Repair apply the workspace's model choice"
require_text backend/internal/service/openclaw_reconcile.go "openClawPendingSetupTTL = 24 * time.Hour" "unfinished set-ups expire after a day"
require_text backend/internal/service/wire.go "svc.StartConnectionReconciler(" "connection records follow the cells' channels"
require_text backend/internal/openclawworker/worker.go 'case "channels":' "worker reports a cell's channels"
require_text backend/internal/openclawworker/cell_models.go '"--replace-path", cellModelsPath' "model writes bypass the image's wrapper, which forces gpt-5.6-terra"
require_text backend/internal/service/openclaw_models.go "s.apiKeys.findOpenClawGroup(ctx)" "the background pass never creates or repairs the group"
require_text backend/internal/service/openclaw_live_models.go 'os.Getenv("OPENCLAW_MODEL_SYNC_ENABLED")) != "0"' "the model delivery can be stopped"
require_text frontend/src/views/user/ConnectionsView.vue 'data-testid="services-metric"' "customer card counts the services the workspace offers"

# 7. No upstream tutorial or branding (docs/fork/CUSTOMIZATIONS.md, section 7).
for f in frontend/src/composables/useOnboardingTour.ts frontend/src/stores/onboarding.ts frontend/src/components/Guide frontend/src/styles/onboarding.css frontend/src/components/common/ProxyAdBanner.vue; do
	if [[ -e "$f" ]]; then fail "tutorial and upstream ad removed ($f is back)"; else ok "absent: $f"; fi
done
if grep -qF '"driver.js"' frontend/package.json; then fail "tutorial dependency driver.js removed"; else ok "no driver.js dependency"; fi
for d in frontend/src/i18n/locales docs/legal; do
	hits="$(grep -rli 'sub2api' "$d" 2>/dev/null || true)"
	if [[ -n "$hits" ]]; then fail "no Sub2API wording in $d ($(echo $hits))"; else ok "no Sub2API wording in $d"; fi
done
require_text backend/internal/service/setting_features.go 'DefaultSiteName = "AG_>"' "default site name is AG_>"
require_text frontend/src/utils/branding.ts "DEFAULT_SITE_NAME = 'AG_>'" "frontend default site name is AG_>"
# The deploy tooling parses the binary's --version line; it must keep the upstream format.
require_text backend/cmd/server/main.go 'log.Printf("Sub2API %s (commit: %s, built: %s)' "binary --version keeps the format deploy/production parses"

# 8. Referral codes admit new users in invitation-only mode (docs/fork/CUSTOMIZATIONS.md, section 8).
require_text backend/internal/service/auth_service.go "s.resolveSignupInvitation(ctx, invitationCode, affiliateCode, s.loadSignupInvitation)" "email sign-up accepts referral codes as invitations"
require_text backend/internal/service/auth_oauth_email_flow.go "s.resolveSignupInvitation(ctx, invitationCode, affiliateCode, s.loadOAuthRegistrationInvitation)" "OAuth sign-up accepts referral codes as invitations"
require_text backend/internal/handler/auth_handler.go "h.authService.IsAffiliateInvitationCode(" "invitation check endpoint accepts referral codes"
require_text frontend/src/views/auth/RegisterView.vue "prefillInvitationFromReferral(syncAffiliateReferralCode())" "register page fills the invitation field from the invite link"
require_text frontend/src/views/auth/RegisterView.vue "await settleInvitationCheck(invitationCode)" "register page waits for the invitation check instead of ignoring the click"
require_text frontend/src/views/auth/RegisterView.vue 'data-testid="register-error"' "register page shows why a submit stopped"
require_text frontend/src/views/admin/SettingsView.vue 'data-testid="invitation-code-status"' "admin settings say which invitation codes admit new users"

# 12. Finite affiliate rebates remain enforced in the accrual transaction.
require_text backend/internal/service/domain_constants.go "SettingKeyAffiliateRebateRechargeLimit" "affiliate count limit setting remains present"
require_text backend/internal/repository/affiliate_repo.go "count >= rechargeLimit" "affiliate ledger stops accrual at the recharge limit"
require_text backend/internal/repository/affiliate_repo.go "FOR UPDATE" "affiliate accrual keeps its transactional lock"
require_text frontend/src/views/user/AffiliateView.vue "rebated_recharge_count" "affiliate UI exposes per-friend allowance usage"
require_text backend/internal/server/routes/user.go 'user.POST("/aff/refresh", h.User.RefreshAffiliateCode)' "users can rotate only their own invite code"
require_text frontend/src/views/user/AffiliateView.vue 'userAPI.refreshAffiliateCode()' "affiliate page keeps self-service code rotation"

# Standard catalog and customer price discovery remain read-only and monitoring-free.
require_text frontend/src/components/modelPlaza/ModelPlazaContent.vue 'PlazaCompass' "model plaza is one interactive picture that holds the full price list"
require_text frontend/src/features/pricing-comparison/pricingComparison.ts 'if (model.pricing_hidden)' "comparison excludes redacted prices before computing"
require_text frontend/src/features/pricing-comparison/pricingComparison.ts 'group.user_rate_multiplier ?? group.rate_multiplier' "comparison preserves personal rate precedence and zero"
require_text frontend/src/features/pricing-comparison/pricingComparison.ts 'model.rate_multiplier ?? group.user_rate_multiplier' "a model's own rate comes before the personal and group rates"
require_text backend/internal/server/routes/admin.go '"/pricing/catalog"' "admin standard pricing catalog route retained"
require_text frontend/src/views/admin/ChannelsView.vue '<PricingBoard' "price desk and standard catalog visible without custom channels"
require_text backend/internal/server/routes/admin.go '"/pricing/board"' "admin price board route retained"
require_text frontend/src/features/model-instruments/PricingBoard.vue 'listStandardPricing' "price desk keeps the read-only standard catalog"
require_text frontend/src/stores/pricingCatalog.ts 'getBindableGroups' "customer model discovery respects bindable group permissions"
require_text frontend/src/views/ModelPlazaView.vue 'useLivePricingCatalog' "customer price pages refresh independently of monitoring"
for pricing_surface in frontend/src/components/modelPlaza/ModelPlazaContent.vue frontend/src/features/model-instruments/views/PlazaCompass.vue frontend/src/features/model-instruments/views/GroupPatch.vue frontend/src/views/user/AvailableChannelsView.vue; do
  if grep -qE 'ModelHealth|useModelStatuses|channelMonitor' "$pricing_surface"; then
    fail "pricing surface is free of model health widgets: $pricing_surface"
  else
    ok "pricing surface is free of model health widgets: $pricing_surface"
  fi
done

# 29. Customer availability and provider quote disclosure.
require_text frontend/src/features/model-instruments/StatusPage.vue '<ViewTabs' "the state filter of the model page is its tabs, with a count and a mark on each"
require_text frontend/src/features/model-instruments/parts/StateWord.vue "old ? copy.stale" "expired observations never advertise availability"
require_text backend/internal/service/pricing_visibility.go 'provider_pricing_visibility_v1' "provider quote disclosure is persisted independently of billing"
require_text backend/internal/handler/model_plaza_handler.go 'redactPlazaProviderPricing' "customer plaza quote disclosure is enforced by backend"
require_text backend/internal/handler/available_channel_handler.go 'redactChannelProviderPricing' "available-channel quotes obey the same disclosure policy"
require_text frontend/src/features/pricing-controls/ReferencePricePreview.vue 'reference-price-preview' "reference maintenance keeps explicit preview/apply"

# 37. Existing AG accounts authorize one scoped desktop grant through the browser.
require_text backend/internal/server/router.go 'routes.RegisterDesktopRoutes(' "desktop authentication wraps the existing gateway middleware"
require_text backend/internal/desktop/broker.go 'b.db.GetDel(ctx, codeKey(code, digest(verifier), uri))' "desktop one-time codes bind S256 proof and exact loopback redirect"
require_text backend/internal/desktop/http.go 'req.ExpectedUserID != subject.UserID' "desktop consent rejects a changed browser account"
require_text backend/internal/desktop/http.go 'case "GET /v1/models", "GET /v1/usage", "POST /v1/chat/completions", "POST /v1/images/generations":' "desktop credentials remain limited to the explicit model, usage, chat and consented image routes"
require_text backend/internal/desktop/http.go 'b.imageRequest(c, accessPrefix+token)' "desktop image forwarding rechecks current explicit consent"
require_text backend/internal/desktop/http.go 'b.imageModelsAllowed(c.Request.Context(), accessPrefix+token)' "desktop image discovery rechecks current explicit consent"
require_text backend/internal/service/desktop_image_models.go 'validateCompatibleImagesModel(model) != nil' "desktop OpenAI image discovery excludes names the pre-mapping parser rejects"
require_text backend/internal/handler/gateway_handler.go 'desktop.IsDeviceRequest(c)' "desktop catalog retains its scoped gateway branch"
require_text backend/internal/handler/gateway_handler.go 'h.gatewayService.DesktopModels(' "desktop catalog does not fall back to public static models"
require_text backend/internal/service/desktop_identity.go 's.canUserBindGroup(ctx, u, group)' "desktop consent retains ordinary AG group binding permissions"
require_text frontend/src/views/auth/DesktopAuthorizeView.vue 'userId === accountId.value' "desktop browser callback remains bound to the displayed account"

# 36. The inactive host template preserves bounded handover and a short external stop.
require_text deploy/production/launchd-run.sh 'set -euo pipefail' "wrapper retains strict shell semantics"
require_text deploy/production/launchd-run.sh 'finish_drainer drain_preempted' "second handover bounds predecessor count"
require_text deploy/production/launchd-run.sh 'SHUTDOWN_GRACE_SECONDS' "wrapper shares the backend environment"
require_text deploy/production/tests/test_launchd_wrapper.py 'test_successor_crash_controller_restore_starts_old_bytes_while_predecessor_drains' "wrapper rollback executes the controller restore path"
require_text deploy/production/tests/test_launchd_wrapper.py 'test_external_stop_forces_ignoring_children_within_five_seconds' "wrapper external stop fits launchd default"
require_text deploy/production/package_release.py 'main.controllerManaged=true' "production uses a single listener"
require_text backend/cmd/server/main.go 'controllerManaged != "true" && graceful.ShouldSupervise()' "external controller owns production supervision"
# 26. Synthetic resilience gate survives upstream merges without weakening existing guards.
require_text .github/workflows/resilience-harness.yml '727b91701a392de6ebc5027509f548bf39979e5216340d0faed8fa5e69c84f8b' "resilience harness pins Caddy archive checksum"
require_text .github/workflows/resilience-harness.yml 'retention-days: 7' "resilience artifacts have bounded retention"
require_text tools/resilience-harness/harness.py 'RUNNER_ENVIRONMENT' "destructive harness is restricted to an ephemeral hosted runner"
require_text tools/resilience-harness/test_harness.py 'test_http_error_cannot_hide_execution_or_billing' "resilience oracle has execution and billing negative controls"
require_text tools/resilience-harness/build_restart_fixture.py 'unmodified_binary_has_no_fixture_route' "HR2 fixture cannot enter the ordinary app binary"
require_text tools/resilience-harness/test_restart.py 'test_each_short_request_must_reconcile_not_just_aggregate' "restart oracle detects duplicate and missing requests individually"

# 31. Auth-only quota hints reuse existing decisions and preserve SDK defaults.
require_text backend/internal/pkg/retryhint/header.go 'c.Writer.Written()' "retry hints cannot rewrite committed stream headers"
require_text backend/internal/server/middleware/retry_hint_test.go 'TestAuthDailyQuotaStopsButRollingSubscriptionWindowsKeepRetries' "rolling quotas retain current retries"
require_text backend/internal/server/middleware/api_key_auth.go 'retryhint.StopWithReset(c,' "native auth daily quota retains an explicit typed hint"
require_text backend/internal/server/middleware/api_key_auth_google.go 'retryhint.StopWithReset(c,' "Google auth daily quota retains an explicit typed hint"
require_text backend/internal/server/middleware/retry_hint_test.go 'stale quota status alone' "total-key hints require an actual quota comparison"
require_text tools/resilience-harness/test_retry_cases.py 'test_rejection_requires_zero_provider_attempts_not_just_zero_executions' "origin rejections cannot hide provider dispatch"
require_text tools/resilience-harness/sdk-compat/retry.py 'MockTransport' "SDK retry compatibility uses synthetic in-memory transport"

# 32. Same-port handover retains drain and real lifecycle acceptance.
require_text backend/cmd/server/main.go 'app.Server.Serve(listener)' "server uses the prebound listener"
require_text backend/cmd/server/main.go 'SHUTDOWN_GRACE_SECONDS' "shutdown grace remains explicit and default-compatible"
require_text backend/cmd/server/shutdown.go 'earlyStopTimeout  = 10 * time.Second' "early producer shutdown has a shared bound"
require_text tools/resilience-harness/handover_case.py '305000' "HR3 preserves the five-minute stream"
require_text tools/resilience-harness/test_handover.py 'test_no_overlap_oracle_rejects_overlap_and_missing_jobs' "HR3 rejects a scheduler overlap and missing oracle events"
require_text backend/internal/service/redeem_service.go 'if isPaymentRechargeCode(code) {' \
	"public redeem refuses payment recharge codes"
require_text backend/internal/service/update_service.go 'if err := s.requireSelfUpdate(); err != nil {' \
	"source builds refuse upstream self-update"
require_text backend/internal/config/config.go '"gateway.stream_client_disconnect_timeout", 600' \
	"disconnected streams stay readable for billing"
require_text deploy/production/poller.py "'release-not-published-by-workflow'" \
	"production poller checks who published a release"

# 50. A renewed account goes back to work by itself; one that a person stopped does not.
require_text backend/internal/service/wire.go 'service := NewUsageRenewalRecoveryService(' 'renewed accounts are looked for in the background'
require_text backend/internal/handler/admin/claude_reset_handler.go 'h.usageRenewal.RecoverAfterCoupon(ctx, id)' 'a Claude reset puts the account back to work'
require_text frontend/src/views/admin/SettingsView.vue 'data-testid="usage-renewal-recovery"' 'admin settings keep the switch for restoring renewed accounts'

# 51. Account priorities follow the weekly pace.
require_text backend/internal/service/usage_renewal_recovery.go 's.balance(ctx)' 'priorities are set by weekly pace in the background'
require_text frontend/src/views/admin/SettingsView.vue 'data-testid="auto-priority"' 'admin settings keep the switch for priorities by weekly pace'

# 49. The content audit says what it misses, and a refusal email is rare.
require_text backend/internal/service/content_moderation_retry.go 'ContentModerationLostCheckMessage = "content_moderation.check_lost"' \
	"a lost content check leaves a warning the alert can count"
require_text backend/internal/service/ops_alert_evaluator_service.go 'content_audit_lost_count' "lost content checks can raise an alert"
require_text frontend/src/views/admin/ops/components/OpsAlertRulesCard.vue 'content_audit_lost_count' "the lost check alert can be chosen in the rule editor"
require_text backend/internal/config/config.go 'viper.SetDefault("gateway.alpha_search.max_concurrent_per_user", 0)' "the search endpoint has no per-user limit unless the owner sets one"

# What the fork removed stays removed. An upstream merge can bring a file or a line back without a conflict.
removed_back=0
while IFS= read -r removed_path; do
	[[ -z "$removed_path" ]] && continue
	if [[ -e "$removed_path" ]]; then
		fail "removed upstream file is back: $removed_path"
		removed_back=1
	fi
done <docs/fork/removed-upstream-paths.txt
[[ $removed_back -eq 0 ]] && ok "official files that the fork removed stay removed"
for removed_path in \
	backend/internal/service/device_slots.go \
	backend/internal/config/device_slots_test.go \
	backend/dev-docs/device-slots.md \
	backend/internal/service/identity_service_request_headers_test.go \
	frontend/src/components/account/CapacityBadge.vue \
	frontend/src/components/account/QuotaBadge.vue \
	frontend/src/components/user/BulkEditUserModal.vue \
	frontend/src/components/home/ArcadeGame.vue \
	frontend/src/features/arcade \
	frontend/src/features/pricing-comparison/PriceComparisonExplorer.vue \
	frontend/src/components/modelPlaza/PlazaFilterBar.vue \
	frontend/src/components/admin/channel/StandardPricingCatalog.vue; do
	if [[ -e "$removed_path" ]]; then
		fail "removed fork file is back: $removed_path"
	fi
done
forbid_grep() {
	# forbid_grep <description> <extended pattern> <path>...
	local description="$1" pattern="$2"
	shift 2
	if grep -rqE --include='*.go' --include='*.ts' --include='*.vue' --include='*.yml' --include='*.yaml' --include='*.md' --include='*.json' -- "$pattern" "$@" 2>/dev/null; then
		fail "$description"
	else
		ok "$description"
	fi
}
forbid_grep "device slots stay removed" 'device_slot|DeviceSlot' backend/internal backend/cmd frontend/src deploy
forbid_grep "the tutorial marks and the upstream advert stay removed" 'data-tour|ProxyAdBanner' frontend/src
forbid_grep "no OAuth client secret in the code" 'GOCSPX-[A-Za-z0-9_-]{20,}' backend/internal/pkg/antigravity backend/internal/pkg/geminicli
forbid_grep "the README has no sponsor table" 'assets/partners/' README.md
forbid_grep "the spreadsheet library needs no audit exception" 'xlsx' .github/audit-exceptions.yml
require_text frontend/package.json 'xlsx-0.20.3.tgz' "the spreadsheet library comes from its vendor"
if grep -A2 -E '^  xlsx@https://.*xlsx-0\.20\.3\.tgz:' frontend/pnpm-lock.yaml | grep -q 'integrity: sha512-'; then
	ok "the lock file holds the hash of the spreadsheet library"
else
	fail "the lock file holds the hash of the spreadsheet library"
fi

if [[ "${1:-}" == "--static-only" ]]; then
	echo
else
	if "$PYTHON" -m unittest discover -s tools/resilience-harness -p 'test_harness.py'; then
		ok "synthetic resilience fixture and oracle tests"
	else
		fail "synthetic resilience fixture and oracle tests pass"
	fi
	echo
	echo "== Go guard tests"
	# Every Test function in these files must exist and pass. Deleting a file or a test fails the guard.
	GO_GUARD_FILES=(
        # 37. Browser-approved scoped desktop credentials and model access.
        backend/internal/desktop/broker_test.go
        backend/internal/desktop/images_test.go
        backend/internal/server/routes/desktop_test.go
        backend/internal/service/desktop_identity_test.go
        backend/internal/service/desktop_models_test.go
        backend/internal/service/desktop_image_models_test.go
        backend/internal/service/pricing_visibility_test.go
        backend/internal/handler/pricing_visibility_test.go
        backend/internal/handler/admin/pricing_visibility_test.go
        # Read-only standard catalog and administrator authorization.
        backend/internal/service/pricing_reference_catalog_test.go
        backend/internal/handler/admin/channel_pricing_catalog_test.go
        backend/internal/server/routes/channel_pricing_catalog_test.go
		# Browser model discovery keeps API-key authorization across regional routes.
		backend/internal/server/middleware/cors_model_catalog_test.go
		# 1. Subscription billing
		backend/internal/service/balance_overflow_test.go
		backend/internal/service/subscription_implicit_platform_test.go
		backend/internal/service/balance_overflow_plumbing_test.go
		backend/internal/service/subscription_sharing_test.go
		backend/internal/service/subscription_billing_boundary_test.go
		backend/internal/service/admin_group_sharing_test.go
		backend/internal/service/billing_cache_service_sharing_test.go
		backend/internal/service/billing_cache_subscription_platform_quota_test.go
		backend/internal/service/gateway_usage_billing_sharing_test.go
		backend/internal/server/middleware/api_key_auth_sharing_test.go
		# 2. Payments
		backend/internal/service/payment_session_cancel_test.go
		backend/internal/service/payment_one_time_policy_test.go
		# 3. Ops monitor and gateway overhead
		backend/internal/service/ops_health_score_test.go
		backend/internal/service/ops_job_health_test.go
		backend/internal/service/ops_gateway_overhead_test.go
		backend/internal/service/ops_request_timing_test.go
		backend/internal/handler/ops_error_logger_context_limit_test.go
		backend/internal/handler/ops_gateway_overhead_middleware_test.go
		# 4. Claude bridge failover
		backend/internal/service/openai_gateway_messages_failover_test.go
		# 5. Customer dashboard insights
		backend/internal/service/usage_service_user_insights_test.go
		backend/internal/pkg/usagestats/user_insights_test.go
		backend/internal/handler/usage_handler_user_insights_test.go
		# 6. OpenClaw pricing
		backend/internal/service/openclaw_billing_lock_test.go
		# 10. OpenClaw models follow the billing group
		backend/internal/service/openclaw_models_test.go
		backend/internal/service/openclaw_reconcile_test.go
		# 15. Live figures and presence
		backend/internal/service/dashboard_active_users_test.go
		backend/internal/repository/usage_log_repo_active_users_test.go
		# 8. Referral codes as invitations
		backend/internal/service/auth_service_referral_invitation_test.go
		# 12. Finite affiliate rebate allowance
		backend/internal/service/affiliate_recharge_limit_test.go
		backend/internal/repository/affiliate_recharge_limit_test.go
		backend/internal/handler/admin/setting_handler_affiliate_limit_test.go
		# 19. Home page IP check
		backend/internal/ipcheck/check_test.go
		backend/internal/ipcheck/route_test.go
		# 9. OpenClaw worker cell status and WeChat login
		backend/internal/openclawworker/worker_status_test.go
		backend/internal/service/official_price_rate_test.go
		# 49. A quieter content audit that shows what it misses
		backend/internal/service/content_moderation_refusal_notice_test.go
		backend/internal/service/content_moderation_retry_test.go
		backend/internal/service/content_moderation_reminder_test.go
		backend/internal/repository/content_moderation_daily_test.go
		# 50. Renewed accounts
		backend/internal/service/usage_renewal_recovery_test.go
		backend/internal/service/usage_pace_priority_test.go
		backend/internal/handler/admin/claude_reset_handler_test.go
		# 52. Models by the final name
		backend/internal/handler/admin/dashboard_handler_request_type_test.go
		# 53. The money of the admin statistics is what customers paid
		backend/internal/handler/admin/dashboard_money_scope_test.go
		backend/internal/repository/usage_log_money_scope_test.go
		# 54. ChatGPT gets no thinking that another model signed
		backend/internal/service/openai_foreign_thinking_signatures_test.go
		# 55. Official defaults that must not change live behaviour (v0.2.34)
		backend/internal/service/content_moderation_observe_only_fork_test.go
		backend/internal/handler/no_account_message_fork_test.go
		# 57. The weekly model check
		backend/internal/modelcheck/fingerprint/verdict_test.go
		backend/internal/modelcheck/quiz/quiz_test.go
		backend/internal/modelcheck/http_test.go
		backend/internal/modelcheck/read_test.go
		backend/internal/openclawworker/gateway_proxy_test.go
		backend/internal/server/routes/glaud_session_test.go
		backend/internal/openclawworker/worker_test.go
		backend/internal/openclawworker/cell_channels_test.go
		backend/internal/openclawworker/cell_models_test.go
		backend/internal/openclawworker/cell_models_contract_test.go
	)
	declare -A pkg_tests=()
	expected=0
	for f in "${GO_GUARD_FILES[@]}"; do
		if [[ ! -f "$f" ]]; then
			fail "guard test file present: $f"
			continue
		fi
		names="$(grep -oE '^func (Test[A-Za-z0-9_]+)' "$f" | sed 's/^func //')"
		if [[ -z "$names" ]]; then
			fail "guard test file has tests: $f"
			continue
		fi
		pkg="./$(dirname "${f#backend/}")/"
		for n in $names; do
			pkg_tests[$pkg]+="${pkg_tests[$pkg]:+|}$n"
			expected=$((expected + 1))
		done
	done
	go_log="$(mktemp)"
	go_status=0
	for pkg in "${!pkg_tests[@]}"; do
		(cd backend && go test -tags=unit -count=1 -v -run "^(${pkg_tests[$pkg]})\$" "$pkg") >>"$go_log" 2>&1 || go_status=1
	done
	passed="$(grep -cE '^--- PASS: Test' "$go_log" || true)"
	if [[ $go_status -ne 0 ]]; then
		grep -E '^(--- FAIL|FAIL|panic:)|_test\.go:[0-9]+:' "$go_log" | head -40
		fail "Go guard tests pass"
	elif [[ "${passed:-0}" -lt $expected ]]; then
		fail "Go guard tests: $passed passed, expected $expected (a guard test was skipped or renamed?)"
	else
		ok "Go guard tests ($passed passed)"
	fi
	rm -f "$go_log"

	echo
	echo "== Frontend guard specs"
	if (cd frontend && pnpm exec vitest run \
        src/views/auth/__tests__/DesktopAuthorizeView.spec.ts \
        src/router/__tests__/desktop-route.spec.ts \
        src/features/pricing-comparison/__tests__/pricingComparison.spec.ts \
        src/features/model-instruments/__tests__/instruments.spec.ts \
        src/components/modelPlaza/__tests__/ModelPlazaContent.spec.ts \
        src/features/model-availability/__tests__/state.spec.ts \
        src/features/model-instruments/__tests__/StatusPage.spec.ts \
        src/features/pricing-controls/__tests__/referenceImport.spec.ts \
        src/features/pricing-controls/__tests__/controls.spec.ts \
        src/features/model-instruments/__tests__/PricingBoard.spec.ts \
        src/features/model-check/__tests__/modelCheck.spec.ts \
        src/features/model-check/__tests__/entrance.spec.ts \
        src/views/admin/__tests__/ChannelsView.modelSync.spec.ts \
        src/stores/__tests__/pricingCatalog.spec.ts \
        src/views/user/__tests__/AvailableChannelsView.pricing.spec.ts \
		src/components/keys/__tests__/CcSwitchImportModal.spec.ts \
		src/utils/__tests__/ccswitchImport.spec.ts \
		src/utils/__tests__/ccswitchImport.antigravityUrl.spec.ts \
		src/utils/__tests__/serviceNotices.spec.ts \
		src/components/user/dashboard/__tests__/UserDashboardBalanceWarning.spec.ts \
		src/views/user/__tests__/AffiliateView.spec.ts \
		src/views/admin/__tests__/SettingsView.spec.ts \
		src/i18n/__tests__/defaultLocale.spec.ts \
		src/views/admin/__tests__/GroupsView.subscriptionSharing.spec.ts \
		src/components/admin/user/__tests__/UserEditModal.spec.ts \
		src/components/user/__tests__/SubscriptionBalanceOverflowCard.spec.ts \
		src/views/user/__tests__/subscriptionCheckout.spec.ts \
		src/views/user/__tests__/PaymentView.spec.ts \
		src/components/payment/__tests__/PaymentStatusPanel.spec.ts \
		src/views/admin/ops/components/__tests__/OpsDashboardHeader.spec.ts \
		src/components/user/dashboard/insights/__tests__/aggregate.spec.ts \
		src/components/user/dashboard/__tests__/UserDashboardSubscriptions.spec.ts \
		src/views/admin/__tests__/SubscriptionsView.usageColumns.spec.ts \
		src/views/admin/__tests__/OpenClawFleetView.usage.spec.ts 		src/components/common/__tests__/glitchValue.spec.ts src/utils/__tests__/refreshButtons.spec.ts src/utils/__tests__/segmentedFit.spec.ts 		src/components/user/dashboard/core/__tests__/runwayModel.spec.ts 		src/components/brand/__tests__/glitchClock.spec.ts src/components/brand/__tests__/brandSource.spec.ts src/components/home/__tests__/IpCheckTerminal.spec.ts src/views/auth/__tests__/RegisterView.spec.ts src/views/__tests__/HomeView.spec.ts src/api/__tests__/ipCheck.spec.ts \
		src/views/user/__tests__/ConnectionsView.status.spec.ts \
		src/views/auth/__tests__/LoginView.spec.ts \
		src/views/auth/__tests__/RegisterView.spec.ts \
		src/navigation/__tests__/zones.spec.ts \
		src/components/layout/__tests__/CommandPalette.spec.ts \
		src/utils/__tests__/chartTheme.spec.ts \
		src/utils/__tests__/chartSizeRecovery.spec.ts \
		src/utils/__tests__/iconOnlyButtons.spec.ts \
		src/components/admin/dashboard/__tests__/userTrend.spec.ts \
		src/components/admin/dashboard/__tests__/quickActions.spec.ts \
		src/components/common/__tests__/RefreshButton.spec.ts \
		src/views/admin/ops/components/__tests__/OpsMeter.spec.ts \
		src/components/user/dashboard/core/__tests__/UserDashboardRunway.spec.ts \
		src/components/user/dashboard/insights/__tests__/UserDashboardSpendExplorer.spec.ts \
		src/components/keys/__tests__/CcSwitchImportModal.layout.spec.ts \
		src/components/charts/__tests__/ChartKey.spec.ts \
		src/utils/__tests__/chartGutters.spec.ts \
		src/views/admin/__tests__/EngagementView.spec.ts \
		src/utils/__tests__/floatingPanel.place.spec.ts \
		src/components/common/__tests__/FloatingMenu.spec.ts \
		src/components/common/__tests__/Select.spec.ts \
		src/components/user/dashboard/__tests__/UserDashboardBalanceWarning.layout.spec.ts \
		src/views/admin/__tests__/DashboardView.spec.ts \
		src/views/admin/__tests__/UsageView.spec.ts \
		src/components/admin/account/__tests__/AccountStatsModal.spec.ts \
		src/components/charts/__tests__/ModelDistributionChart.spec.ts); then
		ok "frontend guard specs"
	else
		fail "frontend guard specs pass"
	fi
	echo
fi

if [[ ${#failures[@]} -gt 0 ]]; then
	echo "fork-guard: ${#failures[@]} failure(s). A fork customization was dropped or changed; see docs/fork/CUSTOMIZATIONS.md."
	for f in "${failures[@]}"; do echo "  - $f"; done
	exit 1
fi
echo "fork-guard: all fork customizations intact."
