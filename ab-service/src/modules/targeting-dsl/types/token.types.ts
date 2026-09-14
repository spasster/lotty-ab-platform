export enum TokenType {
  // Literals
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  BOOLEAN = 'BOOLEAN',
  FIELD = 'FIELD',

  // Operators
  EQ = 'EQ', // ==
  NEQ = 'NEQ', // !=
  GT = 'GT', // >
  GTE = 'GTE', // >=
  LT = 'LT', // <
  LTE = 'LTE', // <=
  IN = 'IN', // IN
  NOT_IN = 'NOT_IN', // NOT IN

  // Logical
  AND = 'AND',
  OR = 'OR',
  NOT = 'NOT',

  // Delimiters
  LPAREN = 'LPAREN', // (
  RPAREN = 'RPAREN', // )
  LBRACKET = 'LBRACKET', // [
  RBRACKET = 'RBRACKET', // ]
  COMMA = 'COMMA', // ,

  EOF = 'EOF',
}

export interface Token {
  type: TokenType;
  value: string;
  position: number;
}
