/**
 * VB6 to JavaScript Line-by-Line Transpiler
 * Transforms classic Visual Basic statements into runnable async JavaScript.
 */

export function transpileVB6ToJS(vbCode: string): string {
  const lines = vbCode.replace(/\r\n/g, "\n").split("\n");
  const jsLines: string[] = [];

  for (let rawLine of lines) {
    let line = rawLine.trim();

    // Blank lines
    if (!line) {
      jsLines.push("");
      continue;
    }

    // Comments
    if (line.startsWith("'") || line.toLowerCase().startsWith("rem ")) {
      const commentText = line.startsWith("'") ? line.slice(1) : line.slice(4);
      jsLines.push(`// ${commentText.trim()}`);
      continue;
    }

    // Strip inline comments if not inside string
    // e.g., a = 1 ' set to 1
    let inlineComment = "";
    let inQuote = false;
    let commentIdx = -1;
    for (let c = 0; c < line.length; c++) {
      if (line[c] === '"') inQuote = !inQuote;
      else if (line[c] === "'" && !inQuote) {
        commentIdx = c;
        break;
      }
    }
    if (commentIdx !== -1) {
      inlineComment = ` // ${line.slice(commentIdx + 1).trim()}`;
      line = line.slice(0, commentIdx).trim();
    }

    // Procedure definitions: [Private|Public] Sub/Function
    const procMatch = line.match(/^(?:Private\s+|Public\s+)?(Sub|Function)\s+(\w+)\s*(?:\((.*?)\))?(?:\s+As\s+\w+)?/i);
    if (procMatch) {
      const name = procMatch[2];
      const params = procMatch[3] ? procMatch[3].split(",").map((p) => p.trim().split(/\s+/)[0]).join(", ") : "";
      jsLines.push(`async function ${name}(${params}) {${inlineComment}`);
      continue;
    }

    // End Blocks
    if (/^End\s+(Sub|Function|If|Select|With)/i.test(line)) {
      jsLines.push(`}${inlineComment}`);
      continue;
    }

    // Single-line If: If cond Then stmt
    const singleIfMatch = line.match(/^If\s+(.*?)\s+Then\s+(.+)$/i);
    if (singleIfMatch) {
      const cond = transpileExpression(singleIfMatch[1]);
      const stmt = transpileStatement(singleIfMatch[2]);
      jsLines.push(`if (${cond}) { ${stmt} }${inlineComment}`);
      continue;
    }

    // Multi-line If: If cond Then
    const ifMatch = line.match(/^If\s+(.*?)\s+Then$/i);
    if (ifMatch) {
      const cond = transpileExpression(ifMatch[1]);
      jsLines.push(`if (${cond}) {${inlineComment}`);
      continue;
    }

    // ElseIf: ElseIf cond Then
    const elseIfMatch = line.match(/^ElseIf\s+(.*?)\s+Then$/i);
    if (elseIfMatch) {
      const cond = transpileExpression(elseIfMatch[1]);
      jsLines.push(`} else if (${cond}) {${inlineComment}`);
      continue;
    }

    // Else
    if (/^Else$/i.test(line)) {
      jsLines.push(`} else {${inlineComment}`);
      continue;
    }

    // For loop: For i = start To end [Step s]
    const forMatch = line.match(/^For\s+(\w+)\s*=\s*(.*?)\s+To\s+(.*?)(?:\s+Step\s+(.*?))?$/i);
    if (forMatch) {
      const varName = forMatch[1];
      const start = transpileExpression(forMatch[2]);
      const end = transpileExpression(forMatch[3]);
      const step = forMatch[4] ? transpileExpression(forMatch[4]) : "1";
      jsLines.push(`for (let ${varName} = ${start}; ${varName} <= ${end}; ${varName} += ${step}) {${inlineComment}`);
      continue;
    }

    // Next
    if (/^Next(?:\s+\w+)?$/i.test(line)) {
      jsLines.push(`}${inlineComment}`);
      continue;
    }

    // While ... Wend
    const whileMatch = line.match(/^While\s+(.*)$/i);
    if (whileMatch) {
      const cond = transpileExpression(whileMatch[1]);
      jsLines.push(`while (${cond}) {${inlineComment}`);
      continue;
    }
    if (/^Wend$/i.test(line)) {
      jsLines.push(`}${inlineComment}`);
      continue;
    }

    // Do While / Do Until
    const doWhileMatch = line.match(/^Do\s+While\s+(.*)$/i);
    if (doWhileMatch) {
      const cond = transpileExpression(doWhileMatch[1]);
      jsLines.push(`while (${cond}) {${inlineComment}`);
      continue;
    }
    const doUntilMatch = line.match(/^Do\s+Until\s+(.*)$/i);
    if (doUntilMatch) {
      const cond = transpileExpression(doUntilMatch[1]);
      jsLines.push(`while (!(${cond})) {${inlineComment}`);
      continue;
    }
    if (/^Loop$/i.test(line)) {
      jsLines.push(`}${inlineComment}`);
      continue;
    }

    // Exit Sub / Exit Function / Exit For
    if (/^Exit\s+Sub$/i.test(line) || /^Exit\s+Function$/i.test(line)) {
      jsLines.push(`return;${inlineComment}`);
      continue;
    }
    if (/^Exit\s+For$/i.test(line) || /^Exit\s+Do$/i.test(line)) {
      jsLines.push(`break;${inlineComment}`);
      continue;
    }

    // General statement
    const stmt = transpileStatement(line);
    jsLines.push(`${stmt}${inlineComment}`);
  }

  return jsLines.join("\n");
}

