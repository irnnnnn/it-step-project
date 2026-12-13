export type UserDataFailure = 'signed-out' | 'invalid-data' | 'incompatible-data' | 'conflict' | 'operation-collision' | 'review-required' | 'retryable' | 'pantry-queue-pending' | 'pantry-migration-pending' | 'pantry-migration-review' | 'unavailable' | 'timeout' | 'resource-exhausted' | 'permission-denied' | 'unauthenticated' | 'storage' | 'unknown';

export class UserDataError extends Error {
  constructor(readonly code: UserDataFailure) {
    super(`User data operation: ${code}`);
    this.name = 'UserDataError';
  }
}
