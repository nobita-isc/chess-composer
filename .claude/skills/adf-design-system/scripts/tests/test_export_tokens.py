"""Regression tests for export-tokens.py: alias resolution, DTCG objects, native target."""
import json
import re
import subprocess
import sys
from pathlib import Path

ALIAS_TEXT = re.compile(r'\{[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+\}')
SCRIPT = Path(__file__).resolve().parent.parent / 'export-tokens.py'


def tok(value, **extra):
    return {'$value': value, **extra}


FIXTURE = {
    'color': {
        '$type': 'color',
        'neutral': {'50': tok('#fafafa'), '900': tok('#171717')},
        'semantic': {'background': tok('{color.neutral.50}'),
                     'surface': tok('{color.semantic.background}')},
    },
    'dimension': {
        '$type': 'dimension',
        'spacing': {'md': tok('16px'), 'lg': tok({'value': 1.5, 'unit': 'rem'}),
                    'gap': tok('{dimension.spacing.md}'), 'em': tok('2em')},
    },
    'motion': {'$type': 'duration', 'fast': tok('200ms'), 'slow': tok('0.3s')},
    'shadow': {'card': tok({'color': '{color.neutral.50}', 'offsetX': '0px', 'offsetY': '4px',
                            'blur': '8px', 'spread': '0px'}, **{'$type': 'shadow'})},
    'fontFamily': {'sans': tok(['Inter', 'sans-serif'], **{'$type': 'fontFamily'})},
    'font': {'odd': tok(['12px'], **{'$type': 'fontFamily'}),
             'oddType': tok({'fontFamily': ['12px'], 'fontSize': '16px', 'fontWeight': 400,
                             'lineHeight': 1.5, 'letterSpacing': '0px'}, **{'$type': 'typography'})},
    'typography': {'body': tok({'fontFamily': ['Inter'], 'fontSize': '16px', 'fontWeight': 400,
                                'lineHeight': 1.5, 'letterSpacing': '0px'}, **{'$type': 'typography'})},
    'gradient': {'fade': tok([{'color': '{color.neutral.50}', 'position': 0},
                              {'color': '#000000', 'position': 1}], **{'$type': 'gradient'})},
}
DARK = {'$extensions': {'theme': {'name': 'dark'}},
        'color': {'semantic': {'background': tok('{color.neutral.900}')}}}


def write(tmp_path, base, theme=None):
    (tmp_path / 'tokens.json').write_text(json.dumps(base))
    if theme:
        (tmp_path / 'themes').mkdir(exist_ok=True)
        (tmp_path / 'themes' / 'dark.json').write_text(json.dumps(theme))
    return tmp_path


def export(tmp_path, fmt, *extra):
    proc = subprocess.run([sys.executable, str(SCRIPT), str(tmp_path), '--format', fmt, *extra],
                          capture_output=True, text=True)
    return proc


def flat(tmp_path, fmt='json-flat', *extra):
    proc = export(tmp_path, fmt, *extra)
    assert proc.returncode == 0, proc.stderr
    return json.loads(proc.stdout)


def test_json_flat_resolves_aliases(tmp_path):
    out = flat(write(tmp_path, FIXTURE))
    assert out['color.semantic.background'] == '#fafafa'
    assert out['color.semantic.surface'] == '#fafafa'
    assert out['dimension.spacing.gap'] == '16px'
    assert out['shadow.card']['color'] == '#fafafa'
    assert out['gradient.fade'][0]['color'] == '#fafafa'


def test_css_has_no_unresolved_aliases(tmp_path):
    proc = export(write(tmp_path, FIXTURE), 'css')
    assert proc.returncode == 0, proc.stderr
    assert not ALIAS_TEXT.search(proc.stdout)
    assert '--color-semantic-background: #fafafa;' in proc.stdout


def test_theme_css_uses_theme_alias(tmp_path):
    proc = export(write(tmp_path, FIXTURE, DARK), 'css', '--theme', 'dark')
    assert proc.returncode == 0, proc.stderr
    assert '--color-semantic-background: #171717;' in proc.stdout
    assert not ALIAS_TEXT.search(proc.stdout)


