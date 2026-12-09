export type DataErrorCode =
  | 'rate_limited'
  | 'outside_area'
  | 'too_far'
  | 'bad_transition'
  | 'already_claimed'
  | 'not_found'
  | 'forbidden'
  | 'conflict'
  | 'bad_photo'
  | 'not_implemented';

export class DataError extends Error {
  constructor(
    public readonly code: DataErrorCode,
    message?: string,
    public readonly detail?: Record<string, unknown>,
  ) {
    super(message ?? code);
    // Not 'DataError': Dexie maps errors named like IndexedDB DOMExceptions to its own classes and drops our code.
    this.name = 'WstedDataError';
  }
}
