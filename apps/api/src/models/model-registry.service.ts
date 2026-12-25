import { Inject, Injectable } from '@nestjs/common';
import type { AiModel } from '@prisma/client';
import {
  type AspectRatio,
  ErrorCode,
  type ModelOperation,
  type ModelSelectionMode,
  type ModelView,
} from '@acp/contracts';
import { AppError } from '../common/app-error';
import { ENV, type Env } from '../config/env';
import { type Db, PrismaService } from '../prisma/prisma.service';

export interface RouteRequest {
  operation: ModelOperation;
  aspectRatio?: AspectRatio;
  variations?: number;
  mode: ModelSelectionMode;
  modelKey: string | null;
  locked: boolean;
}

export interface RouteResult {
  /** Ordered: primary first. A locked request yields exactly one candidate. */
  candidates: AiModel[];
  recommended: AiModel | null;
}

@Injectable()
export class ModelRegistryService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  isAvailable(model: AiModel): boolean {
    if (!model.enabled) return false;
    if (model.requiresEnv) {
      const value = (this.env as unknown as Record<string, unknown>)[model.requiresEnv];
      if (typeof value !== 'string' || value.length === 0) return false;
    }
    return model.verified || this.env.ALLOW_UNVERIFIED_MODELS;
  }

  async list(db: Db = this.prisma): Promise<ModelView[]> {
    const models = await db.aiModel.findMany({ orderBy: [{ isMock: 'asc' }, { key: 'asc' }] });
    return models.map((m) => this.toView(m));
  }

  /**
   * Capability compatibility is a hard filter; eligible models are then ranked. Explicit selections are honoured,
   * and locked selections never fall back.
   */
  async route(req: RouteRequest, db: Db = this.prisma): Promise<RouteResult> {
    const all = await db.aiModel.findMany();
    const compatible = all.filter((m) => this.isCompatible(m, req));
    const ranked = compatible.filter((m) => this.isAvailable(m)).sort((a, b) => this.score(b) - this.score(a));
    const recommended = ranked[0] ?? null;

    if (req.mode === 'AUTO') {
      if (!recommended) throw this.noModel(req, 'No available model supports this request');
      return { candidates: ranked, recommended };
    }

    const requested = all.find((m) => m.key === req.modelKey);
    if (!requested) throw this.noModel(req, `Unknown model ${req.modelKey}`);
    if (!this.isCompatible(requested, req)) throw this.noModel(req, `${requested.displayName} does not support these settings`);
    if (!this.isAvailable(requested)) throw this.noModel(req, `${requested.displayName} is not available`);
    const candidates = req.locked ? [requested] : [requested, ...ranked.filter((m) => m.id !== requested.id)];
    return { candidates, recommended };
  }

  toView(m: AiModel): ModelView {
    return {
      key: m.key,
      provider: m.provider,
      displayName: m.displayName,
      operations: m.operations as ModelOperation[],
      isMock: m.isMock,
      verified: m.verified,
      available: this.isAvailable(m),
      creditWeight: m.creditWeight,
      aspectRatios: m.aspectRatios as AspectRatio[],
      maxVariations: m.maxVariations,
      description: m.description,
    };
  }

  private isCompatible(m: AiModel, req: RouteRequest): boolean {
    if (!m.operations.includes(req.operation)) return false;
    if (req.aspectRatio && !m.aspectRatios.includes(req.aspectRatio)) return false;
    if (req.variations && m.maxVariations < req.variations) return false;
    return true;
  }

  private score(m: AiModel): number {
    const costPenalty = Math.min(m.creditWeight / 10, 1);
    const latencyPenalty = Math.min(m.medianLatencyMs / 60_000, 1);
    return m.qualityScore * 0.5 + m.reliabilityScore * 0.3 - costPenalty * 0.1 - latencyPenalty * 0.1;
  }

  private noModel(req: RouteRequest, message: string): AppError {
    return new AppError(ErrorCode.NO_COMPATIBLE_MODEL, message, {
      operation: req.operation,
      aspectRatio: req.aspectRatio ?? null,
      variations: req.variations ?? null,
    });
  }
}
