"""Where SD's BSB Old Testament (numbered as the Hebrew) puts each English-numbered verse.

    python3 scripts/build-bsb-versification.py /path/to/GNTReader

The same BSB text is compared word by word: GNTReader's public/bsb-interlinear (English numbering)
against public/parallel/bsb/ot. Only verses whose numbers differ are written.
"""
import json,re,difflib,glob,collections,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parent.parent
SD=str(ROOT/'public/parallel/bsb/ot')+'/'
GR=str(Path(sys.argv[1])/'public/bsb-interlinear')+'/'
OUT=ROOT/'src/io/bsbVersification.json'
codes='GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA JON MIC NAM HAB ZEP HAG ZEC MAL'.split()
files=sorted(glob.glob(SD+'*.json'))
key=lambda k:tuple(map(int,k.split('.')))
res={}
for code,f in zip(codes,files):
  h=json.load(open(f))['verses']; e=json.load(open(GR+code+'.json'))['chapters']
  def stream(items):
    words=[];owner=[]
    for k,t in items:
      for w in re.findall(r'[a-z]+',t.lower()):
        words.append(w);owner.append(k)
    return words,owner
  hw,ho=stream((key(k),' '.join(h[k])) for k in sorted(h,key=key))
  ew,eo=stream(((int(c),int(v)),' '.join(p[0] for p in e[c][v] if p[0])) for c in sorted(e,key=int) for v in sorted(e[c],key=int))
  # align chapter-agnostic word streams
  sm=difflib.SequenceMatcher(None,ew,hw,autojunk=False)
  hit=collections.defaultdict(collections.Counter)
  for a,b,n in sm.get_matching_blocks():
    for i in range(n): hit[eo[a+i]][ho[b+i]]+=1
  cnt=collections.Counter(eo); hc=collections.Counter(ho)
  diff={}; missing=[]
  for k in cnt:
    t=sorted(v for v,n in hit[k].items() if n>=max(1,.6*min(hc[v],cnt[k])))
    if not t: missing.append(k); continue
    if t!=[k]: diff[k]=t
  res[code]=diff
  if missing: print(code,'no Hebrew verse found for',missing)
def ref(v): return f'{v[0]}.{v[1]}'
def pack(d):
  # "c.v[-w]=target[+target]": in a range the Hebrew verse rises with the English one.
  items=[];keys=sorted(d);i=0
  while i<len(keys):
    k=keys[i];t=d[k];j=i
    while len(t)==1 and j+1<len(keys) and keys[j+1]==(k[0],keys[j][1]+1) and d[keys[j+1]]==[(t[0][0],t[0][1]+keys[j+1][1]-k[1])]: j+=1
    items.append(ref(k)+(f'-{keys[j][1]}' if j>i else '')+'='+'+'.join(map(ref,t)));i=j+1
  return ' '.join(items)
json.dump({c:pack(d) for c,d in res.items() if d},open(OUT,'w'),separators=(',',':'));open(OUT,'a').write('\n')
