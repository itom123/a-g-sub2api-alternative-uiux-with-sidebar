package library

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	lmfpd "github.com/Wei-Shaw/sub2api/third_party/dubias/lmfpd"
	"github.com/klauspost/compress/zstd"
)

const (
	bankPackedName     = "bank.json.zst"
	detectorPackedName = "detector.bin.zst"
	infoName           = "info.json"
	maxPackedFile      = 64 << 20
	maxBankDecoded     = 64 << 20
	maxDetectorDecoded = 32 << 20
	maxBankModels      = 10_000
	maxInfoFile        = 64 << 10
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

type storedInfo struct {
	Info
	PackedBankSHA256     string `json:"packed_bank_sha256"`
	PackedDetectorSHA256 string `json:"packed_detector_sha256"`
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func compress(data []byte) ([]byte, error) {
	if len(data) == 0 || len(data) > maxPackedFile {
		return nil, errors.New("data is too large to pack")
	}
	writer, err := zstd.NewWriter(nil, zstd.WithEncoderLevel(zstd.SpeedBestCompression), zstd.WithEncoderConcurrency(1))
	if err != nil {
		return nil, err
	}
	packed := writer.EncodeAll(data, nil)
	if err := writer.Close(); err != nil {
		return nil, err
	}
	if len(packed) > maxPackedFile {
		return nil, errors.New("packed data is too large")
	}
	return packed, nil
}

func decompress(data []byte, limits ...int) ([]byte, error) {
	if len(data) == 0 || len(data) > maxPackedFile {
		return nil, errors.New("packed file is too large")
	}
	maxDecoded := maxBankDecoded
	if len(limits) > 1 {
		return nil, errors.New("decoded size limit is invalid")
	}
	if len(limits) == 1 {
		maxDecoded = limits[0]
	}
	if maxDecoded <= 0 {
		return nil, errors.New("decoded size limit is invalid")
	}
	decoder, err := zstd.NewReader(nil, zstd.WithDecoderConcurrency(1), zstd.WithDecoderMaxMemory(uint64(maxDecoded)))
	if err != nil {
		return nil, err
	}
	out, decodeErr := decoder.DecodeAll(data, nil)
	decoder.Close()
	if decodeErr != nil {
		return nil, decodeErr
	}
	return out, nil
}

func packBank(raw []byte) ([]byte, packedBank, error) {
	if len(raw) == 0 || len(raw) > maxPackedFile {
		return nil, packedBank{}, errors.New("bank is too large")
	}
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
		return nil, packedBank{}, fmt.Errorf("decode bank: %w", err)
	}
	if source.BuiltAt == "" || len(source.Models) == 0 || len(source.Models) > maxBankModels {
		return nil, packedBank{}, errors.New("bank has no build or models")
	}
	packed := packedBank{BuiltAt: source.BuiltAt, Models: make([]packedModel, len(source.Models))}
	seen := make(map[string]bool, len(source.Models))
	for i, model := range source.Models {
		if !validModelID(model.ID) || seen[model.ID] || len(model.Counts) != len(packed.Models[0].Counts) || model.ResponseCount < 0 {
			return nil, packedBank{}, fmt.Errorf("model %q has invalid counts", model.ID)
		}
		seen[model.ID] = true
		for _, count := range model.Counts {
			if count < 0 {
				return nil, packedBank{}, fmt.Errorf("model %q has invalid counts", model.ID)
			}
		}
		packed.Models[i] = packedModel{ID: model.ID, DisplayName: model.DisplayName, Family: model.Family,
			FamilyName: model.FamilyName, ResponseCount: model.ResponseCount}
		copy(packed.Models[i].Counts[:], model.Counts)
	}
	plain, err := json.Marshal(packed)
	if err != nil {
		return nil, packedBank{}, err
	}
	compressed, err := compress(plain)
	return compressed, packed, err
}

func packedModels(bank packedBank) map[string]Model {
	models := make(map[string]Model, len(bank.Models))
	for _, model := range bank.Models {
		models[model.ID] = Model{ID: model.ID, Name: model.DisplayName, Family: model.Family,
			FamilyName: model.FamilyName, Replies: model.ResponseCount, Counts: model.Counts}
	}
	return models
}

func readStoredInfo(data []byte) (storedInfo, error) {
	if len(data) == 0 || len(data) > maxInfoFile {
		return storedInfo{}, errors.New("info file is too large")
	}
	var info storedInfo
	if err := json.Unmarshal(data, &info); err != nil {
		return info, fmt.Errorf("decode info: %w", err)
	}
	if validateCommit(info.Commit) != nil || info.BuiltAt == "" || info.Models <= 0 || info.Models > maxBankModels ||
		info.Correct < 0 || info.Complete < 0 || info.Correct > info.Complete ||
		!validSHA256(info.BankSHA256) || !validSHA256(info.DetectorSHA256) ||
		!validSHA256(info.PackedBankSHA256) || !validSHA256(info.PackedDetectorSHA256) {
		return info, errors.New("incomplete info")
	}
	return info, nil
}

func loadPacked(ctx context.Context, bankBytes, detectorBytes, infoBytes []byte, expectedCommit string) (*Library, error) {
	info, err := readStoredInfo(infoBytes)
	if err != nil {
		return nil, err
	}
	if expectedCommit != "" && info.Commit != expectedCommit {
		return nil, errors.New("stored commit differs from directory name")
	}
	if sha256Hex(bankBytes) != info.PackedBankSHA256 || sha256Hex(detectorBytes) != info.PackedDetectorSHA256 {
		return nil, errors.New("packed file checksum mismatch")
	}
	plainBank, err := decompress(bankBytes, maxBankDecoded)
	if err != nil {
		return nil, fmt.Errorf("decode packed bank: %w", err)
	}
	var bank packedBank
	if err := json.Unmarshal(plainBank, &bank); err != nil {
		return nil, fmt.Errorf("decode packed bank json: %w", err)
	}
	if err := validatePackedBank(bank); err != nil {
		return nil, err
	}
	if len(bank.Models) != info.Models {
		return nil, errors.New("stored model count mismatch")
	}
	plainDetector, err := decompress(detectorBytes, maxDetectorDecoded)
	if err != nil {
		return nil, fmt.Errorf("decode packed detector: %w", err)
	}
	dir, err := os.MkdirTemp("", "modelcheck-library-")
	if err != nil {
		return nil, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	localBank := packedBankForSDK(bank)
	localBankBytes, err := json.Marshal(localBank)
	if err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, "unified_bank.json"), localBankBytes, 0o600); err != nil {
		return nil, err
	}
	if err := os.WriteFile(filepath.Join(dir, "shared_detector.bin"), plainDetector, 0o600); err != nil {
		return nil, err
	}
	detector, err := lmfpd.Load(ctx, lmfpd.LoadOptions{Sources: []string{dir}})
	if err != nil {
		return nil, err
	}
	if detector == nil {
		return nil, errors.New("SDK returned no detector")
	}
	if detector.BuiltAt() != bank.BuiltAt || info.BuiltAt != bank.BuiltAt {
		return nil, errors.New("built_at mismatch")
	}
	return &Library{Detector: detector, Info: info.Info, Models: packedModels(bank)}, nil
}

