import path from 'node:path';
import type { DependencyEdgeKind } from './types.js';
import type { LanguageParser, ImportResolution, ImportResolutionContext } from './language-registry.js';

export type ParsedImport = {
  kind: DependencyEdgeKind;
  specifier?: string;
  start: number;
  end: number;
};

export type SourceDeclarationKind = 'function' | 'class' | 'interface' | 'type' | 'enum' | 'variable' | 'test';

export type SourceDeclaration = {
  kind: SourceDeclarationKind;
  name: string;
  search_names: string[];
  start: number;
  end: number;
  signature: string | null;
  exported: boolean;
};

export type SourceAnalysis = {
  imports: ParsedImport[];
  exports: string[];
  declarations: SourceDeclaration[];
};

type TokenKind = 'ident' | 'string' | 'number' | 'regex' | 'punct' | 'tpl_head' | 'tpl_mid' | 'tpl_tail';

type Token = {
  kind: TokenKind;
  value: string;
  start: number;
  end: number;
  lineBreakBefore: boolean;
};

const REGEX_PRECEDING_KEYWORDS = new Set([
  'return', 'throw', 'case', 'in', 'instanceof', 'typeof', 'void',
  'delete', 'new', 'await', 'yield', 'of', 'else', 'do'
]);

const REGEX_PRECEDING_PUNCTS = new Set([
  '(', '[', '{', ',', ';', ':', '=', '?', '!', '&', '|', '^', '~',
  '+', '-', '*', '/', '%', '>', '=>', '...', '&&', '||', '??',
  '==', '!=', '===', '!==', '<=', '>='
]);

const THREE_CHAR_PUNCTS = new Set(['...', '===', '!==', '>>>', '**=', '&&=', '||=', '??=']);
const TWO_CHAR_PUNCTS = new Set([
  '=>', '?.', '&&', '||', '??', '==', '!=', '<=', '>=',
  '++', '--', '<<', '>>', '**', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^='
]);

const CLASS_MODIFIERS = new Set([
  'public', 'private', 'protected', 'readonly', 'static', 'abstract',
  'override', 'declare', 'async', 'accessor', 'get', 'set'
]);

const STATEMENT_CONTINUATION_PUNCTS = new Set([
  '=', ',', '(', '[', ':', '?', '&&', '||', '??', '=>', '+', '-', '*', '/', '%',
  '&', '|', '^', '<', '>', '<=', '>=', '==', '!=', '===', '!==', '.', '?.', '...', '!'
]);

const STATEMENT_CONTINUATION_KEYWORDS = new Set([
  'return', 'throw', 'await', 'yield', 'new', 'typeof', 'void', 'delete',
  'in', 'instanceof', 'of', 'case', 'extends', 'implements', 'as', 'satisfies'
]);

const NEXT_LINE_CONTINUATION_PUNCTS = new Set([
  '.', '?.', '?', ':', '&&', '||', '??', '|', '&', '+', '-', '*', '/', '%',
  '==', '!=', '===', '!==', '<=', '>=', '=>', '='
]);

function isIdentStart(code: number): boolean {
  return (code >= 65 && code <= 90)
    || (code >= 97 && code <= 122)
    || code === 95
    || code === 36
    || code >= 128;
}

