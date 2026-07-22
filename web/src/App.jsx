import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Brain,
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flame,
  MessageCircle,
  Send,
  Sparkles,
  Target,
  Trophy,
  UtensilsCrossed,
  UserRound,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { addMonths, format, isSameMonth, parseISO, subMonths } from 'date-fns'
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { collection, doc, getDoc, getDocs, setDoc } from 'firebase/firestore'
import './App.css'
import {
  buildActivityInsight,
  buildChatbotReply,
  buildCoachBlueprint,
  buildDailyWorkoutGroups,
  buildExerciseSplit,
  buildMealFocus,
  buildMealPresets,
  buildMealReply,
  buildMomentumStats,
  buildQuickStartPlan,
  buildWeeklyCalories,
  calculateWorkoutTarget,
  createMealFromMessage,
  getBadgeForDate,
  getDailySummary,
  getGreeting,
  getMonthDays,
  getStatusForDate,
  getTodayKey,
  loadStoredState,
  makeId,
  saveStoredState,
  tabs,
} from './lib/fitbuddy'
import { auth, db, firebaseEnabled } from './firebase'

const LazyExerciseTab = lazy(() => import('./components/ExerciseTab'))

function buildProfilePayload(profile, fallbackEmail = '') {
  return {
    fullName: profile.fullName?.trim() || 'FitBuddy User',
    email: profile.email?.trim() || fallbackEmail,
    age: String(profile.age ?? ''),
    gender: profile.gender || 'Other',
    height: String(profile.height ?? ''),
    weight: String(profile.weight ?? ''),
    goal: profile.goal || 'Maintain Fitness',
    activityLevel: profile.activityLevel || 'Beginner',
  }
}

function normalizeDateValue(value, fallback = new Date().toISOString()) {
  if (!value) {
    return fallback
  }
  if (typeof value === 'string') {
    return value
  }
  if (typeof value?.toDate === 'function') {
    return value.toDate().toISOString()
  }

  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? fallback : parsed.toISOString()
}

function normalizeMealRecord(meal, fallbackId) {
  return {
    ...meal,
    id: meal.id || fallbackId,
    createdAt: normalizeDateValue(meal.createdAt),
    date: meal.date || getTodayKey(new Date(normalizeDateValue(meal.createdAt))),
  }
}

function normalizeWorkoutRecord(workout, fallbackId) {
  return {
    ...workout,
    id: workout.id || fallbackId,
    startTime: normalizeDateValue(workout.startTime),
    endTime: normalizeDateValue(workout.endTime),
    date: workout.date || getTodayKey(new Date(normalizeDateValue(workout.startTime))),
  }
}

function validateProfileForm(formData, { requireEmail = true, requirePassword = false } = {}) {
  const fullName = formData.fullName?.trim() || ''
  const email = formData.email?.trim() || ''
  const password = formData.password || ''
  const age = Number(formData.age)
  const height = Number(formData.height)
  const weight = Number(formData.weight)

  if (!fullName) {
    return 'Please enter your full name.'
  }

  if (requireEmail && !/^\S+@\S+\.\S+$/.test(email)) {
    return 'Please enter a valid email address.'
  }

  if (requirePassword && password.trim().length < 6) {
    return 'Password must be at least 6 characters.'
  }

  if (formData.age && (!Number.isFinite(age) || age < 10 || age > 100)) {
    return 'Please enter a valid age.'
  }

  if (formData.height && (!Number.isFinite(height) || height < 80 || height > 260)) {
    return 'Please enter a valid height in cm.'
  }

  if (formData.weight && (!Number.isFinite(weight) || weight < 20 || weight > 300)) {
    return 'Please enter a valid weight in kg.'
  }

  return ''
}

function sortMealsByTime(meals) {
  return [...meals].sort((left, right) => normalizeDateValue(right.createdAt).localeCompare(normalizeDateValue(left.createdAt)))
}

function sortWorkoutsByTime(workouts) {
  return [...workouts].sort((left, right) => normalizeDateValue(right.startTime).localeCompare(normalizeDateValue(left.startTime)))
}

async function loadUserSubcollection(uid, collectionName, normalizer) {
  if (!db) {
    return []
  }
  const snapshot = await getDocs(collection(db, 'users', uid, collectionName))
  return snapshot.docs.map((item) => normalizer(item.data(), item.id))
}

function mergeUserRecord(id, profile, localUser, remoteCollections = {}) {
  return {
    id,
    ...buildProfilePayload(profile),
    workouts: sortWorkoutsByTime(remoteCollections.workouts?.length ? remoteCollections.workouts : localUser?.workouts || []),
    meals: sortMealsByTime(remoteCollections.meals?.length ? remoteCollections.meals : localUser?.meals || []),
    loginDates: (profile.loginDates && profile.loginDates.length > 0 ? profile.loginDates : localUser?.loginDates) || [],
    createdAt: localUser?.createdAt || normalizeDateValue(profile.createdAt),
  }
}

function mapFirebaseAuthError(error) {
  switch (error?.code) {
    case 'auth/email-already-in-use':
      return 'That email is already registered. Try logging in instead.'
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters.'
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Email or password is incorrect.'
    case 'auth/too-many-requests':
      return 'Too many attempts right now. Please wait a little and try again.'
    default:
      return 'Something went wrong while talking to Firebase. Please try again.'
  }
}

