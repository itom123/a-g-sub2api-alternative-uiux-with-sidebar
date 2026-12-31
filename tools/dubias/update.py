#!/usr/bin/env python3
"""Update the vendored Dubias SDK and scoring data.

The updater accepts a local upstream folder. The workflow can also ask it to
clone the public upstream repository with gh. It never puts upstream text into
a shell command.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile


ROOT = Path(__file__).resolve().parents[2]
PINNED_FILE = ROOT / "backend/internal/modelcheck/library/library.go"
VENDOR = ROOT / "backend/third_party/dubias"
LIBRARY_DATA = ROOT / "backend/internal/modelcheck/library/data"
BACKEND = ROOT / "backend"
TITLE = "Update vendored dubias SDK and scoring data"
BRANCH = "bot/dubias-update"
COMMIT_MESSAGE = TITLE
SDK_EXCLUDED_DIRS = frozenset(("cmd", "examples", "tests"))
PACKED_FILES = ("bank.json.zst", "detector.bin.zst", "info.json")
SCORING_PREFIXES = ("data/", "holdout/", "sdk/conformance/")
SHA_RE = re.compile(r"[0-9a-f]{40}\Z")
REPOSITORY_RE = re.compile(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\Z")
BRANCH_RE = re.compile(r"[A-Za-z0-9._/-]+\Z")
PIN_RE = re.compile(r'(const\s+PinnedCommit\s*=\s*")[0-9a-f]{40}("\s*)')


class UpdateError(RuntimeError):
    """A checked update failure."""


def command(args: list[str], cwd: Path, *, capture: bool = False, check: bool = True) -> subprocess.CompletedProcess[str]:
    """Run a fixed argument list without a shell."""
    result = subprocess.run(
        args,
        cwd=str(cwd),
        text=True,
        encoding="utf-8",
        errors="replace",
        stdout=subprocess.PIPE if capture else None,
        stderr=subprocess.STDOUT if capture else None,
        check=False,
    )
    if check and result.returncode != 0:
        output = (result.stdout or "").strip()
        detail = f": {output[-2000:]}" if output else ""
        raise UpdateError(f"command failed with exit {result.returncode}{detail}")
    return result


def require_sha(value: str) -> str:
    value = value.strip().lower()
    if not SHA_RE.fullmatch(value):
        raise UpdateError("the upstream commit is not a full lowercase SHA")
    return value


def require_relative(value: str) -> str:
    path = Path(value)
    if path.is_absolute() or any(part in ("", ".", "..") for part in path.parts):
        raise UpdateError(f"unsafe relative path: {value}")
    return path.as_posix()


def read_bytes(path: Path) -> bytes | None:
    return path.read_bytes() if path.is_file() else None


def write_bytes_atomic(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=f".{path.name}.", delete=False) as temporary:
        temporary.write(data)
        temporary_name = Path(temporary.name)
    try:
        os.replace(temporary_name, path)
    finally:
        if temporary_name.exists():
            temporary_name.unlink()


def pinned_commit(root: Path) -> str:
    text = (root / PINNED_FILE.relative_to(ROOT)).read_text(encoding="utf-8")
    matches = PIN_RE.findall(text)
    if len(matches) != 1:
        raise UpdateError("PinnedCommit declaration is missing or duplicated")
    return require_sha(PIN_RE.search(text).group(0).split('"')[1])


def replace_pinned_commit(root: Path, commit: str) -> None:
    path = root / PINNED_FILE.relative_to(ROOT)
    text = path.read_text(encoding="utf-8")
    updated, count = PIN_RE.subn(lambda match: f'{match.group(1)}{commit}{match.group(2)}', text)
    if count != 1:
        raise UpdateError("PinnedCommit declaration is missing or duplicated")
    write_bytes_atomic(path, updated.encode("utf-8"))


def upstream_sdk_files(upstream: Path) -> dict[str, Path]:
    base = upstream / "sdk/go"
    if not base.is_dir():
        raise UpdateError("upstream sdk/go folder is missing")
    result: dict[str, Path] = {}
    for path in base.rglob("*"):
        if path.is_symlink():
            raise UpdateError(f"upstream SDK contains a symlink: {path.relative_to(upstream)}")
        if not path.is_file():
            continue
        relative = require_relative(path.relative_to(base).as_posix())
        parts = relative.split("/")
        if any(part in SDK_EXCLUDED_DIRS for part in parts[:-1]) or path.name.endswith("_test.go"):
            continue
        if path.suffix == ".go" or path.name == "templates.json":
            result[relative] = path
    return result


def git_head(upstream: Path) -> str:
    result = command(["git", "rev-parse", "HEAD"], upstream, capture=True)
    return require_sha(result.stdout)


def git_changed_paths(upstream: Path, old: str, new: str) -> list[str] | None:
    if old == new:
        return []
    result = command(
        [
            "git",
            "diff",
            "--name-only",
            "--no-renames",
            old,
            new,
            "--",
            "sdk/go",
            "LICENSE",
            "data",
            "holdout",
            "sdk/conformance",
        ],
        upstream,
        capture=True,
        check=False,
    )
    if result.returncode != 0:
        return None
    return [line.strip().replace("\\", "/") for line in result.stdout.splitlines() if line.strip()]


def upstream_commits(upstream: Path, old: str, new: str) -> list[tuple[str, str]]:
    if old == new:
        return []
    result = command(
        ["git", "log", "--max-count=1000", "--format=%H%x00%s", f"{old}..{new}"],
        upstream,
        capture=True,
        check=False,
    )
    if result.returncode != 0:
        return [(new, "history is not available in this checkout")]
    commits: list[tuple[str, str]] = []
    for line in result.stdout.splitlines():
        commit, separator, subject = line.partition("\x00")
        if separator and SHA_RE.fullmatch(commit):
            commits.append((commit, subject.replace("\r", " ").replace("\n", " ").replace("`", "'")))
    return commits or [(new, "no commit subjects were returned")]


def scoring_changed(paths: list[str] | None, old: str, new: str) -> bool:
    if paths is None:
        return old != new
    return any(path.startswith(SCORING_PREFIXES) for path in paths)


def file_line_count(data: bytes | None) -> str:
    if data is None:
        return "missing"
    if b"\x00" in data[:8192]:
        return "binary"
    if not data:
        return "0"
    return str(data.count(b"\n") + (0 if data.endswith(b"\n") else 1))


def changed_file_summary(before: dict[str, bytes | None], root: Path) -> list[str]:
    summary: list[str] = []
    for relative in sorted(before):
        path = root / relative
        old_data = before[relative]
        new_data = read_bytes(path)
        if old_data == new_data:
            continue
        summary.append(f"{relative} (lines {file_line_count(old_data)} -> {file_line_count(new_data)})")
    return summary


def checksum_lines(root: Path) -> bytes:
    vendor = root / VENDOR.relative_to(ROOT)
    files: list[tuple[str, Path]] = []
    for path in vendor.rglob("*"):
        if path.is_symlink():
            raise UpdateError(f"vendor contains a symlink: {path.relative_to(root)}")
        if not path.is_file():
            continue
        relative = path.relative_to(vendor).as_posix()
        if relative in ("SHA256SUMS", "checksums_test.go"):
            continue
        require_relative(relative)
        files.append((relative, path))
    lines = []
    for relative, path in sorted(files):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        lines.append(f"{digest}  {relative}\n")
    return "".join(lines).encode("ascii")


def test_result(root: Path) -> str:
    result = command(
        ["go", "test", "-p", "2", "./internal/modelcheck/...", "./third_party/dubias/..."],
        root / "backend",
        capture=True,
        check=False,
    )
    output = (result.stdout or "").strip()
    if result.returncode == 0:
        return "go test -p 2 ./internal/modelcheck/... ./third_party/dubias/...: PASS"
    print(output, file=sys.stderr)
    return "go test -p 2 ./internal/modelcheck/... ./third_party/dubias/...: FAIL"


def render_body(old: str, new: str, commits: list[tuple[str, str]], files: list[str], tests: str) -> str:
    lines = [
        "## Dubias update",
        "",
        f"Old commit: `{old}`",
        f"New commit: `{new}`",
        "",
        "### Upstream commits",
    ]
    lines.extend(f"- `{commit}` {subject}" for commit, subject in commits)
    lines.extend(("", "### Files changed"))
    lines.extend(f"- {path}" for path in files)
    lines.extend(("", "### Tests", f"- {tests}", ""))
    lines.extend(("This is third-party code: read it before the merge. GitHub starts no checks for a pull request that a workflow", "opened; close it and open it again to start them.", ""))
    return "\n".join(lines)


def write_body(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8", newline="\n")


def github_output(name: str, value: str) -> None:
    output = os.environ.get("GITHUB_OUTPUT")
    if not output:
        return
    with open(output, "a", encoding="utf-8", newline="\n") as stream:
        stream.write(f"{name}={value}\n")


def prepare_branch(root: Path, branch: str) -> None:
    command(["git", "fetch", "origin", "main"], root)
    command(["git", "fetch", "origin", branch], root, check=False)
    command(["git", "checkout", "-B", branch, "origin/main"], root)


def commit_and_push(root: Path, branch: str) -> None:
    paths = [
        "backend/internal/modelcheck/library/library.go",
        "backend/internal/modelcheck/library/data",
        "backend/third_party/dubias",
    ]
    command(["git", "add", "--", *paths], root)
    staged = command(["git", "diff", "--cached", "--quiet"], root, check=False)
    if staged.returncode == 0:
        raise UpdateError("the update produced no tracked file changes")
    command(["git", "commit", "-m", COMMIT_MESSAGE], root)
    command(["git", "push", "--force-with-lease", "origin", f"HEAD:{branch}"], root)


def open_pull_request(root: Path, branch: str, body_file: Path) -> bool:
    result = command(
        ["gh", "pr", "list", "--head", branch, "--base", "main", "--state", "open", "--json", "number", "--limit", "1"],
        root,
        capture=True,
    )
    records = json.loads(result.stdout or "[]")
    if not records:
        return False
    number = records[0].get("number")
    if not isinstance(number, int):
        raise UpdateError("gh returned an invalid pull request number")
    command(["gh", "pr", "edit", str(number), "--title", TITLE, "--body-file", str(body_file)], root)
    return True


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, default=ROOT)
    parser.add_argument("--upstream-dir", type=Path)
    parser.add_argument("--upstream-repo", default="itom123/dubias")
    parser.add_argument("--new-commit")
    parser.add_argument("--branch", default=BRANCH)
    parser.add_argument("--body-file", type=Path, default=Path("dubias-update.md"))
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--push", action="store_true")
    args = parser.parse_args()
    if args.dry_run and args.push:
        parser.error("--dry-run and --push cannot be combined")
    if args.upstream_dir is None and not REPOSITORY_RE.fullmatch(args.upstream_repo):
        parser.error("--upstream-repo must be OWNER/REPOSITORY")
    if not BRANCH_RE.fullmatch(args.branch) or ".." in args.branch:
        parser.error("--branch is unsafe")
    return args


def main() -> int:
    args = parse_arguments()
    root = args.repo_root.resolve()
    if not (root / "backend").is_dir():
        raise UpdateError("repository root is invalid")
    if args.push:
        prepare_branch(root, args.branch)
    old = pinned_commit(root)

    temporary: tempfile.TemporaryDirectory[str] | None = None
    try:
        if args.upstream_dir is not None:
            upstream = args.upstream_dir.resolve()
        else:
            temporary = tempfile.TemporaryDirectory(prefix="dubias-upstream-")
            upstream = Path(temporary.name) / "dubias"
            command(
                [
                    "gh",
                    "repo",
                    "clone",
                    args.upstream_repo,
                    str(upstream),
                    "--",
                    "--branch",
                    "main",
                    "--single-branch",
                ],
                root,
            )
        new = require_sha(args.new_commit) if args.new_commit else git_head(upstream)
        if new == old:
            body_file = args.body_file.resolve()
            write_body(body_file, "No Dubias update is required.\n")
            github_output("changed", "false")
            github_output("pr_exists", "false")
            print(f"PinnedCommit is already {old}")
            return 0

        desired = upstream_sdk_files(upstream)
        changed_paths = git_changed_paths(upstream, old, new)
        vendor = root / VENDOR.relative_to(ROOT)
        library_data = root / LIBRARY_DATA.relative_to(ROOT)
        backend = root / BACKEND.relative_to(ROOT)
        sdk_changed = False
        vendor_sdk = vendor / "lmfpd"
        vendor_files = {
            path.relative_to(vendor_sdk).as_posix(): path
            for path in vendor_sdk.rglob("*")
            if path.is_file() and (path.suffix == ".go" or path.name == "templates.json")
        }
        for relative, source in desired.items():
            if read_bytes(vendor_sdk / relative) != source.read_bytes():
                sdk_changed = True
        if set(vendor_files) != set(desired):
            sdk_changed = True
        license_source = upstream / "LICENSE"
        if license_source.is_symlink() or not license_source.is_file():
            raise UpdateError("upstream LICENSE is missing")
        license_changed = read_bytes(vendor / "LICENSE") != license_source.read_bytes()
        data_changed = scoring_changed(changed_paths, old, new)
        if not (sdk_changed or license_changed or data_changed):
            body_file = args.body_file.resolve()
            write_body(body_file, f"No relevant Dubias update was found at {new}.\n")
            github_output("changed", "false")
            github_output("pr_exists", "false")
            print("No SDK, license, or scoring-data changes were found")
            return 0

        tracked_before: dict[str, bytes | None] = {}
        for path in vendor.rglob("*"):
            if path.is_file():
                tracked_before[path.relative_to(root).as_posix()] = path.read_bytes()
        for relative in desired:
            path = vendor_sdk / relative
            tracked_before.setdefault(path.relative_to(root).as_posix(), read_bytes(path))
        tracked_before.setdefault((vendor / "LICENSE").relative_to(root).as_posix(), read_bytes(vendor / "LICENSE"))
        pinned_relative = PINNED_FILE.relative_to(ROOT).as_posix()
        tracked_before[pinned_relative] = (root / pinned_relative).read_bytes()
        for name in PACKED_FILES:
            path = root / "backend/internal/modelcheck/library/data" / name
            tracked_before[path.relative_to(root).as_posix()] = read_bytes(path)

        if not args.dry_run:
            for relative, path in desired.items():
                destination = vendor_sdk / relative
                write_bytes_atomic(destination, path.read_bytes())
            for relative in set(vendor_files) - set(desired):
                (vendor_sdk / relative).unlink()
            write_bytes_atomic(vendor / "LICENSE", license_source.read_bytes())
            replace_pinned_commit(root, new)
            with tempfile.TemporaryDirectory(prefix="dubias-pack-") as packed:
                command(
                    [
                        "go",
                        "run",
                        "./internal/modelcheck/library/packdata",
                        "-commit",
                        new,
                        str(upstream),
                        packed,
                    ],
                    backend,
                )
                for name in PACKED_FILES:
                    write_bytes_atomic(library_data / name, (Path(packed) / name).read_bytes())
            write_bytes_atomic(vendor / "SHA256SUMS", checksum_lines(root))
            test_status = test_result(root)
            if test_status.endswith("FAIL"):
                body_file = args.body_file.resolve()
                files = changed_file_summary(tracked_before, root)
                write_body(body_file, render_body(old, new, upstream_commits(upstream, old, new), files, test_status))
                raise UpdateError("required Go tests failed")
        else:
            test_status = "not run in dry-run mode"

        files = changed_file_summary(tracked_before, root) if not args.dry_run else ["dry-run: update plan only"]
        body_file = args.body_file.resolve()
        write_body(body_file, render_body(old, new, upstream_commits(upstream, old, new), files, test_status))
        if args.push:
            commit_and_push(root, args.branch)
            exists = open_pull_request(root, args.branch, body_file)
        else:
            exists = False
        github_output("changed", "true")
        github_output("pr_exists", "true" if exists else "false")
        print(f"Prepared Dubias update {old} -> {new}")
        return 0
    finally:
        if temporary is not None:
            temporary.cleanup()


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except UpdateError as error:
        print(f"error: {error}", file=sys.stderr)
        raise SystemExit(1)
