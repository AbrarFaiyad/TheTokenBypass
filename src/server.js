import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { run } from "./tool.js";
import { status } from "./driver.js";

export async function serve() {
  const server = new McpServer({ name: "piggyback", version: "0.1.0" });

  server.tool(
    "ask_chatgpt",
    "Send a prompt to the user's signed-in ChatGPT web session and return its answer. Use for heavy reading, drafting, brainstorming, second opinions or long reasoning you want off the Claude token budget. It cannot touch the local machine; include any needed context in `prompt` or `files`. Slow (seconds to minutes).",
    {
      prompt: z.string().min(1).describe("Self-contained prompt. ChatGPT has no access to this session."),
      files: z.array(z.string()).optional().describe("Local file paths whose contents are appended to the prompt."),
      conversation: z.string().optional().describe('"new" (default) or a chatgpt.com/c/... URL from an earlier answer to continue it.'),
      max_chars: z.number().int().positive().optional().describe("Max answer chars returned inline (default 8000). Full text is always saved to a file."),
      timeout_s: z.number().int().positive().optional().describe("Give up after this many seconds (default 900)."),
    },
    async (args) => {
      try {
        return { content: [{ type: "text", text: await run(args) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: String(e.message || e) }] };
      }
    }
  );

  server.tool("chatgpt_status", "Check that the piggyback browser is reachable and signed in to ChatGPT.", {}, async () => {
    try {
      return { content: [{ type: "text", text: JSON.stringify(await status()) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: String(e.message || e) }] };
    }
  });

  await server.connect(new StdioServerTransport());
}
