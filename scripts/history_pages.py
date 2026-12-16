"""Generate a small comparison index and a permanent source history for each record."""
from html import escape as esc
import json
from urllib.parse import urlsplit
import re

from collect import validate

BASE = 'https://coolcode.ca/govdatagaps/'


def describe(row, previous):
    checked = [r for r in row['resources'] if r['check']['status'] != 'not_checked']
    passed = sum(r['check']['status'] == 'reachable' for r in checked)
    missing = any(r['check']['status'] == 'unavailable' for r in checked)
    state = ('Record absent' if row['state'] == 'not_found' else '404 or 410' if missing
             else 'Unclear' if passed < len(checked) else 'Reached' if checked else 'Untested')
    events = []
    if previous:
        if previous['state'] != row['state']:
            events.append('Catalogue status changed')
        if previous.get('metadata_modified') != row.get('metadata_modified'):
            events.append('Portal timestamp changed')
        def observations(item):
            return {(r['id'],r['url']):r['check']['status'] for r in item['resources']}
        a,b = observations(previous), observations(row)
        if a.keys() != b.keys():
            events.append('File list or links changed')
        for key in a.keys() & b.keys():
            if a[key] == b[key] or 'not_checked' in (a[key],b[key]):
                continue
            events.append('Reachable again' if b[key]=='reachable' else 'Response changed')
    codes = [r['format']+' '+str(r['check'].get('http_status') or r['check']['status']) for r in checked]
    return dict(state=state, ratio=f'{passed}/{len(checked)}', codes=', '.join(codes),
                events=sorted(set(events)), compared=bool(previous))


def build_history(stage, counter):
    read = lambda file: json.loads(file.read_text(encoding='utf-8'))
    links = read(stage/'related.json')
    captures = read(stage/'data/manifest.json')['captures']
    history, latest, previous = {}, {}, {}
    for capture in reversed(captures):
        snapshot = read(stage/capture['file'])
        validate(snapshot)
        rows = snapshot['datasets']
        for row in rows:
            key = row['id']
            item = describe(row,previous.get(key))
            item.update(id=capture['id'], date=capture['captured_at'])
            history.setdefault(key,[]).append(item)
            latest[key] = row
        previous = {r['id']:r for r in rows}
    urls = [BASE]
    index = {}
    for key, entries in history.items():
        row = latest[key]
        slug,tool,action,relation,note = links.get(key,[key,'datasetexplorer','Explore federal datasets','related','Check the linked catalogue for context.'])
        if relation not in ('source','related') or not note.strip():
            raise ValueError('Check the tool relationship and explanation')
        role = 'CoolCode source' if relation == 'source' else 'Related topic'
        if not re.fullmatch('[a-z0-9-]+',slug) or not re.fullmatch('[a-z0-9-]+',tool):
            raise ValueError('Invalid history or tool path')
        path = 'records/'+slug+'/'
        urls.append(BASE+path)
        other = 'https://coolcode.ca/'+tool+'/'
        entries.reverse()
        index[key] = dict(path=path,tool=other,action=action,role=role,note=note,entries=entries)
        def evidence(item):
            events = ', '.join(item['events']) or ('No tracked change' if item['compared'] else 'First or unpaired check')
            return f"""<li><a href="../../?dataset={key}&amp;capture={item['id']}#detail">{esc(item['date'])}</a>
            <strong>{esc(item['state'])} · {item['ratio']} reached</strong>
            <p>{esc(item['codes'])} · {esc(events)}</p></li>"""
        source = row['source_url']
        if urlsplit(source).hostname != 'open.canada.ca' or urlsplit(source).scheme != 'https':
            raise ValueError('Unexpected catalogue URL')
        label = esc(row['label'])
        folder = stage/path
        folder.mkdir(parents=True)
        (folder/'index.html').write_text(f"""<!doctype html><html lang="en-CA"><head><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>{label} download checks and changes · CoolCode</title>
        <meta name="description" content="See when CoolCode checked {label}, which sampled files responded and what changed between federal catalogue observations.">
        <link rel="canonical" href="{BASE+path}"><link rel="stylesheet" href="../../style.css">{counter}</head>
        <body data-tool-id="govdatagaps"><main class="shell record-history"><a href="../../">← Compare federal datasets</a>
        <p class="eyebrow">DOWNLOAD HISTORY · CANADA</p><h1>{label}</h1><p>{esc(row.get('title') or '')}</p>
        <p><a href="{esc(source)}">Official catalogue record</a> · <a href="{other}">{esc(action)}</a></p>
        <p><strong>{role}</strong> · {esc(note)} The weekly sample can check different files from the ones a tool imports. Check the tool for its own update date.</p><h2>Which downloads responded?</h2><p>Choose a UTC time to see individual URLs and save evidence. Each fraction counts reachable links among those sampled. A blocked or inconclusive request can work from another network. A successful response alone cannot verify the file contents.</p>
        <ol>{''.join(map(evidence,entries))}</ol><p>Changes compare consecutive captures by record ID, portal timestamp, file list and response category for the same resource ID and URL. Samples can vary.</p>
        <a href="/">CoolCode.ca</a></main></body></html>""",encoding='utf-8')
    (stage/'data/history.json').write_text(json.dumps(index,ensure_ascii=False),encoding='utf-8')
    (stage/'sitemap.xml').write_text('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
        ''.join('<url><loc>'+url+'</loc></url>' for url in urls)+'</urlset>')
