package service

import (
	"context"
	"log/slog"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/timezone"
)

// Daily numbers of the audit: how many checks ran, hit or were lost, how often a provider refused, and how high
// the scores went. They hold no text, user or key, so they show whether the audit works and where a limit
// belongs without keeping anything of a clean request.
const (
	contentModerationDailyDays          = 14
	contentModerationDailyFlushInterval = 30 * time.Second
	contentModerationDailyFlushTimeout  = 2 * time.Second

	contentModerationDailyChecked = "checked"
	contentModerationDailyFlagged = "flagged"
	contentModerationDailyLost    = "lost"
	contentModerationDailyRefused = "refused"
	contentModerationDailyScore   = "score:" // score:<step>:<category>
)

// contentModerationScoreSteps are the scores a category is counted at, lowest first.
var contentModerationScoreSteps = []float64{0.3, 0.5, 0.65, 0.8, 0.9, 0.95}

type ContentModerationDailyCounts struct {
	Date    string `json:"date"`
	Checked int64  `json:"checked"`
	Flagged int64  `json:"flagged"`
	Lost    int64  `json:"lost"`
	Refused int64  `json:"refused"`
}

// ContentModerationScoreReach says how many checks reached each step of ContentModerationRuntimeStatus.ScoreSteps.
type ContentModerationScoreReach struct {
	Category string  `json:"category"`
	Reached  []int64 `json:"reached"`
}

func (s *ContentModerationService) countDaily(field string, n int64) {
	if s == nil || s.hashCache == nil || n <= 0 {
		return
	}
	s.dailyMu.Lock()
	defer s.dailyMu.Unlock()
	s.addDailyLocked(timezone.Now().Format(time.DateOnly), field, n)
}

func (s *ContentModerationService) addDailyLocked(day, field string, n int64) {
	if s.dailyCounts == nil {
		s.dailyCounts = make(map[string]map[string]int64)
	}
	if s.dailyCounts[day] == nil {
		s.dailyCounts[day] = make(map[string]int64)
	}
	s.dailyCounts[day][field] += n
}

func (s *ContentModerationService) countDailyCheck(scores map[string]float64, flagged bool) {
	if s == nil || s.hashCache == nil {
		return
	}
	day := timezone.Now().Format(time.DateOnly)
	s.dailyMu.Lock()
	defer s.dailyMu.Unlock()
	s.addDailyLocked(day, contentModerationDailyChecked, 1)
	if flagged {
		s.addDailyLocked(day, contentModerationDailyFlagged, 1)
	}
	for category, score := range scores {
		for step, limit := range contentModerationScoreSteps {
			if score < limit {
				break
			}
			s.addDailyLocked(day, contentModerationDailyScore+strconv.Itoa(step)+":"+category, 1)
		}
	}
}

func (s *ContentModerationService) dailyCountsWorker() {
	ticker := time.NewTicker(contentModerationDailyFlushInterval)
	defer ticker.Stop()
	for {
		select {
		case <-s.stopCh:
			return // Stop writes the rest once the checks have ended
		case <-ticker.C:
			s.flushDailyCounts(context.Background())
		}
	}
}

// flushDailyCounts writes the collected numbers. What cannot be written is kept for the next time.
func (s *ContentModerationService) flushDailyCounts(ctx context.Context) {
	if s == nil || s.hashCache == nil {
		return
	}
	s.dailyMu.Lock()
	counts := s.dailyCounts
	s.dailyCounts = nil
	s.dailyMu.Unlock()
	if len(counts) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(ctx, contentModerationDailyFlushTimeout)
	defer cancel()
	for day, fields := range counts {
		if err := s.hashCache.AddDailyCounts(ctx, day, fields); err != nil {
			slog.Warn("content_moderation.daily_counts_failed", "error", err)
			s.dailyMu.Lock()
			for field, n := range fields {
				s.addDailyLocked(day, field, n)
			}
			s.dailyMu.Unlock()
		}
	}
}

// dailyStatus reads the last days, newest first, and the scores of all of them together.
func (s *ContentModerationService) dailyStatus(ctx context.Context) ([]ContentModerationDailyCounts, []ContentModerationScoreReach) {
	if s == nil || s.hashCache == nil {
		return []ContentModerationDailyCounts{}, []ContentModerationScoreReach{}
	}
	s.flushDailyCounts(ctx)
	today := timezone.Today()
	days := make([]string, contentModerationDailyDays)
	for i := range days {
		days[i] = today.AddDate(0, 0, -i).Format(time.DateOnly)
	}
	stored, err := s.hashCache.ListDailyCounts(ctx, days)
	if err != nil {
		slog.Warn("content_moderation.daily_counts_read_failed", "error", err)
		return []ContentModerationDailyCounts{}, []ContentModerationScoreReach{}
	}
	daily := make([]ContentModerationDailyCounts, 0, len(days))
	reached := make(map[string][]int64)
	for _, day := range days {
		fields := stored[day]
		if len(fields) == 0 {
			continue
		}
		daily = append(daily, ContentModerationDailyCounts{
			Date:    day,
			Checked: fields[contentModerationDailyChecked],
			Flagged: fields[contentModerationDailyFlagged],
			Lost:    fields[contentModerationDailyLost],
			Refused: fields[contentModerationDailyRefused],
		})
		for field, n := range fields {
			rest, isScore := strings.CutPrefix(field, contentModerationDailyScore)
			if !isScore {
				continue
			}
			number, category, ok := strings.Cut(rest, ":")
			step, err := strconv.Atoi(number)
			if !ok || err != nil || step < 0 || step >= len(contentModerationScoreSteps) {
				continue
			}
			if reached[category] == nil {
				reached[category] = make([]int64, len(contentModerationScoreSteps))
			}
			reached[category][step] += n
		}
	}
	scores := make([]ContentModerationScoreReach, 0, len(reached))
	for category, counts := range reached {
		scores = append(scores, ContentModerationScoreReach{Category: category, Reached: counts})
	}
	sort.Slice(scores, func(i, j int) bool { return scores[i].Category < scores[j].Category })
	return daily, scores
}
