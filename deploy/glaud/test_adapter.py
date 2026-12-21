"""POSIX integration against the pinned Glaud worker. All data and keys are ephemeral."""
import hashlib
import hmac
import http.client
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import threading
import time
import unittest
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import adapter
import engine
import glaud_common as gc
from glaud_retention import cleanup


class MediaTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(dir=Path.home() if os.environ.get('GLAUD_TEST_GPU') == '1' else None)
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cfg = gc.load_config({'GLAUD_DATA': str(self.root / 'pilot')})
        self.key = secrets.token_bytes(32)
        self.start()
        self.workspace, self.other = str(uuid4()), str(uuid4())

    def start(self):
        self.srv = adapter.build_server(self.cfg, self.key, 0)
        self.thread = threading.Thread(target=self.srv.serve_forever, daemon=True)
        self.thread.start()
        self.addCleanup(self.stop, self.srv, self.thread)

    @staticmethod
    def stop(server, thread):
        if thread.is_alive():
            server.shutdown()
            thread.join()
            server.server_close()
            server.lock.close()

    def send(self, method, route, body=b'', *, workspace=None, idem='', offset='', nonce=None, ts=None,
             signature=None, digest=None, expected=200):
        path = '/v1/' + (workspace or self.workspace) + '/' + route
        if isinstance(body, dict):
            body = json.dumps(body).encode()
        nonce = nonce or secrets.token_hex(16)
        ts = str(ts or int(time.time()))
        digest = digest or hashlib.sha256(body).hexdigest()
        msg = '\n'.join(['glaud-ag-v1', method, path, ts, nonce, str(len(body)), offset, idem, '', digest])
        h = {'X-Glaud-Time': ts, 'X-Glaud-Nonce': nonce, 'X-Glaud-Digest': digest,
             'X-Glaud-Signature': signature or hmac.new(self.key, msg.encode(), 'sha256').hexdigest(),
             'X-Upload-Offset': offset, 'Idempotency-Key': idem, 'Content-Length': str(len(body))}
        conn = http.client.HTTPConnection(*self.srv.server_address, timeout=30)
        try:
            conn.request(method, path, body, h)
            r = conn.getresponse()
            payload = r.read()
            self.assertEqual(expected, r.status, (method, route, payload[:100]))
            if 'application/json' in r.getheader('Content-Type', ''):
                return json.loads(payload)
            return payload
        finally:
            conn.close()

    def test_proof_replay_after_restart_and_invalid_requests(self):
        self.send('GET', 'storage', signature='0'*64, expected=401)
        self.send('GET', 'storage', ts=int(time.time())-120, expected=401)
        self.send('GET', 'storage', digest='0'*64, expected=401)
        self.send('GET', 'members', expected=404)
        n = secrets.token_hex(16)
        self.send('GET', 'storage', nonce=n)
        self.stop(self.srv, self.thread)
        self.start()
        self.send('GET', 'storage', nonce=n, expected=401)
        self.send('GET', 'jobs', expected=200)
        health = self.send('GET', 'health', workspace='service')
        self.assertEqual(health['limits']['chunk_bytes'], 4194304)
        self.assertEqual(health['usage']['recordings'], 0)
        self.send('GET', 'health', workspace='service', signature='0'*64, expected=401)
        self.send('POST', 'uploads', {'size': 2**31 + 1, 'name': 'big.wav'}, idem=str(uuid4()), expected=413)
        self.cfg['user_storage_bytes'] = 4
        self.send('POST', 'uploads', {'size': 5, 'name': 'small.wav'}, idem=str(uuid4()), expected=507)

    def test_recording_pipeline(self):
        if os.environ.get('GLAUD_TEST_GPU') == '1':
            voice = self.root / 'voice.wav'
            subprocess.run(['espeak-ng','-w',str(voice),'This is an isolated recording test. ' * 6],check=True)
            subprocess.run(['ffmpeg','-v','error','-i',str(voice),'-ar','96000','-ac','2','-c:a','pcm_s16le',
                            str(self.root / 'media.wav')],check=True)
            audio = (self.root / 'media.wav').read_bytes()
            backend = None
        else:
            from test_engine import FakeBackend
            backend = FakeBackend()
            audio = b'x' * (adapter.CHUNK_SIZE + 8192)
        self.assertGreater(len(audio),adapter.CHUNK_SIZE)
        create = {'name': 'synthetic.wav', 'size': len(audio), 'mime': 'audio/wav'}
        idem = str(uuid4())
        init = self.send('POST', 'uploads', create, idem=idem, expected=201)
        u = 'uploads/' + init['upload_id']
        self.assertEqual(init,self.send('POST','uploads',create,idem=idem,expected=201))
        self.send('POST','uploads',{**create,'name':'different.wav'},idem=idem,expected=409)
        pos = 0
        for start in range(0,len(audio),adapter.CHUNK_SIZE):
            chunk = audio[start:start + adapter.CHUNK_SIZE]
            pos = self.send('PUT',u,chunk,offset=str(start))['offset']
            self.assertEqual(self.send('GET',u)['offset'],pos)
            if start == 0:
                self.send('PUT',u,b'x',offset='0',expected=409)
                self.stop(self.srv,self.thread)
                self.start()
                self.assertEqual(self.send('POST','uploads',create,idem=idem,expected=201)['offset'],pos)
        self.assertEqual(pos,len(audio))
        self.send('GET',u,workspace=self.other,expected=410)
        self.send('DELETE',u,workspace=self.other,expected=410)
        job = self.send('POST',u+'/complete',{},expected=202)['job_id']
        self.assertEqual(self.send('POST',u+'/complete',{})['job_id'],job)
        self.assertTrue(engine.Engine(self.cfg,backend).step())
        detail = self.send('GET','jobs/'+job)
        self.assertEqual(detail['status'],'done',detail.get('error'))
        self.assertGreater(len(detail['utterances']),0)
        self.assertEqual(self.send('GET','jobs',workspace=self.other)['jobs'],[])
        self.send('GET','jobs/'+job,workspace=self.other,expected=404)
        self.send('DELETE','jobs/'+job,workspace=self.other,expected=404)
        who = detail['utterances'][0]['speaker']
        names = {'names': {who: 'Test reader'}}
        self.send('POST','jobs/'+job+'/speakers',names,workspace=self.other,expected=404)
        self.send('POST','jobs/'+job+'/speakers',names)
        for fmt in ('txt','md','docx'):
            route = 'jobs/'+job+'/export/'+fmt
            self.send('GET',route,workspace=self.other,expected=404)
            export = self.send('GET',route)
            self.assertIn(b'Test reader',export) if fmt!='docx' else self.assertEqual(export[:2],b'PK')
        inv = self.send('GET','inventory')
        self.assertEqual(inv['jobs'][0]['job_id'],job)
        self.assertEqual(inv['uploads'][0]['job_id'],job)
        self.assertEqual(inv['reserved_bytes'],0)
        print(f"synthetic bytes={len(audio)} chunks={(len(audio)+adapter.CHUNK_SIZE-1)//adapter.CHUNK_SIZE} "
              f"engine={'GPU' if backend is None else 'fixture'} utterances={len(detail['utterances'])}")
        jdir = next((self.cfg['data']/'users').glob('*/jobs/'+job))
        then = datetime.now(timezone.utc)-timedelta(days=8)
        gc.update_meta(jdir,lambda m:m.update(finished_at=then.strftime('%Y-%m-%dT%H:%M:%SZ')))
        cleanup(self.cfg)
        self.assertEqual(len(list((jdir/'source').glob('*'))),0)
        self.assertTrue(self.send('GET','jobs/'+job)['utterances'])
        gc.update_meta(jdir,lambda m:m.update(finished_at=(then-timedelta(days=23)).strftime('%Y-%m-%dT%H:%M:%SZ')))
        self.send('GET','jobs/'+job,expected=410)
        self.assertEqual(self.send('GET','jobs')['jobs'],[])
        cleanup(self.cfg)
        self.assertFalse(jdir.exists())
        self.send('DELETE','workspace')
        self.send('DELETE','workspace')
        self.send('GET','jobs',expected=410)


if __name__=='__main__':
    unittest.main()
