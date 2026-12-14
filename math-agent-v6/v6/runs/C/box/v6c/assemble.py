import json
r=json.load(open("request.json"))
s=r['preamble']+open("helpers").read()+r['header']+open("main").read()
open("scratch.lean","w").write(s)
