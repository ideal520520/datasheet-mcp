import requests, sys, json
sys.stdout.reconfigure(encoding='utf-8')
for pkg in ['winocr','winsdk']:
    try:
        j = requests.get('https://pypi.org/pypi/%s/json' % pkg, timeout=25).json()
        ver = j['info']['version']
        urls = j['releases'].get(ver, [])
        print(pkg, ver, 'requires_python', j['info'].get('requires_python'))
        for u in urls:
            print('   ', u['filename'][:80], u['size'])
    except Exception as e:
        print(pkg, 'ERR', type(e).__name__, str(e)[:100])