def test_dangling_alias_fails_without_output(tmp_path):
    base = {'color': {'$type': 'color', 'a': tok('{color.nope}')}}
    write(tmp_path, base)
    out_file = tmp_path / 'out.css'
    proc = export(tmp_path, 'css', '--output', str(out_file))
    assert proc.returncode == 1
    assert 'alias "{color.nope}" points to no token' in proc.stderr
    assert proc.stdout == ''
    assert not out_file.exists()


def test_group_and_circular_alias_fail(tmp_path):
    write(tmp_path, {'color': {'$type': 'color', 'n': {'50': tok('#fafafa')}, 'a': tok('{color.n}')}})
    proc = export(tmp_path, 'json-flat')
    assert proc.returncode == 1
    assert 'points to a group, not a token' in proc.stderr
    write(tmp_path, {'x': {'$type': 'color', 'a': tok('{x.b}'), 'b': tok('{x.a}')}})
    for fmt in ('css', 'tailwind', 'json-flat', 'native'):
        proc = export(tmp_path, fmt)
        assert proc.returncode == 1
        assert 'is circular' in proc.stderr
        assert proc.stdout == ''


def test_css_renders_dimension_objects(tmp_path):
    proc = export(write(tmp_path, FIXTURE), 'css')
    assert proc.returncode == 0, proc.stderr
    assert '--dimension-spacing-lg: 1.5rem;' in proc.stdout
    write(tmp_path, {'d': {'$type': 'dimension', 'x': tok({'value': 16.0, 'unit': 'px'})}})
    proc = export(tmp_path, 'css')
    assert proc.returncode == 0, proc.stderr
    assert '--d-x: 16px;' in proc.stdout


def test_tailwind_renders_dimension_objects(tmp_path):
    out = json.loads(export(write(tmp_path, FIXTURE), 'tailwind').stdout)
    assert out['theme']['extend']['spacing']['lg'] == '1.5rem'
    assert out['theme']['extend']['colors']['semantic']['background'] == '#fafafa'


def test_json_flat_keeps_dimension_object(tmp_path):
    out = flat(write(tmp_path, FIXTURE))
    assert out['dimension.spacing.lg'] == {'value': 1.5, 'unit': 'rem'}


def test_native_numbers(tmp_path):
    out = flat(write(tmp_path, FIXTURE), 'native')
    assert out['dimension.spacing.md'] == 16 and isinstance(out['dimension.spacing.md'], int)
    assert out['dimension.spacing.lg'] == 24
    assert out['dimension.spacing.gap'] == 16
    assert out['dimension.spacing.em'] == 32
    assert out['motion.fast'] == 200
    assert out['motion.slow'] == 300 and isinstance(out['motion.slow'], int)
    assert out['shadow.card']['offsetY'] == 4
    assert out['shadow.card']['color'] == '#fafafa'
    assert out['color.neutral.50'] == '#fafafa'
    assert out['fontFamily.sans'] == ['Inter', 'sans-serif']


def test_native_typography_keeps_family_and_weight(tmp_path):
    body = flat(write(tmp_path, FIXTURE), 'native')['typography.body']
    assert body['fontFamily'] == ['Inter']
    assert body['fontWeight'] == 400
    assert body['fontSize'] == 16


def test_native_theme_output_file(tmp_path):
    write(tmp_path, FIXTURE, DARK)
    out_file = tmp_path / 'native.json'
    proc = export(tmp_path, 'native', '--theme', 'dark', '--output', str(out_file))
    assert proc.returncode == 0, proc.stderr
    assert json.loads(out_file.read_text())['color.semantic.background'] == '#171717'


def test_native_keeps_font_family_and_non_unit_types(tmp_path):
    out = flat(write(tmp_path, FIXTURE), 'native')
    assert out['font.odd'] == ['12px']
    assert out['font.oddType']['fontFamily'] == ['12px']
    assert out['font.oddType']['fontSize'] == 16


def test_native_leaves_non_finite_objects_alone(tmp_path):
    write(tmp_path, {'d': {'$type': 'dimension', 'x': tok({'value': float('inf'), 'unit': 'px'})}})
    proc = export(tmp_path, 'native')
    assert proc.returncode == 0, proc.stderr
    assert 'Traceback' not in proc.stderr
