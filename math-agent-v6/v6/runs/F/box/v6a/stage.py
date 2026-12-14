import json, pathlib
p=pathlib.Path("runs/F/box/v6a")
r=json.loads((p/'request.json').read_text())
parts=[(p/'part1').read_text()]
if (p/'part2').exists(): parts.append((p/'part2').read_text())
body=(p/'body').read_text() if (p/'body').exists() else ' by\n  trivial\n'
(p/'scratch.lean').write_text(r['preamble']+''.join(parts)+r['header']+body)
