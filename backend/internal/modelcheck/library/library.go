package library

import (
	"context"
	_ "embed"
	"time"

	lmfpd "github.com/Wei-Shaw/sub2api/third_party/dubias/lmfpd"
)

const PinnedCommit = "a83878c97a1f4a99168e02ad1b4f760ea99dde1e"

//go:embed data/bank.json.zst
var embeddedBank []byte

//go:embed data/detector.bin.zst
var embeddedDetector []byte

//go:embed data/info.json
var embeddedInfo []byte

type Info struct {
	Commit         string     `json:"commit"`
	BuiltAt        string     `json:"built_at"`
	BankSHA256     string     `json:"bank_sha256"`
	DetectorSHA256 string     `json:"detector_sha256"`
	Models         int        `json:"models"`
	Correct        int        `json:"correct"`
	Complete       int        `json:"complete"`
	AdoptedAt      *time.Time `json:"adopted_at,omitempty"`
}

type Model struct {
	ID         string   `json:"id"`
	Name       string   `json:"name"`
	Family     string   `json:"family"`
	FamilyName string   `json:"family_name"`
	Replies    int      `json:"replies"`
	Counts     [355]int `json:"counts"`
}

type Library struct {
	Detector *lmfpd.Detector
	Info     Info
	Models   map[string]Model
}

func BuiltIn() (*Library, error) {
	return loadPacked(context.Background(), embeddedBank, embeddedDetector, embeddedInfo, "")
}

func (l *Library) Has(id string) bool {
	if l == nil {
		return false
	}
	_, ok := l.Models[id]
	return ok
}
