//go:build wireinject
// +build wireinject

package main

import (
	"context"
	"log"
	"net/http"

	"github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/desktop"
	"github.com/Wei-Shaw/sub2api/internal/engagement"
	"github.com/Wei-Shaw/sub2api/internal/handler"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/repository"
	"github.com/Wei-Shaw/sub2api/internal/securityaudit"
	"github.com/Wei-Shaw/sub2api/internal/server"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"

	"github.com/google/wire"
	"github.com/redis/go-redis/v9"
)

type Application struct {
	Server        *http.Server
	PromptAudit   *securityaudit.PromptService
	PluginManager *service.PluginManager
	Cleanup       *applicationCleanup
}

func initializeApplication(buildInfo handler.BuildInfo) (*Application, error) {
	wire.Build(
		// Infrastructure layer ProviderSets
		config.ProviderSet,

		// Business layer ProviderSets
		repository.ProviderSet,
		service.ProviderSet,
		securityaudit.ProviderSet,
		payment.ProviderSet,
		middleware.ProviderSet,
		handler.ProviderSet,
		engagement.ProviderSet,
		modelcheck.ProviderSet,

		// Server layer ProviderSet
		server.ProviderSet,

		// Privacy client factory for OpenAI training opt-out
		providePrivacyClientFactory,

		// BuildInfo provider
		provideServiceBuildInfo,
		providePluginHostInfo,

		// Cleanup function provider
		provideCleanup,

		// Application struct
		wire.Struct(new(Application), "Server", "PromptAudit", "PluginManager", "Cleanup"),
	)
	return nil, nil
}

func providePrivacyClientFactory() service.PrivacyClientFactory {
	return repository.CreatePrivacyReqClient
}

func provideServiceBuildInfo(buildInfo handler.BuildInfo) service.BuildInfo {
	return service.BuildInfo{
		Version:   buildInfo.Version,
		BuildType: buildInfo.BuildType,
	}
}

func providePluginHostInfo(buildInfo handler.BuildInfo) service.PluginHostInfo {
	return service.PluginHostInfo{
		Version:   buildInfo.Version,
		BuildType: buildInfo.BuildType,
	}
}