function isIdentPart(code: number): boolean {
  return isIdentStart(code) || (code >= 48 && code <= 57);
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function unescapeChar(content: string, idx: number): { ch: string; next: number } {
  const esc = content[idx];
  if (esc === 'n') return { ch: '\n', next: idx + 1 };
  if (esc === 'r') return { ch: '\r', next: idx + 1 };
  if (esc === 't') return { ch: '\t', next: idx + 1 };
  if (esc === '0') return { ch: '\0', next: idx + 1 };
  if (esc === 'x' && idx + 2 < content.length) {
    const hex = content.slice(idx + 1, idx + 3);
    if (/^[0-9a-fA-F]{2}$/.test(hex)) return { ch: String.fromCharCode(parseInt(hex, 16)), next: idx + 3 };
  }
  if (esc === 'u') {
    if (content[idx + 1] === '{') {
      const close = content.indexOf('}', idx + 2);
      if (close !== -1) {
        const cp = parseInt(content.slice(idx + 2, close), 16);
        if (!Number.isNaN(cp)) return { ch: String.fromCodePoint(cp), next: close + 1 };
      }
    } else if (idx + 4 < content.length) {
      const hex = content.slice(idx + 1, idx + 5);
      if (/^[0-9a-fA-F]{4}$/.test(hex)) return { ch: String.fromCharCode(parseInt(hex, 16)), next: idx + 5 };
    }
  }
  return { ch: esc ?? '', next: idx + 1 };
}

function readStringLiteral(content: string, start: number, file: string): { value: string; end: number } {
  const quote = content[start];
  let i = start + 1;
  let value = '';
  while (i < content.length) {
    const ch = content[i];
    if (ch === quote) return { value, end: i + 1 };
    if (ch === '\\') {
      if (content[i + 1] === '\n') { i += 2; continue; }
      if (content[i + 1] === '\r' && content[i + 2] === '\n') { i += 3; continue; }
      const unescaped = unescapeChar(content, i + 1);
      value += unescaped.ch;
      i = unescaped.next;
      continue;
    }
    if (ch === '\n' || ch === '\r') throw new SyntaxError(`Unterminated string literal in ${file}`);
    value += ch;
    i += 1;
  }
  throw new SyntaxError(`Unterminated string literal in ${file}`);
}

function readTemplateSegment(content: string, start: number, isHead: boolean, file: string): {
  kind: 'string' | 'tpl_head' | 'tpl_mid' | 'tpl_tail';
  value: string;
  end: number;
} {
  let i = start + 1;
  let value = '';
  while (i < content.length) {
    const ch = content[i];
    if (ch === '`') {
      return { kind: isHead ? 'string' : 'tpl_tail', value, end: i + 1 };
    }
    if (ch === '$' && content[i + 1] === '{') {
      return { kind: isHead ? 'tpl_head' : 'tpl_mid', value, end: i + 2 };
    }
    if (ch === '\\') {
      const unescaped = unescapeChar(content, i + 1);
      value += unescaped.ch;
      i = unescaped.next;
      continue;
    }
    value += ch;
    i += 1;
  }
  throw new SyntaxError(`Unterminated template literal in ${file}`);
}

function canStartRegex(prev: Token | undefined, content: string, pos: number): boolean {
  const next = content[pos + 1];
  if (!next || next === '/' || next === '*' || next === '=') return false;
  if (!prev) return true;
  if (prev.kind === 'punct' && prev.value === '<') return false;
  if (prev.kind === 'ident') return REGEX_PRECEDING_KEYWORDS.has(prev.value);
  if (prev.kind === 'punct') return REGEX_PRECEDING_PUNCTS.has(prev.value);
  return prev.kind === 'tpl_head' || prev.kind === 'tpl_mid';
}

function tryReadRegex(content: string, start: number): number {
  let i = start + 1;
  let inClass = false;
  while (i < content.length) {
    const ch = content[i];
    if (ch === '\n' || ch === '\r') return -1;
    if (ch === '\\') { i += 2; continue; }
    if (ch === '[') { inClass = true; i += 1; continue; }
    if (ch === ']') { inClass = false; i += 1; continue; }
    if (ch === '/' && !inClass) {
      i += 1;
      while (i < content.length && /[a-zA-Z]/.test(content[i])) i += 1;
      return i;
    }
    i += 1;
  }
  return -1;
}

function readNumberEnd(content: string, start: number): number {
  let i = start;
  while (i < content.length && /[0-9a-fA-FxXoObBn_.]/.test(content[i])) {
    if ((content[i] === 'e' || content[i] === 'E') && (content[i + 1] === '+' || content[i + 1] === '-')) {
      i += 2;
      continue;
    }
    i += 1;
  }
  return i;
}

function skipWhitespaceAndComments(content: string, start: number, file: string): { index: number; sawLineBreak: boolean } {
  let i = start;
  let sawLineBreak = false;
  if (i === 0 && content.startsWith('#!')) {
    const nl = content.indexOf('\n');
    i = nl === -1 ? content.length : nl + 1;
    sawLineBreak = true;
  }
  while (i < content.length) {
    const ch = content[i];
    if (ch === '\n' || ch === '\r') { sawLineBreak = true; i += 1; continue; }
    if (ch === ' ' || ch === '\t' || ch === '\f' || ch === '\v' || ch === '\uFEFF') { i += 1; continue; }
    if (ch === '/' && content[i + 1] === '/') {
      const nl = content.indexOf('\n', i + 2);
      i = nl === -1 ? content.length : nl;
      continue;
    }
    if (ch === '/' && content[i + 1] === '*') {
      const end = content.indexOf('*/', i + 2);
      if (end === -1) throw new SyntaxError(`Unterminated block comment in ${file}`);
      const sliceEnd = end + 2;
      if (content.slice(i, sliceEnd).includes('\n')) sawLineBreak = true;
      i = sliceEnd;
      continue;
    }
    break;
  }
  return { index: i, sawLineBreak };
}

function tokenize(content: string, file: string): Token[] {
  const tokens: Token[] = [];
  const templateBraceStack: number[] = [];
  let braceDepth = 0;
  let i = 0;

  while (i < content.length) {
    const skipped = skipWhitespaceAndComments(content, i, file);
    i = skipped.index;
    if (i >= content.length) break;

    const lineBreakBefore = skipped.sawLineBreak;
    const ch = content[i];
    const code = content.charCodeAt(i);

    if (ch === '}' && templateBraceStack.length > 0 && braceDepth - 1 === templateBraceStack[templateBraceStack.length - 1]) {
      braceDepth -= 1;
      templateBraceStack.pop();
      const seg = readTemplateSegment(content, i, false, file);
      tokens.push({ kind: seg.kind, value: seg.value, start: i, end: seg.end, lineBreakBefore });
      if (seg.kind === 'tpl_mid') {
        templateBraceStack.push(braceDepth);
        braceDepth += 1;
      }
      i = seg.end;
      continue;
    }

    if (ch === "'" || ch === '"') {
      const str = readStringLiteral(content, i, file);
      tokens.push({ kind: 'string', value: str.value, start: i, end: str.end, lineBreakBefore });
      i = str.end;
      continue;
    }

    if (ch === '`') {
      const seg = readTemplateSegment(content, i, true, file);
      tokens.push({ kind: seg.kind, value: seg.value, start: i, end: seg.end, lineBreakBefore });
      if (seg.kind === 'tpl_head') {
        templateBraceStack.push(braceDepth);
        braceDepth += 1;
      }
      i = seg.end;
      continue;
    }

    if (ch === '/' && canStartRegex(tokens[tokens.length - 1], content, i)) {
      const regexEnd = tryReadRegex(content, i);
      if (regexEnd !== -1) {
        tokens.push({ kind: 'regex', value: content.slice(i, regexEnd), start: i, end: regexEnd, lineBreakBefore });
        i = regexEnd;
        continue;
      }
    }

    if (isIdentStart(code)) {
      let end = i + 1;
      while (end < content.length && isIdentPart(content.charCodeAt(end))) end += 1;
      tokens.push({ kind: 'ident', value: content.slice(i, end), start: i, end, lineBreakBefore });
      i = end;
      continue;
    }

    if (isDigit(code) || (ch === '.' && i + 1 < content.length && isDigit(content.charCodeAt(i + 1)))) {
      const end = readNumberEnd(content, i);
      tokens.push({ kind: 'number', value: content.slice(i, end), start: i, end, lineBreakBefore });
      i = end;
      continue;
    }

    const three = content.slice(i, i + 3);
    const two = content.slice(i, i + 2);
    let punct = ch;
    if (THREE_CHAR_PUNCTS.has(three)) punct = three;
    else if (TWO_CHAR_PUNCTS.has(two)) punct = two;

    if (punct === '{') braceDepth += 1;
    else if (punct === '}') braceDepth = Math.max(0, braceDepth - 1);

    tokens.push({ kind: 'punct', value: punct, start: i, end: i + punct.length, lineBreakBefore });
    i += punct.length;
  }

  return tokens;
}

function isPunct(tok: Token | undefined, value: string): boolean {
  return tok?.kind === 'punct' && tok.value === value;
}

function isIdent(tok: Token | undefined, value?: string): boolean {
  if (tok?.kind !== 'ident') return false;
  return value === undefined ? true : tok.value === value;
}

function findMatching(tokens: Token[], openIndex: number, open: string, close: string): number {
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'punct' && tok.value === open) depth += 1;
    else if (tok.kind === 'punct' && tok.value === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingAngle(tokens: Token[], openIndex: number): number {
  let angleDepth = 0;
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok.kind !== 'punct') continue;
    if (tok.value === '(') parenDepth += 1;
    else if (tok.value === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (tok.value === '{') braceDepth += 1;
    else if (tok.value === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (tok.value === '[') bracketDepth += 1;
    else if (tok.value === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    else if (parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
      if (tok.value === '<') angleDepth += 1;
      else if (tok.value === '>') {
        angleDepth -= 1;
        if (angleDepth === 0) return i;
      } else if (tok.value === '>>') {
        angleDepth -= 2;
        if (angleDepth <= 0) return i;
      } else if (tok.value === '>>>') {
        angleDepth -= 3;
        if (angleDepth <= 0) return i;
      } else if (tok.value === ';') {
        return -1;
      }
    }
  }
  return -1;
}

function firstArgString(tokens: Token[], openParenIndex: number, closeParenIndex: number): string | undefined {
  let firstArgEnd = closeParenIndex;
  let depth = 0;
  for (let i = openParenIndex + 1; i < closeParenIndex; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'punct') {
      if (tok.value === '(' || tok.value === '[' || tok.value === '{') depth += 1;
      else if (tok.value === ')' || tok.value === ']' || tok.value === '}') depth = Math.max(0, depth - 1);
      else if (tok.value === ',' && depth === 0) { firstArgEnd = i; break; }
    }
  }
  if (firstArgEnd === openParenIndex + 2 && tokens[openParenIndex + 1].kind === 'string') {
    return tokens[openParenIndex + 1].value;
  }
  return undefined;
}

function isStatementBoundary(tokens: Token[], index: number): boolean {
  if (index === 0) return true;
  const prev = tokens[index - 1];
  const curr = tokens[index];
  if (prev.kind === 'punct' && (prev.value === ';' || prev.value === '{' || prev.value === '}')) return true;
  if (!curr.lineBreakBefore) return false;
  if (prev.kind === 'punct' && STATEMENT_CONTINUATION_PUNCTS.has(prev.value)) return false;
  if (prev.kind === 'ident' && STATEMENT_CONTINUATION_KEYWORDS.has(prev.value)) return false;
  return true;
}

function skipOptionalImportAttributes(tokens: Token[], index: number): number {
  let i = index;
  if (isIdent(tokens[i], 'with') || isIdent(tokens[i], 'assert')) {
    if (isPunct(tokens[i + 1], '{')) {
      const close = findMatching(tokens, i + 1, '{', '}');
      if (close !== -1) i = close + 1;
    }
  }
  if (isPunct(tokens[i], ';')) i += 1;
  return i;
}

function findStatementEnd(tokens: Token[], startIndex: number): number {
  let braceDepth = 0;
  let parenDepth = 0;
  let bracketDepth = 0;
  for (let i = startIndex; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (i > startIndex && braceDepth === 0 && parenDepth === 0 && bracketDepth === 0) {
      if (isPunct(tok, ';')) return i;
      if (tok.lineBreakBefore) {
        const prev = tokens[i - 1];
        const prevContinues = (prev.kind === 'punct' && STATEMENT_CONTINUATION_PUNCTS.has(prev.value))
          || (prev.kind === 'ident' && STATEMENT_CONTINUATION_KEYWORDS.has(prev.value));
        const currContinues = (tok.kind === 'punct' && NEXT_LINE_CONTINUATION_PUNCTS.has(tok.value))
          || isIdent(tok, 'extends') || isIdent(tok, 'implements');
        if (!prevContinues && !currContinues) return i - 1;
      }
    }
    if (tok.kind === 'punct') {
      if (tok.value === '{') braceDepth += 1;
      else if (tok.value === '}') {
        if (braceDepth === 0) return i - 1;
        braceDepth -= 1;
      } else if (tok.value === '(') parenDepth += 1;
      else if (tok.value === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (tok.value === '[') bracketDepth += 1;
      else if (tok.value === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    }
  }
  return tokens.length - 1;
}

function collectPatternNames(tokens: Token[], startIndex: number, endIndex: number, output: Set<string>): void {
  let i = startIndex;
  while (i < endIndex) {
    const tok = tokens[i];
    if (isPunct(tok, '...')) { i += 1; continue; }
    if (isPunct(tok, '{')) {
      const close = findMatching(tokens, i, '{', '}');
      if (close === -1 || close >= endIndex) return;
      collectObjectPatternNames(tokens, i + 1, close, output);
      return;
    }
    if (isPunct(tok, '[')) {
      const close = findMatching(tokens, i, '[', ']');
      if (close === -1 || close >= endIndex) return;
      collectArrayPatternNames(tokens, i + 1, close, output);
      return;
    }
    if (tok.kind === 'ident') {
      output.add(tok.value);
      return;
    }
    i += 1;
  }
}

function splitTopLevelItems(tokens: Token[], start: number, end: number): Array<{ start: number; end: number }> {
  const items: Array<{ start: number; end: number }> = [];
  let itemStart = start;
  let depth = 0;
  for (let i = start; i < end; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'punct') {
      if (tok.value === '(' || tok.value === '[' || tok.value === '{') depth += 1;
      else if (tok.value === ')' || tok.value === ']' || tok.value === '}') depth = Math.max(0, depth - 1);
      else if (tok.value === ',' && depth === 0) {
        if (itemStart < i) items.push({ start: itemStart, end: i });
        itemStart = i + 1;
      }
    }
  }
  if (itemStart < end) items.push({ start: itemStart, end });
  return items;
}

function findTopLevelPunct(tokens: Token[], start: number, end: number, punct: string): number {
  let depth = 0;
  for (let i = start; i < end; i += 1) {
    const tok = tokens[i];
    if (tok.kind === 'punct') {
      if (tok.value === '(' || tok.value === '[' || tok.value === '{') depth += 1;
      else if (tok.value === ')' || tok.value === ']' || tok.value === '}') depth = Math.max(0, depth - 1);
      else if (tok.value === punct && depth === 0) return i;
    }
  }
  return -1;
}

function collectObjectPatternNames(tokens: Token[], start: number, end: number, output: Set<string>): void {
  for (const item of splitTopLevelItems(tokens, start, end)) {
    if (isPunct(tokens[item.start], '...')) {
      collectPatternNames(tokens, item.start + 1, item.end, output);
      continue;
    }
    const colon = findTopLevelPunct(tokens, item.start, item.end, ':');
    if (colon !== -1) {
      const eq = findTopLevelPunct(tokens, colon + 1, item.end, '=');
      collectPatternNames(tokens, colon + 1, eq === -1 ? item.end : eq, output);
    } else {
      const eq = findTopLevelPunct(tokens, item.start, item.end, '=');
      collectPatternNames(tokens, item.start, eq === -1 ? item.end : eq, output);
    }
  }
}

function collectArrayPatternNames(tokens: Token[], start: number, end: number, output: Set<string>): void {
  for (const item of splitTopLevelItems(tokens, start, end)) {
    const eq = findTopLevelPunct(tokens, item.start, item.end, '=');
    collectPatternNames(tokens, item.start, eq === -1 ? item.end : eq, output);
  }
}

function extractClassSearchNames(tokens: Token[], openBrace: number, closeBrace: number, fallback: string): string[] {
  const names = new Set<string>([fallback]);
  let i = openBrace + 1;
  while (i < closeBrace) {
    if (isPunct(tokens[i], ';')) { i += 1; continue; }
    // Skip decorators on class members
    while (i < closeBrace && isPunct(tokens[i], '@')) {
      i += 1;
      while (i < closeBrace && (tokens[i].kind === 'ident' || isPunct(tokens[i], '.'))) i += 1;
      if (i < closeBrace && isPunct(tokens[i], '(')) {
        const close = findMatching(tokens, i, '(', ')');
        i = close === -1 ? closeBrace : close + 1;
      }
    }
    // Skip modifiers
    while (i < closeBrace && ((tokens[i].kind === 'ident' && CLASS_MODIFIERS.has(tokens[i].value)) || isPunct(tokens[i], '*'))) {
      // Stop if modifier is actually the member name (e.g. `get() {}` or `static = 1`)
      const next = tokens[i + 1];
      if (isPunct(next, '(') || isPunct(next, '<') || isPunct(next, ':') || isPunct(next, '=') || isPunct(next, ';') || isPunct(next, '?') || isPunct(next, '!')) {
        break;
      }
      i += 1;
    }
    if (i >= closeBrace) break;
    const tok = tokens[i];
    if (tok.kind === 'ident' || tok.kind === 'string') {
      names.add(tok.value);
      i += 1;
    } else if (isPunct(tok, '[')) {
      const close = findMatching(tokens, i, '[', ']');
      i = close === -1 ? closeBrace : close + 1;
    } else {
      i += 1;
    }
    // Advance to end of this class member
    i = skipClassMemberBody(tokens, i, closeBrace);
  }
  return Array.from(names);
}

function skipClassMemberBody(tokens: Token[], startIndex: number, limit: number): number {
  let i = startIndex;
  let parenDepth = 0;
  let bracketDepth = 0;
  let sawParams = false;
  while (i < limit) {
    const tok = tokens[i];
    if (parenDepth === 0 && bracketDepth === 0) {
      if (isPunct(tok, ';')) return i + 1;
      if (isPunct(tok, '{')) {
        const close = findMatching(tokens, i, '{', '}');
        if (close === -1) return limit;
        // If this was a method body (after params) or static block, member ends at `}`
        const after = tokens[close + 1];
        const isTypeBlock = !sawParams || isPunct(after, '|') || isPunct(after, '&') || isPunct(after, '[') || isPunct(after, '{') || isPunct(after, '=>');
        i = close + 1;
        if (!isTypeBlock) {
          if (i < limit && isPunct(tokens[i], ';')) i += 1;
          return i;
        }
        continue;
      }
      if (tok.lineBreakBefore && i > startIndex) {
        const prev = tokens[i - 1];
        const prevContinues = (prev.kind === 'punct' && STATEMENT_CONTINUATION_PUNCTS.has(prev.value))
          || (prev.kind === 'ident' && STATEMENT_CONTINUATION_KEYWORDS.has(prev.value));
        const currContinues = tok.kind === 'punct' && NEXT_LINE_CONTINUATION_PUNCTS.has(tok.value);
        if (!prevContinues && !currContinues) return i;
      }
    }
    if (isPunct(tok, '(')) { parenDepth += 1; sawParams = true; }
    else if (isPunct(tok, ')')) parenDepth = Math.max(0, parenDepth - 1);
    else if (isPunct(tok, '[')) bracketDepth += 1;
    else if (isPunct(tok, ']')) bracketDepth = Math.max(0, bracketDepth - 1);
    i += 1;
  }
  return limit;
}

function buildSignature(content: string, declarationStart: number, bodyStart: number, suffix: string): string {
  return `${content.slice(declarationStart, bodyStart).trimEnd()} ${suffix}`;
}

function findFunctionBodyBrace(tokens: Token[], afterParamsIndex: number): number {
  let i = afterParamsIndex;
  let lastBrace = -1;
  let prevWasColon = false;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (isPunct(tok, ';')) return -1;
    if (isPunct(tok, '(')) {
      const close = findMatching(tokens, i, '(', ')');
      if (close === -1) return -1;
      i = close + 1;
      prevWasColon = false;
      continue;
    }
    if (isPunct(tok, '[')) {
      const close = findMatching(tokens, i, '[', ']');
      if (close === -1) return -1;
      i = close + 1;
      prevWasColon = false;
      continue;
    }
    if (isPunct(tok, '<')) {
      const close = findMatchingAngle(tokens, i);
      i = close === -1 ? i + 1 : close + 1;
      prevWasColon = false;
      continue;
    }
    if (isPunct(tok, '{')) {
      const close = findMatching(tokens, i, '{', '}');
      if (close === -1) return -1;
      const after = tokens[close + 1];
      const continuesType = isPunct(after, '|') || isPunct(after, '&') || isPunct(after, '[')
        || isPunct(after, '=>') || isPunct(after, '{');
      if (continuesType) {
        i = close + 1;
        prevWasColon = false;
        continue;
      }
      if (prevWasColon && isPunct(after, ';')) return -1;
      lastBrace = i;
      return lastBrace;
    }
    if (tok.lineBreakBefore && i > afterParamsIndex) {
      const prev = tokens[i - 1];
      const prevContinues = (prev.kind === 'punct' && STATEMENT_CONTINUATION_PUNCTS.has(prev.value))
        || (prev.kind === 'ident' && STATEMENT_CONTINUATION_KEYWORDS.has(prev.value));
      const currContinues = tok.kind === 'punct' && NEXT_LINE_CONTINUATION_PUNCTS.has(tok.value);
      if (!prevContinues && !currContinues) return -1;
    }
    prevWasColon = isPunct(tok, ':');
    i += 1;
  }
  return lastBrace;
}

function findVariableArrowOrFunctionSignature(
  content: string,
  declStart: number,
  tokens: Token[],
  initStart: number,
  initEnd: number
): string | null {
  let i = initStart;
  if (i >= initEnd) return null;
  if (isIdent(tokens[i], 'async')) i += 1;

  // Function expression: [async] function [*] [name] [<T>] (...) [: ret] { ... }
  if (isIdent(tokens[i], 'function')) {
    i += 1;
    if (isPunct(tokens[i], '*')) i += 1;
    if (tokens[i]?.kind === 'ident') i += 1;
    if (isPunct(tokens[i], '<')) {
      const closeAngle = findMatchingAngle(tokens, i);
      if (closeAngle !== -1) i = closeAngle + 1;
    }
    if (!isPunct(tokens[i], '(')) return null;
    const closeParen = findMatching(tokens, i, '(', ')');
    if (closeParen === -1 || closeParen >= initEnd) return null;
    const bodyBrace = findFunctionBodyBrace(tokens, closeParen + 1);
    if (bodyBrace === -1 || bodyBrace >= initEnd) return null;
    return buildSignature(content, declStart, tokens[bodyBrace].start, '{ /* body omitted */ };');
  }

  // Arrow function: [async] [<T>] (...) [: ret] => body  OR  [async] ident => body
  if (isPunct(tokens[i], '<')) {
    const closeAngle = findMatchingAngle(tokens, i);
    if (closeAngle !== -1 && closeAngle < initEnd) i = closeAngle + 1;
  }
  if (isPunct(tokens[i], '(')) {
    const closeParen = findMatching(tokens, i, '(', ')');
    if (closeParen === -1 || closeParen >= initEnd) return null;
    i = closeParen + 1;
    // Skip optional return type up to `=>` at depth 0
    let depth = 0;
    while (i < initEnd) {
      const tok = tokens[i];
      if (tok.kind === 'punct') {
        if (tok.value === '=>' && depth === 0) break;
        if (tok.value === '(' || tok.value === '[' || tok.value === '{') depth += 1;
        else if (tok.value === ')' || tok.value === ']' || tok.value === '}') depth = Math.max(0, depth - 1);
      }
      i += 1;
    }
    if (i >= initEnd || !isPunct(tokens[i], '=>')) return null;
  } else if (tokens[i]?.kind === 'ident' && isPunct(tokens[i + 1], '=>')) {
    i += 1;
  } else {
    return null;
  }

  const bodyIdx = i + 1;
  if (bodyIdx >= initEnd) return null;
  if (isPunct(tokens[bodyIdx], '{')) {
    return buildSignature(content, declStart, tokens[bodyIdx].start, '{ /* body omitted */ };');
  }
  return `${content.slice(declStart, tokens[bodyIdx].start).trimEnd()} /* expression omitted */;`;
}

function scanAllDepthImportsAndTests(
  tokens: Token[],
  imports: ParsedImport[],
  declarations: SourceDeclaration[],
  tsImportEqualsRequireIndices: Set<number>
): void {
  let parenDepth = 0;
  let bracketDepth = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const prev = tokens[i - 1];

    // Dynamic import: import(...)
    if (isIdent(tok, 'import') && isPunct(tokens[i + 1], '(') && !isPunct(prev, '.') && !isPunct(prev, '?.')) {
      const close = findMatching(tokens, i + 1, '(', ')');
      if (close !== -1) {
        imports.push({
          kind: 'dynamic_import',
          specifier: firstArgString(tokens, i + 1, close),
          start: tok.start,
          end: tokens[close].end
        });
      }
    }

    // CommonJS require(...)
    if (
      isIdent(tok, 'require')
      && isPunct(tokens[i + 1], '(')
      && !tsImportEqualsRequireIndices.has(i)
      && !isPunct(prev, '.')
      && !isPunct(prev, '?.')
      && !isIdent(prev, 'function')
      && !isIdent(prev, 'class')
    ) {
      const close = findMatching(tokens, i + 1, '(', ')');
      if (close !== -1) {
        imports.push({
          kind: 'require',
          specifier: firstArgString(tokens, i + 1, close),
          start: tok.start,
          end: tokens[close].end
        });
      }
    }

    // Test declarations: it(...) / test(...) / obj.it(...) / obj.test(...) as ExpressionStatement
    if (parenDepth === 0 && bracketDepth === 0 && tok.kind === 'ident' && isStatementBoundary(tokens, i)) {
      let j = i;
      while (j + 2 < tokens.length && (isPunct(tokens[j + 1], '.') || isPunct(tokens[j + 1], '?.')) && tokens[j + 2].kind === 'ident') {
        j += 2;
      }
      const runner = tokens[j].value;
      if ((runner === 'it' || runner === 'test') && isPunct(tokens[j + 1], '(')) {
        const close = findMatching(tokens, j + 1, '(', ')');
        if (close !== -1) {
          const nextAfter = tokens[close + 1];
          const isExprStmtEnd = !nextAfter
            || isPunct(nextAfter, ';')
            || isPunct(nextAfter, '}')
            || nextAfter.lineBreakBefore;
          if (isExprStmtEnd) {
            const label = firstArgString(tokens, j + 1, close) ?? runner;
            const end = isPunct(nextAfter, ';') ? nextAfter.end : tokens[close].end;
            declarations.push({
              kind: 'test',
              name: label,
              search_names: [runner, label],
              start: tok.start,
              end,
              signature: null,
              exported: false
            });
          }
        }
      }
    }

    if (tok.kind === 'punct') {
      if (tok.value === '(') parenDepth += 1;
      else if (tok.value === ')') parenDepth = Math.max(0, parenDepth - 1);
      else if (tok.value === '[') bracketDepth += 1;
      else if (tok.value === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    }
  }
}

function parseImportStatement(
  tokens: Token[],
  startIdx: number,
  imports: ParsedImport[],
  tsImportEqualsRequireIndices: Set<number>
): number {
  const startTok = tokens[startIdx];
  // Dynamic import or import.meta at top level is not a static import declaration
  if (isPunct(tokens[startIdx + 1], '(') || isPunct(tokens[startIdx + 1], '.')) {
    return findStatementEnd(tokens, startIdx) + 1;
  }
  // Side-effect import: import 'spec';
  if (tokens[startIdx + 1]?.kind === 'string') {
    const nextIdx = skipOptionalImportAttributes(tokens, startIdx + 2);
    imports.push({
      kind: 'static_import',
      specifier: tokens[startIdx + 1].value,
      start: startTok.start,
      end: tokens[nextIdx - 1].end
    });
    return nextIdx;
  }
  // TS import equals: import x = require('spec');
  let eqCheck = startIdx + 1;
  if (isIdent(tokens[eqCheck], 'type')) eqCheck += 1;
  if (tokens[eqCheck]?.kind === 'ident' && isPunct(tokens[eqCheck + 1], '=')) {
    const reqIdx = eqCheck + 2;
    if (isIdent(tokens[reqIdx], 'require') && isPunct(tokens[reqIdx + 1], '(')) {
      const close = findMatching(tokens, reqIdx + 1, '(', ')');
      if (close !== -1) {
        tsImportEqualsRequireIndices.add(reqIdx);
        const endIdx = isPunct(tokens[close + 1], ';') ? close + 1 : close;
        imports.push({
          kind: 'require',
          specifier: firstArgString(tokens, reqIdx + 1, close),
          start: startTok.start,
          end: tokens[endIdx].end
        });
        return endIdx + 1;
      }
    }
    return findStatementEnd(tokens, startIdx) + 1;
  }
  // Standard import ... from 'spec'
  let i = startIdx + 1;
  let depth = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.kind === 'punct') {
      if (tok.value === '{' || tok.value === '(' || tok.value === '[') depth += 1;
      else if (tok.value === '}' || tok.value === ')' || tok.value === ']') depth = Math.max(0, depth - 1);
      else if (tok.value === ';' && depth === 0) return i + 1;
    } else if (depth === 0 && isIdent(tok, 'from') && tokens[i + 1]?.kind === 'string') {
      const nextIdx = skipOptionalImportAttributes(tokens, i + 2);
      imports.push({
        kind: 'static_import',
        specifier: tokens[i + 1].value,
        start: startTok.start,
        end: tokens[nextIdx - 1].end
      });
      return nextIdx;
    }
    i += 1;
  }
  return tokens.length;
}

