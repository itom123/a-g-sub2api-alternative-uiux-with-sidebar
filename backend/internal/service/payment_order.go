package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/url"
	"strconv"
	"strings"
	"time"

	"entgo.io/ent/dialect"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/ent/paymentorder"
	"github.com/Wei-Shaw/sub2api/ent/paymentsession"
	"github.com/Wei-Shaw/sub2api/internal/payment"
	"github.com/Wei-Shaw/sub2api/internal/payment/provider"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/servertiming"
	"github.com/shopspring/decimal"
)

// --- Order Creation ---

var ErrSubscriptionPlatformAlreadyActive = infraerrors.Conflict(
	"SUBSCRIPTION_PLATFORM_ALREADY_ACTIVE",
	"an active subscription already exists for this platform",
)

func (s *PaymentService) CreateOrder(ctx context.Context, req CreateOrderRequest) (*CreateOrderResponse, error) {
	if req.OrderType == payment.OrderTypeSubscription && req.RequestKey != "" {
		coordinator := DefaultIdempotencyCoordinator()
		if coordinator == nil {
			return nil, ErrIdempotencyStoreUnavail
		}
		result, err := coordinator.Execute(ctx, IdempotencyExecuteOptions{Scope: "payment.subscription.create", ActorScope: fmt.Sprintf("user:%d", req.UserID), Method: "POST", Route: "/payment/orders", IdempotencyKey: req.RequestKey, Payload: struct {
			PlanID, SessionID int64
			Amount            float64
			Method            string
			Expected          *int64
		}{req.PlanID, req.PaymentSessionID, req.Amount, req.PaymentType, req.ExpectedTotalCents}, TTL: DefaultWriteIdempotencyTTL(), RequireKey: true, ExecutionTimeout: 45 * time.Second}, func(work context.Context) (any, error) { return s.createOrder(work, req) })
		if err != nil {
			return nil, err
		}
		if response, ok := result.Data.(*CreateOrderResponse); ok {
			return response, nil
		}
		encoded, err := json.Marshal(result.Data)
		if err != nil {
			return nil, err
		}
		var response CreateOrderResponse
		err = json.Unmarshal(encoded, &response)
		return &response, err
	}
	return s.createOrder(ctx, req)
}

func (s *PaymentService) createOrder(ctx context.Context, req CreateOrderRequest) (*CreateOrderResponse, error) {
	ctx, cancel := context.WithTimeout(ctx, 40*time.Second)
	defer cancel()
	if req.OrderType == "" {
		req.OrderType = payment.OrderTypeBalance
	}
	if normalized := NormalizeVisibleMethod(req.PaymentType); normalized != "" {
		req.PaymentType = normalized
	}
	cfg, err := s.configService.GetPaymentConfig(ctx)
	if err != nil {
		return nil, fmt.Errorf("get payment config: %w", err)
	}
	if !cfg.Enabled {
		return nil, infraerrors.Forbidden("PAYMENT_DISABLED", "payment system is disabled")
	}
	plan, err := s.validateOrderInput(ctx, req, cfg)
	if err != nil {
		return nil, err
	}
	if err := s.checkCancelRateLimit(ctx, req.UserID, cfg); err != nil {
		return nil, err
	}
	user, err := s.userRepo.GetByID(ctx, req.UserID)
	if err != nil {
		return nil, fmt.Errorf("get user: %w", err)
	}
	if user.Status != payment.EntityStatusActive {
		return nil, infraerrors.Forbidden("USER_INACTIVE", "user account is disabled")
	}
	if s.notificationEmailService != nil {
		s.notificationEmailService.RememberRecipientLocale(ctx, req.UserID, user.Email, req.Locale)
	}
	feeRate := cfg.RechargeFeeRate
	methodCurrency := payment.DefaultPaymentCurrency
	if s.configService != nil {
		methodCurrency, err = s.configService.ValidateMethodCurrencyConsistency(ctx, req.PaymentType)
		if err != nil {
			return nil, err
		}
	}
	var installment *subscriptionInstallment
	if plan != nil && req.PaymentSessionID > 0 {
		// Existing payment sessions use the legacy installment flow. New
		// subscription purchases are one-time full payments.
		installment, err = s.prepareSubscriptionInstallment(ctx, req, plan, cfg, methodCurrency)
		if err != nil {
			return nil, err
		}
	}
	orderAmount := req.Amount
	limitAmount := req.Amount
	bonusAmount := 0.0
	if plan != nil {
		if installment != nil {
			orderAmount = math.Round(installment.BaseAmount*installment.Amount/installment.Target*1e8) / 1e8
			limitAmount = installment.Amount
		} else {
			// Amount is the entitlement/rebate base, not the gateway's fixed CNY price.
			orderAmount = plan.Price
			limitAmount = plan.Price
			if plan.FixedPriceCny > 0 {
				feeRate = 0
			}
		}
	} else if req.OrderType == payment.OrderTypeBalance {
		// 阈值按支付金额命中。赠金模式：到账 = 基数 + 赠送；折扣模式：到账 = 基数，实付基数按折扣减少。
		quote := quoteRechargeBonus(cfg, req.Amount, methodCurrency)
		limitAmount = quote.PayBase
		bonusAmount = quote.Bonus
		orderAmount = quote.Credited
	}
	var payAmountStr string
	var payAmount float64
	if plan != nil && installment == nil {
		payAmountStr, payAmount, err = subscriptionOneTimePayAmount(plan, cfg, methodCurrency, req.ExpectedTotalCents)
	} else if installment != nil {
		payAmountStr = strconv.FormatFloat(limitAmount, 'f', 2, 64)
		payAmount = limitAmount
	} else {
		payAmountStr, payAmount, err = calculateCreateOrderPayAmountForOrderType(limitAmount, feeRate, methodCurrency, req.OrderType, cfg.SubscriptionUSDToCNYRate)
	}
	if err != nil {
		return nil, err
	}
	if plan != nil && installment == nil {
		limitAmount = payAmount
	}
	sel, err := s.selectCreateOrderInstance(ctx, req, cfg, payAmount)
	if err != nil {
		return nil, err
	}
	if err := s.validateSelectedCreateOrderInstance(ctx, req, sel); err != nil {
		return nil, err
	}
	selectedCurrency := payment.DefaultPaymentCurrency
	if sel != nil {
		selectedCurrency = paymentProviderConfigCurrency(sel.ProviderKey, sel.Config)
	}
	if installment != nil && selectedCurrency != installment.Currency {
		return nil, infraerrors.BadRequest("PAYMENT_SESSION_CURRENCY", "payment provider currency differs from the subscription payment")
	}
	if plan != nil && installment == nil {
		// Selection must not silently change the currency or authoritative quote.
		if selectedCurrency != methodCurrency {
			return nil, infraerrors.Conflict("QUOTE_CHANGED", "payment currency changed; refresh the subscription quote")
		}
		payAmountStr, payAmount, err = subscriptionOneTimePayAmount(plan, cfg, selectedCurrency, req.ExpectedTotalCents)
		if err != nil {
			return nil, err
		}
		limitAmount = payAmount
	} else if selectedCurrency != methodCurrency {
		payAmountStr, payAmount, err = calculateCreateOrderPayAmountForOrderType(limitAmount, feeRate, selectedCurrency, req.OrderType, cfg.SubscriptionUSDToCNYRate)
		if err != nil {
			return nil, err
		}
	}
	if installment != nil {
		payAmountStr = strconv.FormatFloat(limitAmount, 'f', 2, 64)
		payAmount = limitAmount
	}
	if err := validateSelectedCreateOrderAmountCurrency(payAmountStr, sel); err != nil {
		return nil, err
	}
	oauthResp, err := s.maybeBuildWeChatOAuthRequiredResponseForSelection(ctx, req, limitAmount, payAmount, feeRate, sel)
	if err != nil {
		return nil, err
	}
	if oauthResp != nil {
		return oauthResp, nil
	}
	order, err := s.createOrderInTx(ctx, req, user, plan, cfg, orderAmount, limitAmount, feeRate, payAmount, bonusAmount, sel, installment)
	if err != nil {
		return nil, err
	}
	resp, err := s.invokeProvider(ctx, order, req, cfg, limitAmount, payAmountStr, payAmount, plan, sel)
	if err != nil {
		update := s.entClient.PaymentOrder.Update().Where(paymentorder.IDEQ(order.ID), paymentorder.StatusEQ(OrderStatusPending), paymentorder.PaidAtIsNil(), paymentorder.ProviderClosedEQ(false))
		if installment != nil {
			update.SetStatus(OrderStatusPending).SetFailedReason("PROVIDER_CREATE_UNCERTAIN")
		} else {
			update.SetStatus(OrderStatusFailed)
		}
		_, _ = update.Save(ctx)
		return nil, err
	}
	if installment != nil {
		if order.PaymentSessionID != nil {
			resp.PaymentSessionID = *order.PaymentSessionID
		}
		resp.InstallmentNumber = installment.Number
		resp.InstallmentAmount = installment.Amount
		resp.InstallmentRemaining = subscriptionInstallmentRemaining(installment.Target, installment.Paid+installment.Amount)
		resp.SubscriptionDeferred = resp.InstallmentRemaining > 0
	}
	return resp, nil
}

