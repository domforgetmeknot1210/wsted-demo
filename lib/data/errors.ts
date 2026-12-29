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
  /** A spot number or building name that can't be used. */
  | 'bad_label'
  /** Another spot at the same building, still on the street, has this number. */
  | 'number_taken'
  /** A training photo with a missing measurement, rating or set of initials. */
  | 'bad_training'
  /** The second rating has to come from someone else. */
  | 'same_rater'
  /** Feedback with no category or no words. */
  | 'bad_feedback'
  /** A 311 request with no known type, or a number that isn't a 311 number. */
  | 'bad_city_request'
  /** Crew and admin calls in the shared build, until the team passcode has been entered on this phone. */
  | 'passcode_required'
  | 'passcode_wrong'
  /** The phone could not reach the server. */
  | 'offline'
  /** The server was reached but could not answer. */
  | 'server_error'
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
