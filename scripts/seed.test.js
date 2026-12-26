// Integration test: needs a real MongoDB. CI provides one as a service container;
// locally run `docker compose up -d mongo` and set MONGODB_TEST_URI.
// Without MONGODB_TEST_URI the suite is skipped so `npm test` still works offline.
const mongoose = require('mongoose');
const User = require('../src/models/User');
const Course = require('../src/models/Course');
const { comparePassword } = require('../src/utils/passwordUtils');
const { seed, DEMO_PASSWORD } = require('./seed');

const uri = process.env.MONGODB_TEST_URI;
const describeWithMongo = uri ? describe : describe.skip;

describeWithMongo('seed script (MongoDB integration)', () => {
  beforeAll(async () => {
    await mongoose.connect(uri);
    await mongoose.connection.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  test('is idempotent: running twice does not duplicate data', async () => {
    await seed();
    await seed();

    expect(await User.countDocuments()).toBe(2);
    expect(await Course.countDocuments()).toBe(4);
  });

  test('creates one teacher who owns every course, and a student who can log in', async () => {
    const teacher = await User.findOne({ email: 'teacher@thinkbox.dev' });
    const student = await User.findOne({ email: 'student@thinkbox.dev' });

    expect(teacher.role).toBe('teacher');
    expect(student.role).toBe('student');
    expect(await comparePassword(DEMO_PASSWORD, student.password_hash)).toBe(true);
    expect(await Course.countDocuments({ instructor: teacher._id })).toBe(4);
  });

  test('every lesson has a video URL', async () => {
    const courses = await Course.find();
    const lessons = courses.flatMap((c) => c.modules.flatMap((m) => m.lessons));

    expect(lessons.length).toBeGreaterThan(0);
    lessons.forEach((l) => expect(l.videoUrl).toMatch(/^https:\/\//));
  });
});
