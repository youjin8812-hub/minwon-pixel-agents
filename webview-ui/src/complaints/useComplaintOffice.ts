// Single state-management hook for the whole complaint-drafting feature.
// Self-contained: no transport, no persistence (API key/uploaded data/results
// live only in this reducer's memory and vanish on reload).

import { useCallback, useEffect, useReducer, useRef } from 'react';

import { BrowserAgentEngine, generateId } from './agentEngine.js';
import { ComplaintCharacterBinding } from './characterBinding.js';
import { KOREAN_ERRORS, MAX_CONCURRENCY_DEFAULT, MAX_CONCURRENCY_LIMIT } from './constants.js';
import * as fileParsing from './fileParsing.js';
import { OpenRouterBrowserClient } from './openRouterClient.js';
import {
  createDefaultAgents,
  getWorkflowRoleIds,
  parallelPreset,
  sequentialPreset,
} from './presets.js';
import { getDefaultPrompt } from './prompts.js';
import type {
  AgentRuntimeState,
  BrowserAgentDefinition,
  ComplaintInput,
  ComplaintOfficeState,
  ConnectionStatus,
  DrafterOutput,
  OpenRouterModel,
  ReviewerOutput,
  RunMode,
  WorkflowEvent,
  WorkflowRunStatus,
  WorkflowValidationResult,
} from './types.js';
import { BrowserWorkflowEngine, WorkflowEventBus } from './workflowEngine.js';

function createInitialState(): ComplaintOfficeState {
  return {
    runMode: 'openrouter',
    apiKey: '',
    connectionStatus: 'disconnected',
    connectionMessage: undefined,
    globalDefaultModel: 'nvidia/nemotron-3-super-120b-a12b',
    models: [],
    rawRows: [],
    headers: [],
    idColumn: '',
    titleColumn: '',
    contentColumn: '',
    fileMeta: null,
    complaints: [],
    selectedComplaintIndex: null,
    agents: createDefaultAgents(),
    selectedWorkflowId: sequentialPreset.id,
    maxConcurrency: MAX_CONCURRENCY_DEFAULT,
    activeWorkflowRunId: null,
    workflowStatus: 'idle',
    agentRuntime: {},
    timeline: [],
    revisionCount: 0,
    finalDraft: '',
    reviewResult: null,
    errorMessage: null,
  };
}

type Action =
  | { type: 'SET_RUN_MODE'; mode: RunMode }
  | { type: 'SET_API_KEY'; apiKey: string }
  | {
      type: 'SET_CONNECTION';
      status: ConnectionStatus;
      message?: string;
      models?: OpenRouterModel[];
    }
  | { type: 'SET_GLOBAL_MODEL'; model: string }
  | {
      type: 'FILE_LOADED';
      rawRows: Record<string, unknown>[];
      headers: string[];
      fileMeta: string;
      idColumn: string;
      titleColumn: string;
      contentColumn: string;
    }
  | { type: 'SET_COLUMN'; field: 'idColumn' | 'titleColumn' | 'contentColumn'; value: string }
  | { type: 'APPLY_MAPPING'; complaints: ComplaintInput[] }
  | { type: 'SELECT_COMPLAINT'; index: number | null }
  | { type: 'UPDATE_AGENT'; agentId: string; patch: Partial<BrowserAgentDefinition> }
  | { type: 'SET_WORKFLOW'; workflowId: string }
  | { type: 'SET_MAX_CONCURRENCY'; value: number }
  | { type: 'WORKFLOW_RUN_RESET' }
  | { type: 'WORKFLOW_RUN_START'; runId: string }
  | { type: 'WORKFLOW_EVENT'; event: WorkflowEvent }
  | {
      type: 'WORKFLOW_RUN_END';
      status: WorkflowRunStatus;
      finalDraft?: string;
      reviewResult?: ReviewerOutput | null;
      error?: string;
    }
  | { type: 'SET_FINAL_DRAFT'; text: string }
  | { type: 'SET_ERROR'; message: string | null };

