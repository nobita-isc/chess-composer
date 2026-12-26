"""Regression tests for validate-tokens.py: aliases, DTCG object forms, legacy strings."""
import json
import subprocess
import sys
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / 'validate-tokens.py'

PALETTE = {
    '$type': 'color',
    'color': {
        'neutral': {
            '50': {'$value': '#fafafa'},
            '900': {'$value': '#171717'},
        },
    },
}


def run(tmp_path, base, themes=None):
    (tmp_path / 'tokens.json').write_text(json.dumps(base))
    if themes:
        (tmp_path / 'themes').mkdir()
        for name, data in themes.items():
            data = {'$extensions': {'theme': {'name': name}}, **data}
            (tmp_path / 'themes' / f'{name}.json').write_text(json.dumps(data))
    proc = subprocess.run([sys.executable, str(SCRIPT), str(tmp_path)],
                          capture_output=True, text=True)
    return proc.returncode, proc.stdout


def tok(value, **extra):
    return {'$value': value, **extra}


def test_valid_aliases_pass(tmp_path):
    base = {
        'color': {'$type': 'color', 'neutral': {'50': tok('#fafafa')},
                  'semantic': {'background': tok('{color.neutral.50}'),
                               'surface': tok('{color.semantic.background}')}},
        'dimension': {'$type': 'dimension', 'spacing': {'md': tok('16px'),
                                                         'gap': tok('{dimension.spacing.md}')}},
    }
    code, out = run(tmp_path, base)
    assert code == 0, out
    assert '[ERROR]' not in out


def test_untyped_alias_in_untyped_group(tmp_path):
    base = {'color': {'neutral': {'50': tok('#fafafa', **{'$type': 'color'})}},
            'x': {'alias': tok('{color.neutral.50}')}}
    code, out = run(tmp_path, base)
    assert code == 0, out
    assert 'missing $type' not in out


def test_alias_type_beats_group_type(tmp_path):
    base = {'color': {'neutral': {'50': tok('#fafafa', **{'$type': 'color'})}},
            'dimension': {'$type': 'dimension', 'bad': tok('{color.neutral.50}')}}
    code, out = run(tmp_path, base)
    assert code == 0, out


def test_theme_alias_resolves_against_base(tmp_path):
    base = {'color': {'$type': 'color', 'neutral': {'900': tok('#171717')},
                      'semantic': {'background': tok('#ffffff')}}}
    theme = {'color': {'semantic': {'background': tok('{color.neutral.900}')}}}
    code, out = run(tmp_path, base, {'dark': theme})
    assert code == 0, out


def test_dangling_alias(tmp_path):
    base = {'color': {'$type': 'color', 'a': tok('{color.nope}')}}
    code, out = run(tmp_path, base)
    assert code == 1
    assert 'color.a: alias "{color.nope}" points to no token' in out


def test_group_target(tmp_path):
    base = {'color': {'$type': 'color', 'neutral': {'50': tok('#fafafa')},
                      'a': tok('{color.neutral}')}}
    code, out = run(tmp_path, base)
    assert code == 1
    assert 'points to a group, not a token' in out


def test_cycle_reported_on_every_token(tmp_path):
    base = {'x': {'$type': 'color', 'a': tok('{x.b}'), 'b': tok('{x.a}')}}
    code, out = run(tmp_path, base)
    assert code == 1
    lines = [l for l in out.splitlines() if 'is circular' in l]
    assert any(l.startswith('[ERROR] x.a:') for l in lines)
    assert any(l.startswith('[ERROR] x.b:') for l in lines)


def test_type_mismatch(tmp_path):
    base = {'color': {'$type': 'color', 'c': tok('#fafafa')},
            'd': {'x': tok('{color.c}', **{'$type': 'dimension'})}}
    code, out = run(tmp_path, base)
    assert code == 1
    assert 'resolves to $type "color" but the token\'s $type is "dimension"' in out


def test_theme_type_mismatch(tmp_path):
    base = {'color': {'semantic': {'background': tok('#ffffff', **{'$type': 'color'})}},
            'dimension': {'spacing': {'md': tok('16px', **{'$type': 'dimension'})}}}
    theme = {'color': {'semantic': {'background': tok('{dimension.spacing.md}')}}}
    code, out = run(tmp_path, base, {'dark': theme})
    assert code == 1
    assert 'themes/dark.color.semantic.background: alias "{dimension.spacing.md}" resolves to $type "dimension"' in out


