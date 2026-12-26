const Course = require('../models/Course');
const Enrollment = require('../models/Enrollment');

// Public course responses leave out lesson video URLs; those are served by
// GET /api/courses/:id/content to enrolled students, the owner and admins.
const HIDE_VIDEO_URLS = '-modules.lessons.videoUrl';

const ALLOWED_COURSE_FIELDS = [
  'title', 'description', 'category', 'image', 'duration',
  'price', 'learningObjectives', 'modules',
];

function pick(obj, keys) {
  const result = {};
  for (const key of keys) {
    if (obj[key] !== undefined) result[key] = obj[key];
  }
  return result;
}

exports.getAllCourses = async (req, res, next) => {
  try {
    const courses = await Course.find().select(HIDE_VIDEO_URLS).populate('instructor', 'name');
    res.json(courses);
  } catch (error) {
    next(error);
  }
};

exports.getCourse = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id).select(HIDE_VIDEO_URLS).populate('instructor', 'name');
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }
    res.json(course);
  } catch (error) {
    next(error);
  }
};

// Full course including lesson video URLs. Allowed for admins, the course's
// own instructor, and users enrolled in it; everyone else gets 403.
exports.getCourseContent = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id).populate('instructor', 'name');
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }
    const isOwner = course.instructor && course.instructor._id.toString() === req.user.id;
    const isAdmin = req.user.role === 'admin';
    const isEnrolled = !isOwner && !isAdmin
      && await Enrollment.exists({ user: req.user.id, course: course._id });
    if (!isOwner && !isAdmin && !isEnrolled) {
      return res.status(403).json({ message: 'Enroll in this course to watch its lessons' });
    }
    res.json(course);
  } catch (error) {
    next(error);
  }
};

exports.createCourse = async (req, res, next) => {
  try {
    const fields = pick(req.body, ALLOWED_COURSE_FIELDS);
    const course = await Course.create({ ...fields, instructor: req.user.id });
    res.status(201).json(course);
  } catch (error) {
    next(error);
  }
};

exports.updateCourse = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }
    if (course.instructor.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You can only update your own courses' });
    }
    const updates = pick(req.body, ALLOWED_COURSE_FIELDS);
    Object.assign(course, updates);
    await course.save();
    res.json(course);
  } catch (error) {
    next(error);
  }
};

exports.deleteCourse = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }
    if (course.instructor.toString() !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'You can only delete your own courses' });
    }
    await Course.findByIdAndDelete(req.params.id);
    res.json({ message: 'Course deleted successfully' });
  } catch (error) {
    next(error);
  }
};
