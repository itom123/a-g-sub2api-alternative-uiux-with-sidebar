"""Proposed isolated poller loader. No API requests or credential logging."""
import argparse,os,stat,sys
from pathlib import Path

def token_from_file(path):
 path=Path(path)
 parent=path.parent.lstat()
 if not stat.S_ISDIR(parent.st_mode) or parent.st_uid!=os.geteuid() or stat.S_IMODE(parent.st_mode)!=0o700:
  raise ValueError('token parent must be an owned real private directory')
 # Ancestors must be real and cannot be writable by another user. A home may
 # be traversable; it must not permit replacement by unrelated principals.
 for ancestor in path.parent.parents:
  s=ancestor.lstat()
  if not stat.S_ISDIR(s.st_mode) or s.st_mode&0o022 or s.st_uid not in (0,os.geteuid()):
   raise ValueError('unsafe token ancestor')
 before=path.lstat()
 if not stat.S_ISREG(before.st_mode) or before.st_uid!=os.geteuid() or stat.S_IMODE(before.st_mode)!=0o600:
  raise ValueError('token must be an owned real0600 file')
 fd=os.open(path,os.O_RDONLY|os.O_NOFOLLOW)
 try:
  opened=os.fstat(fd)
  identity=lambda s:(s.st_dev,s.st_ino,s.st_uid,s.st_gid,s.st_mode,s.st_size,s.st_mtime_ns,s.st_ctime_ns)
  if identity(before)!=identity(opened):raise ValueError('token changed during open')
  raw=os.read(fd,8193)
  if identity(opened)!=identity(os.fstat(fd)) or identity(opened)!=identity(path.lstat()):raise ValueError('token changed during read')
 finally:os.close(fd)
 if raw.endswith(b'\n'):raw=raw[:-1]
 if not raw or len(raw)>8192 or any(c<=32 or c>=127 for c in raw):raise ValueError('invalid token encoding or size')
 return raw.decode('ascii')

def launch(token_file,poller,config,execve=os.execve):
 token=token_from_file(token_file)
 environment=dict(os.environ,GITHUB_TOKEN=token)
 # Same current-tools pointer and isolated interpreter as the existing job.
 args=[sys.executable,'-I',str(poller),'--config',str(config)]
 execve(sys.executable,args,environment)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--token-file',type=Path,required=True);p.add_argument('--poller',type=Path,required=True);p.add_argument('--config',type=Path,required=True);a=p.parse_args()
 try:launch(a.token_file,a.poller,a.config)
 except Exception:
  print('poller credential loader refused input; no credential value logged',file=sys.stderr)
  raise SystemExit(1)