export function transpileStatement(stmt: string): string {
  let s = stmt.trim();

  // Dim statement: Dim x As Long, y As String
  const dimMatch = s.match(/^Dim\s+(.*)$/i);
  if (dimMatch) {
    const vars = dimMatch[1].split(",").map((v) => {
      const parts = v.trim().split(/\s+As\s+/i);
      return parts[0].trim();
    });
    return `let ${vars.join(", ")};`;
  }

  // Const statement: Const MY_VAL = 42
  const constMatch = s.match(/^Const\s+(\w+)\s*=\s*(.*)$/i);
  if (constMatch) {
    const val = transpileExpression(constMatch[2]);
    return `const ${constMatch[1]} = ${val};`;
  }

  // Set statement: Set obj = expr
  if (/^Set\s+/i.test(s)) {
    s = s.replace(/^Set\s+/i, "");
  }

  // MsgBox without parens: MsgBox "Text", vbOKOnly, "Title"
  const msgBoxMatch = s.match(/^MsgBox\s+(.*)$/i);
  if (msgBoxMatch && !msgBoxMatch[1].startsWith("(")) {
    const args = transpileExpression(msgBoxMatch[1]);
    return `await MsgBox(${args});`;
  }

  // Call statement: Call MySub(...)
  if (/^Call\s+/i.test(s)) {
    s = s.replace(/^Call\s+/i, "");
  }

  // Assignment statement: varName = expr or obj.prop = expr
  const assignMatch = s.match(/^([\w\.]+)\s*=\s*(.*)$/);
  if (assignMatch) {
    const lhs = assignMatch[1];
    const rhs = transpileExpression(assignMatch[2]);
    return `${lhs} = ${rhs};`;
  }

  // Expression or general statement
  s = transpileExpression(s);

  if (!s.endsWith(";") && !s.endsWith("}")) {
    s += ";";
  }
  return s;
}

export function transpileExpression(expr: string): string {
  let s = expr.trim();

  // Replace '<>' with '!=='
  s = s.replace(/<>/g, " !== ");

  // Logical operators: ' And ' -> ' && ', ' Or ' -> ' || ', ' Not ' -> ' !'
  s = s.replace(/\s+And\s+/gi, " && ");
  s = s.replace(/\s+Or\s+/gi, " || ");
  s = s.replace(/\bNot\s+/gi, "!");

  // String concatenation operator '&' -> '+'
  s = s.replace(/\s+&\s+/g, " + ");

  // Standalone '=' in expressions is comparison '===' (not preceded/followed by =, !, <, >)
  s = s.replace(/(?<![=!<>\+\-\*\/])=(?!=)/g, " === ");

  // Collapse consecutive spaces
  s = s.replace(/\s+/g, " ").trim();

  return s;
}
