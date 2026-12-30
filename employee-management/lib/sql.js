// Splits a migration file into statements. Statements end with ";" at the end of a line.
export function splitStatements(source) {
  const statements = [];
  let current = [];
  for (const line of source.split(/\r?\n/)) {
    if (current.length === 0 && /^\s*(--.*)?$/.test(line)) continue;
    current.push(line);
    if (/;\s*$/.test(line)) {
      statements.push(current.join('\n').replace(/;\s*$/, ''));
      current = [];
    }
  }
  if (current.some((l) => l.trim() && !l.trim().startsWith('--'))) {
    throw new Error('Migration ends with a statement that has no ";"');
  }
  return statements;
}
