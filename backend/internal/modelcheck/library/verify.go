package library

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"sort"
	"strings"

	lmfpd "github.com/Wei-Shaw/sub2api/third_party/dubias/lmfpd"
)

type Saved struct {
	Label    string
	Accepted []string
	Outputs  []lmfpd.Output
}

type Check struct {
	Name   string
	OK     bool
	Detail string
}

type Report struct {
	OK     bool
	Checks []Check
	Info   Info
}

type analyzeFixture struct {
	Data struct {
		BuiltAt string `json:"built_at"`
	} `json:"data"`
	Cases []struct {
		Name     string          `json:"name"`
		Strict   bool            `json:"strict"`
		Outputs  []lmfpd.Output  `json:"outputs"`
		Expected json.RawMessage `json:"expected"`
	} `json:"cases"`
}

type parseFixture []struct {
	Text    string `json:"text"`
	Numbers []any  `json:"numbers"`
}

type holdoutReport struct {
	Metrics struct {
		Correct  int `json:"correct_complete_groups"`
		Complete int `json:"complete_groups"`
	} `json:"metrics"`
	Groups []struct {
		Model    string `json:"model"`
		Complete bool   `json:"complete"`
		Samples  []struct {
			ID              string `json:"id"`
			SelectedAttempt *int   `json:"selected_attempt"`
		} `json:"samples"`
	} `json:"groups"`
}

type holdoutRecord struct {
	SampleID      string `json:"sample_id"`
	Attempt       int    `json:"attempt"`
	ExpectedCount int    `json:"expected_count"`
	Text          string `json:"text"`
	Status        string `json:"status"`
}

const (
	maxSavedRounds        = 100
	maxConformanceCases   = 10_000
	maxHoldoutBytes       = 16 << 20
	maxHoldoutLines       = 1 << 20
	maxHoldoutGroups      = 10_000
	maxExpectedCount      = 1 << 20
	maxHoldoutReportBytes = 8 << 20
)

func recoverCheck(name string, fn func() (bool, string)) (check Check) {
	check.Name = name
	defer func() {
		if recovered := recover(); recovered != nil {
			check.OK = false
			check.Detail = "verification failed"
		}
	}()
	check.OK, check.Detail = fn()
	return check
}

func Verify(ctx context.Context, f *Files, current *Library, saved []Saved) (*Report, *Library) {
	report := &Report{}
	if f == nil {
		report.Checks = []Check{{Name: "schema", Detail: "files are missing"}}
		return report, nil
	}
	var candidate *Library
	report.Checks = append(report.Checks, recoverCheck("schema", func() (bool, string) {
		if err := ctx.Err(); err != nil {
			return false, "verification canceled"
		}
		var err error
		candidate, err = loadRaw(ctx, f)
		if err != nil {
			return false, "SDK could not load the bank and detector: " + shortError(err)
		}
		missing := make([]string, 0)
		if current != nil {
			for id := range current.Models {
				if !candidate.Has(id) {
					missing = append(missing, id)
				}
			}
		}
		if len(missing) != 0 {
			sort.Strings(missing)
			return false, "missing models: " + strings.Join(missing, ", ")
		}
		return true, fmt.Sprintf("SDK loaded %d models", len(candidate.Models))
	}))
	report.Checks = append(report.Checks, recoverCheck("conformance", func() (bool, string) {
		if candidate == nil {
			return false, "schema check did not load the candidate"
		}
		return runConformance(candidate.Detector, f, ctx)
	}))
	report.Checks = append(report.Checks, recoverCheck("test_set", func() (bool, string) {
		if candidate == nil {
			return false, "schema check did not load the candidate"
		}
		correct, complete, err := scoreHoldout(candidate, f.Holdout, f.HoldoutReport, ctx)
		if err != nil {
			return false, shortError(err)
		}
		report.Info.Correct, report.Info.Complete = correct, complete
		if current == nil || current.Info.Complete == 0 || complete == 0 {
			return true, fmt.Sprintf("%d of %d complete groups", correct, complete)
		}
		currentShare := float64(current.Info.Correct) / float64(current.Info.Complete)
		candidateShare := float64(correct) / float64(complete)
		if candidateShare+0.02 < currentShare {
			return false, fmt.Sprintf("%d of %d complete groups, below the allowed accuracy", correct, complete)
		}
		return true, fmt.Sprintf("%d of %d complete groups", correct, complete)
	}))
	report.Checks = append(report.Checks, recoverCheck("replay", func() (bool, string) {
		if candidate == nil {
			return false, "schema check did not load the candidate"
		}
		if len(saved) > maxSavedRounds {
			return false, "too many saved rounds"
		}
		for _, round := range saved {
			if err := ctx.Err(); err != nil {
				return false, "verification canceled"
			}
			if round.Label == "" || len(round.Outputs) != 3 {
				return false, "saved round is incomplete"
			}
			analysis, err := candidate.Detector.Analyze(round.Outputs, false)
			accepted := make(map[string]bool, len(round.Accepted))
			for _, name := range round.Accepted {
				accepted[name] = true
			}
			if len(accepted) == 0 {
				accepted[round.Label] = true
			}
			nameOK := analysis != nil && (accepted[analysis.PredictionName] || accepted[analysis.Prediction])
			if err != nil || !nameOK || analysis.Probability == nil || *analysis.Probability < .75 {
				return false, "saved round does not match: " + round.Label
			}
		}
		return true, fmt.Sprintf("%d saved rounds matched", len(saved))
	}))
	report.Info.Commit = f.Commit
	if candidate != nil {
		report.Info.BuiltAt = candidate.Info.BuiltAt
		report.Info.Models = len(candidate.Models)
		report.Info.BankSHA256 = sha256Hex(f.Bank)
		report.Info.DetectorSHA256 = sha256Hex(f.Detector)
	}
	report.OK = true
	for _, check := range report.Checks {
		if !check.OK {
			report.OK = false
		}
	}
	if !report.OK {
		return report, candidate
	}
	return report, candidate
}

