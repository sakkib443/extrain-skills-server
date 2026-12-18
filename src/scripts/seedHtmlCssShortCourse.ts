import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

dotenv.config({ path: path.join(process.cwd(), '.env') });

import { Category } from '../app/modules/courseCategory/courseCategory.model';
import { Course } from '../app/modules/courses/course.model';
import { CourseModule } from '../app/modules/courseModule/courseModule.model';
import { Lesson } from '../app/modules/lesson/lesson.model';
import { Mentor } from '../app/modules/mentor/mentor.model';

// Adds the free "HTML and CSS শর্ট কোর্স": a short course in the "Web Development" category, two modules, three videos each.
// Safe to run twice: whatever already exists is reused, never duplicated.
// Run:  npx ts-node src/scripts/seedHtmlCssShortCourse.ts

const MENTOR_NAME = 'Sheikh Sakibul Hasan';
const SLUG = 'html-and-css-short-course';

// What each video's YouTube page says about it (copied from the channel)
const DESCRIPTIONS: Record<string, string> = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'htmlCssLessonDescriptions.json'), 'utf-8'),
);

const yt = (id: string) => `https://www.youtube.com/watch?v=${id}`;

const MODULES = [
  {
    title: 'HTML',
    titleBn: 'এইচটিএমএল',
    lessons: [
      { title: 'HTML Tutorial Part 1 | What is HTML, Structure & Software Installation', video: '8PiV31kuDSA', seconds: 20 * 60 + 31 },
      { title: 'HTML Tutorial Part 2 | What is Tags | Basic Tags & VS Code', video: 'Xf6-AamaYcc', seconds: 14 * 60 + 24 },
      { title: 'HTML Tutorial Part 3 | Advanced Tags & Types of Tags Explained', video: 'E5e_YpRibDU', seconds: 22 * 60 + 58 },
    ],
  },
  {
    title: 'CSS',
    titleBn: 'সিএসএস',
    lessons: [
      { title: 'CSS Tutorial Part 1 | What is CSS, Importance, Selector & Basic Apply', video: '0ilK0Etpqig', seconds: 16 * 60 + 49 },
      { title: 'CSS Tutorial Part 2 | CSS Selector Explained with Examples', video: 'm1XOSrmMIIU', seconds: 14 * 60 + 46 },
      { title: 'CSS Tutorial Part 3 | Flexbox Tutorial Bangla | Easy Flexbox Explained with Examples', video: 'f5reHBBF5xE', seconds: 38 * 60 + 48 },
    ],
  },
];

const nextNumber = async (model: any, from: number) => {
  const last = await model.findOne().sort({ id: -1 }).select('id').lean();
  return Math.max(from, ((last as any)?.id || 0) + 1);
};

