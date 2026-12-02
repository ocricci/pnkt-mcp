/** A small client for pnkt-api. Every write is made as the AI assistant. */

export type Status = 'todo' | 'progress' | 'done'
export type Person = 'OC' | 'AI'

export interface Board {
  id: number
  title: string
  description: string | null
}

export interface Ticket {
  id: number
  title: string
  description: string | null
  tag: string
  status: Status
  ai: boolean
  assignee: Person
  status_changed_at: string
  created_at: string
}

export interface Column {
  status: Status
  label: string
  count: number
  wip_limit: number | null
  over_limit: boolean
  tickets: Ticket[]
}

export interface BoardView extends Board {
  columns: Column[]
}

export interface Comment {
  id: number
  body: string
  author: Person
  created_at: string
}

export interface TicketEvent {
  id: number
  actor: Person
  action: string
  change: string | null
  created_at: string
}

export interface TicketDetails extends Ticket {
  comments: Comment[]
  events: TicketEvent[]
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

type Fetch = typeof fetch

export class PnktApi {
  constructor(
    private baseUrl: string,
    private fetchImpl: Fetch = fetch,
  ) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  boards = () => this.request<Board[]>('GET', '/boards')
  board = (id: number) => this.request<BoardView>('GET', `/boards/${id}`)
  ticket = (id: number) => this.request<TicketDetails>('GET', `/tickets/${id}`)

  createTicket = (boardId: number, input: { title: string; tag: string; description?: string }) =>
    this.request<Ticket>('POST', `/boards/${boardId}/tickets`, { ...input, ai: true })

  updateTicket = (id: number, changes: { title?: string; description?: string | null; tag?: string; assignee?: Person }) =>
    this.request<Ticket>('PATCH', `/tickets/${id}`, { ...changes, actor: 'AI' })

  moveTicket = (id: number, status: Status) =>
    this.request<Ticket>('PUT', `/tickets/${id}/status`, { status, actor: 'AI' })

  comment = (id: number, body: string) =>
    this.request<Comment>('POST', `/tickets/${id}/comments`, { body, author: 'AI' })

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    let response: Response
    try {
      response = await this.fetchImpl(this.baseUrl + path, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new ApiError(0, `Can't reach pnkt-api at ${this.baseUrl}. Is it running?`)
    }

    const data = (await response.json().catch(() => null)) as { message?: string } | null
    if (!response.ok) throw new ApiError(response.status, data?.message ?? response.statusText)
    return data as T
  }
}