function parseExportSpecifiers(tokens: Token[], openBrace: number, closeBrace: number, exports: Set<string>): void {
  for (const item of splitTopLevelItems(tokens, openBrace + 1, closeBrace)) {
    let idx = item.start;
    if (isIdent(tokens[idx], 'type') && idx + 1 < item.end) idx += 1;
    const local = tokens[idx];
    if (!local || (local.kind !== 'ident' && local.kind !== 'string')) continue;
    if (idx + 2 < item.end && isIdent(tokens[idx + 1], 'as')) {
      const exported = tokens[idx + 2];
      if (exported.kind === 'ident' || exported.kind === 'string') {
        exports.add(exported.value);
        continue;
      }
    }
    exports.add(local.value);
  }
}

function parseTopLevelDeclaration(
  content: string,
  tokens: Token[],
  declStartOffset: number,
  keywordIdx: number,
  exported: boolean,
  isDefaultExport: boolean,
  exports: Set<string>,
  declarations: SourceDeclaration[]
): number {
  let i = keywordIdx;
  if (isIdent(tokens[i], 'declare')) i += 1;

  // Function declaration
  if (isIdent(tokens[i], 'function') || (isIdent(tokens[i], 'async') && isIdent(tokens[i + 1], 'function'))) {
    if (isIdent(tokens[i], 'async')) i += 1;
    i += 1; // past 'function'
    if (isPunct(tokens[i], '*')) i += 1;
    const name = tokens[i]?.kind === 'ident' ? tokens[i].value : 'default';
    if (tokens[i]?.kind === 'ident') i += 1;
    if (isPunct(tokens[i], '<')) {
      const closeAngle = findMatchingAngle(tokens, i);
      if (closeAngle !== -1) i = closeAngle + 1;
    }
    if (!isPunct(tokens[i], '(')) return findStatementEnd(tokens, keywordIdx) + 1;
    const closeParen = findMatching(tokens, i, '(', ')');
    if (closeParen === -1) return tokens.length;
    const bodyBrace = findFunctionBodyBrace(tokens, closeParen + 1);
    if (bodyBrace === -1) {
      const endIdx = findStatementEnd(tokens, closeParen + 1);
      if (exported && !isDefaultExport && name !== 'default') exports.add(name);
      return endIdx + 1;
    }
    const closeBrace = findMatching(tokens, bodyBrace, '{', '}');
    if (closeBrace === -1) return tokens.length;
    if (exported && !isDefaultExport && name !== 'default') exports.add(name);
    declarations.push({
      kind: 'function',
      name,
      search_names: [name],
      start: declStartOffset,
      end: tokens[closeBrace].end,
      signature: buildSignature(content, declStartOffset, tokens[bodyBrace].start, '{ /* body omitted */ }'),
      exported
    });
    return closeBrace + 1;
  }

  // Class declaration
  if (isIdent(tokens[i], 'class') || (isIdent(tokens[i], 'abstract') && isIdent(tokens[i + 1], 'class'))) {
    if (isIdent(tokens[i], 'abstract')) i += 1;
    i += 1; // past 'class'
    const name = (tokens[i]?.kind === 'ident' && !isIdent(tokens[i], 'extends') && !isIdent(tokens[i], 'implements'))
      ? tokens[i].value
      : 'default';
    if (name !== 'default') i += 1;
    while (i < tokens.length && !isPunct(tokens[i], '{')) {
      if (isPunct(tokens[i], '<')) {
        const close = findMatchingAngle(tokens, i);
        i = close === -1 ? i + 1 : close + 1;
      } else {
        i += 1;
      }
    }
    if (i >= tokens.length) return tokens.length;
    const closeBrace = findMatching(tokens, i, '{', '}');
    if (closeBrace === -1) return tokens.length;
    if (exported && !isDefaultExport && name !== 'default') exports.add(name);
    declarations.push({
      kind: 'class',
      name,
      search_names: extractClassSearchNames(tokens, i, closeBrace, name),
      start: declStartOffset,
      end: tokens[closeBrace].end,
      signature: buildSignature(content, declStartOffset, tokens[i].start, '{ /* members omitted */ }'),
      exported
    });
    return closeBrace + 1;
  }

  // Interface declaration
  if (isIdent(tokens[i], 'interface') && tokens[i + 1]?.kind === 'ident') {
    const name = tokens[i + 1].value;
    i += 2;
    while (i < tokens.length && !isPunct(tokens[i], '{')) {
      if (isPunct(tokens[i], '<')) {
        const close = findMatchingAngle(tokens, i);
        i = close === -1 ? i + 1 : close + 1;
      } else {
        i += 1;
      }
    }
    if (i >= tokens.length) return tokens.length;
    const closeBrace = findMatching(tokens, i, '{', '}');
    if (closeBrace === -1) return tokens.length;
    if (exported) exports.add(name);
    declarations.push({
      kind: 'interface',
      name,
      search_names: [name],
      start: declStartOffset,
      end: tokens[closeBrace].end,
      signature: buildSignature(content, declStartOffset, tokens[i].start, '{ /* members omitted */ }'),
      exported
    });
    return closeBrace + 1;
  }

  // Type alias declaration
  if (isIdent(tokens[i], 'type') && tokens[i + 1]?.kind === 'ident') {
    // Make sure it's `type Name ... = ...` (not a variable or expression named `type`)
    let check = i + 2;
    if (isPunct(tokens[check], '<')) {
      const close = findMatchingAngle(tokens, check);
      if (close !== -1) check = close + 1;
    }
    if (isPunct(tokens[check], '=')) {
      const name = tokens[i + 1].value;
      const endIdx = findStatementEnd(tokens, check + 1);
      if (exported) exports.add(name);
      declarations.push({
        kind: 'type',
        name,
        search_names: [name],
        start: declStartOffset,
        end: tokens[endIdx].end,
        signature: null,
        exported
      });
      return endIdx + 1;
    }
  }

  // Enum declaration
  if (isIdent(tokens[i], 'enum') || (isIdent(tokens[i], 'const') && isIdent(tokens[i + 1], 'enum'))) {
    if (isIdent(tokens[i], 'const')) i += 1;
    const name = tokens[i + 1]?.kind === 'ident' ? tokens[i + 1].value : 'anonymous-enum';
    i += 2;
    while (i < tokens.length && !isPunct(tokens[i], '{')) i += 1;
    if (i >= tokens.length) return tokens.length;
    const closeBrace = findMatching(tokens, i, '{', '}');
    if (closeBrace === -1) return tokens.length;
    if (exported && name !== 'anonymous-enum') exports.add(name);
    declarations.push({
      kind: 'enum',
      name,
      search_names: [name],
      start: declStartOffset,
      end: tokens[closeBrace].end,
      signature: buildSignature(content, declStartOffset, tokens[i].start, '{ /* members omitted */ }'),
      exported
    });
    return closeBrace + 1;
  }

  // Namespace / module declaration (exports only, matching Babel behavior)
  if ((isIdent(tokens[i], 'namespace') || isIdent(tokens[i], 'module')) && tokens[i + 1]?.kind === 'ident') {
    if (exported) exports.add(tokens[i + 1].value);
    const openBrace = tokens.findIndex((t, idx) => idx > i && isPunct(t, '{'));
    if (openBrace !== -1) {
      const closeBrace = findMatching(tokens, openBrace, '{', '}');
      if (closeBrace !== -1) return closeBrace + 1;
    }
    return findStatementEnd(tokens, i) + 1;
  }

  // Variable declaration: const / let / var
  if (isIdent(tokens[i], 'const') || isIdent(tokens[i], 'let') || isIdent(tokens[i], 'var')) {
    const endIdx = findStatementEnd(tokens, i);
    const itemsEnd = isPunct(tokens[endIdx], ';') ? endIdx : endIdx + 1;
    const items = splitTopLevelItems(tokens, i + 1, itemsEnd);
    const names = new Set<string>();
    let singleInitStart = -1;
    let singleInitEnd = -1;

    for (const item of items) {
      const eq = findTopLevelPunct(tokens, item.start, item.end, '=');
      const colon = findTopLevelPunct(tokens, item.start, eq === -1 ? item.end : eq, ':');
      const patternEnd = colon !== -1 ? colon : (eq !== -1 ? eq : item.end);
      collectPatternNames(tokens, item.start, patternEnd, names);
      if (items.length === 1 && eq !== -1) {
        singleInitStart = eq + 1;
        singleInitEnd = item.end;
      }
    }

    if (names.size > 0) {
      if (exported) {
        for (const n of names) exports.add(n);
      }
      const signature = singleInitStart !== -1
        ? findVariableArrowOrFunctionSignature(content, declStartOffset, tokens, singleInitStart, singleInitEnd)
        : null;
      declarations.push({
        kind: 'variable',
        name: Array.from(names).join(', '),
        search_names: Array.from(names),
        start: declStartOffset,
        end: tokens[endIdx].end,
        signature,
        exported
      });
    }
    return endIdx + 1;
  }

  return findStatementEnd(tokens, keywordIdx) + 1;
}

