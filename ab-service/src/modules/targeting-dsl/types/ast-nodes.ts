export type ComparisonOp =
  | '=='
  | '!='
  | '>'
  | '>='
  | '<'
  | '<='
  | 'IN'
  | 'NOT IN';

export interface ComparisonNode {
  type: 'comparison';
  field: string;
  op: ComparisonOp;
  value: string | number | boolean | (string | number | boolean)[];
}

export interface AndNode {
  type: 'and';
  children: TargetingNode[];
}

export interface OrNode {
  type: 'or';
  children: TargetingNode[];
}

export interface NotNode {
  type: 'not';
  child: TargetingNode;
}

export type TargetingNode = ComparisonNode | AndNode | OrNode | NotNode;
