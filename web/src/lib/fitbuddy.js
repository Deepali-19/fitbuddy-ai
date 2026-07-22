import { eachDayOfInterval, endOfMonth, format, startOfMonth, subDays } from 'date-fns'

export const STORAGE_KEY = 'fitbuddy-web-state-v1'

export const tabs = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'exercise', label: 'Exercise' },
  { id: 'meal', label: 'Meal' },
  { id: 'profile', label: 'Profile' },
]

export const exercises = [
  {
    id: 'squat',
    label: 'Squats',
    repMode: 'reps',
    color: '#6EC8FF',
    coachNotes: [
      { posture: 'green', focus: 'knee', text: 'Great squat depth. Keep driving through your heels.' },
      { posture: 'yellow', focus: 'back', text: 'Chest up a little more and keep the spine tall.' },
      { posture: 'red', focus: 'knee', text: 'Your knees are falling inward. Push them outward.' },
    ],
  },
  {
    id: 'pushup',
    label: 'Push-ups',
    repMode: 'reps',
    color: '#B896FF',
    coachNotes: [
      { posture: 'green', focus: 'shoulder', text: 'Nice body line. Lower with control.' },
      { posture: 'yellow', focus: 'hip', text: 'Hips are drifting. Tighten your core.' },
      { posture: 'red', focus: 'shoulder', text: 'Your range is short. Go lower for a full rep.' },
    ],
  },
  {
    id: 'situp',
    label: 'Sit-ups',
    repMode: 'reps',
    color: '#FFB86C',
    coachNotes: [
      { posture: 'green', focus: 'knee', text: 'Good sit-up. Keep the knees bent and curl up with control.' },
      { posture: 'yellow', focus: 'knee', text: 'Keep the knees bent and come a little higher.' },
      { posture: 'red', focus: 'knee', text: 'Bend your knees more and lift your chest toward your thighs.' },
    ],
  },
  {
    id: 'lunge',
    label: 'Lunges',
    repMode: 'reps',
    color: '#7ED7A6',
    coachNotes: [
      { posture: 'green', focus: 'knee', text: 'Good balance. Keep the front knee stacked.' },
      { posture: 'yellow', focus: 'back', text: 'Lean a bit less and keep your torso centered.' },
      { posture: 'red', focus: 'knee', text: 'Front knee is crossing too far forward. Step wider.' },
    ],
  },
  {
    id: 'jumping-jack',
    label: 'Jumping Jacks',
    repMode: 'reps',
    color: '#6F9CFF',
    coachNotes: [
      { posture: 'green', focus: 'shoulder', text: 'Strong full-body rhythm. Keep it going.' },
      { posture: 'yellow', focus: 'ankle', text: 'Open your feet a little wider for cleaner form.' },
      { posture: 'red', focus: 'shoulder', text: 'Raise the arms higher to complete the movement.' },
    ],
  },
  {
    id: 'plank',
    label: 'Plank',
    repMode: 'hold',
    color: '#F58BB3',
    coachNotes: [
      { posture: 'green', focus: 'back', text: 'Great plank line. Breathe and stay steady.' },
      { posture: 'yellow', focus: 'hip', text: 'Lift your hips slightly to level the body.' },
      { posture: 'red', focus: 'back', text: 'Your hips are dropping. Tighten the core now.' },
    ],
  },
]

export const skeletonConnections = [
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 12],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
]

export function getTodayKey(date = new Date()) {
  return format(date, 'yyyy-MM-dd')
}

export function createEmptyState() {
  return {
    users: [],
    currentUserId: null,
  }
}

export function loadStoredState() {
  if (typeof window === 'undefined') {
    return createEmptyState()
  }

  const rawState = window.localStorage.getItem(STORAGE_KEY)
  if (!rawState) {
    return createEmptyState()
  }

  try {
    const parsedState = JSON.parse(rawState)
    return {
      users: parsedState.users || [],
      currentUserId: parsedState.currentUserId || null,
    }
  } catch {
    return createEmptyState()
  }
}

