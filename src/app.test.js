// API integration tests: real Express app (in-process via supertest) + real MongoDB.
// CI provides MongoDB as a service container. Locally:
//   docker compose up -d mongo
//   MONGODB_TEST_URI=mongodb://localhost:27017/thinkbox-test npm test
// Skipped when MONGODB_TEST_URI is not set.
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret';
process.env.LOG_LEVEL = 'silent';

const mongoose = require('mongoose');
const request = require('supertest');
const app = require('./app');
const User = require('./models/User');
const Course = require('./models/Course');
const Enrollment = require('./models/Enrollment');

const uri = process.env.MONGODB_TEST_URI;
const describeWithMongo = uri ? describe : describe.skip;
const PASSWORD = 'password123';

const register = (email, extra = {}) =>
  request(app).post('/api/auth/register').send({ name: 'Test', email, password: PASSWORD, ...extra });
const auth = (token) => ({ Authorization: `Bearer ${token}` });

const courseBody = {
  title: 'Test Course',
  description: 'A course used by the tests',
  category: 'Web Development',
  image: 'https://example.com/image.jpg',
  duration: '1 hour',
  price: 0,
  learningObjectives: ['Learn things'],
  modules: [{
    title: 'Module 1',
    duration: '10 min',
    lessons: [{ title: 'Lesson 1', duration: '5 min', videoUrl: 'https://example.com/v.mp4', description: 'First lesson' }],
  }],
};

describeWithMongo('API integration (MongoDB)', () => {
  let student, teacher, otherTeacher, courseId;

  beforeAll(async () => {
    // Own database name so this file can run in parallel with seed.test.js.
    await mongoose.connect(uri, { dbName: 'thinkbox-test-api' });
    await mongoose.connection.dropDatabase();
    await Enrollment.syncIndexes(); // make sure the unique (user, course) index exists

    student = (await register('student@test.dev')).body;
    teacher = (await register('teacher@test.dev', { role: 'teacher' })).body;
    otherTeacher = (await register('teacher2@test.dev', { role: 'teacher' })).body;
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  describe('register', () => {
    test('returns a token, like login, and defaults to the student role', async () => {
      expect(student.token).toEqual(expect.any(String));
      const me = await request(app).get('/api/auth/me').set(auth(student.token));
      expect(me.status).toBe(200);
      expect(me.body.role).toBe('student');
      expect(me.body.password_hash).toBeUndefined();
    });

    test('allows self-signup as teacher', async () => {
      const me = await request(app).get('/api/auth/me').set(auth(teacher.token));
      expect(me.body.role).toBe('teacher');
    });

    test.each(['admin', 'superuser'])('rejects role=%s and creates no user', async (role) => {
      const res = await register(`${role}@test.dev`, { role });
      expect(res.status).toBe(400);
      expect(res.body.token).toBeUndefined();
      expect(await User.exists({ email: `${role}@test.dev` })).toBeNull();
    });

    test('rejects a duplicate email', async () => {
      expect((await register('student@test.dev')).status).toBe(400);
    });
  });

  describe('login', () => {
    test('returns a token for the right password', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'student@test.dev', password: PASSWORD });
      expect(res.status).toBe(200);
      expect(res.body.token).toEqual(expect.any(String));
    });

    test('rejects a wrong password', async () => {
      const res = await request(app).post('/api/auth/login').send({ email: 'student@test.dev', password: 'wrong-password' });
      expect(res.status).toBe(400);
      expect(res.body.token).toBeUndefined();
    });
  });

  describe('course creation (teacher only)', () => {
    test('students get 403', async () => {
      const res = await request(app).post('/api/courses').set(auth(student.token)).send(courseBody);
      expect(res.status).toBe(403);
    });

    test('unauthenticated requests get 401', async () => {
      expect((await request(app).post('/api/courses').send(courseBody)).status).toBe(401);
    });

    test('teachers can create; instructor comes from the token, not the body', async () => {
      const res = await request(app)
        .post('/api/courses')
        .set(auth(teacher.token))
        .send({ ...courseBody, instructor: otherTeacher.userId, students: 999, rating: 5 });
      expect(res.status).toBe(201);
      expect(res.body.instructor).toBe(teacher.userId);
      expect(res.body.students).toBe(0);
      courseId = res.body._id;
    });
  });

  describe('lesson access', () => {
    test('public course details hide video URLs', async () => {
      const res = await request(app).get(`/api/courses/${courseId}`);
      expect(res.status).toBe(200);
      expect(res.body.modules[0].lessons[0].title).toBe('Lesson 1');
      expect(res.body.modules[0].lessons[0].videoUrl).toBeUndefined();
    });

    test('content needs a login (401)', async () => {
      expect((await request(app).get(`/api/courses/${courseId}/content`)).status).toBe(401);
    });

    test('a student who is not enrolled gets 403', async () => {
      const res = await request(app).get(`/api/courses/${courseId}/content`).set(auth(student.token));
      expect(res.status).toBe(403);
    });

    test("another teacher gets 403; the course's own teacher gets 200", async () => {
      expect((await request(app).get(`/api/courses/${courseId}/content`).set(auth(otherTeacher.token))).status).toBe(403);
      const own = await request(app).get(`/api/courses/${courseId}/content`).set(auth(teacher.token));
      expect(own.status).toBe(200);
      expect(own.body.modules[0].lessons[0].videoUrl).toBe('https://example.com/v.mp4');
    });
  });

  describe('enrollment', () => {
    const students = async () => (await Course.findById(courseId)).students;

    test('enrolling increments students once; a second enroll is rejected', async () => {
      const first = await request(app).post(`/api/enrollments/${courseId}`).set(auth(student.token));
      expect(first.status).toBe(201);
      expect(await students()).toBe(1);

      const again = await request(app).post(`/api/enrollments/${courseId}`).set(auth(student.token));
      expect(again.status).toBe(400);
      expect(await students()).toBe(1);
    });

    test('an enrolled student can now load the lesson videos (200)', async () => {
      const res = await request(app).get(`/api/courses/${courseId}/content`).set(auth(student.token));
      expect(res.status).toBe(200);
      expect(res.body.modules[0].lessons[0].videoUrl).toBe('https://example.com/v.mp4');
    });

    test('two simultaneous enrolls by the same user count once', async () => {
      const res = await Promise.all([
        request(app).post(`/api/enrollments/${courseId}`).set(auth(otherTeacher.token)),
        request(app).post(`/api/enrollments/${courseId}`).set(auth(otherTeacher.token)),
      ]);
      expect(res.map((r) => r.status).sort()).toEqual([201, 400]);
      expect(await students()).toBe(2);
      expect(await Enrollment.countDocuments({ course: courseId })).toBe(2);
    });

    test('unenrolling decrements students and removes access', async () => {
      const res = await request(app).delete(`/api/enrollments/${courseId}`).set(auth(otherTeacher.token));
      expect(res.status).toBe(200);
      expect(await students()).toBe(1);
      expect((await request(app).get(`/api/courses/${courseId}/content`).set(auth(otherTeacher.token))).status).toBe(403);
    });

    test('enrollments for a deleted course are left out of the list', async () => {
      expect((await request(app).get('/api/enrollments').set(auth(student.token))).body).toHaveLength(1);
      await Course.deleteOne({ _id: courseId });
      const res = await request(app).get('/api/enrollments').set(auth(student.token));
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });
});
