import type { CodingTask } from '../types/game';

type PyValue = number | string | boolean | null | PyValue[];

interface Token {
  type: 'num' | 'str' | 'fstr' | 'id' | 'op' | 'punc';
  value: string;
}

interface ParsedLine {
  lineNo: number;
  indent: number;
  text: string;
}

type Stmt =
  | { type: 'expr'; lineNo: number; expr: string }
  | { type: 'assign'; lineNo: number; target: string; op: string; expr: string }
  | {
      type: 'if';
      lineNo: number;
      branches: Array<{ cond: string | null; body: Stmt[] }>;
    }
  | { type: 'for'; lineNo: number; target: string; iterExpr: string; body: Stmt[] }
  | { type: 'while'; lineNo: number; cond: string; body: Stmt[] }
  | { type: 'break'; lineNo: number }
  | { type: 'continue'; lineNo: number }
  | { type: 'pass'; lineNo: number };

class BreakSignal {}
class ContinueSignal {}

const MAX_STEPS = 8000;

function stripInlineComment(line: string): string {
  let quote: string | null = null;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote) {
      escaped = true;
      continue;
    }
    if (!quote && (ch === '"' || ch === "'")) {
      quote = ch;
    } else if (quote && ch === quote) {
      quote = null;
    } else if (!quote && ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
}

function preprocessLines(code: string): ParsedLine[] {
  const rawLines = code.replace(/\r\n/g, '\n').split('\n');
  const result: ParsedLine[] = [];
  for (let idx = 0; idx < rawLines.length; idx++) {
    const expanded = rawLines[idx].replace(/\t/g, '    ');
    const cleaned = stripInlineComment(expanded).replace(/\s+$/, '');
    if (!cleaned.trim()) continue;
    const indent = cleaned.length - cleaned.trimStart().length;
    result.push({ lineNo: idx + 1, indent, text: cleaned.trim() });
  }
  return result;
}

function splitAssignment(text: string): { target: string; op: string; expr: string } | null {
  let quote: string | null = null;
  let depth = 0;
  let escaped = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote) {
      escaped = true;
      continue;
    }
    if (!quote && (ch === '"' || ch === "'")) {
      quote = ch;
      continue;
    }
    if (quote && ch === quote) {
      quote = null;
      continue;
    }
    if (quote) continue;
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;

    if (depth === 0) {
      const three = text.slice(i, i + 3);
      if (three === '//=' || three === '**=') {
        const target = text.slice(0, i).trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target)) {
          return { target, op: three, expr: text.slice(i + 3).trim() };
        }
      }
      const two = text.slice(i, i + 2);
      if (['+=', '-=', '*=', '/=', '%='].includes(two)) {
        const target = text.slice(0, i).trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target)) {
          return { target, op: two, expr: text.slice(i + 2).trim() };
        }
      }
      if (
        ch === '=' &&
        text[i + 1] !== '=' &&
        !['!', '<', '>', '='].includes(text[i - 1] || '')
      ) {
        const target = text.slice(0, i).trim();
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(target)) {
          return { target, op: '=', expr: text.slice(i + 1).trim() };
        }
      }
    }
  }
  return null;
}