func shortError(err error) string {
	if err == nil {
		return ""
	}
	return strings.TrimSpace(err.Error())
}

func loadRaw(ctx context.Context, f *Files) (*Library, error) {
	if len(f.Bank) == 0 || len(f.Detector) == 0 {
		return nil, errors.New("bank or detector is empty")
	}
	packed, bank, err := packBank(f.Bank)
	if err != nil {
		return nil, err
	}
	detectorPacked, err := compress(f.Detector)
	if err != nil {
		return nil, err
	}
	info := storedInfo{Info: Info{Commit: f.Commit, BuiltAt: bank.BuiltAt, BankSHA256: sha256Hex(f.Bank), DetectorSHA256: sha256Hex(f.Detector), Models: len(bank.Models)},
		PackedBankSHA256: sha256Hex(packed), PackedDetectorSHA256: sha256Hex(detectorPacked)}
	infoBytes, err := json.Marshal(info)
	if err != nil {
		return nil, err
	}
	return loadPacked(ctx, packed, detectorPacked, infoBytes, "")
}

func runConformance(detector *lmfpd.Detector, f *Files, contexts ...context.Context) (bool, string) {
	ctx := context.Background()
	if len(contexts) > 0 && contexts[0] != nil {
		ctx = contexts[0]
	}
	if err := ctx.Err(); err != nil {
		return false, "verification canceled"
	}
	var parse parseFixture
	if err := json.Unmarshal(f.Parse, &parse); err != nil {
		return false, "parse fixture is invalid"
	}
	if len(parse) == 0 {
		return false, "parse fixture has no cases"
	}
	if len(parse) > maxConformanceCases {
		return false, "parse fixture has too many cases"
	}
	for i, item := range parse {
		if err := ctx.Err(); err != nil {
			return false, "verification canceled"
		}
		actual, err := json.Marshal(lmfpd.ParseNumbers(item.Text))
		if err != nil {
			return false, "parse result could not be encoded"
		}
		var expected any
		var got any
		expectedBytes, err := json.Marshal(item.Numbers)
		if err != nil {
			return false, fmt.Sprintf("parse case %d is invalid", i)
		}
		if err := json.Unmarshal(expectedBytes, &expected); err != nil {
			return false, fmt.Sprintf("parse case %d is invalid", i)
		}
		if err := json.Unmarshal(actual, &got); err != nil || !sameJSON(expected, got) {
			return false, fmt.Sprintf("parse case %d differs", i)
		}
	}
	var analyze analyzeFixture
	if err := json.Unmarshal(f.Analyze, &analyze); err != nil {
		return false, "analyze fixture is invalid"
	}
	if len(analyze.Cases) == 0 {
		return false, "analyze fixture has no cases"
	}
	if len(analyze.Cases) > maxConformanceCases {
		return false, "analyze fixture has too many cases"
	}
	if detector.BuiltAt() != analyze.Data.BuiltAt {
		return false, "analyze fixture uses another data build"
	}
	for i, item := range analyze.Cases {
		if i%64 == 0 {
			if err := ctx.Err(); err != nil {
				return false, "verification canceled"
			}
		}
		actual, err := detector.Analyze(item.Outputs, item.Strict)
		var value any
		if err != nil {
			value = map[string]string{"error": err.Error()}
		} else {
			data, marshalErr := json.Marshal(actual)
			if marshalErr != nil {
				return false, "analyze result could not be encoded"
			}
			if unmarshalErr := json.Unmarshal(data, &value); unmarshalErr != nil {
				return false, "analyze result could not be encoded"
			}
		}
		var expected any
		if err := json.Unmarshal(item.Expected, &expected); err != nil || !sameJSON(expected, value) {
			return false, "analyze case differs: " + item.Name
		}
	}
	return true, fmt.Sprintf("analyze=%d parse=%d", len(analyze.Cases), len(parse))
}