function skipTopLevelDecorators(tokens: Token[], startIdx: number): number {
  let i = startIdx;
  while (i < tokens.length && isPunct(tokens[i], '@')) {
    i += 1;
    while (i < tokens.length && (tokens[i].kind === 'ident' || isPunct(tokens[i], '.'))) i += 1;
    if (isPunct(tokens[i], '(')) {
      const close = findMatching(tokens, i, '(', ')');
      i = close === -1 ? tokens.length : close + 1;
    }
  }
  return i;
}

function validateBalancedDelimiters(tokens: Token[], file: string): void {
  const stack: string[] = [];
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  for (const tok of tokens) {
    if (tok.kind === 'tpl_head') {
      stack.push('tpl');
      continue;
    }
    if (tok.kind === 'tpl_mid') {
      if (stack[stack.length - 1] !== 'tpl') throw new SyntaxError(`Unmatched template delimiter in ${file}`);
      continue;
    }
    if (tok.kind === 'tpl_tail') {
      if (stack.pop() !== 'tpl') throw new SyntaxError(`Unmatched template delimiter in ${file}`);
      continue;
    }
    if (tok.kind !== 'punct') continue;
    if (tok.value === '(' || tok.value === '[' || tok.value === '{') {
      stack.push(pairs[tok.value]);
    } else if (tok.value === ')' || tok.value === ']' || tok.value === '}') {
      if (stack.pop() !== tok.value) throw new SyntaxError(`Unexpected '${tok.value}' in ${file}`);
    }
  }
  if (stack.length > 0) throw new SyntaxError(`Unclosed delimiter in ${file}`);
}