function parseBlock(lines: ParsedLine[], startIndex: number, expectedIndent: number): { stmts: Stmt[]; nextIndex: number } {
  const stmts: Stmt[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line.indent < expectedIndent) break;
    if (line.indent > expectedIndent) {
      throw new Error(`Satır ${line.lineNo}: Beklenmeyen girinti (indentation) hatası.`);
    }

    const { text, lineNo } = line;

    if (text === 'pass') {
      stmts.push({ type: 'pass', lineNo });
      i++;
      continue;
    }
    if (text === 'break') {
      stmts.push({ type: 'break', lineNo });
      i++;
      continue;
    }
    if (text === 'continue') {
      stmts.push({ type: 'continue', lineNo });
      i++;
      continue;
    }

    if (text.startsWith('if ') || text.startsWith('if(')) {
      if (!text.endsWith(':')) {
        throw new Error(`Satır ${lineNo}: 'if' satırı iki nokta üst üste (:) ile bitmelidir.`);
      }
      const cond = text.slice(2, -1).trim();
      i++;
      if (i >= lines.length || lines[i].indent <= expectedIndent) {
        throw new Error(`Satır ${lineNo}: 'if' bloğu altında girintili en az bir satır olmalıdır.`);
      }
      const firstBody = parseBlock(lines, i, lines[i].indent);
      const branches: Array<{ cond: string | null; body: Stmt[] }> = [
        { cond, body: firstBody.stmts },
      ];
      i = firstBody.nextIndex;

      while (i < lines.length && lines[i].indent === expectedIndent) {
        const nextLine = lines[i];
        if (nextLine.text.startsWith('elif ') || nextLine.text.startsWith('elif(')) {
          if (!nextLine.text.endsWith(':')) {
            throw new Error(`Satır ${nextLine.lineNo}: 'elif' satırı ':' ile bitmelidir.`);
          }
          const elifCond = nextLine.text.slice(4, -1).trim();
          i++;
          if (i >= lines.length || lines[i].indent <= expectedIndent) {
            throw new Error(`Satır ${nextLine.lineNo}: 'elif' bloğu boş olamaz.`);
          }
          const elifBody = parseBlock(lines, i, lines[i].indent);
          branches.push({ cond: elifCond, body: elifBody.stmts });
          i = elifBody.nextIndex;
        } else if (nextLine.text === 'else:') {
          i++;
          if (i >= lines.length || lines[i].indent <= expectedIndent) {
            throw new Error(`Satır ${nextLine.lineNo}: 'else' bloğu boş olamaz.`);
          }
          const elseBody = parseBlock(lines, i, lines[i].indent);
          branches.push({ cond: null, body: elseBody.stmts });
          i = elseBody.nextIndex;
          break;
        } else {
          break;
        }
      }

      stmts.push({ type: 'if', lineNo, branches });
      continue;
    }

    if (text.startsWith('elif ') || text === 'else:') {
      throw new Error(`Satır ${lineNo}: '${text.split(/[ :]/)[0]}' öncesinde eşleşen bir 'if' bulunamadı.`);
    }

    if (text.startsWith('for ')) {
      const match = /^for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\s+(.+):$/.exec(text);
      if (!match) {
        throw new Error(`Satır ${lineNo}: 'for' sözdizimi hatalı. Örnek: for i in range(1, 6):`);
      }
      const target = match[1];
      const iterExpr = match[2].trim();
      i++;
      if (i >= lines.length || lines[i].indent <= expectedIndent) {
        throw new Error(`Satır ${lineNo}: 'for' döngüsü içinde girintili kod bulunmalıdır.`);
      }
      const body = parseBlock(lines, i, lines[i].indent);
      stmts.push({ type: 'for', lineNo, target, iterExpr, body: body.stmts });
      i = body.nextIndex;
      continue;
    }

    if (text.startsWith('while ') || text.startsWith('while(')) {
      if (!text.endsWith(':')) {
        throw new Error(`Satır ${lineNo}: 'while' satırı ':' ile bitmelidir.`);
      }
      const cond = text.slice(5, -1).trim();
      i++;
      if (i >= lines.length || lines[i].indent <= expectedIndent) {
        throw new Error(`Satır ${lineNo}: 'while' döngüsü içinde girintili kod bulunmalıdır.`);
      }
      const body = parseBlock(lines, i, lines[i].indent);
      stmts.push({ type: 'while', lineNo, cond, body: body.stmts });
      i = body.nextIndex;
      continue;
    }

    const assign = splitAssignment(text);
    if (assign) {
      if (!assign.expr) {
        throw new Error(`Satır ${lineNo}: Atama ifadesinin sağ tarafı boş olamaz.`);
      }
      stmts.push({
        type: 'assign',
        lineNo,
        target: assign.target,
        op: assign.op,
        expr: assign.expr,
      });
      i++;
      continue;
    }

    stmts.push({ type: 'expr', lineNo, expr: text });
    i++;
  }

  return { stmts, nextIndex: i };
}

