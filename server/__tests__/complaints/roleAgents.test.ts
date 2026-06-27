import { describe, expect, it } from 'vitest';

import { getRoleAgentDefinition, ROLE_AGENT_DEFINITIONS } from '../../src/complaints/roleAgents.js';

describe('ROLE_AGENT_DEFINITIONS', () => {
  it('defines exactly 4 visible roles', () => {
    expect(ROLE_AGENT_DEFINITIONS).toHaveLength(4);
    expect(ROLE_AGENT_DEFINITIONS.map((r) => r.role)).toEqual([
      'classification',
      'search',
      'drafting',
      'review',
    ]);
  });

  it('has exactly one lead role (classification)', () => {
    const leads = ROLE_AGENT_DEFINITIONS.filter((r) => r.isLead);
    expect(leads).toHaveLength(1);
    expect(leads[0].role).toBe('classification');
  });

  it('maps the 9 README sub-agents across the 4 roles', () => {
    const allSubAgents = ROLE_AGENT_DEFINITIONS.flatMap((r) => r.subAgents.map((s) => s.name));
    expect(allSubAgents).toEqual([
      'classifier',
      'jurisdiction',
      'precedent_retriever',
      'legal_researcher',
      'draft_writer',
      'citizen_communication',
      'legal_verifier',
      'quality_reviewer',
      'risk_checker',
    ]);
  });

  it('gives every sub-agent a uniquely named forced result tool', () => {
    const toolNames = ROLE_AGENT_DEFINITIONS.flatMap((r) =>
      r.subAgents.map((s) => s.resultTool.function.name),
    );
    expect(new Set(toolNames).size).toBe(toolNames.length);
    for (const role of ROLE_AGENT_DEFINITIONS) {
      for (const sub of role.subAgents) {
        expect(sub.resultTool.type).toBe('function');
        expect(sub.resultTool.function.parameters.additionalProperties).toBe(false);
      }
    }
  });

  it('only legal_verifier and quality_reviewer expose a sendTo property (loopback per source spec)', () => {
    for (const role of ROLE_AGENT_DEFINITIONS) {
      for (const sub of role.subAgents) {
        const hasSendTo = 'sendTo' in (sub.resultTool.function.parameters.properties as object);
        const expected = sub.name === 'legal_verifier' || sub.name === 'quality_reviewer';
        expect(hasSendTo).toBe(expected);
      }
    }
  });

  it('getRoleAgentDefinition looks up by role name', () => {
    expect(getRoleAgentDefinition('drafting')?.displayName).toBe('작성');
    expect(getRoleAgentDefinition('nonexistent')).toBeUndefined();
  });
});