func provideCleanup(
	entClient *ent.Client,
	deliveryStore *desktop.DeliveryStore,
	rdb *redis.Client,
	opsMetricsCollector *service.OpsMetricsCollector,
	opsAggregation *service.OpsAggregationService,
	opsAlertEvaluator *service.OpsAlertEvaluatorService,
	opsCleanup *service.OpsCleanupService,
	opsScheduledReport *service.OpsScheduledReportService,
	opsSystemLogSink *service.OpsSystemLogSink,
	opsService *service.OpsService,
	opsIngressReject *service.OpsIngressRejectAggregator,
	apiKeyService *service.APIKeyService,
	authCacheInvalidationWorker *service.AuthCacheInvalidationWorker,
	schedulerSnapshot *service.SchedulerSnapshotService,
	tokenRefresh *service.TokenRefreshService,
	accountExpiry *service.AccountExpiryService,
	cnProviderBalanceCheck *service.CNProviderBalanceCheckService,
	codexVersionSync *service.OpenAICodexVersionSyncService,
	claudeCodeVersionSync *service.ClaudeCodeVersionSyncService,
	proxyExpiry *service.ProxyExpiryService,
	subscriptionExpiry *service.SubscriptionExpiryService,
	usageCleanup *service.UsageCleanupService,
	idempotencyCleanup *service.IdempotencyCleanupService,
	geminiCachedContent *service.GeminiCachedContentService,
	batchImageCleanup *service.BatchImageCleanupService,
	batchImageWorker *service.BatchImageWorkerRuntime,
	pricing *service.PricingService,
	emailQueue *service.EmailQueueService,
	billingCache *service.BillingCacheService,
	usageRecordWorkerPool *service.UsageRecordWorkerPool,
	usageBillingLanes *service.UsageBillingLaneCombiner,
	balanceNotify *service.BalanceNotifyService,
	digestSessions *service.DigestSessionStore,
	subscriptionService *service.SubscriptionService,
	oauth *service.OAuthService,
	openaiOAuth *service.OpenAIOAuthService,
	geminiOAuth *service.GeminiOAuthService,
	antigravityOAuth *service.AntigravityOAuthService,
	grokOAuth *service.GrokOAuthService,
	openAIGateway *service.OpenAIGatewayService,
	scheduledTestRunner *service.ScheduledTestRunnerService,
	backupSvc *service.BackupService,
	paymentOrderExpiry *service.PaymentOrderExpiryService,
	channelMonitorRunner *service.ChannelMonitorRunner,
	channelMonitorV2Aggregator *service.ChannelMonitorV2Aggregator,
	quotaFlusher *service.UserPlatformQuotaUsageFlusher,
	upstreamBillingProbe *service.UpstreamBillingProbeService,
	ollamaCloudUsage *service.OllamaCloudUsageService,
	opencodeGoUsage *service.OpenCodeGoUsageService,
	auditLog *service.AuditLogService,
	openAIAutoReset *service.OpenAIQuotaAutoResetService,
	usageRenewal *service.UsageRenewalRecoveryService,
	promptAudit *securityaudit.PromptService,
	pluginManager *service.PluginManager,
	telegramBot *service.TelegramBotService,
	glaudMedia *handler.GlaudMediaHandler,
	engagementService *engagement.Service,
	modelCheck *modelcheck.Service,
) *applicationCleanup {
	workerCtx, stopWorker := context.WithCancel(context.Background())
	workerDone := make(chan struct{})
	go func() {
		defer close(workerDone)
		if glaudMedia != nil {
			glaudMedia.RunMediaMaintenance(workerCtx)
		}
	}()
	early := func() {
		steps := []cleanupStep{
			{"DesktopDelivery", func() error { deliveryStore.Stop(); return nil }},
			{"GlaudMediaMaintenance", func() error { stopWorker(); <-workerDone; return nil }},
			{"OpenAIQuotaAutoResetService", func() error {
				if openAIAutoReset != nil {
					openAIAutoReset.Stop()
				}
				return nil
			}},
			{"UsageRenewalRecoveryService", func() error { usageRenewal.Stop(); return nil }},
			{"AuthCacheInvalidationWorker", func() error {
				if authCacheInvalidationWorker != nil {
					authCacheInvalidationWorker.Stop()
				}
				return nil
			}},
			{"OpsScheduledReportService", func() error {
				if opsScheduledReport != nil {
					opsScheduledReport.Stop()
				}
				return nil
			}},
			{"OpsCleanupService", func() error {
				if opsCleanup != nil {
					opsCleanup.Stop()
				}
				return nil
			}},
			{"OpsAlertEvaluatorService", func() error {
				if opsAlertEvaluator != nil {
					opsAlertEvaluator.Stop()
				}
				return nil
			}},
			{"OpsAggregationService", func() error {
				if opsAggregation != nil {
					opsAggregation.Stop()
				}
				return nil
			}},
			{"OpsMetricsCollector", func() error {
				if opsMetricsCollector != nil {
					opsMetricsCollector.Stop()
				}
				return nil
			}},
			{"UsageCleanupService", func() error {
				if usageCleanup != nil {
					usageCleanup.Stop()
				}
				return nil
			}},
			{"IdempotencyCleanupService", func() error {
				if idempotencyCleanup != nil {
					idempotencyCleanup.Stop()
				}
				return nil
			}},
			{"BatchImageCleanupService", func() error {
				if batchImageCleanup != nil {
					batchImageCleanup.Stop()
				}
				return nil
			}},
			{"BatchImageWorkerRuntime", func() error {
				if batchImageWorker != nil {
					batchImageWorker.Stop()
				}
				return nil
			}},
			{"TokenRefreshService", func() error {
				tokenRefresh.Drain()
				return nil
			}},
			{"AccountExpiryService", func() error {
				accountExpiry.Stop()
				return nil
			}},
			{"CNProviderBalanceCheckService", func() error {
				if cnProviderBalanceCheck != nil {
					cnProviderBalanceCheck.Stop()
				}
				return nil
			}},
			{"OpenAICodexVersionSyncService", func() error {
				codexVersionSync.Stop()
				return nil
			}},
			{"ClaudeCodeVersionSyncService", func() error {
				claudeCodeVersionSync.Stop()
				return nil
			}},
			{"ProxyExpiryService", func() error {
				proxyExpiry.Stop()
				return nil
			}},
			{"SubscriptionExpiryService", func() error {
				subscriptionExpiry.Stop()
				return nil
			}},
			{"ScheduledTestRunnerService", func() error {
				if scheduledTestRunner != nil {
					scheduledTestRunner.Stop()
				}
				return nil
			}},
			{"TelegramBotService", func() error {
				telegramBot.Stop()
				return nil
			}},
			{"EngagementService", func() error {
				if engagementService != nil {
					engagementService.Stop()
				}
				return nil
			}},
			{"ModelCheckService", func() error {
				modelCheck.Stop()
				return nil
			}},
			{"BackupService", func() error {
				if backupSvc != nil {
					backupSvc.Stop()
				}
				return nil
			}},
			{"PaymentOrderExpiryService", func() error {
				if paymentOrderExpiry != nil {
					paymentOrderExpiry.Stop()
				}
				return nil
			}},
			{"ChannelMonitorV2Aggregator", func() error {
				if channelMonitorV2Aggregator != nil {
					channelMonitorV2Aggregator.Stop()
				}
				return nil
			}},
			{"ChannelMonitorRunner", func() error {
				if channelMonitorRunner != nil {
					channelMonitorRunner.Stop()
				}
				return nil
			}},
			{"UpstreamBillingProbeService", func() error {
				if upstreamBillingProbe != nil {
					upstreamBillingProbe.Stop()
				}
				return nil
			}},
			{"OllamaCloudUsageService", func() error {
				if ollamaCloudUsage != nil {
					ollamaCloudUsage.Stop()
				}
				return nil
			}},
			{"OpenCodeGoUsageService", func() error {
				if opencodeGoUsage != nil {
					opencodeGoUsage.Stop()
				}
				return nil
			}},
			{"SchedulerSnapshotService", func() error {
				if schedulerSnapshot != nil {
					schedulerSnapshot.Stop()
				}
				return nil
			}},
			{"GeminiCachedContentService", func() error {
				if geminiCachedContent != nil {
					geminiCachedContent.Stop()
				}
				return nil
			}},
			{"PricingService", func() error {
				pricing.Stop()
				return nil
			}},
		}

		steps = append(steps, cleanupStep{"PluginManager reconciliation", func() error {
			if pluginManager != nil {
				pluginManager.StopBackground()
			}
			return nil
		}})
		// These existing Stops do not guarantee that active work has joined.
		// Their source-level exclusion/overlap limits are documented in the inventory.
		log.Print("[Cleanup] residual overlap risks: OpsCleanupService, ScheduledTestRunnerService, OpsAggregationService, OpsMetricsCollector, ChannelMonitorV2Aggregator, UsageCleanupService, IdempotencyCleanupService, GeminiCachedContentService; see shutdown inventory")
		stopEarlySteps(steps, earlyStopTimeout)
	}
	late := func() {
		ctx, cancel := context.WithTimeout(context.Background(), lateStopTimeout-lateInfraReserve)
		defer cancel()
		// Drain asynchronous usage before its billing/cache/notification consumers.
		// Request support is retained until HTTP drains; sinks and infra close last.
		lateGroups := [][]cleanupStep{
			{{"TokenRefresh in-flight completion", func() error { tokenRefresh.Drain(); return nil }}},
			{
				{"UsageRecordWorkerPool", func() error {
					if usageRecordWorkerPool != nil {
						usageRecordWorkerPool.Stop()
					}
					return nil
				}},
			},
			{
				{"UsageBillingLaneCombiner", func() error {
					usageBillingLanes.Stop()
					return nil
				}},
			},
			{
				{"DigestSessionStore", func() error {
					if digestSessions != nil {
						digestSessions.Close()
					}
					return nil
				}},
				{"BalanceNotifyService", func() error {
					if balanceNotify != nil {
						balanceNotify.Stop()
					}
					return nil
				}},
				{"PluginManager", func() error {
					if pluginManager != nil {
						pluginManager.Stop()
					}
					return nil
				}},
				{"AuthCacheInvalidationSubscriber", func() error {
					if apiKeyService != nil {
						apiKeyService.StopAuthCacheInvalidationSubscriber()
					}
					return nil
				}},
				{"OpsRuntimeSettingsRefresh", func() error {
					if opsService != nil {
						opsService.StopRuntimeSettingsRefresh()
					}
					return nil
				}},
				{"PromptAuditService", func() error {
					if promptAudit != nil {
						return promptAudit.Shutdown(ctx)
					}
					return nil
				}},
				{"SubscriptionService", func() error {
					if subscriptionService != nil {
						subscriptionService.Stop()
					}
					return nil
				}},
				{"OAuthService", func() error {
					oauth.Stop()
					return nil
				}},
				{"OpenAIOAuthService", func() error {
					openaiOAuth.Stop()
					return nil
				}},
				{"GeminiOAuthService", func() error {
					geminiOAuth.Stop()
					return nil
				}},
				{"AntigravityOAuthService", func() error {
					antigravityOAuth.Stop()
					return nil
				}},
				{"GrokOAuthService", func() error {
					if grokOAuth != nil {
						grokOAuth.Stop()
					}
					return nil
				}},
				{"OpenAIWSPool", func() error {
					if openAIGateway != nil {
						openAIGateway.CloseOpenAIWSPool()
					}
					return nil
				}},
			},
			{
				{"EmailQueueService", func() error {
					emailQueue.Stop()
					return nil
				}},
				{"BillingCacheService", func() error {
					billingCache.Stop()
					return nil
				}},
				{"UserPlatformQuotaUsageFlusher", func() error {
					if quotaFlusher != nil {
						quotaFlusher.Stop()
					}
					return nil
				}},
				{"OpsIngressRejectAggregator", func() error {
					if opsIngressReject != nil {
						opsIngressReject.Stop()
					}
					return nil
				}},
			},
			{
				{"OpsSystemLogSink", func() error {
					if opsSystemLogSink != nil {
						opsSystemLogSink.Stop()
					}
					return nil
				}},
				{"AuditLogService", func() error {
					if auditLog != nil {
						auditLog.Stop()
					}
					return nil
				}},
			},
		}
		infraSteps := []cleanupStep{
			{"Redis", func() error {
				if rdb == nil {
					return nil
				}
				return rdb.Close()
			}},
			{"Ent", func() error {
				if entClient == nil {
					return nil
				}
				return entClient.Close()
			}},
		}

		stopLateGroups(lateGroups, infraSteps, lateStopTimeout, lateInfraReserve, func() {
			log.Printf("[Cleanup] pending token refresh account hashes: %v", tokenRefresh.PendingRefreshAccountHashes())
		})

	}
	return &applicationCleanup{early: early, late: late}
}
