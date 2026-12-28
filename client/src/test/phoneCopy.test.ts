/**
 * Phase 66: no phone text asks for a key or a click.
 *
 * The files are not listed here. The walk starts at what a phone screen mounts
 * and follows every import inside client/src, so a new part is read as soon as
 * something uses it.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, it, expect } from 'vitest';

const SRC = path.resolve(__dirname, '..');

/** What a phone screen mounts, and what GamePage and App lay over it. */
const STARTS = [
  'components/game/phone/PhoneBattle.tsx',
  'components/game/Lobby.tsx',
  'components/game/phone/PhoneLobby.tsx',
  'components/game/AvatarSelection.tsx',
  'components/game/endScreens/TicketCompleteScreen.tsx',
  'components/game/endScreens/VictoryScreen.tsx',
  'components/game/endScreens/GameOverScreen.tsx',
  'components/game/endScreens/battleSlots.tsx',
  'components/game/simple/SimpleScreen.tsx',
  'components/game/simple/SimpleReport.tsx',
  'components/game/simple/ThrowTitleCard.tsx',
  'components/tutorial/TutorialOverlay.tsx',
  'components/game/BossIntroCard.tsx',
  'components/ui/ConnectionIndicator.tsx',
  'components/ui/ReconnectionStatus.tsx',
  'components/ui/ReconnectionDialog.tsx',
  'components/ui/sonner.tsx',
];

/**
 * Text a shared component keeps for desktop only. Each entry covers one place,
 * and names the unit test that shows the phone wording instead.
 */
const DESKTOP_ONLY: { file: string; text: string; phoneTest: { file: string; name: string } }[] = [
  {
    file: 'components/game/LevelUpCelebration.tsx',
    text: 'Click or press ESC to skip',
    phoneTest: { file: 'components/game/LevelUpCelebration.test.tsx', name: 'says to tap on a phone, at the phone size' },
  },
  {
    file: 'components/game/LobbyReadyButton.tsx',
    text: 'click',
    phoneTest: { file: 'components/game/phone/PhoneLobby.test.tsx', name: 'asks for taps, never clicks' },
  },
  {
    file: 'components/game/Lobby.tsx',
    text: 'Click a team to join. Your current team is highlighted.',
    phoneTest: { file: 'components/game/phone/PhoneLobby.test.tsx', name: 'asks for taps, never clicks' },
  },
  {
    file: 'components/game/Lobby.tsx',
    text: 'Click to edit lobby name',
    phoneTest: { file: 'components/game/phone/PhoneLobby.test.tsx', name: 'asks for taps, never clicks' },
  },
];

const BANNED: { what: string; pattern: RegExp }[] = [
  { what: 'click', pattern: /\bclick\b/i },
  { what: 'Hit Tab', pattern: /\bhit tab\b/i },
  { what: 'ESC', pattern: /\besc\b/i },
  { what: 'a key to press', pattern: /\b[Pp]ress (?:the )?(?:Tab|E|Q|Escape|Enter|Space|Spacebar)\b/ },
  { what: 'a lone key label', pattern: /^\s*[EQ]\s*$/ },
  { what: 'Rotate Your Device', pattern: /rotate your device/i },
];
/** Only in the phone's own folder: other texts are not part of this phase. */
const PHONE_DASH = { what: 'an em dash', pattern: /\u2014/ };

const TEXT_ATTRIBUTES = new Set(['title', 'aria-label', 'placeholder', 'alt']);
/** Calls whose text names an event, a key or an element, and never reaches the page. */
const NAMING_CALLS = new Set([
  'addEventListener', 'removeEventListener', 'on', 'off', 'once', 'emit', 'CustomEvent', 'Event',
  'matchMedia', 'querySelector', 'querySelectorAll', 'closest', 'matches', 'createElement',
]);
const DOM_EVENTS = new Set(['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown', 'keyup', 'touchstart', 'touchend']);
const UNSEEN_ATTRIBUTES = /^(className|class|id|key|type|name|role|htmlFor|data-.*)$/;

const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');
const parse = (file: string, source: string) =>
  ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

