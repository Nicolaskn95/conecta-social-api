import * as assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import {
  collectEvidence,
  renderEvidence,
} from '../../src/modules/donation/explanations/explanation-evidence';
import type { Lot } from './generate';

type Suggestion = Parameters<typeof collectEvidence>[0];
type Result = {
  source: 'generated' | 'rules';
  model?: string;
  evidence_version: string;
  served_mode: 'hybrid' | 'rules';
  reason: string;
  checks: string[];
  fallback_reason?: string;
};

async function measureProvider(
  provider: 'postgres' | 'mongo',
  lot: Lot,
  limit: number
) {
  const base =
    process.env[
      provider === 'postgres' ? 'SYNTHETIC_POSTGRES_API' : 'SYNTHETIC_MONGO_API'
    ];
  const email = process.env.SYNTHETIC_EMAIL;
  const password = process.env.SYNTHETIC_PASSWORD;
  if (!base || !email || !password)
    throw new Error('Configure as APIs sintéticas locais e um operador.');
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(base).hostname)) {
    throw new Error('Use uma API local dedicada para avaliar as explicações.');
  }

  const request = (path: string, options?: RequestInit) =>
    fetch(base.replace(/\/+$/, '') + path, {
      signal: AbortSignal.timeout(15_000),
      ...options,
    });
  const authentication = await request('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(authentication.status, 200, provider + ': login');
  const {
    data: { access_token },
  } = await authentication.json();
  const headers = {
    Authorization: 'Bearer ' + access_token,
    'Content-Type': 'application/json',
  };
  const explain = (path: string, mode: string) =>
    request(path, {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode }),
    });
  const observations = [];
  for (const reference of lot.references) {
    if (observations.length >= limit) break;
    const path = '/donations/' + reference.donation_id + '/recommendations';
    const response = await request(path + '?mode=hybrid', { headers });
    assert.equal(response.status, 200);
    const { data: list } = await response.json();
    const suggestion = (list.suggestions as Suggestion[]).find((item) =>
      reference.relevant.includes(item.id_need)
    );
    if (!suggestion) continue;
    const explanationPath = path + '/' + suggestion.id_need + '/explanation';
    if (!observations.length) {
      assert.equal(
        (await request(explanationPath, { method: 'POST' })).status,
        401
      );
      assert.equal((await explain(explanationPath, 'invalid')).status, 400);
      assert.equal(
        (await explain(path + '/' + randomUUID() + '/explanation', 'hybrid'))
          .status,
        404
      );
      const warmup = await explain(explanationPath, list.served_mode);
      assert.equal(warmup.status, 200);
      await warmup.json();
    }
    const started = performance.now();
    const reply = await explain(explanationPath, list.served_mode);
    assert.equal(reply.status, 200);
    const { data }: { data: Result } = await reply.json();
    const milliseconds = Math.round(performance.now() - started);
    const evidence = collectEvidence(suggestion);
    const rules = renderEvidence(evidence);
    const matches = (style: 0 | 1) => {
      const expected = renderEvidence(evidence, style);
      return (
        data.reason === expected.reason &&
        JSON.stringify([...data.checks].sort()) ===
          JSON.stringify([...expected.checks].sort())
      );
    };
    assert.ok(data.source === 'generated' || data.source === 'rules');
    assert.ok(
      matches(0) || (data.source === 'generated' && matches(1)),
      provider + ': afirmação ou pendência sem suporte'
    );
    assert.ok(data.evidence_version);
    if (data.source === 'generated') assert.ok(data.model);
    observations.push({
      donation_id: reference.donation_id,
      need_id: suggestion.id_need,
      classification: suggestion.classification,
      milliseconds,
      rules,
      explanation: data,
    });
  }

  const durations = observations
    .map((item) => item.milliseconds)
    .sort((a, b) => a - b);
  return {
    provider,
    count: observations.length,
    generated: observations.filter(
      (item) => item.explanation.source === 'generated'
    ).length,
    fallback: observations.filter((item) => item.explanation.source === 'rules')
      .length,
    p50_ms: durations[Math.ceil(durations.length * 0.5) - 1] ?? null,
    p95_ms: durations[Math.ceil(durations.length * 0.95) - 1] ?? null,
    observations,
  };
}

export async function evaluateExplanations(lot: Lot, limit: number) {
  const providers = [
    await measureProvider('postgres', lot, limit),
    await measureProvider('mongo', lot, limit),
  ];
  return {
    manifest: lot.manifest,
    review_status: 'provisional',
    passed: providers.every((provider) => provider.generated > 0),
    providers,
  };
}
