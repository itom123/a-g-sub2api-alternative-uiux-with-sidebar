package modelcheck

import (
	"errors"
	"log/slog"
	"runtime/debug"
)

var errCrashed = errors.New("the check crashed; the server log has the details")

// guard turns a crash into an error. The check runs inside the gateway: a crash in a goroutine of its own, for example in
// the code that scores a reply, would otherwise end the server for every customer.
func guard(log *slog.Logger, do func() error) (err error) {
	defer func() {
		if r := recover(); r != nil {
			log.Error("model_check_panic", "recover", r, "stack", string(debug.Stack()))
			err = errCrashed
		}
	}()
	return do()
}
