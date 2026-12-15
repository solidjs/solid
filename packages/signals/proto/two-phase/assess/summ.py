import json,re,collections,os,sys
d='out'; c=collections.Counter(); ex={}; tot=collections.Counter(); per={}
for f in sorted(os.listdir(d)):
    if not f.endswith('.json'): continue
    try: j=json.load(open(os.path.join(d,f)))
    except Exception: tot['badjson']+=1; continue
    for tf in j['testResults']:
        if not tf['assertionResults'] and tf.get('message'): 
            k='FILE: '+tf['message'].split('\n')[0][:100]; c[k]+=1; ex.setdefault(k,(f,'')); continue
        for a in tf['assertionResults']:
            tot[a['status']]+=1
            if a['status']=='failed':
                fm='\n'.join(a.get('failureMessages') or [''])
                u=re.search(r'(UNSUPPORTED|ADAPTER)[^\n]*',fm)
                m=u.group(0)[:120] if u else fm.split('\n')[0][:120]
                if 'UNSUPPORTED' in m or 'ADAPTER' in m: k=re.sub(r'^.*?(UNSUPPORTED|ADAPTER)','\\1',m)
                elif 'expected' in m or 'AssertionError' in m: k='ASSERT'
                else: k=re.sub(r'\d+','N',m)[:100]
                c[k]+=1; ex.setdefault(k,(f,a['title'])); per.setdefault(f,collections.Counter())[k]+=1
print(dict(tot))
for k,v in c.most_common(): print(v,k,'|',ex[k][0])
json.dump({f:dict(v) for f,v in per.items()},open('per.json','w'),indent=0)
