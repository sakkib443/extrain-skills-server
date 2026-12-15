import { Course } from '../courses/course.model';

// "৫০০০৳", "5,000৳" or "5000" -> 5000
const toNumber = (value?: string): number =>
  Number(
    String(value ?? '')
      .replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)))
      .replace(/[^0-9]/g, '')
  );

// What a course costs: the offer price when there is one, otherwise the regular fee. 0 means free.
// The website works the shown price out the same way (priceLabel and toNumber in lib/coursePrice.js),
// so what a buyer sees is what a buyer pays.
export const coursePriceOf = (course: { fee?: string; offerPrice?: string }): number =>
  toNumber(course.offerPrice?.trim() || course.fee);

// Always read from the database, never from what the browser sends.
export const getCourseCost = async (courseId: string): Promise<number> => {
  const course = await Course.findById(courseId).select('fee offerPrice').lean();
  if (!course) throw new Error('Course not found');
  return coursePriceOf(course);
};

// The amount to charge. Free courses cannot go through a payment.
export const getCoursePrice = async (courseId: string): Promise<number> => {
  const price = await getCourseCost(courseId);
  if (!price) throw new Error('This course has no price to pay');
  return price;
};
