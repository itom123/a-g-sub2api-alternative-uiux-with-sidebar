//go:build !windows

package desktop

import "os/exec"

func hideDeliveryCommand(command *exec.Cmd) {}
