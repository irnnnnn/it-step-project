export type UserDataFailure = 'signed-out' | 'invalid-data' | 'incompatible-data' | 'conflict' | 'operation-collision' | 'review-required' | 'retryable' | 'pantry-queue-pending' | 'pantry-migration-pending' | 'pantry-migration-review' | 'unavailable' | 'resource-exhausted' | 'permission-denied' | 'storage' | 'unknown';

export class UserDataError extends Error {
  constructor(readonly code: UserDataFailure) {
    super(`User data operation: ${code}`);
    this.name = 'UserDataError';
  }
}