function applyWorkflowEvent(
  state: ComplaintOfficeState,
  event: WorkflowEvent,
): ComplaintOfficeState {
  const timeline = [...state.timeline, { event, at: Date.now() }].slice(-200);
  let agentRuntime = state.agentRuntime;
  let revisionCount = state.revisionCount;

  const patchAgent = (agentId: string, patch: Partial<AgentRuntimeState>): void => {
    agentRuntime = {
      ...agentRuntime,
      [agentId]: { ...(agentRuntime[agentId] ?? { status: 'idle' }), ...patch },
    };
  };

  switch (event.type) {
    case 'agent-queued':
      patchAgent(event.agentId, { status: 'queued' });
      break;
    case 'agent-walking':
      patchAgent(event.agentId, { status: 'walking' });
      break;
    case 'agent-started':
      patchAgent(event.agentId, { status: 'running' });
      break;
    case 'agent-completed':
      patchAgent(event.agentId, {
        status: 'completed',
        lastInput: event.result.input,
        lastOutput: event.result.output,
        lastDurationMs: event.result.durationMs,
        lastModel: event.result.model,
        lastError: undefined,
      });
      break;
    case 'agent-failed':
      patchAgent(event.agentId, { status: 'failed', lastError: event.error });
      break;
    case 'revision-requested':
      revisionCount += 1;
      break;
    default:
      break;
  }

  return { ...state, timeline, agentRuntime, revisionCount };
}

function reducer(state: ComplaintOfficeState, action: Action): ComplaintOfficeState {
  switch (action.type) {
    case 'SET_RUN_MODE':
      return {
        ...state,
        runMode: action.mode,
        connectionStatus: 'disconnected',
        connectionMessage: undefined,
      };
    case 'SET_API_KEY':
      return { ...state, apiKey: action.apiKey };
    case 'SET_CONNECTION':
      return {
        ...state,
        connectionStatus: action.status,
        connectionMessage: action.message,
        models: action.models ?? state.models,
      };
    case 'SET_GLOBAL_MODEL':
      return {
        ...state,
        globalDefaultModel: action.model,
        agents: state.agents.map((agent) =>
          agent.isLocal ? agent : { ...agent, model: action.model },
        ),
      };
    case 'FILE_LOADED':
      return {
        ...state,
        rawRows: action.rawRows,
        headers: action.headers,
        fileMeta: action.fileMeta,
        idColumn: action.idColumn,
        titleColumn: action.titleColumn,
        contentColumn: action.contentColumn,
        complaints: [],
        selectedComplaintIndex: null,
      };
    case 'SET_COLUMN':
      switch (action.field) {
        case 'idColumn':
          return { ...state, idColumn: action.value };
        case 'titleColumn':
          return { ...state, titleColumn: action.value };
        case 'contentColumn':
          return { ...state, contentColumn: action.value };
        default:
          return state;
      }
    case 'APPLY_MAPPING':
      return { ...state, complaints: action.complaints, selectedComplaintIndex: null };
    case 'SELECT_COMPLAINT':
      return { ...state, selectedComplaintIndex: action.index };
    case 'UPDATE_AGENT':
      return {
        ...state,
        agents: state.agents.map((a) => (a.id === action.agentId ? { ...a, ...action.patch } : a)),
      };
    case 'SET_WORKFLOW':
      return { ...state, selectedWorkflowId: action.workflowId };
    case 'SET_MAX_CONCURRENCY':
      return { ...state, maxConcurrency: action.value };
    case 'WORKFLOW_RUN_RESET':
      return {
        ...state,
        activeWorkflowRunId: null,
        workflowStatus: 'idle',
        agentRuntime: {},
        timeline: [],
        revisionCount: 0,
        finalDraft: '',
        reviewResult: null,
        errorMessage: null,
      };
    case 'WORKFLOW_RUN_START':
      return {
        ...state,
        activeWorkflowRunId: action.runId,
        workflowStatus: 'running',
        agentRuntime: {},
        timeline: [],
        revisionCount: 0,
        errorMessage: null,
      };
    case 'WORKFLOW_EVENT':
      return applyWorkflowEvent(state, action.event);
    case 'WORKFLOW_RUN_END':
      return {
        ...state,
        workflowStatus: action.status,
        finalDraft: action.finalDraft ?? state.finalDraft,
        reviewResult: action.reviewResult !== undefined ? action.reviewResult : state.reviewResult,
        errorMessage: action.error ?? null,
      };
    case 'SET_FINAL_DRAFT':
      return { ...state, finalDraft: action.text };
    case 'SET_ERROR':
      return { ...state, errorMessage: action.message };
    default:
      return state;
  }
}