const run = async () => {
  await mongoose.connect(process.env.DATABASE_URL as string);

  const mentor = await Mentor.findOne({ name: MENTOR_NAME });
  if (!mentor) throw new Error(`Mentor "${MENTOR_NAME}" not found`);

  let category = await Category.findOne({ name: 'Web Development' });
  if (!category) category = await Category.create({ id: await nextNumber(Category, 5000), name: 'Web Development' });

  let course = await Course.findOne({ slug: SLUG });
  if (course) {
    console.log('Course already exists, only checking its modules and lessons');
  } else {
    const total = MODULES.reduce((sum, m) => sum + m.lessons.length, 0);
    course = await Course.create({
      id: await nextNumber(Course, 5000),
      title: 'HTML and CSS শর্ট কোর্স',
      slug: SLUG,
      category: category._id,
      type: 'Recorded',
      courseKind: 'short',
      status: 'published',
      image: `https://i.ytimg.com/vi/${MODULES[0].lessons[0].video}/maxresdefault.jpg`,
      fee: '999৳',
      offerPrice: 'Free',
      tagline: 'HTML আর CSS শিখে নিজের প্রথম ওয়েব পেজ বানান, একদম শুরু থেকে।',
      rating: 0,
      totalRating: 0,
      totalStudentsEnroll: 0,
      mentor: mentor._id,
      technology: 'HTML, CSS, VS Code',
      courseStart: 'যেকোনো সময় শুরু করুন',
      durationMonth: 0,
      lectures: total,
      totalDurationMinutes: Math.round(MODULES.reduce((sum, m) => sum + m.lessons.reduce((s2, l) => s2 + l.seconds, 0), 0) / 60),
      totalExam: 0,
      totalProject: 0,
      previewVideo: `https://www.youtube.com/watch?v=${MODULES[0].lessons[0].video}`,
      details:
        'এই কোর্সে আপনি শিখবেন একটা ওয়েব পেজ কীভাবে তৈরি হয়। প্রথমে HTML দিয়ে পেজের কাঠামো বানানো, তারপর CSS দিয়ে সেটাকে সুন্দর করে সাজানো। সব ক্লাস বাংলায়, রেকর্ডেড ভিডিওতে, তাই যেকোনো সময় নিজের গতিতে শিখতে পারবেন।',
      courseOverview:
        'কোনো অভিজ্ঞতা ছাড়াই শুরু করুন। HTML মডিউলে ট্যাগ আর পেজের গঠন শিখবেন, CSS মডিউলে সিলেক্টর আর Flexbox দিয়ে পেজ সাজাবেন।',
      curriculum: ['HTML কী এবং একটা পেজের গঠন', 'বেসিক ও অ্যাডভান্সড HTML ট্যাগ', 'VS Code সেটআপ ও ব্যবহার', 'CSS কী এবং কীভাবে যুক্ত করতে হয়', 'CSS সিলেক্টর', 'Flexbox দিয়ে লেআউট'],
      courseIncludes: [
        { icon: '🎬', text: 'সব ক্লাস রেকর্ডেড ভিডিওতে' },
        { icon: '🆓', text: 'সবার জন্য ফ্রি' },
        { icon: '♾️', text: 'যেকোনো সময়, যতবার খুশি দেখুন' },
        { icon: '🇧🇩', text: 'পুরো কোর্স বাংলায়' },
      ],
      softwareYoullLearn: ['HTML', 'CSS', 'VS Code'],
      jobPositions: ['Web Developer', 'Front-end Developer', 'Freelancer'],
      roadmap: [
        { title: 'HTML', text: 'একটা ওয়েব পেজের কাঠামো আর সবচেয়ে বেশি ব্যবহৃত ট্যাগগুলো শিখুন।' },
        { title: 'CSS', text: 'সিলেক্টর দিয়ে পেজ সাজান, আর Flexbox দিয়ে সুন্দর লেআউট বানান।' },
      ],
    });
  }

  for (const [mi, m] of MODULES.entries()) {
    let mod = await CourseModule.findOne({ courseId: course._id, title: m.title, isDeleted: false });
    if (!mod) mod = await CourseModule.create({ courseId: course._id, title: m.title, titleBn: m.titleBn, order: mi + 1, isPublished: true });
    for (const [li, l] of m.lessons.entries()) {
      const description = DESCRIPTIONS[l.video] || '';
      const exists = await Lesson.findOne({ moduleId: mod._id, title: l.title, isDeleted: false });
      if (exists) {
        if (description && !exists.description) await Lesson.updateOne({ _id: exists._id }, { description });
        continue;
      }
      await Lesson.create({
        moduleId: mod._id,
        courseId: course._id,
        title: l.title,
        type: 'video',
        videoUrl: yt(l.video),
        videoDuration: l.seconds,
        description,
        order: li + 1,
        isFree: false,
        isLocked: true,
        isPublished: true,
      });
    }
  }

  const modules = await CourseModule.countDocuments({ courseId: course._id, isDeleted: false });
  const lessons = await Lesson.countDocuments({ courseId: course._id, isDeleted: false });
  console.log(`Done: course "${course.title}" (id ${course.id}) with ${modules} modules and ${lessons} lessons`);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error('Failed:', err.message);
  process.exit(1);
});
