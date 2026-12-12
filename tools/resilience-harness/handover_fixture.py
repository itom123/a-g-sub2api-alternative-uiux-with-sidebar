"""CI-only metadata oracle attached to the actual token-refresh Stop/join."""
ANCHOR = "func (s *TokenRefreshService) refreshLoop() {\n\tdefer s.wg.Done()"
HOOK = "\n\tfixtureStop := startHandoverFixture(s.runCtx)\n\tdefer fixtureStop()"
SOURCE = r'''package service

import (
    "bytes"
    "context"
    "encoding/json"
    "net/http"
    "os"
    "time"
)

// Present only in the disposable runner-temp overlay, never packaged.
func startHandoverFixture(ctx context.Context) func() {
    role, fixture := os.Getenv("AG_HANDOVER_FIXTURE_ROLE"), os.Getenv("AG_HANDOVER_FIXTURE_CASE")
    if (role != "old" && role != "new") || (fixture != "grace600" && fixture != "grace5" && fixture != "adoption") { return func(){} }
    send := func(event string) {
        body, _ := json.Marshal(map[string]string{"role":role,"case":fixture,"event":event})
        reqCtx, cancel := context.WithTimeout(context.Background(), time.Second)
        defer cancel()
        req, _ := http.NewRequestWithContext(reqCtx, "POST", "http://127.0.0.1:9090/_lifecycle", bytes.NewReader(body))
        response, err := http.DefaultClient.Do(req)
        if err == nil { response.Body.Close() }
    }
    if ctx == nil { ctx = context.Background() }
    jobCtx, cancel := context.WithCancel(ctx)
    send("start")
    done := make(chan struct{})
    go func(){
        defer close(done)
        ticker := time.NewTicker(200*time.Millisecond)
        defer ticker.Stop()
        for { select {
            case <-jobCtx.Done(): send("stop"); return
            case <-ticker.C: send("tick")
        } }
    }()
    // This defer precedes wg.Done at return, so real Stop must join it.
    return func(){ cancel(); <-done }
}
'''


def instrument_token_refresh(source):
    if source.count(ANCHOR) != 1 or "startHandoverFixture" in source:
        raise ValueError("handover_fixture_source_anchor_drift")
    return source.replace(ANCHOR, ANCHOR + HOOK, 1)
