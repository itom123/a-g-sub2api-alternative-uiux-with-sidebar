"""Private AG recording transport. Run beside a pinned copy of Glaud's processing code."""
import fcntl
import hashlib
import hmac
import io
import os
from pathlib import Path
import re
import secrets
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from http.server import ThreadingHTTPServer

from app import App, ApiError, Handler, MAX_BODY
import glaud_common as gc
from glaud_retention import check_storage, cleanup, epoch, expiry, storage_usage
from glaud_web import Browser, CHUNK_SIZE, UPLOAD_TTL

WORKSPACE = re.compile(r'[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}')
J = r'jobs/[0-9]{8}T[0-9]{6}Z-[0-9a-f]{6}'
U = r'uploads/[0-9a-f]{32}'
ROUTES = {
    'GET': re.compile(rf'inventory|storage|jobs|{J}|{J}/export/(md|txt|docx)|{U}'),
    'POST': re.compile(rf'uploads|{U}/complete|{J}/speakers'),
    'PUT': re.compile(U),
    'DELETE': re.compile(rf'{U}|{J}|workspace'),
}


class MediaBrowser(Browser):
    def csrf(self, handler):
        # Only reached after the adapter has consumed a valid, body-bound AG proof.
        if not getattr(handler, 'verified', False):
            raise ApiError(401, 'unauthorized')

    def begin(self, handler, uid):
        body = handler._read_body()
        raw_name, size, mime = body.get('name'), body.get('size'), body.get('mime', '')
        if not isinstance(raw_name, str) or len(raw_name) > 255 or not isinstance(mime, str):
            raise ApiError(400, 'bad-name')
        name = gc.safe_name(raw_name)
        if name.rsplit('.', 1)[-1].lower() not in gc.INTAKE_EXTS:
            raise ApiError(400, 'unsupported-format')
        if type(size) is not int or not 0 < size <= self.app.cfg['max_bytes']:
            raise ApiError(413, 'too-large')
        token = handler.headers.get('Idempotency-Key', '')
        if not re.fullmatch(r'[a-zA-Z0-9_-]{16,80}', token):
            raise ApiError(400, 'bad-idempotency-key')
        upload_id = hashlib.sha256(f'{uid}:{token}'.encode()).hexdigest()[:32]
        directory = self.uploads / uid / upload_id
        with self.storage_lock:
            active = self._cleanup_uploads()
            if directory.is_dir():
                meta = gc.read_json(directory / 'meta.json', {})
                if (name, size, mime[:100]) != (meta.get('name'), meta.get('size'), meta.get('mime')):
                    raise ApiError(409, 'idempotency-conflict')
                offset = size if meta.get('job_id') else (directory / 'source.part').stat().st_size
            else:
                reserved = sum(u == uid for u, _ in active)
                if reserved >= 2 or len(active) >= 16:
                    raise ApiError(429, 'upload-limit')
                jobs = gc.user_jobs(self.app.data, uid)
                if len(jobs) + reserved >= self.app.cfg['max_saved_jobs']:
                    raise ApiError(429, 'recording-limit')
                if sum((gc.read_meta(p) or {}).get('status') in gc.STATUSES[:4] for p in jobs) + reserved >= 5:
                    raise ApiError(429, 'queue-full')
                check_storage(self.app.cfg, uid, size)
                directory.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                # Publish a complete reservation directory, even if the process dies.
                with tempfile.TemporaryDirectory(dir=self.app.data) as tmp:
                    staging = Path(tmp) / 'upload'
                    staging.mkdir(mode=0o700)
                    (staging / 'source.part').touch(mode=0o600)
                    gc.atomic_write_json(staging / 'meta.json', {'name': name, 'size': size, 'mime': mime[:100],
                                         'expires': time.time() + UPLOAD_TTL})
                    staging.rename(directory)
                offset = 0
        handler._json(201, {'upload_id': upload_id, 'offset': offset, 'chunk_size': CHUNK_SIZE})


