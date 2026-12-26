#!/usr/bin/env python3
"""Shared utilities for W3C DTCG design token scripts — tree walking, security, constants."""

import json
import re

# Supported W3C DTCG token types
SUPPORTED_TYPES = {
    'color', 'dimension', 'fontFamily', 'fontWeight', 'duration',
    'cubicBezier', 'number', 'shadow', 'border', 'typography',
    'gradient', 'strokeStyle', 'transition',
}

# Security blocklist patterns — reject any $value containing these
SECURITY_PATTERNS = [
    r'url\(', r'expression\(', r'@import', r'<script',
    r'javascript:', r'eval\(', r'var\(--', r'data:',
]
SECURITY_RE = re.compile('|'.join(SECURITY_PATTERNS), re.IGNORECASE)

# Dimension and duration string forms (DTCG object forms are checked by the callers)
DIMENSION_RE = re.compile(r'^-?\d+(\.\d+)?(px|rem|em)$')
DURATION_RE = re.compile(r'^-?\d+(\.\d+)?(ms|s)$')

# DTCG curly-brace alias: the whole string is one {dot.path}
ALIAS_RE = re.compile(r'\{([^{}]+)\}')


def collect_token_paths(data, parent_path='', inherited_type=None):
    """Walk token tree, yield (dot_path, $type, $value) for each token leaf."""
    current_type = data.get('$type', inherited_type)
    for key, val in data.items():
        if key.startswith('$'):
            continue
        child_path = f'{parent_path}.{key}' if parent_path else key
        if isinstance(val, dict):
            if '$value' in val:
                yield (child_path, val.get('$type', current_type), val['$value'])
            else:
                yield from collect_token_paths(val, child_path, current_type)


def collect_key_paths(data, parent_path=''):
    """Collect all token key paths (for theme consistency checks)."""
    paths = set()
    for key, val in data.items():
        if key.startswith('$'):
            continue
        child_path = f'{parent_path}.{key}' if parent_path else key
        if isinstance(val, dict):
            if '$value' in val:
                paths.add(child_path)
            else:
                paths.update(collect_key_paths(val, child_path))
    return paths


def security_check(value, path):
    """Check $value for security-sensitive patterns. Returns list of error strings."""
    text = json.dumps(value) if not isinstance(value, str) else value
    if SECURITY_RE.search(text):
        return [f'[ERROR] {path}: $value contains blocked security pattern']
    return []


def is_safe_value(value):
    """Check token value against security blocklist. Returns True if safe."""
    text = json.dumps(value) if not isinstance(value, str) else value
    return not SECURITY_RE.search(text)


def deep_merge(base, override):
    """Deep merge override into base (returns new dict)."""
    result = dict(base)
    for key, val in override.items():
        if key in result and isinstance(result[key], dict) and isinstance(val, dict):
            result[key] = deep_merge(result[key], val)
        else:
            result[key] = val
    return result


class AliasError(Exception):
    """An alias that cannot be resolved. `ref` is the {..} text, `reason` the message tail."""

    def __init__(self, ref, reason):
        super().__init__(f'alias "{ref}" {reason}')
        self.ref = ref
        self.reason = reason


def alias_target(value):
    """Return the dot path an alias string points to, or None when value is not an alias."""
    if not isinstance(value, str):
        return None
    match = ALIAS_RE.fullmatch(value)
    return match.group(1) if match else None


def build_token_index(data):
    """Return {path: (own_type, inherited_type, value)} for every token in the tree."""
    index = {}

    def walk(node, parent_path, inherited):
        group_type = node.get('$type', inherited)
        for key, val in node.items():
            if key.startswith('$') or not isinstance(val, dict):
                continue
            path = f'{parent_path}.{key}' if parent_path else key
            if '$value' in val:
                index[path] = (val.get('$type'), group_type, val['$value'])
            else:
                walk(val, path, group_type)

    walk(data, '', None)
    return index


def effective_type(index, path):
    """Own $type; else an alias takes its target's type; else the nearest group $type."""
    seen = set()
    while path in index and path not in seen:
        seen.add(path)
        own, inherited, value = index[path]
        if own:
            return own
        target = alias_target(value)
        if target is None or target not in index:
            return inherited
        path = target
    return None


def _follow(index, target, stack, origin_ref):
    """Follow an alias chain from `target`. Returns (end_path, value, visited_stack)."""
    while True:
        if target in stack:
            cycle = stack[stack.index(target):] + (target,)
            raise AliasError(origin_ref, f'is circular ({" -> ".join(cycle)})')
        if target not in index:
            if any(key.startswith(f'{target}.') for key in index):
                raise AliasError(f'{{{target}}}', 'points to a group, not a token')
            raise AliasError(f'{{{target}}}', 'points to no token')
        value = index[target][2]
        stack = stack + (target,)
        nxt = alias_target(value)
        if nxt is None:
            return target, value, stack
        target = nxt


def resolve_token(index, path):
    """Return (target_path, value) at the end of the alias chain of `path`."""
    value = index[path][2]
    target = alias_target(value)
    if target is None:
        return path, value
    try:
        end, end_value, _ = _follow(index, target, (path,), value)
    except RecursionError:
        raise AliasError(value, 'chain too deep to resolve') from None
    return end, end_value


def resolve_deep(index, value, stack=()):
    """Return value with every alias replaced by its resolved value, recursing into
    dicts, lists and resolved values. `stack` holds the token paths being resolved."""
    try:
        return _resolve_deep(index, value, stack)
    except RecursionError:
        raise AliasError(value if isinstance(value, str) else '{...}',
                         'chain too deep to resolve') from None


def _resolve_deep(index, value, stack):
    target = alias_target(value)
    if target is not None:
        _, end_value, visited = _follow(index, target, tuple(stack), value)
        return _resolve_deep(index, end_value, visited)
    if isinstance(value, dict):
        return {k: _resolve_deep(index, v, stack) for k, v in value.items()}
    if isinstance(value, list):
        return [_resolve_deep(index, v, stack) for v in value]
    return value
