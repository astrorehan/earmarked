import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { createEarmarkedMcpServer } from '@/lib/mcp/server'
import '@/lib/server-cache'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, MCP-Session-Id, MCP-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'MCP-Session-Id, MCP-Protocol-Version',
  'Access-Control-Max-Age': '86400',
}

function withCors(response: Response): Response {
  const headers = new Headers(response.headers)
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value)
  }
  headers.set('Cache-Control', 'no-store')
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

function methodNotAllowed(request?: Request): Response {
  const accept = request?.headers.get('accept') ?? ''
  if (accept.includes('text/html')) {
    return withCors(
      new Response(
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Earmarked MCP endpoint</title></head><body>' +
          '<h1>Earmarked MCP endpoint</h1>' +
          '<p>This URL is a stateless Model Context Protocol (MCP) endpoint for AI assistants. It accepts POST requests, reads Gno.land mainnet and Onyx testnet state, and prepares unsigned calls (it never signs or broadcasts).</p>' +
          '<p>To connect Claude, ChatGPT, Gemini, Cursor, VS Code, or Claude Code, see <a href="https://earmarked.space/ai">https://earmarked.space/ai</a>.</p>' +
          '</body></html>',
        {
          status: 405,
          headers: {
            Allow: 'POST, OPTIONS',
            'Content-Type': 'text/html; charset=utf-8',
          },
        },
      ),
    )
  }
  return withCors(
    new Response(
      JSON.stringify({
        jsonrpc: '2.0',
        error: {
          code: -32000,
          message:
            'Method not allowed. This stateless MCP endpoint reads chain state and prepares unsigned calls (it never signs or broadcasts) and accepts POST requests. Setup guide: https://earmarked.space/ai',
        },
        id: null,
      }),
      {
        status: 405,
        headers: {
          Allow: 'POST, OPTIONS',
          'Content-Type': 'application/json',
        },
      },
    ),
  )
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET(request?: Request): Promise<Response> {
  return methodNotAllowed(request)
}

export async function DELETE(): Promise<Response> {
  return methodNotAllowed()
}

export async function POST(request: Request): Promise<Response> {
  const server = createEarmarkedMcpServer({ mode: 'http', requestUrl: request.url })
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  })

  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request)
    return withCors(response)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error'
    return withCors(
      new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          error: { code: -32603, message },
          id: null,
        }),
        { status: 500, headers: { 'Content-Type': 'application/json' } },
      ),
    )
  } finally {
    await transport.close().catch(() => undefined)
    await server.close().catch(() => undefined)
  }
}