class Adapter(Handler):
    def _auth(self):
        if not getattr(self, 'verified', False):
            raise ApiError(401, 'unauthorized')
        return self.uid, {'id': 0, 'language_code': self.language}

    def _job(self, uid, job_id):
        jdir, meta = super()._job(uid, job_id)
        end = epoch(expiry(meta, self.app.cfg['result_retention_days']))
        if end is not None and end <= time.time():
            raise ApiError(410, 'recording-expired')
        return jdir, meta

    def _list_jobs(self, uid):
        now = time.time()
        return [j for j in super()._list_jobs(uid) if (epoch(j.get('expires_at')) or float('inf')) > now]

    def _route(self, method):
        self.verified = False
        parts = self.path.split('/', 3)
        service_health = method == 'GET' and self.path == '/v1/service/health'
        if len(parts) != 4 or parts[1] != 'v1' or not (service_health or WORKSPACE.fullmatch(parts[2])):
            raise ApiError(404, 'not-found')
        workspace, route = parts[2:]
        if self.command != method or method not in ROUTES or not (service_health or ROUTES[method].fullmatch(route)):
            raise ApiError(404, 'not-found')
        ts = self.headers.get('X-Glaud-Time', '')
        nonce = self.headers.get('X-Glaud-Nonce', '')
        if not re.fullmatch(r'[0-9]{10}', ts) or abs(int(ts) - time.time()) > 60 or not re.fullmatch('[0-9a-f]{32}', nonce):
            raise ApiError(401, 'unauthorized')
        length = self.headers.get('Content-Length', '0')
        if self.headers.get('Transfer-Encoding') or not re.fullmatch(r'[0-9]{1,10}', length):
            raise ApiError(411, 'length-required')
        n = int(length)
        if n > (CHUNK_SIZE if method == 'PUT' else MAX_BODY) or (method in ('GET', 'DELETE') and n):
            raise ApiError(413, 'too-large')
        offset = self.headers.get('X-Upload-Offset', '')
        idem = self.headers.get('Idempotency-Key', '')
        language = self.headers.get('X-Glaud-Language', '')
        expected_digest = self.headers.get('X-Glaud-Digest', '')
        canonical = '\n'.join(['glaud-ag-v1', method, self.path, ts, nonce, str(n), offset, idem, language, expected_digest])
        expected = hmac.new(self.server.key, canonical.encode(), 'sha256').hexdigest()
        if not hmac.compare_digest(expected, self.headers.get('X-Glaud-Signature', '')):
            raise ApiError(401, 'unauthorized')
        raw = self.rfile.read(n)
        self._body_taken = True
        if len(raw) != n or not hmac.compare_digest(hashlib.sha256(raw).hexdigest(), expected_digest):
            raise ApiError(401, 'bad-digest')
        # Keep the original buffered socket stream for BaseHTTPRequestHandler.finish().
        original = self.rfile
        self.rfile = io.BytesIO(raw)
        try:
            self.language = language
            self.verified = True
            with self.server.app.browser.storage_lock:
                if abs(int(ts) - time.time()) > 60:
                    raise ApiError(401, 'proof-expired')
                with sqlite3.connect(self.server.registry) as db:
                    db.execute('DELETE FROM nonce WHERE until < ?', (int(time.time()),))
                    try:
                        db.execute('INSERT INTO nonce VALUES (?, ?)', (nonce, int(ts) + 61))
                    except sqlite3.IntegrityError:
                        raise ApiError(401, 'proof-replayed') from None
                    if service_health:
                        db.commit()
                        self._health()
                        return
                    row = db.execute('SELECT uid, purged FROM workspace WHERE id=?', (workspace,)).fetchone()
                    if row is None:
                        uid = secrets.token_hex(8)
                        db.execute('INSERT INTO workspace VALUES (?, ?, 0)', (workspace, uid))
                    else:
                        uid, purged = row
                        if purged and route != 'workspace':
                            raise ApiError(410, 'workspace-deleted')
                    self.uid = uid
                if route == 'workspace':
                    self._purge(workspace, uid)
                elif route == 'inventory':
                    self._inventory(uid)
                elif route == 'uploads' and method == 'POST':
                    self.app.browser.begin(self, uid)
                elif '/export/' in route:
                    job, meta = self._job(uid, route.split('/')[1])
                    self._send_export(job, meta, route.split('/')[3])
                else:
                    self._api(method, route.split('/'), {})
        finally:
            self.rfile = original

    def _health(self):
        cfg = self.app.cfg
        usage = storage_usage(self.app.data)
        try:
            state = subprocess.run(['systemctl', '--user', 'is-active', '--quiet', 'glaud-ag-engine.service'],
                                   timeout=2, capture_output=True, check=False).returncode
            running = True if state == 0 else False if state in (3, 4) else None
        except (OSError, subprocess.TimeoutExpired):
            running = None
        self._json(200, {
            'engine_running': running,
            'last_cleanup_at': (gc.read_json(self.app.data / 'retention-last.json', {}) or {}).get('finished_at'),
            'usage': {'used_bytes': sum(usage['users'].values()), 'reserved_bytes': sum(usage['reserved'].values()),
                      'recordings': sum(usage['jobs'].values())},
            'limits': {'user_storage_bytes': cfg['user_storage_bytes'], 'total_storage_bytes': cfg['total_storage_bytes'],
                       'max_saved_jobs': cfg['max_saved_jobs'], 'max_file_bytes': cfg['max_bytes'],
                       'chunk_bytes': CHUNK_SIZE, 'max_unfinished_uploads': 2, 'max_active_jobs': 5,
                       'min_free_bytes': 1024**3, 'source_days': cfg['retention_days'], 'result_days': cfg['result_retention_days']},
        })

    def _inventory(self, uid):
        usage = storage_usage(self.app.data)
        uploads = []
        for item in (self.app.browser.uploads / uid).glob('*/meta.json'):
            meta = gc.read_json(item, {})
            if not meta or meta.get('expires', 0) <= time.time():
                continue
            part = item.parent / 'source.part'
            uploads.append({'upload_id': item.parent.name, 'bytes': meta.get('size', 0),
                            'offset': part.stat().st_size if part.is_file() else meta.get('size', 0),
                            'expires': int(meta['expires']), 'job_id': meta.get('job_id')})
        jobs = []
        for path in gc.user_jobs(self.app.data, uid):
            meta = gc.read_meta(path)
            if not meta:
                continue
            jobs.append({'job_id': path.name, 'status': meta['status'], 'created_at': meta['created_at'],
                         'finished_at': meta.get('finished_at'), 'bytes': (meta.get('source') or {}).get('bytes', 0),
                         'source_expires_at': expiry(meta, self.app.cfg['retention_days']),
                         'result_expires_at': expiry(meta, self.app.cfg['result_retention_days'])})
        self._json(200, {'jobs': jobs, 'uploads': uploads, 'used_bytes': usage['users'].get(uid, 0),
                         'reserved_bytes': usage['reserved'].get(uid, 0)})

    def _purge(self, workspace, uid):
        # Keep a durable tombstone before touching files. A retry finishes interrupted purges.
        with sqlite3.connect(self.server.registry) as db:
            db.execute('UPDATE workspace SET purged=1 WHERE id=?', (workspace,))
        data = self.app.data
        # Existing queue claims complete under engine ownership; do not delete underneath a runner.
        jobs = gc.user_jobs(data, uid)
        if any(gc.queued_for(data, j.name) for j in jobs):
            raise ApiError(409, 'busy')
        for directory in (data / 'users' / uid, self.app.browser.uploads / uid):
            if directory.exists():
                shutil.rmtree(directory)
        # A removed job can already have emitted an event before its results expired.
        for event in gc.list_outbox(data):
            receipt = gc.read_json(event, {})
            if receipt.get('user') == uid:
                event.unlink(missing_ok=True)
        self._json(200, {'ok': True})


