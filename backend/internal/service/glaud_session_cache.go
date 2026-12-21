package service

import (
	"context"
	"time"
)

// GlaudSessionCache holds transient login challenges and session-bound admin assurance.
type GlaudSessionCache interface {
	StoreCode(context.Context, string, string, time.Duration) error
	ConsumeCode(context.Context, string, string) (bool, error)
	Claim(context.Context, string, time.Duration) (bool, error)
	Attempts(context.Context, string) (int, error)
	Set(context.Context, string, string, time.Duration) error
	Get(context.Context, string) (string, error)
	Consume(context.Context, string) (string, error)
}
