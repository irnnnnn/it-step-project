import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ChevronDown, Cloud, Eye, EyeOff, LogOut, ShieldCheck } from 'lucide-react';
import { AccountSyncPanel } from '@/src/components/account/AccountSyncPanel';
import { SyncAttentionNotice } from '@/src/components/account/SyncStatus';
import { AppPreferences, BudgetPreferences, FoodPreferences, HouseholdPreferences,
  NutritionPreferences, PersonalDetails } from '@/src/components/account/AccountPreferenceSections';
import { useAccountName, usePersonalization } from '@/src/context/PersonalizationContext';
import { useUserDataScope } from '@/src/context/UserDataScope';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/src/components/ui/dialog';
import { Button } from '@/src/components/ui/button';
import { useAuth } from '@/src/context/AuthContext';
import { useSettings } from '@/src/context/SettingsContext';
import type { AppRoute } from '@/src/types/navigation';

type Mode = 'login' | 'signup' | 'reset';
type Feedback = NonNullable<ReturnType<typeof useAuth>['feedback']>;
const message: Record<Feedback, [string, string]> = {
  credentials: ['Не вдалося увійти. Перевір пошту й пароль або віднови пароль.', 'Sign-in failed. Check your email and password, or reset your password.'],
  'invalid-email': ['Перевір адресу електронної пошти.', 'Check your email address.'],
  'email-in-use': ['Спробуй увійти наявним способом або відновити пароль.', 'Try your existing sign-in method or reset your password.'],
  'weak-password': ['Пароль не відповідає вимогам. Спробуй довший пароль із поєднанням літер, цифр і символів.', 'The password did not meet the requirements. Try a longer password with a mix of letters, numbers and symbols.'],
  network: ['Не вдалося з’єднатися. Перевір інтернет і спробуй ще раз.', 'Could not connect. Check your internet connection and try again.'],
  'rate-limit': ['Забагато спроб. Спробуй пізніше.', 'Too many attempts. Try again later.'],
  'provider-conflict': ['Для цієї пошти вже використовується інший спосіб входу. Увійди тим способом, який використовувався раніше.', 'This email already uses another sign-in method. Continue with the method you used before.'],
  'popup-closed': ['Вхід через Google скасовано. Можна спробувати ще раз.', 'Google sign-in was canceled. You can try again.'],
  'popup-blocked': ['Дозволь спливні вікна. Якщо сайт відкрито всередині іншого застосунку, відкрий його у звичайному браузері. Також можна увійти поштою.', 'Allow pop-ups. If this site is open inside another app, open it in your regular browser. You can also sign in with email.'],
  'provider-unavailable': ['Цей спосіб входу зараз недоступний. Спробуй інший спосіб або продовж як гість.', 'This sign-in method is currently unavailable. Try another method or continue as a guest.'],
  'session-expired': ['Сесія завершилася. Увійди знову.', 'Your session expired. Sign in again.'],
  'verification-mail': ['Акаунт створено. Лист не вдалося надіслати. Спробуй надіслати його знову.', 'Your account was created. The email could not be sent. Try sending it again.'],
  'name-not-saved': ['Акаунт створено, але ім’я не вдалося зберегти.', 'Your account was created, but we could not save your name.'],
  unknown: ['Не вдалося виконати дію. Спробуй ще раз.', 'The request could not be completed. Try again.'],
  'verification-sent': ['Лист підтвердження надіслано.', 'Verification email sent.'],
  'verification-pending': ['Пошта ще не підтверджена. Відкрий посилання в листі й перевір знову.', 'Email is still unverified. Open the link in your email and check again.'],
  'verification-cooldown': ['Лист уже запитано. Зачекай перед наступною спробою.', 'A verification email was already requested. Wait before trying again.'],
  'reset-sent': ['Якщо цю адресу зареєстровано, на неї надійде лист для скидання пароля.', 'If this address is registered, we’ll send a password reset email.'],
};

const input = 'min-h-11 w-full rounded-xl border border-input bg-background px-3 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring';
const section = 'space-y-4 rounded-2xl border border-border bg-card p-4 text-card-foreground sm:p-6';

function AccountFeedback() {
  const { feedback } = useAuth();
  const { t } = useSettings();
  if (!feedback) return null;
  return <p role="status" className="rounded-xl bg-secondary px-3.5 py-3 text-sm text-secondary-foreground">{t(...message[feedback])}</p>;
}

