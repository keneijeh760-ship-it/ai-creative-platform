import { Controller, Get } from '@nestjs/common';
import { AspectRatio, ModelOperation, type ModelView, type RoutingPreviewView } from '@acp/contracts';
import { z } from 'zod';
import { ZodQuery } from '../common/validation';
import { ModelRegistryService } from './model-registry.service';

const RoutePreviewQuery = z.object({
  operation: ModelOperation.default('TEXT_TO_IMAGE'),
  aspectRatio: AspectRatio.optional(),
  variations: z.coerce.number().int().min(1).max(4).default(1),
});

@Controller('v1/models')
export class ModelsController {
  constructor(private readonly models: ModelRegistryService) {}

  @Get()
  list(): Promise<ModelView[]> {
    return this.models.list();
  }

  /** What AUTO routing would choose, so Guided/Advanced users can see and accept the recommendation. */
  @Get('route-preview')
  async preview(@ZodQuery(RoutePreviewQuery) q: z.infer<typeof RoutePreviewQuery>): Promise<RoutingPreviewView> {
    const { candidates, recommended } = await this.models.route({
      operation: q.operation,
      aspectRatio: q.aspectRatio,
      variations: q.variations,
      mode: 'AUTO',
      modelKey: null,
      locked: false,
    });
    const views = candidates.map((m) => this.models.toView(m));
    return {
      candidates: views,
      recommendedModelKey: recommended?.key ?? null,
      estimatedCredits: (recommended?.creditWeight ?? 0) * q.variations,
    };
  }
}