func readBounded(path string, limit int64) (data []byte, err error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer func() {
		closeErr := file.Close()
		if err == nil {
			err = closeErr
		}
	}()
	info, err := file.Stat()
	if err != nil {
		return nil, err
	}
	if info.Size() < 0 || info.Size() > limit {
		return nil, errors.New("file is too large")
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("file is not regular")
	}
	data, err = io.ReadAll(io.LimitReader(file, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errors.New("file is too large")
	}
	return data, nil
}

func validSHA256(value string) bool {
	return len(value) == 64 && strings.Trim(value, "0123456789abcdef") == ""
}

func validModelID(value string) bool {
	return value != "" && len(value) <= 100 && !strings.ContainsFunc(value, func(char rune) bool {
		return char <= ' ' || char > '~'
	})
}

func validatePackedBank(bank packedBank) error {
	if bank.BuiltAt == "" || len(bank.Models) == 0 || len(bank.Models) > maxBankModels {
		return errors.New("stored bank has no build or models")
	}
	seen := make(map[string]bool, len(bank.Models))
	for _, model := range bank.Models {
		if !validModelID(model.ID) || seen[model.ID] || model.ResponseCount < 0 {
			return fmt.Errorf("stored model %q is invalid", model.ID)
		}
		seen[model.ID] = true
		for _, count := range model.Counts {
			if count < 0 {
				return fmt.Errorf("stored model %q has invalid counts", model.ID)
			}
		}
	}
	return nil
}

func packedBankForSDK(bank packedBank) packedBank {
	copyBank := packedBank{BuiltAt: bank.BuiltAt, Models: make([]packedModel, len(bank.Models))}
	copy(copyBank.Models, bank.Models)
	return copyBank
}
