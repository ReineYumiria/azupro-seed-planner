"""Audit the working tree or all Git objects intended for public distribution."""
import argparse,json,pathlib,re,subprocess,hashlib
parser=argparse.ArgumentParser();parser.add_argument('--history',action='store_true');parser.add_argument('--all-objects',action='store_true');args=parser.parse_args()
def git(*values):return subprocess.check_output(['git',*values])
patterns={
 'absolute-windows-path':re.compile(r'\b[A-Za-z]:[\\/]'),
 'absolute-home-path':re.compile(r'/(?:Users|home)/[^\s/]+'),
 'private-key':re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----'),
 'github-token':re.compile(r'gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}'),
 'aws-key':re.compile(r'AKIA[0-9A-Z]{16}'),
 'embedded-image':re.compile(r'data:imag[e]/'),
 'private-sheet-link':re.compile(r'https://docs[.]google[.]com/spreadsheets/d/[A-Za-z0-9_-]+'),
 'game-uid':re.compile(r'\bUID\s*[:：]\s*\d{5,}',re.I),
}
allowed_svg={'docs/assets/seed.svg'}
issues=[];seen=set();checked=0
candidate=pathlib.Path('PUBLIC-CANDIDATES-v1.3.1.json')
if not candidate.exists():candidate=pathlib.Path('PUBLIC-CANDIDATES-v1.3.json')
if not candidate.exists():candidate=pathlib.Path('PUBLIC-CANDIDATES-v1.2.json')
if not candidate.exists():candidate=pathlib.Path('PUBLIC-CANDIDATES-v1.1.json')
allowlist_file=candidate if candidate.exists() else pathlib.Path('PUBLIC-FILES.json')
approved_images=json.loads(candidate.read_text(encoding='utf-8')).get('thirdPartyAssets',{}) if candidate.exists() else {}
allowed=set(json.loads(allowlist_file.read_text(encoding='utf-8'))['files']) if allowlist_file.exists() else None
def inspect(label,path,data):
 global checked
 if data in seen:return
 seen.add(data);checked+=1
 if data.startswith(bytes([137,80,78,71,13,10,26,10])):
  digest=hashlib.sha256(data).hexdigest()
  approved=any(digest==h and (path==f or path=='object') for f,h in approved_images.items())
  if not approved:issues.append([label,path,'unapproved PNG'])
  return
 if pathlib.PurePosixPath(path).suffix.lower() in {'.png','.jpg','.jpeg','.webp','.gif','.zip','.db','.sqlite','.bundle'}:issues.append([label,path,'binary/media asset'])
 if path.endswith('.svg') and path not in allowed_svg:issues.append([label,path,'unapproved SVG'])
 try:text=data.decode('utf-8')
 except UnicodeError:issues.append([label,path,'non UTF-8 asset']);return
 if re.search(r'<sv[g](?:\s|>)',text) and data.replace(bytes([13,10]),bytes([10]))!=pathlib.Path('docs/assets/seed.svg').read_bytes().replace(bytes([13,10]),bytes([10])):issues.append([label,path,'unapproved SVG content'])
 for name,pattern in patterns.items():
  if pattern.search(text):issues.append([label,path,name])
files=git('ls-files','--cached','--others','--exclude-standard','-z').decode().split('\0')[:-1]
for path in files:
 if allowed is not None and path not in allowed:issues.append(['working',path,'outside public allowlist'])
 inspect('working',path,pathlib.Path(path).read_bytes())
if allowed is not None and set(files)!=allowed:issues.append(['working','PUBLIC-FILES.json','allowlist mismatch'])
if args.history or args.all_objects:
 if args.all_objects:
  objects=git('cat-file','--batch-all-objects','--batch-check=%(objectname) %(objecttype)').decode().splitlines()
  entries=[(line.split()[0],'object') for line in objects if line.split()[1]=='blob']
 else:
  entries=[]
  for line in git('rev-list','--objects','HEAD').decode().splitlines():
   pieces=line.split(' ',1)
   if len(pieces)==2 and git('cat-file','-t',pieces[0]).strip()==b'blob':entries.append((pieces[0],pieces[1]))
 for oid,path in entries:inspect(oid,path,git('cat-file','blob',oid))
print(json.dumps({'checkedDistinctBlobs':checked,'workingFiles':len(files),'issues':issues},ensure_ascii=False,indent=2))
raise SystemExit(bool(issues))
