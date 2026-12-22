"""Build HR2 instrumentation in a disposable copy, never the checked-out backend."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
from handover_fixture import SOURCE as HANDOVER_SOURCE, instrument_token_refresh

ROUTE = b"/_fixture/"
ANCHOR = "\tgo func() {\n\t\tif err := app.Server.ListenAndServe();"
SERVE_ANCHOR = "\tgo func() {\n\t\tif err := app.Server.Serve(listener);"

# Only the second, CI-only binary contains this handler. The application's
# ListenAndServe, SIGTERM, 5 s Shutdown and deferred Cleanup remain unchanged.
HANDLER = r'''
func installRestartFixture(server *http.Server) {
    original := server.Handler
    var ledgerMu sync.Mutex
    server.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        if r.URL.Path != "/_fixture/restart-get" { original.ServeHTTP(w, r); return }
        if r.Method != "GET" { w.WriteHeader(405); return }
        tag := r.URL.Query().Get("tag")
        valid := strings.HasPrefix(tag, "hr2-") && len(tag) <= 72
        for _, ch := range tag { if !(ch >= 'a' && ch <= 'z' || ch >= '0' && ch <= '9' || ch == '-') { valid = false } }
        path := os.Getenv("AG_RESTART_FIXTURE_LEDGER")
        if !valid || path == "" { w.WriteHeader(400); return }
        ledgerMu.Lock()
        previous, err := os.ReadFile(path)
        if err != nil && !os.IsNotExist(err) { ledgerMu.Unlock(); w.WriteHeader(500); return }
        count := strings.Count(string(previous), `"tag":"` + tag + `"`)
        file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
        if err == nil {
            err = json.NewEncoder(file).Encode(map[string]interface{}{"tag": tag, "started_unix_ns": time.Now().UnixNano()})
            if err == nil { err = file.Sync() }
            closeErr := file.Close(); if err == nil { err = closeErr }
        }
        ledgerMu.Unlock()
        if err != nil { w.WriteHeader(500); return }
        if r.URL.Query().Get("hold") == "1" && count == 0 {
            select { case <-time.After(45*time.Second): case <-r.Context().Done(): return }
        }
        w.Header().Set("Content-Type", "application/json")
        json.NewEncoder(w).Encode(map[string]string{"fixture": "fixture-ok"})
    })
}
'''


def instrument(source):
    anchors = [anchor for anchor in (ANCHOR, SERVE_ANCHOR) if source.count(anchor) == 1]
    if len(anchors) != 1 or '"encoding/json"' in source or '"sync"' in source:
        raise ValueError("restart_fixture_source_anchor_drift")
    anchor = anchors[0]
    return source.replace('import (\n', 'import (\n\t"encoding/json"\n\t"sync"\n', 1).replace(
        anchor, "\tinstallRestartFixture(app.Server)\n" + anchor, 1) + HANDLER


def binary_controls(normal, fixture):
    normal_bytes, fixture_bytes = Path(normal).read_bytes(), Path(fixture).read_bytes()
    controls = {"unmodified_binary_has_no_fixture_route": ROUTE not in normal_bytes,
                "instrumented_binary_has_fixture_route": ROUTE in fixture_bytes,
                "unmodified_binary_has_no_handover_fixture": b"AG_HANDOVER_FIXTURE_CASE" not in normal_bytes,
                "instrumented_binary_has_handover_fixture": b"AG_HANDOVER_FIXTURE_CASE" in fixture_bytes}
    if not all(controls.values()):
        raise ValueError("restart_fixture_binary_controls_failed")
    return controls


def source_hash(directory):
    digest = hashlib.sha256()
    for path in sorted(Path(directory).rglob("*")):
        if path.is_file() and not {".git", "node_modules"}.intersection(path.relative_to(directory).parts):
            digest.update(path.relative_to(directory).as_posix().encode() + b"\0")
            digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", required=True)
    parser.add_argument("--normal-app", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--receipt", required=True)
    parser.add_argument("--source-sha", required=True)
    args = parser.parse_args()
    if os.environ.get("GITHUB_ACTIONS") != "true" or os.environ.get("RUNNER_ENVIRONMENT") != "github-hosted":
        parser.error("instrumented builds are restricted to an ephemeral hosted runner")
    temporary = Path(os.environ["RUNNER_TEMP"]).resolve()
    source = Path(args.source).resolve() / "backend"
    target = temporary / "restart-source" / "backend"
    output = Path(args.output).resolve()
    receipt = Path(args.receipt).resolve()
    if source.is_relative_to(temporary) or target.exists() or not output.is_relative_to(temporary) or not receipt.is_relative_to(temporary):
        parser.error("expected untouched workspace source and fresh runner-temp outputs")
    original = (source / "cmd/server/main.go").read_bytes()
    original_tree_hash = source_hash(source)
    patched = instrument(original.decode()).encode()
    shutil.copytree(source, target, ignore=shutil.ignore_patterns(".git", "node_modules"))
    (target / "cmd/server/main.go").write_bytes(patched)
    token_path = "internal/service/token_refresh_service.go"
    original_token = (source / token_path).read_bytes()
    patched_token = instrument_token_refresh(original_token.decode()).encode()
    (target / token_path).write_bytes(patched_token)
    (target / "internal/service/handover_fixture_ci.go").write_text(HANDOVER_SOURCE)
    env = dict(os.environ, CGO_ENABLED="0")
    subprocess.run(["go", "build", "-trimpath", "-ldflags=-s -w -X main.controllerManaged=true -X main.Commit=" + args.source_sha,
                    "-o", str(output), "./cmd/server"], cwd=target, env=env, check=True)
    controls = binary_controls(args.normal_app, output)
    controls["workspace_source_unchanged"] = source_hash(source) == original_tree_hash
    if not all(controls.values()):
        raise SystemExit("workspace source changed")
    report = {"original_main_sha256": hashlib.sha256(original).hexdigest(),
              "original_backend_tree_sha256": original_tree_hash,
              "instrumented_main_sha256": hashlib.sha256(patched).hexdigest(),
              "fixture_handler_sha256": hashlib.sha256(HANDLER.encode()).hexdigest(),
              "original_token_refresh_sha256": hashlib.sha256(original_token).hexdigest(),
              "instrumented_token_refresh_sha256": hashlib.sha256(patched_token).hexdigest(),
              "handover_fixture_sha256": hashlib.sha256(HANDOVER_SOURCE.encode()).hexdigest(),
              "instrumented_binary_sha256": hashlib.sha256(output.read_bytes()).hexdigest(),
              "controls": controls, "source_sha": args.source_sha,
              "scope": "runner-temp backend copy; HR2/HR3 only; never packaged"}
    receipt.write_text(json.dumps(report))


if __name__ == "__main__":
    main()