func (s *PaymentService) prepareSubscriptionInstallment(ctx context.Context, req CreateOrderRequest, plan *dbent.SubscriptionPlan, cfg *PaymentConfig, currency string) (*subscriptionInstallment, error) {
	_, fullPay, err := calculateCreateOrderPayAmountForOrderType(plan.Price, cfg.RechargeFeeRate, currency, payment.OrderTypeSubscription, cfg.SubscriptionUSDToCNYRate)
	if err != nil {
		return nil, err
	}
	if plan.FixedPriceCny > 0 {
		if currency != "CNY" {
			return nil, infraerrors.BadRequest("PAYMENT_SESSION_CURRENCY", "this subscription must be paid in CNY")
		}
		fullPay = plan.FixedPriceCny
	}
	result := &subscriptionInstallment{Target: fullPay, BaseAmount: plan.Price, Currency: currency, Number: 1}
	if req.PaymentSessionID > 0 {
		session, err := s.entClient.PaymentSession.Get(ctx, req.PaymentSessionID)
		if err != nil || session.UserID != req.UserID || session.PlanID != plan.ID {
			return nil, infraerrors.BadRequest("INVALID_PAYMENT_SESSION", "payment session does not belong to this subscription")
		}
		if session.Status != "PENDING" && session.Status != "ALLOCATION_FAILED" {
			return nil, infraerrors.Conflict("PAYMENT_SESSION_CLOSED", "payment session is already complete")
		}
		result.SessionID = session.ID
		result.Target = session.TargetAmount
		result.BaseAmount = session.BaseAmount
		result.Paid = session.PaidAmount
		result.Currency = session.Currency
		count, err := s.entClient.PaymentOrder.Query().Where(paymentorder.PaymentSessionIDEQ(session.ID)).Count(ctx)
		if err != nil {
			return nil, fmt.Errorf("count installment orders: %w", err)
		}
		result.Number = count + 1
	}
	if result.Currency != currency {
		return nil, infraerrors.BadRequest("PAYMENT_SESSION_CURRENCY", "continue using the original payment currency")
	}
	if req.ExpectedTotalCents != nil && *req.ExpectedTotalCents != int64(math.Round(result.Target*100)) {
		return nil, infraerrors.Conflict("QUOTE_CHANGED", "the subscription total changed; review the updated bill before paying")
	}
	result.Remaining = subscriptionInstallmentRemaining(result.Target, result.Paid)
	if result.Remaining <= 0 {
		return nil, infraerrors.Conflict("PAYMENT_SESSION_CLOSED", "payment session is already fully paid")
	}
	cap := subscriptionInstallmentCap
	if cfg.MaxAmount > 0 {
		cap = math.Min(cap, cfg.MaxAmount)
	}
	minimum := cfg.MinAmount
	if s.configService != nil && s.configService.entClient != nil && req.PaymentType != "" {
		limits, limitErr := s.configService.GetAvailableMethodLimits(ctx)
		if limitErr != nil {
			return nil, limitErr
		}
		if method, ok := limits.Methods[NormalizeVisibleMethod(req.PaymentType)]; ok {
			minimum = math.Max(minimum, method.SingleMin)
			if method.SingleMax > 0 {
				cap = math.Min(cap, method.SingleMax)
			}
		}
	}
	schedule := plan.InstallmentScheduleCents
	if result.SessionID > 0 {
		session, e := s.entClient.PaymentSession.Get(ctx, result.SessionID)
		if e != nil {
			return nil, e
		}
		schedule = session.InstallmentScheduleCents
	}
	requested := req.Amount
	if len(schedule) > 0 {
		next, e := scheduledInstallment(schedule, result.Paid)
		if e != nil {
			return nil, e
		}
		if requested > 0 && int64(math.Round(requested*100)) != int64(math.Round(next*100)) {
			return nil, infraerrors.BadRequest("INSTALLMENT_SCHEDULE", "pay the prescribed next installment")
		}
		requested = next
	}
	amount, err := chooseSubscriptionInstallmentWithinLimits(result.Remaining, requested, minimum, cap)
	if err != nil {
		return nil, err
	}

	result.Amount = amount
	return result, nil
}

func subscriptionInstallmentRemaining(target, paid float64) float64 {
	remaining := math.Round((target-paid)*100) / 100
	if remaining < 0 {
		return 0
	}
	return remaining
}

func chooseSubscriptionInstallmentAmount(remaining, requested float64) (float64, error) {
	return chooseSubscriptionInstallmentWithinLimits(remaining, requested, 0, subscriptionInstallmentCap)
}

func chooseSubscriptionInstallmentWithinLimits(remaining, requested, minimum, cap float64) (float64, error) {
	invalid := infraerrors.BadRequest("INVALID_INSTALLMENT_AMOUNT", "choose a valid installment that leaves either zero or at least the minimum payment")
	if remaining <= 0 || math.IsNaN(remaining) || math.IsInf(remaining, 0) || math.IsNaN(requested) || math.IsInf(requested, 0) {
		return 0, invalid
	}
	amount := requested
	if amount <= 0 || amount > cap {
		amount = math.Min(cap, remaining)
		tail := subscriptionInstallmentRemaining(remaining, amount)
		if tail > 0 && tail < minimum {
			amount = remaining - minimum
		}
	}
	amount = math.Round(amount*100) / 100
	if amount <= 0 || amount > cap || amount < minimum || amount > remaining+0.000001 {
		return 0, invalid
	}
	tail := subscriptionInstallmentRemaining(remaining, amount)
	if tail > 0 && tail < minimum {
		return 0, invalid
	}
	return amount, nil
}