function tokenizeExpr(expr: string, lineNo: number): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // f-string: f"..." or f'...'
    if ((ch === 'f' || ch === 'F') && (expr[i + 1] === '"' || expr[i + 1] === "'")) {
      const quote = expr[i + 1];
      i += 2;
      let val = '';
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          const next = expr[i + 1];
          val += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
        } else {
          val += expr[i++];
        }
      }
      if (i >= expr.length) {
        throw new Error(`Satır ${lineNo}: Kapatılmamış metin tırnağı.`);
      }
      i++;
      tokens.push({ type: 'fstr', value: val });
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let val = '';
      while (i < expr.length && expr[i] !== quote) {
        if (expr[i] === '\\' && i + 1 < expr.length) {
          const next = expr[i + 1];
          val += next === 'n' ? '\n' : next === 't' ? '\t' : next;
          i += 2;
        } else {
          val += expr[i++];
        }
      }
      if (i >= expr.length) {
        throw new Error(`Satır ${lineNo}: Kapatılmamış metin tırnağı.`);
      }
      i++;
      tokens.push({ type: 'str', value: val });
      continue;
    }

    // Number
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(expr[i + 1] || ''))) {
      let num = '';
      while (i < expr.length && /[0-9.]/.test(expr[i])) {
        num += expr[i++];
      }
      tokens.push({ type: 'num', value: num });
      continue;
    }

    // Identifier or keyword operator
    if (/[A-Za-z_]/.test(ch)) {
      let id = '';
      while (i < expr.length && /[A-Za-z0-9_]/.test(expr[i])) {
        id += expr[i++];
      }
      if (['and', 'or', 'not', 'in'].includes(id)) {
        tokens.push({ type: 'op', value: id });
      } else {
        tokens.push({ type: 'id', value: id });
      }
      continue;
    }

    // Two-character operators
    const two = expr.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '//', '**'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    if ('+-*/%<>'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if ('()[],:='.includes(ch)) {
      tokens.push({ type: 'punc', value: ch });
      i++;
      continue;
    }

    throw new Error(`Satır ${lineNo}: Tanınmayan karakter '${ch}'.`);
  }

  return tokens;
}

function isTruthy(val: PyValue): boolean {
  if (val === null || val === false || val === 0 || val === '') return false;
  if (Array.isArray(val)) return val.length > 0;
  return true;
}

function pyToString(val: PyValue): string {
  if (val === null) return 'None';
  if (typeof val === 'boolean') return val ? 'True' : 'False';
  if (Array.isArray(val)) {
    return `[${val.map((v) => (typeof v === 'string' ? `'${v}'` : pyToString(v))).join(', ')}]`;
  }
  return String(val);
}

interface ExecContext {
  env: Map<string, PyValue>;
  inputs: string[];
  inputCursor: number;
  outputs: string[];
  steps: number;
}

