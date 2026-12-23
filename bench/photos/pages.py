"""Made-up homework pages with graphs, for testing how photos are read. No official questions, no real names.

    python3 pages.py <folder>    writes one HTML file per page and pages.json (questions, answers, drawings)

Every answer is worked out from the same numbers the graph is drawn from. The wrong choices next to the right one are what
a reader gets by going straight across a photo that is tilted a few degrees.
"""
import json, re

def graph(w, h, x, y, series, xlabel, ylabel, caption, legend=None, yfmt='{:.2f}', xfmt='{:.2f}', rotate=0, bars=False, dots=(), fit=None):
    L, T, B = 78, 14, 74 if rotate else 56; W, H = L + w + (52 if legend else 24), T + h + B + 26
    X = lambda v: L + (v - x[0]) / (x[1] - x[0]) * w; Y = lambda v: T + h - (v - y[0]) / (y[1] - y[0]) * h
    s = [f'<svg width="{W}" height="{H}" viewBox="0 0 {W} {H}" font-family="Liberation Serif, serif" font-size="14">']
    n = round((y[1] - y[0]) / y[2])
    for i in range(n + 1):
        v = y[0] + i * y[2]; s.append(f'<line x1="{L-6}" x2="{L}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#000"/><text x="{L-10}" y="{Y(v)+5:.1f}" text-anchor="end">{yfmt.format(v)}</text>')
        if 0 < i < n: s.append(f'<line x1="{L}" x2="{L+w}" y1="{Y(v):.1f}" y2="{Y(v):.1f}" stroke="#000" stroke-width=".9" stroke-dasharray="1.5 2.5"/>')
    m = round((x[1] - x[0]) / x[2])
    for i in range(m + 1):
        v = x[0] + i * x[2]; t = xfmt.format(v) if not callable(xfmt) else xfmt(v)
        if not bars:
            s.append(f'<line x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{T+h}" y2="{T+h+6}" stroke="#000"/>')
            if 0 < i < m: s.append(f'<line x1="{X(v):.1f}" x2="{X(v):.1f}" y1="{T}" y2="{T+h}" stroke="#000" stroke-width=".9" stroke-dasharray="1.5 2.5"/>')
            s.append(f'<text transform="translate({X(v)+(4 if rotate else 0):.1f} {T+h+(18 if rotate else 21)}) rotate({-rotate})" text-anchor="{"end" if rotate else "middle"}">{t}</text>')
    if bars:
        names, vals = bars; bw = w / len(names)
        for i, (nm, v) in enumerate(zip(names, vals)):
            s.append(f'<rect x="{L+bw*(i+.22):.1f}" y="{Y(v):.1f}" width="{bw*.56:.1f}" height="{T+h-Y(v):.1f}" fill="#999" stroke="#000"/><text x="{L+bw*(i+.5):.1f}" y="{T+h+20}" text-anchor="middle">{nm}</text>')
    s.append(f'<rect x="{L}" y="{T}" width="{w}" height="{h}" fill="none" stroke="#000" stroke-width="1.4"/>')
    for k, pts in enumerate(series):
        s.append('<polyline fill="none" stroke="#000" stroke-width="1.8" %s points="%s"/>' % (['', 'stroke-dasharray="7 4"', 'stroke-dasharray="2 3"'][k], ' '.join(f'{X(a):.1f},{Y(b):.1f}' for a, b in pts)))
        for a, b in pts:
            s.append([f'<circle cx="{X(a):.1f}" cy="{Y(b):.1f}" r="3.6"/>', f'<rect x="{X(a)-3.6:.1f}" y="{Y(b)-3.6:.1f}" width="7.2" height="7.2" fill="#fff" stroke="#000" stroke-width="1.4"/>', f'<path d="M{X(a):.1f} {Y(b)-4.6:.1f}l4.6 8h-9.2z"/>'][k])
        if legend: s.append(f'<text x="{L+w+8}" y="{Y(pts[-1][1])+4:.1f}" font-style="italic">{legend[k]}</text>')
    s += [f'<circle cx="{X(a):.1f}" cy="{Y(b):.1f}" r="3.4"/>' for a, b in dots]
    if fit: s.append(f'<line x1="{X(x[0]):.1f}" y1="{Y(fit[0]):.1f}" x2="{X(x[1]):.1f}" y2="{Y(fit[1]):.1f}" stroke="#000" stroke-width="1.7"/>')
    s.append(f'<text transform="translate(20 {T+h/2:.0f}) rotate(-90)" text-anchor="middle">{ylabel}</text><text x="{L+w/2:.0f}" y="{T+h+B-14}" text-anchor="middle">{xlabel}</text><text x="{L+w/2:.0f}" y="{T+h+B+12}" text-anchor="middle" font-weight="bold">{caption}</text></svg>')
    return ''.join(s)