func (s *PaymentService) validateOrderInput(ctx context.Context, req CreateOrderRequest, cfg *PaymentConfig) (*dbent.SubscriptionPlan, error) {
	// 订单类型必须走白名单：未知类型会跳过充值开关与倍率计算，履约时却仍按余额到账。
	switch req.OrderType {
	case payment.OrderTypeBalance:
		if cfg.BalanceDisabled {
			return nil, infraerrors.Forbidden("BALANCE_PAYMENT_DISABLED", "balance recharge has been disabled")
		}
	case payment.OrderTypeSubscription:
		return s.validateSubOrder(ctx, req)
	default:
		return nil, infraerrors.BadRequest("INVALID_ORDER_TYPE", "unsupported order type")
	}
	if math.IsNaN(req.Amount) || math.IsInf(req.Amount, 0) || req.Amount <= 0 {
		return nil, infraerrors.BadRequest("INVALID_AMOUNT", "amount must be a positive number")
	}
	if (cfg.MinAmount > 0 && req.Amount < cfg.MinAmount) || (cfg.MaxAmount > 0 && req.Amount > cfg.MaxAmount) {
		return nil, infraerrors.BadRequest("INVALID_AMOUNT", "amount out of range").
			WithMetadata(map[string]string{"min": fmt.Sprintf("%.2f", cfg.MinAmount), "max": fmt.Sprintf("%.2f", cfg.MaxAmount)})
	}
	return nil, nil
}

func (s *PaymentService) validateSubOrder(ctx context.Context, req CreateOrderRequest) (*dbent.SubscriptionPlan, error) {
	if !s.SubscriptionAccessAllowed(ctx, req.UserID) {
		return nil, infraerrors.Forbidden("SUBSCRIPTION_ACCESS_DENIED", "subscription access is not enabled for this account")
	}
	if req.PlanID == 0 {
		return nil, infraerrors.BadRequest("INVALID_INPUT", "subscription order requires a plan")
	}
	plan, err := s.configService.GetPlan(ctx, req.PlanID)
	if err == nil && !s.subscriptionPlanAllowed(ctx, req.UserID, plan) && req.PaymentSessionID == 0 {
		return nil, infraerrors.Forbidden("PLAN_ACCESS_DENIED", "this subscription is not assigned to your account")
	}
	if req.PaymentSessionID > 0 {
		session, sessionErr := s.entClient.PaymentSession.Get(ctx, req.PaymentSessionID)
		if sessionErr != nil || session.UserID != req.UserID || session.PlanID != req.PlanID {
			return nil, infraerrors.BadRequest("INVALID_PAYMENT_SESSION", "payment session does not belong to this account and plan")
		}
		if err != nil && !dbent.IsNotFound(err) {
			return nil, err
		}
		name := session.PlanName
		if name == "" {
			name = "Subscription"
		}
		if session.PlanName == "" && plan != nil {
			name = plan.Name
		}
		plan = &dbent.SubscriptionPlan{ID: session.PlanID, Name: name, Price: session.BaseAmount, GroupID: session.SubscriptionGroupID, ValidityDays: session.SubscriptionDays, ValidityUnit: "day", InstallmentScheduleCents: session.InstallmentScheduleCents}
	} else if err != nil || !plan.ForSale {
		return nil, infraerrors.NotFound("PLAN_NOT_AVAILABLE", "plan not found or not for sale")
	}
	group, err := s.groupRepo.GetByID(ctx, plan.GroupID)
	if err != nil || group.Status != payment.EntityStatusActive {
		return nil, infraerrors.NotFound("GROUP_NOT_FOUND", "subscription group is no longer available")
	}
	if !group.IsSubscriptionType() {
		return nil, infraerrors.BadRequest("GROUP_TYPE_MISMATCH", "group is not a subscription type")
	}
	if req.PaymentSessionID == 0 {
		if err := s.checkActiveSubscriptionPlatform(ctx, req.UserID, group.Platform); err != nil {
			return nil, err
		}
	}
	return plan, nil
}

