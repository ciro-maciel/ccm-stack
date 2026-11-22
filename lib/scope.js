// One workspace, many clients: a `.ccm-scope` file at the workspace root names the
// folder this session works in (`clients/acme`). Its siblings (`clients/northwind`)
// belong to someone else, so writing there, or a command that reaches there, is
// refused until the person changes the scope. No file, no rule.

import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

export const SCOPE_FILE = '.ccm-scope'

/** The nearest `.ccm-scope` from cwd up: { root, folder, parent, name }, or null */
export function findScope(cwd) {
	let dir = resolve(cwd)
	for (;;) {
		const file = join(dir, SCOPE_FILE)
		if (existsSync(file)) {
			const folder = readFileSync(file, 'utf8').trim().replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
			const parts = folder.split('/').filter(Boolean)
			// A scope needs a parent folder that holds the clients: a bare name would make every top-level folder "another client"
			if (parts.length < 2 || parts.includes('..') || isAbsolute(folder)) return null
			return { root: dir, folder: parts.join('/'), parent: parts.slice(0, -1).join('/'), name: parts.at(-1) }
		}
		const up = dirname(dir)
		if (up === dir) return null
		dir = up
	}
}

/** The sibling folder a path lands in, when it is another client's; else null */
function otherClient(scope, absolutePath) {
	const rel = relative(scope.root, absolutePath).split(sep).join('/')
	if (rel.startsWith('..')) return null
	const prefix = `${scope.parent}/`
	if (!rel.startsWith(prefix)) return null
	const name = rel.slice(prefix.length).split('/')[0]
	if (!name || name === scope.name) return null
	const dir = join(scope.root, scope.parent, name)
	return existsSync(dir) && statSync(dir).isDirectory() ? name : null
}

const refusal = (scope, other) =>
	`This session works in ${scope.folder} (${SCOPE_FILE}); ${scope.parent}/${other} belongs to another client. Stop and tell the person. If they asked for it, they change the scope with: ccm scope ${scope.parent}/${other}`

export function stayInScopeWrite({ path, cwd }) {
	const scope = findScope(cwd)
	if (!scope) return null
	const other = otherClient(scope, resolve(cwd, path))
	return other ? refusal(scope, other) : null
}

/** Every word of the command that can be a path, resolved from cwd; text inside quotes was already removed */
export function stayInScopeShell({ bare, cwd }) {
	const scope = findScope(cwd)
	if (!scope) return null
	for (const word of bare.split(/[\s;&|<>()]+/)) {
		const path = word.includes('=') ? word.slice(word.indexOf('=') + 1) : word
		if (!path || path.startsWith('-') || /^[a-z]+:\/\//i.test(path)) continue
		const other = otherClient(scope, resolve(cwd, path.replace(/^~(?=\/|$)/, process.env.HOME || '~')))
		if (other) return refusal(scope, other)
	}
	return null
}