export function useComplaintOffice(assetsReady: boolean) {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [, bumpLabelsTick] = useReducer((n: number) => n + 1, 0);

  const engineRef = useRef<BrowserAgentEngine | null>(null);
  const clientRef = useRef<OpenRouterBrowserClient | null>(null);
  const busRef = useRef<WorkflowEventBus | null>(null);
  const workflowEngineRef = useRef<BrowserWorkflowEngine | null>(null);
  const bindingRef = useRef<ComplaintCharacterBinding | null>(null);
  const hasRefreshedLayoutAfterAssetsReadyRef = useRef(false);

  if (!engineRef.current) {
    engineRef.current = new BrowserAgentEngine(() => ({
      runMode: stateRef.current.runMode,
      apiKey: stateRef.current.apiKey,
    }));
  }
  if (!clientRef.current) clientRef.current = new OpenRouterBrowserClient();
  if (!busRef.current) busRef.current = new WorkflowEventBus();
  if (!workflowEngineRef.current) {
    workflowEngineRef.current = new BrowserWorkflowEngine(engineRef.current, busRef.current);
  }
  if (!bindingRef.current) {
    bindingRef.current = new ComplaintCharacterBinding(() => bumpLabelsTick());
  }

  // The dedicated complaint-office layout is built from the shared furniture
  // catalog, which loads asynchronously over the wire; refresh once it's
  // ready so desks/chairs/walls render even before any workflow has run.
  useEffect(() => {
    if (!assetsReady || hasRefreshedLayoutAfterAssetsReadyRef.current) return;
    hasRefreshedLayoutAfterAssetsReadyRef.current = true;
    bindingRef.current?.refreshLayout();
  }, [assetsReady]);

  useEffect(() => {
    const engine = engineRef.current!;
    for (const agent of state.agents) {
      if (engine.getAgent(agent.id)) engine.updateAgent(agent.id, agent);
      else engine.registerAgent(agent);
    }
  }, [state.agents]);

  useEffect(() => {
    return busRef.current!.subscribe((event) => dispatch({ type: 'WORKFLOW_EVENT', event }));
  }, []);

  useEffect(() => {
    return () => bindingRef.current?.detach();
  }, []);

  const setRunMode = useCallback((mode: RunMode) => dispatch({ type: 'SET_RUN_MODE', mode }), []);
  const setApiKey = useCallback((apiKey: string) => dispatch({ type: 'SET_API_KEY', apiKey }), []);

  const testConnection = useCallback(async () => {
    dispatch({ type: 'SET_CONNECTION', status: 'testing' });
    const result = await clientRef.current!.testConnection(
      stateRef.current.apiKey,
      stateRef.current.globalDefaultModel,
    );
    dispatch({
      type: 'SET_CONNECTION',
      status: result.ok ? 'connected' : 'error',
      message: result.message,
      models: result.models,
    });
  }, []);

  const refreshModels = useCallback(async () => {
    try {
      const models = await clientRef.current!.getModels(stateRef.current.apiKey || undefined);
      dispatch({ type: 'SET_CONNECTION', status: stateRef.current.connectionStatus, models });
    } catch (error) {
      dispatch({
        type: 'SET_ERROR',
        message: error instanceof Error ? error.message : KOREAN_ERRORS.connectionFailed,
      });
    }
  }, []);

  const setGlobalModel = useCallback(
    (model: string) => dispatch({ type: 'SET_GLOBAL_MODEL', model }),
    [],
  );

  const loadFile = useCallback(async (file: File) => {
    try {
      const parsed = await fileParsing.parseUploadedFile(file);
      const mapping = fileParsing.guessColumnMapping(parsed.headers);
      dispatch({
        type: 'FILE_LOADED',
        rawRows: parsed.rawRows,
        headers: parsed.headers,
        fileMeta: parsed.fileMeta,
        ...mapping,
      });
    } catch (error) {
      dispatch({
        type: 'SET_ERROR',
        message: error instanceof Error ? error.message : KOREAN_ERRORS.unsupportedFile,
      });
    }
  }, []);

  const loadSample = useCallback(() => {
    const sample = fileParsing.loadSampleComplaints();
    dispatch({
      type: 'FILE_LOADED',
      rawRows: sample.rawRows,
      headers: sample.headers,
      fileMeta: sample.fileMeta,
      idColumn: '민원신청번호',
      titleColumn: '제목',
      contentColumn: '본문',
    });
    dispatch({ type: 'APPLY_MAPPING', complaints: sample.complaints });
  }, []);

  const setColumn = useCallback(
    (field: 'idColumn' | 'titleColumn' | 'contentColumn', value: string) =>
      dispatch({ type: 'SET_COLUMN', field, value }),
    [],
  );

  const applyMapping = useCallback(() => {
    const s = stateRef.current;
    if (!s.contentColumn) {
      dispatch({ type: 'SET_ERROR', message: KOREAN_ERRORS.missingContentColumn });
      return;
    }
    const complaints = fileParsing.buildComplaints(
      s.rawRows,
      s.idColumn,
      s.titleColumn,
      s.contentColumn,
    );
    if (!complaints.length) {
      dispatch({ type: 'SET_ERROR', message: KOREAN_ERRORS.noDataRows });
      return;
    }
    dispatch({ type: 'APPLY_MAPPING', complaints });
  }, []);

  const selectComplaint = useCallback(
    (index: number | null) => dispatch({ type: 'SELECT_COMPLAINT', index }),
    [],
  );

  const updateAgent = useCallback(
    (agentId: string, patch: Partial<BrowserAgentDefinition>) =>
      dispatch({ type: 'UPDATE_AGENT', agentId, patch }),
    [],
  );

  const resetAgentPrompt = useCallback(
    (agentId: string) =>
      dispatch({
        type: 'UPDATE_AGENT',
        agentId,
        patch: { systemPrompt: getDefaultPrompt(agentId) },
      }),
    [],
  );

  const setWorkflow = useCallback(
    (workflowId: string) => dispatch({ type: 'SET_WORKFLOW', workflowId }),
    [],
  );

  const setMaxConcurrency = useCallback(
    (value: number) =>
      dispatch({
        type: 'SET_MAX_CONCURRENCY',
        value: Math.max(1, Math.min(MAX_CONCURRENCY_LIMIT, value)),
      }),
    [],
  );

  const runWorkflow = useCallback(async () => {
    const s = stateRef.current;
    if (s.selectedComplaintIndex === null) {
      dispatch({ type: 'SET_ERROR', message: '먼저 민원을 선택하십시오.' });
      return;
    }
    if (!s.apiKey.trim()) {
      dispatch({ type: 'SET_ERROR', message: KOREAN_ERRORS.missingApiKey });
      return;
    }

    const complaint = s.complaints[s.selectedComplaintIndex];
    const workflow = s.selectedWorkflowId === parallelPreset.id ? parallelPreset : sequentialPreset;
    const roleIds = getWorkflowRoleIds(workflow);

    dispatch({ type: 'WORKFLOW_RUN_RESET' });
    dispatch({ type: 'WORKFLOW_RUN_START', runId: generateId('run') });
    bindingRef.current!.attach(busRef.current!, roleIds);

    const result = await workflowEngineRef.current!.runWorkflow(
      workflow,
      complaint,
      s.maxConcurrency,
    );

    const reviewerOutput = (result.outputs.reviewer ?? null) as ReviewerOutput | null;
    const drafterOutput = (result.outputs.drafter ?? null) as DrafterOutput | null;
    const finalDraft = reviewerOutput?.최종초안 ?? drafterOutput?.답변초안 ?? '';

    dispatch({
      type: 'WORKFLOW_RUN_END',
      status: result.status,
      finalDraft,
      reviewResult: reviewerOutput,
      error: result.error,
    });
  }, []);

  const stopWorkflow = useCallback(() => {
    workflowEngineRef.current!.cancelAllRuns();
    bindingRef.current!.detach();
    dispatch({ type: 'WORKFLOW_RUN_END', status: 'cancelled' });
  }, []);

  const setFinalDraft = useCallback(
    (text: string) => dispatch({ type: 'SET_FINAL_DRAFT', text }),
    [],
  );
  const clearError = useCallback(() => dispatch({ type: 'SET_ERROR', message: null }), []);

  const validateWorkflow = useCallback((workflowId: string): WorkflowValidationResult => {
    const workflow = workflowId === parallelPreset.id ? parallelPreset : sequentialPreset;
    return workflowEngineRef.current!.validateWorkflow(workflow);
  }, []);

  const resetRun = useCallback(() => {
    bindingRef.current!.detach();
    dispatch({ type: 'WORKFLOW_RUN_RESET' });
  }, []);

  return {
    state,
    actions: {
      setRunMode,
      setApiKey,
      testConnection,
      refreshModels,
      setGlobalModel,
      loadFile,
      loadSample,
      setColumn,
      applyMapping,
      selectComplaint,
      updateAgent,
      resetAgentPrompt,
      setWorkflow,
      setMaxConcurrency,
      runWorkflow,
      stopWorkflow,
      setFinalDraft,
      clearError,
      validateWorkflow,
      resetRun,
    },
    officeState: bindingRef.current.getOfficeState(),
    characterLabels: bindingRef.current.getLabels(),
    complaintCharacterIds: bindingRef.current.getCharacterIds(),
    officeAssetsReady: assetsReady,
  };
}

export type UseComplaintOffice = ReturnType<typeof useComplaintOffice>;
