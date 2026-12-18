/* ============================================================================
   FitCoach — Agentic AI Fitness Coach CLI
   Pure Vanilla JS (ES6+) · LocalStorage Persistence · 5-Agent Architecture
   ============================================================================ */

(() => {
  "use strict";

  const STORAGE_KEY = "fitcoach_agentic_state_v1";
  const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  const GOAL_LABELS = {
    weight_loss: "Weight Loss",
    muscle_gain: "Muscle Gain",
    weight_maintenance: "Weight Maintenance",
    improve_fitness: "Improve Fitness",
    improve_strength: "Improve Strength",
  };

  const EQUIPMENT_LABELS = {
    bodyweight: "Bodyweight Only",
    dumbbells: "Dumbbells & Bench",
    resistance_bands: "Resistance Bands",
    kettlebells: "Kettlebells & Pull-up Bar",
    full_gym: "Full Commercial Gym",
  };

  const FOOD_PREF_LABELS = {
    balanced: "Balanced (Omnivore)",
    high_protein: "High-Protein Omnivore",
    vegetarian: "Vegetarian",
    vegan: "Vegan",
    pescatarian: "Pescatarian",
    low_carb: "Low-Carb / Keto-Friendly",
  };

  // ==========================================================================
  // Application State
  // ==========================================================================
  function createInitialState() {
    return {
      profile: null,
      goalAnalysis: null,
      workoutPlan: [],
      dietPlan: [],
      progressLogs: [],
      agentReport: {
        lastRun: null,
        agents: {},
        monitoring: null,
        adjustments: [],
        trace: [],
        llmAdvice: null,
      },
      apiSettings: {
        mode: "local",
        endpoint: "https://api.openai.com/v1/chat/completions",
        model: "gpt-4o-mini",
        apiKey: "",
      },
      selectedDietDay: 0,
    };
  }

  let state = loadState();
  let cliHistory = [];
  let cliHistoryIndex = -1;
  let cliInteractiveSession = null; // supports interactive track-progress & reset confirm

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createInitialState();
      const parsed = JSON.parse(raw);
      return {
        ...createInitialState(),
        ...parsed,
        agentReport: {
          ...createInitialState().agentReport,
          ...(parsed.agentReport || {}),
        },
        apiSettings: {
          ...createInitialState().apiSettings,
          ...(parsed.apiSettings || {}),
        },
      };
    } catch (err) {
      console.warn("Could not parse LocalStorage state:", err);
      return createInitialState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      showToast("Storage warning: unable to persist data to LocalStorage.", "error");
    }
  }

  // ==========================================================================
  // Utility Helpers
  // ==========================================================================
  function clamp(num, min, max) {
    return Math.min(Math.max(num, min), max);
  }

  function roundTo(num, decimals = 1) {
    const factor = Math.pow(10, decimals);
    return Math.round(num * factor) / factor;
  }

  function getDateISO(dateObj = new Date()) {
    const tzOffset = dateObj.getTimezoneOffset() * 60000;
    return new Date(dateObj.getTime() - tzOffset).toISOString().slice(0, 10);
  }

  function getTodayISO() {
    return getDateISO(new Date());
  }

  function getTodayDayIndex() {
    // JS getDay(): 0=Sun..6=Sat -> map to 0=Mon..6=Sun
    const jsDay = new Date().getDay();
    return jsDay === 0 ? 6 : jsDay - 1;
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showToast(message, type = "success") {
    const container = document.getElementById("toastContainer");
    if (!container) return;
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateY(6px)";
      setTimeout(() => toast.remove(), 240);
    }, 3400);
  }

  // ==========================================================================
  // AGENT 1: Goal Analysis Agent
  // ==========================================================================
  const GoalAnalysisAgent = {
    name: "Goal Analysis Agent",
    role: "Biometric & Metabolic Strategist",

    run(profile) {
      const heightM = profile.height / 100;
      const bmi = roundTo(profile.weight / (heightM * heightM), 1);

      let bmiCategory = "Normal";
      if (bmi < 18.5) bmiCategory = "Underweight";
      else if (bmi < 25) bmiCategory = "Healthy Weight";
      else if (bmi < 30) bmiCategory = "Overweight";
      else bmiCategory = "Obesity Range";

      // Mifflin-St Jeor BMR with inclusive gender handling
      const baseBmr = 10 * profile.weight + 6.25 * profile.height - 5 * profile.age;
      let genderOffset = -78; // neutral midpoint
      if (profile.gender === "male") genderOffset = 5;
      else if (profile.gender === "female") genderOffset = -161;
      const bmr = Math.round(baseBmr + genderOffset);

      // Activity multiplier based on weekly training days
      const activityMap = { 2: 1.35, 3: 1.42, 4: 1.5, 5: 1.58, 6: 1.65 };
      const activityFactor = activityMap[profile.workoutDays] || 1.48;
      const tdee = Math.round(bmr * activityFactor);

      // Safe caloric adjustment & macro splits
      const minSafeCalories = profile.gender === "female" ? 1250 : 1450;
      let calorieDelta = 0;
      let proteinPerKg = 1.6;
      let fatRatio = 0.27;
      let splitStrategy = "";
      let weeklyTargetNote = "";

      switch (profile.goal) {
        case "weight_loss":
          // Safe deficit: ~18% capped at 500 kcal/day
          calorieDelta = -Math.min(500, Math.round(tdee * 0.18));
          proteinPerKg = 1.9;
          fatRatio = 0.25;
          splitStrategy = "Metabolic Resistance + Low-Impact Conditioning";
          weeklyTargetNote = "Safe fat-loss pace (~0.35–0.5 kg/week) preserving lean mass.";
          break;
        case "muscle_gain":
          calorieDelta = 280;
          proteinPerKg = 2.0;
          fatRatio = 0.25;
          splitStrategy = "Hypertrophy Progressive Overload";
          weeklyTargetNote = "Lean hypertrophy surplus (~0.2–0.3 kg/week) minimizing excess fat.";
          break;
        case "improve_strength":
          calorieDelta = 120;
          proteinPerKg = 1.9;
          fatRatio = 0.28;
          splitStrategy = "Compound Strength Progression (4–6 rep anchors)";
          weeklyTargetNote = "Focus on compound lifts, neural recovery, and steady fueling.";
          break;
        case "improve_fitness":
          calorieDelta = 0;
          proteinPerKg = 1.7;
          fatRatio = 0.27;
          splitStrategy = "Hybrid Strength + Aerobic Conditioning";
          weeklyTargetNote = "Balanced energy intake supporting stamina, mobility, and work capacity.";
          break;
        case "weight_maintenance":
        default:
          calorieDelta = 0;
          proteinPerKg = 1.6;
          fatRatio = 0.28;
          splitStrategy = "Balanced Sustainable Maintenance";
          weeklyTargetNote = "Maintain current weight while improving body composition and consistency.";
          break;
      }

      // Apply safe floor if underweight wants weight loss (prevent unsafe deficit)
      if (bmi < 18.5 && calorieDelta < 0) {
        calorieDelta = 0;
        weeklyTargetNote =
          "Safety guardrail applied: BMI is below 18.5, so caloric deficit was neutralized to maintenance.";
      }

      const calorieTarget = Math.max(minSafeCalories, tdee + calorieDelta);

      // Macros calculation
      const proteinG = Math.round(clamp(profile.weight * proteinPerKg, 70, 240));
      const proteinCal = proteinG * 4;
      const fatG = Math.round((calorieTarget * fatRatio) / 9);
      const fatCal = fatG * 9;
      let carbsG = Math.max(50, Math.round((calorieTarget - proteinCal - fatCal) / 4));

      if (profile.foodPref === "low_carb") {
        carbsG = Math.max(45, Math.round((calorieTarget * 0.16) / 4));
      }

      const waterGoalL = roundTo(clamp(profile.weight * 0.035, 2.2, 4.2), 1);

      const summary = `BMI ${bmi} (${bmiCategory}). Estimated BMR ${bmr} kcal, TDEE ${tdee} kcal. Safe target set to ${calorieTarget} kcal/day (${proteinG}g P / ${carbsG}g C / ${fatG}g F).`;

      return {
        bmi,
        bmiCategory,
        bmr,
        tdee,
        calorieTarget,
        minSafeCalories,
        macros: { protein: proteinG, carbs: carbsG, fats: fatG },
        waterGoalL,
        splitStrategy,
        weeklyTargetNote,
        summary,
      };
    },
  };

  // ==========================================================================
  // AGENT 2: Workout Planning Agent
  // ==========================================================================
  const EXERCISE_LIBRARY = {
    push: {
      bodyweight: ["Push-Ups", "Pike Push-Ups", "Incline Diamond Push-Ups", "Chair Tricep Dips", "Plank Shoulder Taps"],
      dumbbells: ["Dumbbell Bench Press", "Dumbbell Overhead Press", "Incline Dumbbell Flyes", "Dumbbell Lateral Raises", "Overhead Tricep Extension"],
      resistance_bands: ["Band Chest Press", "Band Overhead Press", "Band Chest Flyes", "Band Lateral Raises", "Band Tricep Pushdowns"],
      kettlebells: ["Kettlebell Floor Press", "Single-Arm KB Strict Press", "Push-Ups", "KB Halo", "Close-Grip Push-Ups"],
      full_gym: ["Barbell Bench Press", "Seated Dumbbell Shoulder Press", "Incline Cable Flyes", "Lateral Raises", "Cable Rope Pushdowns"],
    },
    pull: {
      bodyweight: ["Inverted Table/Door Rows", "Superman Back Extensions", "Prone Y-T-W Raises", "Doorway Bicep Curls", "Dead Hang / Towel Hold"],
      dumbbells: ["One-Arm Dumbbell Row", "Chest-Supported Dumbbell Row", "Dumbbell Rear Delt Fly", "Dumbbell Hammer Curls", "Dumbbell Shrugs"],
      resistance_bands: ["Band Seated Row", "Band Lat Pulldown", "Band Face Pulls", "Band Bicep Curls", "Band Pull-Aparts"],
      kettlebells: ["Pull-Ups / Assisted Pull-Ups", "Kettlebell Bent-Over Row", "KB Gorilla Row", "Band/Towel Curls", "Farmer's Carry"],
      full_gym: ["Lat Pulldown / Pull-Ups", "Barbell / Seated Cable Row", "Face Pulls", "EZ-Bar Bicep Curls", "Dumbbell Hammer Curls"],
    },
    legs: {
      bodyweight: ["Bodyweight Squats", "Reverse Lunges", "Glute Bridges", "Bulgarian Split Squats", "Calf Raises"],
      dumbbells: ["Goblet Squats", "Dumbbell Romanian Deadlift", "Dumbbell Walking Lunges", "Dumbbell Step-Ups", "Standing Dumbbell Calf Raises"],
      resistance_bands: ["Banded Squats", "Banded Romanian Deadlift", "Banded Lateral Walks", "Banded Split Squats", "Single-Leg Glute Bridge"],
      kettlebells: ["Kettlebell Goblet Squat", "Kettlebell Swings", "KB Romanian Deadlift", "KB Reverse Lunges", "Goblet Calf Raises"],
      full_gym: ["Barbell Back Squat", "Romanian Deadlift", "Leg Press", "Walking Lunges", "Seated Calf Raises"],
    },
    conditioning: {
      bodyweight: ["Jumping Jacks", "Mountain Climbers", "Shadow Boxing", "Burpees (Step-Back Option)", "Forearm Plank"],
      dumbbells: ["Dumbbell Thrusters", "Renegade Rows", "Farmer's Walk", "Weighted Step-Ups", "Russian Twists"],
      resistance_bands: ["Fast Band Punches", "Band Squat-to-Press", "Mountain Climbers", "Pallof Press", "Plank Hold"],
      kettlebells: ["Kettlebell Swings (EMOM)", "KB Goblet Thrusters", "KB Farmer's Carry", "Mountain Climbers", "Dead Bug Core"],
      full_gym: ["Incline Brisk Treadmill Walk", "Rowing Machine Intervals", "Assault Bike Intervals", "Cable Woodchoppers", "Hanging Knee Raises"],
    },
  };

  const WorkoutPlanningAgent = {
    name: "Workout Planning Agent",
    role: "Exercise & Split Architect",

    getSplitSchedule(daysPerWeek, goal) {
      if (daysPerWeek <= 2) {
        return ["Full Body A", "Rest", "Rest", "Full Body B", "Rest", "Active Recovery", "Rest"];
      }
      if (daysPerWeek === 3) {
        return ["Full Body A", "Rest", "Full Body B", "Rest", "Full Body C", "Rest", "Rest"];
      }
      if (daysPerWeek === 4) {
        return ["Upper Body Strength", "Lower Body & Core", "Rest", "Upper Body Hypertrophy", "Lower Body & Conditioning", "Rest", "Rest"];
      }
      if (daysPerWeek === 5) {
        if (goal === "weight_loss" || goal === "improve_fitness") {
          return ["Upper Body", "Lower Body", "Cardio & Core Conditioning", "Push & Pull Hybrid", "Lower Body & Metcon", "Active Recovery", "Rest"];
        }
        return ["Upper Body", "Lower Body", "Rest", "Push Focus", "Pull Focus", "Legs & Core", "Rest"];
      }
      return ["Push", "Pull", "Legs", "Push", "Pull", "Legs & Conditioning", "Rest"];
    },

    buildExercises(focusLabel, profile, intensityScale = 1.0) {
      const equip = profile.equipment || "bodyweight";
      const exp = profile.experience || "beginner";
      const goal = profile.goal;

      const baseSets = exp === "beginner" ? 3 : exp === "intermediate" ? 4 : 4;
      const sets = Math.max(2, Math.round(baseSets * intensityScale));

      let repRange = "10–12 reps";
      let restTime = "60s";
      if (goal === "improve_strength") {
        repRange = "5–7 reps";
        restTime = "120s";
      } else if (goal === "muscle_gain") {
        repRange = "8–12 reps";
        restTime = "75s";
      } else if (goal === "weight_loss") {
        repRange = "12–15 reps";
        restTime = "45s";
      } else if (goal === "improve_fitness") {
        repRange = "12–14 reps";
        restTime = "50s";
      }

      const lowerFocus = focusLabel.toLowerCase();
      let pool = [];
      if (lowerFocus.includes("full body")) {
        pool = [
          EXERCISE_LIBRARY.legs[equip][0],
          EXERCISE_LIBRARY.push[equip][0],
          EXERCISE_LIBRARY.pull[equip][0],
          EXERCISE_LIBRARY.legs[equip][1],
          EXERCISE_LIBRARY.conditioning[equip][4],
        ];
      } else if (lowerFocus.includes("upper")) {
        pool = [
          EXERCISE_LIBRARY.push[equip][0],
          EXERCISE_LIBRARY.pull[equip][0],
          EXERCISE_LIBRARY.push[equip][1],
          EXERCISE_LIBRARY.pull[equip][2],
          EXERCISE_LIBRARY.push[equip][4],
        ];
      } else if (lowerFocus.includes("lower") || lowerFocus.includes("legs")) {
        pool = [
          EXERCISE_LIBRARY.legs[equip][0],
          EXERCISE_LIBRARY.legs[equip][1],
          EXERCISE_LIBRARY.legs[equip][2],
          EXERCISE_LIBRARY.legs[equip][3],
          EXERCISE_LIBRARY.conditioning[equip][4],
        ];
      } else if (lowerFocus.includes("push")) {
        pool = EXERCISE_LIBRARY.push[equip].slice(0, 5);
      } else if (lowerFocus.includes("pull")) {
        pool = EXERCISE_LIBRARY.pull[equip].slice(0, 5);
      } else {
        pool = EXERCISE_LIBRARY.conditioning[equip].slice(0, 5);
      }

      const exercises = pool.map((name, idx) => {
        const isCoreOrCardio =
          name.toLowerCase().includes("plank") ||
          name.toLowerCase().includes("walk") ||
          name.toLowerCase().includes("intervals") ||
          name.toLowerCase().includes("carry");
        return {
          name,
          sets: idx === pool.length - 1 ? Math.max(2, sets - 1) : sets,
          reps: isCoreOrCardio ? "40–60 sec" : repRange,
          rest: isCoreOrCardio ? "40s" : restTime,
        };
      });

      const durationMin = Math.round(10 + exercises.length * sets * 2.4);
      return { exercises, durationMin };
    },

    run(profile, analysis, existingPlan = [], intensityScale = 1.0) {
      const split = this.getSplitSchedule(profile.workoutDays, profile.goal);

      const plan = DAYS_OF_WEEK.map((day, idx) => {
        const focus = split[idx];
        const prevDay = existingPlan[idx];
        const isRest = focus === "Rest" || focus === "Active Recovery";

        if (isRest) {
          return {
            day,
            focus,
            isRest: true,
            durationMin: focus === "Active Recovery" ? 25 : 0,
            restNote:
              focus === "Active Recovery"
                ? "25-min brisk walk + gentle hip/thoracic mobility stretching."
                : "Full recovery day: prioritize 7–9 hours sleep, hydration, and light steps.",
            exercises: [],
            completed: prevDay ? Boolean(prevDay.completed) : false,
          };
        }

        const { exercises, durationMin } = this.buildExercises(focus, profile, intensityScale);
        return {
          day,
          focus,
          isRest: false,
          durationMin,
          exercises,
          completed: prevDay ? Boolean(prevDay.completed) : false,
        };
      });

      return {
        plan,
        summary: `Generated ${profile.workoutDays}-day ${analysis.splitStrategy} split tailored for ${EQUIPMENT_LABELS[profile.equipment]} (${profile.experience} level).`,
      };
    },
  };

  // ==========================================================================
  // AGENT 3: Nutrition Agent
  // ==========================================================================
  const MEAL_DATABASE = {
    breakfast: [
      {
        title: "Protein Oatmeal & Berry Bowl",
        desc: "Rolled oats cooked with almond milk, chia seeds, berries, and plant/whey protein.",
        diets: ["balanced", "high_protein", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 430, p: 30, c: 54, f: 10,
      },
      {
        title: "Spinach & Herb Egg Scramble + Whole-Grain Toast",
        desc: "3 eggs scrambled with spinach, tomatoes, olive oil, and 2 slices sprouted toast.",
        diets: ["balanced", "high_protein", "vegetarian", "pescatarian"],
        allergens: ["egg", "gluten"],
        cal: 460, p: 28, c: 34, f: 22,
      },
      {
        title: "Greek Yogurt Parfait with Pumpkin Seeds",
        desc: "High-protein Greek yogurt layered with kiwi, oats, and toasted pumpkin seeds.",
        diets: ["balanced", "high_protein", "vegetarian", "pescatarian"],
        allergens: ["dairy", "gluten"],
        cal: 410, p: 32, c: 42, f: 11,
      },
      {
        title: "Avocado & Tofu Scramble Skillet",
        desc: "Crumbled firm tofu sautéed with turmeric, bell peppers, spinach, and sliced avocado.",
        diets: ["balanced", "high_protein", "vegetarian", "vegan", "pescatarian", "low_carb"],
        allergens: ["soy"],
        cal: 420, p: 26, c: 16, f: 27,
      },
      {
        title: "Smoked Salmon & Avocado Rice Cakes",
        desc: "Wild smoked salmon over crisp brown rice cakes with cucumber, dill, and avocado.",
        diets: ["balanced", "high_protein", "pescatarian", "low_carb"],
        allergens: [],
        cal: 440, p: 29, c: 22, f: 24,
      },
      {
        title: "Buckwheat & Hemp Seed Porridge",
        desc: "Warm buckwheat groats topped with hemp hearts, cinnamon, and diced apple.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 400, p: 18, c: 55, f: 12,
      },
    ],
    lunch: [
      {
        title: "Grilled Chicken & Quinoa Power Bowl",
        desc: "Herb-grilled chicken breast, tri-color quinoa, roasted zucchini, and lemon olive dressing.",
        diets: ["balanced", "high_protein"],
        allergens: [],
        cal: 590, p: 46, c: 54, f: 18,
      },
      {
        title: "Mediterranean Chickpea & Quinoa Salad",
        desc: "Chickpeas, quinoa, cucumber, cherry tomatoes, olives, parsley, and lemon-tahini dressing.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 540, p: 22, c: 66, f: 19,
      },
      {
        title: "Seared Salmon, Sweet Potato & Broccoli",
        desc: "Baked salmon fillet with roasted sweet potato cubes and steamed garlic broccoli.",
        diets: ["balanced", "high_protein", "pescatarian"],
        allergens: [],
        cal: 610, p: 42, c: 46, f: 26,
      },
      {
        title: "Turkey & Avocado Lettuce Wraps",
        desc: "Lean ground turkey sautéed with cumin & peppers served in crisp romaine cups with avocado.",
        diets: ["balanced", "high_protein", "low_carb"],
        allergens: [],
        cal: 510, p: 44, c: 14, f: 29,
      },
      {
        title: "Lentil & Roasted Vegetable Harvest Bowl",
        desc: "Green lentils, roasted carrots, kale, brown rice, and olive-herb vinaigrette.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 530, p: 24, c: 72, f: 14,
      },
      {
        title: "Paneer / Cottage Cheese Tikka Bowl",
        desc: "Spiced grilled paneer with sautéed bell peppers, jeera brown rice, and mint chutney.",
        diets: ["balanced", "high_protein", "vegetarian"],
        allergens: ["dairy"],
        cal: 575, p: 34, c: 52, f: 24,
      },
    ],
    snack: [
      {
        title: "Apple Slices & Sunflower Seed Butter",
        desc: "Crisp green apple paired with 2 tbsp roasted sunflower seed butter.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 250, p: 7, c: 28, f: 13,
      },
      {
        title: "Roasted Edamame & Sea Salt",
        desc: "Crunchy dry-roasted edamame beans packed with plant protein and fiber.",
        diets: ["balanced", "high_protein", "vegetarian", "vegan", "pescatarian", "low_carb"],
        allergens: ["soy"],
        cal: 210, p: 19, c: 14, f: 8,
      },
      {
        title: "Cottage Cheese & Cucumber Bowl",
        desc: "Low-fat cottage cheese topped with diced cucumber, black pepper, and flaxseeds.",
        diets: ["balanced", "high_protein", "vegetarian", "pescatarian", "low_carb"],
        allergens: ["dairy"],
        cal: 220, p: 24, c: 8, f: 9,
      },
      {
        title: "Hummus & Rainbow Veggie Sticks",
        desc: "Classic chickpea hummus with bell pepper strips, celery, and baby carrots.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 230, p: 9, c: 26, f: 10,
      },
      {
        title: "Hard-Boiled Eggs & Cherry Tomatoes",
        desc: "2 pasture-raised boiled eggs seasoned with sea salt alongside fresh cherry tomatoes.",
        diets: ["balanced", "high_protein", "vegetarian", "pescatarian", "low_carb"],
        allergens: ["egg"],
        cal: 190, p: 14, c: 5, f: 12,
      },
      {
        title: "Mixed Almonds & Dark Chocolate Squares",
        desc: "A small handful of raw almonds with two squares of 85% dark chocolate.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian", "low_carb"],
        allergens: ["nut"],
        cal: 240, p: 7, c: 12, f: 19,
      },
    ],
    dinner: [
      {
        title: "Lemon Herb Baked Cod & Asparagus",
        desc: "Flaky baked cod with roasted asparagus, wild rice pilaf, and lemon zest.",
        diets: ["balanced", "high_protein", "pescatarian"],
        allergens: [],
        cal: 540, p: 44, c: 48, f: 16,
      },
      {
        title: "Lean Beef / Turkey Stir-Fry & Jasmine Rice",
        desc: "Extra-lean strips wok-tossed with broccoli, snap peas, ginger, and steamed rice.",
        diets: ["balanced", "high_protein"],
        allergens: [],
        cal: 620, p: 45, c: 62, f: 19,
      },
      {
        title: "Black Bean, Quinoa & Avocado Skillet",
        desc: "Warm black beans, quinoa, charred corn, salsa fresca, and diced avocado.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 560, p: 23, c: 74, f: 18,
      },
      {
        title: "Zucchini Noodles with Garlic Shrimp",
        desc: "Pan-seared shrimp in olive oil, garlic, and cherry tomatoes over spiralized zucchini.",
        diets: ["balanced", "high_protein", "pescatarian", "low_carb"],
        allergens: ["shellfish"],
        cal: 470, p: 40, c: 16, f: 26,
      },
      {
        title: "Baked Herb Chicken Thighs & Cauliflower Mash",
        desc: "Crispy skinless chicken thighs with creamy olive-oil cauliflower mash and green beans.",
        diets: ["balanced", "high_protein", "low_carb"],
        allergens: [],
        cal: 550, p: 44, c: 16, f: 32,
      },
      {
        title: "Red Lentil Coconut Curry & Rice",
        desc: "Simmered red lentils with tomatoes, turmeric, spinach, light coconut milk, and basmati rice.",
        diets: ["balanced", "vegetarian", "vegan", "pescatarian"],
        allergens: [],
        cal: 580, p: 24, c: 76, f: 17,
      },
    ],
  };

  const NutritionAgent = {
    name: "Nutrition Agent",
    role: "Macro & Allergy-Safe Meal Planner",

    isMealAllowed(meal, profile) {
      if (!meal.diets.includes(profile.foodPref)) return false;

      const restrictions = profile.restrictions || [];
      for (const r of restrictions) {
        const allergenKey = r.replace("_free", "");
        if (meal.allergens.includes(allergenKey)) return false;
      }

      if (profile.restrictionsNotes && profile.restrictionsNotes.trim()) {
        const blockedWords = profile.restrictionsNotes
          .toLowerCase()
          .split(",")
          .map((w) => w.trim())
          .filter(Boolean);
        const haystack = `${meal.title} ${meal.desc}`.toLowerCase();
        if (blockedWords.some((word) => haystack.includes(word))) return false;
      }

      return true;
    },

    getSafeFallbackMeal(slot, profile) {
      return {
        title: `Custom Allergy-Safe ${slot.charAt(0).toUpperCase() + slot.slice(1)} Bowl`,
        desc: `Tailored ${FOOD_PREF_LABELS[profile.foodPref]} plate built around clean whole foods avoiding your listed restrictions.`,
        cal: slot === "snack" ? 220 : 480,
        p: slot === "snack" ? 14 : 32,
        c: profile.foodPref === "low_carb" ? 15 : 46,
        f: 16,
      };
    },

    scaleMeal(meal, multiplier) {
      return {
        title: meal.title,
        desc: meal.desc,
        calories: Math.round(meal.cal * multiplier),
        protein: Math.round(meal.p * multiplier),
        carbs: Math.round(meal.c * multiplier),
        fats: Math.round(meal.f * multiplier),
      };
    },

    run(profile, analysis) {
      const slots = ["breakfast", "lunch", "snack", "dinner"];
      const filtered = {};

      slots.forEach((slot) => {
        const matches = MEAL_DATABASE[slot].filter((m) => this.isMealAllowed(m, profile));
        filtered[slot] = matches.length > 0 ? matches : [this.getSafeFallbackMeal(slot, profile)];
      });

      const dietPlan = DAYS_OF_WEEK.map((day, dayIdx) => {
        const rawBreakfast = filtered.breakfast[dayIdx % filtered.breakfast.length];
        const rawLunch = filtered.lunch[(dayIdx + 1) % filtered.lunch.length];
        const rawSnack = filtered.snack[(dayIdx + 2) % filtered.snack.length];
        const rawDinner = filtered.dinner[(dayIdx + 1) % filtered.dinner.length];

        const baseCalories = rawBreakfast.cal + rawLunch.cal + rawSnack.cal + rawDinner.cal;
        const scale = clamp(analysis.calorieTarget / Math.max(baseCalories, 800), 0.75, 1.45);

        const breakfast = this.scaleMeal(rawBreakfast, scale);
        const lunch = this.scaleMeal(rawLunch, scale);
        const snack = this.scaleMeal(rawSnack, scale);
        const dinner = this.scaleMeal(rawDinner, scale);

        const totals = {
          calories: breakfast.calories + lunch.calories + snack.calories + dinner.calories,
          protein: breakfast.protein + lunch.protein + snack.protein + dinner.protein,
          carbs: breakfast.carbs + lunch.carbs + snack.carbs + dinner.carbs,
          fats: breakfast.fats + lunch.fats + snack.fats + dinner.fats,
        };

        return { day, breakfast, lunch, snack, dinner, totals };
      });

      const restrictionText =
        profile.restrictions && profile.restrictions.length
          ? profile.restrictions.map((r) => r.replace("_", "-")).join(", ")
          : "no major allergens";

      return {
        dietPlan,
        summary: `Built 7-day ${FOOD_PREF_LABELS[profile.foodPref]} plan (~${analysis.calorieTarget} kcal/day) respecting ${restrictionText}.`,
      };
    },
  };

  // ==========================================================================
  // AGENT 4: Progress Monitoring Agent
  // ==========================================================================
  const ProgressMonitoringAgent = {
    name: "Progress Monitoring Agent",
    role: "Telemetry & Adherence Analyst",

    run(profile, workoutPlan, logs) {
      const sorted = [...logs].sort((a, b) => a.date.localeCompare(b.date));
      const trainingLogs = sorted.filter((l) => l.workoutStatus !== "rest");
      const completedCount = trainingLogs.filter((l) => l.workoutStatus === "completed").length;
      const partialCount = trainingLogs.filter((l) => l.workoutStatus === "partial").length;
      const missedCount = trainingLogs.filter((l) => l.workoutStatus === "missed").length;

      // Also count workout cards checked off when no daily logs exist
      const checkedCards = workoutPlan.filter((d) => !d.isRest && d.completed).length;
      const plannedDays = workoutPlan.filter((d) => !d.isRest).length || profile.workoutDays;

      let adherencePct = 0;
      if (trainingLogs.length > 0) {
        adherencePct = Math.round(((completedCount + partialCount * 0.5) / trainingLogs.length) * 100);
      } else if (plannedDays > 0) {
        adherencePct = Math.round((checkedCards / plannedDays) * 100);
      }

      // Calculate current streak from most recent logs
      let streak = 0;
      for (let i = sorted.length - 1; i >= 0; i--) {
        if (sorted[i].workoutStatus === "completed" || sorted[i].workoutStatus === "rest") {
          if (sorted[i].workoutStatus === "completed") streak++;
        } else {
          break;
        }
      }
      if (sorted.length === 0) streak = checkedCards;

      const latestLog = sorted[sorted.length - 1] || null;
      const currentWeight = latestLog ? latestLog.weight : profile.weight;
      const startWeight = sorted.length > 0 ? sorted[0].weight : profile.weight;
      const weightDelta = roundTo(currentWeight - profile.weight, 1);
      const trendDelta = roundTo(currentWeight - startWeight, 1);

      const avgEnergy =
        sorted.length > 0
          ? roundTo(sorted.reduce((sum, l) => sum + Number(l.energy), 0) / sorted.length, 1)
          : null;

      const recentLogs = sorted.slice(-3);
      const recentAvgEnergy =
        recentLogs.length > 0
          ? roundTo(recentLogs.reduce((sum, l) => sum + Number(l.energy), 0) / recentLogs.length, 1)
          : null;

      const avgWater =
        sorted.length > 0
          ? roundTo(sorted.reduce((sum, l) => sum + Number(l.water), 0) / sorted.length, 1)
          : null;

      const avgSteps =
        sorted.length > 0
          ? Math.round(sorted.reduce((sum, l) => sum + Number(l.activity), 0) / sorted.length)
          : null;

      // Detect stagnation: 3+ logs spanning >= 6 days with minimal weight change when goal is loss or gain
      let stagnationDetected = false;
      if (sorted.length >= 3) {
        const firstDate = new Date(sorted[0].date);
        const lastDate = new Date(latestLog.date);
        const daySpan = (lastDate - firstDate) / (1000 * 60 * 60 * 24);
        if (daySpan >= 6) {
          if (profile.goal === "weight_loss" && trendDelta > -0.2) stagnationDetected = true;
          if (profile.goal === "muscle_gain" && trendDelta < 0.15) stagnationDetected = true;
        }
      }

      const lowEnergyDetected = recentAvgEnergy !== null && recentAvgEnergy <= 4.5;
      const recentMissed = sorted.slice(-4).filter((l) => l.workoutStatus === "missed").length;

      let summary = "No daily progress logs recorded yet. Log your first check-in to unlock trend telemetry.";
      if (sorted.length > 0) {
        summary = `${sorted.length} check-in(s) analyzed. Adherence ${adherencePct}%, current weight ${currentWeight} kg (${weightDelta >= 0 ? "+" : ""}${weightDelta} kg vs baseline), avg energy ${avgEnergy}/10.`;
      }

      return {
        totalLogs: sorted.length,
        completedCount,
        missedCount,
        recentMissed,
        adherencePct,
        streak,
        currentWeight,
        weightDelta,
        trendDelta,
        avgEnergy,
        recentAvgEnergy,
        avgWater,
        avgSteps,
        latestLog,
        stagnationDetected,
        lowEnergyDetected,
        summary,
      };
    },
  };

  // ==========================================================================
  // AGENT 5: Plan Adjustment Agent
  // ==========================================================================
  const PlanAdjustmentAgent = {
    name: "Plan Adjustment Agent",
    role: "Adaptive Safety & Optimization Coach",

    run(profile, analysis, monitoring) {
      const adjustments = [];

      // 1. Missed workouts check
      if (monitoring.recentMissed >= 2 || (monitoring.totalLogs >= 3 && monitoring.adherencePct < 65)) {
        const saferDays = Math.max(2, profile.workoutDays - 1);
        adjustments.push({
          id: "adj_schedule",
          severity: "warn",
          title: "Missed Workouts Detected — Schedule Rebalance",
          reason: `Adherence dropped to ${monitoring.adherencePct}% (${monitoring.missedCount} missed session(s)). Consolidating from ${profile.workoutDays} to ${saferDays} high-value days improves consistency without overtraining.`,
          actionLabel: `Rebalance to ${saferDays} Days/Week`,
          action: { type: "rebalance_days", newDays: saferDays },
        });
      }

      // 2. Low energy / fatigue check
      if (monitoring.lowEnergyDetected) {
        adjustments.push({
          id: "adj_deload",
          severity: "warn",
          title: "Low Energy & Fatigue Alert — Recovery Deload",
          reason: `Recent energy averaged ${monitoring.recentAvgEnergy}/10. Recommend reducing working sets by 25%, prioritizing sleep (7.5h+), and adding an extra rest focus.`,
          actionLabel: "Apply 25% Deload Volume",
          action: { type: "deload_intensity", scale: 0.75 },
        });
      }

      // 3. Hydration check
      if (monitoring.avgWater !== null && monitoring.avgWater < analysis.waterGoalL - 0.5) {
        adjustments.push({
          id: "adj_hydration",
          severity: "info",
          title: "Hydration Deficit Notice",
          reason: `Average water intake (${monitoring.avgWater}L) is below your ${analysis.waterGoalL}L target. Add 500ml upon waking and 500ml pre-workout.`,
          actionLabel: "Acknowledge Hydration Target",
          action: { type: "acknowledge" },
        });
      }

      // 4. Progress stagnation check (with strict safety boundaries)
      if (monitoring.stagnationDetected) {
        if (profile.goal === "weight_loss") {
          const safeReduced = Math.max(analysis.minSafeCalories, analysis.calorieTarget - 150);
          adjustments.push({
            id: "adj_stagnation_loss",
            severity: "warn",
            title: "Weight-Loss Plateau Detected — Safe Caloric & NEAT Nudge",
            reason: `Weight trend (${monitoring.trendDelta} kg) plateaued over 6+ days. Safely adjust daily target from ${analysis.calorieTarget} to ${safeReduced} kcal (above ${analysis.minSafeCalories} kcal safety floor) and aim for +1,500 daily steps.`,
            actionLabel: `Set Safe Target ${safeReduced} kcal`,
            action: { type: "adjust_calories", newCalories: safeReduced },
          });
        } else if (profile.goal === "muscle_gain") {
          const safeSurplus = analysis.calorieTarget + 150;
          adjustments.push({
            id: "adj_stagnation_gain",
            severity: "info",
            title: "Lean Mass Gain Plateau — Controlled Surplus Nudge",
            reason: `Weight trend (${monitoring.trendDelta} kg) is flat. Add +150 kcal of clean complex carbs/protein (${safeSurplus} kcal/day) to fuel progressive overload.`,
            actionLabel: `Set Target ${safeSurplus} kcal`,
            action: { type: "adjust_calories", newCalories: safeSurplus },
          });
        }
      }

      // 5. High consistency praise & progression
      if (
        monitoring.totalLogs >= 2 &&
        monitoring.adherencePct >= 85 &&
        !monitoring.lowEnergyDetected &&
        !monitoring.stagnationDetected
      ) {
        adjustments.push({
          id: "adj_progress_ok",
          severity: "success",
          title: "Strong Momentum — Progressive Overload Ready",
          reason: `Adherence is ${monitoring.adherencePct}% with solid energy (${monitoring.avgEnergy}/10). Safely add 1–2 reps on primary compound lifts next week.`,
          actionLabel: "Mark Progression Ready",
          action: { type: "acknowledge" },
        });
      }

      if (adjustments.length === 0) {
        adjustments.push({
          id: "adj_baseline",
          severity: "success",
          title: "Plan Calibrated & On Track",
          reason:
            "No negative fatigue or adherence triggers detected. Continue following your 7-day workout and meal plan safely.",
          actionLabel: "No Changes Needed",
          action: { type: "none" },
        });
      }

      const summary = `${adjustments.length} adaptive recommendation(s) evaluated under safety guardrails (min ${analysis.minSafeCalories} kcal floor, max 1-step volume changes).`;
      return { adjustments, summary };
    },
  };

  // ==========================================================================
  // Multi-Agent Orchestrator
  // ==========================================================================
  async function runAgentPipeline(options = { includeLLM: true }) {
    if (!state.profile) {
      showToast("Please complete and save your User Profile first.", "warn");
      return false;
    }

    const trace = [];
    const nowLabel = new Date().toLocaleTimeString();

    trace.push({ agent: "Orchestrator", msg: `Pipeline initiated at ${nowLabel} (Mode: ${state.apiSettings.mode === "openai_compatible" && state.apiSettings.apiKey ? "Hybrid Rule + LLM" : "Local Rule-Based Simulation"}).` });

    // 1. Goal Analysis Agent
    const analysis = GoalAnalysisAgent.run(state.profile);
    state.goalAnalysis = analysis;
    trace.push({ agent: GoalAnalysisAgent.name, msg: analysis.summary });

    // 2. Workout Planning Agent
    const workoutResult = WorkoutPlanningAgent.run(state.profile, analysis, state.workoutPlan);
    state.workoutPlan = workoutResult.plan;
    trace.push({ agent: WorkoutPlanningAgent.name, msg: workoutResult.summary });

    // 3. Nutrition Agent
    const dietResult = NutritionAgent.run(state.profile, analysis);
    state.dietPlan = dietResult.dietPlan;
    trace.push({ agent: NutritionAgent.name, msg: dietResult.summary });

    // 4. Progress Monitoring Agent
    const monitoring = ProgressMonitoringAgent.run(state.profile, state.workoutPlan, state.progressLogs);
    trace.push({ agent: ProgressMonitoringAgent.name, msg: monitoring.summary });

    // 5. Plan Adjustment Agent
    const adjustmentResult = PlanAdjustmentAgent.run(state.profile, analysis, monitoring);
    trace.push({ agent: PlanAdjustmentAgent.name, msg: adjustmentResult.summary });

    state.agentReport = {
      lastRun: new Date().toISOString(),
      agents: {
        goal: analysis.summary,
        workout: workoutResult.summary,
        nutrition: dietResult.summary,
        monitoring: monitoring.summary,
        adjustment: adjustmentResult.summary,
      },
      monitoring,
      adjustments: adjustmentResult.adjustments,
      trace,
      llmAdvice: state.agentReport.llmAdvice || null,
    };

    // Optional external LLM enrichment
    if (
      options.includeLLM &&
      state.apiSettings.mode === "openai_compatible" &&
      state.apiSettings.apiKey.trim()
    ) {
      try {
        const llmNote = await fetchOptionalLLMAdvice(state.profile, analysis, monitoring);
        state.agentReport.llmAdvice = llmNote;
        state.agentReport.trace.push({
          agent: "Optional LLM Advisor",
          msg: llmNote,
        });
      } catch (err) {
        state.agentReport.trace.push({
          agent: "Optional LLM Advisor",
          msg: `Fallback to local agents (API call failed: ${err.message}).`,
        });
      }
    }

    saveState();
    renderAll();
    return true;
  }

  async function fetchOptionalLLMAdvice(profile, analysis, monitoring) {
    const prompt = `You are FitCoach. Give 2 concise, safe coaching tips (max 60 words) for ${profile.name}, goal: ${GOAL_LABELS[profile.goal]}, target: ${analysis.calorieTarget} kcal, adherence: ${monitoring.adherencePct}%, avg energy: ${monitoring.avgEnergy ?? "N/A"}/10.`;
    const res = await fetch(state.apiSettings.endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${state.apiSettings.apiKey}`,
      },
      body: JSON.stringify({
        model: state.apiSettings.model || "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        max_tokens: 140,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("Empty LLM response");
    return content;
  }

  function applyRecommendedAdjustments() {
    if (!state.profile || !state.agentReport || !state.agentReport.adjustments.length) {
      showToast("No active adjustments available to apply.", "warn");
      return { appliedCount: 0, messages: ["No active adjustments available."] };
    }

    let appliedCount = 0;
    const messages = [];

    for (const adj of state.agentReport.adjustments) {
      if (!adj.action || adj.action.type === "none" || adj.applied) continue;

      if (adj.action.type === "rebalance_days") {
        state.profile.workoutDays = adj.action.newDays;
        const wRes = WorkoutPlanningAgent.run(state.profile, state.goalAnalysis, state.workoutPlan);
        state.workoutPlan = wRes.plan;
        adj.applied = true;
        appliedCount++;
        messages.push(`Rebalanced workout schedule to ${adj.action.newDays} days/week.`);
      } else if (adj.action.type === "deload_intensity") {
        const wRes = WorkoutPlanningAgent.run(
          state.profile,
          state.goalAnalysis,
          state.workoutPlan,
          adj.action.scale
        );
        state.workoutPlan = wRes.plan;
        adj.applied = true;
        appliedCount++;
        messages.push("Applied 25% deload volume reduction across training days.");
      } else if (adj.action.type === "adjust_calories") {
        state.goalAnalysis.calorieTarget = Math.max(
          state.goalAnalysis.minSafeCalories,
          adj.action.newCalories
        );
        const dRes = NutritionAgent.run(state.profile, state.goalAnalysis);
        state.dietPlan = dRes.dietPlan;
        adj.applied = true;
        appliedCount++;
        messages.push(`Updated safe daily calorie target to ${state.goalAnalysis.calorieTarget} kcal and regenerated meals.`);
      } else if (adj.action.type === "acknowledge") {
        adj.applied = true;
        appliedCount++;
        messages.push(`Acknowledged recommendation: ${adj.title}`);
      }
    }

    if (appliedCount > 0) {
      state.agentReport.trace.push({
        agent: PlanAdjustmentAgent.name,
        msg: `Applied ${appliedCount} plan adjustment(s): ${messages.join(" ")}`,
      });
      syncProfileFormFromState();
      saveState();
      renderAll();
      showToast(`Applied ${appliedCount} agent adjustment(s).`, "success");
    } else {
      showToast("All actionable adjustments are already applied or plan is on track.", "info");
    }

    return { appliedCount, messages };
  }

  // ==========================================================================
  // Navigation & Section Switching
  // ==========================================================================
  const SECTION_META = {
    overview: { title: "Dashboard Overview", subtitle: "Your 5-agent adaptive fitness command center" },
    profile: { title: "User Profile", subtitle: "Biometrics, goals, food preferences & equipment" },
    workout: { title: "Weekly Workout Schedule", subtitle: "7-day adaptive resistance & recovery plan" },
    diet: { title: "Diet Plan", subtitle: "7-day macro-balanced, allergy-safe meal schedule" },
    progress: { title: "Progress Tracking", subtitle: "Daily telemetry, charts, and historical logs" },
    recommendations: { title: "AI Recommendations", subtitle: "5 cooperating agents & automatic safety adjustments" },
    terminal: { title: "CLI Terminal", subtitle: "Command-line simulation for power users" },
  };

  function navigateTo(sectionKey) {
    if (!SECTION_META[sectionKey]) return;

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === sectionKey);
    });

    document.querySelectorAll(".dashboard-section").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `section-${sectionKey}`);
    });

    document.getElementById("pageTitle").textContent = SECTION_META[sectionKey].title;
    document.getElementById("pageSubtitle").textContent = SECTION_META[sectionKey].subtitle;

    // Close mobile sidebar
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");

    if (sectionKey === "progress") {
      renderCharts();
    }
    if (sectionKey === "terminal") {
      setTimeout(() => document.getElementById("terminalInput")?.focus(), 80);
    }
  }

  // ==========================================================================
  // Rendering Functions
  // ==========================================================================
  function renderAll() {
    renderEngineBadge();
    renderOverview();
    renderWorkoutSection();
    renderDietSection();
    renderProgressSection();
    renderRecommendationsSection();
  }

  function renderEngineBadge() {
    const dot = document.getElementById("engineStatusDot");
    const label = document.getElementById("engineModeLabel");
    const sub = document.getElementById("engineSubtext");
    const isApi = state.apiSettings.mode === "openai_compatible" && Boolean(state.apiSettings.apiKey);

    dot.className = `status-dot ${isApi ? "api" : "local"}`;
    label.textContent = isApi ? "Hybrid Rule + LLM API" : "Rule-Based Agents";
    sub.textContent = isApi
      ? `Connected to ${state.apiSettings.model || "LLM"} with local safety guardrails.`
      : "Offline local simulation active. No API key required.";
  }

  function renderOverview() {
    const p = state.profile;
    const a = state.goalAnalysis;
    const m = state.agentReport.monitoring;

    if (!p || !a) {
      document.getElementById("heroGoalBadge").textContent = "Goal: Not Configured";
      document.getElementById("heroGreeting").textContent = "Welcome to FitCoach Agentic CLI";
      document.getElementById("heroSummary").innerHTML =
        "Complete your User Profile or run <code>create-plan</code> in the CLI Terminal to activate all 5 cooperating fitness agents.";
      document.getElementById("overviewCalories").textContent = "-- kcal";
      document.getElementById("overviewMacros").textContent = "P: --g · C: --g · F: --g";
      document.getElementById("overviewWorkoutDays").textContent = "-- Days/wk";
      document.getElementById("overviewSplitType").textContent = "Awaiting analysis";
      document.getElementById("kpiCurrentWeight").textContent = "-- kg";
      document.getElementById("kpiWeightDelta").textContent = "--";
      document.getElementById("kpiBmiText").textContent = "BMI: --";
      document.getElementById("kpiAdherence").textContent = "0%";
      document.getElementById("kpiAdherenceBar").style.width = "0%";
      document.getElementById("kpiStreakBadge").textContent = "0 streak";
      document.getElementById("kpiEnergyAvg").textContent = "--";
      document.getElementById("kpiEnergyBadge").textContent = "-- / 10";
      document.getElementById("kpiEnergyBar").style.width = "0%";
      document.getElementById("kpiWaterToday").textContent = "-- L";
      document.getElementById("kpiWaterBar").style.width = "0%";
    } else {
      document.getElementById("heroGoalBadge").textContent = `Goal: ${GOAL_LABELS[p.goal]}`;
      document.getElementById("heroGreeting").textContent = `Ready, ${p.name}! Your Agentic Plan is Active`;
      document.getElementById("heroSummary").textContent = a.weeklyTargetNote;

      document.getElementById("overviewCalories").textContent = `${a.calorieTarget} kcal`;
      document.getElementById("overviewMacros").textContent = `P: ${a.macros.protein}g · C: ${a.macros.carbs}g · F: ${a.macros.fats}g`;
      document.getElementById("overviewWorkoutDays").textContent = `${p.workoutDays} Days/wk`;
      document.getElementById("overviewSplitType").textContent = a.splitStrategy;

      const curWeight = m ? m.currentWeight : p.weight;
      const delta = m ? m.weightDelta : 0;
      document.getElementById("kpiCurrentWeight").textContent = `${curWeight} kg`;
      document.getElementById("kpiWeightDelta").textContent = `${delta >= 0 ? "+" : ""}${delta} kg`;
      document.getElementById("kpiBmiText").textContent = `BMI: ${a.bmi} (${a.bmiCategory})`;

      const adherence = m ? m.adherencePct : 0;
      document.getElementById("kpiAdherence").textContent = `${adherence}%`;
      document.getElementById("kpiAdherenceBar").style.width = `${adherence}%`;
      document.getElementById("kpiStreakBadge").textContent = `${m ? m.streak : 0} streak`;

      const energy = m && m.avgEnergy !== null ? m.avgEnergy : null;
      document.getElementById("kpiEnergyAvg").textContent = energy !== null ? `${energy} / 10` : "--";
      document.getElementById("kpiEnergyBadge").textContent = energy !== null ? `${energy} avg` : "No logs";
      document.getElementById("kpiEnergyBar").style.width = energy !== null ? `${energy * 10}%` : "0%";

      const latestWater = m && m.latestLog ? m.latestLog.water : null;
      document.getElementById("kpiWaterGoalBadge").textContent = `Goal: ${a.waterGoalL}L`;
      document.getElementById("kpiWaterToday").textContent = latestWater !== null ? `${latestWater} L` : "-- L";
      document.getElementById("kpiWaterBar").style.width =
        latestWater !== null ? `${clamp((latestWater / a.waterGoalL) * 100, 0, 100)}%` : "0%";
    }

    // Mini agent list
    const agentListEl = document.getElementById("overviewAgentsList");
    const agentEntries = [
      { name: "1. Goal Analysis Agent", desc: state.agentReport.agents.goal || "Waiting for profile input" },
      { name: "2. Workout Planning Agent", desc: state.agentReport.agents.workout || "Waiting for goal analysis" },
      { name: "3. Nutrition Agent", desc: state.agentReport.agents.nutrition || "Waiting for macro targets" },
      { name: "4. Progress Monitoring Agent", desc: state.agentReport.agents.monitoring || "Waiting for daily check-ins" },
      { name: "5. Plan Adjustment Agent", desc: state.agentReport.agents.adjustment || "Monitoring safety & adherence" },
    ];
    agentListEl.innerHTML = agentEntries
      .map(
        (ag) => `
      <div class="agent-mini-row">
        <div>
          <strong>${escapeHTML(ag.name)}</strong>
          <span>${escapeHTML(ag.desc)}</span>
        </div>
        <span class="badge ${state.profile ? "badge-green" : "badge-blue"}">${state.profile ? "Active" : "Standby"}</span>
      </div>`
      )
      .join("");

    // Today's snapshot
    const todayIdx = getTodayDayIndex();
    document.getElementById("todayDayLabel").textContent = DAYS_OF_WEEK[todayIdx];
    const snapEl = document.getElementById("todaySnapshot");

    if (!state.workoutPlan.length || !state.dietPlan.length) {
      snapEl.innerHTML = `<p class="muted">No active workout or meal plan yet. Create a plan to see today's schedule.</p>`;
    } else {
      const todayW = state.workoutPlan[todayIdx];
      const todayD = state.dietPlan[todayIdx];
      snapEl.innerHTML = `
        <div class="snapshot-item">
          <h4>Today's Workout: ${escapeHTML(todayW.focus)}</h4>
          <p class="small-text muted">
            ${
              todayW.isRest
                ? escapeHTML(todayW.restNote)
                : `${todayW.exercises.length} exercises · ~${todayW.durationMin} mins · Status: ${todayW.completed ? "Completed" : "Pending"}`
            }
          </p>
        </div>
        <div class="snapshot-item">
          <h4>Today's Nutrition (${todayD.totals.calories} kcal)</h4>
          <p class="small-text muted">
            Breakfast: ${escapeHTML(todayD.breakfast.title)}<br/>
            Lunch: ${escapeHTML(todayD.lunch.title)}<br/>
            Dinner: ${escapeHTML(todayD.dinner.title)}
          </p>
        </div>`;
    }
  }

  function renderWorkoutSection() {
    const grid = document.getElementById("workoutGrid");
    const summaryEl = document.getElementById("workoutPlanSummary");

    if (!state.workoutPlan.length) {
      summaryEl.textContent = "Generate a profile plan to unlock your tailored weekly split.";
      grid.innerHTML = `<div class="card"><p class="muted">No workout plan generated yet. Go to <strong>User Profile</strong> or click <strong>Load Demo Data</strong>.</p></div>`;
      return;
    }

    summaryEl.textContent = `${GOAL_LABELS[state.profile.goal]} · ${state.profile.workoutDays} active days/week · ${EQUIPMENT_LABELS[state.profile.equipment]}`;

    grid.innerHTML = state.workoutPlan
      .map((dayObj, idx) => {
        const cardClasses = [
          "workout-card",
          dayObj.isRest ? "rest-day" : "",
          dayObj.completed ? "completed-day" : "",
        ]
          .filter(Boolean)
          .join(" ");

        return `
          <article class="${cardClasses}">
            <div class="workout-card-head">
              <div>
                <div class="workout-day-title">${escapeHTML(dayObj.day)}</div>
                <span class="small-text muted">${escapeHTML(dayObj.focus)}</span>
              </div>
              <span class="badge ${dayObj.isRest ? "badge-blue" : dayObj.completed ? "badge-green" : "badge-amber"}">
                ${dayObj.isRest ? "Recovery" : dayObj.completed ? "Completed" : `${dayObj.durationMin} min`}
              </span>
            </div>

            ${
              dayObj.isRest
                ? `<p class="muted small-text">${escapeHTML(dayObj.restNote)}</p>`
                : `<ul class="exercise-list">
                    ${dayObj.exercises
                      .map(
                        (ex) => `
                      <li class="exercise-item">
                        <div class="exercise-name">${escapeHTML(ex.name)}</div>
                        <div class="exercise-specs">${ex.sets} sets × ${escapeHTML(ex.reps)} · Rest ${escapeHTML(ex.rest)}</div>
                      </li>`
                      )
                      .join("")}
                  </ul>`
            }

            <div class="workout-card-foot">
              <span class="small-text muted">${dayObj.isRest ? "Optional mobility" : `${dayObj.exercises.length} exercises`}</span>
              ${
                dayObj.isRest
                  ? `<span class="badge badge-blue">Rest Day</span>`
                  : `<button class="btn btn-sm ${dayObj.completed ? "btn-ghost" : "btn-secondary"} toggle-workout-btn" data-day-idx="${idx}">
                      ${dayObj.completed ? "✓ Completed" : "Mark Complete"}
                    </button>`
              }
            </div>
          </article>
        `;
      })
      .join("");

    grid.querySelectorAll(".toggle-workout-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.dayIdx);
        state.workoutPlan[idx].completed = !state.workoutPlan[idx].completed;
        state.agentReport.monitoring = ProgressMonitoringAgent.run(
          state.profile,
          state.workoutPlan,
          state.progressLogs
        );
        saveState();
        renderAll();
        showToast(
          `${state.workoutPlan[idx].day} marked as ${state.workoutPlan[idx].completed ? "completed" : "pending"}.`
        );
      });
    });
  }

  function renderDietSection() {
    const tabsEl = document.getElementById("dietDayTabs");
    const containerEl = document.getElementById("dietDayContainer");
    const summaryEl = document.getElementById("dietPlanSummary");
    const macroPillsEl = document.getElementById("macroSummaryBadges");

    if (!state.dietPlan.length || !state.goalAnalysis) {
      summaryEl.textContent = "Complete your profile to generate a 7-day allergy-safe meal schedule.";
      macroPillsEl.innerHTML = "";
      tabsEl.innerHTML = "";
      containerEl.innerHTML = `<div class="card"><p class="muted">No meal plan generated yet.</p></div>`;
      return;
    }

    const a = state.goalAnalysis;
    summaryEl.textContent = `${FOOD_PREF_LABELS[state.profile.foodPref]} · Target ~${a.calorieTarget} kcal/day`;
    macroPillsEl.innerHTML = `
      <span class="badge badge-green">${a.calorieTarget} kcal</span>
      <span class="badge badge-blue">Protein ${a.macros.protein}g</span>
      <span class="badge badge-blue">Carbs ${a.macros.carbs}g</span>
      <span class="badge badge-blue">Fats ${a.macros.fats}g</span>
    `;

    const activeIdx = clamp(state.selectedDietDay || 0, 0, 6);
    tabsEl.innerHTML = state.dietPlan
      .map(
        (d, idx) =>
          `<button class="day-tab ${idx === activeIdx ? "active" : ""}" data-diet-day="${idx}">${escapeHTML(d.day)}</button>`
      )
      .join("");

    tabsEl.querySelectorAll(".day-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedDietDay = Number(btn.dataset.dietDay);
        saveState();
        renderDietSection();
      });
    });

    const dayPlan = state.dietPlan[activeIdx];
    const meals = [
      { label: "Breakfast", data: dayPlan.breakfast },
      { label: "Lunch", data: dayPlan.lunch },
      { label: "Evening Snacks", data: dayPlan.snack },
      { label: "Dinner", data: dayPlan.dinner },
    ];

    containerEl.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="card-header" style="margin-bottom:0;">
          <h3>${escapeHTML(dayPlan.day)} Nutrition Totals</h3>
          <div class="macro-pills">
            <span class="badge badge-green">${dayPlan.totals.calories} kcal</span>
            <span class="badge badge-blue">P: ${dayPlan.totals.protein}g</span>
            <span class="badge badge-blue">C: ${dayPlan.totals.carbs}g</span>
            <span class="badge badge-blue">F: ${dayPlan.totals.fats}g</span>
          </div>
        </div>
      </div>
      <div class="diet-meals-grid">
        ${meals
          .map(
            (m) => `
          <article class="meal-card">
            <div class="meal-card-top">
              <span class="meal-type">${escapeHTML(m.label)}</span>
              <span class="badge badge-green">${m.data.calories} kcal</span>
            </div>
            <div class="meal-title">${escapeHTML(m.data.title)}</div>
            <p class="meal-desc">${escapeHTML(m.data.desc)}</p>
            <div class="meal-macros">
              <div class="macro-cell"><strong>${m.data.protein}g</strong>Protein</div>
              <div class="macro-cell"><strong>${m.data.carbs}g</strong>Carbs</div>
              <div class="macro-cell"><strong>${m.data.fats}g</strong>Fats</div>
            </div>
          </article>`
          )
          .join("")}
      </div>
    `;
  }

  function renderProgressSection() {
    const logs = [...state.progressLogs].sort((a, b) => a.date.localeCompare(b.date));
    document.getElementById("progressCountBadge").textContent = `${logs.length} Log${logs.length === 1 ? "" : "s"}`;

    const dateInput = document.getElementById("progDate");
    if (dateInput && !dateInput.value) dateInput.value = getTodayISO();

    // Progress bars
    const barsEl = document.getElementById("progressBarsContainer");
    const m = state.agentReport.monitoring;
    const waterGoal = state.goalAnalysis ? state.goalAnalysis.waterGoalL : 3.0;
    const adherence = m ? m.adherencePct : 0;
    const avgWaterPct = m && m.avgWater !== null ? clamp(Math.round((m.avgWater / waterGoal) * 100), 0, 100) : 0;
    const avgEnergyPct = m && m.avgEnergy !== null ? Math.round(m.avgEnergy * 10) : 0;
    const stepsPct = m && m.avgSteps !== null ? clamp(Math.round((m.avgSteps / 8000) * 100), 0, 100) : 0;

    barsEl.innerHTML = `
      <div>
        <div class="bar-row-head"><span>Workout Adherence</span><strong>${adherence}%</strong></div>
        <div class="progress-track"><div class="progress-fill green" style="width:${adherence}%"></div></div>
      </div>
      <div>
        <div class="bar-row-head"><span>Hydration Goal (${m?.avgWater ?? 0}L / ${waterGoal}L)</span><strong>${avgWaterPct}%</strong></div>
        <div class="progress-track"><div class="progress-fill blue" style="width:${avgWaterPct}%"></div></div>
      </div>
      <div>
        <div class="bar-row-head"><span>Average Energy Level (${m?.avgEnergy ?? "--"} / 10)</span><strong>${avgEnergyPct}%</strong></div>
        <div class="progress-track"><div class="progress-fill ${avgEnergyPct < 50 ? "amber" : "green"}" style="width:${avgEnergyPct}%"></div></div>
      </div>
      <div>
        <div class="bar-row-head"><span>Daily Activity (${m?.avgSteps ?? 0} / 8,000 steps)</span><strong>${stepsPct}%</strong></div>
        <div class="progress-track"><div class="progress-fill blue" style="width:${stepsPct}%"></div></div>
      </div>
    `;

    // Table
    const tbody = document.getElementById("progressTableBody");
    if (!logs.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="muted center-cell">No progress records logged yet.</td></tr>`;
    } else {
      tbody.innerHTML = [...logs]
        .reverse()
        .map(
          (l) => `
        <tr>
          <td>${escapeHTML(l.date)}</td>
          <td><strong>${l.weight} kg</strong></td>
          <td><span class="badge ${l.workoutStatus === "completed" ? "badge-green" : l.workoutStatus === "missed" ? "badge-red" : "badge-blue"}">${escapeHTML(l.workoutStatus)}</span></td>
          <td>${l.water} L</td>
          <td>${Number(l.activity).toLocaleString()} steps</td>
          <td>${l.energy} / 10</td>
          <td class="muted">${escapeHTML(l.notes || "—")}</td>
        </tr>`
        )
        .join("");
    }

    renderCharts();
  }

  function renderCharts() {
    const logs = [...state.progressLogs].sort((a, b) => a.date.localeCompare(b.date));
    drawLineChart("weightChart", logs, (l) => Number(l.weight), "#34d399", "kg");
    drawDualChart("wellnessChart", logs);
  }

  function drawLineChart(canvasId, logs, valueFn, strokeColor, unit) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!logs.length) {
      ctx.fillStyle = "#64748b";
      ctx.font = "14px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Log daily progress to visualize your weight trend.", w / 2, h / 2);
      return;
    }

    const pad = { top: 24, right: 24, bottom: 34, left: 48 };
    const values = logs.map(valueFn);
    const minVal = Math.min(...values) - 1;
    const maxVal = Math.max(...values) + 1;
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    // Grid lines
    ctx.strokeStyle = "rgba(148,163,184,0.14)";
    ctx.lineWidth = 1;
    ctx.font = "11px Inter, sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";

    for (let i = 0; i <= 4; i++) {
      const y = pad.top + (plotH * i) / 4;
      const val = roundTo(maxVal - ((maxVal - minVal) * i) / 4, 1);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.fillText(`${val}`, pad.left - 8, y + 4);
    }

    const points = logs.map((l, idx) => {
      const x = logs.length === 1 ? pad.left + plotW / 2 : pad.left + (plotW * idx) / (logs.length - 1);
      const y = pad.top + plotH - ((values[idx] - minVal) / (maxVal - minVal || 1)) * plotH;
      return { x, y, label: l.date.slice(5), val: values[idx] };
    });

    // Area gradient
    if (points.length > 1) {
      const grad = ctx.createLinearGradient(0, pad.top, 0, h - pad.bottom);
      grad.addColorStop(0, "rgba(16, 185, 129, 0.28)");
      grad.addColorStop(1, "rgba(16, 185, 129, 0.0)");
      ctx.beginPath();
      ctx.moveTo(points[0].x, h - pad.bottom);
      points.forEach((p) => ctx.lineTo(p.x, p.y));
      ctx.lineTo(points[points.length - 1].x, h - pad.bottom);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Line
    ctx.beginPath();
    points.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Points & labels
    points.forEach((p) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = strokeColor;
      ctx.fill();
      ctx.strokeStyle = "#0a101d";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#e2e8f0";
      ctx.font = "10px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`${p.val}${unit}`, p.x, p.y - 9);
      ctx.fillStyle = "#64748b";
      ctx.fillText(p.label, p.x, h - 12);
    });
  }

  function drawDualChart(canvasId, logs) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    if (!logs.length) {
      ctx.fillStyle = "#64748b";
      ctx.font = "14px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("Log energy & water intake to visualize recovery.", w / 2, h / 2);
      return;
    }

    const pad = { top: 28, right: 20, bottom: 34, left: 36 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;

    // Legend
    ctx.font = "11px Inter, sans-serif";
    ctx.fillStyle = "#38bdf8";
    ctx.textAlign = "left";
    ctx.fillText("■ Energy (1–10)", pad.left, 16);
    ctx.fillStyle = "#10b981";
    ctx.fillText("■ Water (L × 2 scale)", pad.left + 115, 16);

    const groupW = plotW / logs.length;
    const barW = Math.min(18, Math.max(6, groupW * 0.28));

    logs.forEach((l, idx) => {
      const centerX = pad.left + groupW * idx + groupW / 2;
      const energyH = (clamp(Number(l.energy), 0, 10) / 10) * plotH;
      const waterH = (clamp(Number(l.water) * 2, 0, 10) / 10) * plotH;

      // Energy bar
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(centerX - barW - 2, pad.top + plotH - energyH, barW, energyH);

      // Water bar
      ctx.fillStyle = "#10b981";
      ctx.fillRect(centerX + 2, pad.top + plotH - waterH, barW, waterH);

      // X-axis date
      ctx.fillStyle = "#64748b";
      ctx.font = "10px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(l.date.slice(5), centerX, h - 12);
    });
  }

  function renderRecommendationsSection() {
    const grid = document.getElementById("agentCardsGrid");
    const adjList = document.getElementById("adjustmentsList");
    const traceEl = document.getElementById("agentTraceLog");
    const statusBadge = document.getElementById("adjustmentStatusBadge");

    const agentsInfo = [
      {
        title: "1. Goal Analysis Agent",
        tag: "Biometrics",
        text: state.agentReport.agents.goal || "Computes BMI, BMR, TDEE, and safe caloric/macro guardrails.",
      },
      {
        title: "2. Workout Planning Agent",
        tag: "Training",
        text: state.agentReport.agents.workout || "Architects 7-day split based on equipment, experience, and goal.",
      },
      {
        title: "3. Nutrition Agent",
        tag: "Dietary",
        text: state.agentReport.agents.nutrition || "Generates 7-day allergen-filtered meal schedule matching macro targets.",
      },
      {
        title: "4. Progress Monitoring Agent",
        tag: "Telemetry",
        text: state.agentReport.agents.monitoring || "Evaluates adherence, weight velocity, hydration, and fatigue signals.",
      },
      {
        title: "5. Plan Adjustment Agent",
        tag: "Safety & Adapt",
        text: state.agentReport.agents.adjustment || "Detects missed sessions, low energy, or plateaus and suggests safe tweaks.",
      },
    ];

    grid.innerHTML = agentsInfo
      .map(
        (ag) => `
      <article class="agent-card">
        <div class="agent-card-head">
          <h4>${escapeHTML(ag.title)}</h4>
          <span class="badge badge-blue">${escapeHTML(ag.tag)}</span>
        </div>
        <p>${escapeHTML(ag.text)}</p>
      </article>`
      )
      .join("");

    const adjustments = state.agentReport.adjustments || [];
    const hasWarn = adjustments.some((a) => a.severity === "warn" && !a.applied);
    statusBadge.className = `badge ${hasWarn ? "badge-amber" : "badge-green"}`;
    statusBadge.textContent = hasWarn ? "Adjustment Suggested" : "On Track";

    if (!adjustments.length) {
      adjList.innerHTML = `<p class="muted">Run the agent pipeline to evaluate your current plan and progress.</p>`;
    } else {
      adjList.innerHTML = adjustments
        .map(
          (adj) => `
        <div class="adjustment-item ${adj.severity}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <h4>${escapeHTML(adj.title)}</h4>
            ${adj.applied ? `<span class="badge badge-green">Applied</span>` : ""}
          </div>
          <p>${escapeHTML(adj.reason)}</p>
        </div>`
        )
        .join("");

      if (state.agentReport.llmAdvice) {
        adjList.innerHTML += `
          <div class="adjustment-item success">
            <h4>Optional LLM Coaching Note</h4>
            <p>${escapeHTML(state.agentReport.llmAdvice)}</p>
          </div>`;
      }
    }

    const trace = state.agentReport.trace || [];
    if (!trace.length) {
      traceEl.innerHTML = `<div class="trace-line term-muted">No agent pipeline trace yet. Click "Run All 5 Agents" to inspect step-by-step reasoning.</div>`;
    } else {
      traceEl.innerHTML = trace
        .map(
          (t) =>
            `<div class="trace-line"><span class="trace-agent">[${escapeHTML(t.agent)}]</span> ${escapeHTML(t.msg)}</div>`
        )
        .join("");
      traceEl.scrollTop = traceEl.scrollHeight;
    }
  }

  // ==========================================================================
  // Profile & Progress Form Handlers
  // ==========================================================================
  function syncProfileFormFromState() {
    const p = state.profile;
    if (!p) return;
    document.getElementById("profName").value = p.name || "";
    document.getElementById("profAge").value = p.age || "";
    document.getElementById("profGender").value = p.gender || "prefer_not_to_say";
    document.getElementById("profHeight").value = p.height || "";
    document.getElementById("profWeight").value = p.weight || "";
    document.getElementById("profExperience").value = p.experience || "beginner";
    document.getElementById("profGoal").value = p.goal || "weight_loss";
    document.getElementById("profWorkoutDays").value = String(p.workoutDays || 4);
    document.getElementById("profFoodPref").value = p.foodPref || "balanced";
    document.getElementById("profEquipment").value = p.equipment || "bodyweight";
    document.getElementById("profRestrictionsNotes").value = p.restrictionsNotes || "";

    document.querySelectorAll("#restrictionCheckboxes input[type='checkbox']").forEach((cb) => {
      cb.checked = (p.restrictions || []).includes(cb.value);
    });
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    const errBox = document.getElementById("profileErrorBox");
    errBox.classList.add("hidden");

    const name = document.getElementById("profName").value.trim();
    const age = Number(document.getElementById("profAge").value);
    const gender = document.getElementById("profGender").value;
    const height = Number(document.getElementById("profHeight").value);
    const weight = Number(document.getElementById("profWeight").value);
    const experience = document.getElementById("profExperience").value;
    const goal = document.getElementById("profGoal").value;
    const workoutDays = Number(document.getElementById("profWorkoutDays").value);
    const foodPref = document.getElementById("profFoodPref").value;
    const equipment = document.getElementById("profEquipment").value;
    const restrictionsNotes = document.getElementById("profRestrictionsNotes").value.trim();

    const restrictions = Array.from(
      document.querySelectorAll("#restrictionCheckboxes input[type='checkbox']:checked")
    ).map((cb) => cb.value);

    const errors = [];
    if (!name || name.length < 2) errors.push("Please enter your name (at least 2 characters).");
    if (!Number.isFinite(age) || age < 13 || age > 100) errors.push("Age must be between 13 and 100.");
    if (!Number.isFinite(height) || height < 100 || height > 250) errors.push("Height must be between 100 and 250 cm.");
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) errors.push("Weight must be between 30 and 300 kg.");

    if (errors.length) {
      errBox.textContent = errors.join(" ");
      errBox.classList.remove("hidden");
      return;
    }

    state.profile = {
      name,
      age,
      gender,
      height,
      weight,
      experience,
      goal,
      workoutDays,
      foodPref,
      equipment,
      restrictions,
      restrictionsNotes,
    };

    await runAgentPipeline({ includeLLM: true });
    document.getElementById("profileSavedBadge").textContent = "Saved & Active";
    showToast("Profile saved! All 5 AI agents generated your 7-day plan.", "success");
    navigateTo("overview");
  }

  async function handleProgressSubmit(e) {
    e.preventDefault();
    const errBox = document.getElementById("progressErrorBox");
    errBox.classList.add("hidden");

    if (!state.profile) {
      errBox.textContent = "Please create and save your User Profile before logging progress.";
      errBox.classList.remove("hidden");
      return;
    }

    const date = document.getElementById("progDate").value;
    const weight = Number(document.getElementById("progWeight").value);
    const workoutStatus = document.getElementById("progWorkoutStatus").value;
    const water = Number(document.getElementById("progWater").value);
    const activity = Number(document.getElementById("progActivity").value);
    const energy = Number(document.getElementById("progEnergy").value);
    const notes = document.getElementById("progNotes").value.trim();

    const errors = [];
    if (!date) errors.push("Please select a valid date.");
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) errors.push("Weight must be between 30 and 300 kg.");
    if (!Number.isFinite(water) || water < 0 || water > 10) errors.push("Water intake must be between 0 and 10 L.");
    if (!Number.isFinite(activity) || activity < 0 || activity > 60000) errors.push("Activity steps must be 0–60,000.");

    if (errors.length) {
      errBox.textContent = errors.join(" ");
      errBox.classList.remove("hidden");
      return;
    }

    addOrUpdateProgressLog({ date, weight, workoutStatus, water, activity, energy, notes });
    await runAgentPipeline({ includeLLM: false });
    document.getElementById("progNotes").value = "";
    showToast("Progress recorded and evaluated by Monitoring & Adjustment agents.", "success");
  }

  function addOrUpdateProgressLog(entry) {
    const existingIdx = state.progressLogs.findIndex((l) => l.date === entry.date);
    const logItem = {
      id: existingIdx >= 0 ? state.progressLogs[existingIdx].id : Date.now(),
      ...entry,
    };
    if (existingIdx >= 0) {
      state.progressLogs[existingIdx] = logItem;
    } else {
      state.progressLogs.push(logItem);
    }
  }

  async function loadDemoData() {
    state.profile = {
      name: "Jordan Taylor",
      age: 28,
      gender: "prefer_not_to_say",
      height: 175,
      weight: 81.0,
      experience: "intermediate",
      goal: "weight_loss",
      workoutDays: 4,
      foodPref: "high_protein",
      equipment: "dumbbells",
      restrictions: ["nut_free"],
      restrictionsNotes: "",
    };

    const today = new Date();
    const demoLogs = [
      { offset: -8, weight: 81.0, workoutStatus: "completed", water: 2.6, activity: 8400, energy: 7, notes: "Strong start on Upper Body." },
      { offset: -6, weight: 80.7, workoutStatus: "completed", water: 2.8, activity: 9100, energy: 8, notes: "Lower body goblet squats felt smooth." },
      { offset: -4, weight: 80.9, workoutStatus: "missed", water: 1.9, activity: 4800, energy: 4, notes: "Late work shift, felt fatigued." },
      { offset: -2, weight: 80.9, workoutStatus: "missed", water: 2.0, activity: 5100, energy: 4, notes: "Low energy, poor sleep." },
      { offset: 0, weight: 80.8, workoutStatus: "completed", water: 2.5, activity: 7900, energy: 6, notes: "Back on track today." },
    ];

    state.progressLogs = demoLogs.map((d, i) => {
      const dt = new Date(today.getTime() + d.offset * 86400000);
      const iso = getDateISO(dt);
      return {
        id: Date.now() + i,
        date: iso,
        weight: d.weight,
        workoutStatus: d.workoutStatus,
        water: d.water,
        activity: d.activity,
        energy: d.energy,
        notes: d.notes,
      };
    });

    syncProfileFormFromState();
    await runAgentPipeline({ includeLLM: false });
    showToast("Demo athlete & 5 progress logs loaded! Check AI Recommendations.", "success");
  }

  function resetAllData() {
    localStorage.removeItem(STORAGE_KEY);
    state = createInitialState();
    document.getElementById("profileForm").reset();
    document.getElementById("progressForm").reset();
    document.getElementById("progDate").value = getTodayISO();
    document.getElementById("progEnergy").value = 7;
    document.getElementById("progEnergyVal").textContent = "7";
    renderAll();
    showToast("All FitCoach profile and progress data cleared.", "warn");
  }

  // ==========================================================================
  // CLI Terminal Engine
  // ==========================================================================
  function printTerminal(text, cssClass = "term-info") {
    const out = document.getElementById("terminalOutput");
    if (!out) return;
    const div = document.createElement("div");
    div.className = `term-line ${cssClass}`;
    div.textContent = text;
    out.appendChild(div);
    out.scrollTop = out.scrollHeight;
  }

  function printTerminalBanner() {
    printTerminal("======================================================================", "term-muted");
    printTerminal("  FitCoach Agentic AI CLI v1.0  |  Local 5-Agent Fitness Shell", "term-success");
    printTerminal("  Type 'help' to list commands, or click a quick-command chip above.", "term-info");
    printTerminal("======================================================================", "term-muted");
  }

  function parseCliFlags(tokens) {
    const flags = {};
    const args = [];
    for (const tok of tokens) {
      if (tok.startsWith("--")) {
        const eqIdx = tok.indexOf("=");
        if (eqIdx > -1) {
          flags[tok.slice(2, eqIdx).toLowerCase()] = tok.slice(eqIdx + 1).replace(/^["']|["']$/g, "");
        } else {
          flags[tok.slice(2).toLowerCase()] = true;
        }
      } else {
        args.push(tok);
      }
    }
    return { flags, args };
  }

  function tokenizeCli(input) {
    const regex = /[^\s"']+|"([^"]*)"|'([^']*)'/g;
    const tokens = [];
    let match;
    while ((match = regex.exec(input)) !== null) {
      tokens.push(match[1] ?? match[2] ?? match[0]);
    }
    return tokens;
  }

  async function executeCliCommand(rawInput) {
    const trimmed = rawInput.trim();
    if (!trimmed) return;

    printTerminal(`fitcoach@cli:~$ ${trimmed}`, "term-cmd");
    cliHistory.push(trimmed);
    cliHistoryIndex = cliHistory.length;

    // Handle active interactive session (track-progress wizard or reset confirm)
    if (cliInteractiveSession) {
      await handleInteractiveCliInput(trimmed);
      return;
    }

    const tokens = tokenizeCli(trimmed);
    const cmd = (tokens[0] || "").toLowerCase();
    const { flags, args } = parseCliFlags(tokens.slice(1));

    switch (cmd) {
      case "help":
        printTerminal(
          [
            "Available FitCoach CLI Commands:",
            "  help              Show this command reference",
            "  create-plan       Run Goal, Workout & Nutrition agents from profile",
            "                    Optional flags: --goal=weight_loss|muscle_gain|weight_maintenance|improve_fitness|improve_strength",
            "                                    --days=2..6 --equipment=bodyweight|dumbbells|full_gym --diet=balanced|vegan|vegetarian|high_protein|low_carb",
            "  show-workout      Display 7-day workout plan (optional: show-workout monday)",
            "  show-diet         Display 7-day meal plan (optional: show-diet tuesday)",
            "  track-progress    Log daily metrics interactively or with flags:",
            '                    e.g. track-progress --weight=77.5 --workout=completed --water=2.8 --activity=8500 --energy=8 --notes="Felt strong"',
            "  analyze-progress  Run Progress Monitoring & Plan Adjustment agents",
            "  adjust-plan       View adaptive recommendations (add --apply to apply them)",
            "  profile           Show current saved athlete profile",
            "  status            Show quick dashboard KPI summary",
            "  clear             Clear terminal output",
            "  reset             Reset LocalStorage profile & logs (use reset --confirm to skip prompt)",
          ].join("\n"),
          "term-info"
        );
        break;

      case "clear":
        document.getElementById("terminalOutput").innerHTML = "";
        printTerminalBanner();
        break;

      case "create-plan": {
        if (!state.profile) {
          state.profile = {
            name: flags.name || "CLI Athlete",
            age: Number(flags.age) || 28,
            gender: flags.gender || "prefer_not_to_say",
            height: Number(flags.height) || 175,
            weight: Number(flags.weight) || 76,
            experience: flags.experience || "beginner",
            goal: GOAL_LABELS[flags.goal] ? flags.goal : "improve_fitness",
            workoutDays: clamp(Number(flags.days) || 4, 2, 6),
            foodPref: FOOD_PREF_LABELS[flags.diet] ? flags.diet : "balanced",
            equipment: EQUIPMENT_LABELS[flags.equipment] ? flags.equipment : "bodyweight",
            restrictions: [],
            restrictionsNotes: "",
          };
          printTerminal("No profile saved yet — initialized CLI Athlete profile (customize anytime in User Profile).", "term-warn");
        } else {
          if (flags.goal && GOAL_LABELS[flags.goal]) state.profile.goal = flags.goal;
          if (flags.days) state.profile.workoutDays = clamp(Number(flags.days), 2, 6);
          if (flags.diet && FOOD_PREF_LABELS[flags.diet]) state.profile.foodPref = flags.diet;
          if (flags.equipment && EQUIPMENT_LABELS[flags.equipment]) state.profile.equipment = flags.equipment;
        }
        syncProfileFormFromState();
        await runAgentPipeline({ includeLLM: false });
        printTerminal("✓ Multi-Agent Pipeline Executed:", "term-success");
        printTerminal(`  [Goal Analysis]    ${state.agentReport.agents.goal}`, "term-info");
        printTerminal(`  [Workout Planner]  ${state.agentReport.agents.workout}`, "term-info");
        printTerminal(`  [Nutrition Agent]  ${state.agentReport.agents.nutrition}`, "term-info");
        break;
      }

      case "show-workout": {
        if (!state.workoutPlan.length) {
          printTerminal("No workout plan found. Run 'create-plan' first.", "term-warn");
          break;
        }
        const dayFilter = (args[0] || "").toLowerCase();
        const items = dayFilter
          ? state.workoutPlan.filter((d) => d.day.toLowerCase().startsWith(dayFilter))
          : state.workoutPlan;

        if (!items.length) {
          printTerminal(`No workout day matching '${args[0]}'. Try monday..sunday.`, "term-error");
          break;
        }

        const lines = items.map((d) => {
          if (d.isRest) {
            return `[${d.day}] ${d.focus}\n  -> ${d.restNote}`;
          }
          const exLines = d.exercises
            .map((ex, i) => `  ${i + 1}. ${ex.name} — ${ex.sets}x${ex.reps} (Rest ${ex.rest})`)
            .join("\n");
          return `[${d.day}] ${d.focus} (~${d.durationMin} min) [${d.completed ? "DONE" : "PENDING"}]\n${exLines}`;
        });
        printTerminal(lines.join("\n\n"), "term-info");
        break;
      }

      case "show-diet": {
        if (!state.dietPlan.length) {
          printTerminal("No diet plan found. Run 'create-plan' first.", "term-warn");
          break;
        }
        const dayFilter = (args[0] || "").toLowerCase();
        const items = dayFilter
          ? state.dietPlan.filter((d) => d.day.toLowerCase().startsWith(dayFilter))
          : state.dietPlan;

        if (!items.length) {
          printTerminal(`No diet day matching '${args[0]}'. Try monday..sunday.`, "term-error");
          break;
        }

        const lines = items.map((d) => {
          return [
            `[${d.day}] Total: ${d.totals.calories} kcal (P:${d.totals.protein}g C:${d.totals.carbs}g F:${d.totals.fats}g)`,
            `  Breakfast : ${d.breakfast.title} (${d.breakfast.calories} kcal)`,
            `  Lunch     : ${d.lunch.title} (${d.lunch.calories} kcal)`,
            `  Snack     : ${d.snack.title} (${d.snack.calories} kcal)`,
            `  Dinner    : ${d.dinner.title} (${d.dinner.calories} kcal)`,
          ].join("\n");
        });
        printTerminal(lines.join("\n\n"), "term-info");
        break;
      }

      case "track-progress": {
        if (!state.profile) {
          printTerminal("Please run 'create-plan' or save a User Profile before tracking progress.", "term-warn");
          break;
        }
        if (flags.weight !== undefined) {
          const weight = Number(flags.weight);
          const water = flags.water !== undefined ? Number(flags.water) : 2.5;
          const activity = flags.activity !== undefined ? Number(flags.activity) : 7500;
          const energy = flags.energy !== undefined ? Number(flags.energy) : 7;
          const workoutStatus = ["completed", "partial", "missed", "rest"].includes(flags.workout)
            ? flags.workout
            : "completed";
          const notes = flags.notes || "";

          if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
            printTerminal("Invalid --weight value (must be 30–300 kg).", "term-error");
            break;
          }
          addOrUpdateProgressLog({
            date: flags.date || getTodayISO(),
            weight: roundTo(weight, 1),
            workoutStatus,
            water: clamp(water, 0, 10),
            activity: clamp(activity, 0, 60000),
            energy: clamp(energy, 1, 10),
            notes,
          });
          await runAgentPipeline({ includeLLM: false });
          printTerminal(
            `✓ Logged for ${flags.date || getTodayISO()}: ${weight}kg | Workout: ${workoutStatus} | Water: ${water}L | Energy: ${energy}/10`,
            "term-success"
          );
          printTerminal(`  [Monitoring Agent] ${state.agentReport.agents.monitoring}`, "term-info");
        } else {
          // Start interactive prompt wizard
          cliInteractiveSession = {
            type: "track",
            step: 0,
            data: { date: getTodayISO() },
          };
          printTerminal("Interactive Progress Logger started (type 'cancel' anytime to abort):", "term-success");
          printTerminal(`1/5 Enter current weight in kg (e.g. ${state.profile.weight}):`, "term-info");
        }
        break;
      }

      case "analyze-progress": {
        if (!state.profile) {
          printTerminal("No profile configured. Run 'create-plan' first.", "term-warn");
          break;
        }
        await runAgentPipeline({ includeLLM: false });
        const m = state.agentReport.monitoring;
        printTerminal("=== Progress Monitoring Agent Report ===", "term-success");
        printTerminal(`  Logs Recorded    : ${m.totalLogs}`, "term-info");
        printTerminal(`  Workout Adherence: ${m.adherencePct}% (Streak: ${m.streak})`, "term-info");
        printTerminal(`  Current Weight   : ${m.currentWeight} kg (${m.weightDelta >= 0 ? "+" : ""}${m.weightDelta} kg vs baseline)`, "term-info");
        printTerminal(`  Avg Energy       : ${m.avgEnergy ?? "N/A"} / 10`, "term-info");
        printTerminal(`  Avg Water        : ${m.avgWater ?? "N/A"} L`, "term-info");
        printTerminal(`  Avg Steps        : ${m.avgSteps ?? "N/A"}`, "term-info");
        printTerminal(`  Summary          : ${m.summary}`, "term-info");
        break;
      }

      case "adjust-plan": {
        if (!state.profile) {
          printTerminal("No profile configured. Run 'create-plan' first.", "term-warn");
          break;
        }
        await runAgentPipeline({ includeLLM: false });
        const adjs = state.agentReport.adjustments;
        printTerminal("=== Plan Adjustment Agent Recommendations ===", "term-success");
        adjs.forEach((a, i) => {
          printTerminal(`  ${i + 1}. [${a.severity.toUpperCase()}] ${a.title}${a.applied ? " (APPLIED)" : ""}`, "term-info");
          printTerminal(`     ${a.reason}`, "term-muted");
        });
        if (flags.apply) {
          const res = applyRecommendedAdjustments();
          printTerminal(`✓ Applied ${res.appliedCount} adjustment(s): ${res.messages.join(" ")}`, "term-success");
        } else {
          printTerminal("Tip: Run 'adjust-plan --apply' to automatically apply actionable adjustments.", "term-warn");
        }
        break;
      }

      case "profile":
        if (!state.profile) {
          printTerminal("No user profile saved.", "term-warn");
        } else {
          const p = state.profile;
          printTerminal(
            [
              `Name       : ${p.name} (${p.age} yrs)`,
              `Body       : ${p.height} cm, ${p.weight} kg`,
              `Goal       : ${GOAL_LABELS[p.goal]}`,
              `Schedule   : ${p.workoutDays} days/week (${p.experience})`,
              `Equipment  : ${EQUIPMENT_LABELS[p.equipment]}`,
              `Nutrition  : ${FOOD_PREF_LABELS[p.foodPref]}`,
            ].join("\n"),
            "term-info"
          );
        }
        break;

      case "status":
        if (!state.profile || !state.goalAnalysis) {
          printTerminal("System Status: Standby (no active plan). Run 'create-plan'.", "term-warn");
        } else {
          const a = state.goalAnalysis;
          const m = state.agentReport.monitoring;
          printTerminal(
            `Goal: ${GOAL_LABELS[state.profile.goal]} | Target: ${a.calorieTarget} kcal | Adherence: ${m?.adherencePct ?? 0}% | Weight: ${m?.currentWeight ?? state.profile.weight} kg`,
            "term-success"
          );
        }
        break;

      case "reset":
        if (flags.confirm) {
          resetAllData();
          printTerminal("✓ All LocalStorage data has been reset.", "term-warn");
        } else {
          cliInteractiveSession = { type: "reset_confirm" };
          printTerminal("WARNING: This will permanently clear your profile, plans, and progress logs. Type 'yes' to confirm or 'no' to cancel:", "term-warn");
        }
        break;

      default:
        printTerminal(`Unknown command '${cmd}'. Type 'help' to view supported commands.`, "term-error");
    }
  }

  async function handleInteractiveCliInput(input) {
    const low = input.toLowerCase();
    if (low === "cancel" || low === "exit") {
      cliInteractiveSession = null;
      printTerminal("Interactive session cancelled.", "term-muted");
      return;
    }

    if (cliInteractiveSession.type === "reset_confirm") {
      cliInteractiveSession = null;
      if (low === "y" || low === "yes") {
        resetAllData();
        printTerminal("✓ All LocalStorage data has been reset.", "term-warn");
      } else {
        printTerminal("Reset cancelled.", "term-info");
      }
      return;
    }

    if (cliInteractiveSession.type === "track") {
      const s = cliInteractiveSession;
      if (s.step === 0) {
        const w = Number(input);
        if (!Number.isFinite(w) || w < 30 || w > 300) {
          printTerminal("Invalid weight. Enter a number between 30 and 300:", "term-error");
          return;
        }
        s.data.weight = roundTo(w, 1);
        s.step = 1;
        printTerminal("2/5 Workout status? (completed / partial / missed / rest):", "term-info");
      } else if (s.step === 1) {
        if (!["completed", "partial", "missed", "rest"].includes(low)) {
          printTerminal("Please enter one of: completed, partial, missed, rest:", "term-error");
          return;
        }
        s.data.workoutStatus = low;
        s.step = 2;
        printTerminal("3/5 Water intake today in Liters (e.g. 2.5):", "term-info");
      } else if (s.step === 2) {
        const water = Number(input);
        if (!Number.isFinite(water) || water < 0 || water > 10) {
          printTerminal("Enter water intake between 0 and 10 Liters:", "term-error");
          return;
        }
        s.data.water = roundTo(water, 1);
        s.step = 3;
        printTerminal("4/5 Daily activity steps (e.g. 8000):", "term-info");
      } else if (s.step === 3) {
        const steps = Number(input);
        if (!Number.isFinite(steps) || steps < 0 || steps > 60000) {
          printTerminal("Enter steps between 0 and 60000:", "term-error");
          return;
        }
        s.data.activity = Math.round(steps);
        s.step = 4;
        printTerminal("5/5 Energy level 1–10 (e.g. 7):", "term-info");
      } else if (s.step === 4) {
        const energy = Number(input);
        if (!Number.isFinite(energy) || energy < 1 || energy > 10) {
          printTerminal("Enter energy between 1 and 10:", "term-error");
          return;
        }
        s.data.energy = Math.round(energy);
        s.data.notes = "Logged via CLI Terminal";
        cliInteractiveSession = null;

        addOrUpdateProgressLog(s.data);
        await runAgentPipeline({ includeLLM: false });
        printTerminal(
          `✓ Progress saved for ${s.data.date}: ${s.data.weight} kg | ${s.data.workoutStatus} | ${s.data.water}L | Energy ${s.data.energy}/10`,
          "term-success"
        );
        printTerminal(`  [Monitoring Agent] ${state.agentReport.agents.monitoring}`, "term-info");
      }
    }
  }

  // ==========================================================================
  // API Modal Handlers
  // ==========================================================================
  function openApiModal() {
    document.getElementById("apiModeSelect").value = state.apiSettings.mode;
    document.getElementById("apiEndpointInput").value = state.apiSettings.endpoint;
    document.getElementById("apiModelInput").value = state.apiSettings.model;
    document.getElementById("apiKeyInput").value = state.apiSettings.apiKey;
    document.getElementById("apiModal").classList.remove("hidden");
  }

  function closeApiModal() {
    document.getElementById("apiModal").classList.add("hidden");
  }

  // ==========================================================================
  // Event Listeners & Initialization
  // ==========================================================================
  function init() {
    // Sidebar navigation
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => navigateTo(btn.dataset.section));
    });

    // Jump CTAs
    document.querySelectorAll("[data-jump]").forEach((btn) => {
      btn.addEventListener("click", () => navigateTo(btn.dataset.jump));
    });

    // Mobile drawer
    const sidebar = document.getElementById("sidebar");
    const backdrop = document.getElementById("sidebarBackdrop");
    document.getElementById("mobileMenuBtn").addEventListener("click", () => {
      sidebar.classList.toggle("open");
      backdrop.classList.toggle("open");
    });
    backdrop.addEventListener("click", () => {
      sidebar.classList.remove("open");
      backdrop.classList.remove("open");
    });

    // Forms
    document.getElementById("profileForm").addEventListener("submit", handleProfileSubmit);
    document.getElementById("progressForm").addEventListener("submit", handleProgressSubmit);

    // Energy slider readout
    const energyInput = document.getElementById("progEnergy");
    const energyVal = document.getElementById("progEnergyVal");
    energyInput.addEventListener("input", () => {
      energyVal.textContent = energyInput.value;
    });

    // Buttons
    document.getElementById("quickDemoBtn").addEventListener("click", loadDemoData);
    document.getElementById("quickRunAgentsBtn").addEventListener("click", async () => {
      const ok = await runAgentPipeline({ includeLLM: true });
      if (ok) showToast("All 5 agents completed analysis!", "success");
    });
    document.getElementById("runAgentsDeepBtn").addEventListener("click", async () => {
      const ok = await runAgentPipeline({ includeLLM: true });
      if (ok) showToast("Multi-agent trace updated.", "success");
    });
    document.getElementById("applyAdjustmentBtn").addEventListener("click", applyRecommendedAdjustments);

    document.getElementById("regenWorkoutBtn").addEventListener("click", () => {
      if (!state.profile || !state.goalAnalysis) {
        showToast("Please save your User Profile first.", "warn");
        return;
      }
      const wRes = WorkoutPlanningAgent.run(state.profile, state.goalAnalysis, state.workoutPlan);
      state.workoutPlan = wRes.plan;
      saveState();
      renderAll();
      showToast("7-day workout schedule regenerated.", "success");
    });

    document.getElementById("resetProfileBtn").addEventListener("click", () => {
      if (confirm("Reset all FitCoach profile, plans, and progress history?")) {
        resetAllData();
      }
    });

    document.getElementById("clearProgressBtn").addEventListener("click", async () => {
      if (!state.progressLogs.length) return;
      if (confirm("Clear all recorded progress logs?")) {
        state.progressLogs = [];
        if (state.profile) await runAgentPipeline({ includeLLM: false });
        else {
          saveState();
          renderAll();
        }
        showToast("Progress logs cleared.", "warn");
      }
    });

    // CLI Terminal
    document.getElementById("terminalForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById("terminalInput");
      const val = inputEl.value;
      inputEl.value = "";
      await executeCliCommand(val);
    });

    document.getElementById("terminalInput").addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp") {
        e.preventDefault();
        if (cliHistory.length && cliHistoryIndex > 0) {
          cliHistoryIndex--;
          e.target.value = cliHistory[cliHistoryIndex];
        }
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (cliHistoryIndex < cliHistory.length - 1) {
          cliHistoryIndex++;
          e.target.value = cliHistory[cliHistoryIndex];
        } else {
          cliHistoryIndex = cliHistory.length;
          e.target.value = "";
        }
      }
    });

    document.querySelectorAll(".cmd-chip").forEach((chip) => {
      chip.addEventListener("click", async () => {
        await executeCliCommand(chip.dataset.cmd);
      });
    });

    // API Settings Modal
    document.getElementById("openApiSettingsBtn").addEventListener("click", openApiModal);
    document.getElementById("closeApiModalBtn").addEventListener("click", closeApiModal);
    document.getElementById("closeApiModalBackdrop").addEventListener("click", closeApiModal);
    document.getElementById("disableApiBtn").addEventListener("click", () => {
      state.apiSettings.mode = "local";
      state.apiSettings.apiKey = "";
      saveState();
      renderEngineBadge();
      closeApiModal();
      showToast("Switched to 100% local rule-based agent simulation.", "success");
    });

    document.getElementById("apiSettingsForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.apiSettings.mode = document.getElementById("apiModeSelect").value;
      state.apiSettings.endpoint = document.getElementById("apiEndpointInput").value.trim();
      state.apiSettings.model = document.getElementById("apiModelInput").value.trim() || "gpt-4o-mini";
      state.apiSettings.apiKey = document.getElementById("apiKeyInput").value.trim();
      saveState();
      renderEngineBadge();
      closeApiModal();
      showToast("AI Engine settings updated.", "success");
    });

    // Initial hydration
    document.getElementById("progDate").value = getTodayISO();
    syncProfileFormFromState();
    printTerminalBanner();
    renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
