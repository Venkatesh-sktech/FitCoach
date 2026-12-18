# FitCoach — Agentic AI Fitness Coach CLI

FitCoach is a local-first, responsive web dashboard and simulated CLI terminal powered by a **5-agent fitness architecture** built purely with **HTML5, CSS3, Vanilla JavaScript, and LocalStorage**—no paid API or external framework required.

---

## Project Folder Structure

```text
FitCoach/
│
├── index.html   # 7-view dark dashboard, forms, canvas charts, modal, & CLI terminal UI
├── style.css    # Responsive dark theme with green/blue accents, cards, and animations
├── script.js    # State management, LocalStorage, 5 AI agents, charts, & CLI interpreter
└── README.md    # Architecture, agent workflow, and Windows 11 beginner setup guide
```

---

## 1. Project Architecture

FitCoach uses a modular client-side Model–View–Agent pattern inside `script.js`:

1. **State & Persistence Layer (`LocalStorage`)**: All user profile settings, generated 7-day workout/diet plans, chronological progress logs, and agent execution traces are stored under `fitcoach_agentic_state_v1` in browser `localStorage`.
2. **Multi-Agent Pipeline (`runAgentPipeline`)**: An orchestrator sequentially passes shared context through 5 specialized agents and records a live execution trace.
3. **Presentation Layer (`renderAll`)**: Keeps all 7 dashboard views (Overview, Profile, Weekly Workout, Diet Plan, Progress Tracking, AI Recommendations, and CLI Terminal) synchronized whenever data changes from either the GUI or the CLI.
4. **CLI Interpreter (`executeCliCommand`)**: Parses commands, flags (e.g., `--weight=77.5`), arrow-key history, and interactive prompts (`track-progress`, `reset`).

### Rule-Based Agent Simulation vs. Real LLM-Powered AI Agent
- **Default Mode (Rule-Based Agent Simulation)**: FitCoach runs **100% locally offline** using deterministic sports-science formulas (Mifflin-St Jeor BMR, TDEE, safe calorie floors, allergy filtering, split selection, and threshold-based progress triggers). It is predictable, free, fast, and enforces strict safety guardrails.
- **Optional Hybrid LLM Mode**: Via **Configure Optional AI API** in the sidebar, you can supply an OpenAI-compatible API endpoint and key to append generative natural-language coaching tips alongside the local safety agents. If offline or unconfigured, FitCoach seamlessly falls back to the local simulation.

---

## 2. How the 5 AI Agents Work Together

1. **Goal Analysis Agent (`GoalAnalysisAgent`)**: Reads age, optional gender, height, weight, goal, and weekly training days to compute BMI, BMR, TDEE, water goal, safe daily calorie target, and Protein/Carbs/Fats targets.
2. **Workout Planning Agent (`WorkoutPlanningAgent`)**: Consumes the goal analysis, experience level, available days (`2–6`), and equipment (`bodyweight`, `dumbbells`, `resistance_bands`, `kettlebells`, `full_gym`) to construct a 7-day training and recovery split.
3. **Nutrition Agent (`NutritionAgent`)**: Consumes the calorie/macro targets, food preference (`balanced`, `high_protein`, `vegetarian`, `vegan`, `pescatarian`, `low_carb`), and allergy/restriction filters to generate a 7-day meal schedule.
4. **Progress Monitoring Agent (`ProgressMonitoringAgent`)**: Evaluates recorded check-ins (weight, workout completion, water, steps, energy) to compute adherence %, streaks, weight delta, and detect fatigue or plateaus.
5. **Plan Adjustment Agent (`PlanAdjustmentAgent`)**: Inspects monitoring signals and produces safe, actionable modifications (rebalancing training days, applying a 25% deload, or safely nudging calories within minimum bounds).

---

## 3. How Workout Plans Are Generated

- **Split Selection**: Maps your available weekly days to an appropriate structure (e.g., `3 days` -> Full Body A/B/C; `4 days` -> Upper/Lower x2; `6 days` -> Push/Pull/Legs x2), automatically inserting rest and active recovery days.
- **Goal-Specific Volume & Rest**:
  - *Improve Strength*: 5–7 reps, ~120s rest.
  - *Muscle Gain*: 8–12 reps, ~75s rest.
  - *Weight Loss / Improve Fitness*: 12–15 reps, 45–50s rest.
