"""Bouw de openbare zoekwoorden per menu-item. Uitvoeren met python3 scripts/maak_zoekindex.py."""
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
import hashlib
import html
import json
import re
import subprocess
import unicodedata

ROOT = Path(__file__).resolve().parents[1]


def words(text):
    text = ''.join(c for c in unicodedata.normalize('NFD', text.lower()) if not unicodedata.combining(c))
    text = re.sub(r'mos[\s/-]*mix', 'mosmix', text)
    return {w for w in re.findall('[a-z0-9]+', text) if 2 <= len(w) <= 48 and (not w.isdigit() or len(w) <= 4)}


class Page(HTMLParser):
    # Neem geen broncode, invoerwaarden of gedeelde navigatie op.
    ignore = {'script', 'style', 'svg', 'nav', 'noscript', 'textarea'}
    important = {'title', 'h1', 'h2', 'h3', 'h4', 'summary', 'legend', 'button', 'label', 'option', 'th'}

    def __init__(self):
        super().__init__()
        self.labels, self.body = set(), set()
        self.skip = self.heading = None
        self.scripts = []
        self.inline = []

    def handle_starttag(self, tag, attrs):
        if self.skip:
            return
        attrs = dict(attrs)
        if tag in self.ignore:
            self.skip = tag
            if tag == 'script' and attrs.get('src'):
                self.scripts.append(attrs['src'])
            return
        if tag in self.important:
            self.heading = tag
        for key in ('title', 'aria-label', 'alt', 'placeholder', 'label'):
            self.labels.update(words(attrs.get(key) or ''))
        if tag == 'meta' and attrs.get('name') == 'description':
            self.body.update(words(attrs.get('content') or ''))

    def handle_endtag(self, tag):
        if tag == self.skip:
            self.skip = None
        if tag == self.heading:
            self.heading = None

    def handle_data(self, data):
        if self.skip == 'script':
            self.inline.append(data)
        elif not self.skip:
            (self.labels if self.heading else self.body).update(words(data))


# Alleen statische interface-tekst uit lokale scripts. Voer geen paginacode uit.
CAPTIONS = re.compile(r"""(?:\b(?:label|title|caption|description|text|heading)\s*:|\.(?:title|textContent|innerText)\s*=)\s*['"`]([^'"<>`{}$;\n]{2,180})['"`]""")
TEMPLATE = re.compile(r'<(?:button|option|label|h[1-6]|span|strong|p|div|th|td|small|legend|summary|b)\b[^<>]{0,250}>([^<>$`{};]{2,240})<', re.I)
PHRASE = re.compile(r"""['"`]([A-ZÀ-Ü][a-zA-ZÀ-ÿ0-9 °%/.,·–()-]{2,150})['"`]""")


def interface_words(code):
    for pattern in (CAPTIONS, TEMPLATE, PHRASE):
        for text in pattern.findall(code):
            if pattern is PHRASE and not (re.search(r' [a-zA-Z]', text) or
                                          re.fullmatch(r'[A-Z]{1,2}[a-zà-ÿ]{3,}', text)):
                continue
            if re.search(r'\b(?:function|return|var|const|let|document|window|Arial|Helvetica|Verdana|Roboto|Sans|Object|Array|String|Boolean|Number|Date|Math|Promise|Error)\b|\w\.\w{2,}', text):
                continue
            yield from words(html.unescape(text))


def sources():
    host = (ROOT / 'product-host.html').read_text()
    routes = {}
    for panel, block in re.findall(r'id="panel-([\w-]+)"(.*?)(?=id="panel-|\Z)', host, re.S):
        for frame in re.findall(r'<iframe\b[^>]*>', block):
            attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', frame))
            src = attrs.get('data-src') or attrs.get('data-lazy')
            if src:
                key = 'pluim-' + attrs['data-key'] if panel == 'pluim' else panel
                routes.setdefault(key, []).append(src)
    routes.update({route: [src] for src, route in re.findall(r'src: "([^"]+)",\s*hash: "#(weerkaarten[\w-]*)"', host)})
    routes['guidance'] = ['guidance.html', 'dwd_guidance.html']
    routes['europamaxima'] = ['europa-maxima.html']
    routes['weerkaart-europa'] = ['ecmwf-europa.html', 'ecmwf_overview/index.html', 'ecmwf_weerradar/index.html']
    suite = (ROOT / 'mosmix-suite.js').read_text()
    mos = dict(re.findall(r"\{id:'(\w+)',name:'[^']+',src:'([^']+)'", suite))
    # De catalogus bevat JavaScript-objecten met zowel enkele als dubbele aanhalingstekens.
    catalog = subprocess.check_output(
        ['node', '-'], cwd=ROOT, text=True,
        input=(ROOT / 'menu-data.js').read_text() + '\nconsole.log(JSON.stringify(MENU_PRODUCTS));')
    for product in json.loads(catalog):
        if product.get('restricted'):
            continue
        key = product['id']
        src = product.get('src')
        if src and key != 'weerkaart-europa':
            tab = parse_qs(urlsplit(src).query).get('product', [''])[0]
            yield key, [mos.get(tab, src) if src.startswith('mosmix-werkstation.html') else src]
        else:
            yield key, routes.get(urlsplit(product['href']).fragment, [])


def local_path(src, parent=ROOT):
    url = urlsplit(src)
    if url.scheme or url.netloc:
        return None
    path = ((ROOT if url.path.startswith('/') else parent) / url.path.lstrip('/')).resolve()
    if ROOT not in path.parents:
        return None
    return path / 'index.html' if path.is_dir() else path


def build():
    index = {}
    for key, paths in sources():
        labels, body = set(), set()
        for src in paths:
            path = local_path(src)
            if not path or not path.is_file() or path.suffix != '.html':
                print('Geen lokale pagina:', key, src)
                continue
            page = Page()
            source = path.read_text()
            page.feed(source)
            for module in re.findall(r"""\bfrom\s*['"](\./[^'"]+\.js)['"]""", source):
                page.scripts.append(module)
            for code in page.inline:
                page.body.update(interface_words(code))
            for script in set(page.scripts):
                js = local_path(script, path.parent)
                if not js or js.suffix not in ('.js', '.mjs') or not js.is_file():
                    continue
                if js.name.endswith(('.min.js', '_nav.js', '-suite.js', '-menu.js', '-native-only.js')):
                    continue
                if js.name in ('pluim_mist.js', 'pluim_winter.js') and key != js.stem.replace('_', '-'):
                    continue
                page.body.update(interface_words(js.read_text()))
            labels.update(page.labels)
            body.update(page.body)
        if labels or body:
            index[key] = [' '.join(sorted(labels)), ' '.join(sorted(body - labels))]
        else:
            print('Geen paginatekst:', key)
    return index


if __name__ == '__main__':
    data = build()
    output = '// Gegenereerd door scripts/maak_zoekindex.py\nwindow.WEERLAB_ZOEKINDEX = ' + json.dumps(data, indent=1) + ';\n'
    (ROOT / 'zoekindex.js').write_text(output)
    version = hashlib.sha256(output.encode()).hexdigest()[:12]
    home = ROOT / 'index.html'
    home.write_text(re.sub(r'zoekindex.js\?v=[\w-]+', 'zoekindex.js?v=' + version, home.read_text()))
    print(len(data), 'pagina’s,', len(output), 'tekens')
