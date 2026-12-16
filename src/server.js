import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { run } from "./tool.js";
import { status } from "./driver.js";
import { createJobs } from "./jobs.js";

export async function serve() {
  const { submit, collect } = createJobs(run);
  const server = new McpServer({ name: "piggyback", version: "0.2.3" });

  server.tool(
    "ask_chatgpt",
    "Ask the user's signed-in ChatGPT web (no local access). Treat ChatGPT web as a subagent and give it one small task per call (at most about 2 files). Split larger work and run independent tasks with wait=false. Full answer saved to a file.",
    {
      prompt: z.string().min(1).describe("Self-contained prompt."),
      files: z.array(z.string()).optional().describe("Local files to append."),
      conversation: z.string().optional().describe("New chat or existing conversation URL."),
      max_chars: z.number().int().positive().optional().describe("Inline char limit (8000)."),
      timeout_s: z.number().int().positive().optional().describe("Answer timeout in seconds (900)."),
      apply_to: z.string().min(1).optional().describe("Git work-tree root for auto-apply."),
      project: z.string().optional().describe("Project URL for new chats."),
      wait: z.boolean().default(true).describe("False returns a job ID immediately."),
    },
    async (args) => {
      try {
        return { content: [{ type: "text", text: args.wait === false ? `job ${submit(args)}` : await run(args) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: String(e.message || e) }] };
      }
    }
  );

  server.tool("chatgpt_collect", "Collect background job results.", {
    jobs: z.array(z.string()).describe("Job IDs to collect."),
    timeout_s: z.number().int().nonnegative().max(2147483).optional().describe("Wait seconds (30; 0 polls)."),
  }, async ({ jobs, timeout_s = 30 }) => {
    return { content: [{ type: "text", text: JSON.stringify(await collect(jobs, timeout_s * 1000)) }] };
  });

  server.tool("chatgpt_status", "Check browser and ChatGPT sign-in.", {}, async () => {
    try {
      return { content: [{ type: "text", text: JSON.stringify(await status()) }] };
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: String(e.message || e) }] };
    }
  });

  await server.connect(new StdioServerTransport());
}
