"""Inventário reproduzível de citações, figuras e páginas; não substitui leitura acadêmica."""
import argparse
import json
import re
from collections import Counter
from pathlib import Path
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--pdf', default='monografia/monografia.pdf')
parser.add_argument('--output', required=True)
args = parser.parse_args()
doc = ROOT / 'monografia/document'
bib = (doc / 'pos_textual/referencias.bib').read_text(encoding='utf-8')
entries = re.findall(r'@\w+\s*\{\s*([^,]+),', bib)
cite_re = re.compile(r'\\(textcite|parencite|autocite|footcite|cite)\*?(?:\[[^\]]*\]){0,2}\{([^}]+)\}')
section_re = re.compile(r'\\(chapter|section|subsection|subsubsection)\{([^\n]+)\}')
citations, visuals, sections = [], [], []
chapter_counts = []
for file in sorted((doc / 'capitulos').glob('cap_*.tex')):
    raw = file.read_text(encoding='utf-8')
    text = '\n'.join(re.split(r'(?<!\\)%', line)[0] for line in raw.splitlines())
    headings = [(m.start(), m.group(1), m.group(2)) for m in section_re.finditer(text)]
    visual_ranges = [(m.start(), m.end()) for m in re.finditer(r'\\begin\{(figure|table)\}.*?\\end\{\1\}', text, re.S)]
    for start, kind, name in headings:
        ranks = {'chapter': 0, 'section': 1, 'subsection': 2, 'subsubsection': 3}
        end = next((p for p, k, n in headings if p > start and ranks[k] <= ranks[kind]), len(text))
        sections.append({'file': str(file.relative_to(ROOT)), 'line': text.count('\n', 0, start) + 1,
                         'kind': kind, 'title': name,
                         'citation_commands_including_children': len(cite_re.findall(text[start:end]))})
    for m in cite_re.finditer(text):
        current = next((name for pos, kind, name in reversed(headings) if pos < m.start()), '')
        paragraph_before = text[text.rfind('\n\n', 0, m.start()) + 2:m.start()]
        citations.append({'file': str(file.relative_to(ROOT)), 'line': text.count('\n', 0, m.start()) + 1,
                          'section': current, 'command': m.group(1), 'keys': m.group(2).split(','),
                          'context': 'crédito de elemento visual' if any(a <= m.start() < b for a,b in visual_ranges) else 'prosa',
                          'form': 'narrativa' if m.group(1) == 'textcite' else 'parentética',
                          'nature': 'direta' if re.search(r'\\enquote\{[^{}]*\}\s*$', paragraph_before) else 'indireta'})
    for m in re.finditer(r'\\begin\{(figure|table)\}(.*?)\\end\{\1\}', text, re.S):
        body = m.group(2)
        label = re.search(r'\\label\{([^}]+)\}', body)
        label = label.group(1) if label else None
        before = text[:m.start()]
        after = re.sub(r'^\s*(?:\\(?:clearpage|FloatBarrier)\s*)*', '', text[m.end():])
        paragraph = after.split('\n\n', 1)[0]
        source = re.search(r'Fonte\s*:', body) is not None
        images = re.findall(r'\\includegraphics(?:\[[^]]*\])?\{([^}]+)\}', body)
        visuals.append({'file': str(file.relative_to(ROOT)), 'line': text.count('\n', 0, m.start()) + 1,
                        'kind': m.group(1), 'label': label, 'caption': bool(re.search(r'\\caption\{', body)),
                        'source': source, 'introduced_by_reference': bool(label and ('\\ref{' + label + '}') in before),
                        'following_prose': bool(paragraph and not re.match(r'\\(?:sub)*section|\\chapter|\\begin|\\end', paragraph)),
                        'following_paragraph': paragraph,
                        'images': [{'path': p, 'exists': (doc / p).exists()} for p in images]})
    local = [c for c in citations if c['file'] == str(file.relative_to(ROOT))]
    chapter_counts.append({'file': file.name, 'commands': len(local),
                           'key_mentions': sum(len(c['keys']) for c in local),
                           'forms': dict(Counter(c['form'] for c in local)),
                           'formulaic_leads': {term: len(re.findall(term + r'(?:\s+\w+){0,2}\s+\\textcite', text, re.I)) for term in ['Segundo', 'De acordo com', 'Conforme', 'À luz']}})

