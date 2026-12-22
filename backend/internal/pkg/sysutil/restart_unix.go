//go:build linux || darwin || freebsd || netbsd || openbsd

package sysutil

import (
	"log"
	"os"
	"runtime"
	"syscall"
	"time"
)

func fallbackRestartService() error {
	if runtime.GOOS != "linux" && runtime.GOOS != "darwin" {
		log.Printf("Unsupervised service restart via exit is only supported on Linux and macOS (current OS: %s)", runtime.GOOS)
		return nil
	}

	log.Println("Initiating unsupervised service restart via graceful SIGTERM...")
	go func() {
		time.Sleep(100 * time.Millisecond)
		if err := syscall.Kill(os.Getpid(), syscall.SIGTERM); err != nil {
			os.Exit(0)
		}
	}()
	return nil
}