def table(head, rows, caption):
    return f'<table><caption>{caption}</caption><tr>' + ''.join(f'<th>{c}</th>' for c in head) + '</tr>' + ''.join('<tr>' + ''.join(f'<td>{c}</td>' for c in r) + '</tr>' for r in rows) + '</table>'

CSS = '''*{box-sizing:border-box}body{margin:0;width:816px;height:1056px;background:#fff;font:14.6px/1.36 "Liberation Serif",serif;color:#000;padding:52px 62px}
h1{font-size:18px;margin:0 0 8px;border-bottom:1.6px solid #000;padding-bottom:5px}p{margin:0 0 9px;text-align:justify}svg{display:block;margin:4px auto 8px}
table{border-collapse:collapse;margin:4px auto 12px}caption{font-weight:bold;padding-bottom:4px}td,th{border:1px solid #000;padding:2px 15px;text-align:center;font-weight:normal}
.q{margin:0 0 11px;padding-left:27px;position:relative}.q b{position:absolute;left:0}.c{display:grid;grid-template-columns:1fr 1fr 1fr 1fr;margin-top:3px}.two{display:flex;gap:4px;justify-content:center}'''
def q(n, stem, choices): return f'<div class="q"><b>{n}.</b>{stem}<div class="c">' + ''.join(f'<span>{"ABCD"[i]}.&nbsp; {c}</span>' for i, c in enumerate(choices)) + '</div></div>'
def tex(t): return re.sub(r'<i>(\w)</i>', r'\\(\1\\)', t)

