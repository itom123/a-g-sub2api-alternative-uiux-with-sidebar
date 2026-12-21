// Command glaud-import validates and optionally applies a privately reviewed
// membership manifest. Database configuration is supplied via GLAUD_MIGRATION_DSN.
package main

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/lib/pq"
)

func run() error {
	filename := flag.String("manifest", "", "private reviewed JSON inventory")
	apply := flag.Bool("apply", false, "commit after a successful rehearsal")
	flag.Parse()
	dsn := os.Getenv("GLAUD_MIGRATION_DSN")
	if *filename == "" || dsn == "" {
		return errors.New("supply --manifest and GLAUD_MIGRATION_DSN")
	}
	f, err := os.Open(*filename)
	if err != nil {
		return errors.New("cannot open private manifest")
	}
	defer func() { _ = f.Close() }()
	raw, err := io.ReadAll(io.LimitReader(f, 65537))
	if err != nil || len(raw) > 65536 {
		return errors.New("invalid manifest size")
	}
	reader := json.NewDecoder(bytes.NewReader(raw))
	reader.DisallowUnknownFields()
	var manifest service.GlaudImportManifest
	if err = reader.Decode(&manifest); err != nil {
		return errors.New("invalid manifest JSON")
	}
	if err = reader.Decode(&struct{}{}); err != io.EOF {
		return errors.New("unexpected trailing manifest data")
	}
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		return errors.New("cannot open database")
	}
	defer func() { _ = db.Close() }()
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	if err = db.PingContext(ctx); err != nil {
		return errors.New("cannot connect to migration database")
	}
	receipt, err := service.NewGlaudService(db, nil, nil).ImportMemberships(ctx, manifest, *apply)
	if err != nil {
		var databaseError *pq.Error
		if errors.As(err, &databaseError) {
			return fmt.Errorf("database refused migration (SQLSTATE %s)", databaseError.Code)
		}
		return err
	}
	return json.NewEncoder(os.Stdout).Encode(receipt)
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