def test_theme_only_cycle(tmp_path):
    base = {'x': {'$type': 'color', 'a': tok('{x.b}'), 'b': tok('#ffffff')}}
    theme = {'x': {'b': tok('{x.a}')}}
    code, out = run(tmp_path, base, {'dark': theme})
    assert code == 1
    assert 'themes/dark.x.b: alias "{x.a}" is circular' in out


def test_base_alias_warning(tmp_path):
    base = {'color': {'$type': 'color', 'a': tok('#fafafa'), 'b': tok('{color.a}')}}
    code, out = run(tmp_path, base)
    assert code == 0, out
    assert '[WARN]  tokens.json: 1 alias(es)' in out


def test_no_warning_without_aliases(tmp_path):
    code, out = run(tmp_path, PALETTE)
    assert code == 0, out
    assert 'alias(es)' not in out


def test_untyped_target_reports_at_its_own_path(tmp_path):
    base = {'a': tok('#fafafa'), 'b': {'$type': 'color', 'x': tok('{a}')}}
    code, out = run(tmp_path, base)
    assert code == 1
    assert 'a: missing $type' in out
    assert '"None"' not in out


def test_nested_alias_in_composite(tmp_path):
    shadow = {'color': '{color.neutral.900}', 'offsetX': '0px', 'offsetY': '4px',
              'blur': '8px', 'spread': '0px'}
    base = {'color': {**PALETTE['color'], '$type': 'color'},
            'shadow': {'card': tok(shadow, **{'$type': 'shadow'})}}
    code, out = run(tmp_path, base)
    assert code == 0, out
    shadow['color'] = '{color.missing}'
    code, out = run(tmp_path, base)
    assert code == 1
    assert 'alias "{color.missing}" points to no token' in out


def dim(value, unit='px', type_='dimension'):
    return {'a': {'$type': type_, 'x': tok({'value': value, 'unit': unit})}}


def test_object_forms_pass(tmp_path):
    for base in (dim(16), dim(1.5, 'rem'), dim(200, 'ms', 'duration'), dim(0.3, 's', 'duration')):
        code, out = run(tmp_path, base)
        assert code == 0, out


def test_object_forms_fail(tmp_path):
    for base in (dim(16, 'em'), dim('16'), dim(True), dim(16, 'ms'), dim(200, 'px', 'duration')):
        code, out = run(tmp_path, base)
        assert code == 1, out


def test_legacy_strings_still_pass_and_bad_hex_fails(tmp_path):
    base = {'d': {'$type': 'dimension', 'a': tok('16px'), 'b': tok('1rem'), 'c': tok('1em')},
            't': {'$type': 'duration', 'a': tok('200ms')}}
    code, out = run(tmp_path, base)
    assert code == 0, out
    code, out = run(tmp_path, {'color': {'$type': 'color', 'a': tok('#xyz')}})
    assert code == 1
    assert 'is not valid hex' in out


def test_theme_nested_under_base_token_reports_extra_key(tmp_path):
    base = {'color': {'$type': 'color', 'a': tok('#fafafa')}}
    theme = {'color': {'a': {'hover': tok('#000000')}}}
    code, out = run(tmp_path, base, {'dark': theme})
    assert code == 1
    assert 'key "color.a.hover" not found in base tokens.json' in out
    assert 'Traceback' not in out


def test_warning_counts_aliases_inside_composites(tmp_path):
    shadow = {'color': '{color.a}', 'offsetX': '0px', 'offsetY': '4px', 'blur': '8px', 'spread': '0px'}
    base = {'color': {'$type': 'color', 'a': tok('#fafafa')},
            'shadow': {'card': tok(shadow, **{'$type': 'shadow'})}}
    code, out = run(tmp_path, base)
    assert code == 0, out
    assert '[WARN]  tokens.json: 1 alias(es)' in out


def test_non_finite_numbers_rejected(tmp_path):
    for unit, type_ in (('px', 'dimension'), ('ms', 'duration')):
        for bad in (float('inf'), float('nan')):
            code, out = run(tmp_path, dim(bad, unit, type_))
            assert code == 1, out


def test_alias_with_trailing_newline_is_not_an_alias(tmp_path):
    base = {'color': {'$type': 'color', 'a': tok('#fafafa'), 'b': tok('{color.a}\n')}}
    code, out = run(tmp_path, base)
    assert code == 1
    assert 'color.b: $value' in out and 'is not valid hex' in out
