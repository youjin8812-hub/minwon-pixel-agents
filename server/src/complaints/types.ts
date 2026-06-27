/**
 * Domain types for the complaint-draft-response multi-agent system.
 * Fully isolated from the Claude/api-agent provider types — this module
 * never touches core/src/provider.ts's AgentEvent union.
 */

import type { OpenRouterTool } from '../providers/hook/api-agent/openrouterClient.js';

export type RoleName = 'classification' | 'search' | 'drafting' | 'review';

export interface ColumnMapping {
  applicationNumber?: string;
  title?: string;
  /** Required — the column holding the complaint body text. */
  body: string;
  department?: string;
  receivedAt?: string;
}

export interface ComplaintRow {
  rowId: string;
  /** Never sent to an LLM. Use maskApplicationNumber() for any LLM-facing reference. */
  applicationNumber?: string;
  title: string;
  rawBody: string;
  /** PII-masked body — the only body field orchestrator/role agents may read. */
  maskedBody: string;
  department?: string;
  receivedAt?: string;
  status: 'pending' | 'processing' | 'done' | 'error';
  error?: string;
}

export interface ParsedComplaintFile {
  rows: ComplaintRow[];
  detectedColumns: string[];
  mapping: ColumnMapping;
  sheetNames: string[];
}

export interface SubAgentDefinition {
  name: string;
  systemPrompt: string;
  /** Forces structured output via tool_choice — no free-text response parsing. */
  resultTool: OpenRouterTool;
}

export interface RoleAgentDefinition {
  role: RoleName;
  displayName: string;
  /** The lead role's character is the parent; non-lead roles spawn as its
   *  sub-agent characters (reusing officeState.ts's addSubagent()). */
  isLead: boolean;
  subAgents: SubAgentDefinition[];
}

export interface AgentLogEntry {
  role: RoleName;
  subAgent: string;
  summary: string;
  findings?: string;
  sendTo?: { target: RoleName; reason: string };
  confidence?: number;
  timestamp: number;
}

export interface Blackboard {
  complaintId: string;
  round: number;
  classification?: Record<string, unknown>;
  jurisdiction?: Record<string, unknown>;
  precedents?: Record<string, unknown>;
  legalBasis?: Record<string, unknown>;
  risk?: Record<string, unknown>;
  communicationStyle?: Record<string, unknown>;
  draft?: string;
  legalVerification?: Record<string, unknown>;
  qualityReview?: Record<string, unknown>;
  agentLog: AgentLogEntry[];
}

export interface ComplaintRunResult {
  rowId: string;
  status: 'done' | 'error';
  draftAnswer: string;
  reviewNotes: string;
  classification: string;
  jurisdiction: string;
  legalReview: string;
  qualityReview: string;
  roundCount: number;
  processingMs: number;
  error?: string;
}
