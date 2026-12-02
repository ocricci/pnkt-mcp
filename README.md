# pnkt-mcp

An [MCP](https://modelcontextprotocol.io) server that lets AI agents (Claude Code, the
Claude desktop app, your own bots) work on a [pnkt](https://github.com/ocricci/pnkt-web)
board as its **AI assistant**: find work, read tickets, create and move them, comment and
take them on. It talks to [pnkt-api](https://github.com/ocricci/pnkt-api) over HTTP.

Everything an agent does is recorded as done by **AI** in the ticket's audit log (created by
AI, moved by AI, comments by AI). Deleting is not offered.

## Tools

| Tool | What it does |
|---|---|
| `get_board` | The board's To Do / In Progress / Done columns with every ticket, its tag, assignee and time in column |
| `get_ticket` | One ticket in full: description, comments and audit log |
| `create_ticket` | Create a ticket in To Do (title, tag, optional description) |
| `update_ticket` | Change a ticket's title, description and/or tag |
| `move_ticket` | Move a ticket to `todo`, `progress` or `done` |
| `comment_on_ticket` | Comment as the AI assistant |
| `assign_ticket` | Assign a ticket to `AI` (take it) or `OC` (hand it back) |

## Set up

```sh
npm install
npm run build
```

pnkt-api must be running (by default on `http://127.0.0.1:8000`).

### Claude Code

The pnkt workspace has a `.mcp.json` that starts this server; Claude Code asks you to approve
it the first time. To add it by hand instead:

```sh
claude mcp add pnkt --env PNKT_API_URL=http://127.0.0.1:8000/api -- node /path/to/pnkt-mcp/dist/index.js
```

### Any other MCP client

Run `node dist/index.js` over stdio, with these optional settings:

| Variable | Default | Meaning |
|---|---|---|
| `PNKT_API_URL` | `http://127.0.0.1:8000/api` | Where pnkt-api answers |
| `PNKT_BOARD_ID` | the first board | Which board to work on |

## Tests

```sh
npm test
```

## Later

Remote access for bots (MCP over HTTP) needs login and authentication in pnkt first; until
then, anyone who can reach the server could change the board.
