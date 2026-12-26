import { GatewayModelClient, type ModelClient, OpenRouterModelClient } from '@acp/agent-runtime';
import type { Config } from './config';

/**
 * The one place that knows who runs the models. To change provider, write another ModelClient, add it here, and give
 * agent-runtime's price table the prices of its models.
 */
export function createProvider(config: Config, fetcher: typeof fetch): ModelClient {
  switch (config.provider) {
    case 'openrouter':
      return new OpenRouterModelClient({ apiKey: config.providerKey, fetch: fetcher, env: {} });
    case 'vercel':
      return new GatewayModelClient({ apiKey: config.providerKey, fetch: fetcher, env: {} });
  }
}