func sameJSON(expected, actual any) bool {
	switch e := expected.(type) {
	case float64:
		a, ok := actual.(float64)
		return ok && math.Abs(e-a) <= 1e-9*math.Max(1, math.Max(math.Abs(e), math.Abs(a)))
	case []any:
		a, ok := actual.([]any)
		if !ok || len(e) != len(a) {
			return false
		}
		for i := range e {
			if !sameJSON(e[i], a[i]) {
				return false
			}
		}
		return true
	case map[string]any:
		a, ok := actual.(map[string]any)
		if !ok || len(e) != len(a) {
			return false
		}
		for key, value := range e {
			other, ok := a[key]
			if !ok || !sameJSON(value, other) {
				return false
			}
		}
		return true
	default:
		return e == actual
	}
}

func scoreHoldout(candidate *Library, samples, reportBytes []byte, contexts ...context.Context) (int, int, error) {
	ctx := context.Background()
	if len(contexts) > 0 && contexts[0] != nil {
		ctx = contexts[0]
	}
	if err := ctx.Err(); err != nil {
		return 0, 0, err
	}
	if len(samples) > maxHoldoutBytes || len(reportBytes) > maxHoldoutReportBytes {
		return 0, 0, errors.New("holdout data is too large")
	}
	var report holdoutReport
	if err := json.Unmarshal(reportBytes, &report); err != nil {
		return 0, 0, err
	}
	if len(report.Groups) == 0 || len(report.Groups) > maxHoldoutGroups {
		return 0, 0, errors.New("holdout report has no groups")
	}
	if report.Metrics.Complete < 0 || report.Metrics.Correct < 0 || report.Metrics.Correct > report.Metrics.Complete {
		return 0, 0, errors.New("holdout report metrics are invalid")
	}
	rows := make(map[string]map[int]holdoutRecord)
	scanner := bufio.NewScanner(bytes.NewReader(samples))
	scanner.Buffer(make([]byte, 64<<10), maxHoldoutLines)
	line := 0
	for scanner.Scan() {
		if line%1024 == 0 {
			if err := ctx.Err(); err != nil {
				return 0, 0, err
			}
		}
		line++
		var row holdoutRecord
		if err := json.Unmarshal(scanner.Bytes(), &row); err != nil {
			return 0, 0, err
		}
		if row.SampleID == "" || row.Attempt < 0 || row.Status == "" {
			return 0, 0, errors.New("holdout sample is invalid")
		}
		if rows[row.SampleID] == nil {
			rows[row.SampleID] = make(map[int]holdoutRecord)
		}
		if _, exists := rows[row.SampleID][row.Attempt]; exists {
			return 0, 0, errors.New("holdout sample is duplicated")
		}
		rows[row.SampleID][row.Attempt] = row
	}
	if err := scanner.Err(); err != nil {
		return 0, 0, err
	}
	correct, complete := 0, 0
	for i, group := range report.Groups {
		if i%64 == 0 {
			if err := ctx.Err(); err != nil {
				return 0, 0, err
			}
		}
		if !group.Complete {
			continue
		}
		if group.Model == "" || len(group.Samples) != 3 {
			return 0, 0, errors.New("holdout complete group is invalid")
		}
		complete++
		outputs := make([]lmfpd.Output, len(group.Samples))
		seen := make(map[string]bool, len(group.Samples))
		for i, sample := range group.Samples {
			if sample.ID == "" || seen[sample.ID] || sample.SelectedAttempt == nil || *sample.SelectedAttempt < 0 {
				return 0, 0, errors.New("holdout complete group has an invalid sample")
			}
			seen[sample.ID] = true
			row, ok := rows[sample.ID][*sample.SelectedAttempt]
			if !ok || row.Status != "accepted" || row.Text == "" || row.ExpectedCount <= 0 || row.ExpectedCount > maxExpectedCount {
				return 0, 0, errors.New("holdout complete group has no accepted sample")
			}
			outputs[i] = lmfpd.Output{Text: row.Text, ExpectedCount: row.ExpectedCount}
		}
		analysis, err := candidate.Detector.Analyze(outputs, false)
		if err == nil && analysis != nil && analysis.Prediction == group.Model {
			correct++
		}
	}
	if report.Metrics.Complete != complete {
		return 0, 0, errors.New("holdout complete-group count differs from report")
	}
	if report.Metrics.Correct != correct {
		return 0, 0, errors.New("holdout correct-group count differs from report")
	}
	return correct, complete, nil
}
