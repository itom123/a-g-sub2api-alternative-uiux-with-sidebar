"""Private credential file transaction. Does not load jobs or call GitHub.

The reviewed operator holds the existing poller lock and has unloaded its idle
job before invoking these functions. No application/installed-record mutation.
"""
import hashlib,json,os,plistlib,stat,tempfile
from pathlib import Path

sha=lambda raw:hashlib.sha256(raw).hexdigest()

def private(path,mode,directory=False):
    s=path.lstat()
    kind=stat.S_ISDIR(s.st_mode) if directory else stat.S_ISREG(s.st_mode)
    if not kind or s.st_uid!=os.geteuid() or stat.S_IMODE(s.st_mode)!=mode:
        raise ValueError('unsafe private credential transaction path')
    return s

def safe_parents(path):
    for parent in path.parents:
        s=parent.lstat()
        if not stat.S_ISDIR(s.st_mode) or s.st_uid not in (0,os.geteuid()) or s.st_mode&0o022:
            raise ValueError('unsafe credential transaction ancestor')

def candidate_agent(original,state):
    agent=plistlib.loads(original);args=agent['ProgramArguments']
    if agent.get('Label')!='local.sub2api.github-pull' or len(args)!=5 or args[1:]!=['-I',str(state/'current/poller.py'),'--config',str(state/'config.json')]:
        raise ValueError('unexpected poller launch arguments')
    if 'GITHUB_TOKEN' in agent.get('EnvironmentVariables',{}):raise ValueError('credential must not be literal in plist')
    agent['ProgramArguments']=[args[0],'-I',str(state/'poller-launch.py'),'--token-file',str(state/'github-token'),'--poller',str(state/'current/poller.py'),'--config',str(state/'config.json')]
    return plistlib.dumps(agent,sort_keys=True)

def atomic(path,raw,mode):
    fd,name=tempfile.mkstemp(prefix='.'+path.name+'-',dir=path.parent)
    try:
        os.fchmod(fd,mode)
        with os.fdopen(fd,'wb') as f:f.write(raw);f.flush();os.fsync(f.fileno())
        os.replace(name,path)
        fd=os.open(path.parent,os.O_RDONLY)
        try:os.fsync(fd)
        finally:os.close(fd)
    finally:
        if os.path.lexists(name):os.unlink(name)

def install(state,plist,loader_raw,token_raw,expected_plist,backup):
    state,plist,backup=map(Path,(state,plist,backup))
    safe_parents(state);safe_parents(plist);private(state,0o700,True);private(plist,0o600)
    targets={'plist':plist,'loader':state/'poller-launch.py','credential':state/'github-token'}
    if sha(plist.read_bytes())!=expected_plist:raise ValueError('plist baseline drift')
    if any(os.path.lexists(targets[n]) for n in ['loader','credential']) or os.path.lexists(backup):
        raise ValueError('first-install paths must be absent')
    # The caller validated the source token through poller_launch.token_from_file.
    # Never put the raw value in receipt/errors; the private receipt has hashes.
    if not token_raw or len(token_raw)>8192 or any(c<=32 or c>=127 for c in token_raw):raise ValueError('invalid credential bytes')
    if backup.parent!=state:raise ValueError('backup must be a new direct private state child')
    original=plist.read_bytes();candidate_plist=candidate_agent(original,state)
    backup.mkdir(mode=0o700);private(backup,0o700,True)
    atomic(backup/'plist.original',original,0o600)
    candidates={'plist':candidate_plist,'loader':loader_raw,'credential':token_raw}
    record={'schema':1,'paths':{n:str(p) for n,p in targets.items()},'original_plist':sha(original),
            'candidate':{n:sha(v) for n,v in candidates.items()},'modes':{'plist':0o600,'loader':0o700,'credential':0o600}}
    atomic(backup/'receipt.json',(json.dumps(record,sort_keys=True,indent=2)+'\n').encode(),0o600)
    try:
        for name in ['loader','credential','plist']:atomic(targets[name],candidates[name],record['modes'][name])
        for n,p in targets.items():private(p,record['modes'][n]);assert sha(p.read_bytes())==record['candidate'][n]
    except Exception:
        rollback(state,plist,backup)
        raise
    return {'state':'credential-files-installed','credential_value_exported':False}

def rollback(state,plist,backup):
    state,plist,backup=map(Path,(state,plist,backup))
    safe_parents(state);safe_parents(plist);private(state,0o700,True);private(backup,0o700,True)
    if backup.parent!=state:raise ValueError('backup must be a direct private state child')
    private(backup/'receipt.json',0o600);private(backup/'plist.original',0o600)
    r=json.loads((backup/'receipt.json').read_bytes());original=(backup/'plist.original').read_bytes()
    targets={'plist':plist,'loader':state/'poller-launch.py','credential':state/'github-token'}
    if r['schema']!=1 or r['paths']!={n:str(p) for n,p in targets.items()} or sha(original)!=r['original_plist']:
        raise ValueError('credential rollback provenance mismatch')
    # Validate EVERY path before ANY restore. Unknown or symlink state stops.
    for n,p in targets.items():
        if not os.path.lexists(p):
            if n=='plist':raise ValueError('missing plist requires manual review')
            continue
        private(p,r['modes'][n])
        allowed={r['candidate'][n]}
        if n=='plist':allowed.add(r['original_plist'])
        if sha(p.read_bytes()) not in allowed:raise ValueError('unknown credential transaction state')
    atomic(plist,original,0o600)
    for n in ['loader','credential']:
        if os.path.lexists(targets[n]):targets[n].unlink()
    return {'state':'credential-files-restored','credential_value_exported':False}
