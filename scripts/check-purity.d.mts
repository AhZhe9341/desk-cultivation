export interface PurityViolation {
  readonly file: string;
  readonly line: number;
  readonly rule: string;
  readonly snippet: string;
}

export function stripComments(source: string): string;
export function findPurityViolations(source: string, file: string): PurityViolation[];
