package modelcheck

import (
	"context"
	"fmt"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
)

var outcomeWords = map[fingerprint.Outcome][2]string{
	fingerprint.Similar:      {"相近版本", "similar version"},
	fingerprint.Unconfirmed:  {"未确认", "not confirmed"},
	fingerprint.NotInLibrary: {"不在指纹库", "not in the library"},
	fingerprint.Incomplete:   {"未完成", "not completed"},
}

// tell reports a run that failed or was skipped, and every model that is not a match. A clean run is not worth a message.
func (s *Service) tell(ctx context.Context, r *Run) {
	if r.Account() != 0 {
		s.tellAccount(ctx, r)
		return
	}
	if r.State == Stopped || r.State == Finished && !strange(r) {
		return
	}
	s.Tell(ctx, func(lang string) string { return runNotice(lang, r) })
}

func strange(r *Run) bool {
	for _, res := range r.Results {
		if res.Outcome != fingerprint.Match || res.Stop != "" {
			return true
		}
	}
	return false
}

func say(lang, zh, en string) string {
	if lang == "zh" {
		return zh
	}
	return en
}

func runNotice(lang string, r *Run) string {
	var b strings.Builder
	head := map[State][2]string{
		Finished: {"模型周检有结果需要看", "Weekly check: a result needs a look"},
		Failed:   {"模型周检中断", "Weekly check failed"},
		Skipped:  {"模型周检没有运行", "Weekly check did not run"},
	}[r.State]
	fmt.Fprintf(&b, "%s · %s", say(lang, head[0], head[1]), r.DueAt.UTC().Format("2006-01-02"))
	if r.State != Finished {
		if r.Note != "" {
			_, _ = b.WriteString("\n" + r.Note)
		}
		return b.String()
	}
	for _, res := range r.Results {
		if res.Outcome != fingerprint.Match || res.Stop != "" {
			_, _ = b.WriteString("\n" + res.Model + ": " + resultWords(lang, res))
		}
	}
	return b.String()
}

// resultWords says what is strange about a result.
func resultWords(lang string, res Result) string {
	words := []string{}
	if w, ok := outcomeWords[res.Outcome]; ok {
		words = append(words, say(lang, w[0], w[1]))
	}
	if res.Closest != "" && res.Closest != res.Entry {
		words = append(words, fmt.Sprintf("%s %s %s", say(lang, "更像", "closer to"), res.Closest, percent(res.ClosestBy)))
	}
	if res.Stop != "" {
		words = append(words, say(lang, "提前停止: ", "stopped early: ")+string(res.Stop))
	}
	return strings.Join(words, say(lang, "，", ", "))
}

// percent never says 0 or 100: the match is statistical.
func percent(p float64) string {
	switch {
	case p >= 0.995:
		return ">99%"
	case p < 0.005:
		return "<1%"
	}
	return fmt.Sprintf("%.0f%%", p*100)
}

func libraryNotice(lang string, s SyncState, changed bool) string {
	if changed {
		return say(lang, "模型周检：指纹库已更新，全部检查通过", "Weekly check: the fingerprint library was updated; every check passed")
	}
	return say(lang, "模型周检：新的指纹库没有采用，继续用旧数据\n", "Weekly check: newer library data was not adopted; the old data stays\n") + s.Problem
}
