export enum DslErrorCode {
  PARSE_ERROR = 'DSL_PARSE_ERROR',
  UNEXPECTED_TOKEN = 'DSL_UNEXPECTED_TOKEN',
  UNEXPECTED_END = 'DSL_UNEXPECTED_END',
  INVALID_OPERATOR = 'DSL_INVALID_OPERATOR',
  INVALID_VALUE = 'DSL_INVALID_VALUE',
  EMPTY_EXPRESSION = 'DSL_EMPTY_EXPRESSION',
  EMPTY_ARRAY = 'DSL_EMPTY_ARRAY',
  UNTERMINATED_STRING = 'DSL_UNTERMINATED_STRING',
}

export interface DslError {
  code: DslErrorCode | string;
  message: string;
  position?: number;
  near?: string;
}

export interface ValidationResult {
  isValid: boolean;
  normalizedExpression?: string;
  errors: DslError[];
}