func (s *PaymentService) createOrderInTx(ctx context.Context, req CreateOrderRequest, user *User, plan *dbent.SubscriptionPlan, cfg *PaymentConfig, orderAmount, limitAmount, feeRate, payAmount, bonusAmount float64, sel *payment.InstanceSelection, installment *subscriptionInstallment) (*dbent.PaymentOrder, error) {
	tx, err := s.entClient.Tx(ctx)
	if err != nil {
		return nil, fmt.Errorf("begin transaction: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if req.OrderType == payment.OrderTypeSubscription {
		if err := lockPaymentUser(ctx, tx.Client(), req.UserID); err != nil {
			return nil, err
		}
		if req.PaymentSessionID == 0 {
			// Old unfinished bills must be resolved explicitly before a fresh buy.
			sessions, err := tx.PaymentSession.Query().Where(paymentsession.UserIDEQ(req.UserID), paymentsession.StatusIn("PENDING", "CANCELLING", "PAID", "ALLOCATION_FAILED")).All(ctx)
			if err != nil {
				return nil, err
			}
			for _, session := range sessions {
				if session.SubscriptionGroupID == plan.GroupID || session.PlanID == plan.ID {
					return nil, infraerrors.Conflict("PAYMENT_SESSION_EXISTS", "resume or cancel the existing subscription payment").WithMetadata(map[string]string{"session_id": strconv.FormatInt(session.ID, 10)})
				}
				legacyGroup, err := tx.Group.Get(ctx, session.SubscriptionGroupID)
				if err != nil && !dbent.IsNotFound(err) {
					return nil, err
				}
				purchaseGroup, err := tx.Group.Get(ctx, plan.GroupID)
				if err != nil && !dbent.IsNotFound(err) {
					return nil, err
				}
				if legacyGroup != nil && purchaseGroup != nil && legacyGroup.Platform == purchaseGroup.Platform {
					return nil, infraerrors.Conflict("PAYMENT_SESSION_EXISTS", "resume or cancel the existing platform payment").WithMetadata(map[string]string{"session_id": strconv.FormatInt(session.ID, 10)})
				}
			}
			if installment != nil {
				return nil, infraerrors.BadRequest("INVALID_PAYMENT_SESSION", "new installment sessions are no longer supported")
			}
			txCtx := dbent.NewTxContext(ctx, tx)
			current, err := tx.SubscriptionPlan.Get(ctx, plan.ID)
			if err != nil || !current.ForSale {
				return nil, infraerrors.NotFound("PLAN_NOT_AVAILABLE", "plan not found or not for sale")
			}
			g, err := s.groupRepo.GetByID(txCtx, current.GroupID)
			if err != nil {
				return nil, err
			}
			if err := s.checkActiveSubscriptionPlatform(txCtx, req.UserID, g.Platform); err != nil {
				return nil, err
			}
			currency := payment.DefaultPaymentCurrency
			if sel != nil {
				currency = paymentProviderConfigCurrency(sel.ProviderKey, sel.Config)
			}
			_, currentPay, err := subscriptionOneTimePayAmount(current, cfg, currency, req.ExpectedTotalCents)
			if err != nil {
				return nil, err
			}
			if currentPay != payAmount || current.Price != orderAmount || current.GroupID != plan.GroupID {
				return nil, infraerrors.Conflict("QUOTE_CHANGED", "the subscription changed; refresh the quote")
			}
			plan = current
		}
	}
	if err := s.checkPendingLimit(ctx, tx, req.UserID, cfg.MaxPendingOrders); err != nil {
		return nil, err
	}
	if err := s.checkDailyLimit(ctx, tx, req.UserID, limitAmount, cfg.DailyLimit); err != nil {
		return nil, err
	}
	tm := cfg.OrderTimeoutMin
	if tm <= 0 {
		tm = defaultOrderTimeoutMin
	}
	exp := time.Now().Add(time.Duration(tm) * time.Minute)
	outTradeNo, err := s.allocateOutTradeNo(ctx, tx)
	if err != nil {
		return nil, err
	}
	providerSnapshot := buildPaymentOrderProviderSnapshot(sel, req)
	var sessionID int64
	installmentNumber := 0
	if installment != nil {
		sessionID = installment.SessionID
		installmentNumber = installment.Number
		if sessionID == 0 || sessionID != req.PaymentSessionID {
			return nil, infraerrors.BadRequest("INVALID_PAYMENT_SESSION", "new installment sessions are no longer supported")
		} else {
			sq := tx.PaymentSession.Query().Where(paymentsession.IDEQ(sessionID), paymentsession.UserIDEQ(req.UserID))
			if paymentAuditDialect(s.entClient) == dialect.Postgres {
				sq.ForUpdate()
			}
			session, err := sq.Only(ctx)
			if err != nil {
				return nil, fmt.Errorf("lock payment session: %w", err)
			}
			if session.Status != "PENDING" || subscriptionInstallmentRemaining(session.TargetAmount, session.PaidAmount) < installment.Amount || session.PaidAmount != installment.Paid {
				return nil, infraerrors.Conflict("PAYMENT_SESSION_CHANGED", "refresh the subscription payment before continuing")
			}
			orders, err := tx.PaymentOrder.Query().Where(paymentorder.PaymentSessionIDEQ(sessionID)).All(ctx)
			if err != nil {
				return nil, fmt.Errorf("check pending installments: %w", err)
			}
			for _, prior := range orders {
				if prior.PaidAt == nil && !prior.ProviderClosed || prior.Status == OrderStatusPaid || prior.Status == OrderStatusRecharging {
					return nil, infraerrors.Conflict("INSTALLMENT_PENDING", "wait for the previous installment to settle before paying again")
				}
			}
		}
	}
	selectedInstanceID := ""
	selectedProviderKey := ""
	if sel != nil {
		selectedInstanceID = strings.TrimSpace(sel.InstanceID)
		selectedProviderKey = strings.TrimSpace(sel.ProviderKey)
	}
	b := tx.PaymentOrder.Create().
		SetUserID(req.UserID).
		SetUserEmail(user.Email).
		SetUserName(user.Username).
		SetNillableUserNotes(psNilIfEmpty(user.Notes)).
		SetAmount(orderAmount).
		SetPayAmount(payAmount).
		SetFeeRate(feeRate).
		SetBonusAmount(bonusAmount).
		SetRechargeCode("").
		SetOutTradeNo(outTradeNo).
		SetPaymentType(req.PaymentType).
		SetPaymentTradeNo("").
		SetOrderType(req.OrderType).
		SetStatus(OrderStatusPending).
		SetExpiresAt(exp).
		SetClientIP(req.ClientIP).
		SetSrcHost(req.SrcHost)
	if req.SrcURL != "" {
		b.SetSrcURL(req.SrcURL)
	}
	if selectedInstanceID != "" {
		b.SetProviderInstanceID(selectedInstanceID)
	}
	if selectedProviderKey != "" {
		b.SetProviderKey(selectedProviderKey)
	}
	if providerSnapshot != nil {
		b.SetProviderSnapshot(providerSnapshot)
	}
	if plan != nil {
		b.SetPlanID(plan.ID).SetSubscriptionGroupID(plan.GroupID).SetSubscriptionDays(psComputeValidityDays(plan.ValidityDays, plan.ValidityUnit))
	}
	if installment != nil {
		session, err := tx.PaymentSession.Get(ctx, sessionID)
		if err != nil {
			return nil, err
		}
		if installment != nil {
			b.SetFailedReason(paymentProviderCreateInProgress)
		}
		b.SetPaymentSessionID(sessionID).SetInstallmentNumber(installmentNumber).
			SetSubscriptionGroupID(session.SubscriptionGroupID).SetSubscriptionDays(session.SubscriptionDays)
	}
	order, err := b.Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("create order: %w", err)
	}
	code, err := newPaymentRechargeCode(order.ID)
	if err != nil {
		return nil, fmt.Errorf("generate recharge code: %w", err)
	}
	order, err = tx.PaymentOrder.UpdateOneID(order.ID).SetRechargeCode(code).Save(ctx)
	if err != nil {
		return nil, fmt.Errorf("set recharge code: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit order transaction: %w", err)
	}
	return order, nil
}

func (s *PaymentService) allocateOutTradeNo(ctx context.Context, tx *dbent.Tx) (string, error) {
	const maxAttempts = 5
	for attempt := 0; attempt < maxAttempts; attempt++ {
		candidate := generateOutTradeNo()
		exists, err := tx.PaymentOrder.Query().Where(paymentorder.OutTradeNo(candidate)).Exist(ctx)
		if err != nil {
			return "", fmt.Errorf("check out_trade_no uniqueness: %w", err)
		}
		if !exists {
			return candidate, nil
		}
	}
	return "", fmt.Errorf("generate unique out_trade_no: exhausted %d attempts", maxAttempts)
}

func (s *PaymentService) checkPendingLimit(ctx context.Context, tx *dbent.Tx, userID int64, max int) error {
	if max <= 0 {
		max = defaultMaxPendingOrders
	}
	c, err := tx.PaymentOrder.Query().Where(paymentorder.UserIDEQ(userID), paymentorder.StatusEQ(OrderStatusPending)).Count(ctx)
	if err != nil {
		return fmt.Errorf("count pending orders: %w", err)
	}
	if c >= max {
		return infraerrors.TooManyRequests("TOO_MANY_PENDING", "too_many_pending").
			WithMetadata(map[string]string{"max": strconv.Itoa(max)})
	}
	return nil
}

func buildPaymentOrderProviderSnapshot(sel *payment.InstanceSelection, req CreateOrderRequest) map[string]any {
	if sel == nil {
		return nil
	}

	snapshot := map[string]any{}
	snapshot["schema_version"] = 2

	instanceID := strings.TrimSpace(sel.InstanceID)
	if instanceID != "" {
		snapshot["provider_instance_id"] = instanceID
	}

	providerKey := strings.TrimSpace(sel.ProviderKey)
	if providerKey != "" {
		snapshot["provider_key"] = providerKey
	}

	paymentMode := strings.TrimSpace(sel.PaymentMode)
	if paymentMode != "" {
		snapshot["payment_mode"] = paymentMode
	}

	if providerKey == payment.TypeWxpay {
		if merchantAppID := paymentOrderSnapshotWxpayAppID(sel, req); merchantAppID != "" {
			snapshot["merchant_app_id"] = merchantAppID
		}
		if merchantID := strings.TrimSpace(sel.Config["mchId"]); merchantID != "" {
			snapshot["merchant_id"] = merchantID
		}
		snapshot["currency"] = payment.DefaultPaymentCurrency
	}
	if providerKey == payment.TypeAlipay {
		if merchantAppID := strings.TrimSpace(sel.Config["appId"]); merchantAppID != "" {
			snapshot["merchant_app_id"] = merchantAppID
		}
	}
	if providerKey == payment.TypeEasyPay {
		if merchantID := strings.TrimSpace(sel.Config["pid"]); merchantID != "" {
			snapshot["merchant_id"] = merchantID
		}
	}
	if providerKey == payment.TypeStripe {
		snapshot["currency"] = paymentProviderConfigCurrency(providerKey, sel.Config)
	}
	if providerKey == payment.TypeAirwallex {
		if accountID := strings.TrimSpace(sel.Config["accountId"]); accountID != "" {
			snapshot["merchant_id"] = accountID
		}
		snapshot["currency"] = paymentProviderConfigCurrency(providerKey, sel.Config)
	}

	if len(snapshot) == 1 {
		return nil
	}
	return snapshot
}

