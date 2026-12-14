from pathlib import Path
import json
d=Path(__file__).parent
o=json.loads((d/'request.json').read_text())
src=o['preamble']+(d/'helpers').read_text()+'\n'+o['header']+' by\n'+(d/'main').read_text()
(d/'scratch.lean').write_text(src)