reader = PdfReader(ROOT / args.pdf)
start = reader.get_destination_page_number(reader.named_destinations['chapter.1'])
reference_page = next(i for i, p in enumerate(reader.pages) if re.search(r'(?:^|\n)\s*REFERÊNCIAS\s*(?:\n|$)', p.extract_text() or ''))
pages = []
for i, page in enumerate(reader.pages):
    text = page.extract_text() or ''
    grouped = []
    for annot in page.get('/Annots', []):
        a = annot.get_object()
        dest = str(a.get('/A', {}).get('/D', ''))
        if dest.startswith('cite.0@'):
            key, y = dest[7:], float(a['/Rect'][1])
            if not any(k == key and abs(old_y-y) < 20 for k, old_y in grouped):
                grouped.append((key, y))
    image_area = 0
    def operator(op, operands, cm, tm):
        if op == b'Do':
            obj = page.get('/Resources', {}).get('/XObject', {}).get(operands[0])
            if obj and obj.get_object().get('/Subtype') == '/Image':
                areas.append(abs(cm[0]*cm[3]-cm[1]*cm[2]))
    areas = []
    try: page.extract_text(visitor_operand_before=operator)
    except Exception: pass
    image_area = sum(areas) / (float(page.mediabox.width)*float(page.mediabox.height))
    words = len(text.split())
    zone = 'pré-textual' if i < start else ('referências' if i >= reference_page else 'textual')
    predominantly_visual = zone == 'textual' and ((image_area > .35 and words < 210) or (image_area > .08 and words < 160))
    pages.append({'pdf_page': i+1, 'zone': zone, 'words': words, 'image_area_ratio': round(image_area, 3),
                  'predominantly_visual_heuristic': predominantly_visual,
                  'bibliographic_mentions_estimated': len(grouped), 'keys': [k for k,y in grouped],
                  'review_if_no_citations': zone == 'textual' and not predominantly_visual and not grouped})
used = {key.strip() for c in citations for key in c['keys']}
main_cites = [m.group(2) for m in cite_re.finditer((doc/'main.tex').read_text(encoding='utf-8'))]
used.update(k.strip() for group in main_cites for k in group.split(','))
result = {'method': 'Comandos de citação e menções a chaves são contagens distintas. Páginas usam links PDF agrupados por chave e proximidade vertical (20 pt): estimativas auditáveis, não contagem exata de comandos. Predomínio visual usa área de imagens >35% e <210 palavras, ou área >8% e <160 palavras; requer conferência visual. Páginas sem citações são triagem, nunca presunção de falha acadêmica.',
          'pdf': args.pdf, 'pdf_pages': len(reader.pages), 'bibliography_entries': len(entries),
          'undefined_keys': sorted(used-set(entries)), 'unused_entries': sorted(set(entries)-used),
          'duplicate_keys': [k for k,n in Counter(entries).items() if n > 1],
          'chapter_counts': chapter_counts, 'sections': sections, 'citations': citations, 'visuals': visuals, 'pages': pages,
          'pretextual_citation_keys': main_cites,
          'bibliography_types': dict(Counter(re.findall(r'@(\w+)\s*\{', bib))),
          'mentions_by_key': dict(Counter(k.strip() for c in citations for k in c['keys']))}
dest = ROOT / args.output
dest.parent.mkdir(parents=True, exist_ok=True)
dest.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'chapters': chapter_counts, 'visuals': len(visuals),
                  'missing_images': [v['label'] for v in visuals if any(not i['exists'] for i in v['images'])],
                  'without_introduction': [v['label'] for v in visuals if not v['introduced_by_reference']],
                  'without_following_prose': [v['label'] for v in visuals if not v['following_prose']],
                  'undefined': result['undefined_keys'], 'unused': result['unused_entries'],
                  'pages_without_citations_to_review': [p['pdf_page'] for p in pages if p['review_if_no_citations']]},ensure_ascii=False))