export function analyzeSource(content: string, file: string): SourceAnalysis {
  const tokens = tokenize(content, file);
  validateBalancedDelimiters(tokens, file);
  const imports: ParsedImport[] = [];
  const exports = new Set<string>();
  const declarations: SourceDeclaration[] = [];
  const tsImportEqualsRequireIndices = new Set<number>();

  let i = 0;
  while (i < tokens.length) {
    if (isPunct(tokens[i], ';')) { i += 1; continue; }

    const stmtStartIdx = i;
    i = skipTopLevelDecorators(tokens, i);
    if (i >= tokens.length) break;

    const tok = tokens[i];

    // Import statement
    if (isIdent(tok, 'import')) {
      i = parseImportStatement(tokens, i, imports, tsImportEqualsRequireIndices);
      continue;
    }

    // Export statement
    if (isIdent(tok, 'export')) {
      const exportStartOffset = tokens[stmtStartIdx].start;
      const next = tokens[i + 1];

      // export = expr;
      if (isPunct(next, '=')) {
        exports.add('default');
        i = findStatementEnd(tokens, i) + 1;
        continue;
      }

      // export * [as ns] from 'spec';
      if (isPunct(next, '*')) {
        let j = i + 2;
        if (isIdent(tokens[j], 'as') && (tokens[j + 1]?.kind === 'ident' || tokens[j + 1]?.kind === 'string')) {
          exports.add(tokens[j + 1].value);
          j += 2;
        }
        if (isIdent(tokens[j], 'from') && tokens[j + 1]?.kind === 'string') {
          const nextIdx = skipOptionalImportAttributes(tokens, j + 2);
          imports.push({
            kind: 'static_import',
            specifier: tokens[j + 1].value,
            start: tok.start,
            end: tokens[nextIdx - 1].end
          });
          i = nextIdx;
          continue;
        }
        i = findStatementEnd(tokens, i) + 1;
        continue;
      }

      // export [type] { ... } [from 'spec'];
      const braceIdx = isIdent(next, 'type') && isPunct(tokens[i + 2], '{')
        ? i + 2
        : (isPunct(next, '{') ? i + 1 : -1);
      if (braceIdx !== -1) {
        const closeBrace = findMatching(tokens, braceIdx, '{', '}');
        if (closeBrace === -1) break;
        parseExportSpecifiers(tokens, braceIdx, closeBrace, exports);
        let nextIdx = closeBrace + 1;
        if (isIdent(tokens[nextIdx], 'from') && tokens[nextIdx + 1]?.kind === 'string') {
          const spec = tokens[nextIdx + 1].value;
          nextIdx = skipOptionalImportAttributes(tokens, nextIdx + 2);
          imports.push({
            kind: 'static_import',
            specifier: spec,
            start: tok.start,
            end: tokens[nextIdx - 1].end
          });
        } else if (isPunct(tokens[nextIdx], ';')) {
          nextIdx += 1;
        }
        i = nextIdx;
        continue;
      }

      // export default ...
      if (isIdent(next, 'default')) {
        exports.add('default');
        const afterDefault = skipTopLevelDecorators(tokens, i + 2);
        const isDecl = isIdent(tokens[afterDefault], 'function')
          || (isIdent(tokens[afterDefault], 'async') && isIdent(tokens[afterDefault + 1], 'function'))
          || isIdent(tokens[afterDefault], 'class')
          || (isIdent(tokens[afterDefault], 'abstract') && isIdent(tokens[afterDefault + 1], 'class'));
        if (isDecl) {
          i = parseTopLevelDeclaration(content, tokens, exportStartOffset, afterDefault, true, true, exports, declarations);
        } else {
          i = findStatementEnd(tokens, i + 2) + 1;
        }
        continue;
      }

      // export import x = require('...');
      if (isIdent(next, 'import')) {
        if (tokens[i + 2]?.kind === 'ident') exports.add(tokens[i + 2].value);
        i = parseImportStatement(tokens, i + 1, imports, tsImportEqualsRequireIndices);
        continue;
      }

      // export <declaration>
      const afterExport = skipTopLevelDecorators(tokens, i + 1);
      i = parseTopLevelDeclaration(content, tokens, exportStartOffset, afterExport, true, false, exports, declarations);
      continue;
    }

    // Non-exported top-level declaration
    const isTopDecl = isIdent(tok, 'declare')
      || isIdent(tok, 'function')
      || (isIdent(tok, 'async') && isIdent(tokens[i + 1], 'function'))
      || isIdent(tok, 'class')
      || (isIdent(tok, 'abstract') && isIdent(tokens[i + 1], 'class'))
      || isIdent(tok, 'interface')
      || isIdent(tok, 'type')
      || isIdent(tok, 'enum')
      || isIdent(tok, 'const')
      || isIdent(tok, 'let')
      || isIdent(tok, 'var');

    if (isTopDecl) {
      i = parseTopLevelDeclaration(content, tokens, tokens[stmtStartIdx].start, i, false, false, exports, declarations);
      continue;
    }

    // Any other top-level statement (block, expression, control flow)
    if (isPunct(tok, '{')) {
      const close = findMatching(tokens, i, '{', '}');
      i = close === -1 ? tokens.length : close + 1;
    } else {
      i = findStatementEnd(tokens, i) + 1;
    }
  }

  scanAllDepthImportsAndTests(tokens, imports, declarations, tsImportEqualsRequireIndices);

  return {
    imports: imports.sort((a, b) => a.start - b.start),
    exports: Array.from(exports).sort(),
    declarations: declarations.sort((a, b) => a.start - b.start || a.name.localeCompare(b.name))
  };
}

