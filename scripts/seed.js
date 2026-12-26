// Idempotent demo seed: safe to run any number of times.
// Users are upserted by email and courses by (title, instructor), so a re-run
// updates the demo records in place instead of creating duplicates.
// Enrollments are left alone so the demo can show a fresh "Enroll" click.
//
//   npm run seed            (uses MONGODB_URI / MONGO_URI / MONGODB_URL from .env)
//
// Demo logins (local use only):
//   student@thinkbox.dev / thinkbox123   (role: student)
//   teacher@thinkbox.dev / thinkbox123   (role: teacher)

const mongoose = require('mongoose');
const dotenv = require('dotenv');
const User = require('../src/models/User');
const Course = require('../src/models/Course');
const { hashPassword } = require('../src/utils/passwordUtils');

const DEMO_PASSWORD = 'thinkbox123';

// Short CC0 clips from MDN's media examples; any direct video URL works here.
const VIDEO_A = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm';
const VIDEO_B = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4';

const image = (seed) => `https://picsum.photos/seed/${seed}/800/450`;

const users = [
  {
    name: 'Asha Rao',
    email: 'teacher@thinkbox.dev',
    role: 'teacher',
    image: image('thinkbox-teacher'),
    expertise: 'Full-stack JavaScript',
    rating: 4.8,
    bio: 'Demo instructor account created by the seed script.',
  },
  {
    name: 'Sam Student',
    email: 'student@thinkbox.dev',
    role: 'student',
  },
];

const lesson = (title, videoUrl, description) => ({
  title,
  duration: '1 min',
  videoUrl,
  description,
});

const courses = [
  {
    title: 'React Fundamentals',
    description: 'Components, props, state and hooks, built up one small example at a time.',
    category: 'Web Development',
    image: image('thinkbox-react'),
    duration: '2 hours',
    price: 0,
    rating: 4.7,
    learningObjectives: ['Build function components', 'Manage state with hooks', 'Fetch data from an API'],
    modules: [
      {
        title: 'Getting started',
        duration: '2 min',
        lessons: [
          lesson('What React is for', VIDEO_A, 'Why component-based UIs are easier to change.'),
          lesson('Your first component', VIDEO_B, 'Write and render a function component.'),
        ],
      },
      {
        title: 'State and effects',
        duration: '1 min',
        lessons: [lesson('useState in practice', VIDEO_A, 'Keep UI in sync with changing data.')],
      },
    ],
  },
  {
    title: 'REST APIs with Express',
    description: 'Routing, middleware, validation and JWT auth for a small Node.js API.',
    category: 'Web Development',
    image: image('thinkbox-express'),
    duration: '3 hours',
    price: 499,
    rating: 4.6,
    learningObjectives: ['Design REST routes', 'Write Express middleware', 'Protect routes with JWT'],
    modules: [
      {
        title: 'Express basics',
        duration: '2 min',
        lessons: [
          lesson('Routes and handlers', VIDEO_B, 'Map HTTP methods and paths to functions.'),
          lesson('Middleware', VIDEO_A, 'Run shared logic before your route handlers.'),
        ],
      },
    ],
  },
  {
    title: 'Intro to Machine Learning',
    description: 'Supervised learning, train/test splits and evaluating a first model.',
    category: 'Machine Learning',
    image: image('thinkbox-ml'),
    duration: '4 hours',
    price: 999,
    rating: 4.5,
    learningObjectives: ['Explain supervised learning', 'Split data correctly', 'Read a confusion matrix'],
    modules: [
      {
        title: 'Foundations',
        duration: '2 min',
        lessons: [
          lesson('What a model learns', VIDEO_A, 'Features, labels and a loss function.'),
          lesson('Train vs test data', VIDEO_B, 'Why you never evaluate on training data.'),
        ],
      },
    ],
  },
  {
    title: 'Data Analysis with Pandas',
    description: 'Load, clean and summarise tabular data with pandas DataFrames.',
    category: 'Data Science',
    image: image('thinkbox-pandas'),
    duration: '3 hours',
    price: 299,
    rating: 4.4,
    learningObjectives: ['Load CSV data', 'Filter and group rows', 'Plot simple summaries'],
    modules: [
      {
        title: 'DataFrames',
        duration: '1 min',
        lessons: [lesson('Reading a CSV', VIDEO_B, 'Turn a CSV file into a DataFrame.')],
      },
    ],
  },
];

async function seed() {
  const password_hash = await hashPassword(DEMO_PASSWORD);
  const byEmail = {};
  for (const u of users) {
    byEmail[u.email] = await User.findOneAndUpdate(
      { email: u.email },
      { $set: { ...u, password_hash } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
  }

  const instructor = byEmail['teacher@thinkbox.dev'];
  for (const c of courses) {
    await Course.findOneAndUpdate(
      { title: c.title, instructor: instructor._id },
      { $set: { ...c, instructor: instructor._id } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
  }
  await User.updateOne({ _id: instructor._id }, { $set: { courses: courses.length } });

  return { users: users.length, courses: courses.length };
}

async function main() {
  dotenv.config();
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGODB_URL;
  if (!uri) {
    console.error('Set MONGODB_URI (or MONGO_URI) before seeding.');
    process.exit(1);
  }
  await mongoose.connect(uri);
  const result = await seed();
  console.log(`Seeded ${result.users} users and ${result.courses} courses.`);
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { seed, DEMO_PASSWORD };
