import type { BoardView, Person, Status, Ticket, TicketDetails, TicketEvent } from './api.js'

// Plain text that reads well to a model, using the same words as the web app...

export const STATUS_LABEL: Record<Status, string> = {
  todo: 'To Do',
  progress: 'In Progress',
  done: 'Done',
}

const PEOPLE: Record<Person, string> = { OC: 'OC', AI: 'AI assistant' }

const ACTION_TEXT: Record<string, string> = {
  created: 'created this ticket',
  renamed: 'renamed it to',
  tagged: 'set the tag',
  assigned: 'changed the assignee',
  description_edited: 'edited the description',
  moved: 'moved this ticket',
  commented: 'left a comment',
}

export const ticketCode = (id: number) => `TCK-${String(id).padStart(3, '0')}`

export function age(since: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(since)) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`
  return `${Math.floor(minutes / (24 * 60))}d`
}

const when = (iso: string) => iso.replace('T', ' ').slice(0, 16) + ' UTC'

export function ticketLine(ticket: Ticket, now?: number): string {
  const created = ticket.ai ? ', created by AI' : ''
  return (
    `- ${ticketCode(ticket.id)} [${ticket.tag}] ${ticket.title}` +
    ` — assigned to ${PEOPLE[ticket.assignee]}, ${age(ticket.status_changed_at, now)} in column${created}`
  )
}

export function boardText(board: BoardView, now?: number): string {
  const lines = [`Board: ${board.title} (id ${board.id})`]
  if (board.description) lines.push(board.description)

  for (const column of board.columns) {
    const limit = column.wip_limit
      ? ` — limit ${column.wip_limit}${column.over_limit ? ', OVER THE LIMIT' : ''}`
      : ''
    lines.push('', `${column.label} (${column.count}${limit})`)
    if (!column.tickets.length) lines.push('  (empty)')
    for (const ticket of column.tickets) lines.push(ticketLine(ticket, now))
  }
  return lines.join('\n')
}

export function eventText(event: TicketEvent): string {
  const change = event.change ? `: ${event.change}` : ''
  return `- ${when(event.created_at)} — ${PEOPLE[event.actor]} ${ACTION_TEXT[event.action] ?? event.action}${change}`
}

export function ticketText(ticket: TicketDetails, now?: number): string {
  const lines = [
    `${ticketCode(ticket.id)} (id ${ticket.id}): ${ticket.title}`,
    `Status: ${STATUS_LABEL[ticket.status]} for ${age(ticket.status_changed_at, now)}`,
    `Tag: ${ticket.tag}`,
    `Assigned to: ${PEOPLE[ticket.assignee]}`,
    `Created: ${when(ticket.created_at)}${ticket.ai ? ' by AI' : ''}`,
    '',
    'Description:',
    ticket.description?.trim() || '(none)',
    '',
    `Comments (${ticket.comments.length}, oldest first):`,
  ]
  if (!ticket.comments.length) lines.push('(none)')
  for (const comment of ticket.comments) {
    lines.push(`- ${when(comment.created_at)} — ${PEOPLE[comment.author]}:`, indent(comment.body))
  }

  lines.push('', `Audit log (${ticket.events.length}, newest first):`)
  for (const event of ticket.events) lines.push(eventText(event))
  return lines.join('\n')
}

const indent = (text: string) =>
  text
    .split('\n')
    .map((line) => `    ${line}`)
    .join('\n')
