export interface DecisionResponse {
  flagKey: string;
  value: string | number | boolean;
  decisionId: string;
  source: 'default' | 'experiment';
  experimentId?: string;
  variantId?: string;
  variantName?: string;
}