func paymentOrderSnapshotWxpayAppID(sel *payment.InstanceSelection, req CreateOrderRequest) string {
	if sel == nil || strings.TrimSpace(sel.ProviderKey) != payment.TypeWxpay {
		return ""
	}
	if strings.TrimSpace(req.OpenID) != "" {
		return strings.TrimSpace(provider.ResolveWxpayJSAPIAppID(sel.Config))
	}
	return strings.TrimSpace(sel.Config["appId"])
}

func (s *PaymentService) checkDailyLimit(ctx context.Context, tx *dbent.Tx, userID int64, amount, limit float64) error {
	if limit <= 0 {
		return nil
	}
	ts := psStartOfDayUTC(time.Now())
	orders, err := tx.PaymentOrder.Query().Where(paymentorder.UserIDEQ(userID), paymentorder.StatusIn(OrderStatusPaid, OrderStatusRecharging, OrderStatusCompleted), paymentorder.PaidAtGTE(ts)).All(ctx)
	if err != nil {
		return fmt.Errorf("query daily usage: %w", err)
	}
	var used float64
	for _, o := range orders {
		if o.OrderType == payment.OrderTypeBalance {
			used += o.PayAmount
			continue
		}
		used += o.Amount
	}
	if used+amount > limit {
		return infraerrors.TooManyRequests("DAILY_LIMIT_EXCEEDED", "daily_limit_exceeded").
			WithMetadata(map[string]string{"remaining": fmt.Sprintf("%.2f", math.Max(0, limit-used))})
	}
	return nil
}

func (s *PaymentService) selectCreateOrderInstance(ctx context.Context, req CreateOrderRequest, cfg *PaymentConfig, payAmount float64) (*payment.InstanceSelection, error) {
	selectCtx, err := s.prepareCreateOrderSelectionContext(ctx, req)
	if err != nil {
		return nil, err
	}
	sel, err := s.loadBalancer.SelectInstance(selectCtx, "", req.PaymentType, payment.Strategy(cfg.LoadBalanceStrategy), payAmount)
	if err != nil {
		return nil, infraerrors.ServiceUnavailable("PAYMENT_GATEWAY_ERROR", "method_not_configured").
			WithMetadata(map[string]string{"payment_type": req.PaymentType})
	}
	if sel == nil {
		return nil, infraerrors.TooManyRequests("NO_AVAILABLE_INSTANCE", "no_available_instance")
	}
	return sel, nil
}

func (s *PaymentService) prepareCreateOrderSelectionContext(ctx context.Context, req CreateOrderRequest) (context.Context, error) {
	if !requestNeedsWeChatJSAPICompatibility(req) {
		return ctx, nil
	}
	if !s.usesOfficialWxpayVisibleMethod(ctx) {
		return ctx, nil
	}
	expectedAppID, _, err := s.getWeChatPaymentOAuthCredential(ctx)
	if err != nil {
		return nil, err
	}
	return payment.WithWxpayJSAPIAppID(ctx, expectedAppID), nil
}

func requestNeedsWeChatJSAPICompatibility(req CreateOrderRequest) bool {
	if payment.GetBasePaymentType(req.PaymentType) != payment.TypeWxpay {
		return false
	}
	return req.IsWeChatBrowser || strings.TrimSpace(req.OpenID) != ""
}

func (s *PaymentService) usesOfficialWxpayVisibleMethod(ctx context.Context) bool {
	if s == nil || s.configService == nil {
		return false
	}
	inst, err := s.configService.resolveEnabledVisibleMethodInstance(ctx, payment.TypeWxpay)
	if err != nil {
		return false
	}
	if inst == nil {
		return false
	}
	return inst.ProviderKey == payment.TypeWxpay
}

