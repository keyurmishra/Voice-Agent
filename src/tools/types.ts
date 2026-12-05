export interface ToolContext {
  callId?: string;
  callerPhone?: string;
}

export type ToolResult = { success: boolean; message: string } & Record<string, unknown>;

export type ToolHandler = (args: unknown, ctx: ToolContext) => Promise<ToolResult>;
