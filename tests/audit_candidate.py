"""Audit the current public candidate. This does not approve publication."""
from pathlib import Path
import subprocess,json,hashlib,re
root=Path(__file__).resolve().parents[1]
manifest_path=root/('PUBLIC-CANDIDATES-v1.3.1.json' if (root/'PUBLIC-CANDIDATES-v1.3.1.json').exists() else 'PUBLIC-CANDIDATES-v1.3.json' if (root/'PUBLIC-CANDIDATES-v1.3.json').exists() else 'PUBLIC-CANDIDATES-v1.2.json' if (root/'PUBLIC-CANDIDATES-v1.2.json').exists() else 'PUBLIC-CANDIDATES-v1.1.json')
manifest=json.loads(manifest_path.read_text(encoding='utf-8'))
files=set(subprocess.check_output(['git','ls-files','--cached','--others','--exclude-standard','-z'],cwd=root).decode().split('\0'))-{''}
issues=[]
recognition=json.loads((root/'docs/data/recognition-manifest.json').read_text(encoding='utf-8'))
paths=[v['path'] for v in recognition['crops']+recognition['digits']]+[recognition['title']]
expected={(root/'docs/data'/v).resolve().relative_to(root).as_posix() for v in paths}
if set(manifest['thirdPartyAssets'])!=expected:issues.append('recognition image allowlist mismatch')
if 'qualityMark' in recognition:issues.append('unused quality reference remains')
if list((root/'docs/assets/icons').glob('*.png')):issues.append('display game images remain')
icons=json.loads((root/'docs/data/icon-manifest.json').read_text(encoding='utf-8'))
if icons.get('seedBases') or any(e['status']=='registered' for e in icons['entries']):issues.append('display image registrations remain')
if files!=set(manifest['files']):issues.append('candidate allowlist mismatch')
patterns=[r'\b[A-Za-z]:[\\/]',r'-----BEGIN [A-Z ]*PRIVATE KEY-----',r'gh[pousr]_[A-Za-z0-9]{20,}',r'github_pat_[A-Za-z0-9_]{20,}',r'AKIA[0-9A-Z]{16}',r'\bUID\s*[:：]\s*\d{5,}',r'https://docs[.]google[.]com/spreadsheets/d/[A-Za-z0-9_-]+']
for f in sorted(files):
 data=(root/f).read_bytes()
 if f.endswith('.png'):
  if f not in manifest['thirdPartyAssets'] or hashlib.sha256(data).hexdigest()!=manifest['thirdPartyAssets'][f]:issues.append(f+': unexpected candidate image')
  continue
 try:text=data.decode('utf-8')
 except UnicodeError:issues.append(f+': unexpected binary');continue
 for pattern in patterns:
  if re.search(pattern,text,re.I):issues.append(f+': sensitive pattern')
 if f.startswith(('test-results/','private-assets/')):issues.append(f+': private data in candidate')
print(json.dumps({'files':len(files),'thirdPartyImages':len(manifest['thirdPartyAssets']),'issues':issues,'publicationApproved':manifest.get('publicationApproved',False),'rightsHolderPermissionConfirmed':False},ensure_ascii=False,indent=2))
raise SystemExit(bool(issues))