function evalExpression(expr: string, ctx: ExecContext, lineNo: number): PyValue {
  const tokens = tokenizeExpr(expr, lineNo);
  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => tokens[pos++];

  function parseOr(): PyValue {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek()?.value === 'or') {
      consume();
      const right = parseAnd();
      left = isTruthy(left) ? left : right;
    }
    return left;
  }

  function parseAnd(): PyValue {
    let left = parseNot();
    while (peek()?.type === 'op' && peek()?.value === 'and') {
      consume();
      const right = parseNot();
      left = isTruthy(left) ? right : left;
    }
    return left;
  }

  function parseNot(): PyValue {
    if (peek()?.type === 'op' && peek()?.value === 'not') {
      consume();
      return !isTruthy(parseNot());
    }
    return parseComparison();
  }

  function comparePair(a: PyValue, op: string, b: PyValue): boolean {
    if (op === '==') return a === b;
    if (op === '!=') return a !== b;
    if (op === '<') return Number(a) < Number(b);
    if (op === '<=') return Number(a) <= Number(b);
    if (op === '>') return Number(a) > Number(b);
    if (op === '>=') return Number(a) >= Number(b);
    if (op === 'in') {
      if (typeof b === 'string') return b.includes(String(a));
      if (Array.isArray(b)) return b.includes(a);
      return false;
    }
    if (op === 'not in') {
      return !comparePair(a, 'in', b);
    }
    return false;
  }

  function parseComparison(): PyValue {
    let left = parseAddSub();
    const cmpOps = ['==', '!=', '<', '<=', '>', '>=', 'in'];
    let hasCmp = false;
    let allTrue = true;

    while (peek()) {
      let op: string | null = null;
      if (peek()?.type === 'op' && cmpOps.includes(peek()!.value)) {
        op = consume().value;
      } else if (
        peek()?.type === 'op' &&
        peek()?.value === 'not' &&
        tokens[pos + 1]?.type === 'op' &&
        tokens[pos + 1]?.value === 'in'
      ) {
        consume();
        consume();
        op = 'not in';
      }
      if (!op) break;
      hasCmp = true;
      const right = parseAddSub();
      if (allTrue && !comparePair(left, op, right)) {
        allTrue = false;
      }
      left = right;
    }
    return hasCmp ? allTrue : left;
  }

  function parseAddSub(): PyValue {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      if (op === '+') {
        if (typeof left === 'string' || typeof right === 'string') {
          if (typeof left !== 'string' || typeof right !== 'string') {
            throw new Error(`Satır ${lineNo}: Metin (str) ile sayı doğrudan '+' ile birleştirilemez. str() veya print(a, b) kullan.`);
          }
          left = left + right;
        } else if (Array.isArray(left) && Array.isArray(right)) {
          left = [...left, ...right];
        } else {
          left = Number(left) + Number(right);
        }
      } else {
        left = Number(left) - Number(right);
      }
    }
    return left;
  }

  function parseMulDiv(): PyValue {
    let left = parseUnary();
    while (
      peek()?.type === 'op' &&
      ['*', '/', '//', '%'].includes(peek()!.value)
    ) {
      const op = consume().value;
      const right = parseUnary();
      if (op === '*') {
        if (typeof left === 'string' && typeof right === 'number') {
          left = left.repeat(Math.max(0, Math.floor(right)));
        } else if (typeof left === 'number' && typeof right === 'string') {
          left = right.repeat(Math.max(0, Math.floor(left)));
        } else {
          left = Number(left) * Number(right);
        }
      } else if (op === '/') {
        if (Number(right) === 0) throw new Error(`Satır ${lineNo}: Sıfıra bölme hatası.`);
        left = Number(left) / Number(right);
      } else if (op === '//') {
        if (Number(right) === 0) throw new Error(`Satır ${lineNo}: Sıfıra bölme hatası.`);
        left = Math.floor(Number(left) / Number(right));
      } else if (op === '%') {
        if (Number(right) === 0) throw new Error(`Satır ${lineNo}: Sıfıra mod alma hatası.`);
        const a = Number(left);
        const b = Number(right);
        left = ((a % b) + b) % b;
      }
    }
    return left;
  }

  function parseUnary(): PyValue {
    if (peek()?.type === 'op' && (peek()?.value === '-' || peek()?.value === '+')) {
      const op = consume().value;
      const val = parseUnary();
      return op === '-' ? -Number(val) : Number(val);
    }
    return parsePower();
  }

  function parsePower(): PyValue {
    const base = parsePostfix();
    if (peek()?.type === 'op' && peek()?.value === '**') {
      consume();
      const exp = parseUnary();
      return Math.pow(Number(base), Number(exp));
    }
    return base;
  }

  function parsePostfix(): PyValue {
    let val = parsePrimary();
    while (peek()?.type === 'punc' && peek()?.value === '[') {
      consume();
      const idx = Number(parseOr());
      if (peek()?.value !== ']') {
        throw new Error(`Satır ${lineNo}: Kapatılmamış köşeli parantez ']'.`);
      }
      consume();
      if (typeof val === 'string' || Array.isArray(val)) {
        const realIdx = idx < 0 ? val.length + idx : idx;
        if (realIdx < 0 || realIdx >= val.length) {
          throw new Error(`Satır ${lineNo}: Dizi/metin indeksi sınır dışında.`);
        }
        val = val[realIdx];
      } else {
        throw new Error(`Satır ${lineNo}: Bu veri tipi indekslenemez.`);
      }
    }
    return val;
  }

  function callBuiltin(name: string, args: PyValue[]): PyValue {
    switch (name) {
      case 'print': {
        ctx.outputs.push(args.map((a) => pyToString(a)).join(' '));
        return null;
      }
      case 'input': {
        if (ctx.inputCursor >= ctx.inputs.length) {
          return '';
        }
        return ctx.inputs[ctx.inputCursor++];
      }
      case 'int': {
        if (args.length === 0) return 0;
        const parsed = parseInt(String(args[0]).trim(), 10);
        if (Number.isNaN(parsed)) {
          throw new Error(`Satır ${lineNo}: '${String(args[0])}' tam sayıya (int) dönüştürülemedi.`);
        }
        return parsed;
      }
      case 'float': {
        if (args.length === 0) return 0;
        const parsed = parseFloat(String(args[0]).trim());
        if (Number.isNaN(parsed)) {
          throw new Error(`Satır ${lineNo}: '${String(args[0])}' ondalık sayıya (float) dönüştürülemedi.`);
        }
        return parsed;
      }
      case 'str': {
        return args.length === 0 ? '' : pyToString(args[0]);
      }
      case 'len': {
        const v = args[0];
        if (typeof v === 'string' || Array.isArray(v)) return v.length;
        throw new Error(`Satır ${lineNo}: len() yalnızca metin veya liste üzerinde çalışır.`);
      }
      case 'abs': {
        return Math.abs(Number(args[0]));
      }
      case 'min': {
        const list = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
        return Math.min(...list.map(Number));
      }
      case 'max': {
        const list = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
        return Math.max(...list.map(Number));
      }
      case 'sum': {
        const list = Array.isArray(args[0]) ? args[0] : args;
        return list.reduce<number>((acc, cur) => acc + Number(cur), 0);
      }
      case 'range': {
        let start = 0;
        let stop = 0;
        let step = 1;
        if (args.length === 1) {
          stop = Math.trunc(Number(args[0]));
        } else if (args.length === 2) {
          start = Math.trunc(Number(args[0]));
          stop = Math.trunc(Number(args[1]));
        } else if (args.length === 3) {
          start = Math.trunc(Number(args[0]));
          stop = Math.trunc(Number(args[1]));
          step = Math.trunc(Number(args[2]));
        } else {
          throw new Error(`Satır ${lineNo}: range() 1, 2 veya 3 argüman alır.`);
        }
        if (step === 0) throw new Error(`Satır ${lineNo}: range() adım değeri 0 olamaz.`);
        const arr: number[] = [];
        if (step > 0) {
          for (let v = start; v < stop; v += step) {
            arr.push(v);
            if (arr.length > 2000) throw new Error(`Satır ${lineNo}: range() aralığı çok büyük.`);
          }
        } else {
          for (let v = start; v > stop; v += step) {
            arr.push(v);
            if (arr.length > 2000) throw new Error(`Satır ${lineNo}: range() aralığı çok büyük.`);
          }
        }
        return arr;
      }
      default:
        throw new Error(`Satır ${lineNo}: Tanımsız fonksiyon '${name}()'.`);
    }
  }

  function parsePrimary(): PyValue {
    const tok = peek();
    if (!tok) throw new Error(`Satır ${lineNo}: Eksik ifade.`);

    if (tok.type === 'num') {
      consume();
      return tok.value.includes('.') ? parseFloat(tok.value) : parseInt(tok.value, 10);
    }
    if (tok.type === 'str') {
      consume();
      return tok.value;
    }
    if (tok.type === 'fstr') {
      consume();
      return tok.value.replace(/\{([^}]+)\}/g, (_match, inner: string) => {
        const evaluated = evalExpression(inner.trim(), ctx, lineNo);
        return pyToString(evaluated);
      });
    }
    if (tok.type === 'punc' && tok.value === '(') {
      consume();
      const val = parseOr();
      if (peek()?.value !== ')') {
        throw new Error(`Satır ${lineNo}: Kapatılmamış parantez ')'.`);
      }
      consume();
      return val;
    }
    if (tok.type === 'punc' && tok.value === '[') {
      consume();
      const items: PyValue[] = [];
      if (peek()?.value !== ']') {
        while (true) {
          items.push(parseOr());
          if (peek()?.value === ',') {
            consume();
            if (peek()?.value === ']') break;
          } else {
            break;
          }
        }
      }
      if (peek()?.value !== ']') {
        throw new Error(`Satır ${lineNo}: Kapatılmamış liste parantezi ']'.`);
      }
      consume();
      return items;
    }
    if (tok.type === 'id') {
      consume();
      if (tok.value === 'True') return true;
      if (tok.value === 'False') return false;
      if (tok.value === 'None') return null;

      if (peek()?.type === 'punc' && peek()?.value === '(') {
        consume();
        const args: PyValue[] = [];
        if (peek()?.value !== ')') {
          while (true) {
            args.push(parseOr());
            if (peek()?.value === ',') {
              consume();
              if (peek()?.value === ')') break;
            } else {
              break;
            }
          }
        }
        if (peek()?.value !== ')') {
          throw new Error(`Satır ${lineNo}: '${tok.value}()' çağrısında parantez kapatılmamış.`);
        }
        consume();
        return callBuiltin(tok.value, args);
      }

      if (!ctx.env.has(tok.value)) {
        throw new Error(`Satır ${lineNo}: '${tok.value}' değişkeni tanımlı değil.`);
      }
      return ctx.env.get(tok.value)!;
    }

    throw new Error(`Satır ${lineNo}: Beklenmeyen ifade '${tok.value}'.`);
  }

  const result = parseOr();
  if (pos < tokens.length) {
    throw new Error(`Satır ${lineNo}: Beklenmeyen sözdizimi '${tokens[pos].value}'.`);
  }
  return result;
}

