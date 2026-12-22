'use strict';
/* Health Bot's swap mapping, 22 Dec 2026, as it was given: name | patterns (main first) |
   difficulty | explosive. The built-in list (seed.js) is checked against it. Not a test itself. */
module.exports = `Pull-ups | pull | 3 | no
Explosive High Pull-ups | pull | 5 | yes
Inverted Rows | pull | 2 | no
Straight-bar Dips | push | 4 | no
Push-ups | push | 2 | no
Box Jumps | squat | 4 | yes
Dead Hang | none | - | no
Plank | trunk | 2 | no
Romanian Deadlift | hinge | 3 | no
Bulgarian Split Squat | lunge | 4 | no
Pistol Squat Progression | squat | 5 | no
Toes-to-bar Ladder | trunk | 4 | no
L-sit & Dragon Flag | trunk | 5 | no
Muscle-ups | pull, push | 5 | yes
Scapular Pull-ups | pull | 2 | no
Band Pull-Aparts | pull | 1 | no
Hollow Hold | trunk | 3 | no
Box Step-ups | lunge, squat | 2 | no
Dead Bug | trunk | 1 | no
Superman | trunk | 3 | no
Chin-ups | pull | 3 | no
Pike Push-ups | push | 3 | no
Handstand Push-ups | push | 5 | no
Goblet Squat | squat | 2 | no
Kettlebell Swing | hinge | 4 | yes
Single-leg Glute Bridge | hinge | 2 | no
Reverse Lunge | lunge | 3 | no
Calf Raises | none | - | no
Side Plank | trunk | 2 | no
Hanging Knee Raise | trunk | 3 | no
Farmer's Carry | carry | 2 | no
Band Face Pulls | pull | 1 | no
Easy Run | none | - | no
Long Trail Run | none | - | no
Walk-Run Intervals | none | - | no
Hill Repeats | none | - | no
Strides | none | - | yes
Dumbbell Floor Press | push | 2 | no
Standing Dumbbell Press | push | 3 | no
One-arm Dumbbell Row | pull | 2 | no
Dumbbell Curl | none | - | no
Hammer Curls | none | - | no
Overhead Triceps Extension | none | - | no
Lateral Raise | none | - | no
Reverse Flyes | pull | 2 | no
Renegade Row | pull, trunk | 4 | no
Kettlebell Thruster | squat, push | 4 | yes
Turkish Get-Up | none | - | no
Kettlebell Windmill | trunk, hinge | 4 | no
Kettlebell Halo | none | - | no
Negative Pull-ups | pull | 3 | no
Archer Pull-ups | pull | 4 | no
Tuck Front Lever | pull, trunk | 4 | no
Bodyweight Squat | squat | 1 | no
Close-grip Push-ups | push | 3 | no
Burpees | squat, push | 4 | yes
Wall Sit | squat | 2 | no
IT Band and Glute Stretch | none | - | no
World's Greatest Stretch | none | - | no
Kneeling Hip Flexor Stretch | none | - | no
Cat-Cow | none | - | no
Child's Pose | none | - | no
Calf Stretch | none | - | no
Hamstring Stretch | none | - | no
Piriformis Stretch | none | - | no
Spinal Twist | none | - | no
Shoulder Circles | none | - | no
Recovery Walk | none | - | no`.split('\n').map(l => l.split(' | '))
  .map(([name, pattern, difficulty, explosive]) => ({ name, pattern, difficulty: difficulty === '-' ? null : Number(difficulty), explosive: explosive === 'yes' }));
