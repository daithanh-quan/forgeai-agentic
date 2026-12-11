import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeSource } from '../bin/lib/source-analysis.js';

test('analyzeSource extracts static, re-export, dynamic, require, and TS import-equals', () => {
  const source = [
    "import 'side-effect';",
    "import defaultExport, { a, b as c } from './mod-a.js';",
    "import type { Foo } from './types.js';",
    "export { x, y as z } from './mod-b.js';",
    "export * as ns from './mod-c.js';",
    "import legacy = require('./legacy.cjs');",
    "const dyn = () => import('./dynamic.js');",
    "const dynExpr = (p: string) => import(p);",
    "const req = require('./cjs.cjs');",
    "const tpl = require(`./tpl-cjs.cjs`);"
  ].join('\n');

  const analysis = analyzeSource(source, 'sample.ts');
  assert.deepEqual(
    analysis.imports.map((item) => ({ kind: item.kind, specifier: item.specifier })),
    [
      { kind: 'static_import', specifier: 'side-effect' },
      { kind: 'static_import', specifier: './mod-a.js' },
      { kind: 'static_import', specifier: './types.js' },
      { kind: 'static_import', specifier: './mod-b.js' },
      { kind: 'static_import', specifier: './mod-c.js' },
      { kind: 'require', specifier: './legacy.cjs' },
      { kind: 'dynamic_import', specifier: './dynamic.js' },
      { kind: 'dynamic_import', specifier: undefined },
      { kind: 'require', specifier: './cjs.cjs' },
      { kind: 'require', specifier: './tpl-cjs.cjs' }
    ]
  );
  assert.deepEqual(analysis.exports, ['ns', 'x', 'z']);
});

test('analyzeSource ignores fake imports/declarations inside comments, strings, templates, and regexes', () => {
  const source = [
    "// import { fake1 } from './fake1.js';",
    "/* export function fake2() {} */",
    "const s = \"import { fake3 } from './fake3.js'\";",
    "const r = /import\\s+['\"{]/g;",
    "const t = `prefix ${import('./real-in-tpl.js')} export const fake4 = 1;`;"
  ].join('\n');

  const analysis = analyzeSource(source, 'tricks.ts');
  assert.deepEqual(
    analysis.imports.map((item) => ({ kind: item.kind, specifier: item.specifier })),
    [{ kind: 'dynamic_import', specifier: './real-in-tpl.js' }]
  );
  assert.deepEqual(analysis.exports, []);
  assert.deepEqual(analysis.declarations.map((d) => d.name), ['s', 'r', 't']);
});

test('analyzeSource handles functions with object return types, classes with members, interfaces, types, enums, and variable signatures', () => {
  const source = [
    'export async function fetchSpan(id: string): { start: number; end: number } | null {',
    '  return id ? { start: 0, end: 1 } : null;',
    '}',
    'export class Widget extends Base implements Clickable {',
    '  private count = 0;',
    '  async render(): Promise<void> { return; }',
    '  get label(): string { return "ok"; }',
    '}',
    'export interface Config { timeout: number; }',
    'export type Mode = "fast" | "safe";',
    'export enum Status { Ready, Done }',
    'export const { alpha, beta: renamedBeta, ...rest } = sourceObj;',
    'export const handler = async (x: number): Promise<number> => {',
    '  return x + 1;',
    '};',
    'const inlineArrow = (x: number) => x * 2;',
    "test('handles widget', () => {});"
  ].join('\n');

  const analysis = analyzeSource(source, 'decls.ts');
  assert.deepEqual(analysis.exports, ['Config', 'Mode', 'Status', 'Widget', 'alpha', 'fetchSpan', 'handler', 'renamedBeta', 'rest']);

  const byName = new Map(analysis.declarations.map((d) => [d.name, d]));
  assert.equal(byName.get('fetchSpan')?.kind, 'function');
  assert.equal(byName.get('fetchSpan')?.signature, 'export async function fetchSpan(id: string): { start: number; end: number } | null { /* body omitted */ }');

  assert.equal(byName.get('Widget')?.kind, 'class');
  assert.deepEqual(byName.get('Widget')?.search_names, ['Widget', 'count', 'render', 'label']);
  assert.equal(byName.get('Widget')?.signature, 'export class Widget extends Base implements Clickable { /* members omitted */ }');

  assert.equal(byName.get('Config')?.kind, 'interface');
  assert.equal(byName.get('Mode')?.kind, 'type');
  assert.equal(byName.get('Mode')?.signature, null);
  assert.equal(byName.get('Status')?.kind, 'enum');

  assert.equal(byName.get('handler')?.signature, 'export const handler = async (x: number): Promise<number> => { /* body omitted */ };');
  assert.equal(byName.get('inlineArrow')?.signature, 'const inlineArrow = (x: number) => /* expression omitted */;');

  const testDecl = byName.get('handles widget');
  assert.equal(testDecl?.kind, 'test');
  assert.deepEqual(testDecl?.search_names, ['test', 'handles widget']);
});

test('analyzeSource throws SyntaxError on malformed delimiters, strings, or comments', () => {
  assert.throws(() => analyzeSource("import { broken from './x.js';\n", 'bad.ts'), SyntaxError);
  assert.throws(() => analyzeSource("const s = 'unterminated\n", 'bad.ts'), SyntaxError);
  assert.throws(() => analyzeSource('/* unclosed comment', 'bad.ts'), SyntaxError);
});
