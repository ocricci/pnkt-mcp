#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { PnktApi } from './api.js'
import { createServer } from './server.js'

// Settings come from the environment, set in the MCP client's config...
const apiUrl = process.env.PNKT_API_URL ?? 'http://127.0.0.1:8000/api'
const boardId = process.env.PNKT_BOARD_ID ? Number(process.env.PNKT_BOARD_ID) : undefined

const server = createServer(new PnktApi(apiUrl), { boardId })
await server.connect(new StdioServerTransport())
