import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import ts from 'typescript'

test('JS и TS · соседние команды на разных строках', () => {
  const paths = ['src', 'tests', 'bench'].flatMap(dir =>
    readdirSync(dir, { recursive: true }).filter(name => /\.(?:m?js|tsx?)$/.test(name)).map(name => dir + '/' + name))
  const errors = []
  for (const path of [...paths, 'build.mjs', 'init.mjs']) {
    const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest)
    const line = pos => source.getLineAndCharacterOfPosition(pos).line + 1
    function visit(node) {
      if (ts.isBlock(node) || ts.isSourceFile(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) {
        let previous = 0
        for (const statement of node.statements) {
          if (ts.isTypeAliasDeclaration(statement) || ts.isInterfaceDeclaration(statement)) continue
          if (line(statement.getStart(source)) === previous) errors.push(path + ':' + previous)
          previous = line(statement.getEnd())
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  assert.deepEqual(errors, [])
})
