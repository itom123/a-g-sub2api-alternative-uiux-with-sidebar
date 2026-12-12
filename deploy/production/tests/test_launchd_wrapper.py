"""Real Bash wrapper, isolated fake binaries; no ports, SSH or production files.

The rollback case executes the real controller restore/fence/file-swap path,
with synthetic readiness from this fixture's child-start records. HR3 separately
proves the real backend/billing/port contract. Nothing edits test_controller.py.
"""
import importlib.util
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time
import unittest

HERE = Path(__file__).resolve().parent
WRAPPER = HERE.parent / 'launchd-run.sh'
spec = importlib.util.spec_from_file_location('wrapper_test_controller', HERE.parent / 'controller.py')
dc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(dc)


def bash_path():
    configured = os.environ.get('SUB2API_TEST_BASH') or shutil.which('bash')
    if configured:
        return configured
    git = shutil.which('git')
    if git:
        candidate = Path(git).resolve().parent.parent / 'bin/bash.exe'
        if candidate.is_file():
            return str(candidate)
    return None


BASH = bash_path()


def wait_for(check, timeout=12):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        value = check()
        if value:
            return value
        time.sleep(.05)
    raise AssertionError('isolated wrapper fixture deadline expired')


@unittest.skipUnless(BASH, 'Bash is required for the real wrapper fixture')
class WrapperTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='.f2-wrapper-', dir=HERE)
        self.root = Path(self.temp.name)
        (self.root / '.fake-host').touch()
        (self.root / 'bin').mkdir()
        self.binary = self.root / 'bin/sub2api'
        self.log = self.root / 'events'
        self.output = self.root / 'wrapper.log'
        self.wrapper = None
        self.install('old', delay=4)

    def tearDown(self):
        if self.wrapper is not None and self.wrapper.poll() is None:
            try:
                self.send_wrapper('TERM')
                self.wrapper.wait(timeout=5)
            except (subprocess.SubprocessError, AssertionError):
                self.wrapper.kill()
                self.wrapper.wait(timeout=3)
        # Only fixture-registered Bash children, never process-name/system kills.
        if self.log.exists():
            for pid in {row[2] for row in self.rows() if len(row) == 3}:
                self.signal(pid, 'KILL', check=False)
        self.temp.cleanup()

    def rows(self):
        try:
            return [line.split() for line in self.log.read_text().splitlines()]
        except FileNotFoundError:
            return []

    def matches(self, name, event):
        return [row for row in self.rows() if row[:2] == [name, event]]

    def text(self):
        return self.output.read_text(errors='replace') if self.output.exists() else ''

    def signal(self, pid, name, check=True):
        result = subprocess.run([BASH, '--noprofile', '--norc', '-c', 'kill -"$1" "$2"', 'fixture-signal', name, str(pid)],
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=3,
                                **dc.windowless_process_options())
        if check:
            self.assertEqual(result.returncode, 0, result.stderr.decode(errors='replace'))

    def send_wrapper(self, name):
        match = re.search(r'event=wrapper_start pid=(\d+)', self.text())
        self.assertIsNotNone(match, self.text())
        self.signal(match.group(1), name)

    def install(self, name, delay=0, ignore=False, crash=False):
        self.assertRegex(name, r'^[a-z]+$')
        source = '''#!/usr/bin/env bash
set -euo pipefail
# MSYS holds a running script open without Windows FILE_SHARE_DELETE. Execute
# an immutable fixture image so the real atomic-replace test remains possible.
# Linux/macOS use the target file directly; this is not a production fallback.
if [[ "$OSTYPE" == msys* && "${WRAPPER_TEST_IMAGE:-0}" == 0 ]]; then
  export WRAPPER_TEST_IMAGE=1
  image="$WRAPPER_TEST_DIR/image-$$"
  cp "$0" "$image"
  exec bash "$image"
fi
record() { printf '%s %s %s\\n' NAME "$1" "$$" >> "$WRAPPER_TEST_DIR/events"; }
on_term() {
  record term
  if IGNORE; then return; fi
  until=$((SECONDS + DELAY))
  while (( SECONDS < until )); do sleep 0.1; done
  record exit
  exit 0
}
trap on_term TERM INT HUP
record start
if CRASH; then record crash; exit 7; fi
while :; do sleep 0.1; done
'''.replace('NAME', name).replace('IGNORE', 'true' if ignore else 'false').replace('DELAY', str(delay)).replace('CRASH', 'true' if crash else 'false')
        temporary = self.binary.with_suffix('.next')
        temporary.write_text(source, encoding='utf-8', newline='\n')
        temporary.chmod(0o755)
        stamp = max(time.time_ns(), self.binary.stat().st_mtime_ns + 2_000_000_000) if self.binary.exists() else time.time_ns()
        os.utime(temporary, ns=(stamp, stamp))
        os.replace(temporary, self.binary)

    def start(self, grace='5'):
        environment = dict(os.environ, WRAPPER_TEST_DIR=self.root.as_posix(), SHUTDOWN_GRACE_SECONDS=grace)
        with self.output.open('wb') as output:
            self.wrapper = subprocess.Popen([BASH, '--noprofile', '--norc', WRAPPER.as_posix(), self.binary.as_posix()],
                                            stdin=subprocess.DEVNULL, stdout=output, stderr=output, env=environment,
                                            **dc.windowless_process_options())
        wait_for(lambda: self.matches('old', 'start'))

    def test_normal_handover_starts_successor_before_old_exits(self):
        self.start()
        self.install('new')
        wait_for(lambda: self.matches('new', 'start'))
        self.assertFalse(self.matches('old', 'exit'), self.text())
        old = self.matches('old', 'start')[0][2]
        wait_for(lambda: self.matches('old', 'exit'))
        wait_for(lambda: 'event=reaped pid=' + old in self.text())
        self.assertIsNone(self.wrapper.poll(), self.text())

    def test_old_exiting_early_is_reaped(self):
        self.install('old')
        self.start()
        self.install('new')
        wait_for(lambda: self.matches('new', 'start'))
        wait_for(lambda: self.matches('old', 'exit'))
        old = self.matches('old', 'start')[0][2]
        wait_for(lambda: 'event=reaped pid=' + old in self.text())

    def test_ignoring_TERM_is_killed_after_handover_budget(self):
        self.install('old', ignore=True)
        self.start()
        self.install('new')
        wait_for(lambda: self.matches('new', 'start'))
        wait_for(lambda: 'event=drain_timeout' in self.text(), timeout=40)
        wait_for(lambda: 'event=drain_kill' in self.text())
        old = self.matches('old', 'start')[0][2]
        wait_for(lambda: 'event=reaped pid=' + old in self.text())
        self.assertIsNone(self.wrapper.poll(), self.text())

    def test_successor_crash_controller_restore_starts_old_bytes_while_predecessor_drains(self):
        self.install('old', delay=20)
        old_bytes = self.binary.read_bytes()
        self.start()
        self.install('bad', crash=True)
        wait_for(lambda: self.matches('bad', 'crash'))
        a = object.__new__(dc.Attempt)
        a.root, a.base = self.root, self.root / 'deploy-controller'
        a.path = a.base / 'attempts/rollback-fixture'
        for path in [a.path / 'processes', a.path / 'decisions', self.root / 'frontend/releases/old']:
            path.mkdir(parents=True)
        (self.root / 'frontend/releases/old/index.html').write_text('old')
        (self.root / 'frontend/current').write_text('releases/old\n')
        (self.root / 'faults.json').write_text('{}')
        (a.path / 'old-binary').write_bytes(old_bytes)
        a.fake, a.t = True, {'poll': .02, 'recovery': 18}
        a.c = dict(binary_mode=0o755, old_binary_sha256=dc.digest(a.path / 'old-binary'),
                   old_frontend_pointer='releases/old', old_frontend_hashes=dc.tree_hashes(self.root / 'frontend/releases/old'))
        dc.save(a.path / 'state.json', {'state': 'activating_backend'})
        dc.save(a.path / 'decision.json', dict(decision='rollback', reason='successor crashed', deadline=dc.clock_deadline(18)))
        dc.save(a.base / 'active.json', {'attempt': str(a.path)})
        def readiness(phase, frontend, deadline, owner):
            self.assertEqual((phase, frontend, owner), ('old', True, 'recovery'))
            wait_for(lambda: len(self.matches('old', 'start')) >= 2)
            self.assertFalse(self.matches('old', 'exit'), self.text())
            return dict(pid=int(self.matches('old', 'start')[-1][2]), token='synthetic-readiness-only', build={'commit': 'old'})
        a.stable = readiness
        a.restore()
        self.assertEqual(dc.read_json(a.path / 'state.json')['state'], 'rolled_back')
        self.assertEqual(self.binary.read_bytes(), old_bytes)
        self.assertFalse((a.base / 'active.json').exists())
        events = [json.loads(row)['event'] for row in (a.path / 'events.jsonl').read_text().splitlines()]
        self.assertLess(events.index('runner_fenced'), events.index('old_artifacts_restored'))

    def test_two_rapid_changes_preempt_first_drainer(self):
        self.install('old', delay=20)
        self.start()
        self.install('new', delay=20)
        wait_for(lambda: self.matches('new', 'start'))
        self.install('last')
        wait_for(lambda: self.matches('last', 'start'))
        self.assertIn('event=drain_preempted', self.text())
        self.assertIn('event=drain_kill', self.text())
        old = self.matches('old', 'start')[0][2]
        self.assertIn('event=reaped pid=' + old, self.text())

    def test_external_stop_forwards_to_active_and_draining_children(self):
        self.install('old', delay=2)
        self.start(grace='600')
        self.install('new', delay=2)
        wait_for(lambda: self.matches('new', 'start'))
        began = time.monotonic()
        self.send_wrapper('TERM')
        self.wrapper.wait(timeout=5)
        self.assertLess(time.monotonic() - began, 5)
        self.assertTrue(self.matches('old', 'term'))
        self.assertTrue(self.matches('new', 'term'))

    def test_external_stop_forces_ignoring_children_within_five_seconds(self):
        self.install('old', ignore=True)
        self.start(grace='600')
        began = time.monotonic()
        self.send_wrapper('HUP')
        self.wrapper.wait(timeout=5)
        self.assertLess(time.monotonic() - began, 5)
        old = self.matches('old', 'start')[0][2]
        self.assertIn('event=reaped pid=' + old, self.text())

    def test_external_INT_stops_without_spawning_a_successor(self):
        self.install('old')
        self.start()
        self.send_wrapper('INT')
        self.wrapper.wait(timeout=5)
        self.assertEqual(len(self.matches('old', 'start')), 1)

    def test_grace_parser_matches_backend_bounds(self):
        prefix = WRAPPER.read_text().split("\nchild_pid=''", 1)[0]
        probe = self.root / 'parser.sh'
        probe.write_text(prefix + "\nprintf '%s' \"$grace\"\n", encoding='utf-8', newline='\n')
        for value, expected in [('', 5), ('invalid', 5), (' 15 ', 5), ('-1', 5), ('0', 5), ('0005', 5),
                                ('+0600', 600), ('601', 600), ('9223372036854775807', 600), ('9223372036854775808', 5)]:
            with self.subTest(value=value):
                result = subprocess.run([BASH, probe.as_posix(), self.binary.as_posix()],
                                        env=dict(os.environ, SHUTDOWN_GRACE_SECONDS=value), capture_output=True,
                                        text=True, timeout=3, **dc.windowless_process_options())
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertEqual(result.stdout, str(expected))


if __name__ == '__main__':
    unittest.main()
