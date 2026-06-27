import * as crypto from 'crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

import type { AgentStateStore } from '../agentStateStore.js';
import { DEFAULT_BATCH_CONCURRENCY, runBatch } from './batchDriver.js';
import { BlackboardStore } from './blackboard.js';
import { COMPLAINT_MAX_ROWS, COMPLAINT_UPLOAD_MAX_BYTES } from './constants.js';
import { parseComplaintFile } from './fileParser.js';
import { KnowledgeIndex } from './knowledgeSearch.js';
import { buildDraftAnswerCsv, buildResultWorkbook, workbookToXlsxBuffer } from './resultWriter.js';
import { createRun, getRun, updateRun } from './runRegistry.js';
import type { ColumnMapping } from './types.js';

export interface ComplaintRoutesOptions {
  store: AgentStateStore;
  /** Required only when embedded (VS Code) — standalone HTTP is unauthenticated,
   *  same trust model as the /ws route (bound to 127.0.0.1 only). */
  embedded: boolean;
  token: string;
  /** Falls back to process.env.OPENROUTER_API_KEY when the request omits one. */
  defaultApiKey?: string;
}

function bearerAuthIfEmbedded(options: ComplaintRoutesOptions) {
  if (!options.embedded) return undefined;
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const auth = request.headers.authorization ?? '';
    const expected = `Bearer ${options.token}`;
    const authBuf = Buffer.from(auth);
    const expectedBuf = Buffer.from(expected);
    if (authBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(authBuf, expectedBuf)) {
      reply.code(401).send({ error: 'unauthorized' });
    }
  };
}

async function processRunAsync(
  runId: string,
  apiKey: string,
  concurrency: number | undefined,
  store: AgentStateStore,
): Promise<void> {
  const run = getRun(runId);
  if (!run) return;
  try {
    const blackboard = new BlackboardStore(runId);
    const knowledgeIndex = new KnowledgeIndex(apiKey);
    await knowledgeIndex.loadKnowledge();

    const results = await runBatch(
      run.rows,
      { apiKey, knowledgeIndex, blackboard },
      {
        concurrency,
        onProgress: (completed, total) => {
          store.broadcast({ type: 'complaintBatchProgress', runId, completed, total });
        },
      },
    );

    blackboard.persist();
    updateRun(runId, { status: 'done', results, blackboards: blackboard.all() });
    store.broadcast({
      type: 'complaintRunComplete',
      runId,
      downloadUrl: `/api/complaints/${runId}/result.xlsx`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    updateRun(runId, { status: 'error', error: message });
    store.broadcast({ type: 'complaintRunError', runId, rowId: '', message });
  }
}

export function registerComplaintRoutes(
  app: FastifyInstance,
  options: ComplaintRoutesOptions,
): void {
  const auth = bearerAuthIfEmbedded(options);

  app.post('/api/complaints/upload', { preHandler: auth }, async (request, reply) => {
    const file = await request.file({ limits: { fileSize: COMPLAINT_UPLOAD_MAX_BYTES } });
    if (!file) {
      reply.code(400).send({ error: '업로드된 파일이 없습니다' });
      return;
    }

    const buffer = await file.toBuffer();
    try {
      const parsed = parseComplaintFile(buffer, file.filename);
      if (parsed.rows.length > COMPLAINT_MAX_ROWS) {
        reply
          .code(400)
          .send({
            error: `한 번에 처리 가능한 민원 수(${COMPLAINT_MAX_ROWS}행)를 초과했습니다 (${parsed.rows.length}행)`,
          });
        return;
      }

      const run = createRun(parsed, file.filename);
      reply.send({
        runId: run.runId,
        detectedColumns: run.detectedColumns,
        mapping: run.mapping,
        sheetNames: run.sheetNames,
        rowCount: run.rows.length,
        errorRowCount: run.rows.filter((r) => r.status === 'error').length,
      });
    } catch (err) {
      reply.code(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post<{
    Params: { runId: string };
    Body: { mapping?: ColumnMapping; concurrency?: number; apiKey?: string };
  }>('/api/complaints/:runId/start', { preHandler: auth }, async (request, reply) => {
    const run = getRun(request.params.runId);
    if (!run) {
      reply.code(404).send({ error: '해당 runId를 찾을 수 없습니다' });
      return;
    }
    if (run.status !== 'awaiting-confirmation') {
      reply.code(409).send({ error: `이미 ${run.status} 상태입니다` });
      return;
    }

    const apiKey = request.body?.apiKey || options.defaultApiKey || process.env.OPENROUTER_API_KEY;
    if (!apiKey) {
      reply.code(400).send({ error: 'OPENROUTER_API_KEY가 설정되지 않았습니다' });
      return;
    }

    updateRun(run.runId, { status: 'processing' });
    reply.send({ ok: true, runId: run.runId });

    void processRunAsync(
      run.runId,
      apiKey,
      request.body?.concurrency ?? DEFAULT_BATCH_CONCURRENCY,
      options.store,
    );
  });

  app.get<{ Params: { runId: string } }>(
    '/api/complaints/:runId/result.xlsx',
    async (request, reply) => {
      const run = getRun(request.params.runId);
      if (!run || run.status !== 'done' || !run.results || !run.blackboards) {
        reply.code(404).send({ error: '결과가 아직 준비되지 않았습니다' });
        return;
      }
      const buffer = workbookToXlsxBuffer(
        buildResultWorkbook(run.rows, run.results, run.blackboards),
      );
      reply
        .header('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('Content-Disposition', `attachment; filename="result-${run.runId}.xlsx"`)
        .send(buffer);
    },
  );

  app.get<{ Params: { runId: string } }>(
    '/api/complaints/:runId/result.csv',
    async (request, reply) => {
      const run = getRun(request.params.runId);
      if (!run || run.status !== 'done' || !run.results) {
        reply.code(404).send({ error: '결과가 아직 준비되지 않았습니다' });
        return;
      }
      const csv = buildDraftAnswerCsv(run.rows, run.results);
      reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="result-${run.runId}.csv"`)
        .send(csv);
    },
  );

  app.get<{ Params: { runId: string } }>(
    '/api/complaints/:runId/status',
    async (request, reply) => {
      const run = getRun(request.params.runId);
      if (!run) {
        reply.code(404).send({ error: '해당 runId를 찾을 수 없습니다' });
        return;
      }
      reply.send({ runId: run.runId, status: run.status, error: run.error });
    },
  );
}