E = 2.718281828
SPRING = [(round(.1 * i, 1), round(.087 * i, 3)) for i in range(1, 11)]
TANK = [(t, 190 - 12.5 * t) for t in (0, 12)]
READ = [(1, 23), (2, 25), (3, 33), (4, 34), (5, 42), (6, 43), (7, 50), (8, 51), (9, 59), (10, 60)]
COOL = [[(t, round(22 + b * E ** (-t / c), 2)) for t in range(0, 31, 5)] for b, c in ((66, 24), (58, 13.5), (48, 7))]
# Each figure as a function of its data, so it can also be drawn with misread values.
FIGURES = {
    'spring 1': (lambda d: graph(470, 205, (0, 1.05, .1), (0, 1, .2), [d], '<tspan font-style="italic">m</tspan> (kg)', '<tspan font-style="italic">d</tspan> (m)', 'Figure 1', xfmt=lambda v: '' if v == 0 else f'{v:.2f}', rotate=45), SPRING),
    'tank A': (lambda d: graph(520, 235, (0, 12, 1), (0, 200, 20), [d], 'Time (minutes)', 'Water in tank (gallons)', 'Figure A', yfmt='{:.0f}', xfmt='{:.0f}'), TANK),
    'tank B': (lambda d: graph(300, 215, (0, 12, 2), (0, 80, 10), [], 'Weeks of practice', 'Pages read per hour', 'Figure B', yfmt='{:.0f}', xfmt='{:.0f}', dots=d[:-2], fit=(d[-2][1], d[-1][1])), READ + [(0, 17.5), (12, 70.3)]),
    'cooling 1': (lambda d: graph(500, 250, (0, 30, 5), (20, 100, 10), [d[i:i + 7] for i in (0, 7, 14)], 'Time (min)', 'Temperature (°C)', 'Figure 1', legend=['foam', 'paper', 'metal'], yfmt='{:.0f}', xfmt='{:.0f}'), COOL[0] + COOL[1] + COOL[2]),
    'cooling 2': (lambda d: graph(330, 175, (0, 3, 1), (0, 10, 2), [], 'Cup', 'Mass evaporated (g)', 'Figure 2', yfmt='{:.0f}', bars=(['foam', 'paper', 'metal'], [v for _, v in d])), [(.5, 3.1), (1.5, 6.9), (2.5, 8.6)]),
}
fig = lambda name: f'<div data-figure="{name}">{FIGURES[name][0](FIGURES[name][1])}</div>'
TABLE = table(['<i>m</i> (kg)', '<i>d</i> (m)'], [['0.20', '0.09'], ['0.40', '0.18'], ['0.60', '0.27'], ['0.80', '0.36'], ['1.00', '0.45']], 'Table 1')
# title, section, passage, then figures and questions in page order: (label, question, choices, answer, exact value, figures it needs)
PAGES = {
    'spring': ('Passage 2', 'ACT Science', 'Students hung a spring from a hook and attached blocks of different mass <i>m</i> to its lower end. For each block they measured the distance <i>d</i> that the spring stretched once the block was at rest. Figure 1 shows <i>d</i>, in meters (m), for each <i>m</i>, in kilograms (kg). The students then repeated the study with a second, stiffer spring; Table 1 shows those results.', [
        'spring 1', TABLE,
        ('1', 'According to Figure 1, when <i>m</i> was 0.90 kg, <i>d</i> was closest to which of the following?', ['0.62 m', '0.70 m', '0.78 m', '0.86 m'], 'C', .087 * 9, ['spring 1']),
        ('2', 'Based on Figure 1, a block that stretched the first spring 0.65 m most likely had a mass closest to which of the following?', ['0.65 kg', '0.75 kg', '0.85 kg', '0.95 kg'], 'B', .65 / .87, ['spring 1']),
        ('3', 'For <i>m</i> = 1.00 kg, the stretch of the first spring (Figure 1) was approximately how much greater than the stretch of the second spring (Table 1)?', ['0.26 m', '0.34 m', '0.42 m', '0.50 m'], 'C', .87 - .45, ['spring 1'])]),
    'tank': ('Homework: Linear Relationships', 'SAT Math', 'Use Figure A for questions 4 and 5, and Figure B for question 6.', [
        'tank A',
        ('4', 'Figure A shows the amount of water in a tank as it drains at a constant rate. According to the graph, how many gallons are in the tank 8 minutes after it starts to drain?', ['80', '90', '100', '110'], 'B', 90, ['tank A']),
        ('5', 'Which of the following is closest to the rate at which the tank in Figure A drains, in gallons per minute?', ['10.5', '12.5', '14.5', '16.5'], 'B', 12.5, ['tank A']),
        'tank B',
        ('6', 'Figure B shows the reading speed of ten students and a line of best fit. According to the line of best fit, what is the predicted number of pages read per hour after 11 weeks of practice?', ['54', '60', '66', '72'], 'C', 17.5 + 4.4 * 11, ['tank B'])]),
    'cooling': ('Passage 5', 'ACT Science', 'Three cups made of different materials were filled with hot water. A student recorded the temperature of the water every 5 minutes (min) for 30 min. Figure 1 shows the results for the foam cup, the paper cup, and the metal cup. Figure 2 shows the mass of water that evaporated from each cup during the 30 min.', [
        'cooling 1', 'cooling 2',
        ('7', 'According to Figure 1, the temperature of the water in the foam cup at 25 min was closest to which of the following?', ['36°C', '40°C', '45°C', '52°C'], 'C', COOL[0][5][1], ['cooling 1']),
        ('8', 'According to Figure 1, how long did it take the water in the paper cup to cool to about 40°C?', ['12 min', '16 min', '20 min', '24 min'], 'B', 15.8, ['cooling 1']),
        ('9', 'According to Figure 2, the mass of water that evaporated from the metal cup was closest to which of the following?', ['6.8 g', '7.6 g', '8.6 g', '9.4 g'], 'C', 8.6, ['cooling 2'])]),
}
def html(name):
    title, _, passage, parts = PAGES[name]
    return f'<!doctype html><meta charset="utf-8"><style>{CSS}</style><h1>{title}</h1><p>{passage}</p>' + ''.join(q(*p[:3]) if isinstance(p, tuple) else p if p.startswith('<') else fig(p) for p in parts)
def questions(name):
    _, _, passage, parts = PAGES[name]
    return [dict(id=p[0], type='multiple_choice', stem=(tex(passage) + '\n\n' if name != 'tank' else '') + tex(p[1]), choices=p[2], answer=p[3], value=p[4], figures=p[5]) for p in parts if isinstance(p, tuple)]

if __name__ == '__main__':
    import os, sys
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    for name in PAGES: open(f'{out}/{name}.html', 'w').write(html(name))
    print({n: [(q['id'], q['answer'], round(q['value'], 3)) for q in questions(n)] for n in PAGES})