function AuthForm() {
  const auth = useAuth();
  const { t } = useSettings();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [visible, setVisible] = useState(false);
  const [problem, setProblem] = useState<'name' | 'email' | 'password' | 'confirmation'>();
  const busy = auth.pending !== null;

  function switchMode(next: Mode) {
    setMode(next);
    setPassword('');
    setConfirmation('');
    setVisible(false);
    setProblem(undefined);
    auth.clearFeedback();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    auth.clearFeedback();
    const cleanEmail = email.trim();
    const cleanName = name.trim();
    if (mode === 'signup' && (!cleanName || cleanName.length > 120)) { setProblem('name'); return; }
    if (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) { setProblem('email'); return; }
    if (mode !== 'reset' && (!password || (mode === 'signup' && password.length < 6))) { setProblem('password'); return; }
    if (mode === 'signup' && password !== confirmation) { setProblem('confirmation'); return; }
    setProblem(undefined);
    if (mode === 'login') await auth.signIn(cleanEmail, password);
    else if (mode === 'signup') await auth.signUp(cleanName, cleanEmail, password);
    else await auth.reset(cleanEmail);
  }

  const title = mode === 'signup' ? t('Створити акаунт', 'Create an account')
    : mode === 'reset' ? t('Відновити пароль', 'Reset your password') : t('Увійти до Смакоти', 'Sign in to Smakota');
  const validation = problem === 'name' ? t('Введи ім’я до 120 символів.', 'Enter a name up to 120 characters.')
    : problem === 'email' ? t(...message['invalid-email'])
      : problem === 'confirmation' ? t('Паролі не збігаються.', 'Passwords do not match.')
        : mode === 'signup' ? t('Введи щонайменше 6 символів.', 'Enter at least 6 characters.') : t('Введи пароль.', 'Enter your password.');
  const visibilityLabel = visible ? t('Приховати пароль', 'Hide password') : t('Показати пароль', 'Show password');
  const VisibleIcon = visible ? EyeOff : Eye;
  const field = (id: typeof problem) => ({ 'aria-invalid': problem === id, 'aria-describedby': problem === id ? 'account-validation' : undefined });

  return <section className={section} aria-labelledby="account-title">
    <h1 id="account-title" className="font-serif text-3xl font-semibold">{title}</h1>
    {mode === 'reset' && <p className="text-sm text-muted-foreground">{t('Введи адресу, з якою реєструвався акаунт.', 'Enter the email address associated with your account.')}</p>}
    <form aria-labelledby="account-title" className="space-y-3.5" noValidate onSubmit={(event) => void submit(event)}>
      <fieldset disabled={busy} className="min-w-0 space-y-3.5">
        {mode === 'signup' && <div className="space-y-1.5">
          <label htmlFor="account-name" className="block text-sm font-medium">{t('Ім’я', 'Name')}</label>
          <input id="account-name" className={input} autoComplete="name" maxLength={120} required value={name}
            {...field('name')} onChange={(event) => setName(event.target.value)} />
        </div>}
        <div className="space-y-1.5">
          <label htmlFor="account-email" className="block text-sm font-medium">{t('Електронна пошта', 'Email')}</label>
          <input id="account-email" className={input} type="email" autoComplete="email" maxLength={254} required value={email}
            {...field('email')} onChange={(event) => setEmail(event.target.value)} />
        </div>
        {mode !== 'reset' && <div className="space-y-1.5">
          <label htmlFor="account-password" className="block text-sm font-medium">{t('Пароль', 'Password')}</label>
          <div className="relative">
            <input id="account-password" className={input + ' pr-12'} type={visible ? 'text' : 'password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required value={password}
              {...field('password')} onChange={(event) => setPassword(event.target.value)} />
            <button type="button" onClick={() => setVisible(!visible)} aria-label={visibilityLabel}
              className="absolute right-0 top-0 inline-flex size-11 items-center justify-center rounded-xl text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <VisibleIcon className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>}
        {mode === 'signup' && <div className="space-y-1.5">
          <label htmlFor="account-confirmation" className="block text-sm font-medium">{t('Підтвердити пароль', 'Confirm password')}</label>
          <input id="account-confirmation" className={input} autoComplete="new-password" type={visible ? 'text' : 'password'}
            required value={confirmation} {...field('confirmation')} onChange={(event) => setConfirmation(event.target.value)} />
        </div>}
        {problem && <p id="account-validation" role="alert" className="text-sm text-destructive">{validation}</p>}
        <Button className="min-h-11 w-full" type="submit">
          {busy && auth.pending !== 'google' ? t('Зачекай…', 'Please wait…') : mode === 'reset'
            ? t('Надіслати лист', 'Send reset email') : mode === 'signup' ? t('Зареєструватися', 'Sign up') : t('Увійти', 'Sign in')}
        </Button>
      </fieldset>
    </form>
    {mode !== 'reset' && <>
      <Button variant="outline" className="min-h-11 w-full" type="button" disabled={busy}
        onClick={() => { setProblem(undefined); void auth.google(); }}>
        {auth.pending === 'google' ? t('Відкриваємо Google…', 'Opening Google…') : t('Увійти через Google', 'Continue with Google')}
      </Button>
      {auth.feedback === 'popup-blocked' && auth.canRedirect && <Button variant="outline" className="min-h-11 w-full" type="button"
        disabled={busy} onClick={() => void auth.google(true)}>{t('Відкрити Google у цій вкладці', 'Open Google in this tab')}</Button>}
    </>}
    <AccountFeedback />
    <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-2">
      {mode !== 'login' && <Button variant="ghost" type="button" className="min-h-11 px-2 text-primary" disabled={busy}
        onClick={() => switchMode('login')}>{t('Назад до входу', 'Back to sign in')}</Button>}
      {mode === 'login' && <>
        <Button variant="ghost" type="button" className="min-h-11 px-2 text-primary" disabled={busy}
          onClick={() => switchMode('signup')}>{t('Створити акаунт', 'Create an account')}</Button>
        <Button variant="ghost" type="button" className="min-h-11 px-2 text-primary" disabled={busy}
          onClick={() => switchMode('reset')}>{t('Забули пароль?', 'Forgot password?')}</Button>
      </>}
    </div>
  </section>;
}

function VerificationPanel() {
  const auth = useAuth();
  const { t } = useSettings();
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(0, Math.ceil((auth.retryAt - now) / 1000));
  useEffect(() => {
    if (!auth.retryAt || seconds <= 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [auth.retryAt, now, seconds]);

  return <section className="space-y-3 rounded-xl border border-border bg-secondary p-4 text-secondary-foreground">
    <h3 className="font-serif text-xl font-semibold">{t('Підтвердь електронну пошту', 'Verify your email')}</h3>
    <p className="text-sm">{t('Відкрий посилання в листі, потім перевір підтвердження тут. Якщо листа немає, перевір папку «Спам».', 'Open the link in your email, then check your status here. Check your spam folder if you can’t find the email.')}</p>
    <div className="flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap">
      <Button className="min-h-11" type="button" disabled={auth.pending !== null} onClick={() => void auth.checkVerification()}>
        {t('Перевірити підтвердження', 'Check verification')}
      </Button>
      <Button className="min-h-11 whitespace-normal" variant="outline" type="button" disabled={auth.pending !== null || seconds > 0}
        onClick={() => { setNow(Date.now()); void auth.resend(); }}>
        {seconds ? t(`Повторити через ${seconds} с`, `Resend in ${seconds}s`) : t('Надіслати лист ще раз', 'Resend email')}
      </Button>
    </div>
  </section>;
}

const accountSections = {
  profile: ['Мій профіль', 'My profile'],
  food: ['Харчові вподобання', 'Food preferences'],
  nutrition: ['Цілі харчування', 'Nutrition goals'],
  household: ['Домогосподарство', 'Household'],
  budget: ['Бюджет та магазини', 'Budget and stores'],
  app: ['Налаштування застосунку', 'App settings'],
  security: ['Безпека та дані', 'Security and data'],
} satisfies Record<string, [string, string]>;
type AccountSection = keyof typeof accountSections;
const sectionKeys = Object.keys(accountSections) as AccountSection[];

function readAccountSection(): AccountSection {
  const hash = window.location.hash.slice(1);
  return hash === 'cloud' ? 'security' : sectionKeys.find((id) => id === hash) ?? 'profile';
}

function SecurityAndData({ syncOpen, onSyncOpen }: { syncOpen: boolean; onSyncOpen: (open: boolean) => void }) {
  const auth = useAuth();
  const { t } = useSettings();
  const displayName = useAccountName();
  const { cloud } = useUserDataScope();
  const { resetPreferences } = usePersonalization();
  const [open, setOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [result, setResult] = useState<'reset' | 'reset-error' | 'export-error'>();
  const email = auth.user?.email;
  const canResetPassword = email && auth.user?.providerData.some(({ providerId }) => providerId === 'password');

  function exportData() {
    if (!auth.user || !cloud) return;
    setResult(undefined);
    try {
      const data = {
        exportedAt: new Date().toISOString(),
        account: { uid: auth.user.uid, email, displayName },
        ...cloud.exportAccountData(),
      };
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smakota-account.json';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { setResult('export-error'); }
  }

  async function reset() {
    setResetting(true);
    try {
      const success = await resetPreferences();
      setResult(success ? 'reset' : 'reset-error');
    } catch { setResult('reset-error'); }
    finally { setResetting(false); setOpen(false); }
  }

  return <div className="min-w-0 space-y-5 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal">
    <section className="space-y-3" aria-labelledby="account-sign-in-security">
      <h2 id="account-sign-in-security" className="font-serif text-xl font-semibold">{t('Безпека входу', 'Sign-in security')}</h2>
      {auth.status === 'unverified' ? <VerificationPanel /> : email && <p className="flex items-start gap-2 text-sm text-primary">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{t('Електронну пошту підтверджено', 'Email verified')}
      </p>}
      {canResetPassword && <Button variant="outline" type="button" disabled={auth.pending !== null}
        onClick={() => void auth.reset(email)}>{t('Надіслати лист для зміни пароля', 'Send password reset email')}</Button>}
    </section>
    <details open={syncOpen} onToggle={(event) => onSyncOpen(event.currentTarget.open)}
      className="group border-y border-border">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
        <Cloud className="size-4 shrink-0 text-primary" aria-hidden="true" />
        {t('Хмарне збереження та перенесення', 'Cloud sync and data transfer')}
        <ChevronDown className="ml-auto size-4 shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="pb-4 pt-1">
        {cloud ? <AccountSyncPanel /> : <Button variant="outline" type="button" onClick={() => window.location.reload()}>
          {t('Оновити сторінку', 'Reload page')}
        </Button>}
      </div>
    </details>
    <section className="space-y-3" aria-labelledby="account-personal-data">
      <h2 id="account-personal-data" className="font-serif text-xl font-semibold">{t('Персональні дані', 'Personal data')}</h2>
      <p className="text-sm text-muted-foreground">{t('Експорт містить дані акаунта, доступні на цьому пристрої, включно зі змінами, що очікують синхронізації.',
        'The export includes account data available on this device, including changes waiting to sync.')}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" type="button" disabled={!cloud} onClick={exportData}>{t('Експортувати дані (JSON)', 'Export data (JSON)')}</Button>
        <Dialog open={open} onOpenChange={(next) => { if (!resetting) setOpen(next); }}>
          <DialogTrigger asChild><Button variant="outline" type="button">{t('Скинути персональні налаштування', 'Reset personal preferences')}</Button></DialogTrigger>
          <DialogContent className="max-w-md space-y-4 overflow-y-auto p-5 sm:p-6">
            <DialogTitle className="pr-8">{t('Скинути персональні налаштування?', 'Reset personal preferences?')}</DialogTitle>
            <DialogDescription>{t('Буде скинуто вподобання, зокрема збережені алергії, цілі, налаштування домогосподарства, бюджету й персоналізації.',
              'This resets preferences, including saved allergies, goals, household defaults, budget defaults and personalization.')}</DialogDescription>
            <div className="flex flex-wrap gap-2 [&_button]:h-auto [&_button]:min-h-11 [&_button]:max-w-full [&_button]:whitespace-normal">
              <DialogClose asChild><Button variant="outline" disabled={resetting}>{t('Скасувати', 'Cancel')}</Button></DialogClose>
              <Button className="bg-destructive text-white hover:bg-destructive/90" disabled={resetting} onClick={() => void reset()}>{t('Підтвердити скидання', 'Confirm reset')}</Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
      {result && <p role="status" className="text-sm text-muted-foreground">{result === 'reset'
        ? t('Персональні налаштування скинуто.', 'Personal preferences reset.')
        : result === 'reset-error' ? t('Не вдалося завершити скидання.', 'Could not finish resetting preferences.')
          : t('Не вдалося експортувати дані.', 'Could not export your data.')}</p>}
    </section>
  </div>;
}

function Profile() {
  const { profileStatus, retryProfile, pending, signOut } = useAuth();
  const { t } = useSettings();
  const [active, setActive] = useState(readAccountSection);
  const [syncOpen, setSyncOpen] = useState(() => window.location.hash === '#cloud');
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    function restore() {
      setActive(readAccountSection());
      setSyncOpen(window.location.hash === '#cloud');
    }
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, []);

  function openSection(id: AccountSection) {
    setActive(id);
    setSyncOpen(false);
    if (window.location.hash !== `#${id}`) window.location.hash = id;
  }

  function openSyncDetails() {
    setActive('security');
    setSyncOpen(true);
    if (window.location.hash !== '#cloud') window.location.hash = 'cloud';
    window.requestAnimationFrame(() => title.current?.focus());
  }

  const content: Record<AccountSection, React.ReactNode> = {
    profile: <PersonalDetails />, food: <FoodPreferences />, nutrition: <NutritionPreferences />,
    household: <HouseholdPreferences />, budget: <BudgetPreferences />, app: <AppPreferences />,
    security: <SecurityAndData syncOpen={syncOpen} onSyncOpen={setSyncOpen} />,
  };
  return <div className="grid min-w-0 items-start gap-x-8 gap-y-4 md:grid-cols-[14rem_minmax(0,1fr)] lg:gap-x-12">
    <aside className="contents md:sticky md:top-24 md:block">
      <nav aria-label={t('Розділи профілю', 'Profile sections')} className="min-w-0">
        <label className="block space-y-1.5 text-sm font-medium text-muted-foreground md:hidden">
          {t('Розділи профілю', 'Profile sections')}
          <select className={input} value={active} aria-controls="profile-section"
            onChange={(event) => openSection(event.target.value as AccountSection)}>
            {sectionKeys.map((id) => <option key={id} value={id}>{t(...accountSections[id])}</option>)}
          </select>
        </label>
        <ul className="hidden space-y-1 md:block">
          {sectionKeys.map((id) => <li key={id}>
            <a href={`#${id}`} aria-current={id === active ? 'page' : undefined} aria-controls="profile-section"
              className={`flex min-h-11 min-w-0 items-center rounded-xl px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-primary ${id === active
                ? 'bg-secondary font-semibold text-primary' : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'}`}>
              {t(...accountSections[id])}
            </a>
          </li>)}
        </ul>
      </nav>
      <div className="order-last border-t border-border pt-3 md:mt-5">
        <Button variant="ghost" className="min-h-11 justify-start text-muted-foreground" type="button" disabled={pending !== null}
          onClick={() => void signOut()}><LogOut className="size-4 shrink-0" aria-hidden="true" />
          {t('Вийти з акаунта', 'Sign out')}
        </Button>
      </div>
    </aside>
    <div className="min-w-0 space-y-3">
      <SyncAttentionNotice onOpen={openSyncDetails} showOffline />
      <AccountFeedback />
      {profileStatus === 'error' && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-secondary px-3.5 py-2">
        <p role="alert" className="text-sm">{t('Не вдалося завантажити профіль. Спробуй ще раз.', 'Could not load the profile. Try again.')}</p>
        <Button type="button" variant="ghost" onClick={retryProfile}>{t('Повторити', 'Retry')}</Button>
      </div>}
      <section id="profile-section" aria-labelledby="profile-section-title" className={`min-w-0 ${section}`}>
        <h1 ref={title} id="profile-section-title" tabIndex={-1} className="font-serif text-3xl font-semibold leading-tight outline-none sm:text-4xl">
          {t(...accountSections[active])}
        </h1>
        {content[active]}
      </section>
    </div>
  </div>;
}

export function AccountPage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { status, user } = useAuth();
  const { t } = useSettings();
  return <div className={`mx-auto w-full px-4 py-4 sm:px-6 sm:py-8 ${user ? 'max-w-6xl' : 'max-w-lg'}`}>
    <a href="/" className="mb-3 inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-primary"
      onClick={(event) => { event.preventDefault(); onNavigate('/'); }}>
      <ArrowLeft className="size-4" aria-hidden="true" />{user ? t('На головну', 'Back to home') : t('Продовжити як гість', 'Continue as a guest')}
    </a>
    {user ? <Profile /> : status === 'unavailable' ? <section className={section}>
      <h1 className="font-serif text-3xl font-semibold">{t('Вхід зараз недоступний', 'Sign-in is unavailable')}</h1>
      <p className="text-sm text-muted-foreground">{t('Рецепти, холодильник і планувальник доступні в гостьовому режимі.', 'Recipes, pantry and planner are available in guest mode.')}</p>
      <Button className="min-h-11" variant="outline" onClick={() => window.location.reload()}>{t('Спробувати знову', 'Try again')}</Button>
    </section> : <AuthForm />}
  </div>;
}