export function saveStoredState(state) {
  if (typeof window === 'undefined') {
    return
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function makeId(prefix) {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`
}

export function calculateWorkoutTarget(profile) {
  const level = (profile.activityLevel || 'Beginner').toLowerCase()
  const goal = (profile.goal || 'Lose Weight').toLowerCase()
  const base = level.includes('advanced') ? 450 : level.includes('intermediate') ? 330 : 240

  if (goal.includes('gain')) {
    return Math.round(base * 0.9)
  }
  if (goal.includes('maintain')) {
    return base
  }
  return Math.round(base * 1.15)
}

export function estimateMealCalories(message) {
  const numberMatch = message.match(/(\d{2,4})/)
  if (numberMatch) {
    return Number(numberMatch[1])
  }

  const lowered = message.toLowerCase()
  const foodMap = [
    ['banana', 105],
    ['apple', 95],
    ['rice', 240],
    ['chapati', 120],
    ['roti', 120],
    ['eggs', 160],
    ['egg', 80],
    ['milk', 130],
    ['oats', 190],
    ['chicken', 260],
    ['paneer', 300],
    ['sandwich', 280],
    ['salad', 150],
    ['shake', 220],
  ]

  const matchedFood = foodMap.find(([name]) => lowered.includes(name))
  return matchedFood ? matchedFood[1] : 220
}

export function createMealFromMessage(message) {
  const lowered = message.toLowerCase()
  const mealType = lowered.includes('breakfast')
    ? 'Breakfast'
    : lowered.includes('lunch')
      ? 'Lunch'
      : lowered.includes('dinner')
        ? 'Dinner'
        : 'Snack'

  return {
    id: makeId('meal'),
    message,
    mealType,
    calories: estimateMealCalories(message),
    createdAt: new Date().toISOString(),
  }
}

export function estimateWorkoutCalories(exerciseId, durationSeconds, reps) {
  const exerciseRates = {
    squat: 8.2,
    pushup: 7.6,
    situp: 6.2,
    lunge: 7.8,
    'jumping-jack': 9.8,
    plank: 4.2,
  }

  const perMinute = exerciseRates[exerciseId] || 6
  const minutes = durationSeconds / 60
  const movementBonus = reps * 0.35
  return Math.round(perMinute * minutes + movementBonus)
}

export function getGreeting(date = new Date()) {
  const hour = date.getHours()
  if (hour < 12) return 'Good Morning'
  if (hour < 17) return 'Good Afternoon'
  return 'Good Evening'
}

export function getExerciseById(exerciseId) {
  return exercises.find((exercise) => exercise.id === exerciseId) || exercises[0]
}

export function formatDuration(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

export function getDailySummary(user, dateKey) {
  const workouts = Array.from(
    user.workouts
      .filter((workout) => workout.date === dateKey)
      .reduce((grouped, workout) => {
        const key = workout.id || `${workout.exerciseType}-${workout.startTime}-${workout.endTime}`
        if (!grouped.has(key)) {
          grouped.set(key, workout)
        }
        return grouped
      }, new Map())
      .values(),
  ).sort((left, right) => (right.startTime || '').localeCompare(left.startTime || ''))
  const meals = user.meals.filter((meal) => meal.date === dateKey)
  const caloriesBurned = workouts.reduce((sum, workout) => sum + workout.caloriesBurned, 0)
  const caloriesConsumed = meals.reduce((sum, meal) => sum + meal.calories, 0)

  return {
    workouts,
    meals,
    caloriesBurned,
    caloriesConsumed,
    didLogin: user.loginDates.includes(dateKey),
  }
}

export function buildDailyWorkoutGroups(workouts) {
  const grouped = workouts.reduce((records, workout) => {
    const key = workout.exerciseType || 'Workout'
    const current = records.get(key) || {
      id: key,
      exerciseType: key,
      sessions: 0,
      caloriesBurned: 0,
      totalReps: 0,
      holdTime: 0,
      duration: 0,
      formScoreSum: 0,
      latestStartTime: workout.startTime || '',
      aiFeedbackSummary: workout.aiFeedbackSummary || '',
    }

    current.sessions += 1
    current.caloriesBurned += workout.caloriesBurned || 0
    current.totalReps += workout.totalReps || 0
    current.holdTime += workout.holdTime || 0
    current.duration += workout.duration || 0
    current.formScoreSum += workout.averageFormScore || 0
    current.aiFeedbackSummary = workout.aiFeedbackSummary || current.aiFeedbackSummary
    current.latestStartTime =
      (workout.startTime || '') > current.latestStartTime ? workout.startTime || current.latestStartTime : current.latestStartTime

    records.set(key, current)
    return records
  }, new Map())

  return Array.from(grouped.values())
    .map((record) => ({
      ...record,
      averageFormScore: Math.round(record.formScoreSum / Math.max(record.sessions, 1)),
    }))
    .sort((left, right) => right.latestStartTime.localeCompare(left.latestStartTime))
}

export function buildWeeklyCalories(user, todayKey) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = subDays(new Date(todayKey), 6 - index)
    const dateKey = format(date, 'yyyy-MM-dd')
    const summary = getDailySummary(user, dateKey)

    return {
      label: format(date, 'EEE'),
      burned: summary.caloriesBurned,
      consumed: summary.caloriesConsumed,
    }
  })
}

function countWorkoutStreak(user, todayKey) {
  const todaySummary = getDailySummary(user, todayKey)
  let cursor = todaySummary.workouts.length > 0 ? new Date(todayKey) : subDays(new Date(todayKey), 1)
  let streak = 0

  for (let index = 0; index < 60; index += 1) {
    const dateKey = format(cursor, 'yyyy-MM-dd')
    const summary = getDailySummary(user, dateKey)
    if (summary.workouts.length === 0) {
      break
    }

    streak += 1
    cursor = subDays(cursor, 1)
  }

  return streak
}

export function buildMomentumStats(user, todayKey) {
  const recentWindow = Array.from({ length: 7 }, (_, index) => {
    const date = subDays(new Date(todayKey), index)
    const dateKey = format(date, 'yyyy-MM-dd')
    return getDailySummary(user, dateKey)
  })

  const weeklySessions = recentWindow.reduce((sum, summary) => sum + summary.workouts.length, 0)
  const workoutDays = recentWindow.filter((summary) => summary.workouts.length > 0).length
  const activeDays = recentWindow.filter((summary) => summary.didLogin).length
  const weeklyBurned = recentWindow.reduce((sum, summary) => sum + summary.caloriesBurned, 0)
  const weeklyConsumed = recentWindow.reduce((sum, summary) => sum + summary.caloriesConsumed, 0)
  const bestForm = user.workouts.reduce((best, workout) => Math.max(best, workout.averageFormScore || 0), 0)
  const totalMinutes = Math.round(user.workouts.reduce((sum, workout) => sum + (workout.duration || 0), 0) / 60)
  const streak = countWorkoutStreak(user, todayKey)

  const exerciseCounts = user.workouts.reduce((grouped, workout) => {
    grouped.set(workout.exerciseType, (grouped.get(workout.exerciseType) || 0) + 1)
    return grouped
  }, new Map())

  const dominantExercise =
    Array.from(exerciseCounts.entries()).sort((left, right) => right[1] - left[1])[0]?.[0] || 'No favorite yet'

  return {
    activeDays,
    adherenceRate: Math.round((workoutDays / 7) * 100),
    bestForm,
    dominantExercise,
    streak,
    totalMinutes,
    weeklyBurned,
    weeklyConsumed,
    weeklySessions,
    workoutDays,
  }
}

export function buildCoachBlueprint(profile, todaySummary) {
  const goal = (profile.goal || 'Maintain Fitness').toLowerCase()
  const level = (profile.activityLevel || 'Beginner').toLowerCase()
  const target = calculateWorkoutTarget(profile)
  const remaining = Math.max(target - todaySummary.caloriesBurned, 0)
  const calorieBalance = todaySummary.caloriesConsumed - todaySummary.caloriesBurned

  let headline = 'Build momentum with a balanced training block'
  let detail = 'Start with compound movements, finish with one short conditioning block, then stretch for recovery.'

  if (goal.includes('lose')) {
    headline = 'Create a clean calorie deficit without overtraining'
    detail = 'Use steady sets, shorter rest periods, and finish with low-impact cardio to keep the day efficient.'
  } else if (goal.includes('gain')) {
    headline = 'Prioritize strength quality and controlled overload'
    detail = 'Bias today toward slower reps, better form, and enough recovery between sets so your output stays high.'
  }

  const readiness =
    todaySummary.workouts.length > 0
      ? 'Recovery mode'
      : level.includes('advanced')
        ? 'High-output ready'
        : level.includes('intermediate')
          ? 'Solid training day'
          : 'Ease into a focused session'

  const sessionMinutes =
    remaining > 220 ? 34 : remaining > 140 ? 26 : remaining > 60 ? 18 : todaySummary.workouts.length > 0 ? 10 : 14

  const fuelTrack =
    calorieBalance > 280
      ? 'Keep the next meal lighter and protein-forward so today stays balanced.'
      : calorieBalance < -120
        ? 'Refuel after training with protein plus a smart carb source to support recovery.'
        : 'Your energy balance is steady. Keep the next meal simple and high quality.'

  const recoveryTrack =
    todaySummary.workouts.length > 0
      ? 'You already trained today, so mobility, water, and sleep quality matter more than extra volume.'
      : 'No session logged yet, which makes this a good time for your main workout while energy is still available.'

  return {
    calorieBalance,
    detail,
    fuelTrack,
    headline,
    readiness,
    recoveryTrack,
    remaining,
    sessionMinutes,
    target,
  }
}

export function buildMealFocus(profile, todaySummary) {
  const goal = (profile.goal || 'Maintain Fitness').toLowerCase()
  const balance = todaySummary.caloriesConsumed - todaySummary.caloriesBurned

  if (goal.includes('lose')) {
    return balance > 220
      ? {
          headline: 'Tighten the next meal',
          note: 'Choose lean protein, fiber, and lighter carbs so the day stays inside your fat-loss target.',
        }
      : {
          headline: 'Stay consistent',
          note: 'You are still in a manageable range. Keep portions calm and avoid turning one snack into a second meal.',
        }
  }

  if (goal.includes('gain')) {
    return balance < 80
      ? {
          headline: 'Fuel the next lift',
          note: 'Add a protein-rich meal with a quality carb source to support muscle gain and recovery.',
        }
      : {
          headline: 'Hold the surplus clean',
          note: 'You have enough intake for growth. Keep the remaining meals high quality rather than just high calorie.',
        }
  }

  return balance > 180
    ? {
        headline: 'Re-balance the evening',
        note: 'Keep the next plate lighter and add a short walk or mobility block to stay near maintenance.',
      }
    : {
        headline: 'Maintain the rhythm',
        note: 'Your intake looks balanced so far. Keep protein steady and stay hydrated through the rest of the day.',
      }
}

export function buildQuickStartPlan(profile, todaySummary, momentum) {
  const blueprint = buildCoachBlueprint(profile, todaySummary)
  const insight = buildActivityInsight(profile, todaySummary)
  const mealFocus = buildMealFocus(profile, todaySummary)

  return [
    {
      description: `Start with ${insight.suggestedExercise} and aim for about ${blueprint.sessionMinutes} focused minutes.`,
      label: 'Start today’s workout',
      target: 'exercise',
    },
    {
      description: mealFocus.note,
      label: mealFocus.headline,
      target: 'meal',
    },
    {
      description:
        momentum.streak > 0
          ? `You are on a ${momentum.streak}-day streak. Keep it alive and review your latest progress.`
          : 'Review your recent activity and build consistency from today forward.',
      label: 'Check your progress',
      target: 'calendar',
    },
  ]
}

export function buildMealPresets(profile, todaySummary) {
  const goal = (profile.goal || 'Maintain Fitness').toLowerCase()
  const caloriesLeft = Math.max(calculateWorkoutTarget(profile) - todaySummary.caloriesBurned, 0)

  if (goal.includes('lose')) {
    return [
      'Breakfast greek yogurt berries 280',
      'Lunch grilled chicken salad 410',
      `Snack apple and protein shake ${caloriesLeft > 160 ? 210 : 170}`,
      'Dinner dal vegetables roti 430',
    ]
  }

  if (goal.includes('gain')) {
    return [
      'Breakfast oats peanut butter banana 520',
      'Lunch rice chicken paneer 690',
      `Post workout shake and banana ${caloriesLeft > 180 ? 340 : 280}`,
      'Dinner eggs potatoes yogurt 560',
    ]
  }

  return [
    'Breakfast oats banana milk 340',
    'Lunch rice dal vegetables 460',
    `Snack nuts fruit yogurt ${caloriesLeft > 140 ? 260 : 220}`,
    'Dinner chicken salad roti 420',
  ]
}

export function buildExerciseSplit(user) {
  const grouped = new Map()

  user.workouts.forEach((workout) => {
    const current = grouped.get(workout.exerciseType) || 0
    grouped.set(workout.exerciseType, current + 1)
  })

  return Array.from(grouped.entries()).map(([exerciseType, count]) => {
    const exercise = exercises.find((item) => item.label === exerciseType)
    return {
      name: exerciseType,
      value: count,
      color: exercise?.color || '#6EC8FF',
    }
  })
}

export function buildActivityInsight(profile, todaySummary) {
  const target = calculateWorkoutTarget(profile)
  const remaining = Math.max(target - todaySummary.caloriesBurned, 0)
  const calorieDifference = todaySummary.caloriesConsumed - todaySummary.caloriesBurned
  const suggestedExercise = calorieDifference > 250 ? 'Jumping Jacks' : calorieDifference > 120 ? 'Squats' : 'Plank'

  if (todaySummary.caloriesBurned >= target) {
    return {
      remaining,
      suggestedExercise: 'Recovery Walk',
      message: 'You already met today’s movement goal. Keep the rest of the day light and recover well.',
    }
  }

  return {
    remaining,
    suggestedExercise,
    message: `You still need about ${remaining} kcal of activity. ${suggestedExercise} is a smart next exercise based on your meals and current effort.`,
  }
}

export function getStatusForDate(user, dateKey) {
  const todayKey = getTodayKey()
  if (dateKey > todayKey) {
    return { label: 'Future', tone: 'future' }
  }

  const summary = getDailySummary(user, dateKey)
  if (summary.workouts.length > 0) {
    return { label: 'Workout Completed', tone: 'success' }
  }
  if (summary.didLogin) {
    return { label: 'No Workout Done', tone: 'warning' }
  }
  return { label: 'Not Started', tone: 'muted' }
}

export function getBadgeForDate(user, dateKey) {
  const summary = getDailySummary(user, dateKey)
  if (summary.workouts.length === 0) {
    return ''
  }

  const burned = summary.caloriesBurned
  const averageForm = Math.round(
    summary.workouts.reduce((sum, workout) => sum + workout.averageFormScore, 0) / summary.workouts.length,
  )

  if (burned >= 360 && averageForm >= 88) {
    return '👑'
  }
  if (burned >= 250) {
    return '🔥'
  }
  return '•'
}

export function getMonthDays(monthDate) {
  return eachDayOfInterval({
    start: startOfMonth(monthDate),
    end: endOfMonth(monthDate),
  })
}

export function buildMealReply(profile, meal, todaySummary) {
  const goal = profile.goal || 'Lose Weight'
  const target = calculateWorkoutTarget(profile)
  const remaining = Math.max(target - todaySummary.caloriesBurned, 0)

  return `Logged ${meal.mealType.toLowerCase()} at about ${meal.calories} kcal. Based on your ${goal.toLowerCase()} goal, you should still aim for about ${remaining} kcal of movement today.`
}

export function buildChatbotReply(message, user) {
  const lowered = message.toLowerCase()
  const latestSummary = getDailySummary(user, getTodayKey())

  if (lowered.includes('calorie')) {
    return `Today you have consumed ${latestSummary.caloriesConsumed} kcal and burned ${latestSummary.caloriesBurned} kcal.`
  }
  if (lowered.includes('plan') || lowered.includes('today')) {
    const blueprint = buildCoachBlueprint(user, latestSummary)
    return `${blueprint.headline}. Aim for about ${blueprint.sessionMinutes} focused minutes next. ${blueprint.fuelTrack}`
  }
  if (lowered.includes('streak') || lowered.includes('progress')) {
    const momentum = buildMomentumStats(user, getTodayKey())
    return `Your current streak is ${momentum.streak} day${momentum.streak === 1 ? '' : 's'}, with ${momentum.weeklySessions} sessions in the last week and a best form score of ${momentum.bestForm}.`
  }
  if (lowered.includes('exercise')) {
    const insight = buildActivityInsight(user, latestSummary)
    return `${insight.suggestedExercise} is your best next move right now. ${insight.message}`
  }
  if (lowered.includes('meal') || lowered.includes('diet')) {
    const mealFocus = buildMealFocus(user, latestSummary)
    return `${mealFocus.headline}. ${mealFocus.note}`
  }

  return 'I can help with calories, exercise suggestions, daily progress, and basic fitness guidance inside FitBuddy AI.'
}

function pointToXY(point) {
  return { x: point.x, y: point.y }
}

function distance(a, b) {
  const dx = a.x - b.x
  const dy = a.y - b.y
  return Math.sqrt(dx * dx + dy * dy)
}

function angleAtPoint(a, b, c) {
  const ab = { x: a.x - b.x, y: a.y - b.y }
  const cb = { x: c.x - b.x, y: c.y - b.y }
  const dot = ab.x * cb.x + ab.y * cb.y
  const magAB = Math.sqrt(ab.x * ab.x + ab.y * ab.y)
  const magCB = Math.sqrt(cb.x * cb.x + cb.y * cb.y)

  if (magAB === 0 || magCB === 0) {
    return 180
  }

  const cosine = Math.max(-1, Math.min(1, dot / (magAB * magCB)))
  return (Math.acos(cosine) * 180) / Math.PI
}

function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  }
}

function clampScore(value) {
  return Math.max(0, Math.min(100, Math.round(value)))
}

function hasPoseLandmarks(landmarks) {
  return Array.isArray(landmarks) && landmarks.length >= 29
}

export function analyzeExercisePose(exerciseId, landmarks) {
  if (!hasPoseLandmarks(landmarks)) {
    return {
      posture: 'yellow',
      focus: 'back',
      text: 'Stand fully inside the camera so FitBuddy can read your posture.',
      stage: 'ready',
      formScore: 50,
      repEvent: false,
    }
  }

  const leftShoulder = pointToXY(landmarks[11])
  const rightShoulder = pointToXY(landmarks[12])
  const leftElbow = pointToXY(landmarks[13])
  const rightElbow = pointToXY(landmarks[14])
  const leftWrist = pointToXY(landmarks[15])
  const rightWrist = pointToXY(landmarks[16])
  const leftHip = pointToXY(landmarks[23])
  const rightHip = pointToXY(landmarks[24])
  const leftKnee = pointToXY(landmarks[25])
  const rightKnee = pointToXY(landmarks[26])
  const leftAnkle = pointToXY(landmarks[27])
  const rightAnkle = pointToXY(landmarks[28])

  const shoulderCenter = midpoint(leftShoulder, rightShoulder)
  const hipCenter = midpoint(leftHip, rightHip)
  const kneeCenter = midpoint(leftKnee, rightKnee)
  const ankleCenter = midpoint(leftAnkle, rightAnkle)

  const leftKneeAngle = angleAtPoint(leftHip, leftKnee, leftAnkle)
  const rightKneeAngle = angleAtPoint(rightHip, rightKnee, rightAnkle)
  const averageKneeAngle = (leftKneeAngle + rightKneeAngle) / 2

  const leftElbowAngle = angleAtPoint(leftShoulder, leftElbow, leftWrist)
  const rightElbowAngle = angleAtPoint(rightShoulder, rightElbow, rightWrist)
  const averageElbowAngle = (leftElbowAngle + rightElbowAngle) / 2

  const torsoAngle = angleAtPoint(shoulderCenter, hipCenter, ankleCenter)
  const shoulderWidth = distance(leftShoulder, rightShoulder)
  const ankleWidth = distance(leftAnkle, rightAnkle)
  const wristWidth = distance(leftWrist, rightWrist)
  if (exerciseId === 'squat') {
    const stage = averageKneeAngle < 115 ? 'down' : 'up'
    if (averageKneeAngle < 90) {
      return {
        posture: 'green',
        focus: 'knee',
        text: 'Great squat depth. Keep driving through your heels.',
        stage,
        formScore: clampScore(95 - Math.abs(torsoAngle - 180)),
      }
    }
    if (averageKneeAngle < 130) {
      return {
        posture: 'yellow',
        focus: 'back',
        text: 'Go a little lower and keep your chest up.',
        stage,
        formScore: clampScore(78 - Math.abs(torsoAngle - 170)),
      }
    }
    return {
      posture: 'red',
      focus: 'knee',
      text: 'You are not going low enough. Bend the knees more.',
      stage,
      formScore: 58,
    }
  }

  if (exerciseId === 'pushup') {
    const stage = averageElbowAngle < 95 ? 'down' : 'up'
    const hipLineDifference = Math.abs(hipCenter.y - kneeCenter.y)

    if (averageElbowAngle < 90 && hipLineDifference < 0.08) {
      return {
        posture: 'green',
        focus: 'shoulder',
        text: 'Nice body line. Lower with control.',
        stage,
        formScore: 91,
      }
    }
    if (hipLineDifference < 0.12) {
      return {
        posture: 'yellow',
        focus: 'hip',
        text: 'Keep the core tighter and lower a bit more.',
        stage,
        formScore: 76,
      }
    }
    return {
      posture: 'red',
      focus: 'hip',
      text: 'Your hips are breaking the body line. Straighten the plank position.',
      stage,
      formScore: 56,
    }
  }

  if (exerciseId === 'situp') {
    const kneesBent = averageKneeAngle < 160
    const kneesStrong = averageKneeAngle < 140
    const shoulderToKneeDistance = distance(shoulderCenter, kneeCenter)
    const torsoCompact = shoulderToKneeDistance < 0.32
    const stage = torsoCompact ? 'up' : 'down'

    if (torsoCompact && kneesStrong) {
      return {
        posture: 'green',
        focus: 'knee',
        text: 'Good sit-up. Keep the knees bent and curl up with control.',
        stage,
        formScore: 89,
      }
    }
    if (kneesBent) {
      return {
        posture: 'yellow',
        focus: 'knee',
        text: 'Keep the knees bent and come a little higher.',
        stage,
        formScore: 73,
      }
    }
    return {
      posture: 'red',
      focus: 'knee',
      text: 'Bend your knees more and lift your chest toward your thighs.',
      stage,
      formScore: 55,
    }
  }

  if (exerciseId === 'lunge') {
    const stage = averageKneeAngle < 125 ? 'down' : 'up'
    const leftLegGap = Math.abs(leftKnee.x - leftAnkle.x)
    const rightLegGap = Math.abs(rightKnee.x - rightAnkle.x)

    if (averageKneeAngle < 110 && leftLegGap < 0.12 && rightLegGap < 0.12) {
      return {
        posture: 'green',
        focus: 'knee',
        text: 'Good lunge depth and balance. Stay steady.',
        stage,
        formScore: 88,
      }
    }
    if (averageKneeAngle < 135) {
      return {
        posture: 'yellow',
        focus: 'back',
        text: 'Try a wider stance and keep the torso more upright.',
        stage,
        formScore: 73,
      }
    }
    return {
      posture: 'red',
      focus: 'knee',
      text: 'Step longer and bend deeper to complete the lunge.',
      stage,
      formScore: 55,
    }
  }

  if (exerciseId === 'jumping-jack') {
    const armsRaised = leftWrist.y < leftShoulder.y && rightWrist.y < rightShoulder.y
    const legsWide = ankleWidth > shoulderWidth * 1.4
    const stage = armsRaised && legsWide ? 'open' : 'closed'

    if (armsRaised && legsWide) {
      return {
        posture: 'green',
        focus: 'shoulder',
        text: 'Strong full-body rhythm. Keep it going.',
        stage,
        formScore: 89,
      }
    }
    if (ankleWidth > shoulderWidth * 1.15 || wristWidth > shoulderWidth * 0.8) {
      return {
        posture: 'yellow',
        focus: 'ankle',
        text: 'Open your arms and feet a little wider.',
        stage,
        formScore: 72,
      }
    }
    return {
      posture: 'red',
      focus: 'shoulder',
      text: 'Raise the arms higher and jump the feet wider.',
      stage,
      formScore: 52,
    }
  }

  const plankHipOffset = Math.abs(hipCenter.y - shoulderCenter.y)
  if (plankHipOffset < 0.05 && torsoAngle > 162) {
    return {
      posture: 'green',
      focus: 'back',
      text: 'Great plank line. Breathe and stay steady.',
      stage: 'hold',
      formScore: 93,
    }
  }
  if (plankHipOffset < 0.1) {
    return {
      posture: 'yellow',
      focus: 'hip',
      text: 'Lift your hips slightly to level the body.',
      stage: 'hold',
      formScore: 76,
    }
  }
  return {
    posture: 'red',
    focus: 'back',
    text: 'Your hips are dropping. Tighten the core now.',
    stage: 'hold',
    formScore: 58,
  }
}
