import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { ApiError, type PnktApi } from './api.js'
import { boardText, STATUS_LABEL, ticketCode, ticketText } from './format.js'

export interface Options {
  /** The board to work on; the first board when not set. */
  boardId?: number
  now?: () => number
}

const ticketId = z.number().int().positive().describe('The ticket number, e.g. 7 for TCK-007')

/**
 * The pnkt MCP server: lets an AI agent work on the board as the AI assistant.
 * Every change it makes is recorded as done by "AI" in the ticket's audit log.
 * Deleting is deliberately not offered.
 */
export function createServer(api: PnktApi, options: Options = {}): McpServer {
  const server = new McpServer({ name: 'pnkt', version: '0.1.0' })
  const now = () => (options.now ?? Date.now)()

  const boardId = async () => {
    if (options.boardId) return options.boardId
    const [first] = await api.boards()
    if (!first) throw new ApiError(404, 'There is no board yet. Create one in the pnkt web app first.')
    return first.id
  }

  server.registerTool(
    'get_board',
    {
      title: 'See the board',
      description:
        'Shows the pnkt board: its To Do, In Progress and Done columns with every ticket, ' +
        'its tag, who it is assigned to (OC or the AI assistant) and how long it has been in its column. ' +
        'Start here to find work, e.g. tickets in To Do assigned to nobody but OC.',
      annotations: { readOnlyHint: true },
    },
    () => run(async () => boardText(await api.board(await boardId()), now())),
  )

  server.registerTool(
    'get_ticket',
    {
      title: 'Read a ticket',
      description:
        "Shows one ticket in full: status, tag, assignee, description, every comment and the audit log. " +
        'Read the comments before working on a ticket: OC often leaves feedback there.',
      inputSchema: { id: ticketId },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => run(async () => ticketText(await api.ticket(id), now())),
  )

  server.registerTool(
    'create_ticket',
    {
      title: 'Create a ticket',
      description:
        'Creates a ticket in To Do, marked as created by AI. Needs a title and a short tag (e.g. "web", "api", "bug").',
      inputSchema: {
        title: z.string().trim().min(1).max(255).describe('A short title'),
        tag: z.string().trim().min(1).max(50).describe('A short tag, ideally one the board already uses'),
        description: z.string().max(20000).optional().describe('What needs doing, and why'),
      },
    },
    ({ title, tag, description }) =>
      run(async () => {
        const ticket = await api.createTicket(await boardId(), { title, tag, description })
        return `Created ${ticketCode(ticket.id)} (id ${ticket.id}) "${ticket.title}" in To Do.`
      }),
  )

  server.registerTool(
    'update_ticket',
    {
      title: 'Edit a ticket',
      description:
        "Changes a ticket's title, description and/or tag. Only the fields given change; each change is logged as done by AI.",
      inputSchema: {
        id: ticketId,
        title: z.string().trim().min(1).max(255).optional(),
        description: z.string().max(20000).optional().describe('The full new description; an empty string clears it'),
        tag: z.string().trim().min(1).max(50).optional(),
      },
      annotations: { idempotentHint: true },
    },
    ({ id, title, description, tag }) =>
      run(async () => {
        const changes = {
          ...(title !== undefined && { title }),
          ...(description !== undefined && { description: description.trim() || null }),
          ...(tag !== undefined && { tag }),
        }
        if (!Object.keys(changes).length) return 'Nothing to change: give a title, description or tag.'
        const ticket = await api.updateTicket(id, changes)
        return `Updated ${ticketCode(ticket.id)} (${Object.keys(changes).join(', ')}).`
      }),
  )

  server.registerTool(
    'move_ticket',
    {
      title: 'Move a ticket',
      description:
        'Moves a ticket to To Do, In Progress or Done. Move it to In Progress when you start and to Done when you finish. ' +
        'In Progress has a limit of 3 tickets.',
      inputSchema: {
        id: ticketId,
        status: z.enum(['todo', 'progress', 'done']).describe('todo = To Do, progress = In Progress, done = Done'),
      },
      annotations: { idempotentHint: true },
    },
    ({ id, status }) =>
      run(async () => {
        const ticket = await api.moveTicket(id, status)
        return `${ticketCode(ticket.id)} is now in ${STATUS_LABEL[ticket.status]}.`
      }),
  )

  server.registerTool(
    'comment_on_ticket',
    {
      title: 'Comment on a ticket',
      description:
        'Adds a comment to a ticket as the AI assistant: a plan when you start, a question when you need OC, ' +
        'a summary of what you did when you finish.',
      inputSchema: {
        id: ticketId,
        body: z.string().trim().min(1).max(10000).describe('The comment; line breaks are kept'),
      },
    },
    ({ id, body }) =>
      run(async () => {
        await api.comment(id, body)
        return `Commented on ${ticketCode(id)}.`
      }),
  )

  server.registerTool(
    'assign_ticket',
    {
      title: 'Assign a ticket',
      description: 'Assigns a ticket to the AI assistant ("AI", i.e. you, to take it on) or to OC ("OC", to hand it back).',
      inputSchema: {
        id: ticketId,
        to: z.enum(['AI', 'OC']).describe('"AI" to take the ticket, "OC" to hand it back'),
      },
      annotations: { idempotentHint: true },
    },
    ({ id, to }) =>
      run(async () => {
        await api.updateTicket(id, { assignee: to })
        return `${ticketCode(id)} is now assigned to ${to === 'AI' ? 'the AI assistant' : 'OC'}.`
      }),
  )

  return server
}

/** Runs a tool, turning API errors into a readable tool error instead of a crash. */
async function run(action: () => Promise<string>) {
  try {
    return { content: [{ type: 'text' as const, text: await action() }] }
  } catch (error) {
    const message =
      error instanceof ApiError && error.status === 404
        ? `Not found: ${error.message}`
        : error instanceof Error
          ? error.message
          : String(error)
    return { content: [{ type: 'text' as const, text: message }], isError: true }
  }
}