function executeStmts(stmts: Stmt[], ctx: ExecContext): void {
  for (const stmt of stmts) {
    ctx.steps++;
    if (ctx.steps > MAX_STEPS) {
      throw new Error(
        'Sonsuz döngü tespit edildi! while döngüsündeki koşulun zamanla False olduğundan emin ol.',
      );
    }

    switch (stmt.type) {
      case 'pass':
        break;
      case 'break':
        throw new BreakSignal();
      case 'continue':
        throw new ContinueSignal();
      case 'expr':
        evalExpression(stmt.expr, ctx, stmt.lineNo);
        break;
      case 'assign': {
        const val = evalExpression(stmt.expr, ctx, stmt.lineNo);
        if (stmt.op === '=') {
          ctx.env.set(stmt.target, val);
        } else {
          if (!ctx.env.has(stmt.target)) {
            throw new Error(`Satır ${stmt.lineNo}: '${stmt.target}' değişkeni önce tanımlanmalıdır.`);
          }
          const cur = ctx.env.get(stmt.target)!;
          if (stmt.op === '+=') {
            ctx.env.set(
              stmt.target,
              typeof cur === 'string' && typeof val === 'string'
                ? cur + val
                : Number(cur) + Number(val),
            );
          } else if (stmt.op === '-=') {
            ctx.env.set(stmt.target, Number(cur) - Number(val));
          } else if (stmt.op === '*=') {
            ctx.env.set(stmt.target, Number(cur) * Number(val));
          } else if (stmt.op === '/=') {
            ctx.env.set(stmt.target, Number(cur) / Number(val));
          } else if (stmt.op === '//=') {
            ctx.env.set(stmt.target, Math.floor(Number(cur) / Number(val)));
          } else if (stmt.op === '%=') {
            ctx.env.set(stmt.target, Number(cur) % Number(val));
          }
        }
        break;
      }
      case 'if': {
        for (const branch of stmt.branches) {
          if (
            branch.cond === null ||
            isTruthy(evalExpression(branch.cond, ctx, stmt.lineNo))
          ) {
            executeStmts(branch.body, ctx);
            break;
          }
        }
        break;
      }
      case 'for': {
        const iterable = evalExpression(stmt.iterExpr, ctx, stmt.lineNo);
        const items: PyValue[] = Array.isArray(iterable)
          ? iterable
          : typeof iterable === 'string'
            ? iterable.split('')
            : (() => {
                throw new Error(`Satır ${stmt.lineNo}: 'for' döngüsü yinelenebilir bir değer (ör. range) bekler.`);
              })();

        for (const item of items) {
          ctx.steps++;
          if (ctx.steps > MAX_STEPS) {
            throw new Error('Döngü maksimum adım sınırını aştı.');
          }
          ctx.env.set(stmt.target, item);
          try {
            executeStmts(stmt.body, ctx);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        break;
      }
      case 'while': {
        while (isTruthy(evalExpression(stmt.cond, ctx, stmt.lineNo))) {
          ctx.steps++;
          if (ctx.steps > MAX_STEPS) {
            throw new Error(
              'Sonsuz döngü tespit edildi! while döngüsünde sayaç veya enerji değişkenini güncellediğinden emin ol.',
            );
          }
          try {
            executeStmts(stmt.body, ctx);
          } catch (sig) {
            if (sig instanceof BreakSignal) break;
            if (sig instanceof ContinueSignal) continue;
            throw sig;
          }
        }
        break;
      }
    }
  }
}

export interface PythonRunResult {
  ok: boolean;
  outputs: string[];
  error: string | null;
}

export function runPythonCode(code: string, inputs: string[]): PythonRunResult {
  try {
    const lines = preprocessLines(code);
    if (lines.length === 0) {
      return { ok: false, outputs: [], error: 'Çalıştırılacak Python kodu bulunamadı.' };
    }
    const { stmts } = parseBlock(lines, 0, lines[0].indent);
    const ctx: ExecContext = {
      env: new Map(),
      inputs,
      inputCursor: 0,
      outputs: [],
      steps: 0,
    };
    executeStmts(stmts, ctx);
    return { ok: true, outputs: ctx.outputs, error: null };
  } catch (err) {
    if (err instanceof BreakSignal || err instanceof ContinueSignal) {
      return {
        ok: false,
        outputs: [],
        error: "'break' veya 'continue' yalnızca döngü içinde kullanılabilir.",
      };
    }
    return {
      ok: false,
      outputs: [],
      error: err instanceof Error ? err.message : 'Python çalıştırma hatası.',
    };
  }
}

export interface TaskEvaluationResult {
  passed: boolean;
  feedback: string;
  caseResults: Array<{
    description: string;
    passed: boolean;
    expected: string[];
    actual: string[];
    error: string | null;
  }>;
}

export function evaluateCodingTask(task: CodingTask, code: string): TaskEvaluationResult {
  const codeWithoutComments = code
    .split('\n')
    .map((line) => stripInlineComment(line))
    .join('\n');

  for (const kw of task.requiredKeywords) {
    const regex = new RegExp(`\\b${kw}\\b`);
    if (!regex.test(codeWithoutComments)) {
      return {
        passed: false,
        feedback: task.requiredKeywordsHint,
        caseResults: [],
      };
    }
  }

  const caseResults = task.testCases.map((tc) => {
    const run = runPythonCode(code, tc.inputs);
    if (!run.ok) {
      return {
        description: tc.description,
        passed: false,
        expected: tc.expectedOutput,
        actual: run.outputs,
        error: run.error,
      };
    }
    const normalizedActual = run.outputs.map((s) => s.trim());
    const normalizedExpected = tc.expectedOutput.map((s) => s.trim());
    const matched =
      normalizedActual.length === normalizedExpected.length &&
      normalizedActual.every((val, i) => val === normalizedExpected[i]);

    return {
      description: tc.description,
      passed: matched,
      expected: normalizedExpected,
      actual: normalizedActual,
      error: null,
    };
  });

  const allPassed = caseResults.every((c) => c.passed);
  const firstFail = caseResults.find((c) => !c.passed);

  return {
    passed: allPassed,
    feedback: allPassed
      ? 'Tüm test senaryoları doğrulandı! Terminal kilidi açıldı.'
      : firstFail?.error || 'Bazı test senaryoları beklenen çıktıyla eşleşmedi. Çıktıları karşılaştır.',
    caseResults,
  };
}