func (s *PaymentService) invokeProvider(ctx context.Context, order *dbent.PaymentOrder, req CreateOrderRequest, cfg *PaymentConfig, limitAmount float64, payAmountStr string, payAmount float64, plan *dbent.SubscriptionPlan, sel *payment.InstanceSelection) (*CreateOrderResponse, error) {
	prov, err := provider.CreateProvider(sel.ProviderKey, sel.InstanceID, sel.Config)
	if err != nil {
		slog.Error("[PaymentService] CreateProvider failed", "provider", sel.ProviderKey, "instance", sel.InstanceID, "error", err)
		// If the provider returned a structured ApplicationError (e.g. WXPAY_CONFIG_MISSING_KEY),
		// pass it through with provider context added to metadata. Otherwise wrap as PAYMENT_PROVIDER_MISCONFIGURED.
		if appErr := new(infraerrors.ApplicationError); errors.As(err, &appErr) {
			md := map[string]string{"provider": sel.ProviderKey, "instance_id": sel.InstanceID}
			for k, v := range appErr.Metadata {
				md[k] = v
			}
			return nil, appErr.WithMetadata(md)
		}
		return nil, infraerrors.ServiceUnavailable("PAYMENT_PROVIDER_MISCONFIGURED", "provider_misconfigured").
			WithMetadata(map[string]string{"provider": sel.ProviderKey, "instance_id": sel.InstanceID})
	}
	subject := s.buildPaymentSubject(plan, limitAmount, cfg, sel)
	outTradeNo := order.OutTradeNo
	canonicalReturnURL, err := CanonicalizeReturnURL(req.ReturnURL, req.SrcHost, req.SrcURL)
	if err != nil {
		return nil, err
	}
	resumeToken := ""
	if resume := s.paymentResume(); resume != nil {
		if canonicalReturnURL != "" && resume.isSigningConfigured() {
			resumeToken, err = resume.CreateToken(ResumeTokenClaims{
				OrderID:            order.ID,
				UserID:             order.UserID,
				ProviderInstanceID: sel.InstanceID,
				ProviderKey:        sel.ProviderKey,
				PaymentType:        req.PaymentType,
				CanonicalReturnURL: canonicalReturnURL,
			})
			if err != nil {
				return nil, fmt.Errorf("create payment resume token: %w", err)
			}
		}
	}
	providerReturnURL, err := buildPaymentReturnURL(canonicalReturnURL, order.ID, outTradeNo, resumeToken)
	if err != nil {
		return nil, err
	}
	providerReq := buildProviderCreatePaymentRequest(CreateOrderRequest{
		PaymentType: req.PaymentType,
		OpenID:      req.OpenID,
		ClientIP:    req.ClientIP,
		IsMobile:    req.IsMobile,
		ReturnURL:   providerReturnURL,
	}, sel, outTradeNo, payAmountStr, subject)
	providerReq.AlipayMobilePrecreate = shouldUseAlipayMobilePrecreate(req, cfg, sel)
	finishProviderCall := servertiming.ObserveDependency(ctx, "payment")
	pr, err := prov.CreatePayment(ctx, providerReq)
	finishProviderCall()
	if err != nil {
		slog.Error("[PaymentService] CreatePayment failed", "provider", sel.ProviderKey, "instance", sel.InstanceID, "error", err)
		if appErr := new(infraerrors.ApplicationError); errors.As(err, &appErr) {
			return nil, appErr
		}
		return nil, classifyCreatePaymentError(req, sel.ProviderKey, err)
	}
	if pr == nil {
		return nil, infraerrors.ServiceUnavailable("PAYMENT_GATEWAY_ERROR", "empty provider response")
	}
	sanitizeCreatePaymentResponseDetails(pr)
	if order.PaymentSessionID != nil {
		// The create fence may have timed out while an upstream request was
		// outstanding. Do not publish a fresh payable link on a closing bill.
		tx, err := s.entClient.Tx(ctx)
		if err != nil {
			return nil, err
		}
		defer func() { _ = tx.Rollback() }()
		if err := lockPaymentUser(ctx, tx.Client(), order.UserID); err != nil {
			return nil, err
		}
		session, err := tx.PaymentSession.Get(ctx, *order.PaymentSessionID)
		if err != nil {
			return nil, err
		}
		if session.Status == paymentSessionCancelled || session.Status == paymentSessionCancelling {
			return nil, paymentClosureUnknown(session.ID, order.ID, "create-after-cancel", nil)
		}
		if _, err := tx.PaymentOrder.UpdateOneID(order.ID).SetNillablePaymentTradeNo(psNilIfEmpty(pr.TradeNo)).SetNillablePayURL(psNilIfEmpty(pr.PayURL)).SetNillableQrCode(psNilIfEmpty(pr.QRCode)).ClearFailedReason().Save(ctx); err != nil {
			return nil, err
		}
		if err := tx.Commit(); err != nil {
			return nil, err
		}
	} else {
		_, err = s.entClient.PaymentOrder.UpdateOneID(order.ID).
			SetNillablePaymentTradeNo(psNilIfEmpty(pr.TradeNo)).
			SetNillablePayURL(psNilIfEmpty(pr.PayURL)).
			SetNillableQrCode(psNilIfEmpty(pr.QRCode)).
			SetNillableProviderInstanceID(psNilIfEmpty(sel.InstanceID)).
			SetNillableProviderKey(psNilIfEmpty(sel.ProviderKey)).
			ClearFailedReason().
			Save(ctx)
		if err != nil {
			return nil, fmt.Errorf("update order with payment details: %w", err)
		}
	}
	s.writeAuditLog(ctx, order.ID, "ORDER_CREATED", fmt.Sprintf("user:%d", req.UserID), map[string]any{
		"paymentAmount":  req.Amount,
		"creditedAmount": order.Amount,
		"bonusAmount":    order.BonusAmount,
		"payAmount":      order.PayAmount,
		"paymentType":    req.PaymentType,
		"orderType":      req.OrderType,
		"paymentSource":  NormalizePaymentSource(req.PaymentSource),
	})
	resultType := pr.ResultType
	if resultType == "" {
		resultType = payment.CreatePaymentResultOrderCreated
	}
	resp := buildCreateOrderResponse(order, req, payAmount, sel, pr, resultType)
	resp.ResumeToken = resumeToken
	resp.AlipayMobilePrecreateDeepLink = providerReq.AlipayMobilePrecreate && strings.TrimSpace(pr.QRCode) != ""
	return resp, nil
}

func shouldUseAlipayMobilePrecreate(req CreateOrderRequest, cfg *PaymentConfig, sel *payment.InstanceSelection) bool {
	return cfg != nil &&
		cfg.AlipayMobilePrecreateDeepLink &&
		req.IsMobile &&
		sel != nil &&
		strings.EqualFold(strings.TrimSpace(sel.ProviderKey), payment.TypeAlipay)
}

func sanitizeCreatePaymentResponseDetails(pr *payment.CreatePaymentResponse) {
	if pr == nil {
		return
	}
	pr.TradeNo = removePostgresTextNUL(pr.TradeNo)
	pr.PayURL = removePostgresTextNUL(pr.PayURL)
	pr.QRCode = removePostgresTextNUL(pr.QRCode)
}

func removePostgresTextNUL(value string) string {
	if !strings.ContainsRune(value, 0) {
		return value
	}
	return strings.ReplaceAll(value, "\x00", "")
}

func buildProviderCreatePaymentRequest(req CreateOrderRequest, sel *payment.InstanceSelection, orderID, amount, subject string) payment.CreatePaymentRequest {
	return payment.CreatePaymentRequest{
		OrderID:            orderID,
		Amount:             amount,
		PaymentType:        req.PaymentType,
		Subject:            subject,
		ReturnURL:          req.ReturnURL,
		OpenID:             strings.TrimSpace(req.OpenID),
		ClientIP:           req.ClientIP,
		IsMobile:           req.IsMobile,
		InstanceSubMethods: selectedInstanceSupportedTypes(sel),
	}
}

func selectedInstanceSupportedTypes(sel *payment.InstanceSelection) string {
	if sel == nil {
		return ""
	}
	return sel.SupportedTypes
}

// paymentSubjectBrand names the site in default payment subjects. It is the
// site brand without the "_>" symbols, which some payment providers reject or
// re-escape in order subjects.
const paymentSubjectBrand = "AG"

func (s *PaymentService) buildPaymentSubject(plan *dbent.SubscriptionPlan, limitAmount float64, cfg *PaymentConfig, sel *payment.InstanceSelection) string {
	if plan != nil {
		productName := plan.ProductName
		if productName == "" {
			productName = paymentSubjectBrand + " Subscription " + plan.Name
		}
		return applyPaymentProductNameAffix(productName, cfg)
	}
	currency := payment.DefaultPaymentCurrency
	if sel != nil {
		currency = paymentProviderConfigCurrency(sel.ProviderKey, sel.Config)
	}
	amountStr := payment.FormatAmountForCurrency(limitAmount, currency)
	if hasPaymentProductNameAffix(cfg) {
		return applyPaymentProductNameAffix(amountStr, cfg)
	}
	return paymentSubjectBrand + " " + amountStr + " " + currency
}

func hasPaymentProductNameAffix(cfg *PaymentConfig) bool {
	if cfg == nil {
		return false
	}
	pf := strings.TrimSpace(cfg.ProductNamePrefix)
	sf := strings.TrimSpace(cfg.ProductNameSuffix)
	return pf != "" || sf != ""
}

func applyPaymentProductNameAffix(productName string, cfg *PaymentConfig) string {
	if !hasPaymentProductNameAffix(cfg) {
		return productName
	}
	pf := strings.TrimSpace(cfg.ProductNamePrefix)
	sf := strings.TrimSpace(cfg.ProductNameSuffix)
	return strings.TrimSpace(pf + " " + productName + " " + sf)
}

func (s *PaymentService) maybeBuildWeChatOAuthRequiredResponse(ctx context.Context, req CreateOrderRequest, amount, payAmount, feeRate float64) (*CreateOrderResponse, error) {
	return s.maybeBuildWeChatOAuthRequiredResponseForSelection(ctx, req, amount, payAmount, feeRate, nil)
}

