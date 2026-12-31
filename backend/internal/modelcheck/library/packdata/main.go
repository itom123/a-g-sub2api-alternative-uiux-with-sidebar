package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"os"
	"path/filepath"

	"github.com/klauspost/compress/zstd"
)

type packedBank struct {
	BuiltAt string        `json:"built_at"`
	Models  []packedModel `json:"models"`
}

type packedModel struct {
	ID            string   `json:"id"`
	DisplayName   string   `json:"display_name"`
	Family        string   `json:"family"`
	FamilyName    string   `json:"family_name"`
	ResponseCount int      `json:"response_count"`
	Counts        [355]int `json:"counts"`
}

type info struct {
	Commit               string `json:"commit"`
	BuiltAt              string `json:"built_at"`
	BankSHA256           string `json:"bank_sha256"`
	DetectorSHA256       string `json:"detector_sha256"`
	Models               int    `json:"models"`
	Correct              int    `json:"correct"`
	Complete             int    `json:"complete"`
	PackedBankSHA256     string `json:"packed_bank_sha256"`
	PackedDetectorSHA256 string `json:"packed_detector_sha256"`
}

func main() {
	commit := flag.String("commit", "", "upstream commit")
	flag.Parse()
	if flag.NArg() != 2 || *commit == "" {
		fmt.Fprintln(os.Stderr, "usage: packdata [-commit SHA] <dubias checkout> <output directory>")
		os.Exit(2)
	}
	checkout, output := flag.Arg(0), flag.Arg(1)
	bankRaw, err := os.ReadFile(filepath.Join(checkout, "data", "unified_bank.json"))
	if err != nil {
		fatal(err)
	}
	detectorRaw, err := os.ReadFile(filepath.Join(checkout, "data", "shared_detector.bin"))
	if err != nil {
		fatal(err)
	}
	bank, err := buildBank(bankRaw)
	if err != nil {
		fatal(err)
	}
	bankJSON, err := json.Marshal(bank)
	if err != nil {
		fatal(err)
	}
	bankPacked, err := compress(bankJSON)
	if err != nil {
		fatal(err)
	}
	detectorPacked, err := compress(detectorRaw)
	if err != nil {
		fatal(err)
	}
	reportBytes, reportErr := os.ReadFile(filepath.Join(checkout, "holdout", "report", "latest.json"))
	if reportErr != nil && !os.IsNotExist(reportErr) {
		fatal(reportErr)
	}
	var report struct {
		Metrics struct {
			Correct  int `json:"correct_complete_groups"`
			Complete int `json:"complete_groups"`
		} `json:"metrics"`
	}
	if len(reportBytes) > 0 {
		if err := json.Unmarshal(reportBytes, &report); err != nil {
			fatal(err)
		}
	}
	stored := info{Commit: *commit, BuiltAt: bank.BuiltAt, BankSHA256: sha256Hex(bankRaw), DetectorSHA256: sha256Hex(detectorRaw),
		Models: len(bank.Models), Correct: report.Metrics.Correct, Complete: report.Metrics.Complete,
		PackedBankSHA256: sha256Hex(bankPacked), PackedDetectorSHA256: sha256Hex(detectorPacked)}
	infoBytes, err := json.Marshal(stored)
	if err != nil {
		fatal(err)
	}
	if err := os.MkdirAll(output, 0o755); err != nil {
		fatal(err)
	}
	write(filepath.Join(output, "bank.json.zst"), bankPacked)
	write(filepath.Join(output, "detector.bin.zst"), detectorPacked)
	write(filepath.Join(output, "info.json"), infoBytes)
}

func buildBank(raw []byte) (packedBank, error) {
	var source struct {
		BuiltAt string `json:"built_at"`
		Models  []struct {
			ID            string `json:"id"`
			DisplayName   string `json:"display_name"`
			Family        string `json:"family"`
			FamilyName    string `json:"family_name"`
			ResponseCount int    `json:"response_count"`
			Counts        []int  `json:"counts"`
		} `json:"models"`
	}
	if err := json.Unmarshal(raw, &source); err != nil {
		return packedBank{}, err
	}
	if source.BuiltAt == "" || len(source.Models) == 0 {
		return packedBank{}, errors.New("bank has no build or models")
	}
	bank := packedBank{BuiltAt: source.BuiltAt, Models: make([]packedModel, len(source.Models))}
	for i, model := range source.Models {
		if model.ID == "" || len(model.Counts) != 355 {
			return packedBank{}, fmt.Errorf("model %q has invalid counts", model.ID)
		}
		bank.Models[i] = packedModel{ID: model.ID, DisplayName: model.DisplayName, Family: model.Family, FamilyName: model.FamilyName, ResponseCount: model.ResponseCount}
		copy(bank.Models[i].Counts[:], model.Counts)
	}
	return bank, nil
}

func compress(data []byte) ([]byte, error) {
	writer, err := zstd.NewWriter(nil, zstd.WithEncoderLevel(zstd.SpeedBestCompression), zstd.WithEncoderConcurrency(1))
	if err != nil {
		return nil, err
	}
	packed := writer.EncodeAll(data, nil)
	if err := writer.Close(); err != nil {
		return nil, err
	}
	return packed, nil
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func write(path string, data []byte) {
	if err := os.WriteFile(path, data, 0o644); err != nil { //nolint:gosec // a tool of the developers: it writes where they say
		fatal(err)
	}
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}
