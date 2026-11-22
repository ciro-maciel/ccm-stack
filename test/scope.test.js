// One client per session: proved both ways, on a real folder tree, through the same hook the agent meets.

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { preToolUse } from '../lib/hooks.js'
import { findScope } from '../lib/scope.js'

function workspace(scope) {
	const root = mkdtempSync(join(tmpdir(), 'ccm-scope-'))
	for (const dir of ['clients/acme/site', 'clients/northwind', 'shared']) mkdirSync(join(root, dir), { recursive: true })
	if (scope !== undefined) writeFileSync(join(root, '.ccm-scope'), scope)
	return root
}
const write = (root, cwd, file) => preToolUse({ tool_name: 'Write', cwd, tool_input: { file_path: file, content: 'x' } }, {})
const shell = (cwd, command) => preToolUse({ tool_name: 'Bash', cwd, tool_input: { command } }, {})
const refused = (result) => result?.hookSpecificOutput?.permissionDecision === 'deny' && result.hookSpecificOutput.permissionDecisionReason.includes('stay-in-scope')

test('a write in another client folder is refused, in this client and in shared folders it goes on', () => {
	const root = workspace('clients/acme\n')
	assert.ok(refused(write(root, root, join(root, 'clients/northwind/index.html'))))
	assert.ok(refused(write(root, join(root, 'clients/acme'), '../northwind/a.md')))
	assert.ok(!refused(write(root, root, join(root, 'clients/acme/site/index.html'))))
	assert.ok(!refused(write(root, root, join(root, 'shared/notes.md'))))
	assert.ok(!refused(write(root, root, join(root, 'clients/new-one.md'))))
})

test('a command that reaches another client is refused; the scoped one, quotes and flags go on', () => {
	const root = workspace('clients/acme')
	assert.ok(refused(shell(root, 'cp clients/acme/site/a.css clients/northwind/')))
	assert.ok(refused(shell(join(root, 'clients/acme'), 'rm -rf ../northwind')))
	assert.ok(refused(shell(root, `ls ${join(root, 'clients/northwind')}`)))
	assert.ok(!refused(shell(root, 'ls clients/acme/site && cat shared/notes.md')))
	assert.ok(!refused(shell(root, 'git commit -m "fix: copy the clients/northwind/ header idea" -- clients/acme/a.js')))
	assert.ok(!refused(shell(root, 'grep -rn --include=*.md northwindy clients/acme')))
})

test('no scope file, a bare name or a path that climbs out: the rule stays quiet', () => {
	assert.equal(findScope(workspace()), null)
	assert.equal(findScope(workspace('acme')), null)
	assert.equal(findScope(workspace('../elsewhere/acme')), null)
	const root = workspace()
	assert.ok(!refused(write(root, root, join(root, 'clients/northwind/index.html'))))
})

test('the scope is found from any folder below the workspace root', () => {
	const root = workspace('clients/acme')
	const scope = findScope(join(root, 'clients/acme/site'))
	assert.deepEqual({ folder: scope.folder, parent: scope.parent, name: scope.name }, { folder: 'clients/acme', parent: 'clients', name: 'acme' })
})