- **Equipment Adaptation**: Selects exercises matching your exact equipment (`EXERCISE_LIBRARY`) and scales sets by experience level (`beginner`, `intermediate`, `advanced`).

---

## 4. How Diet Plans Are Generated

- **Allergy & Preference Filtering**: Every meal in `MEAL_DATABASE` carries diet compatibility tags and allergen tags (`dairy`, `gluten`, `nut`, `egg`, `soy`, `shellfish`). Custom avoided keywords are also scanned.
- **Safe Fallback**: If strict overlapping restrictions filter out a meal slot, FitCoach generates an allergy-safe custom bowl template rather than failing or recommending restricted foods.
- **Proportional Scaling**: Daily Breakfast, Lunch, Evening Snacks, and Dinner portions are scaled to align closely with your Goal Analysis calorie target.

---

## 5. How Progress Tracking Works

- Users log **Date**, **Current Weight (kg)**, **Workout Status** (`completed`, `partial`, `missed`, `rest`), **Water Intake (L)**, **Daily Activity (Steps)**, **Energy Level (1–10)**, and **Notes** via either the **Progress Tracking** form or the CLI (`track-progress`).
- Logs are stored chronologically in `LocalStorage`, rendered in a history table, summarized with animated progress bars (Adherence, Hydration, Energy, Steps), and plotted on two HTML5 `<canvas>` charts (**Weight Trend** and **Energy & Hydration**).

---

## 6. How Automatic Plan Adjustments Work

The **Plan Adjustment Agent** continuously evaluates safety-bounded rules:
- **Missed Workouts (`>= 2` recent misses or `< 65%` adherence)**: Recommends consolidating your weekly schedule (e.g., 4 days -> 3 days) to rebuild consistency.
- **Low Energy (`recent avg <= 4.5 / 10`)**: Recommends a **25% deload** in working sets plus sleep and hydration recovery.
- **Progress Stagnation (`>= 6 days` span with flat weight trend)**: Safely nudges calories by `-150 kcal` (never below the `1250/1450 kcal` safety floor) for weight loss or `+150 kcal` for muscle gain.
- **Completed Workouts (`>= 85%` adherence + good energy)**: Updates streaks and flags readiness for safe progressive overload.

Click **Apply Recommended Adjustment** in the dashboard (or run `adjust-plan --apply` in the CLI) to apply changes directly to your active schedule and meal plan.

---

## 7. How to Run Locally in Windows 11 (Beginner Step-by-Step)

You can run FitCoach in **two easy ways**—no Node.js, Python, or React installation is required for Option A.

### Option A: Open Directly in Your Browser (Easiest)
1. Press `Win + E` to open **File Explorer**.
2. Navigate to the `FitCoach` folder (for example: `C:\Users\veera\.antigravity-ide\extensions\fitness project\FitCoach`).
3. Double-click **`index.html`**.
4. It will open in Microsoft Edge or Google Chrome and work immediately offline.
5. Click **Load Demo Data** in the top-right corner to explore a full sample athlete immediately, or fill out **User Profile** to create your own plan.

### Option B: Run With a Local Static Server (Recommended if Using Optional External AI API)
1. Press `Win + S`, type **PowerShell**, and open **Windows PowerShell**.
2. Go to the `FitCoach` folder:
   ```powershell
   cd "C:\Users\veera\.antigravity-ide\extensions\fitness project\FitCoach"
   ```
3. Start Python's built-in web server (if Python 3 is installed):
   ```powershell
   python -m http.server 8080
   ```
4. Open your browser and visit `http://localhost:8080`.
5. To stop the server later, return to PowerShell and press `Ctrl + C`.

---

## CLI Terminal Quick Reference

Open the **CLI Terminal** tab in the sidebar and try:
```text
help
create-plan --goal=weight_loss --days=4 --equipment=dumbbells --diet=high_protein
show-workout
show-workout monday
show-diet
track-progress --weight=79.5 --workout=completed --water=2.8 --activity=8600 --energy=8 --notes="Great energy"
analyze-progress
adjust-plan
adjust-plan --apply
reset
```
