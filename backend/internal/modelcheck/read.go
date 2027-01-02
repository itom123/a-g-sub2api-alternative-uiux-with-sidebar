package modelcheck

import (
	"net"
	"regexp"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
)

func week(r *Run, drawings bool) Week {
	w := Week{Models: []WeekModel{}}
	if r == nil {
		return w
	}
	w.ID, w.TestVersion, w.LibraryDate = r.ID, r.TestVersion, r.LibraryDate
	date := r.DueAt
	if r.StartedAt != nil {
		date = *r.StartedAt
	}
	w.Date = date.UTC().Format("2006-01-02")
	w.Models = make([]WeekModel, 0, len(r.Results))
	for i := range r.Results {
		res := &r.Results[i]
		model := WeekModel{
			Name:     res.Model,
			Result:   string(res.Outcome),
			Rounds:   res.Rounds,
			Numbers:  res.Numbers,
			Effort:   res.Effort,
			Right:    res.Right(),
			Answered: res.Answered(),
			Marks:    questionMarks(r, res.Marks),
			TestedAt: res.FinishedAt,
		}
		if res.Outcome != fingerprint.NotInLibrary {
			model.Entry = res.Entry
		}
		if res.Rounds > 0 && res.Entry != "" && res.Outcome != fingerprint.Incomplete && res.Outcome != fingerprint.NotInLibrary {
			confidence := res.Confidence
			model.Confidence = &confidence
		}
		if res.Closest != "" && res.Closest != res.Entry {
			closestBy := res.ClosestBy
			model.Closest, model.ClosestBy = res.Closest, &closestBy
		}
		if drawings && len(res.Drawing.Now) > 0 {
			model.Drawing = &WeekDrawing{
				Now:      res.Drawing.Now,
				Expected: res.Drawing.Expected,
				Other:    res.Drawing.Other,
				OtherNow: res.Drawing.OtherNow,
			}
		}
		w.Models = append(w.Models, model)
	}
	return w
}

func questionMarks(r *Run, marks string) []Mark {
	result := make([]Mark, len(r.Questions))
	letters := []rune(marks)
	for i, question := range r.Questions {
		state := "none"
		if i < len(letters) {
			switch letters[i] {
			case MarkRight:
				state = "right"
			case MarkWrong:
				state = "wrong"
			}
		}
		result[i] = Mark{ID: question.ID, Skill: string(question.Skill), State: state}
	}
	return result
}

func detail(r *Run, replies []Reply) Detail {
	d := Detail{Questions: []QuestionView{}, Replies: []NumbersView{}}
	if r == nil {
		return d
	}
	questionReplies := make(map[int]Reply, len(replies))
	for _, reply := range replies {
		if reply.Part == PartQuestion {
			questionReplies[reply.Slot] = reply
		}
	}
	d.Questions = make([]QuestionView, 0, len(r.Questions))
	for i, question := range r.Questions {
		view := QuestionView{
			ID:     question.ID,
			Skill:  string(question.Skill),
			State:  "none",
			Reason: "not_asked",
			Prompt: question.Prompt,
			Want:   question.Answer,
		}
		if reply, ok := questionReplies[i]; ok {
			view.Reply = limitText(clean(reply.Text), 20_000)
			view.Seconds = reply.Took.Seconds()
			view.Output = reply.Usage.Output
			view.Thinking = reply.Usage.Thinking
			if reply.Mark != nil {
				view.State = "wrong"
				if reply.Mark.Correct {
					view.State = "right"
				}
				view.Reason = ""
				view.Given = limitText(clean(reply.Mark.Given), 2_000)
			} else {
				view.Reason = questionReason(reply.Status)
			}
		}
		d.Questions = append(d.Questions, view)
	}
	for _, reply := range replies {
		if reply.Part != PartNumbers {
			continue
		}
		read := readNumbers(reply)
		d.Replies = append(d.Replies, NumbersView{Round: reply.Round, Asked: read.Asked, Numbers: append([]int{}, read.Numbers...), Counts: read.Enough})
	}
	return d
}

func questionReason(status ask.Status) string {
	switch status {
	case ask.Refused:
		return "refused"
	case ask.Timeout:
		return "too_slow"
	case ask.Cut:
		return "too_long"
	default:
		return "no_answer"
	}
}

func adminRun(r *Run) AdminRun {
	view := AdminRun{Results: []AdminResult{}}
	if r == nil {
		return view
	}
	view.ID, view.Kind, view.State, view.Hidden = r.ID, r.Kind, r.State, r.Hidden
	view.Account, view.Note, view.DueAt = r.Account(), r.Note, r.DueAt
	view.StartedAt, view.FinishedAt = r.StartedAt, r.FinishedAt
	view.TestVersion = r.TestVersion
	view.Results = make([]AdminResult, 0, len(r.Results))
	for i := range r.Results {
		res := &r.Results[i]
		view.Input += res.Input
		view.Output += res.Output
		view.Results = append(view.Results, AdminResult{
			Model:      res.Model,
			Done:       res.Done,
			Result:     string(res.Outcome),
			Confidence: res.Confidence,
			Closest:    res.Closest,
			ClosestBy:  res.ClosestBy,
			Right:      res.Right(),
			Answered:   res.Answered(),
			Asked:      len(r.Questions),
			Effort:     res.Effort,
			Input:      res.Input,
			Output:     res.Output,
			Stop:       res.Stop,
		})
	}
	return view
}