func (s *PaymentService) maybeBuildWeChatOAuthRequiredResponseForSelection(ctx context.Context, req CreateOrderRequest, amount, payAmount, feeRate float64, sel *payment.InstanceSelection) (*CreateOrderResponse, error) {
	if sel != nil && sel.ProviderKey != "" && sel.ProviderKey != payment.TypeWxpay {
		return nil, nil
	}
	if strings.TrimSpace(req.OpenID) != "" || !req.IsWeChatBrowser || payment.GetBasePaymentType(req.PaymentType) != payment.TypeWxpay {
		return nil, nil
	}
	return s.buildWeChatOAuthRequiredResponse(ctx, req, amount, payAmount, feeRate)
}

func (s *PaymentService) buildWeChatOAuthRequiredResponse(ctx context.Context, req CreateOrderRequest, amount, payAmount, feeRate float64) (*CreateOrderResponse, error) {
	appID, _, err := s.getWeChatPaymentOAuthCredential(ctx)
	if err != nil {
		return nil, err
	}
	if err := s.paymentResume().ensureSigningKey(); err != nil {
		return nil, err
	}

	authorizeURL, err := buildWeChatPaymentOAuthStartURL(req, "snsapi_base")
	if err != nil {
		return nil, err
	}

	return &CreateOrderResponse{
		Amount:      amount,
		PayAmount:   payAmount,
		FeeRate:     feeRate,
		ResultType:  payment.CreatePaymentResultOAuthRequired,
		PaymentType: req.PaymentType,
		OAuth: &payment.WechatOAuthInfo{
			AuthorizeURL: authorizeURL,
			AppID:        appID,
			Scope:        "snsapi_base",
			RedirectURL:  "/auth/wechat/payment/callback",
		},
	}, nil
}

func (s *PaymentService) validateSelectedCreateOrderInstance(ctx context.Context, req CreateOrderRequest, sel *payment.InstanceSelection) error {
	if !requiresWeChatJSAPICompatibleSelection(req, sel) {
		return nil
	}
	expectedAppID, _, err := s.getWeChatPaymentOAuthCredential(ctx)
	if err != nil {
		return err
	}
	selectedAppID := provider.ResolveWxpayJSAPIAppID(sel.Config)
	if selectedAppID == "" || selectedAppID != expectedAppID {
		return infraerrors.TooManyRequests("NO_AVAILABLE_INSTANCE", "selected payment instance is not compatible with the current WeChat OAuth app")
	}
	return nil
}

func calculateCreateOrderPayAmount(limitAmount, feeRate float64, currency string) (string, float64, error) {
	if err := validateCreateOrderAmountCurrency(limitAmount, currency); err != nil {
		return "", 0, err
	}
	payAmountStr := payment.CalculatePayAmountForCurrency(limitAmount, feeRate, currency)
	if _, err := payment.AmountToMinorUnit(payAmountStr, currency); err != nil {
		return "", 0, infraerrors.BadRequest("INVALID_AMOUNT", err.Error()).
			WithMetadata(map[string]string{"currency": currency})
	}
	payAmount, err := strconv.ParseFloat(payAmountStr, 64)
	if err != nil {
		return "", 0, infraerrors.BadRequest("INVALID_AMOUNT", "invalid payment amount").
			WithMetadata(map[string]string{"currency": currency})
	}
	return payAmountStr, payAmount, nil
}

func calculateCreateOrderPayAmountForOrderType(limitAmount, feeRate float64, currency, orderType string, usdToCnyRate float64) (string, float64, error) {
	paymentAmount := limitAmount
	if orderType == payment.OrderTypeSubscription {
		paymentAmount = calculateSubscriptionGatewayBaseAmount(limitAmount, usdToCnyRate, currency)
	}
	return calculateCreateOrderPayAmount(paymentAmount, feeRate, currency)
}

// calculateSubscriptionGatewayBaseAmount 计算订阅订单的网关扣款基数。
// 换算是显式 opt-in：仅当管理员配置了订阅汇率（rate > 0，1 USD = rate CNY）
// 且网关币种为 CNY 时，按 price × rate 换算；未配置时保持 price 直付的存量行为。
func calculateSubscriptionGatewayBaseAmount(amount, usdToCnyRate float64, currency string) float64 {
	rate := normalizeSubscriptionUSDToCNYRate(usdToCnyRate)
	if rate <= 0 || currency != payment.DefaultPaymentCurrency {
		return amount
	}
	return decimal.NewFromFloat(amount).
		Mul(decimal.NewFromFloat(rate)).
		Round(int32(payment.CurrencyMaxFractionDigits(currency))).
		InexactFloat64()
}

func validateCreateOrderAmountCurrency(amount float64, currency string) error {
	amountStr := strconv.FormatFloat(amount, 'f', -1, 64)
	if _, err := payment.AmountToMinorUnit(amountStr, currency); err != nil {
		return infraerrors.BadRequest("INVALID_AMOUNT", err.Error()).
			WithMetadata(map[string]string{"currency": currency})
	}
	return nil
}

func validateSelectedCreateOrderAmountCurrency(payAmount string, sel *payment.InstanceSelection) error {
	if sel == nil {
		return nil
	}
	currency := paymentProviderConfigCurrency(sel.ProviderKey, sel.Config)
	if _, err := payment.AmountToMinorUnit(payAmount, currency); err != nil {
		return infraerrors.BadRequest("INVALID_AMOUNT", err.Error()).
			WithMetadata(map[string]string{"currency": currency})
	}
	return nil
}

func requiresWeChatJSAPICompatibleSelection(req CreateOrderRequest, sel *payment.InstanceSelection) bool {
	if sel == nil || sel.ProviderKey != payment.TypeWxpay || payment.GetBasePaymentType(req.PaymentType) != payment.TypeWxpay {
		return false
	}
	return req.IsWeChatBrowser || strings.TrimSpace(req.OpenID) != ""
}

func (s *PaymentService) getWeChatPaymentOAuthCredential(ctx context.Context) (string, string, error) {
	if s == nil || s.configService == nil || s.configService.settingRepo == nil {
		return "", "", infraerrors.ServiceUnavailable(
			"WECHAT_PAYMENT_MP_NOT_CONFIGURED",
			"wechat in-app payment requires a complete WeChat MP OAuth credential",
		)
	}
	cfg, err := (&SettingService{settingRepo: s.configService.settingRepo}).GetWeChatConnectOAuthConfig(ctx)
	appID := strings.TrimSpace(cfg.AppIDForMode("mp"))
	appSecret := strings.TrimSpace(cfg.AppSecretForMode("mp"))
	if err != nil || !cfg.SupportsMode("mp") || appID == "" || appSecret == "" {
		return "", "", infraerrors.ServiceUnavailable(
			"WECHAT_PAYMENT_MP_NOT_CONFIGURED",
			"wechat in-app payment requires a complete WeChat MP OAuth credential",
		)
	}
	return appID, appSecret, nil
}

func classifyCreatePaymentError(req CreateOrderRequest, providerKey string, err error) error {
	if err == nil {
		return nil
	}
	if providerKey == payment.TypeWxpay &&
		payment.GetBasePaymentType(req.PaymentType) == payment.TypeWxpay &&
		strings.Contains(err.Error(), "wxpay h5 payments are not authorized for this merchant") {
		return infraerrors.ServiceUnavailable(
			"WECHAT_H5_NOT_AUTHORIZED",
			"wechat h5 payment is not available for this merchant",
		).WithMetadata(map[string]string{
			"action": "open_in_wechat_or_scan_qr",
		})
	}
	return infraerrors.ServiceUnavailable("PAYMENT_GATEWAY_ERROR", fmt.Sprintf("payment gateway error: %s", err.Error()))
}

