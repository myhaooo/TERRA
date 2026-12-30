import sys,re
from pathlib import Path
p=Path('prepare.py')
n=int(sys.argv[1])
s=re.sub(r'lastOperationCard=\d+',f'lastOperationCard={n}',p.read_text())
p.write_text(s)
__file__=str(p.resolve())
exec(s[:s.index('atlas=read')]+s[s.index('evdir=next'):])
