import { describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { PnktApi } from '../src/api.js'
import { createServer } from '../src/server.js'

const NOW = Date.parse('2026-12-02T12:00:00Z')
const ticket = {
  id: 7,
  title: 'Day and Night theme switch',
  description: 'Add a theme switcher.',
  tag: 'web',
  status: 'todo',
  ai: false,
  assignee: 'OC',
  status_changed_at: '2026-12-02T10:00:00Z',
  created_at: '2026-12-01T09:00:00Z',
}
const board = {
  id: 1,
  title: 'PNKT',
  description: 'We use the product to build the product.',
  columns: [
    { status: 'todo', label: 'To Do', count: 1, wip_limit: null, over_limit: false, tickets: [ticket] },
    { status: 'progress', label: 'In Progress', count: 0, wip_limit: 3, over_limit: false, tickets: [] },
    { status: 'done', label: 'Done', count: 0, wip_limit: null, over_limit: false, tickets: [] },
  ],
}

interface Call {
  method: string
  path: string
  body?: Record<string, unknown>
}

/** A fake pnkt-api that records requests and answers from a small route table. */
function fakeApi(routes: Record<string, unknown | ((body: Record<string, unknown>) => unknown)> = {}) {
  const calls: Call[] = []
  const table: Record<string, unknown> = {
    'GET /boards': [board],
    'GET /boards/1': board,
    'GET /tickets/7': {
      ...ticket,
      comments: [{ id: 1, body: 'Use Catppuccin.\nThe darkest one.', author: 'OC', created_at: '2026-12-01T10:00:00Z' }],
      events: [{ id: 1, actor: 'OC', action: 'created', change: 'To Do', created_at: '2026-12-01T09:00:00Z' }],
    },
    ...routes,
  }

  const fetchImpl = (async (url: string, init: RequestInit) => {
    const path = url.replace('http://pnkt.test/api', '')
    const body = init.body ? JSON.parse(String(init.body)) : undefined
    calls.push({ method: init.method ?? 'GET', path, body })
    const route = table[`${init.method} ${path}`]
    if (route === undefined) {
      return new Response(JSON.stringify({ message: 'No query results.' }), { status: 404 })
    }
    const data = typeof route === 'function' ? route(body) : route
    return new Response(JSON.stringify(data), { status: 200 })
  }) as typeof fetch

  return { api: new PnktApi('http://pnkt.test/api/', fetchImpl), calls }
}

async function connect(api: PnktApi) {
  const server = createServer(api, { now: () => NOW })
  const client = new Client({ name: 'test', version: '1.0.0' })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return client
}

const text = (result: unknown) =>
  ((result as { content: { text: string }[] }).content[0]?.text ?? '') as string

describe('pnkt MCP server', () => {
  it('offers the board actions, and no way to delete', async () => {
    const client = await connect(fakeApi().api)

    const { tools } = await client.listTools()

    expect(tools.map((t) => t.name).sort()).toEqual([
      'assign_ticket',
      'comment_on_ticket',
      'create_ticket',
      'get_board',
      'get_ticket',
      'move_ticket',
      'update_ticket',
    ])
    expect(tools.find((t) => t.name === 'get_board')?.annotations?.readOnlyHint).toBe(true)
  })

  it('shows the first board with its columns and tickets', async () => {
    const client = await connect(fakeApi().api)

    const result = await client.callTool({ name: 'get_board', arguments: {} })

    expect(text(result)).toContain('Board: PNKT (id 1)')
    expect(text(result)).toContain('To Do (1)')
    expect(text(result)).toContain('- TCK-007 [web] Day and Night theme switch — assigned to OC, 2h in column')
    expect(text(result)).toContain('In Progress (0 — limit 3)')
  })

  it('shows a ticket with its comments and audit log', async () => {
    const client = await connect(fakeApi().api)

    const result = text(await client.callTool({ name: 'get_ticket', arguments: { id: 7 } }))

    expect(result).toContain('TCK-007 (id 7): Day and Night theme switch')
    expect(result).toContain('Status: To Do for 2h')
    expect(result).toContain('- 2026-12-01 10:00 UTC — OC:\n    Use Catppuccin.\n    The darkest one.')
    expect(result).toContain('- 2026-12-01 09:00 UTC — OC created this ticket: To Do')
  })

  it('creates tickets as created by AI', async () => {
    const { api, calls } = fakeApi({ 'POST /boards/1/tickets': { ...ticket, id: 21, title: 'Add search' } })
    const client = await connect(api)

    const result = await client.callTool({
      name: 'create_ticket',
      arguments: { title: 'Add search', tag: 'web' },
    })

    expect(text(result)).toBe('Created TCK-021 (id 21) "Add search" in To Do.')
    expect(calls.at(-1)).toEqual({
      method: 'POST',
      path: '/boards/1/tickets',
      body: { title: 'Add search', tag: 'web', ai: true },
    })
  })

  it('moves, comments and assigns as the AI assistant', async () => {
    const { api, calls } = fakeApi({
      'PUT /tickets/7/status': (body) => ({ ...ticket, status: body.status }),
      'POST /tickets/7/comments': { id: 2, body: 'On it.', author: 'AI', created_at: '' },
      'PATCH /tickets/7': (body) => ({ ...ticket, ...body }),
    })
    const client = await connect(api)

    expect(text(await client.callTool({ name: 'move_ticket', arguments: { id: 7, status: 'progress' } }))).toBe(
      'TCK-007 is now in In Progress.',
    )
    await client.callTool({ name: 'comment_on_ticket', arguments: { id: 7, body: 'On it.' } })
    await client.callTool({ name: 'assign_ticket', arguments: { id: 7, to: 'AI' } })

    expect(calls.filter((c) => c.method !== 'GET').map((c) => c.body)).toEqual([
      { status: 'progress', actor: 'AI' },
      { body: 'On it.', author: 'AI' },
      { assignee: 'AI', actor: 'AI' },
    ])
  })

  it('edits only the fields it is given, and clears a description sent empty', async () => {
    const { api, calls } = fakeApi({ 'PATCH /tickets/7': (body) => ({ ...ticket, ...body }) })
    const client = await connect(api)

    const result = await client.callTool({
      name: 'update_ticket',
      arguments: { id: 7, description: '  ', tag: 'ui' },
    })

    expect(text(result)).toBe('Updated TCK-007 (description, tag).')
    expect(calls.at(-1)?.body).toEqual({ description: null, tag: 'ui', actor: 'AI' })
  })

  it('reports a missing ticket as a tool error', async () => {
    const client = await connect(fakeApi().api)

    const result = await client.callTool({ name: 'get_ticket', arguments: { id: 99 } })

    expect(result.isError).toBe(true)
    expect(text(result)).toContain('Not found')
  })

  it('says so when the API is not running', async () => {
    const down = (async () => {
      throw new TypeError('fetch failed')
    }) as typeof fetch
    const client = await connect(new PnktApi('http://127.0.0.1:1/api', down))

    const result = await client.callTool({ name: 'get_board', arguments: {} })

    expect(result.isError).toBe(true)
    expect(text(result)).toBe("Can't reach pnkt-api at http://127.0.0.1:1/api. Is it running?")
  })
})
