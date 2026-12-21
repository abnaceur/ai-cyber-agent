"""Measure readable text pairs in both CSS token sets with WCAG relative luminance."""
import json
import re
from pathlib import Path

css = Path('apps/web/app/styles.css').read_text()
palettes = dict(re.findall(r'(:root(?:\[data-theme=light\])?)\{(color-scheme:[^}]+)\}', css))

def luminance(color):
    color = {'white': '#ffffff'}.get(color, color)
    rgb = [int(color[i:i+2], 16) / 255 for i in (1, 3, 5)]
    linear = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb]
    return sum(w * v for w, v in zip([0.2126, 0.7152, 0.0722], linear))

results = []
for selector, block in palettes.items():
    tokens = dict(re.findall(r'--([A-Za-z]+):([^;}]+)', block))
    for fg in ('text', 'muted', 'accent'):
        for bg in ('bg', 'side', 'panel', 'surface'):
            light, dark = sorted((luminance(tokens[fg]), luminance(tokens[bg])), reverse=True)
            ratio = (light + 0.05) / (dark + 0.05)
            results.append({'theme': 'light' if 'light' in selector else 'dark', 'foreground': fg,
                            'background': bg, 'contrast': round(ratio, 2), 'passes': ratio >= 4.5})
assert len(results) == 24
Path('docs/testing/results/contrast.json').write_text(json.dumps(results, indent=2)+'\n')
assert all(pair['passes'] for pair in results)
print('Verified 24 text pairs. Lowest ratio:', min(pair['contrast'] for pair in results))
