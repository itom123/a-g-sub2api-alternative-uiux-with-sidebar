"""No real tokens/network/jobs. Real POSIX files, O_NOFOLLOW and exec on CI."""
import contextlib,hashlib,importlib.util,io,json,os,plistlib,stat,subprocess,sys,tempfile,unittest,urllib.error
from pathlib import Path
from unittest import mock
ROOT=Path(__file__).resolve().parents[1]
def module(name):
 spec=importlib.util.spec_from_file_location('credential_test_'+name,ROOT/(name+'.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
loader=module('poller_launch');files=module('credential_files');poller=module('poller');api=module('github_api')

class StatusTests(unittest.TestCase):
 def test_actual_401_is_clear_in_status_and_never_contains_input(self):
  client=api.GitHub('owner/repo',token='test-only-private-sentinel')
  client.opener=mock.Mock();client.opener.open.side_effect=urllib.error.HTTPError('https://api.github.com/test',401,'Unauthorized',{},io.BytesIO(b'test-only-private-sentinel'))
  with self.assertRaises(api.GitHubError) as caught:client.main_sha()
  self.assertEqual(caught.exception.status,401)
  worker=mock.Mock();worker.once.side_effect=caught.exception;worker.status.side_effect=lambda state,**kw:dict(state=state,**kw)
  output=io.StringIO()
  with mock.patch.object(poller,'read_json',return_value={}),mock.patch.object(poller,'Poller',return_value=worker),mock.patch.object(poller.sys,'platform','darwin'),mock.patch.object(poller.sys,'argv',['poller.py','--config','config.json']),mock.patch.object(poller.os,'umask'),contextlib.redirect_stdout(output):
   self.assertEqual(poller.main(),1)
  row=json.loads(output.getvalue());self.assertEqual(row['reason'],'github-token-rejected-expired-revoked-or-invalid');self.assertNotIn('test-only-private-sentinel',output.getvalue())
 def test_non_401_status_and_failures_keep_existing_disposition(self):
  e=api.GitHubError('not logged');e.status=403
  self.assertEqual(poller.failure_reason(e),'GitHubError');self.assertEqual(poller.failure_reason(poller.Failure('known-safe')),'known-safe')

@unittest.skipUnless(os.name=='posix','real ownership/O_NOFOLLOW/exec requires POSIX CI')
class PosixCredentialTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory(prefix='.credential-fixture-',dir=Path.home());self.root=Path(self.temp.name);self.root.chmod(0o700)
  self.state=self.root/'auto-deploy';self.state.mkdir(mode=0o700)
  self.token=self.state/'source-token';self.token.write_bytes(b'test-only-dummy-value\n');self.token.chmod(0o600)
  self.plist=self.root/'pull.plist'
  self.original=plistlib.dumps(dict(Label='local.sub2api.github-pull',ProgramArguments=[sys.executable,'-I',str(self.state/'current/poller.py'),'--config',str(self.state/'config.json')],StartInterval=300,RunAtLoad=True,EnvironmentVariables={'PATH':'/usr/bin:/bin'}))
  self.plist.write_bytes(self.original);self.plist.chmod(0o600);self.backup=self.state/'credential-backup-fixture'
 def tearDown(self):self.temp.cleanup()
 def install(self):
  value=loader.token_from_file(self.token)
  return files.install(self.state,self.plist,(ROOT/'poller_launch.py').read_bytes(),value.encode(),hashlib.sha256(self.original).hexdigest(),self.backup)
 def test_real_permissions_and_nofollow_race(self):
  self.assertEqual(loader.token_from_file(self.token),'test-only-dummy-value')
  original_open=os.open;captured=[]
  def race(path,flags,*args,**kw):
   if Path(path)==self.token:
    captured.append(flags);self.token.unlink();self.token.symlink_to(self.plist)
   return original_open(path,flags,*args,**kw)
  with mock.patch.object(loader.os,'open',side_effect=race),self.assertRaises(OSError):loader.token_from_file(self.token)
  self.assertTrue(captured[0]&os.O_NOFOLLOW)
 def test_owner_mode_symlink_and_unsafe_parent_reject(self):
  self.token.chmod(0o644)
  with self.assertRaises(ValueError):loader.token_from_file(self.token)
  self.token.chmod(0o600)
  with mock.patch.object(loader.os,'geteuid',return_value=os.geteuid()+1),self.assertRaises(ValueError):loader.token_from_file(self.token)
  self.token.unlink();self.token.symlink_to(self.plist)
  with self.assertRaises(ValueError):loader.token_from_file(self.token)
  self.token.unlink();self.token.write_bytes(b'dummy');self.token.chmod(0o600);self.state.chmod(0o777)
  with self.assertRaises(ValueError):loader.token_from_file(self.token)
 def test_real_exec_keeps_value_out_of_argv_and_output(self):
  probe=self.root/'probe.py'
  probe.write_text("import json,os,sys\nprint(json.dumps(dict(token_present=bool(os.environ.get('GITHUB_TOKEN')),token_in_args=any('test-only-dummy-value' in x for x in sys.argv))))\n")
  r=subprocess.run([sys.executable,'-I',str(ROOT/'poller_launch.py'),'--token-file',str(self.token),'--poller',str(probe),'--config','unused'],capture_output=True,text=True,timeout=5)
  self.assertEqual(r.returncode,0,r.stderr);self.assertEqual(json.loads(r.stdout),dict(token_present=True,token_in_args=False));self.assertNotIn('test-only-dummy-value',r.stdout+r.stderr)
 def test_first_install_and_exact_rollback(self):
  self.install();changed=plistlib.loads(self.plist.read_bytes());before=plistlib.loads(self.original)
  self.assertNotIn(b'test-only-dummy-value',(self.backup/'receipt.json').read_bytes())
  self.assertNotIn('test-only-dummy-value',self.plist.read_text());self.assertNotEqual(changed.pop('ProgramArguments'),before.pop('ProgramArguments'));self.assertEqual(changed,before)
  for name,mode in [('github-token',0o600),('poller-launch.py',0o700)]:self.assertEqual(stat.S_IMODE((self.state/name).stat().st_mode),mode)
  result=files.rollback(self.state,self.plist,self.backup)
  self.assertEqual(result['state'],'credential-files-restored');self.assertEqual(self.plist.read_bytes(),self.original);self.assertFalse((self.state/'github-token').exists())
 def test_partial_failure_automatically_restores_all(self):
  original=files.atomic;raised=False
  def fail(path,raw,mode):
   nonlocal raised
   if path==self.plist and not raised:raised=True;raise OSError('fixture write failure')
   return original(path,raw,mode)
  with mock.patch.object(files,'atomic',side_effect=fail),self.assertRaises(OSError):self.install()
  self.assertEqual(self.plist.read_bytes(),self.original);self.assertFalse((self.state/'github-token').exists());self.assertFalse((self.state/'poller-launch.py').exists())
 def test_unknown_state_refuses_before_any_restore(self):
  self.install();candidate=self.plist.read_bytes();(self.state/'poller-launch.py').write_bytes(b'newer design')
  with self.assertRaises(ValueError):files.rollback(self.state,self.plist,self.backup)
  self.assertEqual(self.plist.read_bytes(),candidate);self.assertTrue((self.state/'github-token').exists())

if __name__=='__main__':unittest.main()
