import { Injectable } from '@nestjs/common';
import type {
  ScoreBatchRequest,
  ScoreBatchResponse,
  ScoreResult,
} from './optimizer.types.js';

@Injectable()
export class OptimizerClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor() {
    this.baseUrl = (process.env.OPTIMIZER_URL ?? 'http://localhost:8000').replace(
      /\/$/,
      '',
    );
    const parsed = Number(process.env.OPTIMIZER_TIMEOUT_MS ?? '3000');
    this.timeoutMs = Number.isFinite(parsed) && parsed > 0 ? parsed : 3000;
  }

  async scoreBatch(request: ScoreBatchRequest): Promise<ScoreResult[]> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/v1/score/batch`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(
          `Optimizer score/batch failed: ${res.status} ${text}`.trim(),
        );
      }
      const data = (await res.json()) as ScoreBatchResponse;
      return data.results ?? [];
    } finally {
      clearTimeout(timer);
    }
  }
}