function App() {
  const [appState, setAppState] = useState(() => loadStoredState())
  const [activeTab, setActiveTab] = useState('dashboard')
  const [authMode, setAuthMode] = useState('signup')
  const [authError, setAuthError] = useState('')
  const [authReady, setAuthReady] = useState(false)
  const [authBusy, setAuthBusy] = useState(false)
  const [mealMessages, setMealMessages] = useState([])
  const [chatbotOpen, setChatbotOpen] = useState(false)
  const [chatbotMessages, setChatbotMessages] = useState([])
  const todayKey = getTodayKey()
  const storedUsersRef = useRef(appState.users)

  const currentUser = useMemo(
    () => appState.users.find((user) => user.id === appState.currentUserId) || null,
    [appState],
  )

  useEffect(() => {
    saveStoredState(appState)
  }, [appState])

  useEffect(() => {
    storedUsersRef.current = appState.users
  }, [appState.users])

  useEffect(() => {
    let isCancelled = false

    if (!firebaseEnabled || !auth) {
      setAuthReady(true)
      setAuthBusy(false)
      return () => {
        isCancelled = true
      }
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!firebaseUser) {
        if (isCancelled) {
          return
        }

        setAppState((currentState) => ({
          ...currentState,
          currentUserId: null,
        }))
        setAuthReady(true)
        setAuthBusy(false)
        return
      }

      try {
        const profileRef = doc(db, 'users', firebaseUser.uid)
        const [profileSnap, remoteWorkouts, remoteMeals] = await Promise.all([
          getDoc(profileRef),
          loadUserSubcollection(firebaseUser.uid, 'workouts', normalizeWorkoutRecord),
          loadUserSubcollection(firebaseUser.uid, 'meals', normalizeMealRecord),
        ])
        const matchingLocalUser =
          storedUsersRef.current.find((user) => user.id === firebaseUser.uid) ||
          storedUsersRef.current.find((user) => user.email?.toLowerCase() === firebaseUser.email?.toLowerCase()) ||
          null

        let profileData
        if (profileSnap.exists()) {
          profileData = profileSnap.data()
        } else {
          profileData = {
            ...buildProfilePayload(
              {
                fullName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'FitBuddy User',
                email: firebaseUser.email || '',
              },
              firebaseUser.email || '',
            ),
            createdAt: new Date().toISOString(),
          }
          await setDoc(profileRef, profileData)
        }

        if (isCancelled) {
          return
        }

        setAppState((currentState) => {
          const localUser =
            currentState.users.find((user) => user.id === firebaseUser.uid) ||
            currentState.users.find((user) => user.email?.toLowerCase() === firebaseUser.email?.toLowerCase()) ||
            matchingLocalUser

          const mergedUser = mergeUserRecord(firebaseUser.uid, profileData, localUser, {
            meals: remoteMeals,
            workouts: remoteWorkouts,
          })

          return {
            users: [
              ...currentState.users.filter(
                (user) =>
                  user.id !== firebaseUser.uid &&
                  user.email?.toLowerCase() !== mergedUser.email.toLowerCase(),
              ),
              mergedUser,
            ],
            currentUserId: firebaseUser.uid,
          }
        })
        setAuthError('')
        setActiveTab('dashboard')
      } catch {
        if (!isCancelled) {
          setAuthError('Firebase profile could not be loaded. Please refresh and try again.')
        }
      } finally {
        if (!isCancelled) {
          setAuthReady(true)
          setAuthBusy(false)
        }
      }
    })

    return () => {
      isCancelled = true
      unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!currentUser) {
      return
    }

    if (!currentUser.loginDates.includes(todayKey)) {
      const nextLoginDates = [...currentUser.loginDates, todayKey]
      setAppState((currentState) => ({
        ...currentState,
        users: currentState.users.map((user) =>
          user.id === currentUser.id ? { ...user, loginDates: nextLoginDates } : user,
        ),
      }))

      if (firebaseEnabled && db) {
        void setDoc(
          doc(db, 'users', currentUser.id),
          {
            loginDates: nextLoginDates,
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        )
      }
    }
  }, [currentUser, todayKey])

  useEffect(() => {
    if (!currentUser) {
      setMealMessages([])
      setChatbotMessages([])
      return
    }

    setMealMessages([
      {
        id: makeId('meal-message'),
        role: 'assistant',
        text: `Hello ${currentUser.fullName.split(' ')[0]}, tell me what you ate and I will estimate calories plus suggest the next activity.`,
      },
    ])
    setChatbotMessages([
      {
        id: makeId('bot-message'),
        role: 'assistant',
        text: `Hi ${currentUser.fullName.split(' ')[0]}, I am your FitBuddy helper. Ask me about calories, exercise suggestions, or progress.`,
      },
    ])
  }, [currentUser])

  function updateCurrentUser(updateFn) {
    setAppState((currentState) => ({
      ...currentState,
      users: currentState.users.map((user) => {
        if (user.id !== currentState.currentUserId) {
          return user
        }
        return updateFn(user)
      }),
    }))
  }

  async function handleSignup(formData) {
    setAuthBusy(true)
    setAuthError('')

    const validationError = validateProfileForm(formData, { requirePassword: true })
    if (validationError) {
      setAuthError(validationError)
      setAuthBusy(false)
      return
    }

    if (!firebaseEnabled || !auth) {
      setAuthError('Firebase is required for account signup. Please check the project configuration and try again.')
      setAuthBusy(false)
      return
    }

    try {
      const credential = await createUserWithEmailAndPassword(auth, formData.email, formData.password)
      const profilePayload = {
        ...buildProfilePayload(formData, credential.user.email || formData.email),
        createdAt: new Date().toISOString(),
      }

      await setDoc(doc(db, 'users', credential.user.uid), profilePayload)
      setActiveTab('dashboard')
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error))
      setAuthBusy(false)
      if (error?.code === 'auth/email-already-in-use') {
        setAuthMode('login')
      }
    }
  }

  async function handleLogin(email, password) {
    setAuthBusy(true)
    setAuthError('')

    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setAuthError('Please enter a valid email address.')
      setAuthBusy(false)
      return
    }

    if (!password.trim()) {
      setAuthError('Please enter your password.')
      setAuthBusy(false)
      return
    }

    if (!firebaseEnabled || !auth) {
      setAuthError('Firebase is required for login. Please check the project configuration and try again.')
      setAuthBusy(false)
      return
    }

    try {
      await signInWithEmailAndPassword(auth, email, password)
      setActiveTab('dashboard')
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error))
      setAuthBusy(false)
    }
  }

  async function handleLogout() {
    setAuthBusy(true)
    setAuthError('')

    if (!firebaseEnabled || !auth) {
      setAuthError('Firebase is required for logout. Please check the project configuration and try again.')
      setAuthBusy(false)
      return
    }

    try {
      await signOut(auth)
      setAuthMode('login')
    } catch {
      setAuthError('Logout failed. Please try again.')
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleSaveProfile(updatedProfile) {
    if (!currentUser) {
      return {
        ok: false,
        message: 'No logged-in user found.',
      }
    }

    const safeProfile = {
      ...updatedProfile,
      email: currentUser.email,
    }

    const validationError = validateProfileForm(safeProfile, { requireEmail: false })
    if (validationError) {
      return {
        ok: false,
        message: validationError,
      }
    }

    updateCurrentUser((user) => ({
      ...user,
      ...safeProfile,
    }))

    if (!firebaseEnabled || !db) {
      return {
        ok: true,
        message: 'Profile saved locally on this device.',
      }
    }

    try {
      await setDoc(
        doc(db, 'users', currentUser.id),
        {
          ...buildProfilePayload(safeProfile, currentUser.email),
          updatedAt: new Date().toISOString(),
        },
        { merge: true },
      )

      return {
        ok: true,
        message: 'Profile saved to Firebase.',
      }
    } catch {
      return {
        ok: false,
        message: 'Profile updated on this device, but Firebase sync failed.',
      }
    }
  }

  async function handleSaveWorkout(workoutInput) {
    if (!currentUser) {
      return {
        ok: false,
        message: 'No logged-in user found.',
      }
    }

    const nextLoginDates = currentUser.loginDates.includes(todayKey) ? currentUser.loginDates : [...currentUser.loginDates, todayKey]

    updateCurrentUser((user) => ({
      ...user,
      workouts: [workoutInput, ...user.workouts],
      loginDates: nextLoginDates,
    }))

    if (!firebaseEnabled || !db) {
      return {
        ok: true,
        message: 'Workout saved locally on this device.',
      }
    }

    try {
      await Promise.all([
        setDoc(doc(db, 'users', currentUser.id, 'workouts', workoutInput.id), workoutInput),
        setDoc(
          doc(db, 'users', currentUser.id),
          {
            loginDates: nextLoginDates,
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        ),
      ])

      return {
        ok: true,
        message: 'Workout saved to Firebase.',
      }
    } catch {
      return {
        ok: false,
        message: 'Workout saved on this device, but Firebase sync failed.',
      }
    }
  }

  async function handleMealSubmit(message) {
    if (!currentUser || !message.trim()) {
      return
    }

    const userMessage = {
      id: makeId('meal-message'),
      role: 'user',
      text: message,
    }

    const meal = createMealFromMessage(message)
    meal.date = todayKey
    const nextLoginDates = currentUser.loginDates.includes(todayKey) ? currentUser.loginDates : [...currentUser.loginDates, todayKey]

    updateCurrentUser((user) => ({
      ...user,
      meals: [meal, ...user.meals],
      loginDates: nextLoginDates,
    }))

    const refreshedUser = {
      ...currentUser,
      meals: [meal, ...currentUser.meals],
    }
    const todaySummary = getDailySummary(refreshedUser, todayKey)
    const assistantMessage = {
      id: makeId('meal-message'),
      role: 'assistant',
      text: buildMealReply(currentUser, meal, todaySummary),
    }

    setMealMessages((currentMessages) => [...currentMessages, userMessage, assistantMessage])

    if (!firebaseEnabled || !db) {
      return
    }

    try {
      await Promise.all([
        setDoc(doc(db, 'users', currentUser.id, 'meals', meal.id), meal),
        setDoc(
          doc(db, 'users', currentUser.id),
          {
            loginDates: nextLoginDates,
            updatedAt: new Date().toISOString(),
          },
          { merge: true },
        ),
      ])
    } catch {
      setMealMessages((currentMessages) => [
        ...currentMessages,
        {
          id: makeId('meal-message'),
          role: 'assistant',
          text: 'Meal was added on this device, but Firebase sync failed. We can try again after refresh.',
        },
      ])
    }
  }

  function handleChatbotSubmit(message) {
    if (!currentUser || !message.trim()) {
      return
    }

    const userMessage = {
      id: makeId('chat-message'),
      role: 'user',
      text: message,
    }
    const assistantMessage = {
      id: makeId('chat-message'),
      role: 'assistant',
      text: buildChatbotReply(message, currentUser),
    }

    setChatbotMessages((currentMessages) => [...currentMessages, userMessage, assistantMessage])
  }

  if (!authReady) {
    return <AuthLoadingScreen />
  }

  if (!currentUser) {
    return (
      <AuthScreen
        authError={authError}
        isBusy={authBusy}
        mode={authMode}
        onLogin={handleLogin}
        onModeChange={setAuthMode}
        onSignup={handleSignup}
      />
    )
  }

  const todaySummary = getDailySummary(currentUser, todayKey)
  const weeklyCalories = buildWeeklyCalories(currentUser, todayKey)
  const exerciseSplit = buildExerciseSplit(currentUser)
  const insight = buildActivityInsight(currentUser, todaySummary)
  const momentum = buildMomentumStats(currentUser, todayKey)
  const blueprint = buildCoachBlueprint(currentUser, todaySummary)
  const mealFocus = buildMealFocus(currentUser, todaySummary)
  const quickStartPlan = buildQuickStartPlan(currentUser, todaySummary, momentum)
  const mealPresets = buildMealPresets(currentUser, todaySummary)

  return (
    <div className={`app-shell ${activeTab === 'exercise' ? 'exercise-shell' : ''}`}>
      {activeTab !== 'exercise' ? (
        <header className="page-top">
          <div>
            <p className="page-kicker">{activeTab === 'dashboard' ? getGreeting() : 'FitBuddy AI'}</p>
            <h1 className="page-title">
              {activeTab === 'dashboard'
                ? `${getGreeting()}, ${currentUser.fullName.split(' ')[0]}`
                : tabs.find((tab) => tab.id === activeTab)?.label}
            </h1>
          </div>
          <div className="header-chip">
            <CalendarIcon size={18} />
            <span>{format(new Date(), 'dd MMM yyyy')}</span>
          </div>
        </header>
      ) : null}

      {activeTab !== 'exercise' ? (
        <nav className="top-tabs" aria-label="Main sections">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`tab-button ${activeTab === tab.id ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      ) : null}

      <main className={`content-area ${activeTab === 'exercise' ? 'exercise-content-area' : ''}`}>
        {activeTab === 'dashboard' ? (
          <DashboardTab
            blueprint={blueprint}
            currentUser={currentUser}
            exerciseSplit={exerciseSplit}
            insight={insight}
            momentum={momentum}
            quickStartPlan={quickStartPlan}
            todaySummary={todaySummary}
            weeklyCalories={weeklyCalories}
            onGoToExercise={() => setActiveTab('exercise')}
            onGoToCalendar={() => setActiveTab('calendar')}
            onGoToMeal={() => setActiveTab('meal')}
          />
        ) : null}

        {activeTab === 'calendar' ? <CalendarTab currentUser={currentUser} /> : null}

        {activeTab === 'exercise' ? (
          <Suspense fallback={<ExerciseLoadingFallback />}>
            <LazyExerciseTab onExit={() => setActiveTab('dashboard')} onSaveWorkout={handleSaveWorkout} />
          </Suspense>
        ) : null}

        {activeTab === 'meal' ? (
          <MealTab
            currentUser={currentUser}
            insight={insight}
            mealFocus={mealFocus}
            messages={mealMessages}
            mealPresets={mealPresets}
            onQuickMessage={handleMealSubmit}
            onSubmit={handleMealSubmit}
            todaySummary={todaySummary}
          />
        ) : null}

        {activeTab === 'profile' ? (
          <ProfileTab
            currentUser={currentUser}
            momentum={momentum}
            onLogout={handleLogout}
            onSaveProfile={handleSaveProfile}
          />
        ) : null}
      </main>

      {activeTab !== 'exercise' ? (
        <ChatbotWidget
          isOpen={chatbotOpen}
          messages={chatbotMessages}
          onSubmit={handleChatbotSubmit}
          onToggle={() => setChatbotOpen((open) => !open)}
        />
      ) : null}
    </div>
  )
}

function AuthLoadingScreen() {
  return (
    <div className="auth-shell">
      <div className="auth-hero">
        <div className="auth-brand">FITBUDDY AI</div>
        <h1 className="auth-title">Connecting your web app to Firebase.</h1>
        <p className="auth-copy">Please wait while we check the current login session.</p>
      </div>

      <div className="auth-card">
        <div className="glass-card">
          <p className="eyebrow">Loading</p>
          <h3>Checking your account...</h3>
          <p className="hero-copy">This should take only a moment.</p>
        </div>
      </div>
    </div>
  )
}

function ExerciseLoadingFallback() {
  return (
    <section className="exercise-screen is-idle">
      <div className="exercise-state-overlay">
        <div className="exercise-summary-card glass-overlay">
          <p className="eyebrow">Workout Studio</p>
          <h2>Loading camera tools...</h2>
          <p className="exercise-state-copy">Preparing FitBuddy&apos;s live coaching experience.</p>
        </div>
      </div>
    </section>
  )
}

function AuthScreen({ mode, onModeChange, onSignup, onLogin, authError, isBusy }) {
  const [showAuthPanel, setShowAuthPanel] = useState(false)
  const [showSignupPassword, setShowSignupPassword] = useState(false)
  const [showLoginPassword, setShowLoginPassword] = useState(false)
  const [signUpForm, setSignUpForm] = useState({
    fullName: '',
    email: '',
    password: '',
    age: '',
    gender: 'Male',
    height: '',
    weight: '',
    goal: 'Lose Weight',
    activityLevel: 'Beginner',
  })
  const [loginForm, setLoginForm] = useState({
    email: '',
    password: '',
  })

  return (
    showAuthPanel ? (
      <div className="auth-shell auth-shell-panel">
        <div className="auth-hero auth-hero-panel">
          <div className="auth-panel-copy">
            <div className="auth-brand auth-brand-panel">
              <span className="auth-brand-main">fitbuddy</span>
              <span className="auth-brand-ai">ai</span>
            </div>
            <p className="auth-tagline auth-tagline-panel">Smarter motion, better habits</p>
            <p className="auth-copy">
              Create your account or log in to continue with workouts, meal tracking, and progress history.
            </p>
          </div>

          <div className="auth-stat-grid">
            <article className="auth-stat-card">
              <strong>Live pose coach</strong>
              <span>Real-time rep and form feedback from the camera workout mode.</span>
            </article>
            <article className="auth-stat-card">
              <strong>Daily AI blueprint</strong>
              <span>Personalized training, fuel, and recovery guidance for the day.</span>
            </article>
            <article className="auth-stat-card">
              <strong>Progress memory</strong>
              <span>Charts, streaks, calendar history, and meal logs that stay in sync.</span>
            </article>
          </div>
        </div>

        <div className="auth-card">
          <div className="auth-toggle">
            <button
              type="button"
              className={mode === 'signup' ? 'is-active' : ''}
              onClick={() => onModeChange('signup')}
              disabled={isBusy}
            >
              Sign Up
            </button>
            <button
              type="button"
              className={mode === 'login' ? 'is-active' : ''}
              onClick={() => onModeChange('login')}
              disabled={isBusy}
            >
              Login
            </button>
          </div>

          {authError ? <p className="auth-error">{authError}</p> : null}

          {mode === 'signup' ? (
            <form
              className="auth-form auth-form-grid"
              onSubmit={(event) => {
                event.preventDefault()
                onSignup(signUpForm)
              }}
            >
              <label>
                Full Name
                <input
                  value={signUpForm.fullName}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, fullName: event.target.value }))}
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={signUpForm.email}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, email: event.target.value }))}
                />
              </label>
              <label>
                Password
                <div className="password-field">
                  <input
                    type={showSignupPassword ? 'text' : 'password'}
                    value={signUpForm.password}
                    onChange={(event) => setSignUpForm((form) => ({ ...form, password: event.target.value }))}
                    disabled={isBusy}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showSignupPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowSignupPassword((value) => !value)}
                    disabled={isBusy}
                  >
                    {showSignupPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <label>
                Age
                <input
                  value={signUpForm.age}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, age: event.target.value }))}
                />
              </label>
              <label>
                Gender
                <select
                  value={signUpForm.gender}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, gender: event.target.value }))}
                >
                  <option>Male</option>
                  <option>Female</option>
                  <option>Other</option>
                </select>
              </label>
              <label>
                Height (cm)
                <input
                  value={signUpForm.height}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, height: event.target.value }))}
                />
              </label>
              <label>
                Weight (kg)
                <input
                  value={signUpForm.weight}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, weight: event.target.value }))}
                />
              </label>
              <label>
                Goal
                <select
                  value={signUpForm.goal}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, goal: event.target.value }))}
                >
                  <option>Lose Weight</option>
                  <option>Maintain Fitness</option>
                  <option>Gain Muscle</option>
                </select>
              </label>
              <label>
                Activity Level
                <select
                  value={signUpForm.activityLevel}
                  onChange={(event) => setSignUpForm((form) => ({ ...form, activityLevel: event.target.value }))}
                >
                  <option>Beginner</option>
                  <option>Intermediate</option>
                  <option>Advanced</option>
                </select>
              </label>
              <button type="submit" className="primary-button wide-button">
                {isBusy ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>
          ) : (
            <form
              className="auth-form"
              onSubmit={(event) => {
                event.preventDefault()
                onLogin(loginForm.email, loginForm.password)
              }}
            >
              <label>
                Email
                <input
                  type="email"
                  value={loginForm.email}
                  onChange={(event) => setLoginForm((form) => ({ ...form, email: event.target.value }))}
                  disabled={isBusy}
                />
              </label>
              <label>
                Password
                <div className="password-field">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    value={loginForm.password}
                    onChange={(event) => setLoginForm((form) => ({ ...form, password: event.target.value }))}
                    disabled={isBusy}
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowLoginPassword((value) => !value)}
                    disabled={isBusy}
                  >
                    {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <button type="submit" className="primary-button wide-button">
                {isBusy ? 'Logging In...' : 'Login'}
              </button>
            </form>
          )}
        </div>
      </div>
    ) : (
      <section className="intro-shell">
        <div className="intro-ambient intro-ambient-one"></div>
        <div className="intro-ambient intro-ambient-two"></div>
        <div className="intro-ambient intro-ambient-three"></div>
        <div className="intro-content">
          <div className="auth-brand intro-brand">
            <span className="auth-brand-main">fitbuddy</span>
            <span className="auth-brand-ai">ai</span>
          </div>
          <p className="auth-tagline intro-tagline">Smarter motion, better habits</p>
          <button type="button" className="intro-start-button" onClick={() => setShowAuthPanel(true)}>
            <span>Let&apos;s Start</span>
          </button>
        </div>
      </section>
    )
  )
}

function DashboardTab({
  blueprint,
  currentUser,
  todaySummary,
  weeklyCalories,
  exerciseSplit,
  insight,
  momentum,
  quickStartPlan,
  onGoToExercise,
  onGoToMeal,
  onGoToCalendar,
}) {
  const chartCalories = [
    { name: 'Consumed', value: Math.max(todaySummary.caloriesConsumed, 1), color: '#B896FF' },
    { name: 'Burned', value: Math.max(todaySummary.caloriesBurned, 1), color: '#6EC8FF' },
  ]
  const hasCalorieData = todaySummary.caloriesConsumed > 0 || todaySummary.caloriesBurned > 0
  const goalCompletion = Math.min(100, Math.round((todaySummary.caloriesBurned / Math.max(blueprint.target, 1)) * 100))
  const balanceLabel =
    blueprint.calorieBalance > 0
      ? `+${blueprint.calorieBalance} kcal`
      : blueprint.calorieBalance < 0
        ? `${blueprint.calorieBalance} kcal`
        : '0 kcal'
  const actionHandlers = {
    calendar: onGoToCalendar,
    exercise: onGoToExercise,
    meal: onGoToMeal,
  }

  return (
    <div className="dashboard-grid">
      <section className="glass-card hero-card dashboard-hero-card">
        <div className="hero-copy-column">
          <p className="eyebrow">Today Status</p>
          <h2>{blueprint.headline}</h2>
          <p className="hero-copy">{blueprint.detail}</p>

          <div className="hero-signal-row">
            <span className="hero-signal-pill">
              <Sparkles size={16} />
              {blueprint.readiness}
            </span>
            <span className="hero-signal-pill">
              <Target size={16} />
              {goalCompletion}% of burn goal
            </span>
            <span className="hero-signal-pill">
              <Trophy size={16} />
              {momentum.streak} day streak
            </span>
          </div>
        </div>

        <div className="hero-side-column">
          <div className="hero-metrics hero-metrics-expanded">
            <div>
              <span>{todaySummary.caloriesBurned}</span>
              <p>Calories Burned</p>
            </div>
            <div>
              <span>{todaySummary.caloriesConsumed}</span>
              <p>Calories Consumed</p>
            </div>
            <div>
              <span>{blueprint.sessionMinutes}m</span>
              <p>Suggested Session</p>
            </div>
            <div>
              <span>{momentum.bestForm || '--'}</span>
              <p>Best Form Score</p>
            </div>
          </div>

          <div className="hero-progress-card">
            <div className="hero-progress-header">
              <strong>Daily burn target</strong>
              <span>{todaySummary.caloriesBurned} / {calculateWorkoutTarget(currentUser)} kcal</span>
            </div>
            <div className="hero-progress-track" aria-hidden="true">
              <div className="hero-progress-fill" style={{ width: `${goalCompletion}%` }}></div>
            </div>
            <p className="hero-progress-copy">{blueprint.recoveryTrack}</p>
          </div>

          <div className="hero-actions">
            <button type="button" className="primary-button" onClick={onGoToExercise}>
              Start Workout
            </button>
            <button type="button" className="secondary-button" onClick={onGoToMeal}>
              Log Meal
            </button>
            <button type="button" className="secondary-button" onClick={onGoToCalendar}>
              View Calendar
            </button>
          </div>
        </div>
      </section>

      <section className="glass-card dashboard-blueprint-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">AI Blueprint</p>
            <h3>How to win the rest of today</h3>
          </div>
          <Brain size={22} />
        </div>
        <div className="blueprint-grid">
          <article className="blueprint-tile">
            <span>Training focus</span>
            <strong>{insight.suggestedExercise}</strong>
            <p>{insight.message}</p>
          </article>
          <article className="blueprint-tile">
            <span>Fuel direction</span>
            <strong>{balanceLabel}</strong>
            <p>{blueprint.fuelTrack}</p>
          </article>
          <article className="blueprint-tile">
            <span>Recovery note</span>
            <strong>{blueprint.readiness}</strong>
            <p>{blueprint.recoveryTrack}</p>
          </article>
          <article className="blueprint-tile">
            <span>Target snapshot</span>
            <strong>{goalCompletion}% complete</strong>
            <p>
              You have burned {todaySummary.caloriesBurned} of {calculateWorkoutTarget(currentUser)} kcal today.
              Keep the next block focused and efficient.
            </p>
          </article>
        </div>
      </section>

      <section className="glass-card dashboard-action-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Easy Mode</p>
            <h3>Your no-stress action plan</h3>
          </div>
          <Sparkles size={22} />
        </div>
        <div className="action-plan-grid">
          {quickStartPlan.map((item) => (
            <article key={item.label} className="action-plan-tile">
              <strong>{item.label}</strong>
              <p>{item.description}</p>
              <button
                type="button"
                className="secondary-button"
                onClick={() => actionHandlers[item.target]?.()}
              >
                Open
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="glass-card dashboard-momentum-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Momentum Board</p>
            <h3>Progress that feels alive</h3>
          </div>
          <Flame size={22} />
        </div>
        <div className="momentum-stack">
          <article className="momentum-item">
            <span>7-day adherence</span>
            <strong>{momentum.adherenceRate}%</strong>
            <p>{momentum.workoutDays} workout days this week</p>
          </article>
          <article className="momentum-item">
            <span>Favorite movement</span>
            <strong>{momentum.dominantExercise}</strong>
            <p>{momentum.weeklySessions} sessions across the last 7 days</p>
          </article>
          <article className="momentum-item">
            <span>Total training time</span>
            <strong>{momentum.totalMinutes} min</strong>
            <p>{momentum.weeklyBurned} kcal burned this week</p>
          </article>
        </div>
      </section>

      <section className="glass-card chart-card dashboard-calorie-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Calories</p>
            <h3>Consumed vs Burned</h3>
          </div>
          <UtensilsCrossed size={20} />
        </div>
        {hasCalorieData ? (
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={chartCalories} dataKey="value" innerRadius={60} outerRadius={90} paddingAngle={5}>
                {chartCalories.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="empty-state-block chart-empty-state">
            <h4>No calorie data yet</h4>
            <p>Log a meal or finish a workout to unlock this chart with real daily numbers.</p>
          </div>
        )}
      </section>

      <section className="glass-card chart-card wide-card dashboard-trend-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Weekly Activity</p>
            <h3>Calories trend</h3>
          </div>
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <LineChart data={weeklyCalories}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(13, 11, 63, 0.08)" />
            <XAxis dataKey="label" stroke="#7B7E8F" />
            <YAxis stroke="#7B7E8F" />
            <Tooltip />
            <Line dataKey="consumed" stroke="#B896FF" strokeWidth={3} />
            <Line dataKey="burned" stroke="#2E6BFF" strokeWidth={3} />
          </LineChart>
        </ResponsiveContainer>
      </section>

      <section className="glass-card chart-card dashboard-recent-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Workout Logs</p>
            <h3>Recent activity</h3>
          </div>
        </div>
        <div className="recent-list">
          {currentUser.workouts.slice(0, 4).map((workout) => (
            <article key={workout.id} className="recent-item">
              <div>
                <strong>{workout.exerciseType}</strong>
                <p>{format(parseISO(workout.startTime), 'dd MMM, hh:mm a')}</p>
              </div>
              <div>
                <strong>{workout.caloriesBurned} kcal</strong>
                <p>{workout.totalReps > 0 ? `${workout.totalReps} reps` : `${workout.holdTime} sec hold`}</p>
              </div>
            </article>
          ))}
          {currentUser.workouts.length === 0 ? <p className="empty-copy">Your recent workouts will appear here.</p> : null}
        </div>
      </section>

      <section className="glass-card chart-card dashboard-distribution-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Exercise Mix</p>
            <h3>Workout distribution</h3>
          </div>
          <Activity size={20} />
        </div>
        {exerciseSplit.length > 0 ? (
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={exerciseSplit}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(13, 11, 63, 0.08)" />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#7B7E8F" />
              <YAxis stroke="#7B7E8F" allowDecimals={false} />
              <Tooltip />
              <Bar dataKey="value" radius={[14, 14, 0, 0]}>
                {exerciseSplit.map((entry) => (
                  <Cell key={entry.name} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <p className="empty-copy">Once you start workouts, the chart will show which exercises you use most.</p>
        )}
      </section>
    </div>
  )
}

function CalendarTab({ currentUser }) {
  const today = new Date()
  const todayKey = getTodayKey(today)
  const [isOpen, setIsOpen] = useState(false)
  const [visibleMonth, setVisibleMonth] = useState(today)
  const [selectedDate, setSelectedDate] = useState(todayKey)

  const monthDays = getMonthDays(visibleMonth)
  const selectedSummary = getDailySummary(currentUser, selectedDate)
  const dailyWorkoutGroups = buildDailyWorkoutGroups(selectedSummary.workouts)
  const totalDailyReps = selectedSummary.workouts.reduce((sum, workout) => sum + (workout.totalReps || 0), 0)
  const totalDailyHold = selectedSummary.workouts.reduce((sum, workout) => sum + (workout.holdTime || 0), 0)
  const selectedStatus = getStatusForDate(currentUser, selectedDate)

  const canMoveForward = isSameMonth(visibleMonth, today)

  return (
    <div className="calendar-grid">
      <section className="glass-card calendar-summary-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Today First</p>
            <h2>{format(parseISO(`${selectedDate}T00:00:00`), 'dd MMM yyyy')}</h2>
          </div>
          <button type="button" className="icon-button" onClick={() => setIsOpen((open) => !open)}>
            <ChevronDown size={20} className={isOpen ? 'rotate' : ''} />
          </button>
        </div>

        <div className="summary-state-row">
          <span className={`status-pill tone-${selectedStatus.tone}`}>{selectedStatus.label}</span>
          <span className="summary-emoji">{getBadgeForDate(currentUser, selectedDate)}</span>
        </div>

        <div className="summary-list compact-summary">
          <div>
            <strong>{selectedSummary.workouts.length}</strong>
            <span>Sessions</span>
          </div>
          <div>
            <strong>{selectedSummary.caloriesBurned}</strong>
            <span>Burned</span>
          </div>
          <div>
            <strong>{selectedSummary.workouts.reduce((sum, workout) => sum + workout.totalReps, 0)}</strong>
            <span>Reps</span>
          </div>
        </div>

        {isOpen ? (
          <div className="calendar-card">
            <div className="calendar-toolbar">
              <button type="button" className="icon-button" onClick={() => setVisibleMonth((month) => subMonths(month, 1))}>
                <ChevronLeft size={20} />
              </button>
              <strong>{format(visibleMonth, 'MMMM yyyy')}</strong>
              <button
                type="button"
                className="icon-button"
                disabled={canMoveForward}
                onClick={() => setVisibleMonth((month) => addMonths(month, 1))}
              >
                <ChevronRight size={20} />
              </button>
            </div>

            <div className="calendar-weekdays">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                <span key={day}>{day}</span>
              ))}
            </div>

            <div className="calendar-days">
              {monthDays.map((day) => {
                const dateKey = format(day, 'yyyy-MM-dd')
                const isFuture = dateKey > todayKey
                const status = getStatusForDate(currentUser, dateKey)
                const badge = getBadgeForDate(currentUser, dateKey)

                return (
                  <button
                    key={dateKey}
                    type="button"
                    disabled={isFuture}
                    className={`calendar-day ${selectedDate === dateKey ? 'is-selected' : ''} ${isFuture ? 'is-future' : ''}`}
                    onClick={() => setSelectedDate(dateKey)}
                  >
                    <span>{format(day, 'dd')}</span>
                    <small>{badge}</small>
                    {status.tone === 'success' ? <i className="day-dot"></i> : null}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </section>

      <section className="glass-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Daily Report</p>
            <h3>{selectedStatus.label}</h3>
          </div>
        </div>

        {dailyWorkoutGroups.length > 0 ? (
          <div className="daily-report-stack">
            <section className="daily-report-section">
              <div className="card-heading daily-section-heading">
                <div>
                  <p className="eyebrow">Day Totals</p>
                  <h4>Everything logged for this date</h4>
                </div>
              </div>
              <div className="summary-list compact-summary">
                <div>
                  <strong>{selectedSummary.workouts.length}</strong>
                  <span>Sessions</span>
                </div>
                <div>
                  <strong>{selectedSummary.caloriesBurned}</strong>
                  <span>Total Burned</span>
                </div>
                <div>
                  <strong>{totalDailyReps > 0 ? totalDailyReps : totalDailyHold}</strong>
                  <span>{totalDailyReps > 0 ? 'Total Reps' : 'Hold Sec'}</span>
                </div>
              </div>
            </section>

            {dailyWorkoutGroups.length > 1 ? (
              <section className="daily-report-section">
                <div className="card-heading daily-section-heading">
                  <div>
                    <p className="eyebrow">Exercise Summary</p>
                    <h4>Grouped by exercise type</h4>
                  </div>
                </div>
                <div className="daily-workout-list">
                  {dailyWorkoutGroups.map((workout) => (
                    <article key={workout.id} className="daily-workout-card">
                      <div className="daily-workout-title">
                        <div>
                          <strong>{workout.exerciseType}</strong>
                          <p>{workout.sessions} session{workout.sessions === 1 ? '' : 's'}</p>
                        </div>
                        <span>{workout.caloriesBurned} kcal</span>
                      </div>
                      <div className="summary-list compact-summary">
                        <div>
                          <strong>{workout.totalReps > 0 ? workout.totalReps : workout.holdTime}</strong>
                          <span>{workout.totalReps > 0 ? 'Reps' : 'Hold Sec'}</span>
                        </div>
                        <div>
                          <strong>{workout.averageFormScore}</strong>
                          <span>Avg Form</span>
                        </div>
                        <div>
                          <strong>{Math.round(workout.duration / 60)} min</strong>
                          <span>Total Time</span>
                        </div>
                      </div>
                      <p className="daily-feedback">{workout.aiFeedbackSummary}</p>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            <section className="daily-report-section">
              <div className="card-heading daily-section-heading">
                <div>
                  <p className="eyebrow">All Sessions</p>
                  <h4>Every workout saved on this date</h4>
                </div>
              </div>
              <div className="daily-workout-list">
                {selectedSummary.workouts.map((workout) => (
                  <article key={workout.id} className="daily-workout-card">
                    <div className="daily-workout-title">
                      <div>
                        <strong>{workout.exerciseType}</strong>
                        <p>{workout.startTime ? format(parseISO(workout.startTime), 'hh:mm a') : 'Saved workout'}</p>
                      </div>
                      <span>{workout.caloriesBurned} kcal</span>
                    </div>
                    <div className="summary-list compact-summary">
                      <div>
                        <strong>{workout.totalReps > 0 ? workout.totalReps : workout.holdTime}</strong>
                        <span>{workout.totalReps > 0 ? 'Reps' : 'Hold Sec'}</span>
                      </div>
                      <div>
                        <strong>{workout.averageFormScore}</strong>
                        <span>Form Score</span>
                      </div>
                      <div>
                        <strong>{Math.max(1, Math.round(workout.duration / 60))} min</strong>
                        <span>Duration</span>
                      </div>
                    </div>
                    <p className="daily-feedback">{workout.aiFeedbackSummary}</p>
                  </article>
                ))}
              </div>
            </section>
          </div>
        ) : (
          <div className="empty-state-block">
            <h4>{selectedStatus.label}</h4>
            <p>
              {selectedStatus.label === 'No Workout Done'
                ? 'The user logged into the app on this date but did not complete a workout session.'
                : 'No login record exists for this date, so the app marks it as not started.'}
            </p>
          </div>
        )}
      </section>
    </div>
  )
}

function MealTab({ currentUser, messages, mealFocus, mealPresets, onQuickMessage, onSubmit, todaySummary, insight }) {
  const [draft, setDraft] = useState('')
  const balance = todaySummary.caloriesConsumed - todaySummary.caloriesBurned
  const canSubmitDraft = draft.trim().length > 0

  return (
    <div className="meal-grid">
      <section className="glass-card meal-hero-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Today’s Intake</p>
            <h3>{todaySummary.caloriesConsumed} kcal logged</h3>
          </div>
          <UtensilsCrossed size={20} />
        </div>
        <div className="summary-list compact-summary">
          <div>
            <strong>{currentUser.meals.filter((meal) => meal.date === getTodayKey()).length}</strong>
            <span>Meals Today</span>
          </div>
          <div>
            <strong>{todaySummary.caloriesBurned}</strong>
            <span>Burned</span>
          </div>
          <div>
            <strong>{insight.suggestedExercise}</strong>
            <span>Suggested</span>
          </div>
        </div>
        <div className="meal-focus-strip">
          <div>
            <span>Calorie balance</span>
            <strong>{balance > 0 ? `+${balance}` : balance} kcal</strong>
          </div>
          <div>
            <span>{mealFocus.headline}</span>
            <p>{mealFocus.note}</p>
          </div>
        </div>
      </section>

      <section className="glass-card meal-chat-card">
        <div className="chat-stream">
          {messages.map((message) => (
            <div key={message.id} className={`chat-bubble ${message.role === 'assistant' ? 'assistant' : 'user'}`}>
              {message.text}
            </div>
          ))}
        </div>

        <div className="quick-chip-row">
          {mealPresets.map((message) => (
            <button key={message} type="button" className="quick-chip" onClick={() => onQuickMessage(message)}>
              {message}
            </button>
          ))}
        </div>

        <form
          className="chat-composer"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmit(draft)
            setDraft('')
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Example: Breakfast oats and banana 320"
          />
          <button type="submit" className="primary-icon-button" disabled={!canSubmitDraft}>
            <Send size={18} />
          </button>
        </form>
      </section>

      <section className="glass-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Today’s Meal Logs</p>
            <h3>Recent entries</h3>
          </div>
        </div>

        <div className="recent-list">
          {currentUser.meals.slice(0, 5).map((meal) => (
            <article key={meal.id} className="recent-item">
              <div>
                <strong>{meal.mealType}</strong>
                <p>{meal.message}</p>
              </div>
              <div>
                <strong>{meal.calories} kcal</strong>
                <p>{format(parseISO(meal.createdAt), 'hh:mm a')}</p>
              </div>
            </article>
          ))}
          {currentUser.meals.length === 0 ? <p className="empty-copy">Meal logs will appear here after your first entry.</p> : null}
        </div>
      </section>
    </div>
  )
}

function ProfileTab({ currentUser, momentum, onSaveProfile, onLogout }) {
  const firstName = currentUser.fullName.split(' ')[0] || currentUser.fullName
  const levelLabel =
    currentUser.activityLevel === 'Beginner'
      ? 'Foundation phase'
      : currentUser.activityLevel === 'Intermediate'
        ? 'Progress phase'
        : 'Performance phase'
  const weeklyFocusCopy =
    momentum.weeklySessions > 0
      ? `${momentum.weeklySessions} sessions tracked in the last 7 days with ${momentum.totalMinutes} total training minutes.`
      : 'No session logged yet this week. Start one short workout to build momentum.'
  const recoveryDays = Math.max(0, 7 - momentum.activeDays)
  const nextStepTitle =
    momentum.weeklySessions >= 4 ? 'Protect recovery quality' : 'Build the next layer'
  const nextStepCopy =
    momentum.weeklySessions >= 4
      ? `You already trained well this week. Use the next ${recoveryDays || 1} day${recoveryDays === 1 ? '' : 's'} for cleaner recovery, mobility, and sleep.`
      : `Aim for ${Math.max(1, 4 - momentum.weeklySessions)} more focused session${Math.max(1, 4 - momentum.weeklySessions) === 1 ? '' : 's'} this week to strengthen consistency without rushing.`

  const [form, setForm] = useState({
    fullName: currentUser.fullName,
    email: currentUser.email,
    age: currentUser.age,
    gender: currentUser.gender,
    height: currentUser.height,
    weight: currentUser.weight,
    goal: currentUser.goal,
    activityLevel: currentUser.activityLevel,
  })
  const [savedNotice, setSavedNotice] = useState('')
  const [savedNoticeTone, setSavedNoticeTone] = useState('success')

  useEffect(() => {
    setForm({
      fullName: currentUser.fullName,
      email: currentUser.email,
      age: currentUser.age,
      gender: currentUser.gender,
      height: currentUser.height,
      weight: currentUser.weight,
      goal: currentUser.goal,
      activityLevel: currentUser.activityLevel,
    })
    setSavedNotice('')
    setSavedNoticeTone('success')
  }, [currentUser])

  return (
    <div className="profile-grid">
      <section className="glass-card profile-hero">
        <div className="profile-hero-top">
          <div className="avatar-badge">
            <UserRound size={34} />
          </div>
          <div className="profile-hero-copy">
            <p className="eyebrow">Profile</p>
            <h2>{currentUser.fullName}</h2>
            <p className="hero-copy">
              {currentUser.goal} · {currentUser.activityLevel}
            </p>
          </div>
        </div>

        <div className="profile-focus-band">
          <div>
            <span>Weekly mode</span>
            <strong>{levelLabel}</strong>
          </div>
          <p>{weeklyFocusCopy}</p>
        </div>

        <div className="profile-hero-stats">
          <div>
            <span>{momentum.streak}</span>
            <p>Streak</p>
          </div>
          <div>
            <span>{momentum.bestForm || '--'}</span>
            <p>Best Form</p>
          </div>
          <div>
            <span>{momentum.weeklySessions}</span>
            <p>7-Day Sessions</p>
          </div>
        </div>

        <div className="profile-mini-grid">
          <article className="profile-mini-card">
            <span>Weekly pulse</span>
            <strong>{momentum.activeDays} active day{momentum.activeDays === 1 ? '' : 's'}</strong>
            <p>{momentum.adherenceRate}% adherence with {momentum.weeklyBurned} kcal burned this week.</p>
          </article>
          <article className="profile-mini-card">
            <span>Training volume</span>
            <strong>{momentum.totalMinutes} minutes</strong>
            <p>{momentum.workoutDays} workout day{momentum.workoutDays === 1 ? '' : 's'} logged in the last 7 days.</p>
          </article>
        </div>

        <div className="profile-focus-note">
          <span>Next step</span>
          <strong>{nextStepTitle}</strong>
          <p>
            {firstName}, keep the week simple and repeatable. {nextStepCopy}
          </p>
        </div>
      </section>

      <section className="glass-card">
        <div className="card-heading">
          <div>
            <p className="eyebrow">Personal Details</p>
            <h3>Edit your web profile</h3>
          </div>
        </div>

        <form
          className="profile-form"
          onSubmit={async (event) => {
            event.preventDefault()
            const result = await onSaveProfile(form)
            setSavedNotice(result.message)
            setSavedNoticeTone(result.ok ? 'success' : 'error')
          }}
        >
          <label>
            Full Name
            <input value={form.fullName} onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))} />
          </label>
          <label>
            Email
            <input value={form.email} disabled />
          </label>
          <label>
            Age
            <input value={form.age} onChange={(event) => setForm((current) => ({ ...current, age: event.target.value }))} />
          </label>
          <label>
            Gender
            <select value={form.gender} onChange={(event) => setForm((current) => ({ ...current, gender: event.target.value }))}>
              <option>Male</option>
              <option>Female</option>
              <option>Other</option>
            </select>
          </label>
          <label>
            Height (cm)
            <input value={form.height} onChange={(event) => setForm((current) => ({ ...current, height: event.target.value }))} />
          </label>
          <label>
            Weight (kg)
            <input value={form.weight} onChange={(event) => setForm((current) => ({ ...current, weight: event.target.value }))} />
          </label>
          <label>
            Goal
            <select value={form.goal} onChange={(event) => setForm((current) => ({ ...current, goal: event.target.value }))}>
              <option>Lose Weight</option>
              <option>Maintain Fitness</option>
              <option>Gain Muscle</option>
            </select>
          </label>
          <label>
            Activity Level
            <select value={form.activityLevel} onChange={(event) => setForm((current) => ({ ...current, activityLevel: event.target.value }))}>
              <option>Beginner</option>
              <option>Intermediate</option>
              <option>Advanced</option>
            </select>
          </label>

          <div className="profile-actions">
            <button type="submit" className="primary-button">Save Profile</button>
            <button type="button" className="secondary-button" onClick={onLogout}>Logout</button>
          </div>
        </form>

        <div className="profile-insight-panel">
          <article className="profile-insight-card">
            <span>Current direction</span>
            <strong>{currentUser.goal}</strong>
            <p>{momentum.adherenceRate}% weekly adherence with {momentum.totalMinutes} minutes of total training tracked.</p>
          </article>
          <article className="profile-insight-card">
            <span>Most used exercise</span>
            <strong>{momentum.dominantExercise}</strong>
            <p>{momentum.weeklyBurned} kcal burned in the last 7 days and {momentum.activeDays} active app days.</p>
          </article>
        </div>

        {savedNotice ? <p className={savedNoticeTone === 'success' ? 'camera-success' : 'camera-error'}>{savedNotice}</p> : null}
      </section>
    </div>
  )
}

function ChatbotWidget({ isOpen, onToggle, messages, onSubmit }) {
  const [draft, setDraft] = useState('')
  const canSubmitDraft = draft.trim().length > 0

  return (
    <div className="chatbot-widget">
      {isOpen ? (
        <div className="chatbot-panel">
          <div className="card-heading">
            <div>
              <p className="eyebrow">FitBuddy Helper</p>
              <h3>Quick AI chat</h3>
            </div>
          </div>

          <div className="chat-stream compact-stream">
            {messages.map((message) => (
              <div key={message.id} className={`chat-bubble ${message.role === 'assistant' ? 'assistant' : 'user'}`}>
                {message.text}
              </div>
            ))}
          </div>

          <form
            className="chat-composer"
            onSubmit={(event) => {
              event.preventDefault()
              onSubmit(draft)
              setDraft('')
            }}
          >
            <input value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about calories or exercises" />
            <button type="submit" className="primary-icon-button" disabled={!canSubmitDraft}>
              <Send size={18} />
            </button>
          </form>
        </div>
      ) : null}

      <button type="button" className="chatbot-fab" onClick={onToggle}>
        <MessageCircle size={20} />
      </button>
    </div>
  )
}

export default App
