const Enrollment = require('../models/Enrollment');
const Course = require('../models/Course');

const DUPLICATE_KEY = 11000;

exports.getEnrollments = async (req, res, next) => {
  try {
    const enrollments = await Enrollment.find({ user: req.user.id }).populate('course', 'title');
    // Drop enrollments whose course has since been deleted (populate gives null).
    res.json(enrollments.filter((e) => e.course));
  } catch (error) {
    next(error);
  }
};

exports.createEnrollment = async (req, res, next) => {
  try {
    const course = await Course.findById(req.params.courseId);
    if (!course) {
      return res.status(404).json({ message: 'Course not found' });
    }

    let enrollment;
    try {
      enrollment = await Enrollment.create({ user: req.user.id, course: course.id });
    } catch (error) {
      // The unique (user, course) index rejected a second enrollment.
      if (error.code === DUPLICATE_KEY) {
        return res.status(400).json({ message: 'Already enrolled in this course' });
      }
      throw error;
    }

    // Only the request that actually inserted the enrollment bumps the count,
    // and $inc is a single atomic update, so concurrent enrolls cannot drift it.
    await Course.updateOne({ _id: course._id }, { $inc: { students: 1 } });
    res.status(201).json(enrollment);
  } catch (error) {
    next(error);
  }
};

exports.deleteEnrollment = async (req, res, next) => {
  try {
    const enrollment = await Enrollment.findOneAndDelete({ user: req.user.id, course: req.params.courseId });
    if (!enrollment) {
      return res.status(404).json({ message: 'Enrollment not found' });
    }
    // Decrement only when a row was really removed, and never below zero.
    await Course.updateOne(
      { _id: enrollment.course, students: { $gt: 0 } },
      { $inc: { students: -1 } }
    );
    res.json({ message: 'Enrollment deleted successfully' });
  } catch (error) {
    next(error);
  }
};
