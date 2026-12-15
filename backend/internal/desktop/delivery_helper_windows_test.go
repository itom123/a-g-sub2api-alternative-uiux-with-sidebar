//go:build windows

package desktop

import (
	"os/exec"
	"syscall"
)

func hideDeliveryCommand(command *exec.Cmd) {
	command.SysProcAttr = &syscall.SysProcAttr{CreationFlags: 0x08000000, HideWindow: true}
}