func limitText(text string, length int) string {
	runes := []rune(text)
	if len(runes) > length {
		return string(runes[:length])
	}
	return text
}

var (
	cleanURL       = regexp.MustCompile(`(?i)\b(?:https?|ftp)://[^\s<>"']+`)
	cleanWWW       = regexp.MustCompile(`(?i)\bwww\.[^\s<>"']+`)
	cleanEmail     = regexp.MustCompile(`(?i)[a-z0-9.!#$%&'*+/=?^_` + "`" + `{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+`)
	cleanUUID      = regexp.MustCompile(`(?i)\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b`)
	cleanIPv4      = regexp.MustCompile(`(?:\[[0-9]{1,3}(?:\.[0-9]{1,3}){3}\]|(?:[0-9]{1,3}\.){3}[0-9]{1,3})`)
	cleanIPv6      = regexp.MustCompile(`(?:\[[0-9a-f:.%]+\]|::[0-9a-f:.%]*|[0-9a-f][0-9a-f:.%]*:[0-9a-f:.%]*)`)
	cleanKey       = regexp.MustCompile(`(?i)\bsk-[a-z0-9][a-z0-9_-]*`)
	cleanLongToken = regexp.MustCompile(`[a-zA-Z0-9]{24,}`)
	cleanMention   = regexp.MustCompile(`@[\p{L}\p{N}_][\p{L}\p{N}_.-]*`)
	cleanLocalhost = regexp.MustCompile(`(?i)\blocalhost(?::[0-9]{1,5})?\b`)
	cleanHostname  = regexp.MustCompile(`(?i)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?`)
)

// Endings that make a name with dots an address. Words that also follow a dot in code or prose (name, info, no, in) are left
// out: a reply cannot know our addresses, and cutting a right answer would do more harm.
var cleanHostTLDs = map[string]bool{
	"ai": true, "app": true, "biz": true, "cloud": true, "cn": true, "com": true, "corp": true, "de": true, "dev": true, "edu": true, "fr": true,
	"gov": true, "hk": true, "internal": true, "invalid": true, "io": true, "jp": true, "lan": true, "local": true, "net": true, "nl": true,
	"org": true, "ru": true, "sg": true, "tw": true, "uk": true, "xyz": true,
}

func clean(text string) string {
	text = cleanURL.ReplaceAllStringFunc(text, hideURL)
	text = cleanWWW.ReplaceAllStringFunc(text, hideURL)
	text = cleanEmail.ReplaceAllString(text, "[…]")
	text = cleanUUID.ReplaceAllString(text, "[…]")
	text = cleanIPv4.ReplaceAllStringFunc(text, func(value string) string {
		if net.ParseIP(strings.Trim(value, "[]")) != nil {
			return "[…]"
		}
		return value
	})
	text = cleanIPv6.ReplaceAllStringFunc(text, hideIP)
	text = cleanKey.ReplaceAllString(text, "[…]")
	text = cleanLongToken.ReplaceAllStringFunc(text, func(value string) string {
		if mixedAlphaNumeric(value) {
			return "[…]"
		}
		return value
	})
	text = cleanMention.ReplaceAllString(text, "[…]")
	text = cleanLocalhost.ReplaceAllString(text, "[…]")
	return cleanHostname.ReplaceAllStringFunc(text, func(value string) string {
		labels := strings.Split(strings.ToLower(value), ".")
		if cleanHostTLDs[labels[len(labels)-1]] {
			return "[…]"
		}
		return value
	})
}

func hideURL(value string) string {
	end := len(value)
	for end > 0 && strings.ContainsRune(".,;:!?)]}", rune(value[end-1])) {
		end--
	}
	return "[…]" + value[end:]
}

func hideIP(value string) string {
	start, end := 0, len(value)
	suffix := ""
	for end > start && value[end-1] == '.' {
		end--
		suffix = "." + suffix
	}
	for start < end && value[start] == '[' {
		start++
	}
	for end > start && (value[end-1] == ']' || value[end-1] == '.') {
		end--
	}
	core := value[start:end]
	if zone := strings.LastIndexByte(core, '%'); zone >= 0 {
		core = core[:zone]
	}
	if len(core) < 6 || net.ParseIP(core) == nil { // a slice such as [::2] is no address
		return value
	}
	return "[…]" + suffix
}

func mixedAlphaNumeric(value string) bool {
	hasLetter, hasDigit := false, false
	for _, r := range value {
		switch {
		case r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z':
			hasLetter = true
		case r >= '0' && r <= '9':
			hasDigit = true
		}
	}
	return hasLetter && hasDigit
}