func buildCreateOrderResponse(order *dbent.PaymentOrder, req CreateOrderRequest, payAmount float64, sel *payment.InstanceSelection, pr *payment.CreatePaymentResponse, resultType payment.CreatePaymentResultType) *CreateOrderResponse {
	return &CreateOrderResponse{
		OrderID:      order.ID,
		Amount:       order.Amount,
		PayAmount:    payAmount,
		FeeRate:      order.FeeRate,
		BonusAmount:  order.BonusAmount,
		Status:       OrderStatusPending,
		ResultType:   resultType,
		PaymentType:  req.PaymentType,
		OutTradeNo:   order.OutTradeNo,
		PayURL:       pr.PayURL,
		QRCode:       pr.QRCode,
		ClientSecret: pr.ClientSecret,
		IntentID:     pr.IntentID,
		Currency:     pr.Currency,
		CountryCode:  pr.CountryCode,
		PaymentEnv:   pr.PaymentEnv,
		OAuth:        pr.OAuth,
		JSAPI:        pr.JSAPI,
		JSAPIPayload: pr.JSAPI,
		ExpiresAt:    order.ExpiresAt,
		PaymentMode:  sel.PaymentMode,
	}
}

func buildWeChatPaymentOAuthStartURL(req CreateOrderRequest, scope string) (string, error) {
	u, err := url.Parse("/api/v1/auth/oauth/wechat/payment/start")
	if err != nil {
		return "", fmt.Errorf("build wechat payment oauth start url: %w", err)
	}
	q := u.Query()
	q.Set("payment_type", strings.TrimSpace(req.PaymentType))
	if req.Amount > 0 {
		q.Set("amount", strconv.FormatFloat(req.Amount, 'f', -1, 64))
	}
	if orderType := strings.TrimSpace(req.OrderType); orderType != "" {
		q.Set("order_type", orderType)
	}
	if req.PlanID > 0 {
		q.Set("plan_id", strconv.FormatInt(req.PlanID, 10))
	}
	if scope = strings.TrimSpace(scope); scope != "" {
		q.Set("scope", scope)
	}
	if redirectTo := paymentRedirectPathFromURL(req.SrcURL); redirectTo != "" {
		q.Set("redirect", redirectTo)
	}
	u.RawQuery = q.Encode()
	return u.String(), nil
}

func paymentRedirectPathFromURL(rawURL string) string {
	rawURL = strings.TrimSpace(rawURL)
	if rawURL == "" {
		return "/purchase"
	}
	if strings.HasPrefix(rawURL, "/") && !strings.HasPrefix(rawURL, "//") {
		return normalizePaymentRedirectPath(rawURL)
	}
	u, err := url.Parse(rawURL)
	if err != nil {
		return "/purchase"
	}
	path := strings.TrimSpace(u.EscapedPath())
	if path == "" {
		path = strings.TrimSpace(u.Path)
	}
	if path == "" || !strings.HasPrefix(path, "/") || strings.HasPrefix(path, "//") {
		return "/purchase"
	}
	if strings.TrimSpace(u.RawQuery) != "" {
		path += "?" + u.RawQuery
	}
	return normalizePaymentRedirectPath(path)
}

func normalizePaymentRedirectPath(path string) string {
	path = strings.TrimSpace(path)
	if path == "" {
		return "/purchase"
	}
	if path == "/payment" {
		return "/purchase"
	}
	if strings.HasPrefix(path, "/payment?") {
		return "/purchase" + strings.TrimPrefix(path, "/payment")
	}
	return path
}

// --- Order Queries ---

func (s *PaymentService) GetOrder(ctx context.Context, orderID, userID int64) (*dbent.PaymentOrder, error) {
	o, err := s.entClient.PaymentOrder.Get(ctx, orderID)
	if err != nil {
		return nil, infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	if o.UserID != userID {
		return nil, infraerrors.Forbidden("FORBIDDEN", "no permission for this order")
	}
	return o, nil
}

func (s *PaymentService) GetOrderByID(ctx context.Context, orderID int64) (*dbent.PaymentOrder, error) {
	o, err := s.entClient.PaymentOrder.Get(ctx, orderID)
	if err != nil {
		return nil, infraerrors.NotFound("NOT_FOUND", "order not found")
	}
	return o, nil
}

func (s *PaymentService) GetUserOrders(ctx context.Context, userID int64, p OrderListParams) ([]*dbent.PaymentOrder, int, error) {
	q := s.entClient.PaymentOrder.Query().Where(paymentorder.UserIDEQ(userID))
	if p.Status != "" {
		q = q.Where(paymentorder.StatusEQ(p.Status))
	}
	if p.OrderType != "" {
		q = q.Where(paymentorder.OrderTypeEQ(p.OrderType))
	}
	if p.PaymentType != "" {
		q = q.Where(paymentorder.PaymentTypeEQ(p.PaymentType))
	}
	total, err := q.Clone().Count(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("count user orders: %w", err)
	}
	ps, pg := applyPagination(p.PageSize, p.Page)
	orders, err := q.Order(dbent.Desc(paymentorder.FieldCreatedAt)).Limit(ps).Offset((pg - 1) * ps).All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("query user orders: %w", err)
	}
	return orders, total, nil
}

// AdminListOrders returns a paginated list of orders. If userID > 0, filters by user.
func (s *PaymentService) AdminListOrders(ctx context.Context, userID int64, p OrderListParams) ([]*dbent.PaymentOrder, int, error) {
	q := s.entClient.PaymentOrder.Query()
	if userID > 0 {
		q = q.Where(paymentorder.UserIDEQ(userID))
	}
	if p.Status != "" {
		q = q.Where(paymentorder.StatusEQ(p.Status))
	}
	if p.OrderType != "" {
		q = q.Where(paymentorder.OrderTypeEQ(p.OrderType))
	}
	if p.PaymentType != "" {
		q = q.Where(paymentorder.PaymentTypeEQ(p.PaymentType))
	}
	if p.Keyword != "" {
		q = q.Where(paymentorder.Or(
			paymentorder.OutTradeNoContainsFold(p.Keyword),
			paymentorder.UserEmailContainsFold(p.Keyword),
			paymentorder.UserNameContainsFold(p.Keyword),
		))
	}
	total, err := q.Clone().Count(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("count admin orders: %w", err)
	}
	ps, pg := applyPagination(p.PageSize, p.Page)
	orders, err := q.Order(dbent.Desc(paymentorder.FieldCreatedAt)).Limit(ps).Offset((pg - 1) * ps).All(ctx)
	if err != nil {
		return nil, 0, fmt.Errorf("query admin orders: %w", err)
	}
	return orders, total, nil
}

// A prescribed schedule is immutable once a bill starts. Confirmed payments must
// end exactly at a schedule boundary before the next installment is offered.
func scheduledInstallment(schedule []int64, paid float64) (float64, error) {
	cents := int64(math.Round(paid * 100))
	for _, amount := range schedule {
		if cents == 0 {
			return float64(amount) / 100, nil
		}
		cents -= amount
		if cents < 0 {
			break
		}
	}
	return 0, infraerrors.Conflict("INSTALLMENT_SCHEDULE_CHANGED", "payment totals require review before continuing")
}
