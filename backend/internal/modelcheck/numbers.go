package modelcheck

import (
	"encoding/json"
	"fmt"
	"math"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
	"github.com/Wei-Shaw/sub2api/third_party/dubias/lmfpd"
)

const (
	slots       = 3   // replies in a round; dubias gives a confidence only for three
	highest     = 355 // dubias asks for numbers from 1 to this
	numbersOnly = "low"
)

// numbersReply is one reply with random numbers, as dubias reads it.
type numbersReply struct {
	Asked   int
	Numbers []int // the first Asked numbers
	Enough  bool  // dubias counts the reply
}

func readNumbers(r Reply) numbersReply {
	var c lmfpd.Challenge
	if json.Unmarshal(r.Challenge, &c) != nil || c.ExpectedCount <= 0 {
		return numbersReply{}
	}
	numbers := lmfpd.ParseNumbers(r.Text)
	if len(numbers) > c.ExpectedCount {
		numbers = numbers[:c.ExpectedCount]
	}
	// The limit of dubias: 55 percent of the numbers, and never fewer than 80.
	least := max(80, int(math.Ceil(float64(c.ExpectedCount)*0.55)))
	return numbersReply{Asked: c.ExpectedCount, Numbers: numbers, Enough: r.Status == ask.OK && len(numbers) >= least}
}

// scored is one complete round with what dubias says about it.
type scored struct {
	fingerprint.Round
	For     map[string]float64 // confidence of every candidate
	Warning string             // an exact replay, for the administrator
}

// score asks dubias about a round. A round without three replies that count has no confidence and is not a result.
func score(lib *library.Library, replies []Reply, round int) (scored, error) {
	s := scored{For: map[string]float64{}}
	list := outputs(replies, round)
	if s.Valid = len(list); s.Valid < slots {
		return s, nil
	}
	a, err := lib.Detector.Analyze(list, true)
	if err != nil {
		return s, fmt.Errorf("the fingerprint could not be scored: %w", err)
	}
	if a.Replay != nil && len(a.Replay.References)+len(a.Replay.Pairs) > 0 {
		s.Replay = true
		s.Warning = fmt.Sprintf("%d replies repeat a library sample, %d repeat each other", len(a.Replay.References), len(a.Replay.Pairs))
	}
	if len(a.Results) > 0 {
		s.Top, s.Confidence = a.Results[0].Model, a.Results[0].Probability
	}
	for _, c := range a.Results {
		if c.Probability != nil {
			s.For[c.Model] = *c.Probability
		}
	}
	return s, nil
}

// judge puts all rounds of a model into its result.
func judge(res *Result, choice Choice, lib *library.Library, rounds []scored, replies []Reply) {
	entries := fingerprint.Entries(choice.Model, choice.Entry)
	res.Entry = entries[0]
	plain := make([]fingerprint.Round, len(rounds))
	for i, r := range rounds {
		plain[i] = r.Round
	}
	res.Rounds = len(rounds)
	res.Outcome = fingerprint.Decide(choice.Model, entries, lib.Has(res.Entry), plain)
	res.Confidence, res.Closest, res.ClosestBy = 0, "", 0
	shown := fingerprint.Shown(choice.Model, entries, res.Outcome, plain)
	if shown >= 0 && rounds[shown].Confidence != nil {
		res.Confidence, res.Closest, res.ClosestBy = rounds[shown].For[res.Entry], rounds[shown].Top, *rounds[shown].Confidence
	}
	res.draw(lib, replies)
}

// draw counts the numbers of all replies that count.
func (r *Result) draw(lib *library.Library, replies []Reply) {
	r.Numbers, r.Drawing = 0, Drawing{}
	now := make([]int, highest)
	for _, reply := range replies {
		if reply.Part != PartNumbers {
			continue
		}
		if n := readNumbers(reply); n.Enough {
			for _, x := range n.Numbers {
				now[x-1]++
			}
			r.Numbers += len(n.Numbers)
		}
	}
	if r.Numbers == 0 {
		return
	}
	r.Drawing.Now = now
	if m, ok := lib.Models[r.Entry]; ok {
		r.Drawing.Expected = m.Counts[:]
	}
	if m, ok := lib.Models[r.Closest]; ok && r.Closest != r.Entry {
		r.Drawing.Other, r.Drawing.OtherNow = m.ID, m.Counts[:]
	}
}

// outputs returns the replies of one round in the form that dubias scores.
func outputs(replies []Reply, round int) (list []lmfpd.Output) {
	for _, r := range replies {
		if r.Part != PartNumbers || r.Round != round {
			continue
		}
		if n := readNumbers(r); n.Enough {
			list = append(list, lmfpd.Output{Text: r.Text, ExpectedCount: n.Asked})
		}
	}
	return list
}
