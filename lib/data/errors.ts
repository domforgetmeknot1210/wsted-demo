export type DataErrorCode =
  | 'rate_limited'
  | 'outside_area'
  | 'too_far'
  | 'bad_transition'
  | 'already_claimed'
  | 'not_found'
  | 'forbidden'
  | 'not_implemented';

export class DataError extends Error {
  constructor(
    public readonly code: DataErrorCode,
    message?: string,
    public readonly detail?: Record<string, unknown>,
  ) {
    super(message ?? code);
    this.name = 'DataError';
  }
}