function resolveImport(from: string, specifier: string): string | null {
  let base: string;
  if (specifier.startsWith('@/')) base = path.join(SRC, specifier.slice(2));
  else if (specifier.startsWith('.')) base = path.resolve(SRC, path.dirname(from), specifier);
  else return null;
  const found = [base, `${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find(
    (file) => fs.existsSync(file) && fs.statSync(file).isFile(),
  );
  if (!found || !/\.tsx?$/.test(found)) return null;
  const relative = path.relative(SRC, found).split(path.sep).join('/');
  return relative.startsWith('..') ? null : relative;
}

/** The modules a file loads at run time: imports, re-exports and import(). */
function importsOf(node: ts.Node, out: string[] = []): string[] {
  if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly && ts.isStringLiteral(node.moduleSpecifier)) {
    out.push(node.moduleSpecifier.text);
  } else if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) {
    out.push(node.moduleSpecifier.text);
  } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    const [specifier] = node.arguments;
    if (specifier && ts.isStringLiteralLike(specifier)) out.push(specifier.text);
  }
  ts.forEachChild(node, (child) => void importsOf(child, out));
  return out;
}

function calledName(call: ts.CallExpression | ts.NewExpression): string {
  const target = call.expression;
  return ts.isPropertyAccessExpression(target) ? target.name.text : ts.isIdentifier(target) ? target.text : '';
}

/** Whether a string literal can end up as text on the page. */
function reachesPage(node: ts.Node): boolean {
  const parent = node.parent;
  if (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent) || ts.isLiteralTypeNode(parent)) return false;
  if ((ts.isPropertyAssignment(parent) || ts.isPropertySignature(parent)) && parent.name === node) return false;
  if (ts.isElementAccessExpression(parent) || ts.isCaseClause(parent)) return false;
  if (ts.isBinaryExpression(parent)) {
    const op = parent.operatorToken.kind;
    if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken) return false;
  }
  if ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) && NAMING_CALLS.has(calledName(parent))) return false;
  if (
    ts.isArrayLiteralExpression(parent) &&
    parent.elements.every((item) => ts.isStringLiteral(item) && DOM_EVENTS.has(item.text))
  ) {
    return false;
  }
  if (ts.isJsxAttribute(parent)) {
    const name = parent.name.getText();
    return TEXT_ATTRIBUTES.has(name) || !UNSEEN_ATTRIBUTES.test(name);
  }
  return true;
}

/** Every piece of text in a file that a page could show. Comments are not nodes. */
function textsOf(node: ts.Node, out: string[] = []): string[] {
  if (ts.isJsxText(node)) {
    const text = node.text.replace(/\s+/g, ' ').trim();
    if (text) out.push(text);
  } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    if (reachesPage(node)) out.push(node.text);
  } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
    out.push(node.text);
  }
  ts.forEachChild(node, (child) => void textsOf(child, out));
  return out;
}

function walk(starts: string[]): Map<string, ts.SourceFile> {
  const files = new Map<string, ts.SourceFile>();
  const queue = [...starts];
  while (queue.length) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    const source = parse(file, read(file));
    files.set(file, source);
    for (const specifier of importsOf(source)) {
      const next = resolveImport(file, specifier);
      if (next) queue.push(next);
    }
  }
  return files;
}

const visited = walk(STARTS);

function bannedIn(file: string, text: string): string[] {
  const rules = file.startsWith('components/game/phone/') ? [...BANNED, PHONE_DASH] : BANNED;
  return rules.filter((rule) => rule.pattern.test(text)).map((rule) => rule.what);
}

describe('phone copy', () => {
  it('walks into the parts the phone screens mount', () => {
    for (const file of [
      'components/game/LevelUpCelebration.tsx',
      'components/game/EmoteModal.tsx',
      'components/game/PlayerActionsMenu.tsx',
      'components/game/Nudge.tsx',
    ]) {
      expect([...visited.keys()]).toContain(file);
    }
  });

  it('asks for no key and no click', () => {
    const unused = [...DESKTOP_ONLY];
    const found: string[] = [];
    for (const [file, source] of visited) {
      for (const text of textsOf(source)) {
        const rules = bannedIn(file, text);
        if (!rules.length) continue;
        const allowed = unused.findIndex((entry) => entry.file === file && entry.text === text);
        if (allowed >= 0) unused.splice(allowed, 1);
        else found.push(`${file}: ${JSON.stringify(text)} (${rules.join(', ')})`);
      }
    }
    expect(found).toEqual([]);
    expect(unused, 'an allowed desktop text that is gone: remove its entry').toEqual([]);
  });

  it.each(DESKTOP_ONLY)('"$text" has a test of the phone wording', ({ phoneTest }) => {
    expect(read(phoneTest.file)).toContain(`'${phoneTest.name}'`);
  });

  it('reads text and attributes, and leaves comments and event names alone', () => {
    const sample = `
      // Click in a comment
      window.addEventListener('click', go);
      if (event.key === 'Escape') go();
      export const A = () => <div className="click" title="Hit Tab">Press Q to <b>{\`click \${n}\`}</b></div>;
    `;
    expect(textsOf(parse('sample.tsx', sample)).filter((text) => bannedIn('sample.tsx', text).length)).toEqual([
      'Hit Tab',
      'Press Q to',
      'click ',
    ]);
  });
});
