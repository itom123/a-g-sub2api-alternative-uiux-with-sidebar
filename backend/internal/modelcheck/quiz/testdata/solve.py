"""Solves the weekly questions a second time, from their text alone, and compares the answers with the key.

The Go test TestAnswersAgreeWithASecondSolver runs this file. It shares no code with the generators. Python itself runs
the Python programs of the questions.
"""
import collections, contextlib, io, itertools, json, re, sys
from functools import lru_cache


def order(p):
    N=re.search(r'stand in one line: (.*?)\. ',p)[1].split(', ');C=[];n=len(N)
    for c in re.findall(r'^- (.*)\.$',p,re.M):
        for pat,f in [(r'(\w+) stands somewhere before (\w+)',lambda a,b:(lambda P:P[a]<P[b])),(r'Exactly (\d+) (?:people stand|person stands) between (\w+) and (\w+)',lambda k,a,b:(lambda P:abs(P[a]-P[b])==int(k)+1)),
          (r'(\w+) and (\w+) do not stand next to each other',lambda a,b:(lambda P:abs(P[a]-P[b])!=1)),(r'(\w+) stands somewhere between (\w+) and (\w+)',lambda a,b,c:(lambda P:P[b]<P[a]<P[c] or P[c]<P[a]<P[b])),
          (r'(\w+) is number (\d+) from the front or number (\d+) from the back',lambda a,k,j:(lambda P:P[a]+1==int(k) or n-P[a]==int(j))),(r'The person directly behind (\w+) is (\w+) or (\w+)',lambda a,b,c:(lambda P:P[a]+1 in(P[b],P[c])))]:
            m=re.fullmatch(pat,c)
            if m:C.append((set(m.groups())&set(N),f(*m.groups())));break
        else:raise ValueError(c)
    return [', '.join(s) for s in perms(N,C)]
def chinese(p):
    N=re.search(r'排成一队：(.*?)。',p)[1].split('、');C=[];n=len(N)
    for c in re.findall(r'^- (.*)。$',p,re.M):
        for pat,f in [(r'(..)排在(..)的前面，但不一定紧挨着',lambda a,b:(lambda P:P[a]<P[b])),(r'(..)和(..)之间正好有(\d+)个人',lambda a,b,k:(lambda P:abs(P[a]-P[b])==int(k)+1)),(r'(..)和(..)没有紧挨着',lambda a,b:(lambda P:abs(P[a]-P[b])!=1)),
          (r'(..)排在(..)和(..)之间的某个位置，.*',lambda a,b,c:(lambda P:P[b]<P[a]<P[c] or P[c]<P[a]<P[b])),(r'(..)要么是正数第(\d+)位，要么是倒数第(\d+)位',lambda a,k,j:(lambda P:P[a]+1==int(k) or n-P[a]==int(j))),(r'紧跟在(..)后面的人，不是(..)就是(..)',lambda a,b,c:(lambda P:P[a]+1 in(P[b],P[c])))]:
            m=re.fullmatch(pat,c)
            if m:C.append((set(m.groups())&set(N),f(*m.groups())));break
        else:raise ValueError(c)
    return ['、'.join(s) for s in perms(N,C)]
def perms(N,C):
    # place people one by one, test a clue as soon as all its people stand
    out=[];n=len(N);P={}
    use=sorted(N,key=lambda a:-sum(a in s for s,_ in C))
    at=[[f for s,f in C if s and max(use.index(x) for x in s)==i] for i in range(n)]
    def go(i,free):
        if i==n:out.append([x for x,_ in sorted(P.items(),key=lambda t:t[1])]);return
        for q in list(free):
            P[use[i]]=q
            if all(f(P) for f in at[i]):go(i+1,free-{q})
            del P[use[i]]
    go(0,frozenset(range(n)));return out
def liars(p):
    st=re.findall(r'^- (\w+) says: "(.*)\."$',p,re.M);N=[a for a,_ in st];out=[]
    for v in itertools.product([0,1],repeat=len(N)):
        T=dict(zip(N,v));k=sum(v);ok=True
        for a,s in st:
            for pat,f in [(r'(\w+) and (\w+) are of the same kind',lambda x,y:T[x]==T[y]),(r'(\w+) and (\w+) are of different kinds',lambda x,y:T[x]!=T[y]),(r'If (\w+) is a truth-teller, then (\w+) is a truth-teller too',lambda x,y:not T[x] or T[y]),
              (r'Exactly (\d+) of us are truth-tellers',lambda n:k==int(n)),(r'At least (\d+) of us are truth-tellers',lambda n:k>=int(n)),(r'(\w+) is a liar',lambda x:not T[x])]:
                m=re.fullmatch(pat,s)
                if m:
                    if bool(f(*m.groups()))!=bool(T[a]):ok=False
                    break
            else:raise ValueError(s)
            if not ok:break
        if ok:out.append(', '.join(x for x in N if T[x]))
    return out