const TS_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs'] as const;

function tsBaseCandidates(base: string): string[] {
  const extension = path.posix.extname(base);
  const candidates = new Set<string>();
  if (extension && (TS_EXTENSIONS as readonly string[]).includes(extension)) {
    candidates.add(base);
    const withoutExtension = base.slice(0, -extension.length);
    for (const sourceExtension of TS_EXTENSIONS) candidates.add(`${withoutExtension}${sourceExtension}`);
  } else {
    candidates.add(base);
    for (const sourceExtension of TS_EXTENSIONS) candidates.add(`${base}${sourceExtension}`);
    for (const sourceExtension of TS_EXTENSIONS) candidates.add(`${base}/index${sourceExtension}`);
  }
  return Array.from(candidates);
}

function tsResolutionCandidates(importer: string, specifier: string): string[] {
  const base = path.posix.normalize(path.posix.join(path.posix.dirname(importer), specifier)).replace(/\\/g, '/');
  return tsBaseCandidates(base);
}

function normalizeAliasRest(rawRest: string): string | null {
  const normalized = path.posix.normalize(rawRest).replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized === '.' || normalized === '..' || normalized.startsWith('../')) return null;
  return normalized;
}

const ALIAS_PREFIXES: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['@/', ['src/', '']],
  ['~/', ['src/', '']],
  ['$lib/', ['src/lib/', 'lib/']],
  ['#', ['src/', '']]
];

function tsAliasBases(specifier: string): string[] {
  if (specifier === '$lib') return ['src/lib', 'lib'];
  for (const [prefix, roots] of ALIAS_PREFIXES) {
    if (specifier.startsWith(prefix)) {
      const rest = normalizeAliasRest(specifier.slice(prefix.length));
      return rest ? roots.map((r) => `${r}${rest}`) : [];
    }
  }
  return [];
}

export const typescriptParser: LanguageParser = {
  id: 'typescript',
  extensions: TS_EXTENSIONS,
  analyze: analyzeSource,
  resolveImport(importer: string, specifier: string, { sourceFiles }: ImportResolutionContext): ImportResolution {
    if (specifier.startsWith('.')) {
      const target = tsResolutionCandidates(importer, specifier).find((candidate) => sourceFiles.has(candidate));
      return target ? { status: 'resolved', paths: [target] } : { status: 'unresolved_local' };
    }
    const aliases = tsAliasBases(specifier);
    if (aliases.length > 0) {
      const target = aliases.flatMap(tsBaseCandidates).find((candidate) => sourceFiles.has(candidate));
      if (target) return { status: 'resolved', paths: [target] };
    }
    return { status: 'external' };
  }
};
