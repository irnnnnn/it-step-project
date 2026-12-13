import { useUserDataScope } from '@/src/context/UserDataScope';
import type { CriticalKind } from '@/src/lib/firebase/cloudSync';
import { criticalIssueMessage } from './criticalIssueMessages';

type Message = [string, string];

/** Track why the next pantry action of this kind fails. */
export function useCriticalAction(kind: CriticalKind) {
  const { cloud } = useUserDataScope();
  return {
    begin: () => cloud?.beginCritical(kind),
    explain: (): Message => criticalIssueMessage(kind, cloud?.getCriticalIssue(kind)),
  };
}
