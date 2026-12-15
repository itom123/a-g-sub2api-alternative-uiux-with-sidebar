package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/gin-gonic/gin"
	"github.com/redis/go-redis/v9"
)

func deliveryRuntimeCancelKey(id string) string { return "ag:desktop:delivery:v1:cancel:" + digest(id) }

var deliveryPublishScript = redis.NewScript(`
if redis.call('EXISTS',KEYS[2]) == 1 then return -1 end
if redis.call('EXISTS',KEYS[1]) == 1 then return 0 end
redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2])
return 1
`)

func ProvideDeliveryStore(client *dbent.Client) *DeliveryStore {
	s := NewDeliveryStore(client)
	s.enabled = os.Getenv("DESKTOP_DELIVERY_V1_ENABLED") == "1"
	return s
}
func (s *DeliveryStore) Start(b *Broker) {
	s.workerMu.Lock()
	defer s.workerMu.Unlock()
	if s.stop != nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	ready := s.schemaReady(ctx, false)
	cancel()
	if !ready {
		return
	}
	workerCtx, stop := context.WithCancel(context.Background())
	s.stop = stop
	s.done = make(chan struct{})
	go func() {
		defer close(s.done)
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		for {
			cycle, done := context.WithTimeout(workerCtx, 10*time.Second)
			_ = b.SweepDeliveries(cycle)
			done()
			select {
			case <-workerCtx.Done():
				return
			case <-ticker.C:
			}
		}
	}()
}
func (s *DeliveryStore) Stop() {
	if s == nil {
		return
	}
	s.workerMu.Lock()
	stop, done := s.stop, s.done
	s.workerMu.Unlock()
	if stop != nil {
		stop()
		<-done
	}
}
func decodeDelivery(c *gin.Context, prepare bool) (deliveryInput, error) {
	var in deliveryInput
	if c.ContentType() != "application/json" || c.GetHeader("Content-Encoding") != "" {
		return in, deliveryInvalid
	}
	raw, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 2048))
	if err != nil {
		return in, deliveryInvalid
	}
	keys := json.NewDecoder(bytes.NewReader(raw))
	first, err := keys.Token()
	if err != nil || first != json.Delim('{') {
		return in, deliveryInvalid
	}
	seen := map[string]bool{}
	for keys.More() {
		key, err := keys.Token()
		if err != nil {
			return in, deliveryInvalid
		}
		name, ok := key.(string)
		if !ok || seen[name] {
			return in, deliveryInvalid
		}
		seen[name] = true
		var value json.RawMessage
		if keys.Decode(&value) != nil {
			return in, deliveryInvalid
		}
	}
	if _, err = keys.Token(); err != nil {
		return in, deliveryInvalid
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if dec.Decode(&in) != nil || dec.Decode(&struct{}{}) != io.EOF {
		return in, deliveryInvalid
	}
	return in, validateDelivery(in, prepare)
}
func failDelivery(c *gin.Context, err error) {
	var code deliveryCode
	if !errors.As(err, &code) {
		fail(c, err)
		return
	}
	status := http.StatusServiceUnavailable
	switch code {
	case deliveryInvalid:
		status = 400
	case deliveryUnknown:
		status = 404
	case deliveryConflict, deliveryCancelled:
		status = 409
	case deliveryExpired:
		status = 410
	case deliveryLimit:
		status = 429
	}
	c.AbortWithStatusJSON(status, gin.H{"code": status, "reason": code, "message": code})
}
func (b *Broker) DeliveryHTTP(c *gin.Context) {
	operation := c.Param("operation")
	if operation != "prepare" && operation != "status" && operation != "ack" && operation != "cancel" {
		failDelivery(c, deliveryInvalid)
		return
	}
	in, err := decodeDelivery(c, operation == "prepare")
	if err != nil {
		failDelivery(c, err)
		return
	}
	ctx, cancel := context.WithTimeout(c.Request.Context(), 10*time.Second)
	defer cancel()
	var result any
	switch operation {
	case "prepare":
		result, err = b.deliveryPrepare(ctx, in)
	case "status":
		result, err = b.deliveryStatus(ctx, in)
	case "ack":
		result, err = b.deliveryAck(ctx, in)
	case "cancel":
		err = b.deliveryCancel(ctx, in)
		result = gin.H{"version": 1, "delivery_id": in.ID, "phase": "cancelled"}
	}
	if err != nil {
		failDelivery(c, deliverySafe(err))
		return
	}
	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, result)
}
