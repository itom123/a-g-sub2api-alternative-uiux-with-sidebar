package main

import (
	"context"
	"encoding/json"
	"flag"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	uploadsink "upload-sink"
)

type limitedListener struct {
	net.Listener
	slots chan struct{}
}

type limitedConn struct {
	net.Conn
	once sync.Once
	done func()
}

func (c *limitedConn) Close() error {
	err := c.Conn.Close()
	c.once.Do(c.done)
	return err
}

func (l *limitedListener) Accept() (net.Conn, error) {
	for {
		c, err := l.Listener.Accept()
		if err != nil {
			return nil, err
		}
		select {
		case l.slots <- struct{}{}:
			return &limitedConn{Conn: c, done: func() { <-l.slots }}, nil
		default:
			c.Close()
		}
	}
}

func main() {
	path := flag.String("config", "", "path to configuration file")
	check := flag.Bool("check", false, "validate without listening")
	flag.Parse()
	f, c, err := uploadsink.LoadFile(*path)
	if err != nil {
		log.Print("sink_config_invalid")
		os.Exit(1)
	}
	if *check {
		log.Print("sink_config_valid")
		return
	}
	// The observer receives only the fixed Result struct. No request, header,
	// subject, token, IP, path or payload can reach this encoder.
	var logMu sync.Mutex
	c.Observe = func(r uploadsink.Result) {
		logMu.Lock()
		defer logMu.Unlock()
		_ = json.NewEncoder(os.Stdout).Encode(r)
	}
	sink, _ := uploadsink.New(c) // LoadFile already validated this configuration.
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	srv := &http.Server{Handler: sink, ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout: 5 * time.Second, WriteTimeout: c.AbsoluteTimeout + 5*time.Second,
		MaxHeaderBytes: 8192, ErrorLog: log.New(io.Discard, "", 0),
		BaseContext: func(net.Listener) context.Context { return ctx }}
	listener, err := net.Listen("tcp", f.Listen)
	if err != nil {
		log.Print("sink_listen_failed")
		os.Exit(1)
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		<-ctx.Done()
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if srv.Shutdown(shutdown) != nil {
			srv.Close()
		}
	}()
	err = srv.Serve(&limitedListener{Listener: listener, slots: make(chan struct{}, 16)})
	if err != nil && err != http.ErrServerClosed {
		log.Print("sink_serve_failed")
		stop()
		<-done
		os.Exit(1)
	}
	stop()
	<-done
}
