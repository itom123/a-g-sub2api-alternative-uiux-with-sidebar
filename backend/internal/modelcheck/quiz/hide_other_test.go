//go:build !windows

package quiz

import "os/exec"

func hideWindow(*exec.Cmd) {}
