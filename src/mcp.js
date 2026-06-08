// Minimal zero-dependency MCP server over stdio.
// MCP stdio transport = newline-delimited JSON-RPC 2.0 messages on stdin/stdout.
// We implement just what a tools-only server needs: initialize, tools/list, tools/call,
// ping, and the initialized notification. stdout carries ONLY protocol JSON — all logging
// goes to stderr so we never corrupt the stream.
import { createInterface } from 'node:readline';

export function runMcpServer({ name, version, tools }) {
  const byName = new Map(tools.map((t) => [t.name, t]));

  const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
  const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
  const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

  async function handle(msg) {
    const { id, method, params } = msg;
    switch (method) {
      case 'initialize':
        // Echo the client's protocol version for maximum compatibility.
        return ok(id, {
          protocolVersion: params?.protocolVersion || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name, version },
        });
      case 'notifications/initialized':
      case 'initialized':
        return; // notification — no response
      case 'ping':
        return ok(id, {});
      case 'tools/list':
        return ok(id, {
          tools: tools.map((t) => ({
            name: t.name,
            description: t.description,
            inputSchema: t.inputSchema,
          })),
        });
      case 'tools/call': {
        const tool = byName.get(params?.name);
        if (!tool) return fail(id, -32602, `Unknown tool: ${params?.name}`);
        try {
          const text = await tool.handler(params.arguments || {});
          return ok(id, { content: [{ type: 'text', text: String(text) }], isError: false });
        } catch (e) {
          return ok(id, {
            content: [{ type: 'text', text: `Error: ${e?.message || e}` }],
            isError: true,
          });
        }
      }
      default:
        if (id !== undefined) fail(id, -32601, `Method not found: ${method}`);
    }
  }

  const rl = createInterface({ input: process.stdin });
  rl.on('line', (line) => {
    line = line.trim();
    if (!line) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return; // ignore non-JSON lines
    }
    handle(msg).catch((e) => process.stderr.write(`proofhub-mcp handler error: ${e}\n`));
  });

  process.stderr.write(`proofhub-mcp: ${name} v${version} ready (${tools.length} tools)\n`);
}