def validate_data(cfg):
    data = cfg['data']
    legacy = Path(os.environ.get('GLAUD_LEGACY_DATA', str(Path.home() / 'glaud-app/data'))).resolve()
    if data == legacy or data in legacy.parents or legacy in data.parents:
        raise ValueError('AG workspaces require a separate data root')
    return data


def build_server(cfg, key, port):
    data = validate_data(cfg)
    if len(key) != 32:
        raise ValueError('GLAUD_WORKER_KEY must encode 32 bytes')
    gc.ensure_dirs(data)
    registry = data / 'ag-registry.sqlite'
    lock = (data / 'ag-adapter.lock').open('a')
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        with sqlite3.connect(registry) as db:
            db.execute('CREATE TABLE IF NOT EXISTS nonce(id TEXT PRIMARY KEY, until INTEGER NOT NULL)')
            db.execute('CREATE TABLE IF NOT EXISTS workspace(id TEXT PRIMARY KEY, uid TEXT UNIQUE NOT NULL, purged INTEGER NOT NULL)')
        app = App(cfg)
        app.browser = MediaBrowser(app)
        # AG owns persistent user preferences, including explicitly saved names.
        app.members.remember_speakers = lambda uid, names: None
        server = ThreadingHTTPServer(('127.0.0.1', port), type('AGAdapter', (Adapter,), {'app': app}))
        server.registry, server.key, server.app, server.lock = registry, key, app, lock
        return server
    except BaseException:
        lock.close()
        raise


if __name__ == '__main__':
    os.umask(0o077)
    if not os.environ.get('GLAUD_DATA'):
        raise SystemExit('Set GLAUD_DATA to the dedicated AG processing directory')
    cfg = gc.load_config()
    data = validate_data(cfg)
    if sys.argv[1:] == ['engine']:
        import engine
        raise SystemExit(engine.main(['run']))
    if sys.argv[1:] == ['cleanup']:
        result = cleanup(cfg)
        # No Telegram consumer runs for AG. The engine's web-only events are
        # superseded by the durable job receipts exposed in its inventory.
        for event in gc.list_outbox(data):
            event.unlink(missing_ok=True)
        gc.atomic_write_json(data / 'retention-last.json', {'finished_at': gc.now_iso(), **result})
    elif sys.argv[1:] in ([], ['serve']):
        build_server(cfg, bytes.fromhex(os.environ['GLAUD_WORKER_KEY']),
                     int(os.environ.get('GLAUD_ADAPTER_PORT', '19220'))).serve_forever()
    else:
        raise SystemExit('usage: adapter.py serve|engine|cleanup')