def chain(p):
    n=int(re.search(r'Start with the number (\d+)',p)[1])
    for s in re.findall(r'^\d+\. (.*)$',p,re.M):
        d=[int(x) for x in re.findall(r'\d+',s)]
        if s=='Multiply the number by itself.':n=n**2
        elif s.startswith('Multiply by'):n*=d[0]
        elif s.startswith('Add the sum'):n+=sum(map(int,str(n)))
        elif s.startswith('Add'):n+=d[0]
        elif s.startswith('Write the digits'):n=int(str(n)[::-1])
        elif 'remainder' in s:n%=d[0]
        elif 'drop the fraction' in s:n//=d[0]
        else:raise ValueError(s)
    return [str(n)]
def trace(p):
    o=io.StringIO()
    with contextlib.redirect_stdout(o):exec(re.search(r'```python\n(.*?)```',p,re.S)[1],{})
    return [o.getvalue().strip().replace(' ',', ')]
calls=trace
def words(p):
    L=re.search(r'list of words: (.*?)\.\n',p)[1].split(', ')
    for s in re.findall(r'^\d+\. (.*)$',p,re.M):
        o=0 if ' odd ' in s else 1;at=lambda f:[f(x) if i%2==o else x for i,x in enumerate(L)]
        if s.startswith('Reverse the letters'):L=at(lambda x:x[::-1])
        elif 'exchange the first and the last letter' in s:L=at(lambda x:x[-1]+x[1:-1]+x[0])
        elif 'move the first letter to the end' in s:L=at(lambda x:x[1:]+x[0])
        elif s.startswith('Move the first'):k=int(re.search(r'\d+',s)[0]);L=L[k:]+L[:k]
        elif 'by the last letter' in s:L=sorted(L,key=lambda x:x[-1])
        elif 'by the second letter' in s:L=sorted(L,key=lambda x:x[1])
        elif s.startswith('Reverse the order'):L=L[::-1]
        elif s.startswith('Remove the word'):k=int(re.search(r'\d+',s)[0]);L=L[:k-1]+L[k:]
        elif s.startswith('Move every word'):k=re.search(r'letter (\w) to',s)[1];L=[x for x in L if k not in x]+[x for x in L if k in x]
        elif s.startswith('Exchange the word'):L=L[:];L[1],L[-1]=L[-1],L[1]
        else:raise ValueError(s)
    return [', '.join(L)]
def pack(p):
    R=int(re.search(r'at most (\d+) kg',p)[1]);I=[(int(a),int(b)) for a,b in re.findall(r'Crate \d+: (\d+) kg, value (\d+)',p)];S={0:0}
    for w,v in I:
        T=dict(S)
        for x,y in S.items():
            if x+w<=R:T[x+w]=max(T.get(x+w,-1),y+v)
        S=T
    return [str(max(S.values()))]
def tour(p):
    L=[l.split()[1:] for l in p.split('\n') if re.match(r'^   [A-Z] ',l) and re.search(r' -( |$)|\d',l) and not re.match(r'^ +A +B',l)];n=len(L);d=[[0 if x=='-' else int(x) for x in l] for l in L]
    @lru_cache(None)
    def f(at,left):
        return d[at][0] if not left else min(d[at][t]+f(t,left-{t}) for t in left)
    return [str(f(0,frozenset(range(1,n))))]
def slide(p):
    G=[l for l in p.split('\n') if re.fullmatch(r'[.#SG]+',l)];n=len(G);s,g=[next((r,c) for r in range(n) for c in range(n) if G[r][c]==k) for k in 'SG'];D={s:0};Q=[s]
    for r,c in Q:
        for a,b in((0,1),(0,-1),(1,0),(-1,0)):
            y,x=r,c
            while 0<=y+a<n and 0<=x+b<n and G[y+a][x+b]!='#':y+=a;x+=b
            if (y,x) not in D:D[y,x]=D[r,c]+1;Q.append((y,x))
    return [str(D[g])]
def lamps(p):
    G=[l for l in p.split('\n') if re.fullmatch(r'[.#]+',l)];n=len(G);L={(r,c) for r,l in enumerate(G) for c,x in enumerate(l) if x=='#'}
    for _ in range(int(re.search(r'after (\d+) rounds',p)[1])):
        C=collections.Counter((r+a,c+b) for r,c in L for a in(-1,0,1) for b in(-1,0,1) if a or b)
        L={k for k,v in C.items() if (v==3 or v==2 and k in L) and 0<=k[0]<n and 0<=k[1]<n}
    return [str(len(L))]


bad = 0
for line in sys.stdin:
    q = json.loads(line)
    if q['id'] == 'choose':
        n, pool, vowels, k, letter = re.search(r'exactly (\d+) different words from this list: (.*?)\.\n.*have exactly (\d+) vowels.*Exactly (\d+) of the chosen words contain the letter (\w)', q['prompt'], re.S).groups()
        a = q['answer'].split(', ')
        ok = len(a) == int(n) == len({w[0] for w in a}) == len({w[-1] for w in a}) and set(a) <= set(pool.split(', ')) and sum(c in 'aeiou' for w in a for c in w) == int(vowels) and sum(letter in w for w in a) == int(k) and [w[1:] for w in a] == sorted(w[1:] for w in a)
    else:
        found = globals()[q['id']](q['prompt'])
        ok = found == [q['answer']]
    if not ok:
        bad += 1
        print(q['id'], q['level'], 'key', q['answer'], 'second solver', None if q['id'] == 'choose' else found[:3])
sys.exit(bad > 0)
